// Veri katmanı. Tüm veri tek bir JSON nesnesinde durur ve tarayıcının yerel deposuna yazılır.
// Yan panel ve proje penceresi aynı adresten çalıştığı için aynı veriyi görür; biri değiştirince diğeri yenilenir.
import { uid, today, addDays, diffDays, mondayOf, workdays } from './util.js';

const KEY = 'pm-addin-data-v1';
const listeners = new Set();
export const COLORS = ['#0F6CBD', '#BC4B09', '#107C10', '#8764B8', '#C239B3', '#038387', '#986F0B', '#616161'];
export const STATUS = { todo: 'Başlamadı', doing: 'Devam ediyor', waiting: 'Beklemede', done: 'Tamamlandı' };
export const PRIORITY = { low: 'Düşük', normal: 'Normal', high: 'Yüksek' };

function empty() {
  const is = uid(), oz = uid();
  return {
    version: 1,
    categories: [
      { id: is, name: 'İş', parentId: null, color: '#0F6CBD', order: 0 },
      { id: oz, name: 'Özel', parentId: null, color: '#BC4B09', order: 1 }
    ],
    projects: [],
    tasks: [],
    people: [{ id: 'me', name: 'Ben', email: '' }],
    rules: [],
    settings: { filter: { area: 'all', account: 'all' }, reportRecipients: '', lastProjectId: null, ganttScale: 'week' }
  };
}

export let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.warn('Veri okunamadı', e); }
  return empty();
}
function migrate(d) {
  const base = empty();
  for (const k of ['categories', 'projects', 'tasks', 'people', 'rules']) if (!Array.isArray(d[k])) d[k] = base[k];
  d.settings = { ...base.settings, ...(d.settings || {}) };
  d.settings.filter = { ...base.settings.filter, ...(d.settings.filter || {}) };
  if (!d.people.some((p) => p.id === 'me')) d.people.unshift({ id: 'me', name: 'Ben', email: '' });
  return sanitize(d);
}

// Yedekten geri yüklenen ya da elle değiştirilmiş veriye güvenme: kimlik, tarih, renk, sayı ve
// seçenek alanlarını beklenen biçime zorla. Metin alanları ekrana basılırken ayrıca esc() ile kaçırılır.
// (function bildirimi olarak yazıldı: modül yüklenirken load() bunlardan önce çalışıyor.)
function okId(v) { return typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null; }
function okDate(v, def) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : def; }
function okStr(v) { return v == null ? '' : String(v).slice(0, 2000); }
function sanitize(d) {
  const COLOR_RE = /^#[0-9a-f]{6}$/i;
  const fixObj = (o) => {
    if (!o || typeof o !== 'object') return null;
    o.id = okId(o.id) || uid();
    for (const k of ['parentId', 'projectId', 'categoryId', 'ownerId']) if (k in o) o[k] = okId(o[k]);
    for (const k of ['name', 'title', 'email', 'notes', 'account', 'value']) if (k in o) o[k] = okStr(o[k]);
    if ('color' in o) o.color = COLOR_RE.test(o.color || '') ? o.color : '#0F6CBD';
    for (const k of ['start', 'end']) if (k in o) o[k] = okDate(o[k], today());
    return o;
  };
  for (const k of ['categories', 'projects', 'tasks', 'people', 'rules']) d[k] = d[k].map(fixObj).filter(Boolean);
  for (const t of d.tasks) {
    t.progress = Math.max(0, Math.min(100, Math.round(Number(t.progress) || 0)));
    if (!(t.status in STATUS)) t.status = 'todo';
    if (!(t.priority in PRIORITY)) t.priority = 'normal';
    t.deps = Array.isArray(t.deps) ? t.deps.map(okId).filter(Boolean) : [];
    t.mails = Array.isArray(t.mails) ? t.mails.filter((m) => m && typeof m === 'object').map((m) => ({
      itemId: okStr(m.itemId), conversationId: okStr(m.conversationId), subject: okStr(m.subject),
      from: okStr(m.from), date: okDate(m.date, ''), account: okStr(m.account)
    })) : [];
    t.milestone = !!t.milestone;
  }
  for (const r of d.rules) if (r.type !== 'account' && r.type !== 'domain') r.type = 'domain';
  return d;
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
  listeners.forEach((fn) => fn());
}
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function replaceAll(next) { data = migrate(next); save(); }
export function exportJSON() { return JSON.stringify(data, null, 2); }

