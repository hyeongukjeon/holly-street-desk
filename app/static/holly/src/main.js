// Holly dashboard: neon street map + fix-first list + pattern radar, inside a Forge Custom UI iframe.
// No external requests: geometry is bundled, data comes from the app's resolvers.
import { invoke, router } from '@forge/bridge';
import { animate, stagger } from 'motion';
import geo from './geo.json';
import { patternChart, patternFigure } from './charts.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORS = { cyan: '#3fe3ff', rose: '#ff4d8d', mint: '#46f5b4', amber: '#ffc24b', violet: '#9b8cff', dim: '#1a2550' };
const ASSET = { Bench: COLORS.amber, Streetlight: '#fff3b0', 'Trash Bin': COLORS.mint, Tree: '#2fd08a', 'Plaza Zone': COLORS.violet };

let data;
let mode = 'open';
let selected = null;
const excluded = new Set();
let proj;

// ---------- projection ----------
function projector(blocks, W = 1000) {
  const pts = blocks.flatMap((b) => b.polygon);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const padX = (Math.max(...xs) - Math.min(...xs)) * 0.06;
  const padY = (Math.max(...ys) - Math.min(...ys)) * 0.1;
  const x0 = Math.min(...xs) - padX, x1 = Math.max(...xs) + padX, y0 = Math.min(...ys) - padY, y1 = Math.max(...ys) + padY;
  const k = Math.cos(((y0 + y1) / 2) * (Math.PI / 180));
  const s = W / ((x1 - x0) * k);
  const H = Math.round((y1 - y0) * s);
  return { W, H, p: ([lon, lat]) => [(lon - x0) * k * s, (y1 - lat) * s] };
}
const d = (coords, close) => coords.map((c, i) => `${i ? 'L' : 'M'}${proj.p(c)[0].toFixed(1)} ${proj.p(c)[1].toFixed(1)}`).join('') + (close ? 'Z' : '');

// ---------- block colouring ----------
function blockStyle(b) {
  if (mode === 'open') {
    const t = Math.min(b.open / 5, 1);
    return { fill: COLORS.cyan, op: 0.04 + t * 0.42, stroke: t > 0 ? COLORS.cyan : 'rgba(140,170,255,0.35)' };
  }
  if (mode === 'trend') {
    const dlt = b.last30 - b.prev30;
    if (dlt > 0) return { fill: COLORS.rose, op: Math.min(0.08 + dlt * 0.1, 0.5), stroke: COLORS.rose };
    if (dlt < 0) return { fill: COLORS.mint, op: Math.min(0.08 + -dlt * 0.1, 0.5), stroke: COLORS.mint };
    return { fill: COLORS.dim, op: 0.2, stroke: 'rgba(140,170,255,0.3)' };
  }
  if (b.risk) return { fill: COLORS.rose, op: 0.42, stroke: COLORS.rose };
  if (b.cared) return { fill: COLORS.mint, op: 0.32, stroke: COLORS.mint };
  return { fill: COLORS.dim, op: 0.18, stroke: 'rgba(140,170,255,0.28)' };
}

function legend() {
  const items = {
    open: [[COLORS.cyan, 'More open reports'], ['rgba(140,170,255,0.4)', 'None open']],
    trend: [[COLORS.rose, 'More reports than the 30 days before'], [COLORS.mint, 'Fewer reports']],
    risk: [[COLORS.rose, 'Graffiti left up where disorder spreads'], [COLORS.mint, 'Cleaned up, reports fell after']],
  }[mode];
  const assets = Object.entries(ASSET).map(([t, c]) => `<span><b class="dot" data-c="${c}"></b>${esc(t)}</span>`).join('');
  $('#legend').innerHTML = items.map(([c, t]) => `<span><b data-c="${c}"></b>${esc(t)}</span>`).join('') + assets + `<span><b class="dot" data-c="${COLORS.rose}"></b>Fix-first rank</span>`;
  for (const b of $('#legend').querySelectorAll('b')) b.style.background = b.dataset.c;
}

