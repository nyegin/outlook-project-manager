// Ortak arayüz parçaları: seçim listeleri, pencere (modal), görev ve proje düzenleme formları.
import * as S from './store.js';
import { esc, fmtDate, addDays, today, $ } from './util.js';
import * as host from './host.js';

export const X_ICON = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';

export function catOptions(selected, { none = 'Kategori yok' } = {}) {
  return `<option value="">${esc(none)}</option>` + S.catFlat().map((c) =>
    `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(S.catPath(c.id))}</option>`).join('');
}
export function projectOptions(selected, { none = 'Proje yok (bağımsız görev)', extra = '' } = {}) {
  return `<option value="">${esc(none)}</option>` + S.activeProjects().map((p) =>
    `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + extra;
}
export function peopleOptions(selected, { none = 'Atanmadı' } = {}) {
  return `<option value="">${esc(none)}</option>` + S.data.people.map((p) =>
    `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}${p.id === 'me' ? ' (ben)' : ''}</option>`).join('');
}
export function parentOptions(projectId, selected, excludeId) {
  const excluded = excludeId ? new Set([excludeId, ...S.descendantsOf(excludeId).map((t) => t.id)]) : new Set();
  const list = S.data.tasks.filter((t) => (t.projectId || null) === (projectId || null) && !t.milestone && !excluded.has(t.id));
  return '<option value="">Yok</option>' + S.treeOrder(list).map(({ task, depth }) =>
    `<option value="${task.id}" ${task.id === selected ? 'selected' : ''}>${'\u00a0\u00a0\u00a0'.repeat(depth)}${esc(task.title)}</option>`).join('');
}
export function optionsFrom(obj, selected) {
  return Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${esc(v)}</option>`).join('');
}

