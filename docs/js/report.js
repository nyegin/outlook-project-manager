// Durum raporu: mail istemcilerinde düzgün görünen, satır içi stilli HTML üretir.
import * as S from './store.js';
import { esc, fmtDate, fmtShort, addDays, diffDays, mondayOf, today, MONTHS, parse } from './util.js';

const F = 'font-family:Segoe UI,Arial,sans-serif;';

export function periodRange(kind) {
  const now = today();
  if (kind === 'month') { const d = parse(now); const s = new Date(d.getFullYear(), d.getMonth(), 1); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; return { from: iso(s), to: iso(e), label: `${MONTHS[s.getMonth()]} ${s.getFullYear()}` }; }
  if (kind === 'lastweek') { const s = addDays(mondayOf(now), -7); return { from: s, to: addDays(s, 6), label: `${fmtShort(s)} – ${fmtShort(addDays(s, 6))}` }; }
  const s = mondayOf(now); return { from: s, to: addDays(s, 6), label: `${fmtShort(s)} – ${fmtShort(addDays(s, 6))}` };
}

// projectId boşsa: filtreye uyan tüm görevler (proje dışı dahil).
export function buildReport({ projectId, period, sections, intro }) {
  const { from, to, label } = periodRange(period);
  const proj = projectId ? S.byId('projects', projectId) : null;
  const all = (proj ? S.data.tasks.filter((t) => t.projectId === proj.id) : S.data.tasks.filter(S.passesFilter)).filter((t) => !S.hasChildren(t.id));
  const now = today();
  const doneIn = all.filter((t) => t.status === 'done' && t.end >= from && t.end <= to);
  const late = all.filter((t) => t.status !== 'done' && t.end < now);
  const crit = proj ? S.criticalSet(proj.id) : new Set();
  const risky = all.filter((t) => t.status !== 'done' && !late.includes(t) && crit.has(t.id) && t.end <= addDays(now, 7));
  const nextFrom = addDays(to, 1), nextTo = addDays(to, 7);
  const next = all.filter((t) => t.status !== 'done' && t.start <= nextTo && t.end >= nextFrom);
  const stats = proj ? S.projectStats(proj) : null;
  const title = proj ? proj.name : 'Görevlerim';
  const subject = `${title} · Durum raporu · ${label}`;

  const H = (txt) => `<h3 style="${F}font-size:15px;margin:18px 0 6px;color:#242424">${esc(txt)}</h3>`;
  const table = (list, cols) => !list.length ? `<p style="${F}font-size:13px;color:#616161;margin:0">Yok.</p>` :
    `<table cellpadding="6" style="${F}border-collapse:collapse;font-size:13px;width:100%"><tr>${cols.map((c) => `<th align="left" style="border-bottom:1px solid #E0E0E0;color:#616161">${c[0]}</th>`).join('')}</tr>
    ${list.map((t) => `<tr>${cols.map((c) => `<td style="border-bottom:1px solid #F0F0F0">${c[1](t)}</td>`).join('')}</tr>`).join('')}</table>`;
  const owner = (t) => esc(S.personName(t.ownerId) || '—');
  const where = (t) => esc(S.byId('projects', t.projectId)?.name || S.catPath(S.taskCategory(t)) || 'Proje dışı');
  const lateDays = (t) => `<span style="color:#8A3707;font-weight:600">${diffDays(t.end, now)} gün gecikme</span>`;

  let html = `<div style="${F}font-size:14px;color:#242424;max-width:760px">`;
  html += `<p style="margin:0 0 12px">${esc(intro || 'Merhaba,')}</p>`;
  if (sections.summary) {
    const health = stats ? S.HEALTH[stats.health] : (late.length ? 'Riskli' : 'Yolunda');
    const hc = health === 'Yolunda' || health === 'Tamamlandı' ? '#0E5C0E' : '#8A3707';
    const nextMs = (proj ? S.data.tasks.filter((t) => t.projectId === proj.id && t.milestone && t.status !== 'done') : []).sort((a, b) => a.start.localeCompare(b.start))[0];
    html += `<table cellpadding="10" style="${F}border-collapse:separate;border-spacing:6px 0;margin:0 -6px"><tr>
      <td style="background:#F5F5F5;border-radius:6px"><div style="font-size:11px;color:#616161;font-weight:600">GENEL DURUM</div><div style="font-size:17px;font-weight:600;color:${hc}">${health}</div></td>
      ${stats ? `<td style="background:#F5F5F5;border-radius:6px"><div style="font-size:11px;color:#616161;font-weight:600">İLERLEME</div><div style="font-size:17px;font-weight:600">%${stats.progress}</div></td>` : ''}
      <td style="background:#F5F5F5;border-radius:6px"><div style="font-size:11px;color:#616161;font-weight:600">TAMAMLANAN / TOPLAM</div><div style="font-size:17px;font-weight:600">${all.filter((t) => t.status === 'done').length} / ${all.length}</div></td>
      ${nextMs ? `<td style="background:#F5F5F5;border-radius:6px"><div style="font-size:11px;color:#616161;font-weight:600">SONRAKİ KİLOMETRE TAŞI</div><div style="font-size:17px;font-weight:600">${esc(nextMs.title)} · ${fmtShort(nextMs.start)}</div></td>` : ''}
    </tr></table>`;
    const sentence = `${proj ? `Proje %${stats.progress} seviyesinde.` : ''} Bu dönem ${doneIn.length} görev tamamlandı${late.length ? `, ${late.length} görev gecikmede` : ''}${risky.length ? `, ${risky.length} kritik görev risk altında` : ''}.`;
    html += `<p style="margin:12px 0 0">${esc(sentence.trim())}</p>`;
  }
  if (sections.done) html += H(`Bu dönem tamamlananlar (${label})`) + table(doneIn, [['Görev', (t) => esc(t.title)], [proj ? 'Sorumlu' : 'Proje / kategori', proj ? owner : where], ['Bitiş', (t) => fmtDate(t.end)]]);
  if (sections.late) html += H('Geciken ve riskli görevler') + table([...late, ...risky], [['Görev', (t) => esc(t.title)], ['Sorumlu', owner], ['Bitiş', (t) => fmtDate(t.end)], ['Durum', (t) => (late.includes(t) ? lateDays(t) : '<span style="color:#8A3707">Kritik yolda</span>') + ` · %${t.progress || 0}`]]);
  if (sections.next) html += H(`Gelecek dönem planı (${fmtShort(nextFrom)} – ${fmtShort(nextTo)})`) + table(next, [['Görev', (t) => esc(t.title)], ['Sorumlu', owner], ['Tarih', (t) => `${fmtShort(t.start)} – ${fmtShort(t.end)}`]]);
  if (sections.gantt && proj) html += H('Zaman çizelgesi') + ganttTable(proj);
  if (sections.load) {
    const people = S.data.people.map((p) => ({ p, v: S.weekLoad(p.id) })).filter((x) => x.v > 0);
    html += H('Bu hafta kaynak yükü') + (people.length ? `<table cellpadding="5" style="${F}font-size:13px;border-collapse:collapse">${people.map(({ p, v }) =>
      `<tr><td>${esc(p.name)}</td><td><div style="width:160px;height:8px;background:#F0F0F0"><div style="width:${Math.min(v, 100) * 1.6}px;height:8px;background:${v > 100 ? '#BC4B09' : '#0F6CBD'}"></div></div></td><td style="color:${v > 100 ? '#8A3707' : '#242424'};font-weight:600">%${v}</td></tr>`).join('')}</table>` : `<p style="${F}font-size:13px;color:#616161;margin:0">Bu hafta atanmış iş yok.</p>`);
  }
  html += '<p style="margin:18px 0 0">Saygılarımla</p></div>';
  return { subject, html, counts: { done: doneIn.length, late: late.length, next: next.length } };
}