// ---------- map ----------
function drawMap(skipPaint) {
  const svg = $('#map');
  if (!$('#cloud')) { const c = document.createElement('canvas'); c.id = 'cloud'; svg.parentElement.insertBefore(c, svg); }
  svg.innerHTML = '';
  proj = projector(data.blocks);
  // Match the stage's aspect ratio by widening (or heightening) the view around the blocks,
  // so surrounding streets fill the frame instead of empty margins.
  const r = svg.getBoundingClientRect();
  const aspect = r.width && r.height ? r.width / r.height : 1.6;
  let vx = 0, vy = 0, vw = proj.W, vh = proj.H;
  if (aspect > vw / vh) { vw = vh * aspect; vx = -(vw - proj.W) / 2; } else { vh = vw / aspect; vy = -(vh - proj.H) / 2; }
  const zoom = 0.86; // crop a little so blocks read larger
  vx += (vw * (1 - zoom)) / 2; vy += (vh * (1 - zoom)) / 2; vw *= zoom; vh *= zoom;
  svg.setAttribute('viewBox', `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const defs = el('defs', {}, svg);
  const glow = el('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: '2.6', result: 'b' }, glow);
  const merge = el('feMerge', {}, glow);
  el('feMergeNode', { in: 'b' }, merge);
  el('feMergeNode', { in: 'SourceGraphic' }, merge);
  const soft = el('filter', { id: 'soft', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: '6' }, soft);

  view = { vx, vy, vw, vh };
  buildCloud();
  const gSt = el('g', {}, svg);
  const gStGlow = el('g', {}, svg);
  const gHalo = el('g', { filter: 'url(#soft)', opacity: '0.9' }, svg);
  const gBlocks = el('g', {}, svg);
  for (const b of data.blocks) {
    const st = blockStyle(b);
    el('path', { d: d(b.polygon, true), fill: 'none', stroke: st.stroke, 'stroke-width': 3, 'stroke-opacity': 0.55, class: 'halo', 'data-code': b.code }, gHalo);
    const poly = el('path', { class: `m-block${selected === b.code ? ' sel' : ''}`, d: d(b.polygon, true), fill: st.fill, 'fill-opacity': (st.op * 0.28).toFixed(2), stroke: st.stroke, tabindex: 0, 'data-code': b.code }, gBlocks);
    el('title', {}, poly).textContent = `${b.code} ${b.street}: ${b.open} open, ${b.last30} reports in the last 30 days`;
    poly.addEventListener('click', () => selectBlock(b.code));
    poly.addEventListener('keydown', (e) => e.key === 'Enter' && selectBlock(b.code));
  }
  const gAssets = el('g', { filter: 'url(#glow)' }, svg);
  for (const a of data.assets) {
    const [x, y] = proj.p(a.lonlat);
    el('circle', { class: 'm-asset', cx: x.toFixed(1), cy: y.toFixed(1), r: a.repeat ? 3.4 : 1.8, fill: a.repeat ? COLORS.rose : ASSET[a.type] }, gAssets);
  }
  const gLabels = el('g', {}, svg);
  for (const b of data.blocks) {
    const [x, y] = proj.p(b.centroid);
    const t = el('text', { class: 'm-label', x: x.toFixed(1), y: (y + 4).toFixed(1), 'text-anchor': 'middle' }, gLabels);
    t.textContent = b.code;
  }
  const gRanks = el('g', {}, svg);
  const seen = new Map();
  for (const it of data.order.items.slice(0, 8)) {
    if (excluded.has(it.key || it.id)) continue;
    const b = data.blocks.find((x) => x.code === it.block);
    if (!b) continue;
    const n = seen.get(b.code) || 0;
    seen.set(b.code, n + 1);
    const [x, y] = proj.p(b.centroid);
    const cx = x + 18 + n * 19, cy = y - 16;
    const g = el('g', { class: 'rank', 'data-rank': it.rank }, gRanks);
    el('circle', { class: 'm-rank-ring', cx, cy, r: 9 }, g);
    el('circle', { class: 'm-rank', cx, cy, r: 9, filter: 'url(#glow)' }, g);
    el('text', { class: 'm-rank-n', x: cx, y: cy }, g).textContent = it.rank;
  }
  legend();
  if (!skipPaint) paintCloud(1e9);
  return { gSt, gStGlow, gBlocks, gHalo, gRanks, gAssets };
}

function recolor() {
  for (const p of document.querySelectorAll('.m-block')) {
    const b = data.blocks.find((x) => x.code === p.dataset.code);
    const st = blockStyle(b);
    p.setAttribute('fill', st.fill);
    p.setAttribute('fill-opacity', (st.op * 0.28).toFixed(2));
    p.setAttribute('stroke', st.stroke);
  }
  for (const p of document.querySelectorAll('.halo')) {
    const st = blockStyle(data.blocks.find((x) => x.code === p.dataset.code));
    p.setAttribute('stroke', st.stroke);
  }
  paintCloud(1e9);
  legend();
}

// The one orchestrated moment: the street wakes up.
function intro(layers) {
  if (reduced) { paintCloud(1e9); return; }
  const t0 = performance.now();
  const maxR = Math.hypot(view.vw, view.vh) * 0.62;
  const step = (t) => {
    const k = Math.min((t - t0) / 1700, 1);
    paintCloud(maxR * (1 - Math.pow(1 - k, 3)), true);
    if (k < 1) requestAnimationFrame(step); else paintCloud(1e9);
  };
  requestAnimationFrame(step);
  const blocks = [...layers.gBlocks.children].sort((a, b) => a.dataset.code.localeCompare(b.dataset.code));
  animate(blocks, { opacity: [0, 1] }, { duration: 0.7, delay: stagger(0.03, { startDelay: 0.9 }) });
  animate([...layers.gHalo.children], { opacity: [0, 1] }, { duration: 1, delay: stagger(0.03, { startDelay: 1.0 }) });
  animate([...layers.gAssets.children], { opacity: [0, 1] }, { duration: 0.8, delay: 1.5 });
  animate([...layers.gRanks.children], { opacity: [0, 1], transform: ['scale(0.4)', 'scale(1)'] }, { duration: 0.6, delay: stagger(0.12, { startDelay: 1.9 }), type: 'spring', bounce: 0.4 });
}

// ---------- LiDAR-style point cloud (canvas) ----------
let view = null;
let cloud = null; // {x, y, r, kind, block} typed arrays in view units
function inPoly(x, y, ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function seeded(n) { let s = n >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function buildCloud() {
  if (cloud) return;
  const rnd = seeded(42);
  const X = [], Y = [], K = [], B = [];
  const blocks = data.blocks.map((b) => b.polygon.map((c) => proj.p(c)));
  const blockOf = (x, y) => { for (let i = 0; i < blocks.length; i++) if (inPoly(x, y, blocks[i])) return i; return -1; };
  // ground: jittered grid
  const g = 5.2;
  for (let x = view.vx; x < view.vx + view.vw; x += g) for (let y = view.vy; y < view.vy + view.vh; y += g) {
    const px = x + rnd() * g, py = y + rnd() * g;
    X.push(px); Y.push(py); K.push(0); B.push(blockOf(px, py));
  }
  // buildings: dense stipple + bright outline
  for (const bd of geo.buildings) {
    const ring = bd.c.map((c) => proj.p(c));
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const n = Math.min(Math.round(((x1 - x0) * (y1 - y0)) / 2.2), 4000);
    const tall = (bd.l || 3) >= 7;
    for (let i = 0; i < n; i++) {
      const px = x0 + rnd() * (x1 - x0), py = y0 + rnd() * (y1 - y0);
      if (inPoly(px, py, ring)) { X.push(px); Y.push(py); K.push(tall ? 2 : 1); B.push(-1); }
    }
    for (let i = 0; i < ring.length - 1; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < L; t += 1.6) { X.push(ax + ((bx - ax) * t) / L); Y.push(ay + ((by - ay) * t) / L); K.push(3); B.push(-1); }
    }
  }
  // streets: dotted lines, brighter for bigger roads
  for (const st of geo.streets) {
    const line = st.c.map((c) => proj.p(c));
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < L; t += st.r >= 2 ? 1.4 : 2.2) { X.push(ax + ((bx - ax) * t) / L); Y.push(ay + ((by - ay) * t) / L); K.push(st.r >= 2 ? 5 : 4); B.push(-1); }
    }
  }
  for (const pk of geo.parks) {
    const ring = pk.c.map((c) => proj.p(c));
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let i = 0; i < ((x1 - x0) * (y1 - y0)) / 6; i++) {
      const px = x0 + rnd() * (x1 - x0), py = y0 + rnd() * (y1 - y0);
      if (inPoly(px, py, ring)) { X.push(px); Y.push(py); K.push(6); B.push(-1); }
    }
  }
  const J = new Float32Array(X.length).map(() => 0.55 + rnd() * 0.6);
  cloud = { x: Float32Array.from(X), y: Float32Array.from(Y), k: Uint8Array.from(K), b: Int16Array.from(B), j: J };
}
const KIND = ['#2a4a9a', '#38d6ff', '#c8f6ff', '#bff4ff', '#3fa8ff', '#7fe7ff', '#2fd08a'];
const KSIZE = [1.0, 0.9, 1.0, 1.1, 1.0, 1.25, 0.9];
function paintCloud(R, scanning) {
  const cv = $('#cloud');
  const stage = cv.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(stage.width * dpr)) { cv.width = Math.round(stage.width * dpr); cv.height = Math.round(stage.height * dpr); }
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const s = cv.width / view.vw;
  const cx = view.vx + view.vw / 2, cy = view.vy + view.vh / 2;
  const tint = data.blocks.map((b) => blockStyle(b));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < cloud.x.length; i++) {
    const x = cloud.x[i], y = cloud.y[i];
    const dd = Math.hypot(x - cx, y - cy);
    if (dd > R) continue;
    const k = cloud.k[i];
    let col = KIND[k], a = 0.55 * cloud.j[i];
    if (k === 0) {
      const bi = cloud.b[i];
      if (bi >= 0) { col = tint[bi].stroke.startsWith('#') ? tint[bi].stroke : tint[bi].fill; a = 0.25 + tint[bi].op * 1.2; }
      else a = 0.22 * cloud.j[i];
    }
    if (scanning && R - dd < 26) { col = '#e8fbff'; a = 0.95; }
    ctx.globalAlpha = Math.min(a, 1);
    ctx.fillStyle = col;
    const r = KSIZE[k] * dpr * (k === 0 ? 1.1 : 1.0);
    ctx.fillRect((x - view.vx) * s - r / 2, (y - view.vy) * s - r / 2, r, r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ---------- side list ----------
function renderFix() {
  const o = data.order;
  const max = Math.max(...o.items.map((i) => i.score), 1);
  $('#lede').textContent = `Week of ${data.weekOf}. Ranked by severity, how problems spread here, and waiting time. Switch off anything crews should skip.`;
  $('#fix').innerHTML = o.items
    .map((i) => {
      const id = i.key || i.id;
      const off = excluded.has(id);
      return `<li data-id="${esc(id)}" data-block="${esc(i.block)}" class="${off ? 'off' : ''}${selected === i.block ? ' sel' : ''}">
        <span class="n">${i.rank}</span>
        <span class="t">${esc(i.block)} <em>${esc(i.action)}${i.asset ? ` · ${esc(i.asset)}` : ''}</em></span>
        <button class="switch" role="switch" aria-checked="${!off}" aria-label="Include ${esc(id)}" ${o.approved ? 'disabled' : ''}></button>
        <span class="meta">${esc(i.crew)} · ${esc(i.key || 'simulated')} · ${Math.round(i.daysOpen)} days open</span>
        <span class="score"><i data-w="${(i.score / max).toFixed(3)}"></i></span>
        <span class="why">${esc(i.reasons.join('. '))}.</span>
      </li>`;
    })
    .join('');
  for (const bar of document.querySelectorAll('.score i')) bar.style.transform = `scaleX(${bar.dataset.w})`;
  for (const li of document.querySelectorAll('#fix li')) {
    li.addEventListener('click', (e) => {
      if (e.target.closest('.switch')) return;
      selectBlock(li.dataset.block, true);
    });
    li.querySelector('.switch').addEventListener('click', () => {
      const id = li.dataset.id;
      excluded.has(id) ? excluded.delete(id) : excluded.add(id);
      renderFix();
      drawRanksOnly();
    });
  }
  renderRoutes();
}

function renderRoutes() {
  const o = data.order;
  const btn = $('#approve');
  if (o.approved) {
    btn.classList.add('hidden');
    $('#routes').innerHTML = Object.entries(o.approved.crews)
      .map(([crew, v]) => `<div class="route"><b>${esc(crew)}</b> route sent as ${esc(v.key)}, ${v.stops} stops</div>`)
      .join('');
  } else {
    btn.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = excluded.size ? `Approve without ${excluded.size} and send routes` : 'Approve and send routes';
    $('#routes').innerHTML = '';
  }
}

function drawRanksOnly() {
  const layers = drawMap();
  for (const g of [layers.gStGlow, layers.gBlocks, layers.gHalo, layers.gAssets, layers.gRanks]) for (const c of g.children) c.style.opacity = 1;
}

// ---------- block card ----------
async function selectBlock(code, fromList) {
  selected = code;
  for (const p of document.querySelectorAll('.m-block')) p.classList.toggle('sel', p.dataset.code === code);
  for (const li of document.querySelectorAll('#fix li')) li.classList.toggle('sel', li.dataset.block === code && (fromList ? true : li.classList.contains('sel')));
  const b = data.blocks.find((x) => x.code === code);
  const card = $('#block-card');
  card.classList.remove('hidden');
  const chips = `${b.risk ? '<span class="chip rose">Disorder can spread here</span>' : ''}${b.cared ? '<span class="chip mint">Cleaned up, reports fell</span>' : ''}${b.open ? `<span class="chip cyan">${b.open} open</span>` : ''}`;
  card.innerHTML = `<h3>${esc(b.code)}</h3><div class="sub">${esc(b.street)} · ${esc(b.streetKo || '')}</div>
    <div class="stats"><div class="stat"><b>${b.open}</b><small>open now</small></div><div class="stat"><b>${b.last30}</b><small>last 30 days</small></div><div class="stat"><b>${b.prev30}</b><small>30 days before</small></div></div>
    <div class="chips">${chips}</div><div id="ba" class="ba">Checking the last fix…</div>
    ${b.openReports.length ? `<ul class="list-mini">${b.openReports.map((r) => `<li>${esc(r.category)}${r.asset ? ` · ${esc(r.asset)}` : ''} · ${Math.round(r.daysOpen)} days</li>`).join('')}</ul>` : ''}`;
  if (!reduced) animate(card, { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0)'] }, { duration: 0.45, ease: [0.22, 1, 0.36, 1] });
  try {
    const detail = await invoke('getBlockDetail', { block: code });
    if (selected !== code) return;
    const ba = detail.beforeAfter;
    const box = $('#ba');
    if (!ba) { box.textContent = 'No completed fix on this block yet.'; return; }
    const max = Math.max(ba.before.reports, ba.after.reports, 1);
    box.innerHTML = `Before and after ${esc(ba.fix)} (${ba.fixedAt.slice(0, 10)})
      <div class="ba-bars"><span>14 days before</span><i id="bb"></i><b>${ba.before.reports}</b><span>after</span><i id="ba2"></i><b>${ba.after.reports}</b></div>`;
    const bb = $('#bb'), aa = $('#ba2');
    bb.style.background = COLORS.rose; aa.style.background = COLORS.mint;
    bb.style.transform = `scaleX(${ba.before.reports / max})`;
    aa.style.transform = `scaleX(${ba.after.reports / max})`;
  } catch {
    $('#ba').textContent = '';
  }
}

// ---------- patterns ----------
function renderPatterns() {
  const order = ['disorder-contagion', 'care-signal', 'repeat-failure', 'light-safety', 'shade-seating'];
  const ps = order.map((id) => data.patterns.find((p) => p.id === id)).filter(Boolean);
  const label = { supported: 'Seen in our data', 'not-seen': 'Not seen', insufficient: 'Not enough data yet' };
  $('#pcards').innerHTML = ps
    .map((p, i) => {
      const f = patternFigure(p);
      return `<article class="pcard glass${i < 2 ? ' wide' : ''}" data-id="${p.id}">
        <header><h3>${esc(p.name)}</h3><span class="verdict ${p.verdict}">${label[p.verdict]}</span></header>
        <div class="figure">${esc(f.big)}<small>${esc(f.small)}</small></div>
        <div class="chart" id="ch-${p.id}"></div>
        <p>${esc(p.summary)}</p>
        <div class="src">${esc(p.source)}</div>
      </article>`;
    })
    .join('');
  for (const p of ps) patternChart($(`#ch-${p.id}`), p, data, COLORS);
  if (!reduced) animate('.pcard', { opacity: [0, 1], transform: ['translateY(16px)', 'translateY(0)'] }, { duration: 0.6, delay: stagger(0.08), ease: [0.22, 1, 0.36, 1] });
}

// ---------- chrome ----------
function setView(v) {
  for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.view === v);
  const on = document.querySelector('.seg button.on');
  const thumb = document.querySelector('.seg .thumb');
  thumb.style.left = `${on.offsetLeft}px`;
  thumb.style.width = `${on.offsetWidth}px`;
  $('#v-today').classList.toggle('hidden', v !== 'today');
  $('#v-patterns').classList.toggle('hidden', v !== 'patterns');
  if (v === 'patterns') renderPatterns();
}

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  if (!reduced) animate(t, { opacity: [0, 1], transform: ['translate(-50%, 10px)', 'translate(-50%, 0)'] }, { duration: 0.35 });
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

