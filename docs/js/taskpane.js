// Mail yan paneli: açık maili yeni göreve çevirir ya da mevcut bir göreve ekler.
import * as S from './store.js';
import * as host from './host.js';
import * as ui from './ui.js';
import { esc, fmtDate, today, addDays, cleanSubject, toast, $, $$ } from './util.js';

let mail = null;
let mode = 'new';
let picked = null;
let query = '';
let draft = null; // yeni görev formunun o anki değerleri (yeniden çizimde kaybolmasın)

async function init() {
  await host.ready('taskpane');
  if (host.inOutlook()) { const acc = host.account(); S.setMe(acc.name, acc.email); }
  $('#openWin').onclick = () => host.openWindow();
  $('#submit').onclick = submit;
  host.onItemChanged(() => loadMail());
  // Başka pencerede veri değişirse (ör. proje eklendi) formu yenile; kullanıcı yazarken dokunma.
  S.subscribe(() => { if (mail && $('#submit') && !$('#foot').classList.contains('hidden') && !$('#body').contains(document.activeElement)) { readDraft(); render(); } });
  await loadMail();
}

async function loadMail() {
  mail = await host.currentMail();
  draft = null; picked = null; query = '';
  const linked = S.tasksForMail(mail);
  mode = 'new';
  if (linked.length) picked = linked[0].id;
  render();
}

function mailCard() {
  const linked = S.tasksForMail(mail);
  const accLabel = mail.account ? `<span class="pill blue" title="${esc(mail.account)}">${esc(mail.account.split('@')[0])}</span>` : '';
  return `<div class="mailcard">
    <div style="display:flex;justify-content:space-between;gap:8px" class="small muted"><span>${esc(mail.from)} · ${fmtDate(mail.date)}</span>${accLabel}</div>
    <div style="font-size:14px;font-weight:600">${esc(mail.subject)}</div>
    <div class="small muted">${mail.attachments.length ? mail.attachments.length + ' ek: ' + esc(mail.attachments.join(', ')) + ' · ' : ''}${linked.length ? `Bu konuşmada ${linked.length} bağlı görev var` : 'Bağlı görev yok'}</div>
  </div>`;
}

function defaultDraft() {
  const sug = S.suggestCategory(mail.account, mail.fromEmail);
  const due = host.guessDue(mail.subject + ' ' + mail.body);
  const start = today();
  return {
    title: cleanSubject(mail.subject), projectId: S.data.settings.lastProjectId && S.byId('projects', S.data.settings.lastProjectId) ? S.data.settings.lastProjectId : '',
    categoryId: sug.categoryId || '', why: sug.why, parentId: '', ownerId: 'me', start, end: due && due >= start ? due : addDays(start, 2),
    dueGuessed: !!due, priority: 'normal', notes: '', linkMail: true, assignMail: false
  };
}

function readDraft() {
  if (mode !== 'new' || !$('#f-title')) return;
  const v = (id) => $('#' + id)?.value ?? '';
  Object.assign(draft, {
    title: v('f-title'), projectId: v('f-proj'), categoryId: v('f-cat'), parentId: v('f-parent'), ownerId: v('f-owner'),
    start: v('f-start'), end: v('f-end'), priority: v('f-pri'), notes: v('f-notes'),
    linkMail: $('#f-link')?.checked, assignMail: $('#f-assign')?.checked
  });
}

function render() {
  const body = $('#body');
  if (!mail) {
    body.innerHTML = `<div class="empty">Göreve çevirmek için bir mail seçin.</div>${recent()}`;
    $('#foot').classList.add('hidden');
    bindRecent();
    return;
  }
  if (!draft) draft = defaultDraft();
  body.innerHTML = `${mailCard()}
    <div class="seg full" role="group" aria-label="İşlem">
      <button data-mode="new" aria-pressed="${mode === 'new'}">Yeni görev</button>
      <button data-mode="existing" aria-pressed="${mode === 'existing'}">Mevcut göreve ekle</button>
    </div>
    ${mode === 'new' ? newForm() : existingForm()}`;
  $('#foot').classList.remove('hidden');
  $('#submit').textContent = mode === 'new' ? 'Görev oluştur' : 'Seçili göreve ekle';
  $$('[data-mode]').forEach((b) => { b.onclick = () => { readDraft(); mode = b.dataset.mode; render(); }; });
  if (mode === 'new') bindNew(); else bindExisting();
}

