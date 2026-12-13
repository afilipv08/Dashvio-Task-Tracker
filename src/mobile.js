'use strict';
/* ================= PHONE SUPPORT: card tables · bottom bar · touch drag ================= */
const PHONE_MQ = matchMedia('(max-width:700px),(max-height:500px) and (pointer:coarse)');
const isPhone = () => PHONE_MQ.matches;

/* ---- turn every table row into a labelled card ---- */
// columns worth showing on a card, per table (by header position in the original layout)
const PHONE_KEEP = {
  vt: ['done', 'name', 'status', 'priority', 'person', 'due', 'progress', 'actions'],
  rc: ['name', 'frequency', 'priority', 'person', 'first', 'end', 'actions'],
  sch: [0, 1, 2, 3, 5, 6, 7, 9, 10],
  flt: [0, 1, 4, 5, 6, 8, 9, 14],
  mx: [0, 1, 2, 5]
};
function cardTables(root) {
  $$('.tbl-wrap table', root).forEach(table => {
    const key = table.parentElement.dataset.keep || 'mx';
    const heads = $$('thead th', table).map(th => (th.querySelector('.th-l') || th).textContent.replace(/[▲▼]/g, '').trim());
    $$('tbody tr:not(.grp)', table).forEach(tr => {
      [...tr.children].forEach((td, k) => {
        if (td.dataset.m) return;
        td.dataset.m = '1';
        const col = td.dataset.col, id = col || k, label = heads[k] || '';
        const keep = !PHONE_KEEP[key] || PHONE_KEEP[key].includes(id);
        if (!keep) td.classList.add('m-hide');
        const isDone = col === 'done' || (!col && k === 0);
        if (isDone) td.classList.add('m-done');
        if (col === 'name' || col === 'actions' || col === 'progress' || (!col && k === 1)) td.classList.add('m-wide');
        if (label && col !== 'name' && col !== 'actions' && !(k === 1 && !col)) td[isDone ? 'append' : 'prepend'](h('span', { class: 'm-l' }, label));
      });
    });
  });
}

/* ---- bottom navigation ---- */
const TABS = [['dashboard', 'Home', 'grid'], ['variable', 'Tasks', 'check'], ['monthly', 'Calendar', 'cal'], ['kanban', 'Kanban', 'kanban']];
function paintTabs() { $$('.tabbar button[data-r]').forEach(b => b.classList.toggle('on', b.dataset.r === App.route())); }
function initPhone() {
  const bar = h('nav', { class: 'tabbar' },
    TABS.map(([r, label, ic]) => h('button', { 'data-r': r, onclick: () => { $('#side').classList.remove('on'); App.go(r); }, html: svgIcon(ic) + '<span>' + label + '</span>' })),
    h('button', { class: 'burger', onclick: toggleSide, html: svgIcon('menu') + '<span>Menu</span>' }));
  document.body.append(bar);
  let queued = false;
  const refresh = () => { queued = false; cardTables($('#view')); paintTabs(); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(refresh); } }).observe($('#view'), { childList: true, subtree: true });
  addEventListener('hashchange', paintTabs);
  PHONE_MQ.addEventListener('change', () => App.render());
  // a tapped chart leaves its tooltip behind on touch screens
  addEventListener('scroll', () => { const t = $('#tip'); if (t) t.style.opacity = 0; }, { capture: true, passive: true });
  refresh();
}

/* ---- drag and drop with a finger: press and hold, then move ---- */
let cancelDrag = null;   // one drag at a time; anything left over is cleared
addEventListener('visibilitychange', () => cancelDrag?.());
addEventListener('blur', () => cancelDrag?.());
addEventListener('touchstart', () => cancelDrag?.(), { capture: true, passive: true });
function touchDrag(el, payload) {
  el.classList.add('dnd-item');
  el.addEventListener('contextmenu', e => { if (el._touching) e.preventDefault(); });
  el.addEventListener('touchstart', e => {
    el.draggable = false; el._touching = true;
    if (e.touches.length !== 1 || e.target.closest('input,select,textarea,button,.ckl,.move')) return;
    const board = el.closest('.kb');
    const p0 = e.touches[0], x0 = p0.clientX, y0 = p0.clientY;
    let ghost = null, zone = null, dx = 0, dy = 0, x = x0, y = y0, loop = 0;
    const over = () => {
      const z = document.elementFromPoint(x, y)?.closest('.dnd-zone') || null;
      if (z !== zone) { zone?.classList.remove('over'); zone = z; zone?.classList.add('over'); }
    };
    const scroll = () => {
      // keep scrolling while the finger rests near an edge
      const sx = x < 36 ? -7 : x > innerWidth - 36 ? 7 : 0, sy = y < 130 ? -9 : y > innerHeight - 100 ? 9 : 0;
      if (sx) board?.scrollBy({ left: sx, behavior: 'instant' });
      if (sy) window.scrollBy({ top: sy, behavior: 'instant' });
      if (sx || sy) over();
      loop = requestAnimationFrame(scroll);
    };
    const timer = setTimeout(() => {
      const r = el.getBoundingClientRect(); dx = x - r.left; dy = y - r.top;
      ghost = el.cloneNode(true); ghost.classList.add('drag-ghost'); ghost.style.width = r.width + 'px';
      ghost.style.transform = `translate(${x - dx}px,${y - dy}px)`;
      document.body.append(ghost); el.classList.add('dnd-src'); document.body.classList.add('dnd-on');
      navigator.vibrate?.(15); loop = requestAnimationFrame(scroll);
    }, 350);
    const move = ev => {
      const p = ev.touches[0]; x = p.clientX; y = p.clientY;
      if (!ghost) { if (Math.hypot(x - x0, y - y0) > 8) end(); return; }
      ev.preventDefault(); ghost.style.transform = `translate(${x - dx}px,${y - dy}px)`; over();
    };
    const end = ev => {
      clearTimeout(timer); cancelAnimationFrame(loop); if (cancelDrag === end) cancelDrag = null;
      el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end);
      if (!ghost) return;
      ghost.remove(); el.classList.remove('dnd-src'); document.body.classList.remove('dnd-on'); zone?.classList.remove('over');
      if (ev?.type === 'touchend') { ev.preventDefault(); if (zone) zone._drop(payload); }
    };
    cancelDrag = end;
    el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }, { passive: true });
}
