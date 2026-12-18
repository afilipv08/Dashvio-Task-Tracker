'use strict';
/* ================= GANTT ================= */
Views.gantt = () => {
  const u = UI.gt, today = D.today(), S_ = S();
  const projects = S_.projects, sel = projects.find(p => p.id === u.project);
  let tasks = DB.tasks.filter(t => (!u.project || t.project === u.project));
  const dated = tasks.filter(t => t.start && t.due);
  const px = u.zoom;
  const head = h('div', { class: 'row', style: { marginBottom: '16px' } },
    field('Project', selectEl(projects.map(p => [p.id, p.name]), u.project, v => { u.project = v; App.render(); }, 'sel', 'All projects')),
    field('Timeline', h('div', { class: 'seg' }, [['Days', 34], ['Weeks', 16], ['Months', 6]].map(([l, z]) => h('button', { class: px === z ? 'on' : '', onclick: () => { u.zoom = z; App.render(); } }, l)))),
    h('label', { class: 'chip' + (u.params ? ' on' : ''), style: { alignSelf: 'flex-end' }, onclick: () => { u.params = !u.params; App.render(); } }, u.params ? '✓ ' : '', 'Show parameters'),
    h('span', { class: 'sp' }), btn('Manage projects', 'cog', () => App.go('setup'), 'hide-s'), btn('New task', 'plus', () => newTask({ project: u.project }), 'pri'));
  if (!dated.length) return h('div', null, head, h('div', { class: 'card empty' }, 'No scheduled tasks for this project yet. Create a task and assign it to a project & phase.'));

  const minS = dated.map(t => t.start).sort()[0], maxE = dated.map(t => t.due).sort().reverse()[0];
  let tStart = D.add(minS < today ? minS : today, -3), tEnd = D.add(maxE > today ? maxE : today, 7);
  if (D.diff(tEnd, tStart) < 30) tEnd = D.add(tStart, 30);
  if (tEnd < D.addMonths(today, 6)) tEnd = D.addMonths(today, 6);   // always room to scroll ahead
  const n = D.diff(tEnd, tStart) + 1, W = n * px, X = d => D.diff(d, tStart) * px;
  const cols = [['Task', 250], ['Progress', 82], ['Start', 84], ['End', 84]].concat(u.params ? [['Days', 58], ['Work days', 76], ['Priority', 100], ['Person', 116], ['Status', 104], ['Days left', 76], ['WD left', 66], ['Delayed', 68]] : []);
  const LW = isPhone() ? 150 : cols.reduce((a, c) => a + c[1], 0);
  const cell = (w, ...k) => h('div', { class: 'g-c', style: { width: w + 'px' } }, ...k);

  // header
  const hdrR = h('div', { class: 'g-right', style: { width: W + 'px' } });
  let m = tStart.slice(0, 7);
  while (m <= tEnd.slice(0, 7)) {
    const ms = m + '-01' < tStart ? tStart : m + '-01'; hdrR.append(h('div', { class: 'g-mo', style: { left: X(ms) + 'px' } }, MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4))); m = D.addMonths(m + '-01', 1).slice(0, 7);
  }
  for (let k = 0; k < n; k++) {
    const d = D.add(tStart, k), wk = D.dow(d) === S_.weekStart;
    if (px >= 24 || (px >= 12 && wk) || (px < 12 && +d.slice(8) === 1))
      hdrR.append(h('div', { class: 'g-dy' + (d === today ? ' today' : '') + (!isWorkday(d) ? ' off' : ''), style: { left: k * px + 'px', width: (px >= 24 ? px : px * 7) + 'px' } }, px >= 24 ? (px >= 30 ? DAYS3[D.dow(d)][0] + '·' : '') + +d.slice(8) : +d.slice(8)));
  }
  const rows = [h('div', { class: 'g-row hd' }, h('div', { class: 'g-left', style: { width: LW + 'px' } }, cols.map(c => cell(c[1], c[0]))), hdrR)];

  // groups: project -> phase
  const groups = [];
  const pj = u.project ? [sel] : projects.concat([{ id: '', name: 'Unassigned', manager: '', color: '#8d95a3' }]);
  for (const p of pj) {
    if (!p) continue;
    const pt = tasks.filter(t => (t.project || '') === p.id); if (!pt.length) continue;
    const phases = [...new Set(pt.map(t => t.phase || 'General'))];
    groups.push({ p, phases: phases.map(ph => ({ name: ph, tasks: pt.filter(t => (t.phase || 'General') === ph) })), tasks: pt });
  }
  const barFor = (t, c, label) => {
    if (!t.start || !t.due) return null;
    const st = ganttStatus(t), col = GANTT_COLORS[st], prog = t.done ? 100 : +t.progress || 0;
    const bar = h('div', { class: 'g-bar', style: { '--c': col, left: X(t.start) + 'px', width: Math.max(px, (D.diff(t.due, t.start) + 1) * px) + 'px' } }, h('div', { class: 'f', style: { width: prog + '%' } }), h('span', null, px >= 16 ? prog + '%' : ''), h('i', { class: 'rz l' }), h('i', { class: 'rz r' }));
    tipBind(bar, () => `<b>${esc(t.name)}</b><br>${D.fmt(t.start)} → ${D.fmt(t.due)}<br>${st} · ${prog}%${t.person ? '<br>' + esc(t.person) : ''}`);
    let finger = false;
    bar.addEventListener('click', () => { if (finger) taskForm(itemByKey('v:' + t.id)); });
    bar.addEventListener('pointerdown', e => {
      finger = e.pointerType === 'touch'; if (finger) return;   // a swipe scrolls the timeline, a tap opens the task
      e.preventDefault(); const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm', x0 = e.clientX, s0 = t.start, d0 = t.due; let dd = 0, moved = false;
      const mv = ev => { dd = Math.round((ev.clientX - x0) / px); if (Math.abs(ev.clientX - x0) > 4) moved = true; let s = s0, d = d0; if (mode === 'm') { s = D.add(s0, dd); d = D.add(d0, dd); } else if (mode === 'l') { s = D.add(s0, dd); if (s > d0) s = d0; } else { d = D.add(d0, dd); if (d < s0) d = s0; } bar.style.left = X(s) + 'px'; bar.style.width = (D.diff(d, s) + 1) * px + 'px'; bar._s = s; bar._d = d; $('#tip').style.opacity = 0; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); if (!moved) return taskForm(itemByKey('v:' + t.id)); if (bar._s) mutate(() => { t.start = bar._s; t.due = bar._d; }, { toast: 'Dates updated · ' + D.short(bar._s) + ' → ' + D.short(bar._d) }); };
      const cancel = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); App.render(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    });
    return bar;
  };
  const avgProg = ts => ts.length ? Math.round(ts.reduce((a, t) => a + (t.done ? 100 : +t.progress || 0), 0) / ts.length) : 0;
  const ext = ts => { const d = ts.filter(t => t.start && t.due); return d.length ? [d.map(t => t.start).sort()[0], d.map(t => t.due).sort().reverse()[0]] : [null, null]; };
  for (const g of groups) {
    const [gs, ge] = ext(g.tasks), key = 'p' + g.p.id;
    if (!u.project) {
      rows.push(h('div', { class: 'g-row pj', onclick: () => { u.collapsed[key] = !u.collapsed[key]; App.render(); }, style: { cursor: 'pointer' } },
        h('div', { class: 'g-left', style: { width: LW + 'px' } }, cell(250, u.collapsed[key] ? '▸' : '▾', h('i', { style: { width: '10px', height: '10px', borderRadius: '3px', background: g.p.color } }), h('b', null, g.p.name)), cell(82, avgProg(g.tasks) + '%'), cell(84, gs ? D.short(gs) : ''), cell(84, ge ? D.short(ge) : ''), u.params && cell(LW - 500, g.p.manager ? 'Manager: ' + g.p.manager : '')),
        h('div', { class: 'g-right', style: { width: W + 'px' } }, gs && h('div', { class: 'g-phase', style: { left: X(gs) + 'px', width: (D.diff(ge, gs) + 1) * px + 'px', background: g.p.color, opacity: .7, top: '15px', height: '8px' } }))));
      if (u.collapsed[key]) continue;
    }
    for (const ph of g.phases) {
      const pk = key + '|' + ph.name, [ps, pe] = ext(ph.tasks);
      rows.push(h('div', { class: 'g-row ph', onclick: () => { u.collapsed[pk] = !u.collapsed[pk]; App.render(); }, style: { cursor: 'pointer' } },
        h('div', { class: 'g-left', style: { width: LW + 'px' } }, cell(250, u.collapsed[pk] ? '▸' : '▾', h('b', { style: { color: 'var(--accent3)' } }, ph.name.toUpperCase())), cell(82, avgProg(ph.tasks) + '%'), cell(84, ps ? D.short(ps) : ''), cell(84, pe ? D.short(pe) : '')),
        h('div', { class: 'g-right', style: { width: W + 'px' } }, ps && h('div', { class: 'g-phase', style: { left: X(ps) + 'px', width: (D.diff(pe, ps) + 1) * px + 'px' } }))));
      if (u.collapsed[pk]) continue;
      ph.tasks.slice().sort((a, b) => (a.start || '') < (b.start || '') ? -1 : 1).forEach(t => {
        const st = ganttStatus(t), prog = t.done ? 100 : +t.progress || 0, dur = t.start && t.due ? D.diff(t.due, t.start) + 1 : 0;
        const dl = t.due && st !== 'Completed' ? D.diff(t.due, today) : null, wl = t.due && st !== 'Completed' && t.due >= today ? workDays(t.start > today ? t.start : today, t.due) : 0;
        rows.push(h('div', { class: 'g-row' },
          h('div', { class: 'g-left', style: { width: LW + 'px' } },
            cell(250, checkEl(t.done, v => mutate(() => setDone(t, v))), h('span', { style: { cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis' }, onclick: () => taskForm(itemByKey('v:' + t.id)), title: t.name }, t.name)),
            cell(82, h('div', { style: { width: '100%' } }, pbar(prog, st === 'Completed' ? 'g' : ''))), cell(84, D.short(t.start)), cell(84, D.short(t.due)),
            u.params && [cell(58, dur), cell(76, workDays(t.start, t.due)), cell(100, prioBadge(t.priority)), cell(116, avatar(t.person), t.person), cell(104, badge(st, GANTT_COLORS[st])), cell(76, dl == null ? '–' : dl), cell(66, wl || '–'), cell(68, h('b', { style: { color: st === 'Delayed' ? 'var(--bad)' : '' } }, st === 'Delayed' ? D.diff(today, t.due) : 0))]),
          h('div', { class: 'g-right', style: { width: W + 'px' } }, barFor(t))));
      });
    }
  }
  const inner = h('div', { class: 'g-in', style: { width: LW + W + 'px' } }, rows);
  // background bands
  for (let k = 0; k < n; k++) { const d = D.add(tStart, k), hol = isHoliday(d); if (hol || !S_.workdays.includes(D.dow(d))) inner.append(h('div', { class: 'g-bg ' + (hol ? 'hol' : 'off'), style: { left: LW + k * px + 'px', width: px + 'px', top: '52px' }, title: hol ? hol.desc : 'Day off' })); }
  inner.append(h('div', { class: 'g-today', style: { left: LW + X(today) + px / 2 - 1 + 'px', top: '26px' } }));
  const gantt = h('div', { class: 'gantt', dataset: { keep: 'gantt' } }, inner);
  setTimeout(() => { if (!gantt._init && gantt.scrollLeft === 0) { gantt._init = 1; gantt.scrollLeft = Math.max(0, X(today) - (isPhone() ? 40 : 200)); } }, 0);

  const pj0 = sel || { name: 'All projects', manager: '—', color: 'var(--accent)' };
  const [ps, pe] = ext(dated), overall = avgProg(tasks);
  const stat = (l, v) => h('div', null, h('div', { class: 'up' }, l), h('div', { style: { font: '800 15px var(--head)', marginTop: '4px' } }, v));
  const info = card(null, null, h('div', { class: 'row', style: { gap: '28px' } }, ring(overall, 'var(--accent)'), h('div', { style: { minWidth: '160px' } }, h('div', { class: 'up' }, 'Overall project progress'), h('div', { style: { font: '800 20px var(--head)', marginTop: '4px' } }, pj0.name)),
    stat('Project manager', pj0.manager || '—'), stat('Start date', D.fmt(ps)), stat('End date', D.fmt(pe)), stat('Duration', (D.diff(pe, ps) + 1) + ' days'), stat("Today's date", D.fmt(today)), stat('Days left', pe >= today ? D.diff(pe, today) : 0), stat('Tasks', tasks.length)));
  const legend = card('Status list', null, h('div', { class: 'row', style: { gap: '18px' } },
    [['Completed', 'Progress is 100% or task is checked'], ['In Progress', 'Progress below 100%'], ['Not Started', 'Start date is in the future'], ['Delayed', 'Task is overdue'], ['On Hold', 'Priority set to On Hold'], ['Pending', 'Date range is blank']].map(([s, c]) => h('div', { class: 'row', style: { gap: '8px' }, title: c }, h('i', { style: { width: '12px', height: '12px', borderRadius: '4px', background: GANTT_COLORS[s] } }), h('span', { style: { fontSize: '12.5px' } }, s), h('span', { class: 'dim hide-s', style: { fontSize: '11px' } }, c))),
    h('div', { class: 'row', style: { gap: '8px' } }, h('i', { style: { width: '12px', height: '12px', borderRadius: '4px', background: 'rgba(176,124,255,.5)' } }), 'Holiday'), h('div', { class: 'row', style: { gap: '8px' } }, h('i', { style: { width: '12px', height: '12px', borderRadius: '4px', background: 'rgba(255,255,255,.12)' } }), 'Day off'), h('div', { class: 'row', style: { gap: '8px' } }, h('i', { style: { width: '3px', height: '14px', background: 'var(--accent)' } }), 'Today')));
  const jump = n => gantt.scrollBy({ left: n * 30 * px, behavior: 'smooth' });
  const jumps = h('div', { class: 'row', style: { marginBottom: '10px' } }, btn('Earlier', 'left', () => jump(-1), 'sm'), btn('Today', null, () => gantt.scrollTo({ left: Math.max(0, X(today) - (isPhone() ? 40 : 200)), behavior: 'smooth' }), 'sm'), btn('Later', 'right', () => jump(1), 'sm'));
  return h('div', null, head, info, h('div', { style: { height: '16px' } }), jumps, gantt, h('div', { class: 'muted', style: { fontSize: '12px', margin: '10px 2px 16px' } }, 'Drag a bar to shift dates · drag its edges to resize · click it to edit · click a phase to collapse'), legend);
};

/* ================= SETUP ================= */
function renameValue(kind, from, to) {
  if (!from || from === to) return;
  const f = { status: ['status'], kanban: ['kanban'], person: ['person'], priority: ['priority'], category: ['category'] }[kind];
  DB.tasks.forEach(t => f.forEach(k => { if (t[k] === from) t[k] = to; }));
  if (kind === 'person' || kind === 'priority' || kind === 'category') { const k = f[0]; DB.recurring.forEach(r => { if (r[k] === from) r[k] = to; }); Object.values(DB.overrides).forEach(o => { if (o[k] === from) o[k] = to; }); }
  if (kind === 'person') DB.settings.projects.forEach(p => { if (p.manager === from) p.manager = to; });
}
function iconPicker(anchor, name, onPick) {
  $$('.emoji-pop').forEach(e => e.remove());
  const r = anchor.getBoundingClientRect(), sg = suggestIcon(name);
  const mk = key => h('button', { title: STATUS_ICONS[key][0], style: { color: key === sg ? 'var(--accent)' : '' }, onclick: () => { onPick(key); pop.remove(); }, html: iconSvgHtml(key, 20) });
  const pop = h('div', { class: 'emoji-pop', style: { position: 'fixed', left: Math.min(r.left, innerWidth - 290) + 'px', top: r.bottom + 6 + 'px' } },
    sg && h('div', { class: 'up', style: { gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: '8px' } }, 'Suggested for “' + name + '”', mk(sg)),
    Object.keys(STATUS_ICONS).map(mk));
  document.body.append(pop); setTimeout(() => addEventListener('click', function f(e) { if (!pop.contains(e.target)) { pop.remove(); removeEventListener('click', f); } }), 0);
}
function usedCount(kind, v) { return DB.tasks.filter(t => t[kind] === v).length; }
Views.setup = () => {
  const s = S();
  const moveIn = (arr, k, d) => { const j = k + d; if (j < 0 || j >= arr.length) return; [arr[k], arr[j]] = [arr[j], arr[k]]; };
  const lst = (arr, render, onAdd, addLabel) => h('div', { class: 'list-ed' }, arr.map(render), h('div', null, btn(addLabel, 'plus', onAdd, 'sm')));
  const ctrl = (arr, k, extra) => [h('button', { class: 'btn sm ghost', title: 'Move up', onclick: () => mutate(() => moveIn(arr, k, -1)) }, icon('up')), h('button', { class: 'btn sm ghost', title: 'Move down', onclick: () => mutate(() => moveIn(arr, k, 1)) }, icon('down')), h('button', { class: 'btn sm ghost danger', title: 'Remove', onclick: () => { if (extra && extra() === false) return; mutate(() => arr.splice(k, 1)); } }, icon('trash'))];
  const statuses = lst(s.statuses, (st, k) => h('div', { class: 'li' }, h('button', { class: 'ico', title: 'Choose icon', style: { color: 'var(--accent)' }, onclick: e => iconPicker(e.currentTarget, st.n, v => mutate(() => { st.e = v; st.auto = false; })), html: iconSvgHtml(st.e, 18) }), inputEl('text', st.n, v => { v = v.trim(); if (v) mutate(() => { renameValue('status', st.n, v); st.n = v; const sg = suggestIcon(v); if (sg && st.auto !== false) st.e = sg; }); }), ctrl(s.statuses, k)), () => mutate(() => s.statuses.push({ e: 'dot', auto: true, n: 'New status ' + (s.statuses.length + 1) })), 'Add status');
  const kanban = lst(s.kanban, (c, k) => h('div', { class: 'li' }, inputEl('text', c, v => { v = v.trim(); if (v) mutate(() => { renameValue('kanban', c, v); if (s.kanbanDone === c) s.kanbanDone = v; s.kanban[k] = v; }); }), ctrl(s.kanban, k, () => s.kanban.length > 2 || (toast('Keep at least 2 columns'), false))), () => mutate(() => s.kanban.push('New column')), 'Add column');
  const persons = lst(s.persons, (p, k) => h('div', { class: 'li' }, avatar(p), inputEl('text', p, v => { v = v.trim(); if (v) mutate(() => { renameValue('person', p, v); s.persons[k] = v; }); }), h('span', { class: 'dim', style: { fontSize: '11px', minWidth: '46px' } }, usedCount('person', p) + ' tasks'), ctrl(s.persons, k)), () => mutate(() => s.persons.push('Person ' + (s.persons.length + 1))), 'Add person');
  const prios = lst(s.priorities, (p, k) => h('div', { class: 'li' }, Object.assign(h('input', { type: 'color', class: 'clr', onchange: e => mutate(() => p.c = e.target.value) }), { value: p.c }), inputEl('text', p.n, v => { v = v.trim(); if (v) mutate(() => { renameValue('priority', p.n, v); p.n = v; }); }), ctrl(s.priorities, k, () => s.priorities.length > 1 || (toast('Keep at least one priority'), false))), () => mutate(() => s.priorities.push({ n: 'New priority', c: '#fc9751' })), 'Add priority');
  const cats = lst(s.categories, (c, k) => h('div', { class: 'li' }, Object.assign(h('input', { type: 'color', class: 'clr', onchange: e => mutate(() => c.c = e.target.value) }), { value: c.c }), inputEl('text', c.n, v => { v = v.trim(); if (v) mutate(() => { renameValue('category', c.n, v); c.n = v; }); }), h('span', { class: 'dim', style: { fontSize: '11px', minWidth: '46px' } }, usedCount('category', c.n) + ' tasks'), ctrl(s.categories, k)), () => mutate(() => s.categories.push({ n: tr('New category'), c: CHART_COLORS[s.categories.length % CHART_COLORS.length] })), 'Add category');
  const colorBy = h('div', null, field('Color tasks by', selectEl([['priority', 'Priority'], ['category', 'Category']], s.colorBy, v => mutate(() => { s.colorBy = v; }))));
  const wd = h('div', { class: 'wdays' }, [1, 2, 3, 4, 5, 6, 0].map(d => h('label', { class: 'chip' + (s.workdays.includes(d) ? ' on' : ''), onclick: () => mutate(() => { const i = s.workdays.indexOf(d); i < 0 ? s.workdays.push(d) : s.workdays.splice(i, 1); }) }, (s.workdays.includes(d) ? '✓ ' : '') + DAYN[d])));
  const hols = lst(s.holidays, (hd, k) => h('div', { class: 'li' }, inputEl('date', hd.date, v => mutate(() => hd.date = v)), inputEl('text', hd.desc, v => mutate(() => hd.desc = v)), h('button', { class: 'btn sm ghost danger', onclick: () => mutate(() => s.holidays.splice(k, 1)) }, icon('trash'))), () => mutate(() => s.holidays.push({ date: D.today(), desc: 'Day off' })), 'Add holiday / day off');
  const projs = lst(s.projects, (p, k) => h('div', { class: 'li' }, Object.assign(h('input', { type: 'color', class: 'clr', onchange: e => mutate(() => p.color = e.target.value) }), { value: p.color }), inputEl('text', p.name, v => mutate(() => p.name = v.trim() || p.name)), selectEl(s.persons, p.manager, v => mutate(() => p.manager = v), 'sel', 'Manager'), h('span', { class: 'dim', style: { fontSize: '11px', minWidth: '46px' } }, DB.tasks.filter(t => t.project === p.id).length + ' tasks'), ctrl(s.projects, k, () => { if (usedCount('project', p.id) && !ask('Tasks in this project will become unassigned. Continue?')) return false; DB.tasks.forEach(t => { if (t.project === p.id) t.project = ''; }); })), () => mutate(() => s.projects.push({ id: uid(), name: 'New project', manager: s.persons[0] || '', color: CHART_COLORS[s.projects.length % 8] })), 'Add project');
  projs.querySelectorAll('.sel').forEach(x => x.style.maxWidth = '130px');
  const file = h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onchange: e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { const o = JSON.parse(t); if (!o.settings || !o.tasks) throw 0; replaceDB(o); toast('Backup imported'); } catch { toast('That file is not a valid TaskFlow backup'); } }); } });
  const data = h('div', { class: 'row' },
    btn('Export backup (JSON)', 'dl', () => Users.exportData()),
    btn('Import backup', 'upload', () => file.click()), file,
    btn('Load demo data', 'grid', () => { if (ask('Replace everything with demo data?')) replaceDB(demoData()); }),
    btn('Delete all tasks', 'trash', () => { if (ask('Delete ALL tasks and repetitive series? (Undo is available)')) mutate(db => { db.tasks = []; db.recurring = []; db.overrides = {}; db.demo = false; }, { toast: 'All tasks deleted' }); }, 'danger'),
    btn('Reset everything', 'undo', () => { if (ask('Reset tasks AND setup lists to factory defaults?')) replaceDB({ settings: defaultSettings(), tasks: [], recurring: [], overrides: {} }); }, 'danger'));
  const g2 = (a, b) => h('div', { class: 'grid', style: { marginBottom: '16px' } }, a, b);
  return h('div', null,
    g2(h('div', { class: 'c6' }, card('Status list', 'Icon + name · the icon is suggested from the name · reorder with arrows', statuses)), h('div', { class: 'c6' }, card('Kanban categories', 'Board columns, left → right', kanban))),
    g2(h('div', { class: 'c6' }, card('People in charge', 'Renaming updates every task', persons)), h('div', { class: 'c6' }, card('Priority levels', 'Pick a color for each level', prios))),
    g2(h('div', { class: 'c6' }, card('Task categories', 'Color-code and group your tasks', cats)), h('div', { class: 'c6' }, card('Task colors', 'Choose what color-codes tasks in calendars, Kanban and tables', colorBy))),
    g2(h('div', { class: 'c6' }, card('Working days', 'Used by the Gantt chart for work-day counts', h('div', null, wd, h('div', { style: { marginTop: '14px', maxWidth: '260px' } }, field('Week starts on', selectEl([[1, 'Monday'], [0, 'Sunday'], [6, 'Saturday']], s.weekStart, v => { mutate(() => s.weekStart = +v); UI.week.start = D.weekStart(UI.week.start, +v); })))))), h('div', { class: 'c6' }, card('Holidays & days off', 'Shown in calendars and the Gantt', hols))),
    g2(h('div', { class: 'c6' }, card('Projects (Gantt)', 'Group tasks into projects & phases', projs)), h('div', { class: 'c6' }, card('Data & backup', 'Everything is stored locally in your browser. Export a backup regularly.', data))));
};