// Başka pencere (yan panel / proje penceresi) veriyi değiştirince yeniden oku.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) { data = load(); listeners.forEach((fn) => fn()); }
});

// ---------- Genel ekle / güncelle / sil ----------
export function upsert(coll, obj) {
  const list = data[coll];
  if (!obj.id) obj.id = uid();
  const i = list.findIndex((x) => x.id === obj.id);
  if (i >= 0) list[i] = { ...list[i], ...obj }; else list.push(obj);
  save();
  return list.find((x) => x.id === obj.id);
}
export function byId(coll, id) { return data[coll].find((x) => x.id === id) || null; }

// ---------- Kişiler ----------
export function setMe(name, email) {
  const me = byId('people', 'me');
  if (me && (me.name === 'Ben' || !me.email) && (name || email)) {
    me.name = name || me.name; me.email = email || me.email; save();
  }
}
export function personName(id) { return byId('people', id)?.name || ''; }
export function ensurePerson(name, email) {
  if (!name && !email) return null;
  const found = data.people.find((p) => email && p.email && p.email.toLowerCase() === email.toLowerCase());
  if (found) return found.id;
  return upsert('people', { name: name || email, email: email || '' }).id;
}
export function deletePerson(id) {
  if (id === 'me') return;
  data.tasks.forEach((t) => { if (t.ownerId === id) t.ownerId = null; });
  data.people = data.people.filter((p) => p.id !== id);
  save();
}

// ---------- Kategoriler ----------
export function catChildren(pid) {
  return data.categories.filter((c) => (c.parentId || null) === (pid || null)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, 'tr'));
}
export function catPath(id) {
  const parts = []; let c = byId('categories', id); let guard = 0;
  while (c && guard++ < 50) { parts.unshift(c.name); c = byId('categories', c.parentId); }
  return parts.join(' › ');
}
export function catFlat() { // ağaç sırasıyla düz liste + derinlik
  const out = [];
  const walk = (pid, depth) => catChildren(pid).forEach((c) => { out.push({ ...c, depth }); walk(c.id, depth + 1); });
  walk(null, 0);
  return out;
}
export function catDescendants(id) {
  const set = new Set([id]); let grew = true;
  while (grew) { grew = false; data.categories.forEach((c) => { if (c.parentId && set.has(c.parentId) && !set.has(c.id)) { set.add(c.id); grew = true; } }); }
  return set;
}
export function catRoot(id) {
  let c = byId('categories', id); let guard = 0;
  while (c && c.parentId && guard++ < 50) c = byId('categories', c.parentId);
  return c;
}
export function catColor(id) { return byId('categories', id)?.color || catRoot(id)?.color || '#616161'; }
export function deleteCategory(id) {
  const c = byId('categories', id); if (!c) return;
  const parent = c.parentId || null;
  data.categories.forEach((x) => { if (x.parentId === id) x.parentId = parent; });
  data.tasks.forEach((t) => { if (t.categoryId === id) t.categoryId = parent; });
  data.projects.forEach((p) => { if (p.categoryId === id) p.categoryId = parent; });
  data.rules = data.rules.filter((r) => r.categoryId !== id);
  data.categories = data.categories.filter((x) => x.id !== id);
  save();
}
export function setCategoryParent(id, parentId) {
  if (parentId && catDescendants(id).has(parentId)) return false; // kendi altına taşınamaz
  byId('categories', id).parentId = parentId || null; save(); return true;
}

// Görevin etkin kategorisi: kendi kategorisi yoksa projesininki.
export function taskCategory(t) {
  return t.categoryId || (t.projectId ? byId('projects', t.projectId)?.categoryId : null) || null;
}

// ---------- Hesap / alan adı kuralları ----------
export function suggestCategory(account, fromEmail) {
  const from = String(fromEmail || '').toLowerCase();
  const acc = String(account || '').toLowerCase();
  const domainRule = data.rules.find((r) => r.type === 'domain' && r.value && from.includes(r.value.toLowerCase()));
  if (domainRule) return { categoryId: domainRule.categoryId, why: `“${domainRule.value}” gönderen kuralından önerildi` };
  const accRule = data.rules.find((r) => r.type === 'account' && r.value && r.value.toLowerCase() === acc);
  if (accRule) return { categoryId: accRule.categoryId, why: 'Hesap kuralından önerildi' };
  return { categoryId: null, why: '' };
}

