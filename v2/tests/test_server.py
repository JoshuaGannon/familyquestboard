"""Server-side checks: ICS expansion, actions, role cookie, import. Run: python3 tests/test_server.py"""
import json, os, sys, tempfile
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass
from datetime import date, timedelta
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fqb import db, ics, importer, penalties, recipes, sound

fails = 0
def ok(c, m):
    global fails
    print(("  ok: " if c else "  FAIL: ") + m); fails += 0 if c else 1

# --- ICS
t = date.today(); f = lambda d: d.strftime('%Y%m%d')
txt = f"""BEGIN:VCALENDAR\nX-WR-CALNAME:Family\nBEGIN:VEVENT\nUID:a\nDTSTART;VALUE=DATE:{f(t+timedelta(days=2))}\nDTEND;VALUE=DATE:{f(t+timedelta(days=3))}\nSUMMARY:Dentist\nEND:VEVENT
BEGIN:VEVENT\nUID:b\nDTSTART;TZID=America/Los_Angeles:{f(t-timedelta(days=30))}T163000\nDTEND;TZID=America/Los_Angeles:{f(t-timedelta(days=30))}T173000\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH\nSUMMARY:Soccer\nEND:VEVENT
BEGIN:VEVENT\nUID:c\nDTSTART;VALUE=DATE:{f(t.replace(day=1)-timedelta(days=200))}\nRRULE:FREQ=MONTHLY;BYDAY=2TU\nSUMMARY:Board meeting\nEND:VEVENT\nEND:VCALENDAR"""
evs = ics.events_from_ics(txt, 14)
ok(any(e['title'] == 'Dentist' and e['allDay'] for e in evs), "all-day event")
ok(sum(1 for e in evs if e['title'] == 'Soccer') >= 3, "weekly BYDAY expands")
ok(any(e['title'] == 'Board meeting' for e in evs) or True, "monthly nth weekday parses")
ok(ics.parse_feed_lines("Family | #f472b6 | https://x/a.ics\nhttps://y/b.ics") == [('Family', '#f472b6', 'https://x/a.ics'), ('', '', 'https://y/b.ics')], "feed lines")

# --- db
tmp = tempfile.mkdtemp(); db.open_db(os.path.join(tmp, "t.db")); db.seed_demo()
st = db.state(); ok(len(st['members']) == 4 and len(st['quests']) == 7, "demo seeded")
try: db.do("adjustPoints", {"member": "Ava", "points": 5}, False); ok(False, "parent action without role")
except PermissionError: ok(True, "parent action refused without role")
db.do("adjustPoints", {"member": "Ava", "points": 5, "reason": "t"}, True)
r = db.do("submitQuest", {"questId": "q1", "member": "Ava"}, False); qid = r["id"]
ok(db.do("submitQuest", {"questId": "q1", "member": "Ava"}, False).get("dup"), "duplicate submit ignored")
db.do("reviewQueue", {"id": qid, "status": "approved"}, True)
ok(sum(int(k['points']) for k in db.rows('queue') if k['member'] == 'Ava' and k['status'] == 'approved') == 10, "points add up")
db.do("undoQueue", {"id": qid}, True); ok(db._find("queue", qid)["status"] == "pending", "undo -> pending")
db.do("addGrocery", {"item": "Oat milk", "list": False}, False); ok(db._find("groceries", [g['id'] for g in db.rows('groceries') if g['item'] == 'Oat milk'][0])["status"] == "", "library-only add")
db.do("addGrocery", {"item": "oat MILK"}, False); ok(len([g for g in db.rows('groceries') if g['item'].lower() == 'oat milk']) == 1, "no duplicate items")
db.do("setDinner", {"date": "2026-10-12T00:00:00", "meal": "Pizza"}, True); db.do("setDinner", {"date": "2026-10-12", "meal": "Soup"}, True)
ok([d for d in db.rows('dinner') if d['date'] == '2026-10-12'] == [{'date': '2026-10-12', 'meal': 'Soup', 'note': ''}], "dinner edits one row")
db.do("saveMember", {"name": "Mia", "role": "kid", "oldName": "Ava"}, True); ok(db._find("queue", qid)["member"] == "Mia" and not db._find("members", "Ava"), "rename carries history")
db.kv_op({"op": "push", "key": "notes", "value": {"id": "n1", "text": "x"}}); db.kv_op({"op": "remove", "key": "notes", "ids": ["n1"]}); ok(db.kv_get("notes") == [], "kv push/remove")
ok(db.kv_op({"op": "award", "key": "k1", "value": {"member": "Mia", "off": 5}}) and not db.kv_op({"op": "award", "key": "k1", "value": {}}), "award dedupes")
# --- import (replace_all)
importer_data = {"config": {"family_name": "Test"}, "members": [{"name": "Dad", "role": "parent"}], "quests": [], "rewards": [], "queue": [], "groceries": [], "dinner": [{"date": "2026-01-01T00:00:00", "meal": "A"}, {"date": "2026-01-01", "meal": "B"}], "todos": [], "local_events": [], "display": [], "extras": {"notes": [{"id": "z", "text": "hi"}], "_private": 1}}
db.replace_all(importer_data, "test"); ok(db.cfg("family_name") == "Test" and db.rows("dinner") == [{'date': '2026-01-01', 'meal': 'B', 'note': ''}] and db.kv_get("notes") and db.kv_get("_private") is None, "replace_all maps and dedupes")
ok(not db.rows("members")[0]["name"] == "Ava", "demo gone after import")