/* ================= GUIDE ================= */
Views.guide = () => {
  const g = (t, ...li) => card(null, null, h('div', { class: 'guide' }, h('h4', null, t), h('ul', null, li.map(x => h('li', null, x)))), null, 'c4');
  return h('div', null,
    h('div', { class: 'banner' }, h('span', { style: { color: 'var(--accent)' } }, icon('book', 22)), h('div', { style: { flex: 1, minWidth: '220px' } }, h('b', null, 'Welcome to Dashivo TaskFlow. '), h('span', { class: 'muted' }, 'Everything saves automatically in your browser. Use Setup to customize lists, then add tasks — every view updates instantly.')), btn('Start interactive tour', 'help', () => Tour.start(), 'pri')),
    h('div', { class: 'grid' },
      g('1 · Setup first', 'Edit statuses, Kanban columns, people, priorities, working days and holidays.', 'Renaming a list item updates every task that uses it.', 'Create projects to group tasks in the Gantt chart.'),
      g('2 · Create tasks', 'Dynamic tasks: one-off work with start/due dates, progress and a Kanban category.', 'Repetitive tasks: set frequency, 1st & end date — occurrences are generated for you.', 'Decision (To Do / To Decide / To Delegate / To Delete) is calculated from Importance × Urgency.'),
      g('3 · Plan', 'Tasks Schedule lists every occurrence; edit a single one without changing the series.', 'Monthly & Weekly calendars: drag tasks to reschedule, double-click a day to add.', 'Tasks Filter: combine any criteria and export the result to CSV.'),
      g('4 · Visualize', 'Dashboard: completion trend, status, priority, people, Kanban and matrix progress.', 'Decision-Making Tasks: drag tasks between quadrants.', 'Kanban: drag cards; dropping into the last column completes the task.'),
      g('5 · Gantt chart', 'Assign tasks to a project and phase (task form → Project / Phase).', 'Drag bars to move, drag edges to resize. Weekends, holidays and today are highlighted.', 'Status colors follow progress, dates and priority automatically.'),
      g('Shortcuts', h('span', null, h('kbd', null, '⌘/Ctrl'), ' + ', h('kbd', null, 'K'), '  search & jump'), h('span', null, h('kbd', null, 'N'), '  new task'), h('span', null, h('kbd', null, '⌘/Ctrl'), ' + ', h('kbd', null, 'Z'), '  undo last change'), h('span', null, h('kbd', null, 'Esc'), '  close panels'))));
};

