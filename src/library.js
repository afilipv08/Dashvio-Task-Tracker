'use strict';
/* ================= CARD LIBRARY =================
   A toolbox of reusable cards and workflows. It lives in DB.library, apart from DB.tasks, so it never shows up in
   Tasks, Kanban, Calendar or Gantt until it is duplicated onto the board.
   Entry = { id, name, category, note, created, nodes:[{ id, parent, name, desc, notes, priority, importance, urgency, category, checklist:[{id,t,done}] }] }
   The first node is the parent card; every other node points at its parent, so any depth is kept.                          */
const lib = () => DB.library ||= [];
const freshSteps = list => (list || []).map(s => ({ id: uid(), t: s.t, done: false }));
const libStepCount = e => e.nodes.reduce((n, x) => n + (x.checklist || []).length, 0);

/* a board card (and everything under it) -> library entry. The board is not touched. */
function libEntryFromTask(id) {
  const root = DB.tasks.find(t => t.id === id); if (!root) return null;
  const ids = [id, ...descendantIds(id)], map = new Map(ids.map(o => [o, uid()]));
  const nodes = ids.map(o => {
    const t = DB.tasks.find(x => x.id === o);
    return { id: map.get(o), parent: o === id ? '' : map.get(t.parent) || '', name: t.name || '', desc: t.desc || '', notes: t.notes || '', priority: t.priority || 'Medium',
      importance: t.importance, urgency: t.urgency, category: t.category || '', checklist: freshSteps(t.checklist) };
  });
  return { id: uid(), name: root.name || '', category: root.category || '', note: '', created: D.today(), nodes };
}
function saveToLibrary(taskId) {
  const e = libEntryFromTask(taskId); if (!e) return;
  mutate(db => { (db.library ||= []).unshift(e); }, { toast: 'Saved to library', render: false }); App.updateNav?.();
}

/* library entry -> board: one action, whole structure, new ids, clean checklists, today's date, first Kanban column */
function libAddToBoard(e) {
  const T = D.today(), map = new Map(e.nodes.map(n => [n.id, uid()]));
  const tasks = e.nodes.map(n => blankTask({
    id: map.get(n.id), parent: n.parent ? map.get(n.parent) : '', name: n.name, desc: n.desc || '', notes: n.notes || '', priority: n.priority || 'Medium', person: '',
    importance: n.importance || 'Important', urgency: n.urgency || 'Not Urgent', category: n.category || '', checklist: freshSteps(n.checklist),
    start: T, due: T, done: false, progress: 0, kanban: todoKanban()
  }));
  mutate(db => { db.tasks.unshift(...tasks); }, { toast: 'Added to the board' });
}

function libDelete(e) {
  if (!ask('Delete this library card and its whole structure? This cannot be undone.')) return false;
  mutate(db => { db.library = (db.library || []).filter(x => x.id !== e.id); }, { toast: 'Library card deleted' }); return true;
}

/* read-only preview of the full parent / child structure */
function libDepth(e, n) { let d = 0, p = n; const seen = new Set(); while (p.parent && !seen.has(p.id)) { seen.add(p.id); p = e.nodes.find(x => x.id === p.parent) || { parent: '' }; d++; } return d; }
function libOrdered(e) {   // parent first, children right under it
  const out = [], add = (pid, seen = new Set()) => e.nodes.filter(n => (n.parent || '') === pid && !seen.has(n.id)).forEach(n => { seen.add(n.id); out.push(n); add(n.id, seen); });
  add(''); e.nodes.forEach(n => { if (!out.includes(n)) out.push(n); }); return out;
}
function libPreview(e) {
  const nodes = libOrdered(e);
  const body = [
    h('div', { class: 'row', style: { gap: '8px' } }, e.category && badge(e.category, categoryColor(e.category) || 'var(--muted)'),
      h('span', { class: 'muted', style: { fontSize: '12.5px' } }, h('b', null, nodes.length), ' ', nodes.length === 1 ? 'card' : 'cards', ' · ', h('b', null, libStepCount(e)), ' ', libStepCount(e) === 1 ? 'step' : 'steps')),
    e.note && h('p', { class: 'muted', style: { margin: 0, whiteSpace: 'pre-wrap' } }, e.note),
    h('div', { class: 'lib-tree' }, nodes.map(n => h('div', { class: 'lib-node', style: { '--d': libDepth(e, n) } },
      h('b', null, (libDepth(e, n) ? '↳ ' : '') + (n.name || '(untitled)')), n.priority && h('span', { style: { marginLeft: '8px' } }, prioBadge(n.priority)),
      n.desc && h('div', { class: 'ds' }, n.desc),
      (n.checklist || []).map(s => h('div', { class: 'st' }, h('i'), h('span', null, s.t)))))),
    h('p', { class: 'muted', style: { margin: 0, fontSize: '12.5px' } }, 'Adding to the board copies this whole structure. Copies are independent of the library card and start today with unchecked checklists.')
  ];
  openDrawer({ title: e.name || 'Library card', sub: 'Card Library', body, footer: [
    btn('Duplicate / Add to Board', 'copy', () => { closeDrawer(); libAddToBoard(e); }, 'pri'),
    btn('Edit', 'edit', () => libForm(e)),
    h('span', { class: 'sp' }), btn('', 'trash', () => { if (libDelete(e)) closeDrawer(); }, 'danger')] });
}