function newForm() {
  const d = draft;
  const sender = mail.fromEmail && !S.data.people.some((p) => p.email && p.email.toLowerCase() === mail.fromEmail.toLowerCase())
    ? `<option value="__sender">${esc(mail.from)} (gönderen, kişilere ekle)</option>` : '';
  return `
  <label class="f">Görev adı<input id="f-title" value="${esc(d.title)}"></label>
  <label class="f">Proje<select id="f-proj">${ui.projectOptions(d.projectId, { extra: '<option value="__new">+ Yeni proje…</option>' })}</select></label>
  <div id="newProjBox" class="hidden"><label class="f">Yeni proje adı<input id="f-newproj" placeholder="Örn. Web sitesi yenileme"></label></div>
  <label class="f">Kategori<select id="f-cat">${ui.catOptions(d.categoryId, { none: d.projectId ? 'Projenin kategorisi' : 'Kategori yok' })}</select>
    ${d.why ? `<span class="small muted" style="font-weight:400">${esc(d.why)}</span>` : ''}</label>
  <label class="f">Üst görev (isteğe bağlı)<select id="f-parent">${ui.parentOptions(d.projectId || null, d.parentId)}</select></label>
  <label class="f">Sorumlu<select id="f-owner">${ui.peopleOptions(d.ownerId).replace('</option>', '</option>' + sender)}</select></label>
  <div class="row2">
    <label class="f">Başlangıç<input type="date" id="f-start" value="${d.start}"></label>
    <label class="f">Bitiş<input type="date" id="f-end" value="${d.end}"></label>
  </div>
  ${d.dueGuessed ? '<div class="small muted" style="margin-top:-6px">Bitiş tarihi mailden önerildi</div>' : ''}
  <label class="f">Öncelik<select id="f-pri">${ui.optionsFrom(S.PRIORITY, d.priority)}</select></label>
  <label class="f">Not<textarea id="f-notes" rows="2">${esc(d.notes)}</textarea></label>
  <label class="check"><input type="checkbox" id="f-link" ${d.linkMail ? 'checked' : ''}>Mail bağlantısını göreve ekle${mail.attachments.length ? ' (ek adlarıyla)' : ''}</label>
  <label class="check"><input type="checkbox" id="f-assign" ${d.assignMail ? 'checked' : ''}>Sorumluya atama maili hazırla</label>`;
}

function bindNew() {
  const proj = $('#f-proj');
  proj.onchange = () => {
    const v = proj.value;
    $('#newProjBox').classList.toggle('hidden', v !== '__new');
    $('#f-parent').innerHTML = ui.parentOptions(v && v !== '__new' ? v : null, '');
    if (v === '__new') $('#f-newproj').focus();
  };
}

