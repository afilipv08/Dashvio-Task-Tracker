'use strict';
/* ================= CSV export / import for Dynamic Tasks ================= */
const TASK_CSV_HEAD = ['ID', 'Parent ID', 'Done', 'Task', 'Description', 'Category', 'Status', 'Priority', 'Person', 'Start', 'Due', 'Kanban', 'Importance', 'Urgency', 'Progress %', 'Project', 'Phase', 'Parent', 'Notes'];
function taskCsvRows(tasks) {
  const byId = new Map(DB.tasks.map(t => [t.id, t])), proj = id => (S().projects.find(p => p.id === id) || {}).name || '';
  return [TASK_CSV_HEAD].concat(tasks.map(t => [t.id, t.parent || '', t.done ? 'Yes' : '', t.name, t.desc, t.category || '', t.status, t.priority, t.person, t.start, t.due, t.kanban, t.importance, t.urgency, t.done ? 100 : t.progress, proj(t.project), t.phase || '', (byId.get(t.parent) || {}).name || '', t.notes]));
}
/* RFC-4180 style parser: quotes, escaped quotes, embedded newlines; delimiter auto-detected (, ; tab) */
function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
}
function parseDateFlex(v) {
  v = String(v ?? '').trim(); if (!v) return '';
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})([./-])(\d{1,2})\2(\d{2,4})$/.exec(v))) {
    let a = +m[1], b = +m[3]; y = +m[4]; if (y < 100) y += 2000;
    if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (m[2] === '.') { d = a; mo = b; } else if (I18N.lang === 'en') { mo = a; d = b; } else { d = a; mo = b; }
  } else if (/^\d{5}(\.\d+)?$/.test(v) && +v > 20000) { const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 864e5); y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate(); }
  else { const dt = new Date(v); if (isNaN(dt)) return ''; y = dt.getFullYear(); mo = dt.getMonth() + 1; d = dt.getDate(); }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return y + '-' + pad(mo) + '-' + pad(d);
}
const CSV_ALIASES = {
  id: ['id', 'taskid'], parentid: ['parentid'], parent: ['parent', 'parenttask', 'parentname'], done: ['done', 'completed', 'complete', 'finished'],
  name: ['task', 'taskname', 'name', 'title', 'taskdescription'], desc: ['description', 'desc', 'details'], category: ['category', 'cat', 'categories'],
  status: ['status', 'state'], priority: ['priority', 'prio'], person: ['person', 'personincharge', 'assignee', 'owner', 'assignedto', 'responsible'],
  start: ['start', 'startdate', 'begin', 'from'], due: ['due', 'duedate', 'deadline', 'end', 'enddate', 'finish'], kanban: ['kanban', 'kanbancategory', 'column', 'board'],
  importance: ['importance', 'important'], urgency: ['urgency', 'urgent'], progress: ['progress', 'percent', 'complete%', 'percentcomplete'],
  project: ['project'], phase: ['phase', 'group'], notes: ['notes', 'note', 'comments', 'comment'], type: ['type', 'kind']
};
function importTasksCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) return { error: 'Could not read that CSV file' };
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9%]/g, ''), head = rows[0].map(norm), col = {};
  for (const [k, al] of Object.entries(CSV_ALIASES)) { const i = head.findIndex(h_ => al.includes(h_)); if (i >= 0) col[k] = i; }
  if (col.name == null) return { error: 'No task names found in that CSV' };
  const get = (r, k) => (col[k] == null ? '' : String(r[col[k]] ?? '').trim());
  const res = { added: 0, updated: 0, skipped: 0 };
  mutate(db => {
    const s = db.settings, ci = (list, v) => list.find(x => String(x).toLowerCase() === v.toLowerCase()), byId = new Map(db.tasks.map(t => [t.id, t]));
    const pri = (v) => (s.priorities.find(p => p.n.toLowerCase() === v.toLowerCase()) || {}).n;
    const prio = n => n || 'Medium';
    const created = [], pend = [];
    for (const r of rows.slice(1)) {
      const type = get(r, 'type').toLowerCase(); if (/recurr|repet/.test(type)) { res.skipped++; continue; }
      const name = get(r, 'name'); if (!name) { res.skipped++; continue; }
      let t = get(r, 'id') && byId.get(get(r, 'id')), isNew = !t;
      if (!t) { t = blankTask({ name: '' }); }
      const set = (k, v) => { if (v !== '' && v != null) t[k] = v; };
      t.name = name; set('desc', get(r, 'desc')); set('notes', get(r, 'notes')); set('phase', get(r, 'phase'));
      const person = get(r, 'person'); if (person) { const e = ci(s.persons, person); if (e) t.person = e; else { s.persons.push(person); t.person = person; } }
      const cat = get(r, 'category'); if (cat) { const e = s.categories.find(c => c.n.toLowerCase() === cat.toLowerCase()); if (e) t.category = e.n; else { s.categories.push({ n: cat, c: CHART_COLORS[s.categories.length % CHART_COLORS.length] }); t.category = cat; } }
      const st = get(r, 'status'); if (st) { const e = s.statuses.find(x => x.n.toLowerCase() === st.toLowerCase()); if (e) t.status = e.n; else { s.statuses.push({ e: suggestIcon(st) || 'dot', auto: true, n: st }); t.status = st; } }
      const pr = get(r, 'priority'); if (pr) t.priority = pri(pr) || (isNew ? 'Medium' : t.priority); else if (isNew) t.priority = prio(t.priority);
      const kb = get(r, 'kanban'); if (kb) { const e = ci(s.kanban, kb); if (e) t.kanban = e; }
      const imp = get(r, 'importance'); if (imp) t.importance = /not|no|low|^n$/i.test(imp) ? 'Not Important' : 'Important';
      const urg = get(r, 'urgency'); if (urg) t.urgency = /not|no|low|^n$/i.test(urg) ? 'Not Urgent' : 'Urgent';
      const prg = get(r, 'progress').replace('%', ''); if (prg !== '' && !isNaN(+prg)) t.progress = clamp(Math.round(+prg), 0, 100);
      const proj = get(r, 'project'); if (proj) { let p = s.projects.find(x => x.name.toLowerCase() === proj.toLowerCase()); if (!p) { p = { id: uid(), name: proj, manager: s.persons[0] || '', color: CHART_COLORS[s.projects.length % CHART_COLORS.length] }; s.projects.push(p); } t.project = p.id; }
      const sd = parseDateFlex(get(r, 'start')), dd = parseDateFlex(get(r, 'due'));
      if (sd) t.start = sd; if (dd) t.due = dd;
      if (isNew) { if (!sd && dd) t.start = dd; if (!dd && sd) t.due = sd; }
      if (t.start && t.due && t.due < t.start) t.due = t.start;
      const dn = get(r, 'done'); if (dn) { const yes = /^(1|y|yes|true|x|✓|done|completed|da|ja|oui|si|sì)$/i.test(dn); if (yes !== !!t.done) setDone(t, yes, false); }
      pend.push({ t, pid: get(r, 'parentid'), pname: get(r, 'parent') });
      if (isNew) { db.tasks.push(t); byId.set(t.id, t); created.push(t); res.added++; } else res.updated++;
    }
    for (const { t, pid, pname } of pend) {
      let p = pid && byId.get(pid); if (!p && pname) p = db.tasks.find(x => x.id !== t.id && x.name.toLowerCase() === pname.toLowerCase());
      if (p && p.id !== t.id && !descendantIds(t.id, db).includes(p.id)) t.parent = p.id;
    }
    db.demo = false;
  }, { render: false });
  return res;
}
