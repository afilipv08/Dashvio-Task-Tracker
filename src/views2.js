'use strict';
/* ================= shared pieces ================= */
function setDecision(i, dec) {
  const [im, ur] = flagsOf(dec);
  if (i.kind === 'variable') mutate(() => { i.ref.importance = im; i.ref.urgency = ur; }, { toast: 'Moved to ' + dec });
  else mutate(db => { place(db); const o = db.overrides[i.ovKey] ||= {}; o.importance = im; o.urgency = ur; }, { toast: 'Moved to ' + dec });
}
function setOverride(i, field, val, opts = { render: false }) {
  if (i.kind === 'variable') {
    mutate(db => { place(db); const t = i.ref; if (field === 'date') t.due = val; else if (field === 'decision') { [t.importance, t.urgency] = flagsOf(val); } else t[field] = val; }, opts);
  } else mutate(db => {
    const r = i.ref, o = db.overrides[i.ovKey] ||= {};
    if (field === 'decision') { const [im, ur] = flagsOf(val); o.importance = im; o.urgency = ur; if (im === r.importance) delete o.importance; if (ur === r.urgency) delete o.urgency; }
    else { o[field] = val; if (field === 'date' && val === i.orig) delete o.date; if (field === 'priority' && val === r.priority) delete o.priority; if (field === 'person' && val === r.person) delete o.person; }
    if (!Object.keys(o).length) delete db.overrides[i.ovKey];
  }, opts);
}
function pager(u, total, per = 100) {
  const pages = Math.max(1, Math.ceil(total / per)); u.page = clamp(u.page || 0, 0, pages - 1);
  if (pages === 1) return document.createDocumentFragment();
  return h('div', { class: 'pager' }, h('span', null, `Showing ${u.page * per + 1}–${Math.min(total, (u.page + 1) * per)} of ${total}`), btn('', 'left', () => { u.page--; App.render(); }, 'sm' + (u.page === 0 ? ' ' : '') + (u.page === 0 ? ' ghost' : '')), h('span', null, `Page ${u.page + 1} / ${pages}`), btn('', 'right', () => { u.page++; App.render(); }, 'sm' + (u.page >= pages - 1 ? ' ghost' : '')));
}
function filterPanel(f, onChange, opts = {}) {
  const set = k => v => { f[k] = v; if (f.page != null) f.page = 0; onChange(); };
  const inp = (k, type = 'date') => inputEl(type, f[k], set(k), 'in', 'input');
  const hide = opts.hide || [];
  const fields = [
    ['done', 'Completed task', () => selectEl([['all', 'All tasks'], ['open', 'Not completed'], ['done', 'Completed'], ['overdue', 'Overdue']], f.done, set('done'))],
    ['name', 'Task name', () => Object.assign(inp('name', 'text'), { placeholder: 'Contains…' })],
    ['status', 'Status', () => selectEl(S().statuses.map(s => [s.n, s.n]), f.status, set('status'), 'sel', 'All')],
    ['priority', 'Priority', () => selectEl(S().priorities.map(p => p.n), f.priority, set('priority'), 'sel', 'All')],
    ['category', 'Category', () => selectEl(S().categories.map(c => c.n), f.category, set('category'), 'sel', 'All')],
    ['person', 'Person in charge', () => selectEl(S().persons, f.person, set('person'), 'sel', 'All')],
    ['kanban', 'Kanban category', () => selectEl(S().kanban, f.kanban, set('kanban'), 'sel', 'All')],
    ['decision', 'Decision', () => selectEl(DECISIONS, f.decision, set('decision'), 'sel', 'All')],
    ['type', 'Repetitive / Dynamic', () => selectEl([['variable', 'Dynamic'], ['recurring', 'Repetitive']], f.type, set('type'), 'sel', 'All')],
    ['daysFrom', 'Days left · from', () => inp('daysFrom', 'number')], ['daysTo', 'Days left · to', () => inp('daysTo', 'number')],
    ['startFrom', 'Start date · from', () => inp('startFrom')], ['startTo', 'Start date · to', () => inp('startTo')],
    ['dueFrom', 'Due date · from', () => inp('dueFrom')], ['dueTo', 'Due date · to', () => inp('dueTo')],
    ['progFrom', 'Progress % · from', () => inp('progFrom', 'number')], ['progTo', 'Progress % · to', () => inp('progTo', 'number')],
    ['sortBy', 'Sort by', () => selectEl(SORTS, f.sortBy, set('sortBy'))], ['sortDir', 'Sort order', () => selectEl([['asc', 'Ascending'], ['desc', 'Descending']], f.sortDir, set('sortDir'))]
  ].filter(x => !hide.includes(x[0]));
  return h('div', { class: 'fgrid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))' } }, fields.map(([, l, mk]) => field(l, mk())));
}
const resetFilter = f => { const keep = { page: 0, open: f.open, recurring: f.recurring }; Object.assign(f, defaultFilter(), keep); };