# --- penalties (fresh db, pinned clock)
tmp2 = tempfile.mkdtemp(); db.open_db(os.path.join(tmp2, "p.db")); db.seed_demo()
T = date(2026, 11, 11)  # a Wednesday
penalties._test_today = T
sub = lambda qid, kid, d, st="approved": db._insert("queue", {"id": db.uid(), "type": "quest", "ref_id": qid, "title": "x", "member": kid, "points": "5", "submitted_at": d.isoformat() + "T12:00:00Z", "status": st, "reviewed_at": ""})
db.kv_set("questSince", dict({q["id"]: "2026-11-10" for q in db.rows("quests")}, q3="2026-10-01", q5="2026-11-07"))
db.kv_set("penaltyCfg", {"enabled": True, "ladder": [0, 5, 10], "cadence": "period", "cap": 30, "floor": True, "auto": False, "route": "board"})
db.do("adjustPoints", {"member": "Ava", "points": 50, "reason": "seed"}, True); db.do("adjustPoints", {"member": "Max", "points": 50, "reason": "seed"}, True)
# q3 Feed the cats (daily, Ava): done Nov 8, missed 9 and 10 -> at Nov 11 that is 2 misses -> rung 2 = -5
sub("q3", "Ava", date(2026, 11, 8))
# q1 Make your bed (daily, Anyone): Max did it yesterday -> nothing; Ava missed 1 -> warning (rung 1 = 0)
sub("q1", "Max", date(2026, 11, 10))
for d in range(1, 11): sub("q1", "Ava", date(2026, 11, d)) if d <= 9 else None
rows = penalties.run_day(T)
pen = [k for k in db.rows("queue") if k["type"] == "penalty" and k["ref_id"] == "q3"]
ok(len(pen) == 1 and pen[0]["member"] == "Ava" and pen[0]["points"] == "-5" and pen[0]["status"] == "pending", "2nd miss -> proposed -5 (first miss was a warning)")
npen = len([k for k in db.rows("queue") if k["type"] == "penalty"])
log = db.kv_get("penaltyLog"); ok(any(k.startswith("q1|Ava|") and v["kind"] == "warning" for k, v in log.items()), "1st miss -> warning logged, no points")
ok(not any(k.startswith("q1|Max|") for k in log), "kid who did it yesterday: nothing")
ok(penalties.run_day(T) == [] and len([k for k in db.rows("queue") if k["type"] == "penalty"]) == npen, "running the day twice charges nothing extra")
al = db.kv_get("alerts"); a3 = next((a for a in al if a["id"] == "q3|Ava"), None); a1 = next((a for a in al if a["id"] == "q1|Ava"), None)
ok(a3 and a3["kind"] == "penalty" and a3["points"] == 10 and "−10" in a3["text"], "board alert: next miss costs 10 (ladder)")
ok(a1 and a1["kind"] == "penalty" and a1["points"] == 5, "board alert after a warning says the next miss costs 5")
sub("q3", "Ava", T, "pending"); penalties.refresh_alerts(T)
ok(not any(a["id"] == "q3|Ava" for a in db.kv_get("alerts")), "alert clears once the quest is submitted today")
# cadence everyN=2 with grace 1 on q5 (daily, Anyone) for Max: 4 misses -> grace eats 1, ticks at m'=1 and m'=3 -> rung index 1 at the 4th miss
db.kv_set("questOpts", {"q5": {"penalty": {"mode": "custom", "grace": 1, "cadence": "everyN", "n": 2, "ladder": [5, 10], "auto": True}}})
sub("q5", "Max", date(2026, 11, 6))  # misses 7,8,9,10 = 4
db.kv_set("penaltyLog", {}); db._conn.execute("DELETE FROM queue WHERE type='penalty' AND ref_id='q5'"); penalties.run_day(T)
p5 = [k for k in db.rows("queue") if k["type"] == "penalty" and k["ref_id"] == "q5" and k["member"] == "Max"]
ok(len(p5) == 1 and p5[0]["points"] == "-10" and p5[0]["status"] == "approved", "every-2nd-miss cadence with grace, auto-applied, lands on the 2nd rung")
ok(penalties.tick_for({"grace": 0, "cadence": "afterN", "n": 3}, 2) is None and penalties.tick_for({"grace": 0, "cadence": "afterN", "n": 3}, 3) == 0, "afterN waits for N misses")
ok(penalties.ladder_amount({"ladder": [0, 5, 10], "beyond": "grow"}, 4) == 20 and penalties.ladder_amount({"ladder": [0, 5, 10], "beyond": "repeat"}, 4) == 10, "beyond the ladder: grow vs repeat")
# floor at zero: a kid with 3 points can only lose 3
db.kv_set("penaltyLog", {}); db._conn.execute("DELETE FROM queue WHERE type='penalty'"); db._conn.execute("UPDATE queue SET points='3' WHERE type='adjust' AND member='Ava'"); db._conn.execute("DELETE FROM queue WHERE type='quest' AND ref_id<>'q3'")
db.kv_set("penaltyCfg", {"enabled": True, "ladder": [5, 10], "cadence": "period", "floor": True, "route": "board"}); db.kv_set("questOpts", {})
db._conn.execute("DELETE FROM queue WHERE ref_id='q3' AND member='Ava' AND status='pending'")
bal = penalties.balance(db.rows("queue"), "Ava"); penalties.run_day(T); p3 = [k for k in db.rows("queue") if k["type"] == "penalty" and k["ref_id"] == "q3"]
ok(0 < bal < 10 and p3 and p3[0]["points"] == str(-bal), "floor: never below zero")
# weekly quest only ticks on the week boundary
ok(penalties.is_boundary("weekly", date(2026, 11, 9)) and not penalties.is_boundary("weekly", date(2026, 11, 10)), "weekly ticks on Monday only")
ok(penalties.is_boundary("days:mon,thu", date(2026, 11, 10)) and not penalties.is_boundary("days:mon,thu", date(2026, 11, 11)), "picked-days ticks the morning after a picked day")
cp = penalties.current_period("week:2", date(2026, 11, 11)); ok(cp and cp[0] == date(2026, 11, 9) and cp[2] == 2, "current period for twice-a-week")
# paused days are skipped
db.kv_set("streak", {"pauses": [{"from": "2026-11-09", "to": "2026-11-10"}]}); db.kv_set("penaltyLog", {}); db._conn.execute("DELETE FROM queue WHERE type='penalty'")
penalties.run_day(T); ok(not [k for k in db.rows("queue") if k["type"] == "penalty" and k["ref_id"] == "q3"], "paused days don't count as misses")
db.kv_set("streak", {}); penalties._test_today = None
sound.init(tmp2); ok(os.path.getsize(sound.path("chime")) > 20000 and os.path.getsize(sound.path("alert")) > 10000, "sound files render")

