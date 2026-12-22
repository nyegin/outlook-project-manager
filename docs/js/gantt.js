// Gantt şeması: sürükle-bırak tarih/süre, alt görevler, kilometre taşları, bağımlılık okları, kritik yol, bugün çizgisi.
import * as S from './store.js';
import { esc, addDays, diffDays, mondayOf, today, parse, toISO, MONTHS, isWeekend, initials } from './util.js';

const PX = { day: 30, week: 14, month: 4 };
const ROW = 36;
const LEFT = 340;

export function renderGantt(el, projectId, scale, { onEdit }) {
  const tasks = S.data.tasks.filter((t) => t.projectId === projectId);
  const rows = S.treeOrder(tasks);
  if (!rows.length) {
    el.innerHTML = '<div class="empty">Bu projede henüz görev yok. “+ Yeni görev” ile ekleyin ya da bir maili bu projeye görev olarak çevirin.</div>';
    return;
  }
  const px = PX[scale] || PX.week;
  const crit = S.criticalSet(projectId);
  const rolls = new Map(rows.map(({ task }) => [task.id, S.rollup(task)]));
  const proj = S.byId('projects', projectId);
  let min = today(), max = today();
  rolls.forEach((r) => { if (r.start < min) min = r.start; if (r.end > max) max = r.end; });
  if (proj?.start && proj.start < min) min = proj.start;
  if (proj?.end && proj.end > max) max = proj.end;
  let start = mondayOf(addDays(min, -3));
  if (scale === 'month') { const d = parse(min); start = toISO(new Date(d.getFullYear(), d.getMonth(), 1)); }
  const end = addDays(max, scale === 'month' ? 45 : scale === 'week' ? 21 : 10);
  const days = diffDays(start, end) + 1;
  const W = days * px;
  const x = (iso) => diffDays(start, iso) * px;

  // Üst ölçek ve kolon çizgileri
  let top = '', sub = '', cols = '';
  for (let i = 0; i < days; i++) {
    const iso = addDays(start, i); const d = parse(iso); const left = i * px;
    const firstOfMonth = d.getDate() === 1 || i === 0;
    if (scale !== 'month' && firstOfMonth) top += `<div class="g-scale" style="left:${left}px">${MONTHS[d.getMonth()]} ${d.getFullYear()}</div>`;
    if (scale === 'month' && (i === 0 || (d.getMonth() === 0 && d.getDate() === 1))) top += `<div class="g-scale" style="left:${left}px">${d.getFullYear()}</div>`;
    if (scale === 'day') {
      sub += `<div class="g-scale sub" style="left:${left}px;width:${px}px;text-align:center;padding:3px 0 0">${d.getDate()}</div>`;
      cols += `<div class="g-col ${isWeekend(iso) ? 'we' : ''}" style="left:${left}px;width:${px}px"></div>`;
    } else if (scale === 'week') {
      if (d.getDay() === 1) {
        sub += `<div class="g-scale sub" style="left:${left}px">${d.getDate()} ${MONTHS[d.getMonth()]}</div>`;
        cols += `<div class="g-col" style="left:${left}px"></div>`;
      }
      if (isWeekend(iso)) cols += `<div class="g-col we" style="left:${left}px;width:${px}px;border:0"></div>`;
    } else if (firstOfMonth) {
      sub += `<div class="g-scale sub" style="left:${left}px">${MONTHS[d.getMonth()]}</div>`;
      cols += `<div class="g-col" style="left:${left}px"></div>`;
    }
  }
  const nowX = x(today()) + px / 2;

  // Satırlar
  let html = `<div class="g-grid" style="grid-template-columns:${LEFT}px ${W}px">
    <div class="g-left g-head g-corner" style="grid-row:1;grid-column:1"><span>GÖREV</span><span>SORUMLU</span><span>%</span></div>
    <div class="g-head g-time" style="grid-row:1;grid-column:2">${top}${sub}</div>
    <div style="grid-row:2 / span ${rows.length};grid-column:2;position:relative;pointer-events:none">${cols}<div class="g-today" style="left:${nowX}px" title="Bugün"></div>${depsSvg(rows, rolls, x, px, W)}</div>`;
  rows.forEach(({ task: t, depth }, i) => {
    const r = rolls.get(t.id);
    const owner = S.personName(t.ownerId);
    const isCrit = crit.has(t.id);
    let bar;
    if (r.summary) {
      bar = `<div class="g-sum" style="left:${x(r.start)}px;width:${(diffDays(r.start, r.end) + 1) * px}px" title="${esc(t.title)}"></div>`;
    } else if (t.milestone) {
      bar = `<div class="g-ms ${isCrit ? 'crit' : ''}" data-edit="${t.id}" style="left:${x(t.start) + px / 2}px" title="${esc(t.title)}"></div>
        <div class="g-lbl" style="left:${x(t.start) + px / 2 + 12}px">${esc(t.title)}</div>`;
    } else {
      const w = (diffDays(t.start, t.end) + 1) * px;
      bar = `<div class="g-bar ${isCrit ? 'crit' : ''} ${t.status === 'done' ? 'done' : ''}" data-bar="${t.id}" style="left:${x(t.start)}px;width:${w}px" title="${esc(t.title)} · sürükle: taşı, sağ kenar: süre">
        <div class="p" style="width:${t.status === 'done' ? 100 : t.progress || 0}%"></div><div class="rs" data-resize></div></div>
        ${owner ? `<div class="g-lbl" style="left:${x(t.start) + w + 6}px">${esc(owner)}</div>` : ''}`;
    }
    html += `<div class="g-left g-row g-lrow" data-edit="${t.id}" style="grid-row:${i + 2};grid-column:1" title="${esc(t.title)}">
        <span class="nm ${t.status === 'done' && !r.summary ? 'done-text' : ''}" style="padding-left:${depth * 18}px;font-weight:${r.summary ? 600 : 400}">${t.milestone ? '◆ ' : ''}${esc(t.title)}</span>
        <span class="small muted" title="${esc(owner)}">${esc(initials(owner))}</span>
        <span class="small muted">${t.milestone ? '' : '%' + r.progress}</span></div>
      <div class="g-row g-time" style="grid-row:${i + 2};grid-column:2">${bar}</div>`;
  });
  html += '</div>';
  el.innerHTML = html;

  el.querySelectorAll('[data-edit]').forEach((n) => { n.onclick = () => onEdit(S.byId('tasks', n.dataset.edit)); });
  el.querySelectorAll('[data-bar]').forEach((b) => attachDrag(b, px, onEdit));
  if (!el.dataset.scrolled) { el.scrollLeft = Math.max(0, nowX - 260); el.dataset.scrolled = '1'; }
}