// ---------- Projeler ----------
export function activeProjects() { return data.projects.filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'tr')); }
export function deleteProject(id, keepTasks = true) {
  if (keepTasks) data.tasks.forEach((t) => { if (t.projectId === id) { t.projectId = null; t.deps = []; } });
  else { const ids = new Set(data.tasks.filter((t) => t.projectId === id).map((t) => t.id)); data.tasks = data.tasks.filter((t) => !ids.has(t.id)); }
  data.projects = data.projects.filter((p) => p.id !== id);
  save();
}
export function projectStats(p) {
  const ts = data.tasks.filter((t) => t.projectId === p.id);
  const leaves = ts.filter((t) => !hasChildren(t.id));
  let start = p.start, end = p.end;
  ts.forEach((t) => { if (t.start && (!start || t.start < start)) start = t.start; if (t.end && (!end || t.end > end)) end = t.end; });
  const progress = weightedProgress(leaves);
  const now = today();
  const overdue = leaves.filter((t) => t.status !== 'done' && t.end && t.end < now);
  const crit = criticalSet(p.id);
  let health = 'ok';
  if (progress < 100 && end && end < now) health = 'late';
  else if (overdue.some((t) => crit.has(t.id)) || overdue.length >= 2) health = 'risk';
  if (progress === 100 && leaves.length) health = 'done';
  return { start, end, progress, total: leaves.length, done: leaves.filter((t) => t.status === 'done').length, overdue: overdue.length, health };
}
export const HEALTH = { ok: 'Yolunda', risk: 'Riskli', late: 'Gecikmiş', done: 'Tamamlandı' };

// ---------- Görevler ----------
export function newTask(fields = {}) {
  const s = fields.start || today();
  return {
    id: uid(), title: '', projectId: null, parentId: null, categoryId: null, ownerId: 'me',
    start: s, end: fields.end || addDays(s, 2), priority: 'normal', status: 'todo', progress: 0,
    milestone: false, deps: [], notes: '', mails: [], account: '', order: Date.now(), createdAt: new Date().toISOString(),
    ...fields
  };
}
export function addTask(fields) { const t = newTask(fields); data.tasks.push(t); save(); return t; }
export function updateTask(id, patch) {
  const t = byId('tasks', id); if (!t) return null;
  Object.assign(t, patch);
  if (patch.status === 'done') t.progress = 100;
  else if (patch.progress === 100) t.status = 'done';
  else if (patch.progress > 0 && t.status === 'todo') t.status = 'doing';
  else if (patch.status && patch.status !== 'done' && t.progress === 100) t.progress = 90;
  if (t.end < t.start) t.end = t.start;
  // Proje değişince alt görevler de taşınır, eski projenin bağımlılıkları temizlenir.
  if ('projectId' in patch) {
    descendantsOf(id).forEach((c) => { c.projectId = t.projectId; });
    t.deps = (t.deps || []).filter((d) => byId('tasks', d)?.projectId === t.projectId && t.projectId);
  }
  if ('start' in patch || 'end' in patch) cascade(id);
  save();
  return t;
}
export function deleteTask(id) {
  const ids = new Set([id, ...descendantsOf(id).map((t) => t.id)]);
  data.tasks = data.tasks.filter((t) => !ids.has(t.id));
  data.tasks.forEach((t) => { t.deps = (t.deps || []).filter((d) => !ids.has(d)); });
  save();
}
export function hasChildren(id) { return data.tasks.some((t) => t.parentId === id); }
export function childrenOf(id) { return data.tasks.filter((t) => t.parentId === id).sort(byOrder); }
export function descendantsOf(id) {
  const out = []; const walk = (pid) => childrenOf(pid).forEach((c) => { out.push(c); walk(c.id); }); walk(id); return out;
}
function byOrder(a, b) { return (a.order ?? 0) - (b.order ?? 0) || (a.start || '').localeCompare(b.start || ''); }

// Özet görevin tarih ve ilerlemesi alt görevlerinden hesaplanır.
export function rollup(t) {
  const leaves = descendantsOf(t.id).filter((x) => !hasChildren(x.id));
  if (!leaves.length) return { start: t.start, end: t.end, progress: t.progress || 0, summary: false };
  return {
    start: leaves.reduce((m, x) => (x.start < m ? x.start : m), leaves[0].start),
    end: leaves.reduce((m, x) => (x.end > m ? x.end : m), leaves[0].end),
    progress: weightedProgress(leaves), summary: true
  };
}
function weightedProgress(leaves) {
  let w = 0, s = 0;
  leaves.forEach((t) => { const d = Math.max(1, diffDays(t.start, t.end) + 1); w += d; s += d * (t.status === 'done' ? 100 : t.progress || 0); });
  return w ? Math.round(s / w) : 0;
}

