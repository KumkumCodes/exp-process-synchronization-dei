/* eslint-env node, browser */
/*
 * Dependency-free SVG charts rendered from engine state / historySample.
 * Returns SVG strings; every chart includes axis labels, a legend, and <title> tooltips.
 */
(function (root) {
  'use strict';

  const PALETTE = ['#2b6cb0', '#d97706', '#1f9d55', '#9f7aea', '#e53e3e', '#0d9488', '#d53f8c', '#4a5568', '#b7791f', '#3182ce', '#38a169', '#805ad5'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function num(v, def) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (def || 0);
  }

  function niceRange(lo, hi) {
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) hi = lo + 1;
    const span = hi - lo;
    const stepRough = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(stepRough)));
    const norm = stepRough / mag;
    let step = 10 * mag;
    if (norm <= 1) step = 1 * mag;
    else if (norm <= 2) step = 2 * mag;
    else if (norm <= 5) step = 5 * mag;
    const yMin = Math.floor(lo / step) * step;
    const yMax = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let v = yMin; v <= yMax + 0.5 * step; v += step) ticks.push(Math.round(v * 1000) / 1000);
    return { yMin, yMax, ticks };
  }

  function fmtAxis(v) {
    if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
    return String(Math.round(v * 10) / 10);
  }

  /* PC chart: physical occupancy and shared count vs step, with capacity N line. */
  function pcOccupancyChart(historySample, N, opts) {
    const o = opts || {};
    const W = num(o.width, 560), H = num(o.height, 230);
    const m = { l: 40, r: 14, t: 30, b: 30 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const data = (historySample || []).slice(-220);
    if (!data.length) {
      return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Buffer occupancy chart"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#64748b">Run steps to populate chart</text></svg>`;
    }
    const cap = Math.max(1, num(N, 1));
    let lo = 0, hi = cap + 1;
    data.forEach((d) => {
      lo = Math.min(lo, num(d.count), num(d.occ));
      hi = Math.max(hi, num(d.count), num(d.occ));
    });
    const nr = niceRange(lo, hi);
    const s0 = num(data[0].step), s1 = num(data[data.length - 1].step);
    const spanS = Math.max(1, s1 - s0);
    const X = (s) => m.l + ((num(s) - s0) / spanS) * pw;
    const Y = (v) => m.t + ph - ((num(v) - nr.yMin) / Math.max(1e-9, nr.yMax - nr.yMin)) * ph;

    let grid = '';
    nr.ticks.forEach((t) => {
      const y = Y(t);
      if (y < m.t - 1 || y > m.t + ph + 1) return;
      grid += `<line x1="${m.l}" y1="${y.toFixed(1)}" x2="${W - m.r}" y2="${y.toFixed(1)}" stroke="#cbd5e0" stroke-width="0.7" stroke-dasharray="2,3"/>`;
      grid += `<text x="${m.l - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${fmtAxis(t)}</text>`;
    });

    const safeTop = Y(cap), safeBot = Y(0);
    const band = `<rect x="${m.l}" y="${safeTop.toFixed(1)}" width="${pw}" height="${Math.max(0, safeBot - safeTop).toFixed(1)}" fill="#1f9d55" opacity="0.07"/>`;
    const capLine = `<line x1="${m.l}" y1="${safeTop.toFixed(1)}" x2="${W - m.r}" y2="${safeTop.toFixed(1)}" stroke="#1f9d55" stroke-width="1.4" stroke-dasharray="6,4"><title>Capacity limit N = ${cap}</title></line>`;

    const ptsOcc = data.map((d) => `${X(d.step).toFixed(1)},${Y(num(d.occ)).toFixed(1)}`).join(' ');
    const ptsCnt = data.map((d) => `${X(d.step).toFixed(1)},${Y(num(d.count)).toFixed(1)}`).join(' ');
    const last = data[data.length - 1];

    const xTicks = [s0, Math.round((s0 + s1) / 2), s1];
    let xLabels = '';
    xTicks.forEach((t, i) => {
      xLabels += `<text x="${X(t).toFixed(1)}" y="${H - 9}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}" font-size="10" fill="#64748b">step ${t}</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Buffer physical occupancy and count over steps">
      <text x="${m.l}" y="15" font-size="11" font-weight="bold" fill="currentColor">Buffer occupancy vs shared count (safe band 0..N = ${cap} shaded)</text>
      ${band}${grid}${capLine}
      <polyline points="${ptsOcc}" fill="none" stroke="#2b6cb0" stroke-width="2.2"><title>Physical occupancy (non-empty slots in buffer array)</title></polyline>
      <polyline points="${ptsCnt}" fill="none" stroke="#d97706" stroke-width="1.8" stroke-dasharray="4,2"><title>Shared count variable</title></polyline>
      <circle cx="${X(last.step).toFixed(1)}" cy="${Y(num(last.occ)).toFixed(1)}" r="3.5" fill="#2b6cb0"><title>Step ${last.step}: physical occupancy = ${last.occ}, count = ${last.count}</title></circle>
      <circle cx="${X(last.step).toFixed(1)}" cy="${Y(num(last.count)).toFixed(1)}" r="3.2" fill="#d97706"><title>Step ${last.step}: shared count = ${last.count}, physical occupancy = ${last.occ}</title></circle>
      <line x1="${W - 185}" y1="12" x2="${W - 168}" y2="12" stroke="#2b6cb0" stroke-width="2.2"/>
      <text x="${W - 164}" y="15" font-size="10" fill="currentColor">occupancy (${last.occ})</text>
      <line x1="${W - 95}" y1="12" x2="${W - 78}" y2="12" stroke="#d97706" stroke-width="1.8" stroke-dasharray="4,2"/>
      <text x="${W - 74}" y="15" font-size="10" fill="currentColor">count (${last.count})</text>
      ${xLabels}
      <text x="${m.l - 5}" y="${(m.t - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="#64748b">val</text>
    </svg>`;
  }

  /* Multi-series line chart of per-process completed cycles over time (PC or DP). */
  function cyclesHistoryChart(historySample, procs, opts) {
    const o = opts || {};
    const W = num(o.width, 560), H = num(o.height, 210);
    const m = { l: 38, r: 14, t: 28, b: 28 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const data = (historySample || []).slice(-220);
    if (!data.length || !procs || !procs.length) {
      return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Per-process cycles chart"><text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#64748b">Run steps to see per-process cycle growth</text></svg>`;
    }
    let hi = 4;
    data.forEach((d) => (d.cycles || []).forEach((c) => { hi = Math.max(hi, num(c)); }));
    const nr = niceRange(0, hi);
    const s0 = num(data[0].step), s1 = num(data[data.length - 1].step);
    const spanS = Math.max(1, s1 - s0);
    const X = (s) => m.l + ((num(s) - s0) / spanS) * pw;
    const Y = (v) => m.t + ph - ((num(v) - nr.yMin) / Math.max(1e-9, nr.yMax - nr.yMin)) * ph;

    let grid = '';
    nr.ticks.forEach((t) => {
      const y = Y(t);
      if (y < m.t - 1 || y > m.t + ph + 1) return;
      grid += `<line x1="${m.l}" y1="${y.toFixed(1)}" x2="${W - m.r}" y2="${y.toFixed(1)}" stroke="#cbd5e0" stroke-width="0.6" stroke-dasharray="2,3"/>`;
      grid += `<text x="${m.l - 5}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${fmtAxis(t)}</text>`;
    });

    let series = '';
    procs.forEach((p, i) => {
      const color = PALETTE[i % PALETTE.length];
      const pts = data.map((d) => `${X(d.step).toFixed(1)},${Y(num((d.cycles || [])[i])).toFixed(1)}`).join(' ');
      const lastC = num((data[data.length - 1].cycles || [])[i]);
      series += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.7"><title>${esc(p.name)} cycles over steps (current: ${lastC})</title></polyline>`;
      series += `<circle cx="${X(data[data.length - 1].step).toFixed(1)}" cy="${Y(lastC).toFixed(1)}" r="2.8" fill="${color}"><title>${esc(p.name)}: ${lastC} completed cycles at step ${s1}</title></circle>`;
    });

    // Compact legend in two rows under title or inline wrap.
    let legend = '';
    procs.forEach((p, i) => {
      const col = i % 6, row = Math.floor(i / 6);
      const lx = m.l + col * ((W - m.l) / 6);
      const ly = H - 14 - (Math.ceil(procs.length / 6) - 1 - row) * 12;
      legend += `<rect x="${lx}" y="${ly - 7}" width="8" height="8" rx="1.5" fill="${PALETTE[i % PALETTE.length]}"/>`;
      legend += `<text x="${lx + 11}" y="${ly}" font-size="9.5" fill="currentColor">${esc(p.name)} (${p.cycles})</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H + 14}" class="chart-svg" role="img" aria-label="Per-process cycles over time">
      <text x="${m.l}" y="14" font-size="11" font-weight="bold" fill="currentColor">Completed cycles per process over time (flat line = not completing cycles)</text>
      ${grid}${series}
      <text x="${m.l}" y="${H - 2}" font-size="9" fill="#64748b">steps ${s0} → ${s1}</text>
      ${legend}
    </svg>`;
  }

  /* Horizontal bar chart of cycles per process + Jain fairness index bar. */
  function fairnessBarChart(procs, fairnessIndex) {
    const list = procs || [];
    if (!list.length) return '';
    const rowH = 24;
    const W = 460, H = list.length * rowH + 66;
    const m = { l: 52, r: 44, t: 28 };
    const maxV = Math.max(1, ...list.map((p) => num(p.cycles)));
    const bw = W - m.l - m.r;

    let rows = '';
    list.forEach((p, i) => {
      const y = m.t + i * rowH;
      const w = (num(p.cycles) / maxV) * bw;
      const color = p.state === 'completed' ? '#64748b' : (p.state === 'blocked' ? '#d97706' : (p.workKind === 'eat' || p.workKind === 'consume' ? '#1f9d55' : '#2b6cb0'));
      rows += `<text x="${m.l - 6}" y="${y + 13}" text-anchor="end" font-size="10.5" fill="currentColor">${esc(p.name)}</text>`;
      rows += `<rect x="${m.l}" y="${y + 3}" width="${Math.max(1, w).toFixed(1)}" height="15" rx="3" fill="${color}"><title>${esc(p.name)}: ${p.cycles} completed cycles, state = ${p.state}</title></rect>`;
      rows += `<text x="${(m.l + Math.max(2, w) + 5).toFixed(1)}" y="${y + 14}" font-size="10" fill="currentColor">${p.cycles}</text>`;
    });

    const fi = Math.max(0, Math.min(1, num(fairnessIndex, 1)));
    const fy = H - 24;
    return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Fairness bar chart">
      <text x="${m.l}" y="16" font-size="11" font-weight="bold" fill="currentColor">Cycles completed per process &amp; Jain's fairness index</text>
      ${rows}
      <text x="${m.l - 6}" y="${fy + 11}" text-anchor="end" font-size="10" font-weight="bold" fill="currentColor">Jain J</text>
      <rect x="${m.l}" y="${fy + 2}" width="${bw}" height="13" rx="3" fill="#e2e8f0"><title>Jain fairness index scale 0..1 (1/n to 1; 1 = perfectly equal cycles)</title></rect>
      <rect x="${m.l}" y="${fy + 2}" width="${(fi * bw).toFixed(1)}" height="13" rx="3" fill="#6b46c1"><title>Jain's fairness index J = ${fi.toFixed(3)}</title></rect>
      <text x="${m.l + bw + 5}" y="${fy + 13}" font-size="10.5" font-weight="bold" fill="currentColor">${fi.toFixed(2)}</text>
    </svg>`;
  }

  const API = { pcOccupancyChart, cyclesHistoryChart, fairnessBarChart, PALETTE };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.SyncCharts = API;
})(typeof window !== 'undefined' ? window : globalThis);