/* ================= DYNAMIC TASKS ================= */
const VT_COLS = [
  { id: 'done', label: '', w: 48, first: true, stick: true, nosize: true, cls: 'c' },
  { id: 'name', label: 'Task name', w: 340, sort: 'name', stick: true, cls: 'nm' },
  { id: 'desc', label: 'Description', w: 280 },
  { id: 'category', label: 'Category', w: 150, sort: 'category' },
  { id: 'status', label: 'Status', w: 150, sort: 'status' },
  { id: 'priority', label: 'Priority', w: 125, sort: 'priority' },
  { id: 'person', label: 'Person', w: 130, sort: 'person' },
  { id: 'start', label: 'Start date', w: 140, sort: 'start' },
  { id: 'due', label: 'Due date', w: 140, sort: 'due' },
  { id: 'days', label: 'Days left', w: 90, sort: 'days', cls: 'c' },
  { id: 'kanban', label: 'Kanban', w: 130, sort: 'kanban' },
  { id: 'importance', label: 'Importance', w: 140 },
  { id: 'urgency', label: 'Urgency', w: 130 },
  { id: 'decision', label: 'Decision', w: 125 },
  { id: 'progress', label: 'Progress', w: 170, sort: 'progress' },
  { id: 'project', label: 'Project', w: 150 },
  { id: 'phase', label: 'Phase', w: 160 },
  { id: 'notes', label: 'Notes', w: 240 },
  { id: 'actions', label: '', w: 152, last: true, nosize: true }
];
function tintSelect(sel, color) { sel.style.color = Theme.id === 'cream' ? `color-mix(in srgb, ${color} 55%, #1a130c)` : color; sel.style.fontWeight = '700'; sel.style.boxShadow = `inset 3px 0 0 ${color}`; }
function tintBar(sel, color) { sel.style.boxShadow = color ? `inset 4px 0 0 ${color}` : 'none'; sel.style.paddingLeft = color ? '14px' : ''; }
const catOpts = () => S().categories.map(c => c.n);
function catSelect(value, onchange) { const sel = selectEl(catOpts(), value || '', v => { onchange(v); tintBar(sel, categoryColor(v)); }, 'sel', '—'); tintBar(sel, categoryColor(value)); return sel; }
const GROUPS = [['', 'No grouping'], ['category', 'Category'], ['status', 'Status'], ['priority', 'Priority'], ['person', 'Person'], ['project', 'Project']];
Views.variable = () => {
  const u = UI.vt, today = D.today();
  const summary = h('div');
  const buildSummary = () => {
    const ts = DB.tasks, dn = ts.filter(t => t.done).length, dueT = ts.filter(t => t.due === today && !t.done).length, od = ts.filter(t => !t.done && t.due && t.due < today).length;
    const avg = ts.length ? Math.round(ts.reduce((a, t) => a + (t.done ? 100 : +t.progress || 0), 0) / ts.length) : 0;
    const list = items().filter(i => i.kind === 'variable');
    const st = countBy(list, i => i.status, S().statuses.map(s => s.n)).map((d, k) => ({ ...d, label: (statusEmoji(d.label) + ' ' + d.label).trim(), color: statusColor(d.label, k) }));
    summary.replaceChildren(
      h('div', { class: 'grid' },
        h('div', { class: 'c4', style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
          h('div', { class: 'card qcard' }, ring(pct(dn, ts.length), 'var(--accent)'), h('div', null, h('div', { class: 'l' }, 'Overall tasks completed'), h('div', { class: 'v' }, `${dn} of ${ts.length}`))),
          h('div', { class: 'grid', style: { gridTemplateColumns: '1fr 1fr' } },
            h('div', { class: 'card kpi' + (dueT ? ' hot' : '') }, h('div', { class: 'l' }, 'Due today'), h('div', { class: 'v' }, dueT)),
            h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Overdue'), h('div', { class: 'v', style: { color: od ? 'var(--bad)' : '' } }, od)),
          ), h('div', { class: 'card kpi' }, h('div', { class: 'l' }, 'Average progress'), h('div', { class: 'v' }, avg + '%'), pbar(avg))),
        h('div', { class: 'c4' }, card('Tasks by status', null, st.length ? donut(st, { label: 'Tasks' }) : h('div', { class: 'empty' }, 'No data'))),
        h('div', { class: 'c4' }, card('Task distribution', 'Per person in charge', hbars(countBy(list, i => i.person).map(d => ({ ...d, color: avColor(d.label) })))))));
  };
  buildSummary();

  const tbody = h('tbody'), host = h('div'), rowOf = new Map(), derived = new WeakMap(); let ordered = [];
  const byId = id => DB.tasks.find(t => t.id === id);
  const getTasks = () => {
    const q = u.q.toLowerCase(); let ts = DB.tasks.filter(t => (!q || (t.name + ' ' + t.desc + ' ' + t.notes).toLowerCase().includes(q)) && (!u.status || t.status === u.status) && (!u.priority || t.priority === u.priority) && (!u.person || t.person === u.person) && (!u.category || t.category === u.category) && (!u.hideDone || !t.done));
    if (u.sortBy) {
      const g = { name: t => t.name.toLowerCase(), status: t => t.status, priority: t => prioIdx(t.priority), person: t => t.person, category: t => S().categories.findIndex(c => c.n === t.category) + 1 || 99, start: t => t.start || '9', due: t => t.due || '9', days: t => t.done || !t.due ? 99999 : D.diff(t.due, today), progress: t => t.done ? 100 : +t.progress || 0, kanban: t => S().kanban.indexOf(t.kanban) }[u.sortBy];
      ts = ts.slice().sort((a, b) => (g(a) < g(b) ? -1 : g(a) > g(b) ? 1 : 0) * (u.sortDir === 'desc' ? -1 : 1));
    }
    return ts;
  };
  /* subtasks sit under their parent; groups collect rows by category / status / priority / person / project */
  const flatten = list => {
    const ids = new Set(list.map(t => t.id)), kids = new Map(), out = [];
    list.forEach(t => { if (t.parent && ids.has(t.parent)) { if (!kids.has(t.parent)) kids.set(t.parent, []); kids.get(t.parent).push(t); } });
    const walk = (t, depth) => { out.push({ t, depth }); const ch = kids.get(t.id) || []; if (ch.length && !u.collapsed[t.id]) ch.forEach(c => walk(c, depth + 1)); };
    list.filter(t => !(t.parent && ids.has(t.parent))).forEach(t => walk(t, 0)); return out;
  };
  const groupOf = t => {
    switch (u.group) {
      case 'category': return { key: t.category || '', label: t.category || 'Uncategorized', color: categoryColor(t.category) };
      case 'status': return { key: t.status || '', label: t.status || 'Unassigned', color: statusColor(t.status) };
      case 'priority': return { key: t.priority || '', label: t.priority || 'Unassigned', color: prioColor(t.priority) };
      case 'person': return { key: t.person || '', label: t.person || 'Unassigned', color: t.person ? avColor(t.person) : '' };
      default: { const p = S().projects.find(x => x.id === t.project); return { key: t.project || '', label: p ? p.name : 'No project', color: p ? p.color : '' }; }
    }
  };
  const groupOrder = key => { const arr = { category: catOpts(), status: S().statuses.map(x => x.n), priority: S().priorities.map(x => x.n), person: S().persons, project: S().projects.map(x => x.id) }[u.group] || []; const i = arr.indexOf(key); return i < 0 ? 999 : i; };
  const buildRows = ts => {
    if (!u.group) return flatten(ts);
    const m = new Map(); ts.forEach(t => { const g = groupOf(t); if (!m.has(g.key)) m.set(g.key, { ...g, list: [] }); m.get(g.key).list.push(t); });
    const out = []; [...m.values()].sort((a, b) => groupOrder(a.key) - groupOrder(b.key)).forEach(g => { out.push({ group: g }); if (!u.gcol[u.group + '|' + g.key]) out.push(...flatten(g.list)); });
    return out;
  };
  const paintParents = t => {
    let p = byId(t.parent), guard = 0;
    while (p && guard++ < 20) { const r = rowOf.get(p.id); if (r) { paintDerived(p, r); const pi = r.querySelector('input.pi'); if (pi) pi.value = p.done ? 100 : p.progress; const ck = r.querySelector('input.ck'); if (ck) ck.checked = !!p.done; } p = byId(p.parent); }
  };
  const edit = (t, fn, tr, refresh = true) => { mutate(() => fn(t), { render: false }); if (refresh) { paintDerived(t, tr); paintParents(t); buildSummary(); App.updateNav(); } };
  function paintDerived(t, tr) {
    const d = derived.get(tr); if (!d) return;
    const dl = t.due && !t.done ? D.diff(t.due, today) : null;
    d.days.className = 'dl num ' + (dl == null ? 'ok' : dl < 0 ? 'neg' : dl <= 2 ? 'soon' : 'ok'); d.days.textContent = dl == null ? '–' : dl;
    d.dec.replaceChildren(decBadge(decisionOf(t.importance, t.urgency)));
    d.pb.firstChild.style.width = (t.done ? 100 : clamp(+t.progress || 0, 0, 100)) + '%';
    tr.classList.toggle('done', !!t.done); tr.classList.toggle('hl', u.hl === t.id);
    tintSelect(d.prio, prioColor(t.priority));
    tr.style.setProperty('--rc', categoryColor(t.category) || 'transparent');
  }
  function fillRow(tr, t, depth) {
    tr.replaceChildren(); tr.className = '';
    const kids = DB.tasks.filter(c => c.parent === t.id).length, parent = byId(t.parent);
    const prio = selectEl(S().priorities.map(p => p.n), t.priority, v => edit(t, x => x.priority = v, tr), 'sel');
    const days = h('span'), dec = h('span'), pb = pbar(0);
    const startIn = inputEl('date', t.start, v => edit(t, x => { x.start = v; if (v && x.due && x.due < v) { x.due = v; dueIn.value = v; toast('Due date moved to match the start date'); } }, tr));
    const dueIn = inputEl('date', t.due, v => edit(t, x => { x.due = v; if (v && x.start && v < x.start) { x.start = v; startIn.value = v; toast('Start date moved to match the due date'); } }, tr));
    const pi = inputEl('number', t.done ? 100 : t.progress, v => edit(t, x => x.progress = clamp(+v || 0, 0, 100), tr), 'in pi'); pi.min = 0; pi.max = 100; pi.step = 5; pi.style.width = '66px';
    if (kids) { pi.disabled = true; pi.title = 'Progress is calculated from subtasks'; }
    const tgl = kids ? h('button', { class: 'tgl', title: u.collapsed[t.id] ? 'Expand subtasks' : 'Collapse subtasks', onclick: () => { u.collapsed[t.id] = !u.collapsed[t.id]; App.render(); } }, icon(u.collapsed[t.id] ? 'right' : 'down', 14), h('b', null, kids)) : (depth > 0 || (parent && !depth) ? h('span', { class: 'sub-ic', title: parent ? 'Subtask of ' + parent.name : '' }, icon('subtask', 14)) : null);
    const cells = {
      done: checkEl(t.done, v => mutate(() => setDone(t, v))),
      name: h('div', { class: 'nm-w', style: { paddingLeft: (depth || 0) * 22 + 'px' } }, tgl, autoArea(t.name, v => edit(t, x => x.name = v.trim(), tr, false))),
      desc: autoArea(t.desc, v => edit(t, x => x.desc = v, tr, false)),
      category: catSelect(t.category, v => edit(t, x => x.category = v, tr)),
      status: selectEl(S().statuses.map(s => [s.n, s.n]), t.status, v => edit(t, x => x.status = v, tr, false)),
      priority: prio,
      person: selectEl(S().persons, t.person, v => edit(t, x => x.person = v, tr, false), 'sel', '—'),
      start: startIn, due: dueIn, days,
      kanban: selectEl(S().kanban, t.kanban, v => edit(t, x => x.kanban = v, tr, false)),
      importance: selectEl(IMPORTANCE, t.importance, v => edit(t, x => x.importance = v, tr)),
      urgency: selectEl(URGENCY, t.urgency, v => edit(t, x => x.urgency = v, tr)),
      decision: dec,
      progress: h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '8px' } }, pi, h('div', { style: { flex: 1, minWidth: '40px' } }, pb)),
      project: selectEl(S().projects.map(p => [p.id, p.name]), t.project, v => edit(t, x => x.project = v, tr, false), 'sel', '—'),
      phase: inputEl('text', t.phase, v => edit(t, x => x.phase = v, tr, false)),
      notes: autoArea(t.notes, v => edit(t, x => x.notes = v, tr, false)),
      actions: h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '2px', justifyContent: 'flex-end' } },
        h('button', { class: 'btn sm ghost', title: 'Edit', onclick: () => taskForm(itemByKey('v:' + t.id)) }, icon('edit')),
        h('button', { class: 'btn sm ghost', title: 'Add subtask', onclick: () => taskForm(null, { parent: t.id, project: t.project, phase: t.phase, category: t.category, person: t.person, start: t.start, due: t.due }) }, icon('subtask')),
        h('button', { class: 'btn sm ghost', title: 'Highlight', onclick: () => { u.hl = u.hl === t.id ? '' : t.id; App.render(); } }, icon('filter')),
        h('button', { class: 'btn sm ghost danger', title: 'Delete', onclick: () => { if (kids && !ask('Delete this task and its subtasks?')) return; deleteItem(itemByKey('v:' + t.id)); } }, icon('trash')))
    };
    ordered.forEach(col => tr.append(ColT.td(col, cells[col.id])));
    derived.set(tr, { days, dec, pb, prio }); paintDerived(t, tr);
  }
  const groupRow = g => {
    const key = u.group + '|' + g.key, closed = !!u.gcol[key], n = ts_count(g);
    return h('tr', { class: 'grp', style: { '--gc': g.color || 'var(--dim)' } }, h('td', { colSpan: ordered.length }, h('div', { class: 'grp-in', onclick: () => { u.gcol[key] = !closed; App.render(); } }, icon(closed ? 'right' : 'down', 14), h('i', { class: 'grp-sw' }), h('b', null, g.label), h('span', { class: 'muted' }, n + ' tasks'))));
  };
  const ts_count = g => g.list.length;
  const drawTable = () => {
    const ts = getTasks(), rows = buildRows(ts), per = 100, pages = Math.max(1, Math.ceil(rows.length / per)); u.page = clamp(u.page, 0, pages - 1);
    const hd = ColT.head('variable', VT_COLS, { sort: { by: u.sortBy, dir: u.sortDir }, onSort: key => { u.sortDir = u.sortBy === key && u.sortDir === 'asc' ? 'desc' : 'asc'; u.sortBy = key; App.render(); }, redraw: () => App.render(), refit: () => fitAreas(host) });
    ordered = hd.ordered; tbody.replaceChildren(); rowOf.clear();
    rows.slice(u.page * per, (u.page + 1) * per).forEach(r => { if (r.group) { r.group.list = r.group.list || []; tbody.append(groupRow(r.group)); } else { const tr = h('tr'); fillRow(tr, r.t, r.depth); rowOf.set(r.t.id, tr); tbody.append(tr); } });
    host.replaceChildren(ts.length ? h('div', { class: 'tbl-wrap', dataset: { keep: 'vt' } }, h('table', { class: 'fx', style: { width: hd.width + 'px' } }, hd.colgroup, hd.thead, tbody)) : h('div', { class: 'empty card' }, DB.tasks.length ? 'No tasks match your filters' : 'No tasks yet — click “Add task” to create your first one'), pager(u, rows.length));
    fitAreas(host);
  };
  drawTable();
  const fileIn = h('input', { type: 'file', accept: '.csv,.txt,text/csv', style: { display: 'none' }, onchange: e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    f.text().then(txt => { const r = importTasksCSV(txt); if (r.error) return toast(r.error); App.render(); toast(`Imported ${r.added} new, ${r.updated} updated, ${r.skipped} skipped`, true); }).catch(() => toast('Could not read that CSV file'));
  } });
  const set = (k, v) => { u[k] = v; u.page = 0; App.render(); };
  const tools = h('div', null, h('div', { class: 'tools' },
    field('Search', Object.assign(inputEl('text', u.q, v => { u.q = v; u.page = 0; drawTable(); }, 'in', 'input'), { placeholder: 'Search tasks…' }), 'w2'),
    field('Status', selectEl(S().statuses.map(s => [s.n, s.n]), u.status, v => { u.status = v; u.page = 0; drawTable(); }, 'sel', 'All')),
    field('Priority', selectEl(S().priorities.map(p => p.n), u.priority, v => { u.priority = v; u.page = 0; drawTable(); }, 'sel', 'All')),
    field('Person', selectEl(S().persons, u.person, v => { u.person = v; u.page = 0; drawTable(); }, 'sel', 'All')),
    field('Category', selectEl(catOpts(), u.category, v => { u.category = v; u.page = 0; drawTable(); }, 'sel', 'All')),
    field('Group by', selectEl(GROUPS, u.group, v => set('group', v))),
    field('Color tasks by', selectEl([['priority', 'Priority'], ['category', 'Category']], S().colorBy, v => mutate(() => { S().colorBy = v; }))),
    h('div', { class: 'fld m-only' }, h('label', null, 'Sort by'), selectEl(VT_COLS.filter(c => c.sort).map(c => [c.sort, c.label]), u.sortBy, v => set('sortBy', v))),
    field('Highlight task', selectEl(DB.tasks.map(t => [t.id, t.name]), u.hl, v => { u.hl = v; App.render(); }, 'sel', '— none —'))),
    h('div', { class: 'tools' },
      h('label', { class: 'chip' + (u.hideDone ? ' on' : ''), onclick: () => { u.hideDone = !u.hideDone; App.render(); } }, u.hideDone ? '✓ ' : '', 'Hide completed'),
      h('span', { class: 'sp' }),
      btn('Reset columns', 'undo', () => { ColT.reset('variable'); App.render(); }, 'sm ghost hide-s'),
      btn('Delete completed', 'trash', () => { const n = DB.tasks.filter(t => t.done).length; if (!n) return toast('No completed tasks to delete'); if (!ask('Delete all completed tasks?')) return; mutate(db => { db.tasks = db.tasks.filter(t => !t.done); }, { toast: `${n} completed tasks deleted` }); }, 'danger hide-s'),
      btn('Import CSV', 'upload', () => fileIn.click(), 'hide-s'), fileIn,
      btn('Export CSV', 'dl', () => csvDownload('dynamic-tasks.csv', taskCsvRows(DB.tasks)), 'hide-s'), btn('Add task', 'plus', () => newTask(), 'pri')));
  return h('div', null, summary, h('div', { style: { height: '18px' } }), tools, host);
};