function headline() {
  const top = data.order.items[0];
  const contagion = data.patterns.find((p) => p.id === 'disorder-contagion');
  const open = data.blocks.reduce((a, b) => a + b.open, 0);
  $('#hl').textContent = top ? `Start with ${top.block}: ${top.action.toLowerCase()}` : 'Nothing open';
  $('#hl-sub').textContent =
    contagion?.verdict === 'supported'
      ? `${open} open reports across ${data.blocks.length} blocks. Here, graffiti left up was followed by ${contagion.effect.ratio}× more litter, so it goes first.`
      : `${open} open reports across ${data.blocks.length} blocks.`;
  const t = new Date(data.computedAt);
  $('#status').textContent = `Checked ${t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${t.toTimeString().slice(0, 5)}`;
  $('#attr').textContent = data.attribution;
}

async function load(first) {
  data = await invoke('getHolly');
  headline();
  const layers = drawMap(first);
  if (first) intro(layers);
  renderFix();
  if (!$('#v-patterns').classList.contains('hidden')) renderPatterns();
}

for (const b of document.querySelectorAll('.seg button')) b.addEventListener('click', () => setView(b.dataset.view));
for (const b of document.querySelectorAll('.modes button')) {
  b.addEventListener('click', () => {
    mode = b.dataset.mode;
    for (const x of document.querySelectorAll('.modes button')) x.classList.toggle('on', x === b);
    recolor();
  });
}
$('#approve').addEventListener('click', async () => {
  const btn = $('#approve');
  btn.disabled = true;
  btn.textContent = 'Building crew routes…';
  await invoke('approveFixOrder', { exclude: [...excluded] });
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await invoke('getApproveState');
    if (s.approve?.state === 'done' || s.approve?.state === 'failed') break;
  }
  await load(false);
  if (data.order.approved) toast(`Routes sent to ${Object.keys(data.order.approved.crews).length} crews`);
  else { toast('Approval did not finish. Try again.'); renderRoutes(); }
});
$('#run').addEventListener('click', async () => {
  $('#run').disabled = true;
  $('#run').textContent = 'Checking…';
  await invoke('runWeekly');
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await invoke('getApproveState');
    if (s.weekly?.state === 'done' || s.weekly?.state === 'failed') break;
  }
  await load(false);
  $('#run').disabled = false;
  $('#run').textContent = 'Run weekly check';
  toast('Patterns re-checked and Confluence pages updated');
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-issue]');
  if (a) router.navigate(`/browse/${a.dataset.issue}`);
});

window.addEventListener('resize', () => setView(document.querySelector('.seg button.on').dataset.view));
load(true)
  .then(() => setView('today'))
  .catch((e) => {
    $('#hl').textContent = 'Could not load Holly';
    $('#hl-sub').textContent = String(e?.message || e);
  });
