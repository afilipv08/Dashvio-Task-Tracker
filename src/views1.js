'use strict';
const Views = {};
const _now = new Date();
const UI = {
  dash: { year: _now.getFullYear(), month: _now.getMonth(), scope: 'month', sel: D.today() },
  month: { y: _now.getFullYear(), m: _now.getMonth(), sel: D.today() },
  week: { start: D.weekStart(D.today(), 1) },
  vt: { q: '', status: '', priority: '', person: '', category: '', group: '', collapsed: {}, gcol: {}, hideDone: false, hl: '', page: 0, sortBy: '', sortDir: 'asc' },
  sch: { type: '', hideDone: false, status: '', from: '', to: '', sortBy: 'Due Date', sortDir: 'asc', person: '', page: 0 },
  rec: {},
  flt: Object.assign(defaultFilter(), { page: 0 }),
  mx: { year: _now.getFullYear(), month: -1 },
  kb: Object.assign(defaultFilter(), { sortBy: 'Due Date', open: false, recurring: false }),
  gt: { project: '', zoom: 26, params: false, collapsed: {} }
};
function drill(patch) { resetFilter(UI.flt); Object.assign(UI.flt, patch); toast('Showing filtered tasks'); App.go('filter'); }
const prioIdx = p => { const k = S().priorities.findIndex(x => x.n === p); return k < 0 ? 99 : k; };
const byPrio = (a, b) => prioIdx(a.priority) - prioIdx(b.priority) || a.name.localeCompare(b.name);
const STATUS_COLOR = { 'To-Do': '#8d95a3', 'In Progress': '#fc9751', 'On Hold': '#b07cff', 'In Review': '#58a6ff', 'Started': '#ffb37a', 'Overdue': '#ff5d5d', 'Cancelled': '#5d6573', 'Completed': '#3ecf8e' };
const statusColor = (n, k = 0) => STATUS_COLOR[n] || CHART_COLORS[k % CHART_COLORS.length];
function yearOptions(center, span = 6) { const a = []; for (let y = center - span; y <= center + span; y++) a.push(y); return a; }
function demoBanner() {
  if (!DB.demo) return null;
  return h('div', { class: 'banner' }, h('span', { style: { color: 'var(--accent)' } }, icon('spark', 22)), h('div', { style: { flex: 1, minWidth: '200px' } }, h('b', null, 'You are exploring demo data. '), h('span', { class: 'muted' }, 'Everything is editable — start fresh whenever you are ready.')),
    btn('Clear demo data', 'trash', () => { if (ask('Remove all demo tasks and start with an empty workspace? Your Setup lists stay.')) mutate(db => { db.tasks = []; db.recurring = []; db.overrides = {}; db.demo = false; db.settings.projects = []; db.settings.holidays = []; }, { toast: 'Workspace cleared' }); }, 'sm'),
    btn('Keep it', null, () => mutate(db => { db.demo = false; }), 'sm ghost'));
}