/* ================= REPETITIVE TASKS ================= */
const RC_COLS = [
  { id: 'name', label: 'Task name', w: 320, stick: true, cls: 'nm' }, { id: 'frequency', label: 'Frequency', w: 150 }, { id: 'desc', label: 'Description', w: 260 }, { id: 'category', label: 'Category', w: 150 },
  { id: 'priority', label: 'Priority', w: 125 }, { id: 'person', label: 'Person', w: 130 }, { id: 'importance', label: 'Importance', w: 140 }, { id: 'urgent', label: 'Urgent', w: 130 },
  { id: 'first', label: '1st date', w: 140 }, { id: 'end', label: 'End date', w: 140 }, { id: 'decision', label: 'Decision', w: 125 }, { id: 'occ', label: 'Occurrences', w: 150 },
  { id: 'actions', label: '', w: 120, last: true, nosize: true }
];
Views.recurring = () => {
  const tbody = h('tbody'), box = h('div'); let ordered = [];
  const fill = (tr, r) => {
    tr.replaceChildren(); const dec = h('span'), occ = h('span', { class: 'muted' });
    const paint = () => { dec.replaceChildren(decBadge(decisionOf(r.importance, r.urgency))); const ds = genDates(r); occ.textContent = ds.length ? `${ds.length} · next ${D.short(ds.find(d => d >= D.today()) || ds[ds.length - 1])}` : '–'; endIn.style.borderColor = r.end && r.end < r.first ? 'var(--bad)' : ''; };
    const ed = fn => { mutate(() => fn(r), { render: false }); paint(); App.updateNav(); };
    const endIn = inputEl('date', r.end, v => ed(() => r.end = v));
    const firstIn = inputEl('date', r.first, v => ed(() => { r.first = v; if (v && r.end && r.end < v) { r.end = v; endIn.value = v; toast('Due date moved to match the start date'); } }));
    const prio = selectEl(S().priorities.map(p => p.n), r.priority, v => { r.priority = v; ed(() => { }); tintSelect(prio, prioColor(v)); }); tintSelect(prio, prioColor(r.priority));
    const cells = {
      name: autoArea(r.name, v => ed(() => r.name = v.trim())), frequency: selectEl(Object.keys(FREQ), r.frequency, v => ed(() => r.frequency = v)), desc: autoArea(r.desc, v => ed(() => r.desc = v)),
      category: catSelect(r.category, v => ed(() => r.category = v)), priority: prio, person: selectEl(S().persons, r.person, v => ed(() => r.person = v), 'sel', '—'),
      importance: selectEl(IMPORTANCE, r.importance, v => ed(() => r.importance = v)), urgent: selectEl(URGENCY, r.urgency, v => ed(() => r.urgency = v)),
      first: firstIn, end: endIn, decision: dec, occ,
      actions: h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '2px', justifyContent: 'flex-end' } }, h('button', { class: 'btn sm ghost', title: 'Edit', onclick: () => recurringForm({ ref: r }) }, icon('edit')), h('button', { class: 'btn sm ghost', title: 'Duplicate', onclick: () => mutate(db => { const c = { ...r, id: uid(), name: r.name + ' (copy)' }; db.recurring.unshift(c); }) }, icon('copy')), h('button', { class: 'btn sm ghost danger', title: 'Delete', onclick: () => deleteItem({ kind: 'recurring', rid: r.id }) }, icon('trash')))
    };
    ordered.forEach(col => tr.append(ColT.td(col, cells[col.id])));
    tr.style.setProperty('--rc', categoryColor(r.category) || 'transparent');
    paint();
  };
  if (DB.recurring.length) {
    const hd = ColT.head('recurring', RC_COLS, { redraw: () => App.render(), refit: () => fitAreas(box) }); ordered = hd.ordered;
    DB.recurring.forEach(r => { const tr = h('tr'); fill(tr, r); tbody.append(tr); });
    box.append(h('div', { class: 'tbl-wrap', dataset: { keep: 'rc' } }, h('table', { class: 'fx', style: { width: hd.width + 'px' } }, hd.colgroup, hd.thead, tbody))); fitAreas(box);
  } else box.append(h('div', { class: 'empty card' }, 'No repetitive tasks yet. Create one to auto-generate its occurrences.'));
  const upcoming = items().filter(i => i.kind === 'recurring' && !i.done && i.date >= D.today()).sort((a, b) => a.date < b.date ? -1 : 1).slice(0, 6);
  return h('div', null,
    h('div', { class: 'banner' }, icon('repeat'), h('div', { style: { flex: 1, minWidth: '220px' } }, h('b', null, 'How it works · '), h('span', { class: 'muted' }, 'Define a task once with a frequency, first date and end date. Every occurrence is generated automatically and appears in the calendars, dashboard and Tasks Schedule, where you can edit single occurrences.')), btn('New repetitive task', 'plus', () => recurringForm(null), 'pri')),
    box, h('div', { class: 'grid mt' }, h('div', { class: 'c6' }, card('Next occurrences', null, listOrEmpty(upcoming, i => taskRow(i, { showDate: true, right: h('span', { class: 'dl ok' }, D.short(i.date)) }), 'No upcoming occurrences'))),
      h('div', { class: 'c6' }, card('Frequencies available', 'One time · Every week · 2 weeks · 4 weeks · Month · 2 months · Quarter · 6 months · Year', h('div', { class: 'row' }, Object.keys(FREQ).map(f => h('span', { class: 'chip' }, f)))))));
};