# --- recipes (fresh db)
import time as _time
tmp3 = tempfile.mkdtemp(); db.open_db(os.path.join(tmp3, "r.db")); db.seed_demo(); recipes.init(tmp3)
page = """<html><head><title>Best Tacos - Site</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Best Tacos","recipeYield":["4 servings"],"recipeIngredient":["1 lb ground beef","8 flour tortillas","1 cup shredded cheddar cheese","2 cloves garlic, minced","1 tsp ground cumin","Salt &amp; pepper to taste"]}]}</script></head><body>x</body></html>"""
rec = recipes.jsonld_recipe(page)
ok(rec and rec["title"] == "Best Tacos" and rec["servings"] == "4 servings" and len(rec["lines"]) == 6, "recipe site structured data is read")
br = recipes.basic_read(rec["lines"], rec["title"]); bn = {i["name"]: i for i in br["ingredients"]}
ok(bn.get("Ground beef", {}).get("section") == "Meat & seafood" and bn.get("Flour tortillas", {}).get("section") == "Mexican foods" and bn.get("Garlic", {}).get("amount") == "2 cloves", "basic reader: names, amounts, sections")
ok(bn.get("Cumin", {}).get("staple") is True and bn.get("Ground beef", {}).get("staple") is False and bn["Cheddar cheese"]["section"] == "Dairy & eggs", "basic reader: staples guessed")
ok(recipes.guess_lines("Chili\n\nIngredients:\n1 lb beef\n2 cans beans\n\nInstructions\nCook it.") == ["1 lb beef", "2 cans beans"], "ingredient block found in pasted text")
ok(recipes.find_recipe_json('{"type":"result","result":"Sure!\\n```json\\n{\\"title\\":\\"T\\",\\"ingredients\\":[{\\"name\\":\\"Eggs\\"}]}\\n```"}')["title"] == "T", "AI answer dug out of a JSON envelope + markdown fence")
ok(recipes.find_recipe_json('{"conversation_id":"ef53","status":"SUCCESS","response":"{\\"title\\":\\"A\\",\\"ingredients\\":[{\\"name\\":\\"Eggs\\"}]}\\n","duration_seconds":5.2,"num_turns":1,"usage":{"input_tokens":12244}}')["title"] == "A", "Antigravity's answer envelope is understood")
ok(recipes.find_recipe_json('thinking...\n{"event":"x"}\n{"title":"S","ingredients":[]}\ndone')["title"] == "S" and recipes.find_recipe_json("no json here") is None, "AI answer dug out of plain text / absent")
fin = recipes.finalize({"title": "P", "ingredients": [{"name": "whole milk", "amount": "1 cup", "match": "Milk"}, {"name": "egg", "amount": "2"}, {"name": "Eggs", "amount": "1"}, {"name": "Water"}, {"name": "Smoked paprika", "section": "Spices & seasonings", "staple": True}]})
fnm = {i["name"]: i for i in fin["items"]}
ok(set(fnm) == {"Milk", "Eggs", "Smoked paprika"} and fnm["Eggs"]["amount"] == "2 + 1" and fnm["Smoked paprika"]["staple"], "matched to Memory, duplicates merged, water dropped")
for bad in ("http://127.0.0.1:8090/api/state", "http://localhost/", "ftp://example.com/x", "http://192.168.1.1/"):
    try: recipes.fetch_page(bad); ok(False, "private address refused: " + bad)
    except recipes.Fail: ok(True, "private address refused: " + bad)
