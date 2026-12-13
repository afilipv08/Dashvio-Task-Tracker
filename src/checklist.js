'use strict';
/* ================= CHECKLISTS: paste a list, get one step per line ================= */
function parseSteps(text) {
  let lines = String(text || '').split(/\r?\n/);
  if (lines.filter(l => l.trim()).length === 1) lines = lines.join('').split(/;|•/);   // one-line list: "a; b; c"
  // strip bullets, numbering and [ ] / [x] boxes copied from emails, chats and notes
  return lines.map(l => {
    const s = l.trim().replace(/^(?:[-*•·◦▪–—]\s+|\d{1,3}[.)]\s+)/, '');
    const box = s.match(/^(?:\[([ xX✓])?\]|([☐☑✅]))\s*/);
    return { t: (box ? s.slice(box[0].length) : s).trim(), done: !!box && (/[xX✓]/.test(box[1] || '') || /[☑✅]/.test(box[2] || '')) };
  }).filter(x => x.t).map(x => ({ id: uid(), t: x.t, done: x.done }));
}
const stepsDone = list => list.filter(s => s.done).length;

/* editor used inside the task form; works on the draft copy, saved with the task */
function checklistEditor(t) {
  const box = h('div', { class: 'ckl' }), list = h('div', { class: 'ckl' }), count = h('span', { class: 'muted', style: { fontSize: '12px' } });
  const paint = () => {
    const steps = t.checklist || [];
    count.textContent = steps.length ? `${stepsDone(steps)}/${steps.length}` : '';
    list.replaceChildren(...steps.map(s => h('div', { class: 'ckl-r' + (s.done ? ' done' : '') },
      checkEl(s.done, v => { s.done = v; paint(); }),
      inputEl('text', s.t, v => { s.t = v.trim(); }, 'in', 'input'),
      h('button', { class: 'ico', title: 'Delete', onclick: () => { t.checklist = t.checklist.filter(x => x !== s); paint(); } }, icon('x', 14)))));
  };
  const paste = h('textarea', { class: 'ta', rows: 3, placeholder: 'Paste a list — one action per line' });
  const addSteps = () => { const n = parseSteps(paste.value); if (!n.length) return; t.checklist = [...(t.checklist || []), ...n]; paste.value = ''; paint(); };
  box.append(count, list, paste, btn('Add steps', 'plus', addSteps, 'sm'));
  paint();
  box._flush = addSteps;   // text left in the box is not lost on Save
  return box;
}

/* compact checklist shown on a Kanban card */
function cardChecklist(i, open, onToggle) {
  const steps = i.kind === 'variable' && i.ref.checklist;
  if (!steps || !steps.length) return null;
  return h('div', { class: 'ckl', onclick: e => e.stopPropagation() },
    h('button', { class: 'ckl-h', onclick: onToggle }, icon(open ? 'down' : 'right', 14), h('span', null, 'Checklist'), h('b', null, `${stepsDone(steps)}/${steps.length}`)),
    open && steps.map(s => h('label', { class: 'ckl-r' + (s.done ? ' done' : '') }, checkEl(s.done, v => mutate(() => { s.done = v; })), h('span', null, s.t))));
}