/* ================= TASKS SCHEDULE ================= */
Views.schedule = () => {
  const u = UI.sch, today = D.today();
  if (!u.init) { u.init = true; u.from = D.add(today, -14); u.to = D.add(today, 60); }
  const box = h('div'), count = h('span', { class: 'muted' });
  const run = () => {
    let li = items().filter(i => (!u.type || i.kind === u.type) && (!u.hideDone || !i.done) && (!u.status || i.status === u.status) && (!u.person || i.person === u.person) && (!u.from || i.date >= u.from) && (!u.to || i.date <= u.to));
    const dir = u.sortDir === 'desc' ? -1 : 1, g = { 'Due Date': i => i.date, 'Start Date': i => i.start || i.date, 'Days Left': i => i.daysLeft ?? 99999, 'Progress': i => i.progress, 'Task Name': i => i.name.toLowerCase() }[u.sortBy];
    li = li.slice().sort((a, b) => (g(a) < g(b) ? -1 : g(a) > g(b) ? 1 : 0) * dir || byPrio(a, b));
    count.textContent = li.length + ' task' + (li.length === 1 ? '' : 's');
    const per = 100; u.page = clamp(u.page, 0, Math.max(0, Math.ceil(li.length / per) - 1));
    const rows = li.slice(u.page * per, (u.page + 1) * per).map(i0 => {
      const tr = h('tr', { class: i0.done ? 'done' : '' }); let i = i0;
      const fresh = () => i = itemByKey(i0.key) || i;
      const ed = (f, v) => { setOverride(fresh(), f, v); i = fresh(); upd(); };
      const dec = h('td'), mod = h('td', { class: 'c' }), dl = h('td', { class: 'c' });
      const upd = () => { dec.replaceChildren(decBadge(i.decision)); dl.replaceChildren(h('span', { class: 'dl ' + dlClass(i) }, dlText(i))); mod.replaceChildren(i.modified ? h('button', { class: 'btn sm ghost', title: 'Modified from series — click to reset', onclick: () => mutate(db => { delete db.overrides[i.ovKey]; }, { toast: 'Occurrence reset' }) }, badge('edited', 'var(--accent)')) : ''); };
      const prio = selectEl(S().priorities.map(p => p.n), i.priority, v => { ed('priority', v); tintSelect(prio, prioColor(v)); }); tintSelect(prio, prioColor(i.priority));
      const decSel = selectEl(DECISIONS, i.decision, v => ed('decision', v));
      tr.append(h('td', { class: 'c' }, checkEl(i.done, v => toggleItem(fresh(), v))),
        h('td', { class: 'nm' }, h('div', { class: 'row', style: { flexWrap: 'nowrap', cursor: 'pointer', gap: '8px' }, onclick: () => openItem(fresh()) }, i.kind === 'recurring' ? h('span', { style: { color: 'var(--accent)' } }, '↻') : null, h('b', null, i.name))),
        h('td', null, badge(i.kind === 'recurring' ? 'Repetitive' : 'Dynamic', i.kind === 'recurring' ? 'var(--accent)' : 'var(--info)')),
        h('td', null, inputEl('date', i.date, v => ed('date', v))), h('td', null, h('span', { class: 'muted' }, i.desc)), h('td', null, prio), h('td', null, selectEl(S().persons, i.person, v => ed('person', v), 'sel', '—')), h('td', null, decSel), dec, dl, mod);
      upd(); return tr;
    });
    box.replaceChildren(rows.length ? h('div', { class: 'tbl-wrap', dataset: { keep: 'sch' } }, h('table', { style: { minWidth: '1250px' } }, h('thead', null, h('tr', null, ['Done', 'Task name', 'Type', 'Date', 'Description', 'Priority', 'Person in charge', 'Decision', 'Decision', 'Days left', ''].map((c, k) => h('th', { style: { minWidth: [60, 240, 100, 140, 220, 130, 140, 140, 120, 90, 80][k] + 'px' } }, k === 7 ? 'Change decision' : k === 8 ? 'Current' : c)))), h('tbody', null, rows))) : h('div', { class: 'empty card' }, 'No tasks in this range'), pager(u, li.length));
  };
  const set = k => v => { u[k] = v; u.page = 0; run(); };
  const tools = h('div', { class: 'tools' },
    field('Show', selectEl([['recurring', 'Repetitive only'], ['variable', 'Dynamic only']], u.type, set('type'), 'sel', 'All tasks')),
    field('From', inputEl('date', u.from, set('from'))), field('To', inputEl('date', u.to, set('to'))),
    field('Status', selectEl(S().statuses.map(s => [s.n, s.n]), u.status, set('status'), 'sel', 'All')),
    field('Person', selectEl(S().persons, u.person, set('person'), 'sel', 'All')),
    field('Sort by', selectEl(SORTS, u.sortBy, set('sortBy'))), field('Order', selectEl([['asc', 'Ascending'], ['desc', 'Descending']], u.sortDir, set('sortDir'))),
    h('label', { class: 'chip' + (u.hideDone ? ' on' : ''), onclick: () => { u.hideDone = !u.hideDone; App.render(); } }, u.hideDone ? '✓ ' : '', 'Hide completed'), h('span', { class: 'sp' }), count);
  run();
  return h('div', null, h('div', { class: 'banner' }, icon('sched'), h('div', null, h('b', null, 'One list for everything. '), h('span', { class: 'muted' }, 'Repetitive occurrences and dynamic tasks together. Change the date, priority, person or decision of a single occurrence without touching the series — edited ones are tagged.'))), tools, box);
};

