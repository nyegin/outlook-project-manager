// Proje penceresi: Panom, Projeler, Görevler, Gantt, Kategoriler, Kaynaklar, Raporlar, Ayarlar.
import * as S from './store.js';
import * as host from './host.js';
import * as ui from './ui.js';
import { renderGantt } from './gantt.js';
import { buildReport, tasksCsv } from './report.js';
import { esc, fmtDate, fmtShort, today, addDays, mondayOf, toast, download, $, $$ } from './util.js';

const NAV = [['dash', 'Panom'], ['projects', 'Projeler'], ['tasks', 'Görevler'], ['gantt', 'Gantt'], ['categories', 'Kategoriler'], ['resources', 'Kaynaklar'], ['reports', 'Raporlar'], ['settings', 'Ayarlar']];
const ui_state = { taskQuick: 'all', hideDone: true, showArchived: false, ganttScroll: null,
  report: { projectId: null, period: 'week', sections: { summary: true, done: true, late: true, next: true, gantt: true, load: false }, intro: 'Merhaba, projenin bu haftaki durumu aşağıdadır.' } };

function route() {
  const [view, arg] = (location.hash.replace('#', '') || 'dash').split('/');
  return { view: NAV.some((n) => n[0] === view) ? view : 'dash', arg: arg || null };
}
const go = (h) => { location.hash = h; };

function render() {
  const { view, arg } = route();
  const g = $('.gantt');
  if (g) ui_state.ganttScroll = { left: g.scrollLeft, top: g.scrollTop };
  renderSide(view);
  const main = $('#main');
  const views = { dash, projects, tasks, gantt, categories, resources, reports, settings };
  views[view](main, arg);
}

function renderSide(view) {
  const projs = S.activeProjects();
  $('#side').innerHTML = `<div class="brand">Proje Yönetimi</div>
    ${NAV.map(([k, l]) => `<a class="nav" href="#${k}" ${k === view ? 'aria-current="page"' : ''}>${l}</a>`).join('')}
    <div class="sec">PROJELERİM</div>
    ${projs.map((p) => `<a class="proj" href="#gantt/${p.id}"><span class="dot" style="background:${esc(p.color || '#0F6CBD')}"></span>${esc(p.name)}</a>`).join('')}
    <a class="proj" href="#" data-newproj style="color:var(--blue)">+ Yeni proje</a>`;
  $('[data-newproj]').onclick = (e) => { e.preventDefault(); ui.projectModal({}, { isNew: true }); };
}

