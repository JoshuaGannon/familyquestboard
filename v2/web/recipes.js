/* Family Quest Board v2 — Recipes (under Shop): send a recipe as a photo, a screenshot, a link or pasted text;
   the Pi reads it (recipes.py) and leaves it in the inbox; review it here, then add what's needed to the list. */
'use strict';

const Rec = {
  inbox() { return (X.get('recipeInbox', []) || []).filter(j => j && j.id).slice().reverse(); },
  saved() { return (X.get('recipes', []) || []).filter(r => r && r.id).slice().sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { sensitivity: 'base' })); },
  ready() { return this.inbox().filter(j => j.status === 'ready').length; },
  working() { return this.inbox().some(j => j.status === 'working'); },
  ai() { return (X.get('_ai', {}) || {}).provider || 'off'; },
  // this week's picks: saved recipes ticked "Week". Their ingredients are added up in one review.
  plan() { const ids = X.get('recipePlan', []) || []; return this.saved().filter(r => ids.includes(r.id)); },
  inPlan(id) { return (X.get('recipePlan', []) || []).includes(id); },
  togglePlan(id) { const ids = (X.get('recipePlan', []) || []).filter(x => this.saved().some(r => r.id === x)); X.op({ op: 'set', key: 'recipePlan', value: ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id) }); render(); },
  clearPlan() { X.op({ op: 'set', key: 'recipePlan', value: [] }); render(); },
  aiName() { return { agy: 'Antigravity', claude: 'Claude', codex: 'Codex', custom: 'the custom reader' }[this.ai()] || ''; },
  // the Recipes view (drawn into #groc-items)
  html() {
    const inbox = this.inbox(), saved = this.saved(), ai = this.ai() !== 'off', plan = this.plan();
    const week = plan.length ? `<div class="khead">This week</div><div class="rjob rweek"><button class="rmain" data-rec-plan><span class="ri">🗓</span><span class="rt"><b>${plan.length} recipe${plan.length === 1 ? '' : 's'} this week</b><small>${esc(plan.map(r => r.title).join(' · '))}</small></span><span class="rgo">What to buy ›</span></button><button class="rx" data-rec-planclear title="Clear the week">✕</button></div>`
      : saved.length ? '<div class="note hint rec-how">Planning the week? Tap <b>＋ Week</b> on each recipe you’ll cook, then see everything added up: how many eggs, how much milk.</div>' : '';
    const job = (j) => {
      const who = j.by ? ` · ${esc(j.by)}` : '';
      if (j.status === 'working') return `<div class="rjob working"><span class="ri rspin">⏳</span><span class="rt"><b>Reading ${esc(j.label || 'recipe')}…</b><small>${ai ? `${esc(this.aiName())} is working on it — usually under a minute` : 'one moment'}${who}</small></span><button class="rx" data-rec-drop="${esc(j.id)}">✕</button></div>`;
      if (j.status === 'error') return `<div class="rjob err"><span class="ri">⚠️</span><span class="rt"><b>${esc(j.label || 'Recipe')}</b><small>${esc(j.error || 'Couldn’t read that')}</small>${j.kind === 'url' ? '<button class="btn sm rshot" data-rec-new="photo">📷 Send a screenshot instead</button>' : ''}</span><button class="rx" data-rec-drop="${esc(j.id)}">✕</button></div>`;
      const n = (j.recipe && j.recipe.items || []).length;
      return `<div class="rjob ready"><button class="rmain" data-rec-open="${esc(j.id)}"><span class="ri">🍳</span><span class="rt"><b>${esc(j.recipe && j.recipe.title || j.label || 'Recipe')}</b><small>${n} ingredient${n === 1 ? '' : 's'} · tap to review${who}</small></span><span class="rgo">Review ›</span></button><button class="rx" data-rec-drop="${esc(j.id)}">✕</button></div>`;
    };
    return `<div class="rec-add"><button class="btn primary" data-rec-new="photo">📷 Photo or screenshot</button><button class="btn" data-rec-new="link">🔗 Paste a link</button><button class="btn" data-rec-new="text">📝 Paste text</button></div>
      <div class="note hint rec-how">${ai ? `Send a recipe and ${esc(this.aiName())} works out what to buy, which store section it’s in, and what you probably already have. Nothing goes on the list until you say so. Recipe too long for one screenshot? Pick up to ${this.MAX} pictures at once and they’re read as one recipe.` : 'Links and pasted text work with the basic reader. <b>Photos and screenshots need the AI reader</b> — a parent can turn it on under Parents → Settings → Recipe reader.'}${isPhone() ? ' You can also <b>share</b> a link or screenshot from any app straight to Quest Board.' : ''}</div>
      ${inbox.length ? `<div class="khead">To review</div>${inbox.map(job).join('')}` : ''}
      ${week}
      <div class="khead">Saved recipes${saved.length ? ` · ${saved.length}` : ''}</div>
      ${saved.length ? `<div class="klist">${saved.map(r => `<div class="krow rsaved" data-rec-id="${esc(r.id)}"><button class="kmain" data-rec-saved="${esc(r.id)}"><span class="ktext"><span class="name">🍳 ${esc(r.title)}</span><span class="sub">${(r.items || []).length} ingredients${r.servings ? ` · serves ${esc(r.servings)}` : ''}${r.source ? ` · ${esc(hostOf(r.source))}` : ''}</span></span><span class="rgo">Cook this ›</span></button><button class="ktag wk ${this.inPlan(r.id) ? 'on' : ''}" data-rec-week="${esc(r.id)}">${this.inPlan(r.id) ? '✓ Week' : '＋ Week'}</button><button class="ktag add" data-rec-del="${esc(r.id)}">🗑</button></div>`).join('')}</div>` : '<div class="empty" style="padding:22px 12px;font-size:16px">Nothing saved yet. Recipes you add from are kept here for next time.</div>'}`;
  },
  async send(body, label) {
    try { await api('/api/recipe/import', Object.assign({ by: Me.who() }, body)); toast(`Reading ${label}…`); S.gtab = 'recipes'; await Sync.refresh(); }
    catch (e) { toast(e.message || 'Couldn’t send that', true); }
  },
  async newLink() {
    const v = await KB.open({ title: 'Paste the recipe link', placeholder: 'https://…', inputMode: 'url' }); if (v === null || !v.trim()) return;
    const m = v.match(/https?:\/\/\S+/i); if (!m) { toast('That doesn’t look like a link', true); return; }
    this.send({ url: m[0] }, hostOf(m[0]));
  },
  async newText() {
    const v = await KB.open({ title: 'Paste the recipe (or just its ingredients)', multiline: true, placeholder: '2 cups flour\n3 eggs\n…' }); if (v === null || v.trim().length < 3) return;
    this.send({ text: v }, 'the recipe');
  },
  newPhoto() { const inp = $('#rec-file'); inp.value = ''; inp.click(); },
  // shrink a phone photo before it goes over the wire (the Pi doesn't need 12 megapixels to read a recipe)
  async shrink(file) {
    const raw = () => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      return c.toDataURL('image/jpeg', 0.86);
    } catch (_) { return raw(); }
  },
  // one picture, or several of the same recipe (a long page captured in pieces): they are read together as one
  MAX: 6,
  async picked(files) {
    files = Array.from(files || []); if (!files.length) return;
    if (files.some(f => f.size > 25e6)) { toast('One of those pictures is too big', true); return; }
    if (files.length > this.MAX) { toast(`That’s ${files.length} pictures — pick ${this.MAX} or fewer for one recipe`, true); return; }
    const many = files.length > 1;
    toast(many ? `Sending ${files.length} pictures…` : 'Sending the picture…');
    const images = []; for (const f of files) images.push(await this.shrink(f));
    this.send({ images }, many ? `${files.length} pictures as one recipe` : 'the picture');
  },
  drop(id) { X.op({ op: 'remove', key: 'recipeInbox', id }); render(); },
  async forget(id) {
    const r = this.saved().find(x => x.id === id); if (!r) return;
    if (!await Modal.confirm({ icon: '🗑️', title: `Forget “${r.title}”?`, body: 'The saved recipe is removed. Nothing changes on the shopping list.', ok: 'Forget it', okClass: 'bad' })) return;
    X.op({ op: 'remove', key: 'recipes', id }); render();
  },
};
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };

/* ---------- the review sheet: need / probably have / already on the list ----------
   "On the list" means one thing only: an unchecked item still to buy. Checked-off items and things that are only
   in Memory are NOT on the list; they are sorted into need / probably have like anything else. */
const RV = {
  state: null,
  // rows for one recipe, or several added together: the same ingredient from two recipes becomes one row with both amounts
  rowsFor(recipes) {
    const all = S.state.groceries || [], byName = new Map();
    for (const rc of recipes) for (const it of (rc.items || [])) {
      const g = all.find(x => x.item.trim().toLowerCase() === String(it.name).trim().toLowerCase()), m = g ? gMeta(g.id) : {};
      const name = g ? g.item : it.name, key = String(name).trim().toLowerCase(), part = { a: it.amount || '', t: rc.title || 'Recipe' };
      const had = byName.get(key); if (had) { had.parts.push(part); had.amount = sumAmounts(had.parts.map(p => p.a)); continue; }
      const have = typeof m.staple === 'boolean' ? m.staple : !!it.staple, onList = !!g && gStatus(g) === 'needed';
      byName.set(key, { name, amount: part.a, parts: [part], section: m.section || it.section || 'Other', sectionSet: false, have, starred: m.staple === true, stapleSet: null, onList, add: !onList && !have, isNew: !g });
    }
    return [...byName.values()];
  },
  open(recipe, jobId, savedId) {
    this.state = { title: recipe.title || 'Recipe', servings: recipe.servings || '', source: recipe.source || '', note: recipe.note || '', reader: recipe.reader || 'basic', job: jobId || null, savedId: savedId || null, savedNow: false, savedAs: null, rows: this.rowsFor([recipe]) };
    this.draw(); Sheet.open('recipe-ed');
  },
  // the week: every picked recipe in one review, amounts added up
  openPlan() {
    const plan = Rec.plan(); if (!plan.length) return;
    this.state = { plan: plan.map(r => r.title), title: `This week · ${plan.length} recipe${plan.length === 1 ? '' : 's'}`, servings: '', source: '', note: '', reader: 'basic', job: null, savedId: 'plan', savedNow: false, savedAs: null, rows: this.rowsFor(plan) };
    this.draw(); Sheet.open('recipe-ed');
  },
  close() { Sheet.close('recipe-ed'); this.state = null; },
  draw() {
    const s = this.state; if (!s) return;
    $('#rv-title').textContent = s.title;
    const readers = { agy: 'Antigravity', claude: 'Claude', codex: 'Codex', custom: 'the AI reader', basic: 'the basic reader' };
    $('#rv-sub').innerHTML = [s.servings ? `Serves ${esc(s.servings)}` : '', s.source ? `<a href="${esc(s.source)}" target="_blank" rel="noopener">${esc(hostOf(s.source))} ↗</a>` : '', s.plan ? esc(s.plan.join(' · ')) : s.savedId ? 'saved recipe' : `read by ${readers[s.reader] || 'the AI reader'}`].filter(Boolean).join(' · ');
    $('#rv-note').textContent = s.note; $('#rv-note').style.display = s.note ? '' : 'none';
    const row = (r, i) => `<div class="rvrow ${r.add ? 'add' : ''} ${r.onList ? 'onlist' : ''}"><button class="rvmain" data-rv-toggle="${i}"><span class="kbox2">${r.onList ? '🛒' : r.add ? '✓' : ''}</span><span class="ktext"><span class="name">${esc(r.name)}${r.isNew ? '<i class="newdot" title="New to your list">new</i>' : ''}</span>${r.amount || r.parts.length > 1 ? `<span class="sub">${esc([r.amount, r.parts.length > 1 ? r.parts.map(p => p.t).join(', ') : ''].filter(Boolean).join(' · '))}</span>` : ''}</span></button><button class="rvsec" data-rv-sec="${i}">${esc(r.section)}</button><button class="rvstar ${r.starred ? 'on' : ''}" data-rv-star="${i}" title="We usually have this">${r.starred ? '★' : '☆'}</button></div>`;
    const idx = s.rows.map((r, i) => i), need = idx.filter(i => s.rows[i].add && !s.rows[i].onList), have = idx.filter(i => !s.rows[i].add && !s.rows[i].onList), on = idx.filter(i => s.rows[i].onList);
    const bySec = (arr) => arr.slice().sort((a, b) => SECTIONS.indexOf(s.rows[a].section) - SECTIONS.indexOf(s.rows[b].section) || s.rows[a].name.localeCompare(s.rows[b].name));
    $('#rv-body').innerHTML =
      `<div class="khead">🛒 Need to get · ${need.length}</div>${need.length ? `<div class="klist">${bySec(need).map(i => row(s.rows[i], i)).join('')}</div>` : '<div class="note hint" style="margin:4px">Nothing — tap anything below that you do need.</div>'}`
      + (have.length ? `<div class="khead">🏠 Probably have · ${have.length} <span class="soft">tap any you’re out of</span></div><div class="klist">${bySec(have).map(i => row(s.rows[i], i)).join('')}</div>` : '')
      + (on.length ? `<div class="khead">Already on the list · ${on.length} <span class="soft">the amount is added to it</span></div><div class="klist">${bySec(on).map(i => row(s.rows[i], i)).join('')}</div>` : '')
      + `<div class="note hint" style="margin-top:12px">Tap an item to move it between <b>need</b> and <b>have</b>. <b>☆</b> marks something you usually keep at home, so next time it starts under “probably have”. Tap the section to fix where it’s found in the store.${s.savedId ? '' : ' The recipe is kept under <b>Saved recipes</b> when you add from it, or tap <b>Save recipe</b> to keep it without adding anything.'}</div>`;
    $('#rv-save').innerHTML = s.savedId ? '' : s.savedNow ? '<span class="rvsaved">✓ Saved</span>' : '<button class="btn sm" data-rv-save>💾 Save recipe</button>';
    $('#rv-add').textContent = need.length ? `Add ${need.length} to the list` : 'Done';
  },
  toggle(i) { const r = this.state.rows[i]; if (r.onList) { toast(`${r.name} is already on the list — this amount gets added to it`); return; } r.add = !r.add; this.draw(); },
  star(i) { const r = this.state.rows[i]; r.starred = !r.starred; r.stapleSet = r.starred; if (r.starred && !r.onList) r.add = false; this.draw(); },
  async section(i) {
    const r = this.state.rows[i];
    const v = await Modal.pick({ icon: '🏬', title: `Where is ${r.name}?`, wide: true, options: SECTIONS.map(x => ({ value: x, label: esc(x), on: x === r.section })) });
    if (v && this.state) { r.section = v; r.sectionSet = true; this.draw(); }
  },
  async rename() { if (this.state.plan) return; const v = await KB.open({ title: 'Recipe name', initial: this.state.title }); if (v !== null && v.trim() && this.state) { this.state.title = v.trim(); this.draw(); } },
  // what gets kept under Saved recipes ("was" = the name it was saved under a moment ago, so a rename replaces it)
  recipeOf(s) { return { title: s.title, was: s.savedAs || '', servings: s.servings, source: s.source, items: s.rows.map(r => ({ name: r.name, amount: r.amount, section: r.section, staple: r.starred || (!r.add && !r.onList) })) }; },
  // Save recipe: saves right now, whether or not anything is added to the list
  async saveNow() {
    const s = this.state; if (!s || s.savedId) return;
    try {
      await api('/api/recipe/save', { recipe: this.recipeOf(s) });
      s.savedNow = true; s.savedAs = s.title; if (this.state === s) this.draw();
      toast(`${s.title} saved — it’s under Saved recipes`); await Sync.refresh();
    } catch (e) { toast(e.message || 'Couldn’t save that', true); }
  },
  async add() {
    const s = this.state; if (!s) return;
    const recipe = this.recipeOf(s);
    const items = s.rows.map(r => ({ name: r.name, amount: r.amount, parts: r.parts.map(p => ({ a: p.a, t: s.plan ? p.t : s.title })), section: r.section, section_set: r.sectionSet, add: r.add && !r.onList, more: r.onList, staple: r.stapleSet }));
    this.close();
    // a check-off from a moment ago must not un-add something that is going back on the list
    for (const it of items) if (it.add) { const g = (S.state.groceries || []).find(x => x.item.trim().toLowerCase() === it.name.trim().toLowerCase()); if (g) Outbox.forget(g.id); }
    try {
      const out = await api('/api/recipe/add', { title: s.title, by: Me.who(), job: s.job, save: !s.savedId, recipe, items });
      S.gtab = out.added || out.more ? 'list' : 'recipes'; await Sync.refresh(); render();
      toast(out.added ? `${out.added} item${out.added === 1 ? '' : 's'} added from ${s.title} 🛒${s.savedId ? '' : ' · recipe saved'}` : !s.savedId ? `${s.title} saved — it’s under Saved recipes` : out.more ? 'Amounts updated on the list' : 'Nothing to add');
    } catch (e) { toast(e.message || 'Couldn’t add those', true); }
  },
};