/* ================= TASKS FILTER ================= */
Views.filter = () => {
  const f = UI.flt, today = D.today(), box = h('div'), cnt = h('b');
  const run = () => {
    const li = applyFilters(items(), f); cnt.textContent = li.length + ' result' + (li.length === 1 ? '' : 's');
    const per = 100; f.page = clamp(f.page, 0, Math.max(0, Math.ceil(li.length / per) - 1));
    const rows = li.slice(f.page * per, (f.page + 1) * per).map(i => h('tr', { class: i.done ? 'done' : '', style: { cursor: 'pointer' }, onclick: () => openItem(i) },
      h('td', { class: 'c' }, checkEl(i.done, v => toggleItem(i, v, { render: true }))), h('td', { class: 'nm' }, h('b', null, (i.kind === 'recurring' ? '↻ ' : '') + i.name), i.parentName && h('div', { class: 'muted', style: { fontSize: '11px' } }, '↳ ' + i.parentName)), h('td', null, h('span', { class: 'muted' }, i.desc)), h('td', null, i.category ? badge(i.category, categoryColor(i.category) || 'var(--muted)') : ''),
      h('td', null, h('span', { class: 'row', style: { gap: '7px', flexWrap: 'nowrap' } }, statusIcon(i.status), i.status)), h('td', null, prioBadge(i.priority)), h('td', null, h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '6px' } }, avatar(i.person), i.person)),
      h('td', null, D.fmt(i.start, { day: '2-digit', month: 'short' })), h('td', null, D.fmt(i.date)), h('td', { class: 'c' }, h('span', { class: 'dl ' + dlClass(i) }, dlText(i))), h('td', null, i.kanban), h('td', null, i.importance), h('td', null, i.urgency),
      h('td', null, decBadge(i.decision)), h('td', null, h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '8px' } }, h('div', { style: { width: '70px' } }, pbar(i.progress)), h('span', { class: 'num' }, i.progress + '%'))), h('td', null, badge(i.kind === 'recurring' ? 'Repetitive' : 'Dynamic', i.kind === 'recurring' ? 'var(--accent)' : 'var(--info)')), h('td', null, h('span', { class: 'muted' }, i.notes))));
    const cols = ['Done', 'Task name', 'Description', 'Category', 'Status', 'Priority', 'Person in charge', 'Start', 'Due date', 'Days left', 'Kanban', 'Importance', 'Urgency', 'Decision', 'Progress', 'Repetitive / Dynamic', 'Notes'], w = [60, 230, 200, 130, 130, 120, 150, 90, 120, 80, 120, 130, 110, 120, 150, 140, 200];
    box.replaceChildren(rows.length ? h('div', { class: 'tbl-wrap', dataset: { keep: 'flt' } }, h('table', { style: { minWidth: w.reduce((a, b) => a + b) + 'px' } }, h('thead', null, h('tr', null, cols.map((c, k) => h('th', { style: { minWidth: w[k] + 'px' } }, c)))), h('tbody', null, rows))) : h('div', { class: 'empty card' }, 'No tasks match these filters'), pager(f, li.length));
  };
  const panelHost = h('div'); const drawPanel = () => panelHost.replaceChildren(filterPanel(f, run));
  drawPanel(); run();
  const preset = (label, patch) => h('button', { class: 'chip', onclick: () => { resetFilter(f); Object.assign(f, patch); drawPanel(); run(); } }, label);
  const wkEnd = D.add(today, 6 - ((D.dow(today) + 6) % 7));
  return h('div', null,
    h('div', { class: 'card' }, h('div', { class: 'card-h' }, h('div', null, h('h3', null, 'Filters'), h('p', null, 'Combine any criteria — results update instantly')), h('span', { class: 'sp' }), cnt,
      btn('Reset', 'undo', () => { resetFilter(f); drawPanel(); run(); }, 'sm'), btn('Export CSV', 'dl', () => csvDownload('tasks-filtered.csv', itemRows(applyFilters(items(), f))), 'sm hide-s')),
      h('div', { class: 'row', style: { marginBottom: '14px' } }, h('span', { class: 'up' }, 'Quick views'), preset('Open tasks', { done: 'open' }), preset('Due today', { dueFrom: today, dueTo: today }), preset('Overdue', { done: 'overdue' }), preset('This week', { dueFrom: D.weekStart(today, S().weekStart), dueTo: wkEnd, done: 'open' }), preset('High priority', { priority: 'Very High', done: 'open' }), preset('Completed', { done: 'done' }), preset('To Do now', { decision: 'To Do', done: 'open' })),
      panelHost), h('div', { style: { height: '16px' } }), box);
};