// Görevleri ağaç sırasıyla (derinlikle) döndürür. list içindeki üst görevi listede olmayanlar köke çıkar.
export function treeOrder(list) {
  const ids = new Set(list.map((t) => t.id));
  const out = [];
  const walk = (pid, depth) => list.filter((t) => (pid ? t.parentId === pid : !t.parentId || !ids.has(t.parentId))).sort(byOrder)
    .forEach((t) => { out.push({ task: t, depth }); walk(t.id, depth + 1); });
  walk(null, 0);
  return out;
}

// Önce gelenden sonra gelene bağımlılık (bitiş → başlangıç). Önceki görev kayarsa sonrakiler de kayar.
function cascade(id, guard = 0) {
  if (guard > 200) return;
  const t = byId('tasks', id);
  data.tasks.filter((s) => (s.deps || []).includes(id)).forEach((s) => {
    const minStart = addDays(t.end, 1);
    if (s.start < minStart) {
      const dur = diffDays(s.start, s.end);
      s.start = minStart; s.end = addDays(minStart, dur);
      cascade(s.id, guard + 1);
    }
  });
}

// Kritik yol: bolluğu (slack) sıfır olan görevler.
export function criticalSet(projectId) {
  const ts = data.tasks.filter((t) => t.projectId === projectId && !hasChildren(t.id));
  if (!ts.length) return new Set();
  const projEnd = ts.reduce((m, t) => (t.end > m ? t.end : m), ts[0].end);
  const lf = new Map();
  const latestFinish = (t, depth = 0) => {
    if (lf.has(t.id)) return lf.get(t.id);
    if (depth > 200) return projEnd;
    const succ = ts.filter((s) => (s.deps || []).includes(t.id));
    let v = projEnd;
    succ.forEach((s) => { const ls = addDays(latestFinish(s, depth + 1), -diffDays(s.start, s.end)); const cand = addDays(ls, -1); if (cand < v) v = cand; });
    lf.set(t.id, v);
    return v;
  };
  const set = new Set();
  ts.forEach((t) => { if (t.status !== 'done' && diffDays(t.end, latestFinish(t)) <= 0) set.add(t.id); });
  return set;
}

// ---------- Filtre (alan + hesap) ----------
export function passesFilter(t) {
  const f = data.settings.filter;
  if (f.area && f.area !== 'all') {
    const cat = taskCategory(t);
    if (!cat || !catDescendants(f.area).has(cat)) return false;
  }
  if (f.account && f.account !== 'all' && (t.account || '') !== f.account) return false;
  return true;
}
export function accounts() {
  return [...new Set(data.tasks.map((t) => t.account).filter(Boolean))].sort();
}

// ---------- Mail ilişkileri ----------
export function tasksForMail(mail) {
  if (!mail) return [];
  return data.tasks.filter((t) => (t.mails || []).some((m) => m.itemId === mail.itemId || (mail.conversationId && m.conversationId === mail.conversationId)));
}

// ---------- Kaynak yükü ----------
export function weekLoad(personId, weekStart = mondayOf(today())) {
  const weekEnd = addDays(weekStart, 4);
  let days = 0;
  data.tasks.forEach((t) => {
    if (t.ownerId !== personId || t.status === 'done' || hasChildren(t.id) || t.milestone) return;
    const s = t.start > weekStart ? t.start : weekStart;
    const e = t.end < weekEnd ? t.end : weekEnd;
    if (s <= e) days += workdays(s, e);
  });
  return Math.round((days / 5) * 100);
}