/* ================= DASHBOARD ================= */
Views.dashboard = () => {
  const u = UI.dash, all = items(), today = D.today();
  const ymKey = u.year + '-' + pad(u.month + 1);
  const inScope = i => u.scope === 'all' || (i.date && (u.scope === 'year' ? i.date.slice(0, 4) === String(u.year) : i.date.slice(0, 7) === ymKey));
  const list = all.filter(inScope), done = list.filter(i => i.done).length, total = list.length;
  const dueToday = all.filter(i => i.date === today), overdue = all.filter(isOverdue);
  const inprog = list.filter(i => !i.done && i.status === 'In Progress');
  const up7 = all.filter(i => !i.done && i.date > today && i.date <= D.add(today, 7));
  const next14 = Array.from({ length: 14 }, (_, k) => all.filter(i => i.date === D.add(today, k - 3)).length);

  const kpi = (l, v, s, o = {}) => h('div', { class: 'card kpi' + (o.hot ? ' hot' : ''), style: { cursor: 'pointer' }, title: 'Click to see these tasks', onclick: o.go }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v), h('div', { class: 's ' + (o.cls || '') }, s), o.spark && sparkline(o.spark, o.color));
  const kpis = h('div', { class: 'kpis' },
    kpi('Tasks completed', `${done} of ${total}`, pct(done, total) + '% completion', { cls: 'up2', spark: next14, go: () => drill({ done: 'done' }) }),
    kpi('Due today', dueToday.length, dueToday.filter(i => i.done).length + ' already done', { go: () => drill({ dueFrom: today, dueTo: today }), hot: dueToday.some(i => !i.done), spark: next14.map((v, k) => k === 3 ? v + 1 : v) }),
    kpi('Overdue', overdue.length, overdue.length ? 'Needs attention' : 'All caught up', { go: () => drill({ done: 'overdue' }), cls: overdue.length ? 'down' : 'up2', color: '#ff5d5d', spark: next14.slice().reverse() }),
    kpi('In Progress', inprog.length, 'in selected period', { go: () => drill({ status: 'In Progress', done: 'open' }), spark: next14.slice(2).concat([2, 3]), color: TH.accent3 }),
    kpi('Next 7 days', up7.length, up7.filter(i => i.priority === 'Very High' || i.priority === 'High').length + ' high priority', { go: () => drill({ dueFrom: D.add(today, 1), dueTo: D.add(today, 7), done: 'open' }), spark: next14.slice(3), color: '#58a6ff' }));

  const controls = h('div', { class: 'row', style: { marginBottom: '16px' } },
    h('div', { class: 'row', style: { gap: '8px' } }, h('span', { class: 'up' }, 'Calendar setup'),
      selectEl(MONTHS.map((m, k) => [k, m]), u.month, v => { u.month = +v; App.render(); }, 'sel', null), selectEl(yearOptions(_now.getFullYear()), u.year, v => { u.year = +v; App.render(); })),
    h('div', { class: 'seg' }, [['month', 'Month'], ['year', 'Year'], ['all', 'All time']].map(([k, l]) => h('button', { class: u.scope === k ? 'on' : '', onclick: () => { u.scope = k; App.render(); } }, l))),
    h('span', { class: 'sp' }));
  controls.querySelectorAll('select').forEach(s => s.style.width = 'auto');

  // trend
  let labels = [], dueS = [], doneS = [], subtitle = '';
  if (u.scope === 'month') {
    const n = D.dim(u.year, u.month); subtitle = 'Daily · ' + MONTHS[u.month] + ' ' + u.year;
    for (let d = 1; d <= n; d++) { const dt = D.mk(u.year, u.month, d), li = all.filter(i => i.date === dt); labels.push(String(d)); dueS.push(li.length); doneS.push(li.filter(i => i.done).length); }
  } else {
    let months = [];
    if (u.scope === 'year') for (let m = 0; m < 12; m++) months.push(u.year + '-' + pad(m + 1));
    else { const ds = all.map(i => i.date).filter(Boolean).sort(); if (ds.length) { let c = ds[0].slice(0, 7); const e = ds[ds.length - 1].slice(0, 7); while (c <= e && months.length < 48) { months.push(c); c = D.addMonths(c + '-01', 1).slice(0, 7); } } }
    subtitle = 'Monthly · ' + (u.scope === 'year' ? u.year : 'all time');
    months.forEach(m => { const li = all.filter(i => i.date && i.date.slice(0, 7) === m); labels.push(MONTHS[+m.slice(5) - 1].slice(0, 3) + (u.scope === 'all' ? " '" + m.slice(2, 4) : '')); dueS.push(li.length); doneS.push(li.filter(i => i.done).length); });
  }
  const trend = card('Completion trend', subtitle, labels.length ? lineChart({ labels, series: [{ name: 'Tasks due', color: TH.accent, data: dueS, fill: true }, { name: 'Completed', color: TH.good, data: doneS }] }) : h('div', { class: 'empty' }, 'No tasks in this period'), null, 'c8');

  const stOrder = S().statuses.map(s => s.n);
  const stData = countBy(list, i => i.status, stOrder).map((d, k) => ({ ...d, label: (statusEmoji(d.label) + ' ' + d.label).trim(), raw: d.label, color: statusColor(d.label, k) }));
  const stCard = card('Task status', 'Share of tasks per status', list.length ? donut(stData, { center: total, label: 'Tasks', onSelect: d => drill({ status: d.raw }) }) : h('div', { class: 'empty' }, 'No data'), null, 'c4');

  // decision tiles
  const decTiles = DECISIONS.map(d => { const li = list.filter(i => i.decision === d), dn = li.filter(i => i.done).length;
    return h('div', { class: 'card qcard c-top c3', title: 'Open in Decision-Making Tasks', onclick: () => { UI.mx.year = u.scope === 'all' ? 0 : u.year; UI.mx.month = u.scope === 'month' ? u.month : -1; App.go('matrix'); }, style: { cursor: 'pointer', '--c': DEC_COLOR[d], borderTop: '3px solid ' + DEC_COLOR[d] } }, ring(pct(dn, li.length), DEC_COLOR[d]), h('div', null, h('div', { class: 'l', style: { color: DEC_COLOR[d] } }, d), h('div', { class: 'v' }, `${dn} of ${li.length}`), h('div', { class: 'muted', style: { fontSize: '11.5px' } }, DEC_HELP[d]))); });

  // calendar
  const first = D.mk(u.year, u.month, 1), gs = D.weekStart(first, S().weekStart), cells = [];
  const wd = Array.from({ length: 7 }, (_, k) => DAYS2[(S().weekStart + k) % 7].toUpperCase());
  wd.forEach(w => cells.push(h('div', { class: 'hd' }, w)));
  const weeks = Math.ceil(((D.dow(first) - S().weekStart + 7) % 7 + D.dim(u.year, u.month)) / 7);
  const hasTask = new Set(all.filter(i => !i.done).map(i => i.date));
  for (let k = 0; k < weeks * 7; k++) {
    const dt = D.add(gs, k), inM = dt.slice(0, 7) === ymKey;
    cells.push(h('button', { class: [!inM && 'out', hasTask.has(dt) && 'has', dt === today && 'today', dt === u.sel && 'sel', isHoliday(dt) && 'hol'].filter(Boolean).join(' '), title: isHoliday(dt)?.desc, onclick: () => { u.sel = dt; App.render(); } }, +dt.slice(8)));
  }
  const nav = (n) => { let m = u.month + n, y = u.year; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } u.month = m; u.year = y; App.render(); };
  const calCard = card('Calendar', null, h('div', null,
    h('div', { class: 'row', style: { marginBottom: '10px' } }, h('b', { style: { font: '800 15px var(--head)', letterSpacing: '.06em' } }, (MONTHS[u.month] + ' ' + u.year).toUpperCase()), h('span', { class: 'sp' }), btn('', 'left', () => nav(-1), 'sm ghost'), btn('', 'right', () => nav(1), 'sm ghost')),
    h('div', { class: 'mini' }, cells),
    h('div', { class: 'row', style: { marginTop: '14px', fontSize: '11.5px', color: 'var(--muted)', gap: '14px' } }, h('span', null, h('i', { style: { display: 'inline-block', width: '9px', height: '9px', borderRadius: '3px', background: 'var(--accent-soft)', border: '1px solid var(--accent)', marginRight: '6px' } }), 'Days with a task to do'), h('span', null, h('i', { style: { display: 'inline-block', width: '9px', height: '9px', borderRadius: '3px', border: '1px solid var(--accent)', marginRight: '6px' } }), "Today's date"))), null, 'c4');

  const dayList = all.filter(i => i.date === u.sel).sort(byPrio);
  const dayCard = card(u.sel === today ? "Today's tasks (" + dayList.length + ')' : 'Tasks · ' + D.fmt(u.sel, { weekday: 'short', day: 'numeric', month: 'short' }) + ' (' + dayList.length + ')', u.sel === today ? D.fmt(today, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Click a date in the calendar',
    h('div', null, listOrEmpty(dayList, i => taskRow(i), 'No tasks on this day'), h('div', { style: { marginTop: '12px' } }, btn('Add task', 'plus', () => newTask({ start: u.sel, due: u.sel }), 'sm'))), null, 'c4');

  const upList = all.filter(i => !i.done && i.date >= today).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : byPrio(a, b)).slice(0, 8);
  const upCard = card('Upcoming tasks', 'Next due, across everything', listOrEmpty(upList, i => taskRow(i, { showDate: true, right: h('span', { class: 'dl ok' }, D.short(i.date)) }), 'Nothing upcoming'), null, 'c4');

  const persData = countBy(list, i => i.person).map((d, k) => ({ ...d, color: avColor(d.label) }));
  const prioData = countBy(list, i => i.priority, S().priorities.map(p => p.n)).map(d => ({ ...d, color: prioColor(d.label) }));
  const kbData = countBy(list, i => i.kanban, S().kanban).map((d, k) => ({ ...d, color: CHART_COLORS[k % CHART_COLORS.length] }));
  const dist = card('Task distribution', 'Tasks per person in charge', hbars(persData, { onSelect: d => drill({ person: d.label }) }), null, 'c4');
  const prio = card('Task priority', 'Tasks per priority level', hbars(prioData, { onSelect: d => drill({ priority: d.label }) }), null, 'c4');
  const kb = card('Kanban category distribution', null, kbData.length ? donut(kbData, { label: 'Tasks', onSelect: d => drill({ kanban: d.label }) }) : h('div', { class: 'empty' }, 'No data'), null, 'c4');

  return h('div', null, demoBanner(), controls, kpis,
    h('div', { class: 'grid mt' }, trend, stCard),
    h('div', { class: 'grid mt' }, decTiles),
    h('div', { class: 'grid mt' }, calCard, dayCard, upCard),
    h('div', { class: 'grid mt' }, dist, prio, kb));
};