/* create / edit a library card */
function libForm(entry) {
  const isNew = !entry;
  const e = isNew ? { id: uid(), name: '', category: '', note: '', created: D.today(), nodes: [{ id: uid(), parent: '', name: '', desc: '', notes: '', priority: 'Medium', importance: 'Important', urgency: 'Not Urgent', category: '', checklist: [] }] }
    : JSON.parse(JSON.stringify(entry));
  const open = new Set(isNew ? [e.nodes[0].id] : []), tree = h('div', { class: 'lib-tree lib-ed' });
  const paint = () => {
    tree.replaceChildren(...libOrdered(e).map(n => {
      const root = !n.parent, det = open.has(n.id);
      return h('div', { class: 'lib-node', style: { '--d': libDepth(e, n) } },
        h('div', { class: 'hd' },
          h('button', { class: 'ico', title: det ? 'Hide details' : 'Details', onclick: () => { det ? open.delete(n.id) : open.add(n.id); paint(); } }, icon(det ? 'down' : 'right', 14)),
          inputEl('text', n.name, v => { n.name = v.trim(); if (root) e.name = n.name; }, 'in', 'input'),
          h('button', { class: 'ico', title: 'Add child card', onclick: () => { const c = { id: uid(), parent: n.id, name: '', desc: '', notes: '', priority: n.priority || 'Medium', importance: n.importance, urgency: n.urgency, category: n.category || '', checklist: [] }; e.nodes.push(c); open.add(c.id); paint(); } }, icon('plus', 14)),
          !root && h('button', { class: 'ico', title: 'Delete', onclick: () => {
            const gone = new Set([n.id]); let grew = true; while (grew) { grew = false; e.nodes.forEach(x => { if (x.parent && gone.has(x.parent) && !gone.has(x.id)) { gone.add(x.id); grew = true; } }); }
            if (gone.size > 1 && !ask('Delete this card and its child cards?')) return;
            e.nodes = e.nodes.filter(x => !gone.has(x.id)); paint(); } }, icon('x', 14))),
        det && field('Description', Object.assign(h('textarea', { class: 'ta', oninput: ev => n.desc = ev.target.value }), { value: n.desc || '' })),
        det && field('Checklist', (n._ck = checklistEditor(n))));
    }));
  };
  paint();
  const save = () => {
    e.nodes.forEach(n => n._ck?._flush());
    e.nodes.forEach(n => { delete n._ck; (n.checklist || []).forEach(s => { s.done = false; }); });
    e.name = (e.nodes[0].name || '').trim(); if (!e.name) return toast('Please enter a card name');
    mutate(db => { const L = db.library ||= []; const k = L.findIndex(x => x.id === e.id); if (k >= 0) L[k] = e; else L.unshift(e); }, { toast: 'Library card saved' });
    closeDrawer();
  };
  openDrawer({ title: isNew ? 'New library card' : 'Edit library card', sub: 'Card Library', body: [
    h('div', { class: 'fgrid' }, field('Category', selectEl(S().categories.map(c => c.n), e.category || '', v => e.category = v, 'sel', '—'))),
    field('Note', Object.assign(h('textarea', { class: 'ta', rows: 2, oninput: ev => e.note = ev.target.value }), { value: e.note || '' })),
    field('Cards in this structure', tree)],
    footer: [btn('Save', null, save, 'pri'), !isNew && btn('', 'trash', () => { if (libDelete(entry)) closeDrawer(); }, 'danger')] });
}

Views.library = () => {
  const f = UI.lib ||= { q: '', category: '' }, grid = h('div', { class: 'lib-grid' }), cnt = h('span', { class: 'muted' });
  const run = () => {
    const q = f.q.toLowerCase().trim();
    const li = lib().filter(e => (!f.category || e.category === f.category) && (!q || (e.name + ' ' + (e.note || '') + ' ' + e.nodes.map(n => n.name + ' ' + (n.desc || '') + ' ' + (n.checklist || []).map(s => s.t).join(' ')).join(' ')).toLowerCase().includes(q)));
    cnt.textContent = li.length + ' / ' + lib().length;
    grid.replaceChildren(...li.map(e => h('article', { class: 'lib-card', style: { '--c': categoryColor(e.category) || 'var(--accent)' }, onclick: () => libPreview(e) },
      h('h3', null, e.name || '(untitled)'),
      h('div', { class: 'meta' }, e.category && badge(e.category, categoryColor(e.category) || 'var(--muted)'), h('span', null, h('b', null, e.nodes.length), ' ', e.nodes.length === 1 ? 'card' : 'cards'), h('span', null, h('b', null, libStepCount(e)), ' ', libStepCount(e) === 1 ? 'step' : 'steps')),
      e.note && h('div', { class: 'nt' }, e.note),
      h('div', { class: 'acts', onclick: ev => ev.stopPropagation() },
        btn('Add to Board', 'copy', () => libAddToBoard(e), 'sm pri'), btn('', 'edit', () => libForm(e), 'sm'), btn('', 'trash', () => libDelete(e), 'sm danger')))));
    if (!li.length) grid.replaceChildren(h('div', { class: 'card empty', style: { gridColumn: '1/-1' } }, lib().length ? 'Nothing matches your search.' : 'Your toolbox is empty. Save a Kanban card with the library icon, or create a new library card here.'));
  };
  const search = inputEl('search', f.q, v => { f.q = v; run(); }, 'in', 'input'); search.placeholder = 'Search the library…';
  run();
  return h('div', null,
    h('div', { class: 'lib-bar' }, search, selectEl(S().categories.map(c => c.n), f.category, v => { f.category = v; run(); }, 'sel', 'All categories'), cnt, h('span', { class: 'sp' }), btn('New library card', 'plus', () => libForm(null), 'pri')),
    grid);
};
