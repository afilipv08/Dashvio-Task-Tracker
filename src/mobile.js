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

/* ---- drag and drop with a finger or pen (Pointer Events); the mouse keeps native HTML5 drag ---- */
let activeDrag = null;   // one drag at a time
// Must exist before a gesture starts, or iOS Safari scrolls the page and cancels the drag.
document.addEventListener('touchmove', e => { if (activeDrag?.live) e.preventDefault(); }, { passive: false });
addEventListener('visibilitychange', () => activeDrag?.end());
addEventListener('blur', () => activeDrag?.end());

/* which card the pointer is above, so a card can be placed at an exact position */
function cardBefore(zone, y, key, x) {
  const cs = $$('.kcard[data-key]', zone).filter(c => c.dataset.key !== key);
  const wraps = cs.length > 1 && cs.some(c => Math.abs(c.getBoundingClientRect().left - cs[0].getBoundingClientRect().left) > 8);   // several cards per row?
  if (x == null || !wraps) return cs.find(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; }) || null;
  /* vertical layout: cards sit in rows, so go by row first and then by side */
  return cs.find(c => { const r = c.getBoundingClientRect(); return y < r.top || (y < r.bottom && x < r.left + r.width / 2); }) || null;
}
function markSlot(zone, y, key, x) {
  clearSlot();
  if (!zone) return;
  const next = cardBefore(zone, y, key, x);
  if (next) next.classList.add('ins-before');
  else $$('.kcard[data-key]', zone).filter(c => c.dataset.key !== key).pop()?.classList.add('ins-after');
}
const clearSlot = () => $$('.ins-before,.ins-after').forEach(c => c.classList.remove('ins-before', 'ins-after'));
function swallowClick() {   // the click that follows a drag must not open the card
  const stop = e => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, { capture: true }), 350);
}

function touchDrag(el, payload) {
  el.classList.add('dnd-item');
  el.addEventListener('contextmenu', e => { if (el._touch) e.preventDefault(); });
  el.addEventListener('pointerdown', e => {
    el._touch = e.pointerType !== 'mouse';
    el.draggable = !el._touch && !matchMedia('(pointer:coarse)').matches;
    const grip = e.target.closest('.grip');
    if (!el._touch || !e.isPrimary || (!grip && e.target.closest('input,select,textarea,button,label,.ckl,.move'))) return;
    activeDrag?.end();
    const id = e.pointerId, x0 = e.clientX, y0 = e.clientY, board = el.closest('.kb');
    let ghost = null, zone = null, dx = 0, dy = 0, x = x0, y = y0, loop = 0, moved = false, timer = 0;
    const me = { live: false };
    const over = () => {
      const z = document.elementFromPoint(x, y)?.closest('.dnd-zone') || null;
      if (z !== zone) { zone?.classList.remove('over'); zone = z; zone?.classList.add('over'); }
      markSlot(zone, y, payload);
    };
    const scroll = () => {
      // keep scrolling while the finger rests near an edge
      if (moved) {
        const sx = x < 36 ? -7 : x > innerWidth - 36 ? 7 : 0, sy = y < 130 ? -9 : y > innerHeight - 100 ? 9 : 0;
        if (sx) board?.scrollBy({ left: sx, behavior: 'instant' });
        if (sy) window.scrollBy({ top: sy, behavior: 'instant' });
        const tile = zone && zone.scrollHeight > zone.clientHeight + 4 ? zone.getBoundingClientRect() : null;
        const st = tile ? (y > tile.bottom - 28 ? 5 : y < tile.top + 52 ? -5 : 0) : 0;
        if (st) zone.scrollTop += st;
        if (sx || sy || st) over();
      }
      loop = requestAnimationFrame(scroll);
    };
    const start = () => {
      clearTimeout(timer); me.live = true;
      const r = el.getBoundingClientRect(); dx = x0 - r.left; dy = y0 - r.top;
      ghost = el.cloneNode(true); ghost.classList.add('drag-ghost'); ghost.style.width = r.width + 'px';
      ghost.style.transform = `translate(${x - dx}px,${y - dy}px) rotate(1.5deg)`;
      document.body.append(ghost); el.classList.add('dnd-src'); document.body.classList.add('dnd-on');
      navigator.vibrate?.(15); loop = requestAnimationFrame(scroll);
    };
    const move = ev => {
      if (ev.pointerId !== id) return;
      x = ev.clientX; y = ev.clientY;
      const far = Math.hypot(x - x0, y - y0);
      if (!me.live) {
        if (grip) { if (far > 4) start(); else return; }   // handle: drag at once
        else { if (far > 10) me.end(); return; }            // card body: this is a scroll
      }
      if (far > 8) moved = true;
      ghost.style.transform = `translate(${x - dx}px,${y - dy}px) rotate(1.5deg)`; over();
    };
    const up = ev => { if (ev.pointerId === id) me.end(ev); };
    me.end = ev => {
      clearTimeout(timer); cancelAnimationFrame(loop); if (activeDrag === me) activeDrag = null;
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!me.live) return;
      ghost.remove(); el.classList.remove('dnd-src'); document.body.classList.remove('dnd-on'); zone?.classList.remove('over'); clearSlot();
      if (ev?.type === 'pointerup') { swallowClick(); if (zone && moved) zone._drop(payload, y, x); }
    };
    activeDrag = me;
    if (!grip) timer = setTimeout(start, 250);   // press and hold anywhere on the card
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