// Basit modal. body: HTML; buttons: [{label, kind, onClick(close) }]
export function modal(title, body, buttons = []) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header><h2>${esc(title)}</h2><button class="icon-btn" data-x aria-label="Kapat">${X_ICON}</button></header>
    <div class="body">${body}</div><footer></footer></div>`;
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  $('[data-x]', back).onclick = close;
  const foot = $('footer', back);
  buttons.forEach((b) => {
    if (b.spacer) { const s = document.createElement('span'); s.className = 'spacer'; foot.appendChild(s); return; }
    const btn = document.createElement('button');
    btn.className = 'btn ' + (b.kind || ''); btn.textContent = b.label;
    btn.onclick = () => b.onClick(close, back);
    foot.appendChild(btn);
  });
  document.body.appendChild(back);
  const first = back.querySelector('input, select, textarea'); if (first) first.focus();
  return { el: back, close };
}

export function confirmBox(text, okLabel = 'Sil') {
  return new Promise((res) => {
    modal('Emin misiniz?', `<p style="margin:0">${esc(text)}</p>`, [
      { label: 'Vazgeç', onClick: (c) => { c(); res(false); } },
      { label: okLabel, kind: 'primary', onClick: (c) => { c(); res(true); } }
    ]);
  });
}

// Görev düzenleme penceresi (proje penceresinde kullanılır).
export function taskModal(task, { isNew = false } = {}) {
  const t = task;
  const sameProject = (pid) => S.data.tasks.filter((x) => pid && x.projectId === pid && x.id !== t.id && !S.hasChildren(x.id));
  const depsHtml = (pid) => {
    const list = sameProject(pid);
    if (!list.length) return '<span class="muted">Bu projede bağlanabilecek görev yok.</span>';
    return list.map((x) => `<label class="check"><input type="checkbox" name="dep" value="${x.id}" ${(t.deps || []).includes(x.id) ? 'checked' : ''}>${esc(x.title)} <span class="muted">· ${fmtDate(x.end)}</span></label>`).join('');
  };
  const mails = (t.mails || []).map((m, i) => `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:13px;border-top:1px solid var(--line2);padding:6px 0">
    <span><b>${esc(m.subject)}</b><br><span class="muted">${esc(m.from)} · ${fmtDate(m.date)}${m.account ? ' · ' + esc(m.account) : ''}${m.attachments?.length ? ' · ' + m.attachments.length + ' ek' : ''}</span></span>
    <button class="btn sm" data-open-mail="${i}">Maili aç</button></div>`).join('');
  const summary = S.hasChildren(t.id);
  const body = `
    <label class="f">Görev adı<input name="title" value="${esc(t.title)}" required></label>
    <div class="row2">
      <label class="f">Proje<select name="projectId">${projectOptions(t.projectId)}</select></label>
      <label class="f">Üst görev<select name="parentId">${parentOptions(t.projectId, t.parentId, t.id)}</select></label>
    </div>
    <div class="row2">
      <label class="f">Kategori<select name="categoryId">${catOptions(t.categoryId, { none: t.projectId ? 'Projenin kategorisi' : 'Kategori yok' })}</select></label>
      <label class="f">Sorumlu<select name="ownerId">${peopleOptions(t.ownerId)}</select></label>
    </div>
    ${summary ? '<p class="muted" style="margin:0">Bu bir özet görev: tarihleri ve ilerlemesi alt görevlerinden hesaplanır.</p>' : `
    <div class="row2">
      <label class="f">Başlangıç<input type="date" name="start" value="${t.start}"></label>
      <label class="f">Bitiş<input type="date" name="end" value="${t.end}"></label>
    </div>`}
    <div class="row2">
      <label class="f">Durum<select name="status">${optionsFrom(S.STATUS, t.status)}</select></label>
      <label class="f">Öncelik<select name="priority">${optionsFrom(S.PRIORITY, t.priority)}</select></label>
    </div>
    ${summary ? '' : `<label class="f">İlerleme: <span data-pv>%${t.progress || 0}</span><input type="range" name="progress" min="0" max="100" step="5" value="${t.progress || 0}"></label>
    <label class="check"><input type="checkbox" name="milestone" ${t.milestone ? 'checked' : ''}>Kilometre taşı</label>
    <div class="f" style="font-size:13px;font-weight:600;color:var(--text2)">Önce bitmesi gerekenler (bağımlılık)<div class="deps-box" data-deps>${depsHtml(t.projectId)}</div></div>`}
    <label class="f">Not<textarea name="notes" rows="3">${esc(t.notes)}</textarea></label>
    ${mails ? `<div><div style="font-size:13px;font-weight:600;color:var(--text2)">Bağlı mailler</div>${mails}</div>` : ''}`;
  const m = modal(isNew ? 'Yeni görev' : 'Görevi düzenle', body, [
    ...(isNew ? [] : [{ label: 'Sil', kind: 'danger', onClick: async (close) => { if (await confirmBox('Görev ve alt görevleri silinsin mi?')) { S.deleteTask(t.id); close(); } } }]),
    { spacer: true },
    { label: 'Vazgeç', onClick: (c) => c() },
    { label: isNew ? 'Oluştur' : 'Kaydet', kind: 'primary', onClick: (close, el) => {
      const f = (n) => el.querySelector(`[name=${n}]`);
      const title = f('title').value.trim(); if (!title) { f('title').focus(); return; }
      const patch = {
        title, projectId: f('projectId').value || null, parentId: f('parentId').value || null,
        categoryId: f('categoryId').value || null, ownerId: f('ownerId').value || null,
        status: f('status').value, priority: f('priority').value, notes: f('notes').value
      };
      if (!summary) {
        patch.start = f('start').value || today(); patch.end = f('end').value || patch.start;
        patch.progress = Number(f('progress').value); patch.milestone = f('milestone').checked;
        if (patch.milestone) patch.end = patch.start;
        patch.deps = Array.from(el.querySelectorAll('[name=dep]:checked')).map((x) => x.value);
      }
      if (patch.parentId && S.byId('tasks', patch.parentId)?.projectId !== patch.projectId) patch.parentId = null;
      if (isNew) { S.data.tasks.push({ ...t }); }
      S.updateTask(t.id, patch);
      close();
    } }
  ]);
  const el = m.el;
  const rng = el.querySelector('[name=progress]'); if (rng) rng.oninput = () => { el.querySelector('[data-pv]').textContent = '%' + rng.value; };
  el.querySelector('[name=projectId]').onchange = (e) => {
    const pid = e.target.value || null;
    el.querySelector('[name=parentId]').innerHTML = parentOptions(pid, null, t.id);
    const d = el.querySelector('[data-deps]'); if (d) { t.deps = []; d.innerHTML = depsHtml(pid); }
  };
  el.querySelectorAll('[data-open-mail]').forEach((b) => { b.onclick = () => {
    const mail = t.mails[Number(b.dataset.openMail)];
    if (!host.openMail(mail.itemId)) alert('Mail yalnızca Outlook içinde açılabilir.');
  }; });
  return m;
}

export function projectModal(p, { isNew = false } = {}) {
  const body = `
    <label class="f">Proje adı<input name="name" value="${esc(p.name || '')}" required></label>
    <label class="f">Kategori<select name="categoryId">${catOptions(p.categoryId)}</select></label>
    <div class="row2">
      <label class="f">Başlangıç<input type="date" name="start" value="${p.start || today()}"></label>
      <label class="f">Planlanan bitiş<input type="date" name="end" value="${p.end || addDays(today(), 30)}"></label>
    </div>
    <label class="f">Renk<input type="color" name="color" value="${p.color || '#0F6CBD'}"></label>
    ${isNew ? '' : `<label class="check"><input type="checkbox" name="archived" ${p.archived ? 'checked' : ''}>Arşivlendi</label>`}`;
  return modal(isNew ? 'Yeni proje' : 'Projeyi düzenle', body, [
    ...(isNew ? [] : [{ label: 'Sil', kind: 'danger', onClick: async (close) => {
      if (await confirmBox('Proje silinsin mi? Görevleri silinmez, proje dışı görev olarak kalır.')) { S.deleteProject(p.id, true); close(); }
    } }]),
    { spacer: true },
    { label: 'Vazgeç', onClick: (c) => c() },
    { label: isNew ? 'Oluştur' : 'Kaydet', kind: 'primary', onClick: (close, el) => {
      const f = (n) => el.querySelector(`[name=${n}]`);
      const name = f('name').value.trim(); if (!name) { f('name').focus(); return; }
      const saved = S.upsert('projects', { ...p, name, categoryId: f('categoryId').value || null, start: f('start').value, end: f('end').value, color: f('color').value, archived: isNew ? false : f('archived').checked });
      if (isNew) { S.data.settings.lastProjectId = saved.id; S.save(); }
      close();
    } }
  ]);
}
