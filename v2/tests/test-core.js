// v2 core flows on the demo data: wall + phone, every screen, the main actions.
const { chromium, devices } = require('playwright');
const URL = process.env.FQB2_URL || 'http://localhost:8090';
const assert = (c, m) => { if (!c) { console.log('  FAIL:', m); process.exitCode = 1; } else console.log('  ok:', m); };
(async () => { const b = await chromium.launch(); const errors = [];
  const wall = await b.newPage({ viewport: { width: 1920, height: 1080 } }); wall.on('pageerror', e => errors.push('WALL ' + e.message)); wall.on('console', m => { if (m.type() === 'error' && !/open-meteo|Failed to load resource/.test(m.text())) errors.push('WALL console: ' + m.text()); });
  const txt = async (sel) => ((await wall.textContent(sel)) || '').replace(/\s+/g, ' ').trim();
  const pin = async (p) => { for (const k of '1234') await p.click(`#pinpad [data-pin="${k}"]`); await p.waitForTimeout(600); };
  const type = async (p, text) => { await p.fill('#kb-input', text); await p.click('#kb-rows [data-k="done"]:visible'); await p.waitForTimeout(150); };
  await wall.goto(URL); await wall.waitForTimeout(2000);
  assert(!(await wall.evaluate(() => document.body.classList.contains('loading'))), 'wall loads');
  // --- quests: Ava does Make your bed, Max auto? no; parent approves; undo
  await wall.click('[data-screen="quests"]'); await wall.waitForTimeout(300);
  await wall.click('[data-kid="Ava"]'); const q1 = wall.locator('.quest', { hasText: 'Make your bed' }); await q1.click(); await wall.waitForTimeout(200); await wall.click('#m-ok'); await wall.waitForTimeout(800);
  assert((await q1.getAttribute('class')).includes('pending'), 'quest shows pending after tap');
  await q1.click(); await wall.waitForTimeout(200); assert(/Take it back/.test(await txt('#m-ok')), 'pending quest offers take back'); await wall.click('#m-cancel');
  // help
  const q2 = wall.locator('.quest', { hasText: 'Read for 20' }); await q2.click(); await wall.waitForTimeout(200); await wall.click('#m-alt'); await wall.waitForTimeout(800);
  assert(await q2.locator('.helpflag').count() === 1, 'help flag shows');
  // --- parent approvals
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300); await pin(wall);
  assert(await wall.locator('#pbody [data-review="approved"]').count() >= 2, 'approvals listed (quest + help)');
  await wall.locator('.qrow', { hasText: 'Make your bed' }).locator('[data-review="approved"]').click(); await wall.waitForTimeout(800);
  assert(/Undo/.test(await txt('.qrow:has-text("Make your bed")')), 'approved item in Recent with Undo');
  await wall.click('[data-screen="home"]'); await wall.waitForTimeout(200); assert(/Ava 5/.test((await txt('#leader')).replace(/\s+/g, ' ')) || /Ava.*5/.test(await txt('#leader')), 'Ava has 5 pts on home');
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300);
  await wall.locator('.qrow', { hasText: 'Make your bed' }).locator('[data-undo]').click(); await wall.waitForTimeout(200); await wall.click('#m-ok'); await wall.waitForTimeout(800);
  assert(await wall.locator('.qrow:has-text("Make your bed") [data-review]').count() === 2, 'undo put it back in waiting');
  // bonus + undo
  await wall.click('[data-ptab="bonus"]'); await wall.click('[data-bm="Max"]'); await wall.click('[data-bp="10"]'); await wall.click('[data-act="bonus-go"]'); await wall.waitForTimeout(800);
  assert(await wall.locator('#pbody .qrow [data-undo]').count() === 1, 'bonus listed with undo');
  await wall.locator('#pbody .qrow [data-undo]').click(); await wall.click('#m-ok'); await wall.waitForTimeout(800); assert(await wall.locator('#pbody .qrow').count() === 0, 'bonus undone');
  // dinner edit
  await wall.click('[data-ptab="dinner"]'); await wall.locator('.drow').nth(1).click(); await type(wall, 'Lasagna'); await wall.waitForTimeout(800);
  assert((await wall.locator('.drow .dm').nth(1).textContent()).includes('Lasagna'), 'dinner saved');
  // new quest via editor
  await wall.click('[data-ptab="quests"]'); await wall.click('[data-act="quest-add"]'); await wall.waitForTimeout(300); await type(wall, 'Water the garden'); await wall.click('[data-qpts="15"]'); await wall.click('[data-qrep="weekly"]'); await wall.click('[data-qauto="1"]'); await wall.click('#qe-save'); await wall.waitForTimeout(900);
  assert(/Water the garden/.test(await txt('#pbody')) && /auto-approve/.test(await txt('#pbody')), 'quest created with auto-approve');
  // custom intervals: pick days (today + one other), every 3 days, twice a week
  const dowNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], todayDow = new Date().getDay(), otherDow = (todayDow + 3) % 7;
  await wall.click('[data-act="quest-add"]'); await wall.waitForTimeout(300); await type(wall, 'Take out bins'); await wall.click('[data-qrep-days]'); await wall.waitForTimeout(150);
  assert(await wall.locator('#qe-days [data-qday]').count() === 7, 'day picker shows 7 days');
  for (const d of [1, 4]) if (await wall.locator(`#qe-days [data-qday="${d}"].on`).count()) await wall.click(`#qe-days [data-qday="${d}"]`); // clear the mon/thu default
  await wall.click(`#qe-days [data-qday="${todayDow}"]`); await wall.click(`#qe-days [data-qday="${otherDow}"]`); await wall.waitForTimeout(150);
  assert((await txt('#qe-hint')).includes(dowNames[todayDow]) && (await txt('#qe-hint')).includes(dowNames[otherDow]), 'hint names the picked days');
  await wall.click('#qe-save'); await wall.waitForTimeout(900);
  assert(new RegExp(dowNames[todayDow] + '.*' + dowNames[otherDow] + '|' + dowNames[otherDow] + '.*' + dowNames[todayDow]).test(await txt('#pbody')), 'quest list shows the picked days');
  await wall.click('[data-act="quest-add"]'); await wall.waitForTimeout(300); await type(wall, 'Vacuum room'); await wall.click('[data-qrep-every]'); await wall.waitForTimeout(200); await type(wall, '3'); await wall.waitForTimeout(150);
  assert(/Every 3 days/.test(await txt('#qe-repeat')), 'every-3-days chip set'); await wall.click('#qe-save'); await wall.waitForTimeout(900);
  await wall.click('[data-act="quest-add"]'); await wall.waitForTimeout(300); await type(wall, 'Practice piano'); await wall.click('[data-qrep-week]'); await wall.waitForTimeout(200); await type(wall, '2'); await wall.waitForTimeout(150);
  assert(/Twice a week/.test(await txt('#qe-repeat')), 'twice-a-week chip set'); await wall.click('#qe-save'); await wall.waitForTimeout(900);
  assert(/Every 3 days/.test(await txt('#pbody')) && /Twice a week/.test(await txt('#pbody')), 'custom intervals saved and listed');
  // kid side: the day-picked quest shows today, twice-a-week shows a 0 of 2 counter, and it stays available after one completion
  await wall.click('[data-screen="quests"]'); await wall.waitForTimeout(300); await wall.click('[data-kid="Ava"]'); await wall.waitForTimeout(200);
  assert(await wall.locator('.quest', { hasText: 'Take out bins' }).count() === 1, 'day-picked quest visible on a picked day');
  const piano = wall.locator('.quest', { hasText: 'Practice piano' }); assert(/0 of 2 this week/.test(await piano.textContent()), 'twice-a-week shows 0 of 2');
  await piano.click(); await wall.waitForTimeout(200); await wall.click('#m-ok'); await wall.waitForTimeout(800);
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300); await wall.click('[data-ptab="queue"]'); await wall.waitForTimeout(200); await wall.locator('.qrow', { hasText: 'Practice piano' }).locator('[data-review="approved"]').click(); await wall.waitForTimeout(800);
  await wall.click('[data-screen="quests"]'); await wall.waitForTimeout(300); await wall.click('[data-kid="Ava"]'); await wall.waitForTimeout(200);
  assert(/1 of 2 this week/.test(await piano.textContent()) && !(await piano.getAttribute('class')).includes('done'), 'twice-a-week still available after one approval (1 of 2)');
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300); await wall.click('[data-ptab="quests"]'); await wall.waitForTimeout(200);
  // --- missed quests: penalties, approvals, board alert, editors, sound settings
  const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };  // local date, like the server
  await wall.evaluate(async (since) => {
    const post = (u, b) => fetch(u, { method: 'POST', body: JSON.stringify(b) }).then(r => r.json());
    const qs = Object.fromEntries(FQB.state.quests.map(q => [q.id, since]));
    await post('/api/x', { op: 'set', key: 'questSince', value: qs });
    await post('/api/x', { op: 'set', key: 'penaltyCfg', value: { enabled: true, ladder: [0, 5, 10], cadence: 'period', floor: false, auto: false, route: 'both', cap: 0 } });
    return post('/api/penalties/run', {});
  }, ago(10));
  await wall.evaluate(() => FQB.refreshNow()); await wall.waitForTimeout(600);
  await wall.click('[data-ptab="queue"]'); await wall.waitForTimeout(300);
  const propRows = await wall.locator('#pbody .qrow.penalty [data-review="approved"]').count();
  assert(propRows >= 2 && /Proposed penalty/.test(await txt('#pbody')) && /missed 10 in a row/.test(await txt('#pbody')), 'missed daily quests -> proposed penalties in Approvals');
  await wall.locator('#pbody .qrow.penalty [data-review="rejected"]').first().click(); await wall.waitForTimeout(800);
  assert(/forgiven/.test(await txt('#pbody')), 'Forgive -> recorded as forgiven');
  await wall.locator('#pbody .qrow.penalty [data-review="approved"]').first().click(); await wall.waitForTimeout(800);
  assert(/Penalty.*applied/.test(await txt('#pbody')) && await wall.locator('#pbody .qrow.penalty [data-review="approved"]').count() === propRows - 2, 'Apply -> penalty applied, leaves the queue');
  // the board notice
  await wall.click('[data-screen="home"]'); await wall.waitForTimeout(500);
  assert(await wall.locator('#alerts.on').count() === 1 && (await wall.locator('#alerts .alert-card, #alerts .alert-strip').count()) >= 1, 'home shows the missed-quest notice');
  assert(await wall.evaluate(() => document.body.classList.contains('on-home') && getComputedStyle(document.querySelector('#alerts')).display === 'flex'), 'notice is visible on the home screen');
  await wall.locator('#alerts [data-member="Ava"]').first().click(); await wall.waitForTimeout(400);
  assert(await wall.evaluate(() => FQB.screen === 'quests' && FQB.kid === 'Ava'), 'tapping the notice opens that kid’s quests');
  assert(await wall.locator('.quest.alerted .late.penalty').count() >= 1 && /−10 if not done today/.test(await txt('#quest-grid')), 'late quest card shows the penalty badge');
  // family default editor
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300); await wall.click('[data-ptab="family"]'); await wall.waitForTimeout(200);
  assert(/Missed quests/.test(await txt('#pbody')) && /warning, −5, −10/.test(await txt('#pbody')), 'Family tab summarises the penalty ladder');
  await wall.click('[data-fx="pen-edit"]'); await wall.waitForTimeout(300);
  assert(await wall.locator('#pen-ed.open').count() === 1, 'penalty editor opens');
  await wall.click('[data-pelad="1"]'); await wall.waitForTimeout(100);
  assert(/keeps growing/.test(await txt('#pe-body')), 'preset picked: ladder keeps growing');
  await wall.click('[data-pe="cadence:everyN"]'); await wall.click('[data-pe="grace:1"]'); await wall.click('[data-pe="cap:50"]'); await wall.waitForTimeout(100);
  await wall.click('#pe-save'); await wall.waitForTimeout(1200); 
  assert(/−15, −20…/.test(await txt('#pbody')) && /1 free miss, then every 2nd miss/.test(await txt('#pbody')) && /max −50 per run/.test(await txt('#pbody')), 'family default saved and summarised');
  // per-quest custom rules
  await wall.click('[data-ptab="quests"]'); await wall.waitForTimeout(200); await wall.locator('.prow', { hasText: 'Water the garden' }).click(); await wall.waitForTimeout(300);
  assert(await wall.locator('#qe-pen [data-qpen]').count() === 3, 'quest editor has the If-missed choices');
  await wall.click('[data-qpen="custom"]'); await wall.waitForTimeout(300);
  assert(await wall.locator('#pen-ed.open').count() === 1 && /Water the garden/.test(await txt('#pe-title')), 'custom opens the editor for this quest');
  await wall.click('[data-pe="auto:1"]'); await wall.click('[data-pe="route:board"]'); await wall.click('#pe-save'); await wall.waitForTimeout(300);
  assert(/taken automatically/.test(await txt('#qe-penhint')) && /Board/.test(await txt('#qe-penhint')), 'quest hint reflects the custom rules');
  await wall.click('#qe-save'); await wall.waitForTimeout(1200);
  assert(/Water the garden[\s\S]*⚠️ penalties/.test(await txt('#pbody')), 'quest list marks the quest as having penalties');
  // settings: alerts & sounds
  await wall.click('[data-ptab="settings"]'); await wall.waitForTimeout(200);
  assert(/Board alerts & sounds/.test(await txt('#pbody')) && await wall.locator('[data-act="snd-test-pi"]').count() === 1 && await wall.locator('#snd-vol').count() === 1, 'settings has sound test and Pi volume');
  await wall.click('[data-pban="penalty:flash"]'); await wall.waitForTimeout(800);
  assert((await wall.locator('[data-pban="penalty:flash"]').getAttribute('class')).includes('on'), 'animation toggle saves');
  await wall.click('[data-act="snd-test-here"]'); await wall.click('[data-act="snd-probe"]'); await wall.waitForTimeout(800);
  assert(/Pi audio/.test(await txt('#snd-info')), 'Check Pi audio reports back');
  await wall.click('[data-act="alert-preview-penalty"]'); await wall.waitForTimeout(700);
  const demo = wall.locator('#alerts .alert-card.penalty');
  assert(await demo.count() === 1 && /an-glow/.test(await demo.getAttribute('class')) && /an-flash/.test(await demo.getAttribute('class')) && /−5 points/.test(await demo.textContent()), 'preview shows a penalty notice with the chosen effects');
  await wall.click('[data-screen="parent"]'); await wall.waitForTimeout(300);
  // family: add member
  await wall.click('[data-ptab="family"]'); await wall.click('[data-act="member-add"]'); await wall.waitForTimeout(300); await type(wall, 'Zoe'); await wall.click('#me-save'); await wall.waitForTimeout(900);
  assert(/Zoe/.test(await txt('#pbody')), 'member added');
  // settings: calendar feed add (bad url rejected), pin change flow skipped
  await wall.click('[data-ptab="settings"]'); assert(/Import from v1/.test(await txt('#pbody')), 'settings has import');
  // --- recipe reader: pick the (stand-in) AI and test it
  await wall.waitForTimeout(600);
  assert(/Recipe reader/.test(await txt('#pbody')) && await wall.locator('[data-aiprov="custom"]').count() === 1 && await wall.locator('[data-aiprov="agy"]').count() === 1, 'settings offers the recipe readers');
  await wall.click('[data-aiprov="custom"]'); await wall.waitForTimeout(900);
  assert((await wall.locator('[data-aiprov="custom"]').getAttribute('class')).includes('on'), 'reader chosen');
  await wall.click('[data-act="ai-test"]'); await wall.waitForFunction(() => /answered in/.test(document.querySelector('#ai-info').textContent), null, { timeout: 20000 });
  assert(/found \d+ ingredients/.test(await txt('#ai-info')) && /Picture test: read/.test(await txt('#ai-info')), 'Test the reader reports what it found, text and picture');
  // --- groceries (Keep-style list: type → suggestions from memory → check off → tags)
  await wall.click('[data-screen="groceries"]'); await wall.waitForTimeout(300);
  const nOpen = await wall.locator('#groc-items .krow:not(.done)').count(); assert(nOpen > 3, 'list shows items to get');
  await wall.click('#groc-add'); await wall.waitForTimeout(300); await wall.fill('#kb-input', 'mi'); await wall.evaluate(() => KB.sugg()); await wall.waitForTimeout(100);
  assert(await wall.locator('#kb-sugg [data-sg]').count() >= 1 && /Milk/i.test(await txt('#kb-sugg')), 'typing shows memory suggestions');
  await wall.fill('#kb-input', 'Oat milk'); await wall.click('#kb-rows [data-k="done"]:visible'); await wall.waitForTimeout(900);
  assert(await wall.locator('#groc-items .krow', { hasText: 'Oat milk' }).count() === 1, 'typed item lands on the list');
  assert(await wall.locator('#kb.open').count() === 1, 'keyboard asks for another'); await wall.click('#kb-rows [data-k="cancel"]:visible'); await wall.waitForTimeout(200);
  // tag it with a store from the row
  const oat = wall.locator('#groc-items .krow', { hasText: 'Oat milk' });
  await oat.locator('[data-tagedit]').click(); await wall.waitForTimeout(200); assert(await wall.locator('.ktagrow').count() === 1, 'tag row opens');
  await wall.locator('.ktagrow [data-tagtoggle="costco"]').click(); await wall.waitForTimeout(800);
  assert(/Costco/.test(await oat.textContent()), 'store tag added to the item');
  await wall.locator('.ktagrow [data-tagclose]').click(); await wall.waitForTimeout(100);
  // filter by store: tagged first, untagged greyed under "might be here too"
  await wall.click('#gfilters [data-store="costco"]'); await wall.waitForTimeout(200);
  assert(await wall.locator('#groc-items .klist:not(.maybe) .krow', { hasText: 'Oat milk' }).count() === 1 && await wall.locator('#groc-items .klist.maybe .krow').count() >= 1 && /Might be here too/.test(await txt('#groc-items')), 'store filter: tagged items, then untagged greyed');
  await wall.click('#gfilters [data-store=""]'); await wall.waitForTimeout(200);
  // check off → Checked section → uncheck
  await oat.locator('[data-check]').first().click(); await wall.waitForTimeout(900);
  assert(/Checked · 1/.test(await txt('#groc-items')) && await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Oat milk' }).count() === 0, 'checked item moves to Checked');
  await wall.click('[data-toggle-checked]'); await wall.waitForTimeout(200); await wall.locator('.kdone .krow', { hasText: 'Oat milk' }).locator('[data-check]').first().click(); await wall.waitForTimeout(900);
  assert(await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Oat milk' }).count() === 1, 'unchecked comes back');
  // re-typing a checked item puts it back; memory view adds with a tap
  await oat.locator('[data-check]').first().click(); await wall.waitForTimeout(600);
  await wall.click('#groc-add'); await wall.waitForTimeout(300); await wall.fill('#kb-input', 'oat milk'); await wall.click('#kb-rows [data-k="done"]:visible'); await wall.waitForTimeout(900); await wall.click('#kb-rows [data-k="cancel"]:visible');
  assert(await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Oat milk' }).count() === 1, 'typing a checked item puts it back on the list');
  await wall.click('#groc-mem'); await wall.waitForTimeout(300); assert(await wall.locator('.gchip').count() > 5 && /Back to the list/.test(await txt('#groc-mem')), 'memory view lists everything');
  const memChip = wall.locator('.gchip:not(.needed):not(.cart)').first(); const memName = (await memChip.locator('.name').textContent()).trim(); await memChip.click(); await wall.waitForTimeout(900);
  await wall.click('#groc-mem'); await wall.waitForTimeout(300); assert(await wall.locator('#groc-items .krow:not(.done)', { hasText: memName }).count() === 1, 'tap in memory → on the list');
  // clear checked
  await wall.locator('#groc-items .krow:not(.done) [data-check]').first().click(); await wall.waitForTimeout(700); if (!await wall.locator('.kdone.open').count()) await wall.click('[data-toggle-checked]'); await wall.waitForTimeout(200);
  await wall.click('[data-clear-checked]'); await wall.waitForTimeout(900); assert(!/Checked ·/.test(await txt('#groc-items')), 'clear checked empties the section');
  // --- recipes: text → inbox → review → list; photo; saved; share
  await wall.click('[data-gview="recipes"]'); await wall.waitForTimeout(300);
  assert(await wall.locator('.rec-add [data-rec-new]').count() === 3 && /Saved recipes/.test(await txt('#groc-items')), 'Recipes tab under Shop');
  await wall.click('[data-rec-new="text"]'); await wall.waitForTimeout(300); await wall.fill('#kb-area', 'Pancakes\n2 cups flour\n2 eggs\n1 1/2 cups milk\n1 bunch scallions'); await wall.click('#kb-rows [data-k="done"]:visible');
  await wall.waitForSelector('.rjob.ready', { timeout: 20000 });
  assert(/Pancakes/.test(await wall.textContent('.rjob.ready')) && /4 ingredients/.test(await wall.textContent('.rjob.ready')), 'recipe read and waiting in the inbox');
  assert(/1/.test(await wall.textContent('[data-gview="recipes"] .n')), 'Recipes tab shows one to review');
  await wall.click('.rjob.ready [data-rec-open]'); await wall.waitForTimeout(300);
  assert(await wall.locator('#recipe-ed.open').count() === 1 && /Pancakes/.test(await txt('#rv-title')), 'review sheet opens');
  const rvRow = (name) => wall.locator('#rv-body .rvrow', { hasText: name });
  assert((await rvRow('Scallions').getAttribute('class')).includes('add') && !(await rvRow('All-purpose flour').getAttribute('class')).includes('add'), 'needs are ticked, staples start under probably-have');
  assert(/Need to get · \d/.test(await txt('#rv-body')) && /Probably have · 1/.test(await txt('#rv-body')) && /new/.test(await rvRow('Scallions').textContent()), 'grouped: need / probably have; new items marked');
  await rvRow('All-purpose flour').locator('[data-rv-toggle]').click(); await wall.waitForTimeout(100);
  assert((await rvRow('All-purpose flour').getAttribute('class')).includes('add') && /Need to get · 2/.test(await txt('#rv-body')), 'tap moves an item from have to need');
  await rvRow('All-purpose flour').locator('[data-rv-star]').click(); await wall.waitForTimeout(100);
  assert(!(await rvRow('All-purpose flour').getAttribute('class')).includes('add') && (await rvRow('All-purpose flour').locator('[data-rv-star]').getAttribute('class')).includes('on'), '☆ marks a staple and moves it back to have');
  await rvRow('Scallions').locator('[data-rv-sec]').click(); await wall.waitForTimeout(200); await wall.click('#m-body [data-pick="Asian foods"]'); await wall.waitForTimeout(200);
  assert(/Asian foods/.test(await rvRow('Scallions').textContent()), 'section can be corrected');
  const nAdd = +(await txt('#rv-add')).match(/\d+/)[0];
  await wall.click('#rv-add'); await wall.waitForTimeout(1500);
  assert(await wall.locator('#recipe-ed.open').count() === 0 && await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Scallions' }).count() === 1 && /1 bunch · Pancakes/.test(await wall.locator('#groc-items .krow', { hasText: 'Scallions' }).textContent()), `added ${nAdd}: on the list with what the recipe wants it for`);
  assert(await wall.locator('#groc-items .krow:not(.done)', { hasText: 'All-purpose flour' }).count() === 0, 'a staple was not added');
  await wall.click('#gfilters [data-bysec]'); await wall.waitForTimeout(200);
  assert(await wall.locator('#groc-items .khead.sec').count() >= 2 && /Asian foods/.test(await txt('#groc-items')) && /Produce/.test(await txt('#groc-items')), 'list groups by store section');
  await wall.click('#gfilters [data-bysec]');
  await wall.click('[data-gview="recipes"]'); await wall.waitForTimeout(300);
  assert(await wall.locator('.rjob').count() === 0 && await wall.locator('.krow.rsaved', { hasText: 'Pancakes' }).count() === 1, 'inbox cleared, recipe saved for next time');
  await wall.click('.krow.rsaved [data-rec-saved]'); await wall.waitForTimeout(300);
  assert(/saved recipe/.test(await txt('#rv-sub')) && /Already on the list · \d/.test(await txt('#rv-body')), 'cook a saved recipe again: knows what is already on the list');
  assert((await rvRow('Scallions').getAttribute('class')).includes('onlist'), 'an unchecked item still to buy counts as on the list');
  await wall.click('[data-close="recipe-ed"]');
  // checked off is NOT "on the list": cook it again and the checked item is back under need
  await wall.click('[data-gview=""]'); await wall.waitForTimeout(300);
  await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Scallions' }).locator('[data-check]').first().click(); await wall.waitForTimeout(900);
  await wall.click('[data-gview="recipes"]'); await wall.waitForTimeout(300);
  await wall.click('.krow.rsaved [data-rec-saved]'); await wall.waitForTimeout(300);
  const scCls = await rvRow('Scallions').getAttribute('class');
  assert(!scCls.includes('onlist') && scCls.includes('add') && !/Already on the list[^]*Scallions/.test(await txt('#rv-body')), 'a checked-off item is not “already on the list”; it is offered under need');
  await wall.click('#rv-add'); await wall.waitForTimeout(1500);
  assert(await wall.locator('#groc-items .krow:not(.done)', { hasText: 'Scallions' }).count() === 1 && !/;/.test(await wall.locator('#groc-items .krow', { hasText: 'Scallions' }).textContent()), 'adding it puts it back on the to-buy list with a fresh note');
  // a photo (1x1 PNG is enough for the stand-in reader)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await wall.setInputFiles('#rec-file', { name: 'recipe.png', mimeType: 'image/png', buffer: png });
  await wall.waitForSelector('.rjob.ready', { timeout: 20000 });
  assert(/Grandma's chili/.test(await wall.textContent('.rjob.ready')), 'photo → read by the AI reader → inbox');
  // Save recipe is an action: it saves on the spot, even if you then cancel without adding anything
  await wall.click('.rjob.ready [data-rec-open]'); await wall.waitForTimeout(300);
  assert(/Save recipe/.test(await txt('#rv-save')), 'review sheet offers Save recipe');
  await wall.click('[data-rv-save]'); await wall.waitForTimeout(900);
  assert(/Saved/.test(await txt('#rv-save')) && await wall.locator('[data-rv-save]').count() === 0, 'tapping it shows Saved (no switch to flip back off)');
  await wall.click('[data-close="recipe-ed"]'); await wall.waitForTimeout(300);
  assert(await wall.locator('.krow.rsaved', { hasText: "Grandma's chili" }).count() === 1, 'the recipe is under Saved recipes after Save + Cancel');
  await wall.click('.rjob.ready [data-rec-drop]'); await wall.waitForTimeout(600); assert(await wall.locator('.rjob').count() === 0, 'inbox entry dismissed');
  assert(await wall.locator('.krow.rsaved', { hasText: "Grandma's chili" }).count() === 1, 'dismissing the inbox entry leaves the saved recipe alone');
  // three screenshots of one long recipe, picked together
  await wall.setInputFiles('#rec-file', [1, 2, 3].map(i => ({ name: `shot${i}.png`, mimeType: 'image/png', buffer: png })));
  await wall.waitForSelector('.rjob.ready', { timeout: 20000 });
  assert(await wall.locator('.rjob').count() === 1 && /Chili from 3 pictures/.test(await wall.textContent('.rjob.ready')), 'three screenshots picked together → one recipe in the inbox');
  await wall.click('.rjob.ready [data-rec-drop]'); await wall.waitForTimeout(600);
  await wall.setInputFiles('#rec-file', [1, 2, 3, 4, 5, 6, 7].map(i => ({ name: `shot${i}.png`, mimeType: 'image/png', buffer: png }))); await wall.waitForTimeout(500);
  assert(await wall.locator('.rjob').count() === 0, 'seven pictures: refused with a message, nothing sent');
  // amounts add up
  const sums = await wall.evaluate(() => [sumAmounts(['2', '3']), sumAmounts(['1 cup', '1 1/2 cups']), sumAmounts(['½ cup', '1/4 cup']), sumAmounts(['2 cups', '3 tbsp']), sumAmounts(['1 can (14 oz)', '2 large']), sumAmounts(['1 lb']), sumAmounts(['2 cloves', '1 clove', '']),
    needText({ needs: [{ a: '2', t: 'A' }, { a: '3', t: 'B' }, { a: '1', t: 'C' }] })]);
  assert(JSON.stringify(sums) === JSON.stringify(['5', '2½ cups', '¾ cup', '2 cups + 3 tbsp', '2 + 1 can (14 oz)', '1 lb', '3 cloves', '6 · A, B +1']), 'amounts add up: ' + JSON.stringify(sums));
  // the week: pick recipes, see everything added together, add it to the list
  for (const [t, eggs, cream] of [['Plan A', '2', '1 cup'], ['Plan B', '3', '1 1/2 cups']])
    await wall.request.post(URL + '/api/recipe/save', { data: { recipe: { title: t, items: [{ name: 'Quail eggs', amount: eggs, section: 'Dairy & eggs' }, { name: 'Oat cream', amount: cream, section: 'Dairy & eggs' }] } } });
  await wall.evaluate(async () => { await Sync.refresh(); render(); }); await wall.waitForTimeout(300);
  assert(await wall.locator('[data-rec-plan]').count() === 0, 'no week card until something is picked');
  await wall.locator('.krow.rsaved', { hasText: 'Plan A' }).locator('[data-rec-week]').click(); await wall.waitForTimeout(200);
  await wall.locator('.krow.rsaved', { hasText: 'Plan B' }).locator('[data-rec-week]').click(); await wall.waitForTimeout(200);
  assert(/2 recipes this week/.test(await wall.textContent('.rweek')) && await wall.locator('.ktag.wk.on').count() === 2, 'two recipes picked for the week');
  await wall.click('[data-rec-plan]'); await wall.waitForTimeout(300);
  assert(/This week · 2 recipes/.test(await txt('#rv-title')) && /5 · Plan A, Plan B/.test(await rvRow('Quail eggs').textContent()) && /2½ cups/.test(await rvRow('Oat cream').textContent()) && await wall.locator('[data-rv-save]').count() === 0, 'week review adds the same ingredient up across recipes');
  await wall.click('#rv-add'); await wall.waitForTimeout(1500);
  assert(/5 · Plan A, Plan B/.test(await wall.locator('#groc-items .krow', { hasText: 'Quail eggs' }).textContent()) && /2½ cups · Plan A, Plan B/.test(await wall.locator('#groc-items .krow', { hasText: 'Oat cream' }).textContent()), 'the list shows the total and which recipes want it');
  // a third recipe later in the week adds to what is already on the list
  await wall.request.post(URL + '/api/recipe/save', { data: { recipe: { title: 'Plan C', items: [{ name: 'Quail eggs', amount: '4', section: 'Dairy & eggs' }] } } });
  await wall.evaluate(async () => { await Sync.refresh(); S.gtab = 'recipes'; render(); }); await wall.waitForTimeout(300);
  await wall.locator('.krow.rsaved', { hasText: 'Plan C' }).locator('[data-rec-saved]').click(); await wall.waitForTimeout(300);
  assert((await rvRow('Quail eggs').getAttribute('class')).includes('onlist'), 'already on the list');
  await wall.click('#rv-add'); await wall.waitForTimeout(1500);
  assert(/9 · Plan A, Plan B \+1/.test(await wall.locator('#groc-items .krow', { hasText: 'Quail eggs' }).textContent()), 'cooking one more recipe adds its amount to the item already on the list');
  await wall.evaluate(() => { S.gtab = 'recipes'; render(); }); await wall.waitForTimeout(200);
  await wall.click('[data-rec-planclear]'); await wall.waitForTimeout(300); assert(await wall.locator('[data-rec-plan]').count() === 0, 'week cleared');
  // shared from another app (Android share sheet posts here)
  const shr = await wall.request.post(URL + '/share', { multipart: { title: 'Dinner', image: { name: 's.png', mimeType: 'image/png', buffer: png } }, maxRedirects: 0 });
  assert(shr.status() === 303 && /#go\/groceries\/recipes/.test(shr.headers()['location'] || ''), 'share target accepts a picture and sends you to Recipes');
  await wall.goto(URL + '/share?text=' + encodeURIComponent('try this https://recipes.invalid/soup')); await wall.waitForTimeout(2500);
  assert(await wall.evaluate(() => FQB.screen === 'groceries' && FQB.gtab === 'recipes'), 'a shared link opens the board on Recipes');
  assert(await wall.locator('.rjob.ready').count() === 1 && await wall.locator('.rjob.err').count() === 1 && /recipes\.invalid/.test(await wall.textContent('.rjob.err')), 'shared picture is ready; the dead link explains itself');
  // --- todo
  await wall.click('[data-screen="todo"]'); await wall.click('#todo-add'); await wall.waitForTimeout(300); await type(wall, 'Call the plumber #house'); await wall.click('[data-due]:nth-child(2)'); await wall.click('#te-save'); await wall.waitForTimeout(900);
  assert(/Call the plumber/.test(await txt('#todo-list')) && /#house/.test(await txt('#todo-list')), 'todo added with hashtag');
  // --- calendar: add event tomorrow, see it on home
  await wall.click('[data-screen="calendar"]'); await wall.click('#cal-add'); await wall.waitForTimeout(300); await type(wall, 'Piano recital'); await wall.click('[data-edate]:nth-child(2)'); await wall.click('[data-etime="17:00"]'); await wall.click('#ee-save'); await wall.waitForTimeout(900);
  assert(/Piano recital/.test(await txt('#cal-wrap')), 'board event on calendar');
  await wall.click('[data-calview="month"]'); await wall.waitForTimeout(200); assert(await wall.locator('.mcell').count() === 42, 'month view renders'); await wall.click('[data-calview="week"]');
  // --- note on home
  await wall.click('[data-screen="home"]'); await wall.click('[data-act="note-add"]'); await wall.waitForTimeout(300); await wall.fill('#kb-area', 'Cleats are in the car'); await wall.click('#kb-rows [data-k="done"]:visible'); await wall.waitForTimeout(600);
  assert(await wall.locator('.note-card', { hasText: 'Cleats' }).count() === 1, 'note posted');
  await wall.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/v2-core-home.png' : '/tmp/v2-core-home.png' });
  // --- phone
  const ph = await (await b.newContext({ ...devices['Pixel 7'] })).newPage(); ph.on('pageerror', e => errors.push('PHONE ' + e.message));
  await ph.goto(URL); await ph.waitForTimeout(2000); await ph.click('[data-pick="Dad"]'); await ph.waitForTimeout(300);
  await ph.click('[data-screen="groceries"]'); await ph.waitForTimeout(300);
  const nStore = await ph.locator('#groc-items .krow:not(.done)').count(); assert(nStore > 3, 'phone shows the list');
  await ph.locator('#groc-items .krow:not(.done) [data-check]').first().click(); await ph.waitForTimeout(1500); assert(await ph.locator('#groc-items .krow:not(.done)').count() === nStore - 1 && /Checked · /.test(await ph.textContent('.clhd')), 'phone: checked item drops into Checked');
  await ph.click('[data-toggle-checked]'); await ph.locator('.kdone .krow [data-check]').first().click(); await ph.waitForTimeout(1500); assert(await ph.locator('#groc-items .krow:not(.done)').count() === nStore, 'phone: unchecked from Checked');
  await ph.click('[data-screen="parent"]'); await ph.waitForTimeout(400); assert(await ph.locator('#pinpad.open').count() === 1 && await ph.locator('#pin-remember').isVisible(), 'phone PIN with remember');
  await pin(ph); assert(await ph.locator('.ptab').count() >= 6, 'phone parent unlocked');
  await ph.reload(); await ph.waitForTimeout(2000); await ph.click('[data-screen="parent"]'); await ph.waitForTimeout(400); assert(await ph.locator('#pinpad.open').count() === 0, 'phone stays unlocked after reload');
  await ph.click('[data-screen="messages"]'); await ph.waitForTimeout(300); await ph.click('[data-newchat]'); await ph.waitForTimeout(300); await ph.click('[data-pick="Ava"]'); await ph.waitForTimeout(300); await ph.click('[data-mquick="👍 Yes"]'); await ph.waitForTimeout(1200);
  assert(await ph.locator('#thread .bub.me').count() === 1, 'phone sent a message');
  await wall.click('[data-screen="messages"]'); await wall.waitForTimeout(300); await wall.waitForTimeout(3000); assert(/Ava & Dad/.test(await txt('#chat-list')), 'wall sees the conversation');
  console.log('ERRORS:', errors.length ? errors : 'none'); if (errors.length) process.exitCode = 1; await b.close(); })();
