// Outlook (Office.js) ile konuşan katman. Outlook dışında (normal tarayıcıda) örnek bir mail ile çalışır,
// böylece eklenti Outlook'a yüklenmeden de denenebilir.
import { addDays, today, esc } from './util.js';

let mode = 'browser'; // 'outlook' | 'dialog' | 'classic' | 'browser'
let dialog = null;

// Klasik Outlook eklentisi arayüzü WebView2 içinde açar ve "pm" adlı bir köprü verir.
const pm = window.chrome && window.chrome.webview && window.chrome.webview.hostObjects ? window.chrome.webview.hostObjects.pm : null;
let classicAccount = { email: '', name: '' };

export function ready(role = 'taskpane') {
  if (pm) {
    mode = 'classic';
    return pm.GetAccount().then((s) => { try { classicAccount = JSON.parse(s); } catch { /* boş kalır */ } return mode; }, () => mode);
  }
  return new Promise((resolve) => {
    const done = (info) => {
      if (role === 'dialog' && window.Office && Office.context && Office.context.ui && Office.context.ui.messageParent && isInOffice()) mode = 'dialog';
      else if (info && info.host === (window.Office && Office.HostType && Office.HostType.Outlook)) mode = 'outlook';
      resolve(mode);
    };
    if (!window.Office || !Office.onReady) return done(null);
    const timer = setTimeout(() => done(null), 3000);
    Office.onReady((info) => { clearTimeout(timer); done(info); });
  });
}
function isInOffice() {
  try { return !!(window.Office && Office.context && Office.context.diagnostics); } catch { return false; }
}
// "Outlook içinde mi": web eklentisi ya da klasik Outlook eklentisi.
export const inOutlook = () => mode === 'outlook' || mode === 'classic';
export const inDialog = () => mode === 'dialog';
export const hostMode = () => mode;

export function account() {
  if (mode === 'classic') return classicAccount;
  if (mode === 'outlook') {
    const p = Office.context.mailbox.userProfile;
    return { email: realAddress(p.emailAddress || '', p.displayName || ''), name: p.displayName || '' };
  }
  return { email: 'is@ornek.com', name: 'Deneme Kullanıcısı' };
}

// Outlook.com (kişisel Microsoft hesabı) gerçek adres yerine "outlook_DF4A...@outlook.com" gibi
// iç bir takma ad döndürebiliyor. Bu durumda açık mailin alıcılarından gerçek adresi bulup saklıyoruz.
const ALIAS_KEY = 'pm-addin-alias-v1';
function realAddress(email, displayName) {
  if (!/^outlook_[0-9a-f]+(@|$)/i.test(email)) return email;
  let map = {};
  try { map = JSON.parse(localStorage.getItem(ALIAS_KEY) || '{}'); } catch { /* bozuk kayıt */ }
  const item = Office.context.mailbox.item;
  const recips = item ? [...(item.to || []), ...(item.cc || [])].filter((r) => r && r.emailAddress) : [];
  const personal = /@(outlook|hotmail|live|msn)\.[a-z.]+$/i;
  const found =
    recips.find((r) => displayName && r.displayName && r.displayName.toLocaleLowerCase('tr') === displayName.toLocaleLowerCase('tr') && personal.test(r.emailAddress)) ||
    (recips.filter((r) => personal.test(r.emailAddress)).length === 1 ? recips.find((r) => personal.test(r.emailAddress)) : null);
  if (found) {
    const addr = found.emailAddress.toLowerCase();
    if (map[email] !== addr) { map[email] = addr; try { localStorage.setItem(ALIAS_KEY, JSON.stringify(map)); } catch { /* yer yok */ } }
    return addr;
  }
  return map[email] || email;
}

// Açık mailin bilgileri. Mail seçili değilse null.
export async function currentMail() {
  if (mode === 'classic') {
    const s = await pm.GetMail();
    if (!s) return null;
    try { return JSON.parse(s); } catch { return null; }
  }
  if (mode !== 'outlook') {
    return {
      itemId: 'demo-' + today(), conversationId: 'conv-vg', subject: 'Ynt: Pazar inceleme ve portföy oluşturma',
      from: 'Ayşe Demir', fromEmail: 'ayse@ornekas.com', date: today(), account: account().email,
      attachments: ['portfoy_taslak.xlsx'],
      body: `Merhaba, portföy taslağını ekte gönderiyorum. ${addDays(today(), 7).split('-').reverse().join('.')} tarihine kadar geri bildirim verebilir misiniz?`
    };
  }
  const item = Office.context.mailbox.item;
  if (!item || !item.itemId) return null;
  const body = await new Promise((res) => {
    try { item.body.getAsync(Office.CoercionType.Text, (r) => res(r.status === 'succeeded' ? r.value : '')); } catch { res(''); }
  });
  const created = item.dateTimeCreated ? new Date(item.dateTimeCreated) : new Date();
  return {
    itemId: item.itemId,
    conversationId: item.conversationId || '',
    subject: item.subject || '(Konu yok)',
    from: item.from?.displayName || item.from?.emailAddress || '',
    fromEmail: item.from?.emailAddress || '',
    date: `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`,
    account: account().email,
    attachments: (item.attachments || []).filter((a) => !a.isInline).map((a) => a.name),
    body: (body || '').slice(0, 4000)
  };
}

// Yan panel sabitlenmişken başka maile geçilince çağrılır.
export function onItemChanged(fn) {
  if (mode === 'classic') { window.addEventListener('pm-item-changed', () => fn()); return; }
  if (mode !== 'outlook') return;
  try { Office.context.mailbox.addHandlerAsync(Office.EventType.ItemChanged, () => fn()); } catch (e) { console.warn(e); }
}