/* ================= DECISION-MAKING TASKS ================= */
Views.matrix = () => {
  const u = UI.mx, all = items();
  const inP = i => i.date && (u.month < 0 ? (u.year === 0 || i.date.slice(0, 4) === String(u.year)) : i.date.slice(0, 7) === u.year + '-' + pad(u.month + 1));
  const list = all.filter(inP);
  const Q = [['To Do', 'Do first'], ['To Decide', 'Schedule'], ['To Delegate', 'Delegate'], ['To Delete', 'Eliminate']];
  const quad = ([dec, sub]) => {
    const li = list.filter(i => i.decision === dec).sort((a, b) => a.done - b.done || (a.date < b.date ? -1 : 1)), dn = li.filter(i => i.done).length;
    const q = h('div', { class: 'quad', style: { '--c': DEC_COLOR[dec] } }, h('h4', null, dec, h('small', null, sub + ' · ' + dn + '/' + li.length)), pbar(pct(dn, li.length), 'g'),
      h('div', { class: 'lst' }, li.length ? li.map(i => { const r = h('div', { class: 'qi' + (i.done ? ' done' : ''), onclick: () => openItem(i) }, checkEl(i.done, v => toggleItem(i, v)), h('span', { class: 'nm' }, (i.kind === 'recurring' ? '↻ ' : '') + i.name), h('small', null, D.short(i.date)), avatar(i.person)); makeDraggable(r, i.key); return r; }) : h('div', { class: 'dim', style: { fontSize: '12px', padding: '10px' } }, 'Drop tasks here')));
    makeDropZone(q, key => { const i = itemByKey(key); if (i && i.decision !== dec) setDecision(i, dec); }); return q;
  };
  const periodLabel = u.month < 0 ? (u.year === 0 ? 'All time' : u.year) : MONTHS[u.month] + ' ' + u.year;
  const tiles = h('div', { class: 'grid' }, Q.map(([d]) => { const li = list.filter(i => i.decision === d), dn = li.filter(i => i.done).length; return h('div', { class: 'card qcard c3', style: { borderTop: '3px solid ' + DEC_COLOR[d] } }, ring(pct(dn, li.length), DEC_COLOR[d]), h('div', null, h('div', { class: 'l', style: { color: DEC_COLOR[d] } }, d), h('div', { class: 'v' }, dn + ' of ' + li.length), h('div', { class: 'muted', style: { fontSize: '11.5px' } }, 'completed'))); }));
  const tl = list.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  const table = h('div', { class: 'tbl-wrap', style: { maxHeight: '420px' } }, h('table', { style: { minWidth: '720px' } }, h('thead', null, h('tr', null, ['Done', 'Task', 'Due date', 'Importance', 'Urgency', 'Final decision'].map(c => h('th', null, c)))),
    h('tbody', null, tl.slice(0, 200).map(i => h('tr', { class: i.done ? 'done' : '', style: { cursor: 'pointer' }, onclick: () => openItem(i) }, h('td', { class: 'c' }, checkEl(i.done, v => toggleItem(i, v))), h('td', { class: 'nm' }, h('b', null, i.name)), h('td', null, D.fmt(i.date)), h('td', null, i.importance), h('td', null, i.urgency), h('td', null, decBadge(i.decision)))))));
  return h('div', null,
    h('div', { class: 'row', style: { marginBottom: '16px' } }, field('Year', selectEl([[0, 'All years'], ...yearOptions(new Date().getFullYear()).map(y => [y, y])], u.year, v => { u.year = +v; App.render(); })), field('Month', selectEl([[-1, 'Whole year'], ...MONTHS.map((m, k) => [k, m])], u.month, v => { u.month = +v; App.render(); })), h('span', { class: 'sp' }), h('span', { class: 'muted' }, 'Drag tasks between quadrants to change their importance & urgency'), btn('New task', 'plus', () => newTask(), 'pri')),
    card('Overall progress', periodLabel + ' · ' + list.length + ' tasks', tiles, null), h('div', { style: { height: '16px' } }),
    card('Eisenhower matrix', 'Important × Urgent', h('div', { class: 'mx' },
      h('div'), h('div', { class: 'ax h' }, 'URGENT'), h('div', { class: 'ax h' }, 'NOT URGENT'),
      h('div', { class: 'ax v' }, 'IMPORTANT'), quad(Q[0]), quad(Q[1]), h('div', { class: 'ax v' }, 'NOT IMPORTANT'), quad(Q[2]), quad(Q[3]))),
    h('div', { style: { height: '16px' } }), card('Task list', tl.length + ' tasks in ' + periodLabel, tl.length ? table : h('div', { class: 'empty' }, 'No tasks in this period')));
};

