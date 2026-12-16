'use strict';
/* Card Gallery integration layer. Loaded after the existing views and before App.boot(). */
ICONS.gallery = '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 4v5M16 4v5M8 13h8M8 17h5"/>';

const _galleryDemoData = demoData;
demoData = function () { const db = _galleryDemoData(); db.gallery ||= []; return db; };
const _galleryLoadDB = loadDB;
loadDB = function () { _galleryLoadDB(); DB.gallery ||= []; };
const _galleryReplaceDB = replaceDB;
replaceDB = function (obj) { obj.gallery ||= []; return _galleryReplaceDB(obj); };
const _galleryBlank = APP_CFG.blank;
APP_CFG.blank = function () { const db = _galleryBlank(); db.gallery ||= []; return db; };

const ganttNavIndex = NAV.findIndex(n => n[0] === 'gantt');
if (!NAV.some(n => n[0] === 'gallery')) NAV.splice(ganttNavIndex < 0 ? NAV.length : ganttNavIndex, 0, ['gallery', 'Card Gallery', 'gallery', 'EXTRA RESOURCES']);


function galleryById(id) { return (DB.gallery || []).find(g => g.id === id); }
function galleryDescendantIds(g, id) {
  const out = [], seen = new Set([id]), q = [id];
  while (q.length) { const p = q.shift(); g.tasks.filter(t => t.parent === p).forEach(t => { if (!seen.has(t.id)) { seen.add(t.id); out.push(t.id); q.push(t.id); } }); }
  return out;
}
function galleryTaskDepth(g, t) {
  let d = 0, cur = t, seen = new Set();
  while (cur?.parent && !seen.has(cur.parent)) { seen.add(cur.parent); cur = g.tasks.find(x => x.id === cur.parent); if (cur) d++; else break; }
  return d;
}
function galleryStats(g) {
  const checklist = g.tasks.reduce((n, t) => n + (t.checklist?.length || 0), 0);
  return { cards: g.tasks.length, children: Math.max(0, g.tasks.length - 1), checklist };
}
function saveTaskTreeToGallery(src) {
  const ids = new Set([src.id, ...descendantIds(src.id)]);
  const tasks = DB.tasks.filter(t => ids.has(t.id)).map(t => JSON.parse(JSON.stringify(t)));
  const root = tasks.find(t => t.id === src.id); if (!root) return;
  root.parent = '';
  const now = new Date().toISOString();
  mutate(db => db.gallery.unshift({ id: uid(), name: src.name || 'Untitled workflow', description: src.desc || '', category: src.category || '', tags: '', rootId: root.id, tasks, createdAt: now, updatedAt: now }), { toast: `Saved to Card Gallery · ${tasks.length} card${tasks.length === 1 ? '' : 's'}` });
  closeDrawer();
}
function newGalleryTemplate() {
  const root = blankTask({ name: 'New reusable card', parent: '' });
  const now = new Date().toISOString(), g = { id: uid(), name: root.name, description: '', category: root.category, tags: '', rootId: root.id, tasks: [root], createdAt: now, updatedAt: now };
  mutate(db => db.gallery.unshift(g), { toast: 'Library card created' });
  editGalleryTemplate(g.id);
}
function galleryTaskForm(gid, tid, parentId = '') {
  const g = galleryById(gid); if (!g) return;
  const src = tid ? g.tasks.find(t => t.id === tid) : null;
  const t = src ? JSON.parse(JSON.stringify(src)) : blankTask({ parent: parentId, start: D.today(), due: D.today() });
  const blocked = new Set(src ? [src.id, ...galleryDescendantIds(g, src.id)] : []);
  const parentField = src?.id === g.rootId ? h('div', { class: 'in', style: { color: 'var(--muted)' } }, 'Root card') : selectEl(g.tasks.filter(x => !blocked.has(x.id)).map(x => [x.id, x.name]), t.parent || '', v => t.parent = v, 'sel', '— root card —');
  const steps = checklistEditor(t);
  const body = [
    field('Card name', inputEl('text', t.name, v => t.name = v.trim(), 'in', 'input')),
    field('Description', Object.assign(h('textarea', { class: 'ta', oninput: e => t.desc = e.target.value }), { value: t.desc || '' })),
    field('Checklist', steps),
    h('div', { class: 'fgrid' },
      field('Parent card', parentField),
      field('Category', selectEl(S().categories.map(c => c.n), t.category || '', v => t.category = v, 'sel', '—')),
      field('Status', selectEl(S().statuses.map(s => s.n), t.status, v => t.status = v)),
      field('Priority', selectEl(S().priorities.map(p => p.n), t.priority, v => t.priority = v)),
      field('Person in charge', selectEl(personOpts(), t.person, v => t.person = v, 'sel', '—')),
      field('Kanban category', selectEl(S().kanban, t.kanban, v => t.kanban = v)),
      field('Template start date', inputEl('date', t.start, v => t.start = v)),
      field('Template due date', inputEl('date', t.due, v => t.due = v))),
    h('div', { class: 'fgrid' },
      field('Importance', selectEl(IMPORTANCE, t.importance, v => t.importance = v)),
      field('Urgency', selectEl(URGENCY, t.urgency, v => t.urgency = v))),
    field('Notes', Object.assign(h('textarea', { class: 'ta', oninput: e => t.notes = e.target.value }), { value: t.notes || '' }))
  ];
  const save = () => {
    steps._flush();
    if (!t.name) return toast('Please enter a card name');
    if (t.start && t.due && t.due < t.start) return toast('Due date must be on/after the start date');
    mutate(db => { const live = db.gallery.find(x => x.id === gid); if (!live) return; if (src) Object.assign(live.tasks.find(x => x.id === tid), t); else live.tasks.push(t); if (!t.parent) live.rootId = t.id; if (t.id === live.rootId) { live.name = t.name; live.description = t.desc || live.description; live.category = t.category || live.category; } live.updatedAt = new Date().toISOString(); }, { toast: src ? 'Library card updated' : 'Child card added' });
    editGalleryTemplate(gid);
  };
  const remove = () => {
    const live = galleryById(gid); if (!live || tid === live.rootId) return toast('The root card cannot be deleted here');
    const gone = new Set([tid]); let changed = true; while (changed) { changed = false; live.tasks.forEach(x => { if (gone.has(x.parent) && !gone.has(x.id)) { gone.add(x.id); changed = true; } }); }
    if (!ask(`Delete this card and ${gone.size - 1} child card${gone.size === 2 ? '' : 's'}?`)) return;
    mutate(db => { const gg = db.gallery.find(x => x.id === gid); gg.tasks = gg.tasks.filter(x => !gone.has(x.id)); gg.updatedAt = new Date().toISOString(); }, { toast: 'Library card removed' }); editGalleryTemplate(gid);
  };
  openDrawer({ title: src ? 'Edit library card' : 'New child card', sub: g.name, body, footer: [btn(src ? 'Save changes' : 'Add card', null, save, 'pri'), h('span', { class: 'sp' }), src && tid !== g.rootId && btn('Delete', 'trash', remove, 'danger ghost'), btn('Back', 'left', () => editGalleryTemplate(gid), 'ghost')] });
}
function galleryTree(g, withActions = false) {
  const ordered = [], seen = new Set(), addBranch = (pid, depth) => g.tasks.filter(t => (t.parent || '') === pid).forEach(t => { if (seen.has(t.id)) return; seen.add(t.id); ordered.push([t, depth]); addBranch(t.id, depth + 1); });
  const root = g.tasks.find(t => t.id === g.rootId) || g.tasks.find(t => !t.parent) || g.tasks[0];
  if (root) { seen.add(root.id); ordered.push([root, 0]); addBranch(root.id, 1); }
  g.tasks.filter(t => !ordered.some(([x]) => x.id === t.id)).forEach(t => ordered.push([t, galleryTaskDepth(g, t)]));
  return h('div', { class: 'gal-tree' }, ordered.map(([t, depth]) => h('div', { class: 'gal-node' + (depth ? ' child' : ''), style: { '--c': categoryColor(t.category) || taskColor(t), marginLeft: depth ? Math.min(depth, 4) * 22 + 'px' : '' } },
    h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('b', { style: { flex: 1 } }, t.name || 'Untitled card'), badge(t.priority || 'Medium', prioColor(t.priority)), withActions && h('button', { class: 'btn sm ghost', onclick: () => galleryTaskForm(g.id, t.id) }, icon('edit'))),
    t.desc && h('div', { class: 'sub' }, t.desc), h('div', { class: 'sub' }, [t.status, t.person, t.checklist?.length ? `${t.checklist.length} checklist item${t.checklist.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')),
    withActions && h('div', { style: { marginTop: '8px' } }, btn('Add child', 'subtask', () => galleryTaskForm(g.id, null, t.id), 'sm ghost')))));
}
function editGalleryTemplate(gid) {
  const g = galleryById(gid); if (!g) return closeDrawer();
  const draft = { name: g.name, description: g.description || '', category: g.category || '', tags: g.tags || '' };
  const body = [h('div', { class: 'banner', style: { margin: 0 } }, icon('gallery', 22), h('div', null, h('b', null, 'Master template'), h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Editing this template never changes active tasks.'))),
    field('Gallery title', inputEl('text', draft.name, v => draft.name = v.trim(), 'in', 'input')),
    field('Gallery description', Object.assign(h('textarea', { class: 'ta', oninput: e => draft.description = e.target.value }), { value: draft.description })),
    h('div', { class: 'fgrid' }, field('Category', selectEl(S().categories.map(c => c.n), draft.category, v => draft.category = v, 'sel', '—')), field('Tags', inputEl('text', draft.tags, v => draft.tags = v, 'in', 'input'))),
    field('Card structure', galleryTree(g, true))];
  const save = () => { if (!draft.name) return toast('Please enter a gallery title'); mutate(db => { const live = db.gallery.find(x => x.id === gid); Object.assign(live, draft, { updatedAt: new Date().toISOString() }); }, { toast: 'Gallery template saved' }); closeDrawer(); };
  openDrawer({ title: 'Edit gallery template', sub: g.name, body, footer: [btn('Save template', null, save, 'pri'), btn('Preview', 'search', () => previewGallery(gid), 'ghost'), h('span', { class: 'sp' }), btn('Close', 'x', closeDrawer, 'ghost')] });
}
function previewGallery(gid) {
  const g = galleryById(gid); if (!g) return;
  const st = galleryStats(g);
  const body = [h('div', { class: 'banner', style: { margin: 0 } }, icon('gallery', 24), h('div', null, h('b', null, g.name), h('div', { class: 'muted', style: { fontSize: '12px' } }, `${st.cards} cards · ${st.checklist} checklist items · reusable without limit`))), g.description && h('p', { class: 'muted' }, g.description), galleryTree(g)];
  openDrawer({ title: 'Gallery preview', sub: 'Review the complete structure before adding it', body, footer: [btn('Add to Board', 'plus', () => deployGallery(gid), 'pri'), btn('Edit template', 'edit', () => editGalleryTemplate(gid), 'ghost'), h('span', { class: 'sp' }), btn('Close', 'x', closeDrawer, 'ghost')] });
}
function instantiateGallery(g, start, column, assignee = '') {
  const root = g.tasks.find(t => t.id === g.rootId) || g.tasks[0], base = root?.start || root?.due || D.today(), ids = new Map(g.tasks.map(t => [t.id, uid()]));
  return g.tasks.map(t => {
    const c = JSON.parse(JSON.stringify(t)), oldStart = c.start || base, oldDue = c.due || oldStart;
    c.id = ids.get(t.id); c.parent = t.parent && ids.has(t.parent) ? ids.get(t.parent) : '';
    c.start = D.add(start, D.diff(oldStart, base)); c.due = D.add(start, D.diff(oldDue, base));
    c.done = false; c.progress = 0; c.status = S().statuses[0]?.n || c.status; c.kanban = column;
    if (assignee) c.person = assignee;
    if (c.checklist) c.checklist = c.checklist.map(s => ({ ...s, id: uid(), done: false }));
    return c;
  });
}
function deployGallery(gid) {
  const g = galleryById(gid); if (!g) return;
  let start = D.today(), column = todoKanban(), assignee = '';
  const body = [h('div', { class: 'banner', style: { margin: 0 } }, icon('copy', 22), h('div', null, h('b', null, g.name), h('div', { class: 'muted', style: { fontSize: '12px' } }, 'A new independent copy will be created. The master template stays unchanged.'))),
    h('div', { class: 'fgrid' }, field('Start date', inputEl('date', start, v => start = v)), field('Kanban destination', selectEl(S().kanban, column, v => column = v)), field('Override assignee', selectEl(personOpts(), assignee, v => assignee = v, 'sel', 'Keep template assignees'))),
    field('Structure to add', galleryTree(g))];
  const addToBoard = () => {
    if (!start) return toast('Please select a start date');
    const copies = instantiateGallery(g, start, column, assignee);
    mutate(db => { db.tasks.unshift(...copies); const live = db.gallery.find(x => x.id === gid); live.lastUsedAt = new Date().toISOString(); live.useCount = (live.useCount || 0) + 1; }, { toast: `${copies.length} card${copies.length === 1 ? '' : 's'} added to ${column}` });
    closeDrawer(); App.go('kanban');
  };
  openDrawer({ title: 'Add workflow to board', sub: g.name, body, footer: [btn('Add to Board', 'plus', addToBoard, 'pri'), btn('Back to preview', 'left', () => previewGallery(gid), 'ghost')] });
}



const _galleryTaskForm = taskForm;
taskForm = function (item, def) {
  _galleryTaskForm(item, def);
  if (!item || item.kind !== 'variable') return;
  const footer = $('#drawer footer'); if (!footer) return;
  const saveButton = btn('Save to Gallery', 'gallery', () => saveTaskTreeToGallery(item.ref), 'ghost');
  const spacer = $('.sp', footer);
  footer.insertBefore(saveButton, spacer || footer.lastChild);
};

UI.gal ||= { q: '', category: '', sort: 'updated' };


Views.gallery = () => {
  const u = UI.gal, host = h('div'), count = h('span', { class: 'muted' });
  const remove = g => {
    if (!ask(`Delete “${g.name}” from the Card Gallery? Active copies will not be affected.`)) return;
    mutate(db => { db.gallery = db.gallery.filter(x => x.id !== g.id); }, { toast: 'Gallery template deleted' });
  };
  const duplicate = g => {
    const c = JSON.parse(JSON.stringify(g)), idMap = new Map(c.tasks.map(t => [t.id, uid()]));
    c.id = uid(); c.name += ' (copy)'; c.rootId = idMap.get(c.rootId); c.tasks.forEach(t => { const old = t.id; t.id = idMap.get(old); t.parent = t.parent ? idMap.get(t.parent) || '' : ''; if (t.checklist) t.checklist = t.checklist.map(s => ({ ...s, id: uid() })); }); c.createdAt = c.updatedAt = new Date().toISOString(); c.useCount = 0; delete c.lastUsedAt;
    mutate(db => db.gallery.unshift(c), { toast: 'Gallery template duplicated' });
  };
  const templateCard = g => {
    const st = galleryStats(g), color = categoryColor(g.category) || 'var(--accent)';
    return h('article', { class: 'gal-card', style: { '--c': color } },
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, g.category ? badge(g.category, color) : badge('Reusable workflow', 'var(--muted)'), h('span', { class: 'sp' }), h('span', { class: 'dim', style: { fontSize: '11px' } }, g.useCount ? `Used ${g.useCount}×` : 'Not used yet')),
      h('h3', null, g.name || 'Untitled workflow'),
      h('div', { class: 'gal-desc' }, g.description || 'Reusable card structure ready to add to your board.'),
      h('div', { class: 'gal-meta' }, badge(`${st.cards} card${st.cards === 1 ? '' : 's'}`, 'var(--info)'), badge(`${st.children} child${st.children === 1 ? '' : 'ren'}`, 'var(--violet)'), badge(`${st.checklist} checklist item${st.checklist === 1 ? '' : 's'}`, 'var(--good)')),
      g.tags && h('div', { class: 'dim', style: { fontSize: '11.5px' } }, g.tags.split(',').map(x => '#' + x.trim().replace(/^#/, '')).join('  ')),
      h('div', { class: 'gal-actions' }, btn('Preview', 'search', () => previewGallery(g.id), 'sm'), btn('Add to Board', 'plus', () => deployGallery(g.id), 'sm pri'), h('span', { class: 'sp' }), h('button', { class: 'btn sm ghost', title: 'Edit template', onclick: () => editGalleryTemplate(g.id) }, icon('edit')), h('button', { class: 'btn sm ghost', title: 'Duplicate template', onclick: () => duplicate(g) }, icon('copy')), h('button', { class: 'btn sm ghost danger', title: 'Delete template', onclick: () => remove(g) }, icon('trash'))));
  };
  const run = () => {
    const q = u.q.trim().toLowerCase(); let list = [...(DB.gallery || [])];
    if (q) list = list.filter(g => [g.name, g.description, g.category, g.tags, ...g.tasks.map(t => t.name)].join(' ').toLowerCase().includes(q));
    if (u.category) list = list.filter(g => g.category === u.category);
    list.sort((a, b) => u.sort === 'name' ? a.name.localeCompare(b.name) : u.sort === 'used' ? (b.useCount || 0) - (a.useCount || 0) : String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    count.textContent = `${list.length} of ${(DB.gallery || []).length} templates`;
    host.replaceChildren(list.length ? h('div', { class: 'gal-grid' }, list.map(templateCard)) : h('div', { class: 'gal-empty' }, icon('gallery', 34), h('h3', null, q || u.category ? 'No matching templates' : 'Your reusable toolbox is empty'), h('p', null, q || u.category ? 'Try another search or clear the filters.' : 'Create a card here, or open any active task and choose “Save to Gallery”.'), !q && !u.category && btn('Create your first library card', 'plus', newGalleryTemplate, 'pri')));
  };
  const search = h('input', { class: 'in', type: 'search', placeholder: 'Search cards, tags, or child tasks…', value: u.q, oninput: e => { u.q = e.target.value; run(); } });
  const category = selectEl(S().categories.map(c => c.n), u.category, v => { u.category = v; run(); }, 'sel', 'All categories');
  const sort = selectEl([['updated', 'Recently updated'], ['name', 'Name A–Z'], ['used', 'Most used']], u.sort, v => { u.sort = v; run(); });
  run();
  return h('div', null,
    h('div', { class: 'banner' }, h('span', { style: { color: 'var(--accent)' } }, icon('gallery', 24)), h('div', { style: { flex: 1, minWidth: '220px' } }, h('b', null, 'Your toolbox, separate from active work. '), h('span', { class: 'muted' }, 'Templates here never appear in Tasks, Calendar, Kanban, Dashboard, or Gantt until you add a fresh copy.')), btn('New library card', 'plus', newGalleryTemplate, 'pri')),
    h('div', { class: 'tools', style: { marginBottom: '16px' } }, field('Search', search, 'w2'), field('Category', category), field('Sort', sort), h('span', { class: 'sp' }), count), host);
};



TITLES.gallery = ['Card Gallery', 'Reusable workflows · your toolbox outside active work'];

const _galleryUpdateNav = App.updateNav;
App.updateNav = function () {
  _galleryUpdateNav.call(this);
  const c = $('.nav .cnt[data-r="gallery"]');
  if (c) { const n = (DB.gallery || []).length; c.textContent = n || ''; c.style.display = n ? '' : 'none'; }
};
const _galleryBoot = App.boot;
App.boot = function () {
  _galleryBoot.call(this);
  const foot = $('.side-foot');
  if (foot) foot.innerHTML = 'DASHIVO<br>DRIVE PROGRESS · v1.1';
};
