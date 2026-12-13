'use strict';
/* ================= SHELL: collapsible menu · accounts (multi-user) · backup =================
   Shared by every Dashivo app. Each app's core.js defines APP_CFG = { slug, required:[keys], blank(), reset() }. */
Object.assign(ICONS, {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>'
});

/* ---- left menu: hide / show (desktop = collapse, phone = off-canvas) ---- */
const SIDE_KEY = 'dashivo-side-hidden';
function initSide() { let v = false; try { v = localStorage.getItem(SIDE_KEY) === '1'; } catch (e) { v = /side-hidden/.test(window.name); } document.body.classList.toggle('side-hidden', v); }
function toggleSide() {
  if (innerWidth <= 960) { $('#side').classList.toggle('on'); return; }
  const on = document.body.classList.toggle('side-hidden');
  try { localStorage.setItem(SIDE_KEY, on ? '1' : '0'); } catch (e) { window.name = String(window.name).replace(/\s?side-hidden/, '') + (on ? ' side-hidden' : ''); }
  setTimeout(() => dispatchEvent(new Event('resize')), 60);
}

/* ---- export file names: DD.MM.YYYY_hh-mmAM_AppName[_part].ext  (":" is not allowed in file names, so 10:35PM becomes 10-35PM) ---- */
function fileStamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0'), h12 = d.getHours() % 12 || 12;
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}_${p(h12)}-${p(d.getMinutes())}${d.getHours() >= 12 ? 'PM' : 'AM'}`;
}
function fileName(part, ext) {
  const clean = String(part || '').replace(/\.(csv|json)$/i, '').replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').split('_').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('_');
  return `${fileStamp()}_${APP_CFG.title}${clean ? '_' + clean : ''}.${ext}`;
}

/* ---- accounts: every account has its own data set (separate localStorage key) ---- */
const Users = {
  _m: null,
  meta() {
    if (this._m) return this._m;
    let m = null; try { m = JSON.parse(localStorage.getItem(LS_KEY + '-users')); } catch (e) { }
    if (!m || !Array.isArray(m.list) || !m.list.length) m = { active: 'main', list: [{ id: 'main', name: 'Main account' }] };
    if (!m.list.some(u => u.id === m.active)) m.active = m.list[0].id;
    return this._m = m;
  },
  save() { try { localStorage.setItem(LS_KEY + '-users', JSON.stringify(this._m)); } catch (e) { } },
  keyFor: id => id === 'main' ? LS_KEY : LS_KEY + '::' + id,   // the first account keeps the original key: existing data is preserved
  key() { return this.keyFor(this.meta().active); },
  cur() { const m = this.meta(); return m.list.find(u => u.id === m.active); },
  flush() { try { localStorage.setItem(this.key(), JSON.stringify(DB)); } catch (e) { } },
  switchTo(id, o = {}) {
    const m = this.meta(); if (!m.list.some(u => u.id === id)) return;
    if (!o.noFlush) this.flush();
    m.active = id; this.save(); loadDB(); APP_CFG.reset(); closeDrawer(); App.render(); I18N.apply(); this.paint();
  },
  add(name) {
    name = String(name || '').trim(); if (!name) return toast('Please enter a name');
    const m = this.meta(), id = 'u' + Date.now().toString(36);
    m.list.push({ id, name }); try { localStorage.setItem(this.keyFor(id), JSON.stringify(APP_CFG.blank())); } catch (e) { }
    this.switchTo(id); toast('Account created: ' + name);
  },
  rename(id, name) { name = String(name || '').trim(); if (!name) return; const u = this.meta().list.find(x => x.id === id); if (u) { u.name = name; this.save(); this.paint(); } },
  remove(id) {
    const m = this.meta(); if (m.list.length < 2) return toast('Keep at least one account');
    if (!ask('Delete this account and ALL its data? This cannot be undone.')) return;
    try { localStorage.removeItem(this.keyFor(id)); } catch (e) { }
    m.list = m.list.filter(u => u.id !== id);
    if (m.active === id) this.switchTo(m.list[0].id, { noFlush: true }); else { this.save(); this.paint(); }
  },
  /* ---- backup of the ACTIVE account ---- */
  exportData() {
    this.flush(); const u = this.cur(), a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' })), download: fileName(u.id === 'main' ? '' : u.name, 'json') });
    document.body.append(a); a.click(); a.remove(); toast('Backup exported');
  },
  importData() {
    const f = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
    f.addEventListener('change', () => { const file = f.files[0]; f.remove(); if (!file) return; file.text().then(t => { try { const o = JSON.parse(t); if (!o || !APP_CFG.required.every(k => o[k] != null)) throw 0; if (!ask('Replace the data of this account with the backup file?')) return; replaceDB(o); toast('Backup imported'); } catch (e) { toast('That file is not a valid backup for this app'); } }); });
    document.body.append(f); f.click();
  },
  paint() { const b = $('#userBtn'); if (b) { const u = this.cur(); b.replaceChildren(h('span', { class: 'u-av' }, (u.name || '?').trim().charAt(0).toUpperCase()), h('span', { class: 'u-nm' }, u.name)); } }
};

/* top-bar account switcher (button + popup) */
function userSwitcher() {
  initSide();
  const pop = h('div', { class: 'pop user-pop', id: 'userPop' });
  const btn_ = h('button', { class: 'user-btn', id: 'userBtn', title: 'Accounts', onclick: e => { e.stopPropagation(); $$('.pop.on').forEach(p => p !== pop && p.classList.remove('on')); draw(); pop.classList.toggle('on'); I18N.apply(pop); } });
  const draw = () => {
    const m = Users.meta(); let adding = null;
    const rows = m.list.map(u => {
      const row = h('div', { class: 'u-row' + (u.id === m.active ? ' on' : '') },
        h('button', { class: 'u-pick', onclick: () => { pop.classList.remove('on'); if (u.id !== m.active) Users.switchTo(u.id); } }, h('span', { class: 'u-av' }, (u.name || '?').trim().charAt(0).toUpperCase()), h('span', { class: 'u-nm2' }, u.name), u.id === m.active ? icon('check', 15) : null),
        h('button', { class: 'u-ic', title: 'Rename', onclick: e => { e.stopPropagation(); const i = h('input', { class: 'in', value: u.name, style: { padding: '4px 8px' } }); row.replaceChildren(i); i.focus(); i.select(); const done = ok => { if (ok) Users.rename(u.id, i.value); draw(); I18N.apply(pop); }; i.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); }); i.addEventListener('blur', () => done(true)); } }, icon('edit', 14)),
        m.list.length > 1 ? h('button', { class: 'u-ic danger', title: 'Delete account', onclick: e => { e.stopPropagation(); pop.classList.remove('on'); Users.remove(u.id); } }, icon('trash', 14)) : null);
      return row;
    });
    const nm = h('input', { class: 'in', placeholder: 'New account name', style: { flex: 1 } });
    const go = () => { if (nm.value.trim()) { pop.classList.remove('on'); Users.add(nm.value); } };
    nm.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    pop.replaceChildren(h('div', { class: 'up', style: { marginBottom: '8px' } }, 'Accounts'), h('div', { class: 'u-list' }, rows),
      h('div', { class: 'row', style: { marginTop: '10px', flexWrap: 'nowrap' } }, nm, h('button', { class: 'btn sm pri', onclick: go }, icon('plus', 14), h('span', null, 'Add'))),
      h('div', { class: 'u-sep' }), h('div', { class: 'up', style: { margin: '2px 0 8px' } }, 'Backup of this account'),
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('button', { class: 'btn sm', onclick: () => { pop.classList.remove('on'); Users.exportData(); } }, icon('dl', 14), h('span', null, 'Export')), h('button', { class: 'btn sm', onclick: () => { pop.classList.remove('on'); Users.importData(); } }, icon('upload', 14), h('span', null, 'Import'))));
  };
  addEventListener('click', e => { if (!e.target.closest('#userPop') && !e.target.closest('#userBtn')) pop.classList.remove('on'); });
  const wrap = h('div', { style: { position: 'relative' } }, btn_, pop); Users.paint(); setTimeout(() => Users.paint(), 0);
  return wrap;
}