/* ================= KANBAN ================= */
/* Manual card order. It starts from the order the board shows (the chosen sort); choosing another sort puts the board back on that sort. */
const kbSorted = () => applyFilters(items(), { sortBy: UI.kb.sortBy });
function inOrder(list) {
  if (!DB.kbOrder || DB.kbSort !== (UI.kb.sortBy || '')) return list;
  const rank = new Map(DB.kbOrder.map((k, j) => [k, j]));
  return [...list].sort((a, b) => (rank.get(a.key) ?? 1e9) - (rank.get(b.key) ?? 1e9));
}
/* place a card before another one (null = end of the column) */
function placeCard(db, key, col, before) {
  const all = inOrder(kbSorted()), peers = new Set(all.filter(i => i.kanban === col).map(i => i.key));
  const keys = all.map(i => i.key).filter(k => k !== key);
  let at = before ? keys.indexOf(before) : -1;
  if (at < 0) at = keys.reduce((n, k, j) => peers.has(k) ? j + 1 : n, keys.length);
  keys.splice(at, 0, key); db.kbOrder = keys; db.kbSort = UI.kb.sortBy || '';
}
function reorderCard(i, col, before) {
  const now = inOrder(kbSorted()).filter(x => x.kanban === col).map(x => x.key);
  if ((now[now.indexOf(i.key) + 1] || null) === before) return;   // dropped where it already is
  mutate(db => placeCard(db, i.key, col, before), { toast: 'Order updated' });
}
function moveToColumn(i, col, before) {
  const place = db => { if (before !== undefined) placeCard(db, i.key, col, before); };
  const last = lastKanban(), wasLast = i.kanban === last || i.done;
  if (i.kind === 'variable') mutate(db => { const t = i.ref; if (col === last) { if (!t.done) setDone(t, true); } else { if (t.done) setDone(t, false); t.kanban = col; } place(db); }, { toast: 'Moved to ' + col });
  else mutate(db => { const o = db.overrides[i.ovKey] ||= {}; if (col === last) o.done = true; else { delete o.done; if (!Object.keys(o).length) delete db.overrides[i.ovKey]; } place(db); }, { toast: 'Moved to ' + col });
}
const KB_ORIENT_KEY = 'dashivo-kb-orient';
function kbOrient() { try { const v = localStorage.getItem(KB_ORIENT_KEY); if (v === 'horz' || v === 'vert') return v; } catch (e) { } return isPhone() ? 'vert' : 'horz'; }
Views.kanban = () => {
  const f = UI.kb, today = D.today(), board = h('div'), cnt = h('span', { class: 'muted' });
  f.cols ||= {}; f.lanes ||= {}; f.open_ck ||= {}; f.lane ||= '';
  const laneOf = i => {
    if (f.lane === 'project') { const p = S().projects.find(x => x.id === i.project); return p ? p.name : 'No project'; }
    if (f.lane === 'category') return i.category || 'Uncategorized';
    return i.person || 'Unassigned';
  };
  // compact card for the all-columns view
  const chip = i => {
    const c = h('div', { class: 'kcard mini' + (i.done ? ' done' : ''), style: { '--c': taskColor(i) }, onclick: () => openItem(i), dataset: { key: i.key } },
      h('span', { class: 'grip', title: 'Drag to move', onclick: e => e.stopPropagation() }, '⠿'), h('span', { class: 'tt' }, (i.kind === 'recurring' ? '↻ ' : '') + i.name));
    makeDraggable(c, i.key); return c;
  };
  const overview = () => isPhone() && f.view === 'all';
  const orient = () => f.orient ||= kbOrient();
  const card_ = i => {
    const od = isOverdue(i), k2 = h('div', { class: 'kcard' + (i.done ? ' done' : ''), style: { '--c': taskColor(i) }, onclick: () => openItem(i), dataset: { key: i.key } },
      h('div', { class: 'p' }, h('span', { class: 'grip', title: 'Drag to move', onclick: e => e.stopPropagation() }, '⠿'), avatar(i.person), h('span', null, i.person || 'Unassigned'), h('span', { style: { marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px' } }, i.kind === 'variable' && h('button', { class: 'ico lib-save', title: 'Save to library', onclick: e => { e.stopPropagation(); saveToLibrary(i.id); } }, icon('lib', 15)), checkEl(i.done, v => toggleItem(i, v)))),
      h('div', { class: 'tt' }, (i.kind === 'recurring' ? '↻ ' : '') + i.name), i.parentName && h('div', { class: 'ds' }, '↳ ' + i.parentName), i.desc && h('div', { class: 'ds' }, i.desc),
      h('div', { class: 'row', style: { flexWrap: 'nowrap', gap: '8px' } }, h('div', { style: { flex: 1 } }, pbar(i.progress, i.done ? 'g' : '')), h('b', { style: { fontSize: '11.5px' } }, i.progress + '%')),
      h('div', { class: 'ft' }, badge([icon('cal', 12), D.short(i.date)], od ? 'var(--bad)' : 'var(--muted)'), badge([statusIcon(i.status, 12), i.status], statusColor(i.status)), prioBadge(i.priority), i.category && badge(i.category, categoryColor(i.category) || 'var(--muted)')),
      cardChecklist(i, f.open_ck[i.key], () => { f.open_ck[i.key] = !f.open_ck[i.key]; run(); }),
      // phones: a plain menu is the dependable way to move a card
      h('label', { class: 'move m-only', onclick: e => e.stopPropagation() }, h('span', null, 'Move to'), selectEl(S().kanban, i.kanban, v => moveToColumn(i, v))));
    makeDraggable(k2, i.key); return k2;
  };
  const inCol = (li, col, k) => inOrder(li).filter(i => i.kanban === col || (k === 0 && !S().kanban.includes(i.kanban)));
  // on a phone every column starts folded except the first one that has cards
  const closedCols = li => {
    const first = S().kanban.find((c, k) => inCol(li, c, k).length);
    return S().kanban.map(c => overview() ? false : f.cols[c] ?? (isPhone() && orient() === 'vert' && c !== first));
  };
  const boardFor = (li, closed) => h('div', { class: 'kb' + (overview() ? ' all' : '') + (overview() ? '' : orient() === 'vert' ? ' vert' : ' horz'), dataset: { keep: 'kb' }, style: overview() || orient() === 'vert' ? null : { gridTemplateColumns: closed.map(x => x ? '56px' : 'minmax(272px,1fr)').join(' ') } },
    S().kanban.map((col, k) => {
      const cards = inCol(li, col, k), shut = closed[k];
      const c = h('div', { class: 'kcol' + (shut ? ' shut' : '') },
        h('h4', { onclick: () => { if (overview()) { f.view = ''; S().kanban.forEach(x => { f.cols[x] = x !== col; }); paintViews(); } else f.cols[col] = !shut; run(); } },
          h('button', { class: 'fold', title: shut ? 'Expand' : 'Collapse' }, icon(shut ? 'right' : 'down', 16)),
          h('i', { class: 'sw', style: { background: CHART_COLORS[k % CHART_COLORS.length] } }), h('span', { class: 'cn' }, col), h('span', { class: 'n' }, cards.length),
          h('button', { class: 'btn sm ghost add', title: 'Add task here', onclick: e => { e.stopPropagation(); newTask({ kanban: col }); } }, icon('plus'))),
        !shut && cards.map(overview() ? chip : card_), !shut && !cards.length && h('div', { class: 'dim', style: { fontSize: '12px', textAlign: 'center', padding: '24px 0' } }, 'Drop cards here'));
      makeDropZone(c, (key, y, x) => {
        const i = itemByKey(key); if (!i) return;
        const before = shut ? null : cardBefore(c, y, key, x)?.dataset.key || null;
        if (i.kanban !== col) moveToColumn(i, col, before); else if (!shut) reorderCard(i, col, before);
      }); return c;
    }));
  let shown = [], laneNames = [];
  const viewBtns = h('div', { class: 'kb-views m-only' });
  const paintViews = () => (viewBtns.dataset.view = f.view || '', viewBtns.replaceChildren(...[['', 'One by one'], ['all', 'All columns']].map(([v, l]) =>
    h('button', { class: (f.view || '') === v ? 'on' : '', onclick: () => { f.view = v; paintViews(); run(); } }, l))));
  paintViews();
  const run = () => {
    const keep = new Map($$('.kb', board).map((e, k) => [k, e.scrollLeft]));
    const tiles = new Map($$('.kcol', board).map((e, k) => [k, e.scrollTop]));
    let src = items().filter(i => i.kind === 'variable' || (f.recurring && i.date >= D.add(today, -7) && i.date <= D.add(today, 30)));
    const li = applyFilters(src, f); shown = li; cnt.textContent = li.length + ' cards';
    const closed = closedCols(li);
    if (!f.lane) { laneNames = []; board.replaceChildren(boardFor(li, closed)); }
    else {
      laneNames = [...new Set(li.map(laneOf))].sort((a, b) => a.localeCompare(b));
      board.replaceChildren(...laneNames.map(name => {
        const mine = li.filter(i => laneOf(i) === name), shut = f.lanes[f.lane + '|' + name];
        return h('section', { class: 'lane' },
          h('button', { class: 'lane-h', onclick: () => { f.lanes[f.lane + '|' + name] = !shut; run(); } }, icon(shut ? 'right' : 'down', 16), h('b', null, name), h('span', { class: 'n' }, mine.length)),
          !shut && boardFor(mine, closed));
      }));
    }
    $$('.kb', board).forEach((e, k) => { e.scrollLeft = keep.get(k) || 0; });
    $$('.kcol', board).forEach((e, k) => { e.scrollTop = tiles.get(k) || 0; });
  };
  const foldAll = shut => {
    S().kanban.forEach(c => { f.cols[c] = shut; });
    laneNames.forEach(n => { f.lanes[f.lane + '|' + n] = false; });
    shown.forEach(i => { if (i.kind === 'variable' && i.ref.checklist?.length) f.open_ck[i.key] = !shut; });
    run();
  };
  const orientBtns = h('div', { class: 'seg kb-orient', role: 'group' });
  const paintOrient = () => orientBtns.replaceChildren(...[['horz', 'Horizontal', 'kb-h'], ['vert', 'Vertical', 'kb-v']].map(([v, l, ic]) =>
    h('button', { class: orient() === v ? 'on' : '', 'aria-pressed': orient() === v, onclick: () => { if (orient() === v) return; f.orient = v; try { localStorage.setItem(KB_ORIENT_KEY, v); } catch (e) { } paintOrient(); run(); } }, icon(ic, 15), h('span', null, l))));
  paintOrient();
  const viewTools = h('div', { class: 'row kb-tools', style: { marginBottom: '14px' } },
    h('span', { class: 'up' }, 'Layout'), orientBtns,
    h('span', { class: 'up' }, 'Swimlanes'), selectEl([['', 'None'], ['project', 'Project'], ['category', 'Category'], ['person', 'Person']], f.lane, v => { f.lane = v; run(); }),
    btn('Expand all', 'down', () => foldAll(false), 'sm'), btn('Collapse all', 'right', () => foldAll(true), 'sm'));
  const panelHost = h('div', { style: { display: f.open ? '' : 'none', marginBottom: '16px' } }); const drawPanel = () => panelHost.replaceChildren(card('Filters', null, h('div', null, filterPanel(f, run, { hide: ['kanban', 'type'] }), h('div', { style: { marginTop: '12px' } }, btn('Reset filters', 'undo', () => { resetFilter(f); drawPanel(); run(); }, 'sm')))));
  drawPanel(); run();
  return h('div', null,
    h('div', { class: 'row', style: { marginBottom: '16px' } }, btn('Filters', 'filter', () => { f.open = !f.open; panelHost.style.display = f.open ? '' : 'none'; }),
      h('label', { class: 'chip' + (f.recurring ? ' on' : ''), onclick: () => { f.recurring = !f.recurring; App.render(); } }, f.recurring ? '✓ ' : '', 'Include repetitive (±30 days)'), cnt, h('span', { class: 'sp' }), h('span', { class: 'muted hide-s' }, 'Drag cards between columns · moving to “' + lastKanban() + '” completes the task'), btn('Add a new task', 'plus', () => newTask(), 'pri')),
    panelHost, viewBtns, viewTools, board);
};
