// Small hand-drawn SVG charts for the pattern cards. Lines draw in once; glow lives on the marks only.
import { animate, stagger } from 'motion';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function patternFigure(p) {
  const e = p.effect || {};
  switch (p.id) {
    case 'disorder-contagion':
      return { big: `${e.ratio}×`, small: 'more litter after slow cleanup' };
    case 'care-signal':
      return { big: `${Math.round((e.avgChangeTreated || 0) * 100)}%`, small: `reports after cleanup, others ${Math.round((e.avgChangeOthers || 0) * 100)}%` };
    case 'repeat-failure':
      return { big: `${e.flagged}`, small: e.flagged === 1 ? 'asset to replace' : 'assets to replace' };
    case 'light-safety':
      return { big: `${e.duringOutages} vs ${e.sameDaysBefore}`, small: 'night safety reports, outage vs before' };
    default:
      return { big: `${p.n?.reports ?? 0}`, small: 'requests so far, need more plazas' };
  }
}

function svg(host, h = 96) {
  host.innerHTML = '';
  const w = Math.max(Math.round(host.getBoundingClientRect().width) || 420, 280);
  const s = el('svg', { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'xMinYMid meet' }, host);
  s.dataset.w = w;
  const defs = el('defs', {}, s);
  const f = el('filter', { id: `g${Math.random().toString(36).slice(2, 7)}`, x: '-20%', y: '-50%', width: '140%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: '3' }, f);
  return { s, glow: f.id };
}

function bars(host, rows, C) {
  // rows: [{label, value, color}]
  const { s, glow } = svg(host);
  const W = +s.dataset.w;
  const track = W - 130 - 130;
  const max = Math.max(...rows.map((r) => r.value), 0.001);
  const rowH = 96 / rows.length;
  const marks = [];
  rows.forEach((r, i) => {
    const y = i * rowH + rowH / 2;
    el('text', { class: 'c-label', x: 0, y: y + 4 }, s).textContent = r.label;
    el('rect', { x: 130, y: y - 5, width: track, height: 10, rx: 5, fill: 'rgba(255,255,255,0.06)' }, s);
    const w = Math.max((r.value / max) * track, 3);
    el('rect', { x: 130, y: y - 5, width: w, height: 10, rx: 5, fill: r.color, filter: `url(#${glow})`, opacity: 0.6 }, s);
    const bar = el('rect', { x: 130, y: y - 5, width: w, height: 10, rx: 5, fill: r.color }, s);
    marks.push(bar);
    el('text', { class: 'c-val', x: 130 + w + 8, y: y + 4 }, s).textContent = r.text ?? r.value;
  });
  if (!reduced()) {
    for (const m of marks) m.style.transformOrigin = '130px 0';
    animate(marks, { transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: 0.9, delay: stagger(0.15, { startDelay: 0.2 }), ease: [0.22, 1, 0.36, 1] });
  }
}

function slopes(host, rows, C) {
  // rows: [{label, before, after}] drawn as before→after lines; others as a dashed reference
  const { s, glow } = svg(host);
  const W = +s.dataset.w;
  const X0 = 80, X1 = W - 150;
  const max = Math.max(...rows.flatMap((r) => [r.before, r.after]), 1);
  const y = (v) => 82 - (v / max) * 72;
  el('text', { class: 'c-label', x: X0 - 40, y: 96 }, s).textContent = '60 days before';
  el('text', { class: 'c-label', x: X1 - 40, y: 96 }, s).textContent = 'after cleanup';
  const labelY = [];
  const lines = [];
  rows.forEach((r) => {
    const color = r.ref ? 'rgba(170,185,230,0.6)' : C.mint;
    const a = [X0, y(r.before)], b = [X1, y(r.after)];
    let ly = b[1] + 4;
    while (labelY.some((v) => Math.abs(v - ly) < 12)) ly += 12;
    labelY.push(ly);
    if (!r.ref) el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: color, 'stroke-width': 3, filter: `url(#${glow})`, opacity: 0.6 }, s);
    const ln = el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: color, 'stroke-width': 2, 'stroke-dasharray': r.ref ? '4 4' : 'none', 'stroke-linecap': 'round' }, s);
    lines.push(ln);
    el('circle', { cx: a[0], cy: a[1], r: 3, fill: color }, s);
    el('circle', { cx: b[0], cy: b[1], r: 3.5, fill: color }, s);
    el('text', { class: 'c-label', x: b[0] + 12, y: ly }, s).textContent = `${r.label} ${r.ref ? '' : `${r.before}→${r.after}/mo`}`;
  });
  if (!reduced()) animate(lines, { opacity: [0, 1] }, { duration: 0.8, delay: stagger(0.15, { startDelay: 0.2 }) });
}

function strip(host, assets, C) {
  const { s, glow } = svg(host);
  const rows = assets.slice(0, 4);
  const rowH = 96 / Math.max(rows.length, 1);
  const dots = [];
  rows.forEach((a, i) => {
    const y = i * rowH + rowH / 2;
    el('text', { class: 'c-label', x: 0, y: y + 4 }, s).textContent = a.asset;
    for (let k = 0; k < a.damageIn90Days; k++) {
      el('circle', { cx: 120 + k * 26, cy: y, r: 7, fill: C.rose, filter: `url(#${glow})`, opacity: 0.55 }, s);
      dots.push(el('circle', { cx: 120 + k * 26, cy: y, r: 5, fill: C.rose }, s));
    }
    el('text', { class: 'c-val', x: 120 + a.damageIn90Days * 26 + 4, y: y + 4 }, s).textContent = `${a.damageIn90Days} breaks in 90 days`;
  });
  if (!reduced()) animate(dots, { opacity: [0, 1] }, { duration: 0.35, delay: stagger(0.06, { startDelay: 0.2 }) });
}

export function patternChart(host, p, data, C) {
  const e = p.effect || {};
  if (p.id === 'disorder-contagion') {
    bars(host, [
      { label: 'Left up 5+ days', value: e.litterAfterSlow, color: C.rose, text: `${e.litterAfterSlow} litter reports` },
      { label: 'Cleaned in 2 days', value: e.litterAfterQuick, color: C.cyan, text: `${e.litterAfterQuick}` },
    ], C);
  } else if (p.id === 'care-signal') {
    const rows = (p.blocks || []).map((b) => ({ label: b.block, before: b.before, after: b.after }));
    const avgB = data.blocks.reduce((a, b) => a + b.prev30, 0) / data.blocks.length;
    rows.push({ label: 'other blocks', before: avgB, after: avgB * (1 + (e.avgChangeOthers || 0)), ref: true });
    slopes(host, rows, C);
  } else if (p.id === 'repeat-failure') {
    strip(host, p.assets || [], C);
  } else if (p.id === 'light-safety') {
    bars(host, [
      { label: 'During outages', value: e.duringOutages, color: C.amber, text: `${e.duringOutages} reports` },
      { label: 'Same days before', value: e.sameDaysBefore, color: C.cyan, text: `${e.sameDaysBefore}` },
    ], C);
  } else {
    bars(host, [
      { label: 'No-shade plaza', value: e.perNoShadePlaza || 0, color: C.amber, text: `${e.perNoShadePlaza} requests` },
      { label: 'Shaded plazas', value: e.perShadedPlaza || 0, color: 'rgba(170,185,230,0.6)', text: `${e.perShadedPlaza} each` },
    ], C);
  }
}