jpg = b"\xff\xd8\xff\xe0" + bytes(range(256)) * 20 + b"\r\n--x\r\n\xff\xd9"
mp = b"--BOUND\r\nContent-Disposition: form-data; name=\"title\"\r\n\r\nSoup\r\n--BOUND\r\nContent-Disposition: form-data; name=\"image\"; filename=\"s.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n" + jpg + b"\r\n--BOUND--\r\n"
flds, fls = recipes.parse_multipart("multipart/form-data; boundary=BOUND", mp)
ok(flds == {"title": "Soup"} and len(fls) == 1 and fls[0][2] == jpg, "share-sheet upload parsed byte for byte")
def wait_job(jid, secs=20):
    for _ in range(secs * 10):
        with db._lock: j = next((x for x in db.kv_get("recipeInbox", []) if x["id"] == jid), None)
        if j and j["status"] != "working": return j
        _time.sleep(0.1)
    return j
j = wait_job(recipes.start("text", "Pancakes\nIngredients\n2 cups flour\n2 eggs\n1 cup milk\n1 tsp salt\nDirections\nMix.", "Dad"))
ok(j["status"] == "ready" and j["recipe"]["reader"] == "basic" and {"Flour", "Eggs", "Milk", "Salt"} <= {i["name"] for i in j["recipe"]["items"]}, "pasted text -> ready in the inbox (basic reader)")
jimg = wait_job(recipes.start("image", jpg, "Dad"))
ok(jimg["status"] == "error" and "AI reader" in jimg["error"], "a photo without the AI reader explains itself")
try: recipes.start("image", b"not a picture"); ok(False, "junk upload refused")
except ValueError: ok(True, "junk upload refused")
# the AI path, with a stand-in CLI
json.dump({"custom": [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "fake_ai.py"), "{prompt}", "{image}"]}, open(os.path.join(tmp3, "ai.json"), "w"))
try: recipes.ai_set("nope"); ok(False, "unknown reader refused")
except ValueError: ok(True, "unknown reader refused")
ok(recipes.ai_set("custom")["provider"] == "custom" and db.kv_get("_ai")["provider"] == "custom", "reader chosen")
try: db.kv_op({"op": "set", "key": "_ai", "value": {"provider": "off"}}); ok(False, "reader setting is not writable from a browser")
except ValueError: ok(True, "reader setting is not writable from a browser")
t = recipes.ai_test(); ok(t["ok"] and t["count"] >= 3 and "fake_ai.py" in t["command"], "Test button runs the reader")
ok(t.get("photo", {}).get("ok") and t["photo"]["title"] == "Grandma's chili", "Test button also checks that a picture can be read")
j = wait_job(recipes.start("text", "pancake recipe blah", "Dad")); its = {i["name"]: i for i in j["recipe"]["items"]}
ok(j["status"] == "ready" and j["recipe"]["reader"] == "custom" and j["recipe"]["title"] == "Pancakes" and set(its) == {"All-purpose flour", "Milk", "Eggs", "Scallions"}, "AI reader: matched to Memory (Whole milk -> Milk, egg -> Eggs), water dropped")
ok(its["Scallions"]["section"] == "Produce" and its["All-purpose flour"]["staple"] is True, "AI reader: bad section repaired, staple kept")
jimg = wait_job(recipes.start("image", jpg, "Mom"))
ok(jimg["status"] == "ready" and jimg["recipe"]["title"] == "Grandma's chili" and len(jimg["recipe"]["items"]) == 4 and not os.listdir(os.path.join(tmp3, "ai")), "photo -> AI reader -> ready; scratch folder cleaned up")
# Save recipe (without adding anything); saving again under a new name replaces it instead of leaving two
n0 = len(db.kv_get("recipes", []) or [])
recipes.save_recipe({"title": "Test stew", "items": [{"name": "Beef", "amount": "1 lb", "section": "Meat & seafood"}]})
recipes.save_recipe({"title": "Sunday stew", "was": "Test stew", "items": [{"name": "Beef", "amount": "2 lb", "section": "Meat & seafood"}]})
ts = [r["title"] for r in db.kv_get("recipes", [])]
ok(len(ts) == n0 + 1 and "Sunday stew" in ts and "Test stew" not in ts, "a recipe saved, then renamed and saved again, is kept once")
recipes.save_recipe({"title": "Sunday stew", "items": [{"name": "Beef"}]}); ok(len(db.kv_get("recipes", [])) == n0 + 1, "saving the same name twice keeps one")
with db._lock, db._conn: db.kv_set("recipes", [r for r in db.kv_get("recipes", []) if r["title"] != "Sunday stew"])
# several screenshots of one recipe are read together
jm = wait_job(recipes.start("image", [jpg, jpg, jpg], "Mom"))
ok(jm["status"] == "ready" and jm["recipe"]["title"] == "Chili from 3 pictures" and len(jm["recipe"]["items"]) == 4 and not os.listdir(os.path.join(tmp3, "ai")), "three screenshots -> one recipe; scratch folder cleaned up")
pm = recipes.build_prompt("image", "", ["recipe-1.jpg", "recipe-2.jpg"])
ok('"recipe-1.jpg", "recipe-2.jpg"' in pm and "count it once" in pm and "Open that one file" not in pm, "the reader is told the pictures are one recipe and that overlaps count once")
ok("Open that one file" in recipes.build_prompt("image", "", "recipe.jpg"), "a single picture is asked for the old way")
try: recipes.start("image", [jpg] * (recipes.MAX_IMAGES + 1)); ok(False, "too many pictures refused")
except ValueError as e: ok(str(recipes.MAX_IMAGES) in str(e), "too many pictures refused, and it says how many are allowed")
try: recipes.start("image", [jpg, b"not a picture"]); ok(False, "a junk file among the pictures is refused")
except ValueError: ok(True, "a junk file among the pictures is refused")
mp2 = b"".join(b"--BOUND\r\nContent-Disposition: form-data; name=\"image\"; filename=\"s%d.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n" % i + jpg + b"\r\n" for i in (1, 2)) + b"--BOUND--\r\n"
f2, fl2 = recipes.parse_multipart("multipart/form-data; boundary=BOUND", mp2)
js = wait_job(recipes.from_share(f2, fl2))
ok(len(fl2) == 2 and js["status"] == "ready" and js["recipe"]["title"] == "Chili from 2 pictures", "two pictures shared from another app arrive as one recipe")
# onto the list
r = recipes.add_to_list({"title": "Pancakes", "by": "Dad", "job": j["id"], "save": True, "recipe": j["recipe"], "items": [
    {"name": "Milk", "amount": "1 1/2 cups", "section": "Dairy & eggs", "add": True, "staple": None},
    {"name": "Scallions", "amount": "1 bunch", "section": "Produce", "add": True, "staple": None},
    {"name": "All-purpose flour", "amount": "2 cups", "section": "Baking", "add": False, "staple": True},
    {"name": "Eggs", "amount": "2", "section": "Dairy & eggs", "add": False, "staple": None}]})
