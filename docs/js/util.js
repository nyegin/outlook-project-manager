// Ortak yardımcılar: tarih, metin, DOM.
export const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const DAY = 86400000;

export function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

// Tarihler 'YYYY-MM-DD' metni olarak tutulur, yerel saat gece yarısı olarak yorumlanır.
export function toISO(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parse(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function today() { return toISO(new Date()); }
export function addDays(iso, n) { const d = parse(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / DAY); } // b - a
export function fmtDate(iso) {
  if (!iso) return '';
  const d = parse(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}
export function fmtShort(iso) {
  if (!iso) return '';
  const d = parse(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function mondayOf(iso) {
  const d = parse(iso); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return toISO(d);
}
export function isWeekend(iso) { const wd = parse(iso).getDay(); return wd === 0 || wd === 6; }
// İki tarih arasındaki (dahil) iş günü sayısı.
export function workdays(a, b) {
  let n = 0;
  for (let d = a; d <= b; d = addDays(d, 1)) if (!isWeekend(d)) n++;
  return n;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase('tr')).join('');
}
// "Ynt:", "RE:", "FW:" gibi önekleri atar.
export function cleanSubject(s) {
  return String(s || '').replace(/^\s*((ynt|re|fw|fwd|ilt|i̇lt|ileti|aw|wg)\s*:\s*)+/i, '').trim();
}

export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

export function download(name, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