// Mail içinde resim yerine tablo hücreleriyle çizilen basit Gantt (her hücre bir hafta).
function ganttTable(proj) {
  const rows = S.treeOrder(S.data.tasks.filter((t) => t.projectId === proj.id)).filter((r) => r.depth <= 1);
  if (!rows.length) return '';
  const rolls = rows.map(({ task }) => S.rollup(task));
  const min = rolls.reduce((m, r) => (r.start < m ? r.start : m), rolls[0].start);
  const max = rolls.reduce((m, r) => (r.end > m ? r.end : m), rolls[0].end);
  const s = mondayOf(min); const weeks = Math.min(20, Math.ceil((diffDays(s, max) + 1) / 7));
  const now = today();
  let h = `<table cellpadding="0" cellspacing="0" style="${F}font-size:11px;border-collapse:collapse"><tr><td style="padding:4px 8px"></td>`;
  for (let w = 0; w < weeks; w++) { const ws = addDays(s, w * 7); h += `<td style="padding:2px 3px;color:#616161;${now >= ws && now <= addDays(ws, 6) ? 'font-weight:700;color:#BC4B09' : ''}">${fmtShort(ws)}</td>`; }
  h += '</tr>';
  rows.forEach(({ task: t, depth }, i) => {
    const r = rolls[i];
    h += `<tr><td style="padding:4px 8px;white-space:nowrap;${depth ? 'padding-left:20px' : 'font-weight:600'}">${t.milestone ? '◆ ' : ''}${esc(t.title)}</td>`;
    for (let w = 0; w < weeks; w++) {
      const ws = addDays(s, w * 7), we = addDays(ws, 6);
      const on = r.start <= we && r.end >= ws;
      const color = r.summary ? '#424242' : t.milestone ? '#242424' : (t.status === 'done' ? '#107C10' : '#0F6CBD');
      h += `<td style="padding:3px 1px"><div style="width:34px;height:${r.summary ? 6 : 12}px;${on ? `background:${color};` : ''}${t.milestone && on ? 'width:12px;margin:auto;' : ''}"></div></td>`;
    }
    h += '</tr>';
  });
  return h + '</table>';
}

export function tasksCsv(list) {
  // = + - @ ile başlayan hücreler Excel'de formül sayılmasın diye başına ' eklenir.
  const q = (v) => {
    let s = String(v ?? '');
    if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ['Görev', 'Proje', 'Kategori', 'Üst görev', 'Sorumlu', 'Başlangıç', 'Bitiş', 'Durum', 'İlerleme', 'Öncelik', 'Hesap', 'Not'];
  const lines = list.map((t) => [t.title, S.byId('projects', t.projectId)?.name || 'Proje dışı', S.catPath(S.taskCategory(t)), S.byId('tasks', t.parentId)?.title || '',
    S.personName(t.ownerId), fmtDate(t.start), fmtDate(t.end), S.STATUS[t.status], (t.progress || 0) + '%', S.PRIORITY[t.priority], t.account, t.notes].map(q).join(';'));
  return '\ufeff' + [head.map(q).join(';'), ...lines].join('\r\n');
}