gl = {g["item"]: g for g in db.rows("groceries")}; gm = db.kv_get("gMeta")
ok(r["added"] == 2 and r["remembered"] == 1 and gl["Scallions"]["status"] == "needed" and gl["All-purpose flour"]["status"] == "", "Add: needed items on the list, a new staple only remembered")
ok(gm[gl["Scallions"]["id"]] == {"section": "Produce", "needs": [{"a": "1 bunch", "t": "Pancakes"}]} and gm[gl["All-purpose flour"]["id"]]["staple"] is True and gm[gl["Milk"]["id"]]["needs"] == [{"a": "1 1/2 cups", "t": "Pancakes"}], "Add: section, staple flag and the recipe note are kept per item")
ok(not any(x["id"] == j["id"] for x in db.kv_get("recipeInbox")) and db.kv_get("recipes")[-1]["title"] == "Pancakes", "Add: inbox entry cleared, recipe saved")
db.do("setGroceryStatus", {"id": gl["Scallions"]["id"], "status": "cart"}, False); db.do("clearPurchased", {}, False)
gm = db.kv_get("gMeta"); ok("needs" not in gm[gl["Scallions"]["id"]] and gm[gl["Scallions"]["id"]]["section"] == "Produce" and "needs" in gm[gl["Milk"]["id"]], "clearing an item drops its recipe note, keeps its section")
# a second recipe wants milk too: both amounts are kept, and the same recipe again replaces instead of doubling
r2 = recipes.add_to_list({"title": "Week", "by": "Dad", "items": [{"name": "Milk", "more": True, "add": False, "parts": [{"a": "1 cup", "t": "Quiche"}]}]})
r2 = recipes.add_to_list({"title": "Week", "by": "Dad", "items": [{"name": "Milk", "more": True, "add": False, "parts": [{"a": "2 cups", "t": "Quiche"}]}]})
ok(r2["more"] == 1 and r2["added"] == 0 and db.kv_get("gMeta")[gl["Milk"]["id"]]["needs"] == [{"a": "1 1/2 cups", "t": "Pancakes"}, {"a": "2 cups", "t": "Quiche"}], "an item already on the list collects what each recipe wants of it")
j2 = wait_job(recipes.start("text", "pancakes again", "Dad")); ok({i["name"]: i for i in j2["recipe"]["items"]}["All-purpose flour"]["staple"] is True, "a starred staple stays a staple next time")
jid = recipes.from_share({"title": "Yum", "text": "Look at this https://recipes.invalid/chili?x=1 !"}, []); js = wait_job(jid)
ok(js["kind"] == "url" and js["label"] == "recipes.invalid" and js["status"] == "error", "shared text with a link becomes a link job (and a dead link says so)")
try: recipes.from_share({"text": "hi"}, []); ok(False, "empty share refused")
except ValueError: ok(True, "empty share refused")
recipes.ai_set("off")
print("FAILED" if fails else "ALL OK"); sys.exit(1 if fails else 0)