// ---------- Ortak filtre (alan + hesap) ----------
function filterBar() {
  const f = S.data.settings.filter;
  const roots = S.catChildren(null);
  const accs = S.accounts();
  return `<div class="seg" role="group" aria-label="Alan">
      <button data-area="all" aria-pressed="${f.area === 'all'}">Tümü</button>
      ${roots.map((c) => `<button data-area="${c.id}" aria-pressed="${f.area === c.id}">${esc(c.name)}</button>`).join('')}
    </div>
    ${accs.length ? `<select data-account aria-label="Hesap"><option value="all">Tüm hesaplar</option>${accs.map((a) => `<option value="${esc(a)}" ${f.account === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>` : ''}`;
}
function bindFilter(root) {
  $$('[data-area]', root).forEach((b) => { b.onclick = () => { S.data.settings.filter.area = b.dataset.area; S.save(); }; });
  const a = $('[data-account]', root); if (a) a.onchange = () => { S.data.settings.filter.account = a.value; S.save(); };
}

const leaves = () => S.data.tasks.filter((t) => !S.hasChildren(t.id));
const editTask = (t) => t && ui.taskModal(t);
function taskWhere(t) {
  const p = S.byId('projects', t.projectId);
  return p ? esc(p.name) : '<span class="pill">Proje dışı</span>';
}
function statusPill(t) {
  if (t.status === 'done') return '<span class="pill green">Tamamlandı</span>';
  if (t.end < today()) return '<span class="pill orange">Gecikti</span>';
  if (t.status === 'waiting') return '<span class="pill">Beklemede</span>';
  if (t.status === 'doing') return '<span class="pill blue">Devam ediyor</span>';
  return '<span class="pill">Başlamadı</span>';
}

// ---------- Panom ----------
function dash(main) {
  const now = today(); const weekEnd = addDays(mondayOf(now), 6);
  const ls = leaves().filter(S.passesFilter);
  const open = ls.filter((t) => t.status !== 'done');
  const mine = open.filter((t) => t.ownerId === 'me' && t.start <= weekEnd).sort((a, b) => a.end.localeCompare(b.end));
  const late = open.filter((t) => t.end < now).sort((a, b) => a.end.localeCompare(b.end));
  const doneWeek = ls.filter((t) => t.status === 'done' && t.end >= mondayOf(now) && t.end <= weekEnd);
  const ms = open.filter((t) => t.milestone && t.start >= now && t.start <= addDays(now, 45)).sort((a, b) => a.start.localeCompare(b.start));
  const projs = S.activeProjects().filter((p) => S.data.settings.filter.area === 'all' || !p.categoryId || S.catDescendants(S.data.settings.filter.area).has(p.categoryId));
  const item = (t, right) => `<div class="it" data-t="${t.id}"><span class="t">${esc(t.title)} <span class="muted">· ${t.projectId ? esc(S.byId('projects', t.projectId)?.name) : 'Proje dışı'}</span></span><span class="muted" style="white-space:nowrap">${right}</span></div>`;
  main.innerHTML = `
  <div class="topbar"><div><h1>Panom</h1><div class="muted">${fmtDate(now)} · ${esc(S.data.people.find((p) => p.id === 'me')?.name || '')}</div></div><div class="tools">${filterBar()}</div></div>
  <div class="grid4">
    <div class="card stat"><span class="muted">Bu hafta yapacaklarım</span><b>${mine.length}</b></div>
    <div class="card stat"><span class="muted">Geciken görev</span><b style="color:${late.length ? 'var(--orange-dark)' : 'inherit'}">${late.length}</b></div>
    <div class="card stat"><span class="muted">Bu hafta tamamlanan</span><b>${doneWeek.length}</b></div>
    <div class="card stat"><span class="muted">Açık görev</span><b>${open.length}</b></div>
  </div>
  <div class="grid2">
    <div class="card"><h2 style="margin-bottom:8px">Bu hafta yapacaklarım</h2><div class="mini-list">${mine.map((t) => item(t, `<span class="${t.end < now ? 'late' : ''}">${fmtShort(t.end)}</span>`)).join('') || '<div class="empty">Bu hafta sana atanmış iş yok.</div>'}</div></div>
    <div class="card"><h2 style="margin-bottom:8px">Geciken görevler</h2><div class="mini-list">${late.map((t) => item(t, `<span class="late">${fmtShort(t.end)}</span>`)).join('') || '<div class="empty">Geciken görev yok.</div>'}</div></div>
    <div class="card"><h2 style="margin-bottom:8px">Yaklaşan kilometre taşları</h2><div class="mini-list">${ms.map((t) => item(t, fmtShort(t.start))).join('') || '<div class="empty">Önümüzdeki 45 günde kilometre taşı yok.</div>'}</div></div>
    <div class="card"><h2 style="margin-bottom:8px">Proje sağlığı</h2><div class="mini-list">${projs.map((p) => { const s = S.projectStats(p);
      return `<div class="it" data-p="${p.id}"><span class="t" style="flex-grow:1">${esc(p.name)}<div class="bar" style="margin-top:6px;max-width:260px"><span style="width:${s.progress}%"></span></div></span>
        <span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">${healthPill(s.health)}<span class="small muted">%${s.progress}</span></span></div>`; }).join('') || '<div class="empty">Henüz proje yok.</div>'}</div></div>
  </div>`;
  bindFilter(main);
  $$('[data-t]', main).forEach((el) => { el.onclick = () => editTask(S.byId('tasks', el.dataset.t)); });
  $$('[data-p]', main).forEach((el) => { el.onclick = () => go('gantt/' + el.dataset.p); });
}
function healthPill(h) {
  const cls = { ok: 'blue', risk: 'orange', late: 'orange', done: 'green' }[h];
  return `<span class="pill ${cls}">${S.HEALTH[h]}</span>`;
}

// ---------- Projeler ----------
function projects(main) {
  const list = S.data.projects.filter((p) => ui_state.showArchived || !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  main.innerHTML = `
  <div class="topbar"><div><h1>Projeler</h1><div class="muted">${S.activeProjects().length} aktif proje</div></div>
    <div class="tools"><label class="check"><input type="checkbox" id="arch" ${ui_state.showArchived ? 'checked' : ''}>Arşivi göster</label>
    <button class="btn primary" id="np">+ Yeni proje</button></div></div>
  <div class="grid4">${list.map((p) => { const s = S.projectStats(p);
    return `<div class="card" style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><h2 style="display:flex;gap:8px;align-items:center"><span class="dot" style="background:${esc(p.color || '#0F6CBD')}"></span>${esc(p.name)}</h2>${p.archived ? '<span class="pill">Arşiv</span>' : healthPill(s.health)}</div>
      <div class="muted">${esc(S.catPath(p.categoryId) || 'Kategori yok')}</div>
      <div class="muted">${fmtDate(s.start)} – ${fmtDate(s.end)}</div>
      <div class="bar"><span style="width:${s.progress}%"></span></div>
      <div class="muted">%${s.progress} · ${s.done}/${s.total} görev${s.overdue ? ` · <span class="late">${s.overdue} geciken</span>` : ''}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><a class="btn sm" href="#gantt/${p.id}">Gantt</a><a class="btn sm" href="#reports/${p.id}">Rapor</a><button class="btn sm" data-edit="${p.id}">Düzenle</button></div>
    </div>`; }).join('') || '<div class="card empty">Henüz proje yok. “+ Yeni proje” ile başlayın.</div>'}</div>`;
  $('#np').onclick = () => ui.projectModal({}, { isNew: true });
  $('#arch').onchange = (e) => { ui_state.showArchived = e.target.checked; render(); };
  $$('[data-edit]', main).forEach((b) => { b.onclick = () => ui.projectModal(S.byId('projects', b.dataset.edit)); });
}

// ---------- Görevler ----------
function tasks(main) {
  const now = today(); const weekEnd = addDays(mondayOf(now), 6);
  const q = ui_state.taskQuick;
  const match = (t) => {
    if (!S.passesFilter(t)) return false;
    if (ui_state.hideDone && t.status === 'done' && q !== 'late') return false;
    if (q === 'mine') return t.ownerId === 'me';
    if (q === 'week') return t.start <= weekEnd && t.end >= mondayOf(now);
    if (q === 'late') return t.status !== 'done' && t.end < now && !S.hasChildren(t.id);
    return true;
  };
  const list = S.data.tasks.filter(match);
  const groups = [...S.activeProjects().map((p) => ({ p, items: list.filter((t) => t.projectId === p.id) })), { p: null, items: list.filter((t) => !t.projectId || S.byId('projects', t.projectId)?.archived) }]
    .filter((g) => g.items.length);
  const rowsHtml = (items) => S.treeOrder(items).map(({ task: t, depth }) => {
    const r = S.rollup(t);
    return `<tr class="click" data-t="${t.id}">
      <td style="width:28px">${r.summary ? '' : `<input type="checkbox" data-done="${t.id}" ${t.status === 'done' ? 'checked' : ''} aria-label="Tamamlandı">`}</td>
      <td><span style="padding-left:${depth * 18}px;${r.summary ? 'font-weight:600' : ''}" class="${t.status === 'done' && !r.summary ? 'done-text' : ''}">${t.milestone ? '◆ ' : ''}${esc(t.title)}</span>${t.mails?.length ? ` <span class="pill" title="Bağlı mail">✉ ${t.mails.length}</span>` : ''}</td>
      <td class="muted">${esc(S.catPath(S.taskCategory(t)))}</td>
      <td>${esc(S.personName(t.ownerId))}</td>
      <td class="${(r.summary ? r.progress < 100 : t.status !== 'done') && r.end < now ? 'late' : ''}" style="white-space:nowrap">${fmtDate(r.end)}</td>
      <td>${r.summary ? `%${r.progress}` : statusPill(t)}</td></tr>`;
  }).join('');
  main.innerHTML = `
  <div class="topbar"><div><h1>Görevler</h1><div class="muted">${list.length} görev</div></div><div class="tools">${filterBar()}<button class="btn primary" id="nt">+ Yeni görev</button></div></div>
  <div class="tools" style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
    <div class="seg" role="group" aria-label="Hızlı filtre">${[['all', 'Tümü'], ['mine', 'Bana atanan'], ['week', 'Bu hafta'], ['late', 'Geciken']].map(([k, l]) => `<button data-q="${k}" aria-pressed="${q === k}">${l}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="hd" ${ui_state.hideDone ? 'checked' : ''}>Tamamlananları gizle</label>
  </div>
  ${groups.map((g) => `<div class="card" style="padding:12px 14px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px"><h2>${g.p ? esc(g.p.name) : 'Proje dışı görevler'}</h2>${g.p ? `<a class="btn sm" href="#gantt/${g.p.id}">Gantt</a>` : ''}</div>
    <div class="scroll-x"><table class="list"><thead><tr><th></th><th>Görev</th><th>Kategori</th><th>Sorumlu</th><th>Bitiş</th><th>Durum</th></tr></thead><tbody>${rowsHtml(g.items)}</tbody></table></div></div>`).join('') || '<div class="card empty">Bu filtreye uyan görev yok.</div>'}`;
  bindFilter(main);
  $('#nt').onclick = () => ui.taskModal(S.newTask({ categoryId: areaCategory() }), { isNew: true });
  $('#hd').onchange = (e) => { ui_state.hideDone = e.target.checked; render(); };
  $$('[data-q]', main).forEach((b) => { b.onclick = () => { ui_state.taskQuick = b.dataset.q; render(); }; });
  $$('[data-done]', main).forEach((c) => { c.onclick = (e) => { e.stopPropagation(); S.updateTask(c.dataset.done, { status: c.checked ? 'done' : 'doing' }); }; });
  $$('tr[data-t]', main).forEach((r) => { r.onclick = () => editTask(S.byId('tasks', r.dataset.t)); });
}
const areaCategory = () => (S.data.settings.filter.area !== 'all' ? S.data.settings.filter.area : null);

// ---------- Gantt ----------
function gantt(main, arg) {
  const projs = S.activeProjects();
  let pid = arg || S.data.settings.lastProjectId;
  if (!S.byId('projects', pid)) pid = projs[0]?.id;
  if (!pid) { main.innerHTML = '<h1>Gantt</h1><div class="card empty">Önce bir proje oluşturun.<br><br><button class="btn primary" id="np">+ Yeni proje</button></div>'; $('#np').onclick = () => ui.projectModal({}, { isNew: true }); return; }
  S.data.settings.lastProjectId = pid;
  const p = S.byId('projects', pid); const s = S.projectStats(p);
  const scale = S.data.settings.ganttScale || 'week';
  main.innerHTML = `
  <div class="topbar">
    <div><h1>${esc(p.name)}</h1><div class="muted">${fmtDate(s.start)} – ${fmtDate(s.end)} · %${s.progress} tamamlandı · Durum: ${S.HEALTH[s.health]}</div></div>
    <div class="tools"><select id="ps" aria-label="Proje">${projs.map((x) => `<option value="${x.id}" ${x.id === pid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <button class="btn" id="pe">Proje ayarları</button><a class="btn" href="#reports/${pid}">Durum raporu</a><button class="btn primary" id="nt">+ Yeni görev</button></div>
  </div>
  <div class="tabs"><div class="seg" role="group" aria-label="Zaman ölçeği" style="margin-bottom:6px">${[['day', 'Gün'], ['week', 'Hafta'], ['month', 'Ay']].map(([k, l]) => `<button data-scale="${k}" aria-pressed="${scale === k}">${l}</button>`).join('')}</div></div>
  <div class="gantt" id="g"></div>
  <div class="legend">
    <span><i class="sw" style="background:var(--blue)"></i>Tamamlanan</span><span><i class="sw" style="background:var(--blue-line)"></i>Kalan</span>
    <span><i class="sw" style="background:var(--blue-line);box-shadow:inset 0 0 0 2px var(--orange)"></i>Kritik yol</span>
    <span><i class="sw" style="background:#424242;height:6px"></i>Özet görev</span>
    <span><i style="width:10px;height:10px;background:#242424;transform:rotate(45deg);display:inline-block"></i>Kilometre taşı</span>
    <span><i style="width:2px;height:14px;background:var(--orange);display:inline-block"></i>Bugün</span>
    <span class="muted">Çubuğu sürükle: tarih · sağ kenarı sürükle: süre · tıkla: düzenle (bağımlılık, alt görev)</span>
  </div>`;
  const g = $('#g');
  renderGantt(g, pid, scale, { onEdit: editTask });
  if (ui_state.ganttScroll && ui_state.ganttPid === pid) { g.scrollLeft = ui_state.ganttScroll.left; g.scrollTop = ui_state.ganttScroll.top; }
  ui_state.ganttPid = pid;
  $('#ps').onchange = (e) => go('gantt/' + e.target.value);
  $('#pe').onclick = () => ui.projectModal(p);
  $('#nt').onclick = () => ui.taskModal(S.newTask({ projectId: pid }), { isNew: true });
  $$('[data-scale]', main).forEach((b) => { b.onclick = () => { S.data.settings.ganttScale = b.dataset.scale; ui_state.ganttPid = null; S.save(); }; });
}

// ---------- Kategoriler ----------
function categories(main, arg) {
  const flat = S.catFlat();
  const sel = S.byId('categories', arg) ? arg : flat[0]?.id;
  const count = (id) => { const set = S.catDescendants(id); return S.data.tasks.filter((t) => !S.hasChildren(t.id) && t.status !== 'done' && set.has(S.taskCategory(t))).length; };
  const selSet = sel ? S.catDescendants(sel) : new Set();
  const list = S.data.tasks.filter((t) => !S.hasChildren(t.id) && selSet.has(S.taskCategory(t)) && (!ui_state.hideDone || t.status !== 'done')).sort((a, b) => a.end.localeCompare(b.end));
  const nProj = S.data.projects.filter((p) => selSet.has(p.categoryId)).length;
  const accs = S.accounts();
  main.innerHTML = `
  <div class="topbar"><div><h1>Kategoriler</h1><div class="muted">Ağacı sen kurarsın: iş, özel, müşteri, ekip… istediğin gibi, istediğin derinlikte.</div></div>
    <div class="tools"><button class="btn primary" id="nc">+ Ana kategori</button></div></div>
  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start">
    <section class="card tree" style="flex:1 1 280px;max-width:380px;padding:10px" aria-label="Kategori ağacı">
      ${flat.map((c) => `<a href="#categories/${c.id}" ${c.id === sel ? 'aria-current="true"' : ''} style="padding-left:${10 + c.depth * 20}px"><span class="dot" style="background:${esc(S.catColor(c.id))}"></span><span>${esc(c.name)}</span><span class="cnt">${count(c.id)}</span></a>`).join('') || '<div class="empty">Kategori yok.</div>'}
      <div class="small muted" style="padding:10px 10px 4px">Sayılar açık görevleri gösterir.</div>
    </section>
    <div style="flex:2 1 480px;min-width:0;display:flex;flex-direction:column;gap:16px">
      ${sel ? `<section class="card" style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center">
          <div><h2>${esc(S.catPath(sel))}</h2><div class="muted">${nProj} proje · ${list.length} görev (${list.filter((t) => !t.projectId).length}'i proje dışı)</div></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" id="sub">+ Alt kategori</button><button class="btn sm" id="ed">Düzenle</button><button class="btn sm" id="nt">+ Görev</button></div>
        </div>
        <div class="scroll-x"><table class="list"><thead><tr><th>Görev</th><th>Proje</th><th>Hesap</th><th>Bitiş</th><th>Durum</th></tr></thead><tbody>
        ${list.map((t) => `<tr class="click" data-t="${t.id}"><td>${esc(t.title)}</td><td>${taskWhere(t)}</td><td class="muted">${esc((t.account || '').split('@')[0])}</td><td class="${t.status !== 'done' && t.end < today() ? 'late' : ''}">${fmtDate(t.end)}</td><td>${statusPill(t)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Bu kategoride görev yok.</td></tr>'}
        </tbody></table></div></section>` : ''}
      <section class="card" style="display:flex;flex-direction:column;gap:10px">
        <div><h2>Hesap ve gönderen kuralları</h2><div class="muted">Maili göreve çevirirken kategori bu kurallara göre önerilir; her zaman değiştirebilirsin.</div></div>
        ${S.data.rules.map((r) => `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;border-top:1px solid var(--line2);padding-top:8px">
          <span style="flex:1 1 220px">${r.type === 'account' ? 'Hesap' : 'Gönderen adresi içerir'}: <b>${esc(r.value)}</b></span><span class="muted" aria-hidden="true">→</span>
          <span style="flex:1 1 200px;font-weight:600">${esc(S.catPath(r.categoryId))}</span><button class="btn sm danger" data-delrule="${r.id}">Kaldır</button></div>`).join('') || '<div class="muted">Henüz kural yok.</div>'}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;border-top:1px solid var(--line2);padding-top:10px">
          <label class="f">Kural türü<select id="rt"><option value="account">Hesap (mailin geldiği kutu)</option><option value="domain">Gönderen adresi içerir</option></select></label>
          <label class="f">Değer<input id="rv" list="accs" placeholder="ör. is@firma.com veya ornekas"><datalist id="accs">${accs.map((a) => `<option value="${esc(a)}">`).join('')}</datalist></label>
          <label class="f">Kategori<select id="rc">${ui.catOptions(sel, { none: 'Seçin' })}</select></label>
          <button class="btn" id="ra">Kural ekle</button>
        </div>
      </section>
    </div>
  </div>`;
  const catModal = (c, isNew) => ui.modal(isNew ? 'Yeni kategori' : 'Kategoriyi düzenle', `
    <label class="f">Ad<input name="name" value="${esc(c.name || '')}"></label>
    <label class="f">Üst kategori<select name="parentId">${ui.catOptions(c.parentId, { none: '(Ana kategori)' })}</select></label>
    <label class="f">Renk<input type="color" name="color" value="${esc(c.color || S.catColor(c.parentId) || '#0F6CBD')}"></label>`, [
    ...(isNew ? [] : [{ label: 'Sil', kind: 'danger', onClick: async (close) => { if (await ui.confirmBox('Kategori silinsin mi? Görevleri ve alt kategorileri üst kategoriye taşınır.')) { S.deleteCategory(c.id); close(); go('categories'); } } }]),
    { spacer: true }, { label: 'Vazgeç', onClick: (cl) => cl() },
    { label: 'Kaydet', kind: 'primary', onClick: (close, el) => {
      const name = $('[name=name]', el).value.trim(); if (!name) return;
      const parentId = $('[name=parentId]', el).value || null; const color = $('[name=color]', el).value;
      if (isNew) { const n = S.upsert('categories', { name, parentId, color, order: S.data.categories.length }); close(); go('categories/' + n.id); return; }
      if (parentId && !S.setCategoryParent(c.id, parentId)) { toast('Kategori kendi altına taşınamaz'); return; }
      if (!parentId) S.setCategoryParent(c.id, null);
      S.upsert('categories', { id: c.id, name, color }); close();
    } }]);
  $('#nc').onclick = () => catModal({ parentId: null }, true);
  if (sel) {
    $('#sub').onclick = () => catModal({ parentId: sel }, true);
    $('#ed').onclick = () => catModal(S.byId('categories', sel), false);
    $('#nt').onclick = () => ui.taskModal(S.newTask({ categoryId: sel }), { isNew: true });
  }
  $$('tr[data-t]', main).forEach((r) => { r.onclick = () => editTask(S.byId('tasks', r.dataset.t)); });
  $$('[data-delrule]', main).forEach((b) => { b.onclick = () => { S.data.rules = S.data.rules.filter((r) => r.id !== b.dataset.delrule); S.save(); }; });
  $('#ra').onclick = () => {
    const value = $('#rv').value.trim(); const categoryId = $('#rc').value;
    if (!value || !categoryId) { toast('Değer ve kategori seçin'); return; }
    S.data.rules.push({ id: Math.random().toString(36).slice(2), type: $('#rt').value, value, categoryId }); S.save();
  };
}

// ---------- Kaynaklar ----------
function resources(main) {
  const ws = mondayOf(today());
  const row = (p) => {
    const v1 = S.weekLoad(p.id, ws), v2 = S.weekLoad(p.id, addDays(ws, 7));
    const open = S.data.tasks.filter((t) => t.ownerId === p.id && t.status !== 'done' && !S.hasChildren(t.id)).length;
    const bar = (v) => `<div style="display:flex;align-items:center;gap:8px"><div class="bar" style="width:120px"><span style="width:${Math.min(v, 100)}%;background:${v > 100 ? 'var(--orange)' : 'var(--blue)'}"></span></div><span class="${v > 100 ? 'late' : ''}">%${v}</span></div>`;
    return `<tr class="click" data-p="${p.id}"><td><b>${esc(p.name)}</b>${p.id === 'me' ? ' <span class="pill">ben</span>' : ''}</td><td class="muted">${esc(p.email)}</td><td>${open}</td><td>${bar(v1)}</td><td>${bar(v2)}</td></tr>`;
  };
  main.innerHTML = `
  <div class="topbar"><div><h1>Kaynaklar</h1><div class="muted">Yük, kişiye atanmış açık görevlerin iş günü toplamının haftalık 5 güne oranıdır. %100 üstü aşırı yüklenmedir.</div></div>
    <div class="tools"><button class="btn primary" id="np">+ Kişi</button></div></div>
  <div class="card scroll-x" style="padding:8px 12px"><table class="list"><thead><tr><th>Kişi</th><th>E-posta</th><th>Açık görev</th><th>Bu hafta (${fmtShort(ws)})</th><th>Gelecek hafta</th></tr></thead>
  <tbody>${S.data.people.map(row).join('')}</tbody></table></div>
  <div class="muted">İpucu: Maili göreve çevirirken “Sorumlu” listesinden gönderen kişiyi doğrudan ekleyebilirsin.</div>`;
  const personModal = (p, isNew) => ui.modal(isNew ? 'Yeni kişi' : 'Kişiyi düzenle', `
    <label class="f">Ad soyad<input name="name" value="${esc(p.name || '')}"></label>
    <label class="f">E-posta<input name="email" type="email" value="${esc(p.email || '')}"></label>`, [
    ...(isNew || p.id === 'me' ? [] : [{ label: 'Sil', kind: 'danger', onClick: async (close) => { if (await ui.confirmBox('Kişi silinsin mi? Görevleri “Atanmadı” olur.')) { S.deletePerson(p.id); close(); } } }]),
    { spacer: true }, { label: 'Vazgeç', onClick: (c) => c() },
    { label: 'Kaydet', kind: 'primary', onClick: (close, el) => { const name = $('[name=name]', el).value.trim(); if (!name) return; S.upsert('people', { ...p, name, email: $('[name=email]', el).value.trim() }); close(); } }]);
  $('#np').onclick = () => personModal({}, true);
  $$('tr[data-p]', main).forEach((r) => { r.onclick = () => personModal(S.byId('people', r.dataset.p), false); });
}

// ---------- Raporlar ----------
function reports(main, arg) {
  const st = ui_state.report;
  if (arg && S.byId('projects', arg)) st.projectId = arg;
  if (st.projectId === null) st.projectId = S.data.settings.lastProjectId || S.activeProjects()[0]?.id || '';
  const rep = buildReport(st);
  const secs = [['summary', 'Özet ve genel durum'], ['done', 'Bu dönem tamamlananlar'], ['late', 'Geciken ve riskli görevler'], ['next', 'Gelecek dönem planı'], ['gantt', 'Zaman çizelgesi (Gantt)'], ['load', 'Kaynak yükü']];
  main.innerHTML = `
  <div class="topbar"><div><h1>Durum raporu</h1><div class="muted">Rapor Outlook'ta hazır bir mail olarak açılır; kontrol edip sen gönderirsin.</div></div></div>
  <div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start">
    <section class="card no-print" style="flex:1 1 280px;max-width:380px;display:flex;flex-direction:column;gap:12px" aria-label="Rapor ayarları">
      <label class="f">Proje<select id="rp">${ui.projectOptions(st.projectId, { none: 'Tüm görevlerim (Panom filtresine göre)' })}</select></label>
      <label class="f">Dönem<select id="rper">${ui.optionsFrom({ week: 'Bu hafta', lastweek: 'Geçen hafta', month: 'Bu ay' }, st.period)}</select></label>
      <label class="f">Alıcılar<input id="rto" value="${esc(S.data.settings.reportRecipients)}" placeholder="ad@firma.com; ad2@firma.com"></label>
      <label class="f">Giriş cümlesi<textarea id="rin" rows="2">${esc(st.intro)}</textarea></label>
      <fieldset style="border:0;margin:0;padding:0;display:flex;flex-direction:column;gap:8px"><legend style="font-size:13px;font-weight:600;color:var(--text2);padding:0 0 6px">Rapora eklenecekler</legend>
        ${secs.map(([k, l]) => `<label class="check"><input type="checkbox" data-sec="${k}" ${st.sections[k] ? 'checked' : ''}>${l}</label>`).join('')}</fieldset>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="mail" style="flex-grow:1">Mail olarak aç</button><button class="btn" id="pdf">Yazdır / PDF</button><button class="btn" id="csv">Excel</button></div>
      <div class="small muted">${host.inDialog() || host.inOutlook() ? 'Mail, Outlook’ta yeni ileti penceresi olarak açılır.' : 'Outlook dışında çalışıyorsun: mail önizlemesi yeni sekmede açılır.'}</div>
    </section>
    <section class="report-preview" style="flex:2 1 520px;min-width:0" aria-label="Mail önizlemesi">
      <div class="hdr"><div><b>Kime:</b> ${esc(S.data.settings.reportRecipients || '—')}</div><div><b>Konu:</b> ${esc(rep.subject)}</div></div>
      <div class="bd" id="rbody">${rep.html}</div>
    </section>
  </div>`;
  $('#rp').onchange = (e) => { st.projectId = e.target.value; render(); };
  $('#rper').onchange = (e) => { st.period = e.target.value; render(); };
  $('#rin').onchange = (e) => { st.intro = e.target.value; render(); };
  $('#rto').onchange = (e) => { S.data.settings.reportRecipients = e.target.value; S.save(); };
  $$('[data-sec]', main).forEach((c) => { c.onchange = () => { st.sections[c.dataset.sec] = c.checked; render(); }; });
  const recipients = () => S.data.settings.reportRecipients.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  $('#mail').onclick = () => { const r = buildReport(st); const how = host.newMessage({ to: recipients(), subject: r.subject, html: r.html }); toast(how === 'outlook' ? 'Rapor yeni mail olarak açıldı' : 'Önizleme yeni sekmede açıldı'); };
  $('#pdf').onclick = () => window.print();
  $('#csv').onclick = () => {
    const list = st.projectId ? S.treeOrder(S.data.tasks.filter((t) => t.projectId === st.projectId)).map((r) => r.task) : S.data.tasks.filter(S.passesFilter);
    download(`gorevler-${today()}.csv`, tasksCsv(list), 'text/csv;charset=utf-8');
  };
}

// ---------- Ayarlar ----------
function settings(main) {
  const me = S.byId('people', 'me');
  const size = new Blob([S.exportJSON()]).size;
  main.innerHTML = `
  <div class="topbar"><div><h1>Ayarlar</h1></div></div>
  <div class="grid2">
    <section class="card" style="display:flex;flex-direction:column;gap:12px">
      <h2>Ben</h2>
      <label class="f">Ad soyad<input id="mn" value="${esc(me?.name || '')}"></label>
      <label class="f">E-posta<input id="me" value="${esc(me?.email || '')}"></label>
      <div><button class="btn primary" id="ms">Kaydet</button></div>
    </section>
    <section class="card" style="display:flex;flex-direction:column;gap:12px">
      <h2>Veri</h2>
      <p class="muted" style="margin:0">Veriler bu bilgisayarda, Outlook'un eklenti deposunda tutulur (${Math.round(size / 1024)} KB · ${S.data.projects.length} proje · ${S.data.tasks.length} görev). Sunucuya gönderilmez. Düzenli yedek almanı öneririm; OneDrive eşitlemesi sonraki sürümde.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="exp">Yedek al (JSON)</button>
        <label class="btn" for="imp">Yedekten geri yükle</label><input type="file" id="imp" accept=".json,application/json" class="hidden">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line2);padding-top:12px">
        <button class="btn" id="sample">Örnek veri yükle</button>
        <button class="btn danger" id="wipe">Tüm verileri sil</button>
      </div>
    </section>
  </div>`;
  $('#ms').onclick = () => { S.upsert('people', { id: 'me', name: $('#mn').value.trim() || 'Ben', email: $('#me').value.trim() }); toast('Kaydedildi'); };
  $('#exp').onclick = () => download(`proje-yonetimi-yedek-${today()}.json`, S.exportJSON());
  $('#imp').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.tasks)) throw new Error();
      if (await ui.confirmBox('Mevcut verilerin yerine yedekteki veriler yüklensin mi?', 'Geri yükle')) { S.replaceAll(d); toast('Yedek geri yüklendi'); }
    } catch { toast('Dosya geçerli bir yedek değil'); }
  };
  $('#sample').onclick = async () => { if (await ui.confirmBox('Mevcut verilerin yerine örnek veriler yüklensin mi?', 'Yükle')) { S.loadSample(); toast('Örnek veri yüklendi'); go('dash'); } };
  $('#wipe').onclick = async () => { if (await ui.confirmBox('Tüm projeler, görevler ve kategoriler silinsin mi? Bu geri alınamaz (yedeğin yoksa).', 'Hepsini sil')) { S.resetAll(); toast('Veriler silindi'); } };
}

async function init() {
  await host.ready('dialog');
  window.addEventListener('hashchange', render);
  S.subscribe(render);
  render();
}
init();