function candidates() {
  const q = query.trim().toLocaleLowerCase('tr');
  const linked = new Set(S.tasksForMail(mail).map((t) => t.id));
  const fromLc = (mail.from || '').toLocaleLowerCase('tr');
  const score = (t) => {
    let s = 0;
    if (linked.has(t.id)) s += 100;
    if ((t.mails || []).some((m) => (m.from || '').toLocaleLowerCase('tr') === fromLc)) s += 30;
    if (t.status !== 'done') s += 10;
    return s;
  };
  let list = S.data.tasks.filter((t) => !q || [t.title, S.byId('projects', t.projectId)?.name, S.catPath(S.taskCategory(t))].join(' ').toLocaleLowerCase('tr').includes(q));
  list = list.sort((a, b) => score(b) - score(a) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return list.slice(0, 30);
}

function existingForm() {
  const list = candidates();
  if (!list.some((t) => t.id === picked)) picked = list[0]?.id || null;
  const items = list.map((t) => {
    const p = S.byId('projects', t.projectId);
    const path = [p ? p.name : 'Proje dışı', S.catPath(S.taskCategory(t)), S.STATUS[t.status]].filter(Boolean).join(' · ');
    return `<button class="cand" role="radio" aria-checked="${t.id === picked}" data-pick="${t.id}"><b>${esc(t.title)}</b><span>${esc(path)}</span></button>`;
  }).join('');
  return `
  <label class="f">Görev ara<input id="f-q" value="${esc(query)}" placeholder="Görev adı, proje veya kategori"></label>
  <div class="small muted" style="font-weight:600">${query ? 'ARAMA SONUÇLARI' : 'ÖNERİLEN · AYNI KONUŞMA VE GÖNDEREN ÖNCE'}</div>
  <div class="cands" role="radiogroup" aria-label="Görev seç">${items || '<div class="empty">Görev bulunamadı.</div>'}</div>
  <label class="f">Görevin durumunu güncelle<select id="e-status"><option value="">Değiştirme</option>${ui.optionsFrom(S.STATUS, '')}</select></label>
  <label class="f">Göreve not<textarea id="e-note" rows="2" placeholder="İsteğe bağlı"></textarea></label>
  <label class="check"><input type="checkbox" id="e-link" checked>Maili görevin yazışma geçmişine ekle</label>
  <label class="check"><input type="checkbox" id="e-sub">Alt görev olarak ekle (mail konusu başlık olur)</label>`;
}

function bindExisting() {
  const q = $('#f-q');
  q.oninput = () => { query = q.value; const pos = q.selectionStart; render(); const nq = $('#f-q'); nq.focus(); nq.setSelectionRange(pos, pos); };
  $$('[data-pick]').forEach((b) => { b.onclick = () => { picked = b.dataset.pick; $$('[data-pick]').forEach((x) => x.setAttribute('aria-checked', x.dataset.pick === picked)); }; });
}

function mailRef() {
  return { itemId: mail.itemId, conversationId: mail.conversationId, subject: mail.subject, from: mail.from, fromEmail: mail.fromEmail, date: mail.date, account: mail.account, attachments: mail.attachments };
}

function submit() {
  if (!mail) return;
  if (mode === 'new') return submitNew();
  return submitExisting();
}

function submitNew() {
  readDraft();
  const d = draft;
  if (!d.title.trim()) { $('#f-title').focus(); return; }
  let projectId = d.projectId || null;
  if (projectId === '__new') {
    const name = $('#f-newproj').value.trim();
    if (!name) { $('#f-newproj').focus(); return; }
    projectId = S.upsert('projects', { name, categoryId: d.categoryId || null, start: d.start, end: d.end, color: S.COLORS[S.data.projects.length % S.COLORS.length], archived: false }).id;
  }
  let ownerId = d.ownerId || null;
  if (ownerId === '__sender') ownerId = S.ensurePerson(mail.from, mail.fromEmail);
  const t = S.addTask({
    title: d.title.trim(), projectId, parentId: d.parentId || null, categoryId: d.categoryId || null, ownerId,
    start: d.start || today(), end: d.end || d.start || today(), priority: d.priority, notes: d.notes,
    account: mail.account, mails: d.linkMail ? [mailRef()] : []
  });
  if (projectId) { S.data.settings.lastProjectId = projectId; S.save(); }
  if (d.assignMail && ownerId) assignmentMail(t);
  toast('Görev oluşturuldu');
  draft = null;
  showDone(t, 'Görev oluşturuldu');
}

function submitExisting() {
  const t = S.byId('tasks', picked);
  if (!t) { toast('Önce bir görev seçin'); return; }
  const status = $('#e-status').value;
  const note = $('#e-note').value.trim();
  const asSub = $('#e-sub').checked;
  const link = $('#e-link').checked;
  let target = t;
  if (asSub) {
    target = S.addTask({
      title: cleanSubject(mail.subject), projectId: t.projectId, parentId: t.id, categoryId: t.categoryId, ownerId: t.ownerId,
      start: today(), end: addDays(today(), 2), account: mail.account, mails: link ? [mailRef()] : []
    });
  } else {
    const patch = {};
    if (link && !(t.mails || []).some((m) => m.itemId === mail.itemId)) patch.mails = [...(t.mails || []), mailRef()];
    if (note) patch.notes = (t.notes ? t.notes + '\n' : '') + `${fmtDate(today())}: ${note}`;
    if (status) patch.status = status;
    S.updateTask(t.id, patch);
  }
  if (asSub && (status || note)) S.updateTask(target.id, { ...(status ? { status } : {}), ...(note ? { notes: note } : {}) });
  showDone(target, asSub ? 'Alt görev eklendi' : 'Mail göreve eklendi');
}

function assignmentMail(t) {
  const p = S.byId('people', t.ownerId);
  if (!p || !p.email || p.id === 'me') return;
  const proj = S.byId('projects', t.projectId);
  host.newMessage({
    to: [p.email], subject: `Görev ataması: ${t.title}`,
    html: `<p>Merhaba ${esc(p.name.split(' ')[0])},</p><p>Aşağıdaki görevi sana atadım:</p>
      <table cellpadding="6" style="border-collapse:collapse;font:14px Segoe UI,Arial"><tr><td><b>Görev</b></td><td>${esc(t.title)}</td></tr>
      ${proj ? `<tr><td><b>Proje</b></td><td>${esc(proj.name)}</td></tr>` : ''}
      <tr><td><b>Tarih</b></td><td>${fmtDate(t.start)} – ${fmtDate(t.end)}</td></tr>
      <tr><td><b>Öncelik</b></td><td>${esc(S.PRIORITY[t.priority])}</td></tr></table>${t.notes ? `<p>${esc(t.notes)}</p>` : ''}<p>Teşekkürler.</p>`
  });
}

function showDone(t, msg) {
  const p = S.byId('projects', t.projectId);
  $('#foot').classList.add('hidden');
  $('#body').innerHTML = `${mailCard()}
    <div class="card" style="display:flex;flex-direction:column;gap:6px">
      <span class="pill green" style="align-self:flex-start">${esc(msg)}</span>
      <b style="font-size:15px">${esc(t.title)}</b>
      <span class="muted">${esc(p ? p.name : 'Proje dışı')}${S.taskCategory(t) ? ' · ' + esc(S.catPath(S.taskCategory(t))) : ''}</span>
      <span class="muted">${fmtDate(t.start)} – ${fmtDate(t.end)} · ${esc(S.personName(t.ownerId) || 'Atanmadı')}</span>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn primary" id="again">Bu mail için başka işlem</button>
      <button class="btn" id="win">Proje penceresinde aç</button>
    </div>`;
  $('#again').onclick = () => { mode = 'new'; draft = null; render(); };
  $('#win').onclick = () => host.openWindow(t.projectId ? 'gantt/' + t.projectId : 'tasks');
}

function recent() {
  const list = S.data.tasks.filter((t) => t.status !== 'done').sort((a, b) => (a.end || '').localeCompare(b.end || '')).slice(0, 6);
  if (!list.length) return '';
  return `<div class="card"><h3 style="margin-bottom:6px">Yaklaşan görevler</h3><div class="mini-list">${list.map((t) =>
    `<div class="it" data-t="${t.id}"><span class="t">${esc(t.title)}</span><span class="muted ${t.end < today() ? 'late' : ''}">${fmtDate(t.end)}</span></div>`).join('')}</div></div>`;
}
function bindRecent() { $$('[data-t]').forEach((el) => { el.onclick = () => host.openWindow('tasks'); }); }

init();