// Maildeki tarihlerden son tarih tahmini: "05.12.2026", "5/12/2026", "5 Aralık", sonra göreli ifadeler.
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
export function guessDue(text) {
  const t = String(text || '').toLocaleLowerCase('tr');
  const now = today();
  let m = t.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const iso = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    if (iso >= now && Number(m[2]) <= 12) return iso;
  }
  m = t.match(/\b(\d{1,2})\s+(ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)/);
  if (m) {
    const y = new Date().getFullYear();
    let iso = `${y}-${String(AYLAR.indexOf(m[2]) + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    if (iso < now) iso = `${y + 1}${iso.slice(4)}`;
    return iso;
  }
  return guessRelative(t, now);
}

// Göreli ifadeler: "cuma", "cumaya kadar", "haftaya salı", "yarın", "3 gün içinde", "ay sonu".
// JS'deki \b Türkçe harfleri (ı, ş, ç...) tanımadığı için kelime sınırını harf sınıfıyla kuruyoruz.
const GUNLER = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi']; // getDay() sırası
const W = (s) => new RegExp(`(?<!\\p{L})(?:${s})`, 'u');
function guessRelative(t, now) {
  const dow = new Date(`${now}T12:00:00`).getDay();
  const nextDow = (target, extraWeek) => {
    let diff = (target - dow + 7) % 7;
    if (extraWeek) diff += 7;
    return addDays(now, diff);
  };
  if (W('öbür gün|ertesi gün').test(t)) return addDays(now, 2);
  if (W('yarın').test(t)) return addDays(now, 1);
  if (W('bugün|gün sonuna|akşama kadar').test(t)) return now;
  let m = t.match(W('(\\d{1,2})\\s*(gün|hafta)\\s*(içinde|içerisinde|sonra)'));
  if (m) return addDays(now, Number(m[1]) * (m[2] === 'hafta' ? 7 : 1));
  if (W('ay sonu').test(t)) { const d = new Date(`${now}T12:00:00`); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0); return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`; }
  // Gün adı: uzun adlar önce denenir ki "cumartesi" "cuma", "pazartesi" "pazar" sanılmasın.
  m = t.match(W('(haftaya|gelecek hafta|önümüzdeki hafta)?\\s*(pazartesi|cumartesi|çarşamba|perşembe|salı|cuma|pazar)(?:ya|ye|yı|yi|nın|nin|dan|den|a|e|ı|i)?(?!\\p{L})'));
  if (m) return nextDow(GUNLER.indexOf(m[2]), !!m[1]);
  if (W('hafta sonu|haftasonu').test(t)) return nextDow(6, false);
  if (W('bu hafta').test(t)) return nextDow(5, false);
  if (W('gelecek hafta|haftaya|önümüzdeki hafta').test(t)) return addDays(now, 7);
  return null;
}
export const _test = { guessRelative };

// Maili Outlook'ta aç.
export function openMail(itemId) {
  if (mode === 'classic') { pm.OpenMail(itemId); return true; }
  if (mode === 'outlook') { try { Office.context.mailbox.displayMessageForm(itemId); } catch (e) { console.warn(e); } return true; }
  if (mode === 'dialog') { Office.context.ui.messageParent(JSON.stringify({ type: 'openMail', itemId })); return true; }
  return false;
}

// Yeni mail penceresi aç (gönderilmez; kullanıcı kontrol edip gönderir).
export function newMessage({ to = [], subject = '', html = '' }) {
  if (mode === 'classic') { pm.NewMessage(to.join('; '), subject, html); return 'outlook'; }
  if (mode === 'outlook') {
    Office.context.mailbox.displayNewMessageForm({ toRecipients: to, subject, htmlBody: html });
    return 'outlook';
  }
  if (mode === 'dialog') {
    Office.context.ui.messageParent(JSON.stringify({ type: 'newMessage', to, subject, html }));
    return 'outlook';
  }
  // Tarayıcıda: önizlemeyi yeni sekmede göster.
  const w = window.open('', '_blank');
  // html bizim ürettiğimiz, içindeki kullanıcı metinleri esc() ile kaçırılmış rapor gövdesidir.
  if (w) { w.document.write(`<title>${esc(subject)}</title><p style="font:13px Segoe UI;color:#616161">Kime: ${esc(to.join('; '))}<br>Konu: ${esc(subject)}</p><hr>${html}`); w.document.close(); }
  return 'preview';
}

// Proje penceresini aç. Outlook'ta büyük bir iletişim kutusu olarak, tarayıcıda yeni sekmede.
export function openWindow(view = '') {
  if (mode === 'classic') { pm.OpenWindow(view || ''); return; }
  const url = new URL('app.html' + (view ? '#' + view : ''), location.href).href;
  if (mode !== 'outlook') { window.open(url, '_blank'); return; }
  Office.context.ui.displayDialogAsync(url, { height: 92, width: 92, displayInIframe: false }, (r) => {
    if (r.status !== 'succeeded') { console.warn(r.error); return; }
    dialog = r.value;
    dialog.addEventHandler(Office.EventType.DialogMessageReceived, (arg) => {
      let msg; try { msg = JSON.parse(arg.message); } catch { return; }
      if (msg.type === 'newMessage') Office.context.mailbox.displayNewMessageForm({ toRecipients: msg.to, subject: msg.subject, htmlBody: msg.html });
      if (msg.type === 'openMail') Office.context.mailbox.displayMessageForm(msg.itemId);
      if (msg.type === 'close') dialog.close();
    });
    dialog.addEventHandler(Office.EventType.DialogEventReceived, () => { dialog = null; });
  });
}
