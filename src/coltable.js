'use strict';
/* ================= Resizable + reorderable table columns =================
   cols: [{ id, label, w, sort?, stick?, first?, last?, cls?, nosize? }]
   Layout (order + widths) is stored per table in settings.cols[key] (so it is part of the backup).
   - drag the right edge of a header to resize (double-click the edge to reset that column)
   - press and hold a header, then drag sideways to move the column (first/last columns are locked) */
const ColT = {
  cfg(key, cols) {
    const all = (S().cols ||= {}), c = (all[key] ||= { order: [], widths: {} }), ids = cols.map(x => x.id);
    c.order = c.order.filter(i => ids.includes(i)); ids.forEach(i => { if (!c.order.includes(i)) c.order.push(i); });
    cols.filter(x => x.first).forEach(x => { c.order = [x.id, ...c.order.filter(i => i !== x.id)]; });
    cols.filter(x => x.last).forEach(x => { c.order = [...c.order.filter(i => i !== x.id), x.id]; });
    return c;
  },
  ordered(key, cols) {
    const c = this.cfg(key, cols), by = Object.fromEntries(cols.map(x => [x.id, x])); let left = 0, stick = true;
    return c.order.map(id => {
      const col = by[id], w = Math.max(60, +c.widths[id] || col.w), o = { ...col, w };
      if (stick && col.stick) { o.left = left; left += w; } else stick = false;
      return o;
    });
  },
  reset(key) { delete (S().cols || {})[key]; persist(); },
  td(col, ...kids) {
    const td = h('td', { class: [col.cls, col.left != null ? 'stick' : '', col.last ? 'stick-r' : ''].filter(Boolean).join(' ') }, ...kids);
    if (col.left != null) td.style.left = col.left + 'px';
    td.dataset.col = col.id;
    return td;
  },
  /* returns { colgroup, thead, width } — o: { sort:{by,dir}, onSort(key), redraw(), refit() } */
  head(key, cols, o) {
    const ordered = this.ordered(key, cols), cfg = this.cfg(key, cols), colEls = ordered.map(c => h('col', { style: { width: c.w + 'px' } }));
    const total = () => colEls.reduce((a, e) => a + parseFloat(e.style.width), 0);
    const colgroup = h('colgroup', null, colEls), tr = h('tr'), thead = h('thead', null, tr);
    let suppress = false;
    ordered.forEach((col, idx) => {
      const locked = col.first || col.last;
      const th = h('th', { class: [col.sort ? 'srt' : '', col.left != null ? 'stick' : '', col.last ? 'stick-r' : '', locked ? '' : 'mv'].filter(Boolean).join(' '), title: locked ? null : 'Hold and drag to move the column · drag the edge to resize · double-click the edge to reset' },
        h('span', { class: 'th-l' }, col.label, o.sort && col.sort && o.sort.by === col.sort ? (o.sort.dir === 'asc' ? ' ▲' : ' ▼') : ''));
      if (col.left != null) th.style.left = col.left + 'px';
      if (!col.nosize) {
        const hd = h('i', { class: 'rzh', title: 'Drag to resize · double-click to reset' });
        hd.addEventListener('dblclick', e => { e.stopPropagation(); delete cfg.widths[col.id]; persist(); o.redraw(); });
        hd.addEventListener('pointerdown', e => {
          e.preventDefault(); e.stopPropagation(); hd.setPointerCapture(e.pointerId); th.classList.add('rs');
          const x0 = e.clientX, w0 = parseFloat(colEls[idx].style.width), table = th.closest('table');
          const mv = ev => { const w = Math.max(60, Math.round(w0 + ev.clientX - x0)); colEls[idx].style.width = w + 'px'; if (table) table.style.width = total() + 'px'; };
          const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); th.classList.remove('rs'); cfg.widths[col.id] = parseFloat(colEls[idx].style.width); persist(); o.refit && o.refit(); suppress = true; setTimeout(() => suppress = false, 50); };
          hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up);
        });
        hd.addEventListener('click', e => e.stopPropagation());
        th.append(hd);
      }
      th.addEventListener('click', () => { if (!suppress && col.sort && o.onSort) o.onSort(col.sort); });
      if (!locked) th.addEventListener('pointerdown', e => {
        if (e.button !== 0 || e.target.closest('.rzh')) return;
        const x0 = e.clientX, y0 = e.clientY; let active = false, target = -1;
        const ths = () => [...tr.children], movable = () => ths().map((t, k) => ({ t, k })).filter(x => !ordered[x.k].first && !ordered[x.k].last);
        const timer = setTimeout(() => { active = true; th.classList.add('dragging'); document.body.classList.add('col-dragging'); }, 260);
        const clear = () => ths().forEach(t => t.classList.remove('drop-l', 'drop-r'));
        const mv = ev => {
          if (!active) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) cleanup(); return; }
          clear(); const mvb = movable(); let hit = mvb.find(x => ev.clientX < x.t.getBoundingClientRect().left + x.t.getBoundingClientRect().width / 2);
          if (hit) { target = hit.k; hit.t.classList.add('drop-l'); } else { const last = mvb[mvb.length - 1]; target = last.k + 1; last.t.classList.add('drop-r'); }
        };
        const cleanup = () => { clearTimeout(timer); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cleanup); th.classList.remove('dragging'); document.body.classList.remove('col-dragging'); clear(); };
        const up = () => {
          const was = active, t = target; cleanup();
          if (!was || t < 0) return;
          suppress = true; setTimeout(() => suppress = false, 80);
          const ids = ordered.map(c => c.id), from = idx, to = t > from ? t - 1 : t;
          if (to === from) return;
          const [m] = ids.splice(from, 1); ids.splice(to, 0, m); cfg.order = ids; persist(); o.redraw();
        };
        addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cleanup);
      });
      tr.append(th);
    });
    return { ordered, colgroup, thead, width: total() };
  }
};
function autoArea(value, onchange, cls = '') {
  const t = h('textarea', { class: 'in ta-auto ' + cls, rows: 1 }); t.value = value ?? '';
  const fit = () => { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight, 30) + 'px'; };
  t._fit = fit; t.addEventListener('input', fit); t.addEventListener('change', () => onchange(t.value));
  t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); t.blur(); } });
  return t;
}
const fitAreas = root => requestAnimationFrame(() => $$('textarea.ta-auto', root).forEach(t => t._fit && t._fit()));