function depsSvg(rows, rolls, x, px, W) {
  const idx = new Map(rows.map(({ task }, i) => [task.id, i]));
  let paths = '';
  rows.forEach(({ task: t }, i) => {
    (t.deps || []).forEach((d) => {
      if (!idx.has(d)) return;
      const j = idx.get(d); const pr = rolls.get(d); const me = rolls.get(t.id);
      const pt = S.byId('tasks', d);
      const x1 = pt.milestone ? x(pr.start) + px / 2 + 7 : x(pr.end) + px;
      const y1 = j * ROW + ROW / 2;
      const x2 = t.milestone ? x(me.start) + px / 2 - 8 : x(me.start);
      const y2 = i * ROW + ROW / 2;
      const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 12));
      paths += `<path d="M${x1},${y1} H${mid} V${y2} H${x2 - 1}" fill="none" stroke="#616161" stroke-width="1.2" marker-end="url(#arr)"/>`;
    });
  });
  return `<svg class="g-deps" width="${W}" height="${rows.length * ROW}" aria-hidden="true">
    <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#616161"/></marker></defs>${paths}</svg>`;
}

function attachDrag(bar, px, onEdit) {
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const t = S.byId('tasks', bar.dataset.bar);
    const resize = !!e.target.closest('[data-resize]');
    const x0 = e.clientX, left0 = parseFloat(bar.style.left), w0 = parseFloat(bar.style.width);
    let dd = 0;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('drag');
    const move = (ev) => {
      dd = Math.round((ev.clientX - x0) / px);
      if (resize) bar.style.width = Math.max(px, w0 + dd * px) + 'px';
      else bar.style.left = left0 + dd * px + 'px';
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      bar.classList.remove('drag');
      if (dd === 0) { onEdit(t); return; }
      if (resize) {
        const end = addDays(t.end, dd);
        S.updateTask(t.id, { end: end < t.start ? t.start : end });
      } else {
        S.updateTask(t.id, { start: addDays(t.start, dd), end: addDays(t.end, dd) });
      }
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
}