// ---------- Örnek veri ----------
export function loadSample() {
  const d = empty();
  const cat = (name, parent, color) => { const c = { id: uid(), name, parentId: parent, color, order: d.categories.length }; d.categories.push(c); return c.id; };
  const is = d.categories[0].id, oz = d.categories[1].id;
  const mus = cat('Müşteriler', is), forc = cat('Örnek A.Ş.', mus), diger = cat('Diğer müşteriler', mus);
  const vg = cat('Danışmanlık', is), web = cat('Web sitesi', vg); cat('İdari işler', is);
  const ev = cat('Ev', oz); cat('Resmi işler', oz); const egt = cat('Eğitim', oz); const grad = cat('Kurslar', egt);
  const P = (name, email) => { const p = { id: uid(), name, email }; d.people.push(p); return p.id; };
  const an = P('Ayşe Demir', 'ayse@ornek.com'), cn = P('Can Yılmaz', 'can@ornek.com'), ik = P('Elif Kaya', 'elif@ornek.com');
  const base = addDays(mondayOf(today()), -21);
  const pid = uid();
  d.projects.push({ id: pid, name: 'Portföy Oluşturma', categoryId: forc, color: '#0F6CBD', start: base, end: addDays(base, 52), archived: false });
  const T = (title, s, len, extra = {}) => { const t = newTask({ title, projectId: pid, categoryId: forc, start: addDays(base, s), end: addDays(base, s + len - 1), account: 'is@ornek.com', ...extra }); d.tasks.push(t); return t; };
  const g1 = T('Başlangıç ve kapsam', 0, 10, { ownerId: 'me', order: 1 });
  T('Kick-off toplantısı', 0, 2, { parentId: g1.id, status: 'done', progress: 100, order: 1 });
  const k = T('Kapsam dokümanı', 2, 8, { parentId: g1.id, status: 'done', progress: 100, order: 2 });
  const g2 = T('Analiz ve inceleme', 7, 21, { order: 2 });
  const a1 = T('Portföy taslağını incele', 10, 5, { parentId: g2.id, ownerId: an, status: 'done', progress: 100, deps: [k.id], order: 1,
    mails: [{ itemId: 'demo-1', conversationId: 'conv-vg', subject: 'Ynt: Pazar inceleme ve portföy oluşturma', from: 'Ayşe Demir', date: addDays(base, 9), account: 'is@ornek.com' }] });
  const a2 = T('Değerlendirme modeli', 15, 10, { parentId: g2.id, ownerId: cn, status: 'doing', progress: 60, deps: [a1.id], order: 2 });
  T('Paydaş görüşmeleri', 14, 10, { parentId: g2.id, ownerId: ik, status: 'doing', progress: 40, order: 3 });
  const m1 = T('Analiz onayı', 25, 1, { parentId: g2.id, milestone: true, deps: [a2.id], order: 4 });
  const g3 = T('Portföy oluşturma', 26, 26, { order: 3 });
  const b1 = T('Portföy yapısı', 26, 10, { parentId: g3.id, ownerId: an, deps: [m1.id], order: 1 });
  T('Raporlama şablonu', 31, 9, { parentId: g3.id, ownerId: 'me', order: 2 });
  const b3 = T('Sunum ve teslim', 36, 6, { parentId: g3.id, deps: [b1.id], order: 3 });
  T('Teslim', 42, 1, { parentId: g3.id, milestone: true, deps: [b3.id], order: 4 });
  // Proje dışı görevler
  d.tasks.push(newTask({ title: 'Örnek A.Ş. ile aylık mutabakat', categoryId: forc, start: addDays(today(), 3), end: addDays(today(), 7), account: 'is@ornek.com' }));
  d.tasks.push(newTask({ title: 'Web sitesi metinlerini gözden geçir', categoryId: web, start: today(), end: addDays(today(), 2), account: 'is@ornek.com' }));
  d.tasks.push(newTask({ title: 'Trafik cezasını öde', categoryId: ev, start: addDays(today(), -3), end: addDays(today(), -1), account: 'kisisel@gmail.com', priority: 'high' }));
  d.tasks.push(newTask({ title: 'Kurs ödevlerini incele', categoryId: grad, start: today(), end: addDays(today(), 4), account: 'kisisel@gmail.com' }));
  d.tasks.push(newTask({ title: 'Diğer müşteri teklifleri', categoryId: diger, start: addDays(today(), 1), end: addDays(today(), 5), account: 'is@ornek.com', ownerId: cn }));
  d.rules.push({ id: uid(), type: 'account', value: 'is@ornek.com', categoryId: is });
  d.rules.push({ id: uid(), type: 'domain', value: 'ornekas', categoryId: forc });
  d.rules.push({ id: uid(), type: 'account', value: 'kisisel@gmail.com', categoryId: oz });
  d.settings.lastProjectId = pid;
  const me = data.people.find((p) => p.id === 'me');
  if (me) d.people[0] = me;
  replaceAll(d);
}
export function resetAll() { replaceAll(empty()); }