/* ================= APP SHELL ================= */
const TITLES = {
  dashboard: ['Dashboard', 'Your productivity at a glance'], monthly: ['Monthly Calendar', 'Plan the whole month'], weekly: ['Weekly Calendar', 'Seven days, one view'],
  variable: ['Dynamic Tasks', 'One-off tasks · edit inline like a spreadsheet'], recurring: ['Repetitive Tasks', 'Set it once — occurrences are generated automatically'], schedule: ['Tasks Schedule', 'Every occurrence and task in one list'], filter: ['Tasks Filter', 'Find exactly what you need'],
  matrix: ['Decision-Making Tasks', 'Important × Urgent'], kanban: ['Kanban Board', 'Drag cards across your workflow'], gantt: ['Gantt Chart', 'Project timeline'], library: ['Card Library', 'Reusable cards and workflows — kept apart from your board'], setup: ['Setup', 'Customize lists, calendar and data'], guide: ['Guide', 'Get started in five minutes']
};
const App = {
  cur: null,
  route() { if (this.cur && Views[this.cur]) return this.cur; const r = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0]; return Views[r] ? r : 'dashboard'; },
  go(r) { if (!Views[r]) return; this.cur = r; try { history.replaceState(null, '', '#/' + r); } catch (e) { } $('#side').classList.remove('on'); this.render(); },
  render() {
    const r = this.route(), view = $('#view'), y = scrollY;
    const keep = {}; $$('[data-keep]', view).forEach(e => keep[e.dataset.keep] = [e.scrollLeft, e.scrollTop]);
    let node; try { node = Views[r](); } catch (err) { console.error(err); node = h('div', { class: 'card empty' }, 'Something went wrong rendering this page: ' + err.message); }
    view.replaceChildren(node); $$('[data-keep]', view).forEach(e => { const k = keep[e.dataset.keep]; if (k && this._lastRoute === r) { e.scrollLeft = k[0]; e.scrollTop = k[1]; } });
    if (this._lastRoute === r) scrollTo(0, y); else scrollTo(0, 0);
    this._lastRoute = r; const t = TITLES[r];
    $('.ttl h1').textContent = t[0]; $('.ttl p').textContent = t[1]; document.title = 'TaskFlow';
    $$('.nav a').forEach(a => a.classList.toggle('on', a.dataset.r === r)); this.updateNav();
  },
  updateNav() {
    const od = items().filter(isOverdue).length;
    $$('.nav .cnt').forEach(c => { const r = c.dataset.r; const v = r === 'variable' ? DB.tasks.length : r === 'recurring' ? DB.recurring.length : r === 'dashboard' ? od : null; c.textContent = v ?? ''; c.style.display = v ? '' : 'none'; c.classList.toggle('hot', r === 'dashboard'); c.title = r === 'dashboard' ? od + ' overdue' : ''; });
    const b = $('#bellDot'); if (b) { const n = od + items().filter(i => i.date === D.today() && !i.done).length; b.textContent = n; b.style.display = n ? '' : 'none'; }
  },
  boot() {
    loadDB(); I18N.init(); Theme.init();
    const groups = []; NAV.forEach(n => { let g = groups.find(x => x[0] === n[3]); if (!g) groups.push(g = [n[3], []]); g[1].push(n); });
    $('#side').append(h('div', { class: 'brand' }, h('div', { class: 'brand-logo' }, brandImg()), h('div', { class: 'brand-app' }, 'TASKFLOW')),
      h('nav', { class: 'nav' }, groups.map(([g, ns]) => [h('div', { class: 'nav-g' }, g), ns.map(n => h('a', { href: '#/' + n[0], 'data-r': n[0], onclick: e => { e.preventDefault(); App.go(n[0]); }, html: svgIcon(n[2]) + '<span>' + n[1] + '</span>' }, h('span', { class: 'cnt', 'data-r': n[0] })))])),
      h('div', { class: 'side-foot' }, 'DASHIVO', h('br'), 'DRIVE PROGRESS · v1.3'));
    const pop = h('div', { class: 'pop', id: 'bellPop' }), langPop = h('div', { class: 'pop', id: 'langPop', style: { width: '280px' } }), themePop = h('div', { class: 'pop', id: 'themePop', style: { width: '320px' } });
    $('#top').append(h('button', { class: 'ico-btn burger', title: 'Show / hide menu', onclick: toggleSide, html: svgIcon('menu') }), h('div', { class: 'ttl' }, h('h1'), h('p')), userSwitcher(),
      h('div', { class: 'search', onclick: openPalette }, icon('search', 16), 'Search or jump to…', h('kbd', null, '⌘K')),
      h('div', { style: { position: 'relative' } }, h('button', { class: 'ico-btn theme-btn', id: 'themeBtn', title: 'Design', onclick: e => { e.stopPropagation(); pop.classList.remove('on'); langPop.classList.remove('on'); themeMenu(themePop); }, html: svgIcon('palette') }), themePop),
      h('div', { style: { position: 'relative' } }, h('button', { class: 'ico-btn lang-btn', id: 'langBtn', title: 'Language', onclick: e => { e.stopPropagation(); pop.classList.remove('on'); themePop.classList.remove('on'); langMenu(langPop); } }), langPop),
      h('button', { class: 'ico-btn', title: 'Take the interactive tour', onclick: () => Tour.start(), html: svgIcon('help') }),
      h('button', { class: 'ico-btn', title: 'Undo (Ctrl/⌘+Z)', onclick: undo, html: svgIcon('undo') }),
      h('button', { class: 'ico-btn', title: 'Redo (Ctrl/⌘+Y)', onclick: redo, html: svgIcon('redo') }),
      h('div', { style: { position: 'relative' } }, h('button', { class: 'ico-btn', title: 'Reminders', onclick: e => { e.stopPropagation(); langPop.classList.remove('on'); themePop.classList.remove('on'); this.bell(pop); }, html: svgIcon('bell') + '<span class="dot" id="bellDot"></span>' }), pop),
      btn('New task', 'plus', () => newTask(), 'pri hide-s'));
    addEventListener('hashchange', () => { this.cur = null; $('#side').classList.remove('on'); this.render(); });
    addEventListener('click', e => { if (!e.target.closest('#bellPop')) pop.classList.remove('on'); if (!e.target.closest('#langPop') && !e.target.closest('#langBtn')) langPop.classList.remove('on'); if (!e.target.closest('#themePop') && !e.target.closest('#themeBtn')) themePop.classList.remove('on'); if (!e.target.closest('#side') && !e.target.closest('.burger') && !e.composedPath().some(n => n.id === 'tour')) $('#side').classList.remove('on'); });
    $('#back').addEventListener('click', () => { closeDrawer(); closePalette(); });
    addEventListener('keydown', e => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
      else if (e.key === 'Escape') { closeDrawer(); closePalette(); pop.classList.remove('on'); $$('.emoji-pop').forEach(x => x.remove()); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); }
      else if (e.key.toLowerCase() === 'n' && !typing && !e.metaKey && !e.ctrlKey && !$('#drawer').classList.contains('on')) { e.preventDefault(); newTask(); }
    });
    langBtnUpdate(); initPhone(); this.render(); I18N.apply(); I18N.observe(); Tour.maybeStart();
  },
  bell(pop) {
    const today = D.today(), od = items().filter(isOverdue).sort((a, b) => a.date < b.date ? -1 : 1), td = items().filter(i => i.date === today && !i.done);
    pop.replaceChildren(...[h('div', { class: 'up', style: { marginBottom: '8px' } }, 'Due today · ' + td.length), listOrEmpty(td.slice(0, 5), i => taskRow(i), 'Nothing due today'),
      h('div', { class: 'up', style: { margin: '14px 0 8px' } }, 'Overdue · ' + od.length), listOrEmpty(od.slice(0, 5), i => taskRow(i, { right: h('span', { class: 'dl neg' }, Math.abs(i.daysLeft) + 'd late') }), 'You are all caught up'),
      od.length > 5 ? h('div', { style: { marginTop: '10px' } }, btn('See all overdue', 'filter', () => { resetFilter(UI.flt); UI.flt.done = 'overdue'; pop.classList.remove('on'); App.go('filter'); }, 'sm')) : null].filter(Boolean));
    pop.classList.toggle('on');
  }
};