/* ================= MONTHLY CALENDAR ================= */
function dayPills(date, max = 3) {
  const li = itemsOn(date).sort(byPrio), out = [];
  li.slice(0, max).forEach(i => {
    const p = h('div', { class: 'pill' + (i.done ? ' done' : ''), style: { '--c': taskColor(i) }, title: `${i.name}\n${i.person || ''} · ${i.priority}`, onclick: e => { e.stopPropagation(); openItem(i); } },
      checkEl(i.done, v => toggleItem(i, v)), h('span', null, (i.kind === 'recurring' ? '↻ ' : '') + i.name));
    makeDraggable(p, i.key); out.push(p);
  });
  if (li.length > max) out.push(h('div', { class: 'more', onclick: e => { e.stopPropagation(); UI.month.sel = date; App.render(); } }, '+' + (li.length - max) + ' more'));
  return out;
}
Views.monthly = () => {
  const u = UI.month, today = D.today(), ws = S().weekStart, first = D.mk(u.y, u.m, 1), gs = D.weekStart(first, ws);
  const weeks = Math.ceil(((D.dow(first) - ws + 7) % 7 + D.dim(u.y, u.m)) / 7);
  const nav = n => { let m = u.m + n, y = u.y; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } u.m = m; u.y = y; App.render(); };
  const cal = h('div', { class: 'cal' });
  for (let k = 0; k < 7; k++) cal.append(h('div', { class: 'wd' }, DAYS3[(ws + k) % 7].toUpperCase()));
  for (let k = 0; k < weeks * 7; k++) {
    const dt = D.add(gs, k), inM = dt.slice(0, 7) === D.ym(first), hol = isHoliday(dt);
    const cell = h('div', { class: ['day', !inM && 'out', !S().workdays.includes(D.dow(dt)) && 'off', hol && 'hol', dt === today && 'today', dt === u.sel && 'sel'].filter(Boolean).join(' '), onclick: () => { u.sel = dt; App.render(); }, ondblclick: () => newTask({ start: dt, due: dt }) },
      h('div', { class: 'dn' }, h('span', { class: 'n' }, +dt.slice(8)), hol && h('span', { class: 'hn', title: hol.desc }, hol.desc), h('button', { class: 'plus', title: 'Add task', onclick: e => { e.stopPropagation(); newTask({ start: dt, due: dt }); } }, '+')), dayPills(dt, 3));
    makeDropZone(cell, key => { const i = itemByKey(key); if (i && i.date !== dt) moveItemToDate(i, dt); cell.classList.remove('over'); });
    cell.addEventListener('dragover', () => cell.classList.add('over')); cal.append(cell);
  }
  const dayList = itemsOn(u.sel).sort(byPrio), hol = isHoliday(u.sel);
  const side = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } },
    card('Daily calendar for', D.fmt(u.sel, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), h('div', null,
      hol && h('div', { class: 'badge', style: { '--c': 'var(--violet)', marginBottom: '10px' } }, hol.desc),
      !S().workdays.includes(D.dow(u.sel)) && !hol && h('div', { class: 'badge', style: { marginBottom: '10px' } }, 'Day off'),
      listOrEmpty(dayList, i => taskRow(i), 'No tasks on this day'), h('div', { style: { marginTop: '12px' } }, btn('Add task', 'plus', () => newTask({ start: u.sel, due: u.sel }), 'sm pri'))), null),
    card('Legend', null, h('div', { class: 'tl' }, S().priorities.map(p => h('div', { class: 'row', style: { fontSize: '12.5px' } }, h('i', { style: { width: '12px', height: '12px', borderRadius: '4px', background: p.c, display: 'inline-block' } }), p.n)),
      h('div', { class: 'row', style: { fontSize: '12.5px' } }, h('i', { style: { width: '12px', height: '12px', borderRadius: '4px', background: 'rgba(176,124,255,.4)' } }), 'Holiday / day off'),
      h('div', { class: 'muted', style: { fontSize: '11.5px', marginTop: '4px' } }, 'Drag a task to another day to reschedule · double-click a day to add'))));
  return h('div', null,
    h('div', { class: 'row', style: { marginBottom: '16px' } },
      btn('', 'left', () => nav(-1)), btn('', 'right', () => nav(1)), btn('Today', null, () => { u.y = _now.getFullYear(); u.m = _now.getMonth(); u.sel = today; App.render(); }),
      selectEl(MONTHS.map((m, k) => [k, m]), u.m, v => { u.m = +v; App.render(); }), selectEl(yearOptions(_now.getFullYear()), u.y, v => { u.y = +v; App.render(); }),
      h('span', { class: 'sp' }), h('span', { class: 'muted' }, "Today's date: ", h('b', { style: { color: 'var(--text)' } }, D.fmt(today, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))), btn('New task', 'plus', () => newTask(), 'pri')),
    h('div', { class: 'grid' }, h('div', { class: 'c8' }, cal), h('div', { class: 'c4' }, side)));
};

