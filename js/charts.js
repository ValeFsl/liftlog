// Tiny dependency-free SVG charts (line + bar). Works offline, no CDN needed.
// Tap/drag on a chart shows the value of the nearest point.

import { esc, fmtNum, fmtDateShort, fmtDate } from './util.js';

function niceStep(range, count) {
  const raw = range / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * mag;
}

/**
 * points: [{ x: timestamp, y: number }] (oldest first)
 * opts: { kind: 'line'|'bar', format: (y) => string, xFormat: (x) => string, tipDate: (x) => string, height }
 */
export function renderChart(el, points, opts = {}) {
  const {
    kind = 'line',
    format = (v) => fmtNum(v, 1),
    xFormat = fmtDateShort,
    tipDate = (x) => fmtDate(x),
    height = 190,
    empty = 'No data for this period yet.',
    tipFormat = format,
  } = opts;

  if (!points.length) {
    el.innerHTML = `<div class="chart-empty">${esc(empty)}</div>`;
    return;
  }

  const W = Math.max(260, Math.round(el.clientWidth || 340));
  const H = height;
  const pad = { l: 46, r: 14, t: 14, b: 26 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  const ys = points.map((p) => p.y);
  let yMin = kind === 'bar' ? 0 : Math.min(...ys);
  let yMax = Math.max(...ys);
  if (yMax === yMin) { yMax += yMax === 0 ? 1 : Math.abs(yMax) * 0.1; if (kind !== 'bar') yMin -= Math.abs(yMin) * 0.1; }
  const step = niceStep(yMax - yMin, 4);
  yMin = kind === 'bar' ? 0 : Math.floor(yMin / step) * step;
  yMax = Math.ceil(yMax / step) * step;
  if (yMax === yMin) yMax = yMin + step;

  const n = points.length;
  let xPos;
  let barW = 0;
  if (kind === 'bar') {
    const slot = iw / n;
    barW = Math.max(3, Math.min(28, slot * 0.62));
    xPos = (i) => pad.l + slot * i + slot / 2;
  } else {
    const xMin = points[0].x;
    const xMax = points[n - 1].x;
    xPos = (i) => (n === 1 || xMax === xMin ? pad.l + iw / 2 : pad.l + ((points[i].x - xMin) / (xMax - xMin)) * iw);
  }
  const yPos = (v) => pad.t + ih - ((v - yMin) / (yMax - yMin)) * ih;

  let grid = '';
  for (let v = yMin; v <= yMax + step / 2; v += step) {
    const y = yPos(v).toFixed(1);
    grid += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" class="ch-grid"/>`;
    grid += `<text x="${pad.l - 8}" y="${y}" class="ch-ylab" text-anchor="end" dominant-baseline="middle">${esc(format(v))}</text>`;
  }

  const labelIdx = n === 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1];
  let xl = '';
  for (const i of [...new Set(labelIdx)]) {
    const anchor = n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    const x = kind === 'bar' ? xPos(i) : Math.min(Math.max(xPos(i), pad.l), W - pad.r);
    xl += `<text x="${x.toFixed(1)}" y="${H - 6}" class="ch-xlab" text-anchor="${kind === 'bar' ? 'middle' : anchor}">${esc(xFormat(points[i].x))}</text>`;
  }

  let marks = '';
  if (kind === 'bar') {
    points.forEach((p, i) => {
      const y = yPos(p.y);
      const h = Math.max(0, pad.t + ih - y);
      marks += `<rect x="${(xPos(i) - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" class="ch-bar" data-i="${i}"/>`;
    });
  } else {
    const coords = points.map((p, i) => [xPos(i), yPos(p.y)]);
    const d = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
    if (n > 1) {
      const area = `${d}L${coords[n - 1][0].toFixed(1)},${pad.t + ih}L${coords[0][0].toFixed(1)},${pad.t + ih}Z`;
      marks += `<path d="${area}" class="ch-area"/><path d="${d}" class="ch-line"/>`;
    }
    if (n <= 60) marks += coords.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" class="ch-dot"/>`).join('');
  }

  el.innerHTML = `
    <div class="chart-tip" hidden></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none">
      ${grid}${marks}${xl}
      <line class="ch-cursor" x1="0" x2="0" y1="${pad.t}" y2="${pad.t + ih}" visibility="hidden"/>
      <circle class="ch-focus" r="6" visibility="hidden"/>
    </svg>`;

  const svg = el.querySelector('svg');
  const tip = el.querySelector('.chart-tip');
  const cursor = svg.querySelector('.ch-cursor');
  const focus = svg.querySelector('.ch-focus');
  const show = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      const dd = Math.abs(xPos(i) - x);
      if (dd < bd) { bd = dd; best = i; }
    }
    const p = points[best];
    const px = xPos(best);
    const py = yPos(p.y);
    cursor.setAttribute('x1', px); cursor.setAttribute('x2', px); cursor.setAttribute('visibility', 'visible');
    focus.setAttribute('cx', px); focus.setAttribute('cy', py); focus.setAttribute('visibility', kind === 'bar' ? 'hidden' : 'visible');
    tip.hidden = false;
    tip.innerHTML = `<b>${esc(tipFormat(p.y))}</b> · ${esc(tipDate(p.x))}`;
  };
  svg.addEventListener('pointerdown', (e) => show(e.clientX));
  svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') show(e.clientX); });
  // Show the latest value by default
  show(svg.getBoundingClientRect().left + (xPos(n - 1) / W) * svg.getBoundingClientRect().width);
}

// Segmented control helper used above charts.
export function segmented(name, options, value) {
  return `<div class="segmented" data-seg="${esc(name)}">${options.map(([v, label]) =>
    `<button class="${v === value ? 'on' : ''}" data-v="${esc(v)}">${esc(label)}</button>`).join('')}</div>`;
}

export const RANGES = [['1m', '1M'], ['3m', '3M'], ['6m', '6M'], ['1y', '1Y'], ['all', 'All']];

export function filterRange(points, range) {
  if (range === 'all') return points;
  const days = { '1m': 31, '3m': 92, '6m': 183, '1y': 366 }[range] || 99999;
  const from = Date.now() - days * 86400000;
  return points.filter((p) => p.x >= from);
}
