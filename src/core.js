'use strict';
/* ============ helpers ============ */
const LS_KEY = 'mf-taskflow-v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function add(el, kids) { for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.append(k.nodeType ? k : document.createTextNode(k)); } }
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  add(el, kids); return el;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const D = {
  iso: d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
  parse(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); },
  today: () => D.iso(new Date()),
  add(s, n) { const d = D.parse(s); d.setDate(d.getDate() + n); return D.iso(d); },
  addMonths(s, n) { const d = D.parse(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(day, last)); return D.iso(d); },
  diff: (a, b) => Math.round((D.parse(a) - D.parse(b)) / 864e5),
  dow: s => D.parse(s).getDay(),
  fmt(s, o) { return s ? D.parse(s).toLocaleDateString(I18N.locale, o || { day: '2-digit', month: 'short', year: 'numeric' }) : ''; },
  short: s => D.fmt(s, { day: 'numeric', month: 'short' }),
  ym: s => s.slice(0, 7),
  mk: (y, m, d = 1) => y + '-' + pad(m + 1) + '-' + pad(d), // m is 0-based
  weekStart(s, ws) { const d = D.dow(s); return D.add(s, -((d - ws + 7) % 7)); },
  dim: (y, m) => new Date(y, m + 1, 0).getDate()
};
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
function hash(s) { let n = 0; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; }
const AV_COLORS = ['#fc9751', '#ffb37a', '#58a6ff', '#3ecf8e', '#b07cff', '#f5c451', '#ff6b9d', '#4fd1d9'];
const avColor = p => AV_COLORS[hash(p) % AV_COLORS.length];
const initials = p => String(p || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

/* ============ constants ============ */
const FREQ = {
  'One time': {}, 'Every Week': { days: 7 }, 'Every 2 Weeks': { days: 14 }, 'Every 4 Weeks': { days: 28 },
  'Every Month': { months: 1 }, 'Every 2 Months': { months: 2 }, 'Every Quarter': { months: 3 }, 'Every 6 Months': { months: 6 }, 'Every Year': { months: 12 }
};
const IMPORTANCE = ['Important', 'Not Important'];
const URGENCY = ['Urgent', 'Not Urgent'];
const DECISIONS = ['To Do', 'To Decide', 'To Delegate', 'To Delete'];
const DEC_COLOR = { 'To Do': '#fc9751', 'To Decide': '#58a6ff', 'To Delegate': '#f5c451', 'To Delete': '#8d95a3' };
const DEC_HELP = { 'To Do': 'Important · Urgent', 'To Decide': 'Important · Not Urgent', 'To Delegate': 'Not Important · Urgent', 'To Delete': 'Not Important · Not Urgent' };
function decisionOf(imp, urg) {
  if (!imp || !urg) return '';
  if (imp === 'Important') return urg === 'Urgent' ? 'To Do' : 'To Decide';
  return urg === 'Urgent' ? 'To Delegate' : 'To Delete';
}
function flagsOf(dec) {
  return { 'To Do': ['Important', 'Urgent'], 'To Decide': ['Important', 'Not Urgent'], 'To Delegate': ['Not Important', 'Urgent'], 'To Delete': ['Not Important', 'Not Urgent'] }[dec];
}
const CHART_COLORS = ['#fc9751', '#d9703f', '#b3a597', '#5b6470', '#3ecf8e', '#58a6ff', '#b07cff', '#f5c451'];
const STATUS_ICONS = {
  flag: ['To-Do', 'M4 22V4M4 4h13l-2 4 2 4H4'], inbox: ['Backlog', 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5'], trend: ['In Progress', 'M3 17l6-6 4 4 8-8M15 7h6v6'],
  pause: ['On hold', 'M8 5v14M16 5v14'], doc: ['Review', 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6M8 13h8M8 17h5'], play: ['Started', 'M6 4l14 8-14 8z'],
  alert: ['Overdue', 'M12 3l10 18H2zM12 10v5M12 18v.5'], x: ['Cancelled', 'M12 3a9 9 0 100 18 9 9 0 000-18zM15 9l-6 6M9 9l6 6'], check: ['Completed', 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12l3 3 5-6'],
  clock: ['Scheduled', 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2'], bolt: ['Urgent', 'M13 2L4 14h7l-1 8 9-12h-7z'], bulb: ['Idea', 'M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0012 3z'],
  target: ['Goal', 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z'], arrow: ['Launch', 'M7 17L17 7M8 7h9v9'], star: ['Important', 'M12 3l2.7 5.6 6.3.9-4.5 4.4 1 6.1L12 17l-5.5 3 1-6.1L3 9.5l6.3-.9z'],
  user: ['Assigned', 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0'], lock: ['Blocked', 'M6 11h12v9H6zM8 11V7a4 4 0 018 0v4'], mail: ['Waiting reply', 'M3 5h18v14H3zM3 6l9 7 9-7'],
  pin: ['Pinned', 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 7.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z'], dot: ['Other', 'M12 8a4 4 0 100 8 4 4 0 000-8z']
};
const ICON_RULES = [[/cancel|reject|drop|abandon|void/, 'x'], [/overdue|late|delay|risk|missed/, 'alert'], [/complet|done|finish|deliver|closed|resolved/, 'check'], [/block|stuck/, 'lock'],
  [/review|approv|qa|test|verify|check/, 'doc'], [/hold|pause|wait|stall|defer/, 'pause'], [/progress|doing|working|active|ongoing|wip/, 'trend'], [/start|begin|kick/, 'play'], [/launch|release|publish|ship/, 'arrow'],
  [/idea|plan|brainstorm|concept/, 'bulb'], [/urgent|hot|critical|asap/, 'bolt'], [/backlog|queue|inbox|later/, 'inbox'], [/schedul|upcoming|soon/, 'clock'], [/goal|target|focus/, 'target'],
  [/to ?do|new|open|pending|not started/, 'flag'], [/assign|owner/, 'user'], [/pin|keep/, 'pin'], [/reply|email|mail|message|answer/, 'mail']];
function suggestIcon(name) { const n = String(name || '').toLowerCase(); const r = ICON_RULES.find(x => x[0].test(n)); return r ? r[1] : ''; }

/* ============ default settings & demo data ============ */
function defaultSettings() {
  return {
    statuses: [{ e: 'flag', n: 'To-Do' }, { e: 'trend', n: 'In Progress' }, { e: 'pause', n: 'On Hold' }, { e: 'doc', n: 'In Review' }, { e: 'play', n: 'Started' }, { e: 'alert', n: 'Overdue' }, { e: 'x', n: 'Cancelled' }, { e: 'check', n: 'Completed' }],
    kanban: ['Backlog', 'To Do', 'In Progress', 'On Hold', 'Waiting For', 'To Review', 'Completed', 'Cancelled'],
    kanbanDone: 'Completed',
    persons: ['Alex', 'Maria', 'Daniel', 'Sofia'],
    priorities: [{ n: 'Very High', c: '#ff5d5d' }, { n: 'High', c: '#fc9751' }, { n: 'Medium', c: '#f5c451' }, { n: 'Low', c: '#58a6ff' }, { n: 'Very Low', c: '#8d95a3' }, { n: 'On Hold', c: '#b07cff' }],
    workdays: [1, 2, 3, 4, 5],
    weekStart: 1,
    holidays: [],
    projects: [],
    categories: [{ n: 'Marketing', c: '#d96fb0' }, { n: 'Product', c: '#fc9751' }, { n: 'Finance', c: '#3ecf8e' }, { n: 'Operations', c: '#58a6ff' }, { n: 'Admin', c: '#8d95a3' }, { n: 'Personal', c: '#b07cff' }],
    colorBy: 'priority',
    cols: {}
  };
}
function demoData() {
  const T = D.today(), o = n => D.add(T, n);
  const s = defaultSettings();
  s.projects = [
    { id: 'p1', name: 'Brand Refresh', manager: 'Alex', color: '#fc9751' },
    { id: 'p2', name: 'Spring Collection Launch', manager: 'Maria', color: '#58a6ff' },
    { id: 'p3', name: 'Shop Operations', manager: 'Sofia', color: '#3ecf8e' }
  ];
  s.holidays = [{ date: o(9), desc: 'Team holiday' }, { date: o(10), desc: 'Team holiday' }, { date: o(-12), desc: 'Public holiday' }];
  const row = (name, status, priority, person, st, du, kanban, imp, urg, prog, project, phase, desc, notes) => ({
    id: uid(), done: prog === 100, name, desc: desc || '', status, priority, person, start: o(st), due: o(du), kanban,
    importance: imp ? 'Important' : 'Not Important', urgency: urg ? 'Urgent' : 'Not Urgent', progress: prog, notes: notes || '', project: project || '', phase: phase || '', parent: '',
    category: project === 'p1' ? 'Marketing' : project === 'p2' ? 'Product' : (phase === 'Finance' ? 'Finance' : phase === 'Inventory' || phase === 'Daily ops' ? 'Operations' : 'Admin')
  });
  const tasks = [
    row('Define brand guidelines', 'Completed', 'High', 'Alex', -26, -14, 'Completed', 1, 0, 100, 'p1', 'Phase 1 · Strategy', 'Colors, typography and tone of voice'),
    row('Logo concepts & moodboards', 'Completed', 'Very High', 'Alex', -20, -8, 'Completed', 1, 1, 100, 'p1', 'Phase 1 · Strategy', 'Three directions presented'),
    row('Design new listing templates', 'In Progress', 'High', 'Maria', -10, 4, 'In Progress', 1, 1, 70, 'p1', 'Phase 2 · Design', 'Etsy listing images and banners'),
    row('Update shop banner & avatar', 'In Progress', 'Medium', 'Maria', -6, 2, 'To Review', 1, 1, 85, 'p1', 'Phase 2 · Design'),
    row('Rewrite shop About section', 'To-Do', 'Medium', 'Sofia', -1, 6, 'To Do', 0, 0, 20, 'p1', 'Phase 3 · Rollout', 'New story and policies'),
    row('Roll out new brand to all listings', 'To-Do', 'High', 'Daniel', 3, 20, 'Backlog', 1, 0, 0, 'p1', 'Phase 3 · Rollout'),
    row('Photograph spring products', 'In Progress', 'Very High', 'Daniel', -8, 0, 'In Progress', 1, 1, 80, 'p2', 'Phase 1 · Production', 'Studio session, 24 SKUs'),
    row('Edit & retouch photos', 'To-Do', 'High', 'Daniel', -2, 5, 'To Do', 1, 1, 30, 'p2', 'Phase 1 · Production'),
    row('Write listing titles & tags (SEO)', 'To-Do', 'High', 'Sofia', 2, 9, 'To Do', 1, 0, 10, 'p2', 'Phase 2 · Listing', 'Keyword research included'),
    row('Create launch email campaign', 'In Review', 'Medium', 'Maria', -4, 7, 'To Review', 1, 0, 90, 'p2', 'Phase 2 · Listing'),
    row('Schedule social media posts', 'To-Do', 'Medium', 'Maria', 4, 12, 'Backlog', 0, 1, 0, 'p2', 'Phase 3 · Launch'),
    row('Launch day checklist', 'To-Do', 'Very High', 'Alex', 12, 15, 'Backlog', 1, 1, 0, 'p2', 'Phase 3 · Launch'),
    row('Respond to customer messages', 'In Progress', 'High', 'Sofia', -3, 0, 'In Progress', 0, 1, 60, 'p3', 'Daily ops'),
    row('Reconcile monthly payouts', 'To-Do', 'Medium', 'Alex', -2, -1, 'To Do', 1, 1, 0, 'p3', 'Finance', 'Compare Etsy payouts with bank'),
    row('Tax filing preparation', 'On Hold', 'Very High', 'Alex', -15, 18, 'Backlog', 1, 0, 25, 'p3', 'Finance'),
    row('Reorder packaging supplies', 'To-Do', 'Low', 'Daniel', 0, 8, 'To Do', 0, 1, 0, 'p3', 'Inventory'),
    row('Audit best-selling listings', 'In Progress', 'Medium', 'Sofia', -5, 3, 'In Progress', 1, 0, 55, 'p3', 'Growth'),
    row('Try new shipping profiles', 'On Hold', 'On Hold', 'Daniel', -3, 25, 'Backlog', 0, 0, 0, 'p3', 'Growth'),
    row('Clean up old draft listings', 'To-Do', 'Very Low', 'Sofia', 1, 14, 'Backlog', 0, 0, 0, 'p3', 'Inventory'),
    row('Order sample fabrics', 'Completed', 'Medium', 'Maria', -18, -9, 'Completed', 0, 1, 100, 'p2', 'Phase 1 · Production'),
    row('Book photographer assistant', 'To-Do', 'Low', 'Alex', 0, 1, 'To Do', 0, 1, 0, 'p2', 'Phase 1 · Production'),
    row('Review competitor pricing', 'To-Do', 'Medium', 'Maria', 5, 13, 'Backlog', 1, 0, 0, 'p3', 'Growth'),
    row('Archive last year receipts', 'To-Do', 'Very Low', 'Alex', 7, 28, 'Backlog', 0, 0, 0, 'p3', 'Finance'),
    row('Pay supplier invoices', 'Completed', 'High', 'Alex', -7, -3, 'Completed', 1, 1, 100, 'p3', 'Finance'),
    row('Plan Q-end promotion', 'To-Do', 'Medium', 'Maria', 6, 30, 'Backlog', 1, 0, 5)
  ];
  const sub = (parentName, name, status, st, du, prog, kanban) => { const p = tasks.find(t => t.name === parentName); const c = row(name, status, p.priority, p.person, st, du, kanban, p.importance === 'Important' ? 1 : 0, p.urgency === 'Urgent' ? 1 : 0, prog, p.project, p.phase); c.parent = p.id; c.category = p.category; tasks.push(c); };
  sub('Design new listing templates', 'Draft template layouts', 'Completed', -10, -4, 100, 'Completed');
  sub('Design new listing templates', 'Review colors with the team', 'In Progress', -5, 2, 60, 'In Progress');
  sub('Design new listing templates', 'Export final images', 'To-Do', 1, 4, 0, 'To Do');
  sub('Launch day checklist', 'Pack and label samples', 'To-Do', 12, 13, 0, 'Backlog');
  sub('Launch day checklist', 'Book the courier', 'To-Do', 13, 14, 0, 'Backlog');
  sub('Launch day checklist', 'Final listing check', 'To-Do', 14, 15, 0, 'Backlog');
  syncParents({ tasks });
  const mon = D.add(T, -((D.dow(T) + 6) % 7)); // monday of current week
  const rec = (name, frequency, desc, priority, person, imp, urg, first, end) => ({ id: uid(), name, frequency, desc, priority, person, importance: imp ? 'Important' : 'Not Important', urgency: urg ? 'Urgent' : 'Not Urgent', first, end, category: /sales|book|strategy/i.test(name) ? 'Finance' : /Inventory|Backup/i.test(name) ? 'Operations' : 'Marketing' });
  const recurring = [
    rec('Weekly sales review', 'Every Week', 'Check orders, conversion and traffic', 'High', 'Alex', 1, 0, mon, D.add(T, 120)),
    rec('Inventory count', 'Every 2 Weeks', 'Count stock and update listings', 'Medium', 'Daniel', 0, 1, D.add(mon, 2), D.add(T, 140)),
    rec('Post on Instagram & Pinterest', 'Every Week', 'Two posts per week', 'Low', 'Maria', 0, 1, D.add(mon, 3), D.add(T, 120)),
    rec('Monthly bookkeeping', 'Every Month', 'Update spreadsheet and receipts', 'Very High', 'Alex', 1, 1, D.add(T, 3), D.add(T, 330)),
    rec('Backup shop data', 'Every 4 Weeks', 'Export listings, orders and reviews', 'Medium', 'Sofia', 1, 0, D.add(T, 1), D.add(T, 200)),
    rec('Quarterly strategy meeting', 'Every Quarter', 'Review goals and plan next quarter', 'High', 'Alex', 1, 0, D.add(T, 11), D.add(T, 450))
  ];
  const overrides = {};
  const r0 = recurring[0];
  overrides[r0.id + '|' + D.add(mon, 0)] = { done: true };
  return { settings: s, tasks, recurring, overrides, demo: true };
}

/* ============ store ============ */
let DB, undoStack = [], redoStack = [], cache = null;
function loadDB() {
  try { const raw = localStorage.getItem(Users.key()); if (raw) { DB = JSON.parse(raw); } } catch (e) { }
  if (!DB || !DB.settings) DB = demoData();
  const d = defaultSettings();
  for (const k of Object.keys(d)) if (DB.settings[k] == null) DB.settings[k] = d[k];
  const sk = DB.settings.kanban, oldK = ['Backlog', 'To-Do', 'In Progress', 'Review', 'Done'];
  if (sk.length === 5 && sk.every((k, i) => k === oldK[i])) { const KM = { 'To-Do': 'To Do', 'Review': 'To Review', 'Done': 'Completed' }; const d = defaultSettings(); DB.settings.kanban = d.kanban; DB.settings.kanbanDone = 'Completed'; (DB.tasks || []).forEach(t => { if (KM[t.kanban]) t.kanban = KM[t.kanban]; }); }
  const OLD = { 'To do': 'To-Do', 'In progress': 'In Progress', 'Hold': 'On Hold', 'To review': 'In Review', 'Canceled': 'Cancelled' };
  DB.settings.statuses.forEach(st => { if (OLD[st.n]) st.n = OLD[st.n]; });
  (DB.tasks || []).forEach(t => { if (OLD[t.status]) t.status = OLD[t.status]; });
  DB.settings.statuses.forEach(st => { if (!STATUS_ICONS[st.e]) { st.e = suggestIcon(st.n) || 'dot'; st.auto = true; } });
  DB.tasks ||= []; DB.recurring ||= []; DB.overrides ||= {}; DB.library ||= [];
  DB.settings.cols ||= {};
  DB.tasks.forEach(t => { t.category ??= ''; t.parent ??= ''; });
  DB.recurring.forEach(r => { r.category ??= ''; });
  syncParents(DB);
}
const persist = debounce(() => { try { localStorage.setItem(Users.key(), JSON.stringify(DB)); } catch (e) { console.warn('Save failed', e); } }, 250);
function mutate(fn, opts = {}) {
  undoStack.push(JSON.stringify(DB)); if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0;
  fn(DB); syncParents(DB); cache = null; persist();
  if (opts.render !== false) App.render();
  if (opts.toast) toast(opts.toast, true);
}
function undo() {
  if (!undoStack.length) return toast('Nothing to undo');
  redoStack.push(JSON.stringify(DB)); DB = JSON.parse(undoStack.pop()); cache = null; persist(); App.render(); toast('Undone');
}
function redo() {
  if (!redoStack.length) return toast('Nothing to redo');
  undoStack.push(JSON.stringify(DB)); DB = JSON.parse(redoStack.pop()); cache = null; persist(); App.render(); toast('Redone');
}
function replaceDB(obj) { redoStack.length = 0; undoStack.push(JSON.stringify(DB)); DB = obj; DB.library ||= []; cache = null; persist(); App.render(); }

/* ============ derived data ============ */
const S = () => DB.settings;
const prioColor = p => (S().priorities.find(x => x.n === p) || {}).c || '#8d95a3';
const categoryColor = n => (S().categories.find(x => x.n === n) || {}).c || '';
const taskColor = i => (S().colorBy === 'category' && i.category && categoryColor(i.category)) || prioColor(i.priority);
const statusEmoji = () => '';
const statusIconKey = n => (S().statuses.find(x => x.n === n) || {}).e || 'dot';
const lastKanban = () => S().kanban.includes(S().kanbanDone) ? S().kanbanDone : S().kanban[S().kanban.length - 1];
const todoKanban = () => S().kanban.find(k => k === 'To Do') || S().kanban[1] || S().kanban[0];
function genDates(r) {
  if (!r.first) return [];
  const f = FREQ[r.frequency] || {}; const end = r.end || D.add(r.first, 365); const out = [];
  if (!f.days && !f.months) return [r.first];
  for (let i = 0; i < 800; i++) {
    const d = f.days ? D.add(r.first, f.days * i) : D.addMonths(r.first, f.months * i);
    if (d > end) break; out.push(d);
  }
  return out;
}
function items() {
  if (cache) return cache;
  const today = D.today(), out = [], byId = new Map(DB.tasks.map(t => [t.id, t]));
  for (const t of DB.tasks) {
    out.push({
      key: 'v:' + t.id, kind: 'variable', id: t.id, ref: t, name: t.name || '(untitled)', desc: t.desc, date: t.due, start: t.start || t.due, done: !!t.done,
      priority: t.priority, person: t.person, importance: t.importance, urgency: t.urgency, decision: decisionOf(t.importance, t.urgency),
      status: t.status, kanban: t.kanban, progress: t.done ? 100 : (+t.progress || 0), notes: t.notes, project: t.project, phase: t.phase,
      category: t.category || '', parent: t.parent || '', parentName: (byId.get(t.parent) || {}).name || '',
      daysLeft: t.due && !t.done ? D.diff(t.due, today) : null
    });
  }
  for (const r of DB.recurring) {
    for (const orig of genDates(r)) {
      const k = r.id + '|' + orig, o = DB.overrides[k] || {};
      const date = o.date || orig, done = !!o.done;
      const importance = o.importance || r.importance, urgency = o.urgency || r.urgency;
      out.push({
        key: 'r:' + k, kind: 'recurring', id: r.id, rid: r.id, orig, ovKey: k, ref: r, name: r.name, desc: r.desc, date, start: date, done,
        modified: !!(o.date || o.priority || o.person || o.importance || o.urgency), category: r.category || '', parent: '', parentName: '',
        priority: o.priority || r.priority, person: o.person || r.person, importance, urgency, decision: decisionOf(importance, urgency),
        status: done ? 'Completed' : (date < today ? 'Overdue' : 'To-Do'), kanban: done ? lastKanban() : todoKanban(), progress: done ? 100 : 0, notes: '',
        daysLeft: !done ? D.diff(date, today) : null
      });
    }
  }
  return cache = out;
}
const itemsOn = date => items().filter(i => i.date === date);
function isOverdue(i) { return !i.done && i.date && i.date < D.today(); }
function isHoliday(date) { return S().holidays.find(h => h.date === date); }
function isWorkday(date) { return S().workdays.includes(D.dow(date)) && !isHoliday(date); }
function workDays(a, b) { if (!a || !b || b < a) return 0; let n = 0; for (let d = a; d <= b; d = D.add(d, 1)) if (isWorkday(d)) n++; return n; }
function ganttStatus(t) {
  const today = D.today();
  if (t.done || +t.progress >= 100) return 'Completed';
  if (t.priority === 'On Hold') return 'On Hold';
  if (!t.start || !t.due) return 'Pending';
  if (t.due < today) return 'Delayed';
  if (t.start > today) return 'Not Started';
  return 'In Progress';
}
const GANTT_COLORS = { 'Completed': '#3ecf8e', 'In Progress': '#fc9751', 'Not Started': '#58a6ff', 'Delayed': '#ff5d5d', 'On Hold': '#b07cff', 'Pending': '#8d95a3' };

/* ============ task operations ============ */
const childrenOf = (id, db = DB) => db.tasks.filter(c => c.parent === id && c.id !== id);
function descendantIds(id, db = DB) { const out = [], seen = new Set([id]), q = [id]; while (q.length) { const p = q.shift(); childrenOf(p, db).forEach(c => { if (!seen.has(c.id)) { seen.add(c.id); out.push(c.id); q.push(c.id); } }); } return out; }
function syncParents(db) {
  const byId = new Map(db.tasks.map(t => [t.id, t])), kids = new Map();
  for (const t of db.tasks) { if (t.parent && (t.parent === t.id || !byId.has(t.parent))) t.parent = ''; if (t.parent) { if (!kids.has(t.parent)) kids.set(t.parent, []); kids.get(t.parent).push(t); } }
  const depth = t => { let d = 0, p = t; const seen = new Set(); while (p.parent && byId.has(p.parent) && !seen.has(p.id)) { seen.add(p.id); p = byId.get(p.parent); d++; } return d; };
  const parents = [...kids.keys()].map(id => byId.get(id)).sort((a, b) => depth(b) - depth(a));
  for (const p of parents) {
    const ch = kids.get(p.id), all = ch.every(c => c.done);
    if (all && !p.done) setDone(p, true, false); else if (!all && p.done) setDone(p, false, false);
    if (!p.done) p.progress = Math.round(ch.reduce((a, c) => a + (c.done ? 100 : +c.progress || 0), 0) / ch.length);
  }
}
function setDone(t, val, cascade = true) {
  if (val) { t.prev = { status: t.status, progress: t.progress, kanban: t.kanban }; t.done = true; t.progress = 100; if (S().statuses.some(s => s.n === 'Completed')) t.status = 'Completed'; t.kanban = lastKanban(); t.doneAt = D.today(); }
  else { t.done = false; const p = t.prev || {}; t.status = p.status && p.status !== 'Completed' ? p.status : 'In Progress'; t.progress = p.progress != null && p.progress < 100 ? p.progress : 80; t.kanban = p.kanban && p.kanban !== lastKanban() ? p.kanban : todoKanban(); delete t.doneAt; }
  if (cascade) childrenOf(t.id).forEach(c => { if (!!c.done !== !!val) setDone(c, val, true); });
}
function toggleItem(i, val, opts) {
  if (i.kind === 'variable') mutate(() => setDone(i.ref, val), opts);
  else mutate(db => { const o = db.overrides[i.ovKey] ||= {}; o.done = val; if (!val && !Object.keys(o).length) delete db.overrides[i.ovKey]; }, opts);
}
function blankTask(def = {}) {
  const s = S(), T = D.today();
  return Object.assign({
    id: uid(), done: false, name: '', desc: '', status: s.statuses[0]?.n || '', priority: 'Medium', person: s.persons[0] || '', start: T, due: T, kanban: todoKanban(),
    importance: 'Important', urgency: 'Not Urgent', progress: 0, notes: '', project: '', phase: '', category: '', parent: ''
  }, def);
}
function blankRecurring(def = {}) {
  const T = D.today();
  return Object.assign({ id: uid(), name: '', frequency: 'Every Week', desc: '', priority: 'Medium', person: S().persons[0] || '', importance: 'Important', urgency: 'Not Urgent', first: T, end: D.add(T, 90), category: '' }, def);
}
function deleteItem(i) {
  if (i.kind === 'variable') { const n = descendantIds(i.id).length; mutate(db => { const gone = new Set([i.id, ...descendantIds(i.id, db)]); db.tasks = db.tasks.filter(t => !gone.has(t.id)); }, { toast: n ? `Task and ${n} subtask${n > 1 ? 's' : ''} deleted` : 'Task deleted' }); }
  else mutate(db => { db.recurring = db.recurring.filter(r => r.id !== i.rid); for (const k of Object.keys(db.overrides)) if (k.startsWith(i.rid + '|')) delete db.overrides[k]; }, { toast: 'Repetitive series deleted' });
}
function moveItemToDate(i, date) {
  if (i.kind === 'variable') mutate(() => {
    const t = i.ref; const span = t.start && t.due ? D.diff(t.due, t.start) : 0;
    t.due = date; if (t.start) t.start = D.add(date, -span);
  }, { toast: 'Moved to ' + D.fmt(date, { day: 'numeric', month: 'short' }) });
  else mutate(db => { (db.overrides[i.ovKey] ||= {}).date = date; }, { toast: 'Occurrence moved to ' + D.fmt(date, { day: 'numeric', month: 'short' }) });
}

/* ============ filtering / sorting ============ */
const SORTS = ['Due Date', 'Start Date', 'Days Left', 'Progress', 'Task Name'];
function defaultFilter() { return { done: 'all', daysFrom: '', daysTo: '', startFrom: '', startTo: '', dueFrom: '', dueTo: '', progFrom: '', progTo: '', name: '', kanban: '', category: '', priority: '', person: '', decision: '', status: '', type: '', sortBy: 'Due Date', sortDir: 'asc' }; }
function applyFilters(list, f) {
  const q = (f.name || '').toLowerCase().trim();
  let out = list.filter(i => {
    if (f.done === 'done' && !i.done) return false;
    if (f.done === 'open' && i.done) return false;
    if (f.done === 'overdue' && !isOverdue(i)) return false;
    if (q && !(i.name + ' ' + (i.desc || '') + ' ' + (i.notes || '')).toLowerCase().includes(q)) return false;
    if (f.kanban && i.kanban !== f.kanban) return false;
    if (f.category && i.category !== f.category) return false;
    if (f.priority && i.priority !== f.priority) return false;
    if (f.person && i.person !== f.person) return false;
    if (f.decision && i.decision !== f.decision) return false;
    if (f.status && i.status !== f.status) return false;
    if (f.type && i.kind !== f.type) return false;
    if (f.startFrom && (!i.start || i.start < f.startFrom)) return false;
    if (f.startTo && (!i.start || i.start > f.startTo)) return false;
    if (f.dueFrom && (!i.date || i.date < f.dueFrom)) return false;
    if (f.dueTo && (!i.date || i.date > f.dueTo)) return false;
    if (f.daysFrom !== '' && (i.daysLeft == null || i.daysLeft < +f.daysFrom)) return false;
    if (f.daysTo !== '' && (i.daysLeft == null || i.daysLeft > +f.daysTo)) return false;
    if (f.progFrom !== '' && i.progress < +f.progFrom) return false;
    if (f.progTo !== '' && i.progress > +f.progTo) return false;
    return true;
  });
  const dir = f.sortDir === 'desc' ? -1 : 1;
  const key = { 'Due Date': i => i.date || '9999', 'Start Date': i => i.start || '9999', 'Days Left': i => i.daysLeft ?? 99999, 'Progress': i => i.progress, 'Task Name': i => i.name.toLowerCase() }[f.sortBy] || (i => i.date);
  out = out.slice().sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * dir || (a.date < b.date ? -1 : 1); });
  return out;
}
function countBy(list, fn, order) {
  const m = new Map(); for (const i of list) { const k = fn(i); if (k == null || k === '') continue; m.set(k, (m.get(k) || 0) + 1); }
  const arr = [...m].map(([label, value]) => ({ label, value }));
  if (order) arr.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)); else arr.sort((a, b) => b.value - a.value);
  return arr;
}
function csvDownload(name, rows) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: fileName(name, 'csv') }); document.body.append(a); a.click(); a.remove();
}
function itemRows(list) {
  return [['Done', 'Type', 'Task', 'Description', 'Category', 'Status', 'Priority', 'Person', 'Start', 'Due', 'Days left', 'Kanban', 'Importance', 'Urgency', 'Decision', 'Progress %', 'Notes']]
    .concat(list.map(i => [i.done ? 'Yes' : '', i.kind, i.name, i.desc, i.category, i.status, i.priority, i.person, i.start, i.date, i.daysLeft ?? '', i.kanban, i.importance, i.urgency, i.decision, i.progress, i.notes]));
}

/* accounts + backup (see shell.js) */
const APP_CFG = { title: 'TaskFlow', slug: 'taskflow', required: ['settings', 'tasks'], blank: () => ({ settings: defaultSettings(), tasks: [], recurring: [], overrides: {}, library: [] }), reset() { undoStack.length = 0; redoStack.length = 0; cache = null; } };