/* ================= WEEKLY CALENDAR ================= */
Views.weekly = () => {
  const u = UI.week, today = D.today(), days = Array.from({ length: 7 }, (_, k) => D.add(u.start, k));
  const wi = days.flatMap(d => itemsOn(d));
  const kp = (l, v, s) => h('div', { class: 'card kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, v), h('div', { class: 's' }, s));
  const done = wi.filter(i => i.done).length;
  const sum = h('div', { class: 'kpis', style: { gridTemplateColumns: 'repeat(4,minmax(0,1fr))', marginBottom: '16px' } },
    kp('Tasks this week', wi.length, D.short(days[0]) + ' – ' + D.short(days[6])), kp('Completed', done + ' of ' + wi.length, pct(done, wi.length) + '%'),
    kp('Overdue', wi.filter(isOverdue).length, 'in this week'), kp('High priority', wi.filter(i => !i.done && prioIdx(i.priority) <= 1).length, 'Very High + High'));
  const cols = days.map(dt => {
    const li = itemsOn(dt).sort(byPrio), hol = isHoliday(dt);
    const col = h('div', { class: 'wcol' + (dt === today ? ' today' : '') + (hol ? ' hol' : '') },
      h('div', { class: 'wh' }, h('b', null, +dt.slice(8)), h('span', null, DAYS3[D.dow(dt)]), h('span', { style: { marginLeft: 'auto', color: 'var(--dim)' }, title: li.length + ' tasks' }, li.length || ''), h('button', { class: 'btn sm ghost', style: { padding: '2px 8px' }, title: 'Add task', onclick: () => newTask({ start: dt, due: dt }) }, '+')),
      hol && h('div', { class: 'badge', style: { '--c': 'var(--violet)' } }, hol.desc), !S().workdays.includes(D.dow(dt)) && !hol && h('div', { class: 'dim', style: { fontSize: '11px' } }, 'Day off'),
      li.map(i => { const c = h('div', { class: 'wcard' + (i.done ? ' done' : ''), style: { '--c': taskColor(i) }, onclick: () => openItem(i) },
        h('div', { class: 't' }, checkEl(i.done, v => toggleItem(i, v)), h('span', null, (i.kind === 'recurring' ? '↻ ' : '') + i.name)),
        h('div', { class: 'f' }, avatar(i.person), prioBadge(i.priority), decBadge(i.decision))); makeDraggable(c, i.key); return c; }));
    makeDropZone(col, key => { const i = itemByKey(key); if (i && i.date !== dt) moveItemToDate(i, dt); }); return col;
  });
  return h('div', null,
    h('div', { class: 'row', style: { marginBottom: '16px' } },
      btn('', 'left', () => { u.start = D.add(u.start, -7); App.render(); }), btn('', 'right', () => { u.start = D.add(u.start, 7); App.render(); }),
      btn('This week', null, () => { u.start = D.weekStart(today, S().weekStart); App.render(); }),
      field('Start date', inputEl('date', u.start, v => { if (v) { u.start = v; App.render(); } })), h('span', { class: 'sp' }), btn('New task', 'plus', () => newTask(), 'pri')),
    sum, h('div', { class: 'week' }, cols));
};
