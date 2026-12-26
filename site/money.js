{
/* Step 1 of the Money flow page: risk-on or risk-off, the sector rotation map with this month's ranking (select a sector to narrow
   the steps below, see hunt.js), and the full sector table in a fold-out: Leading, Improving, Weakening, Lagging. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const OFF = ['Information Technology', 'Consumer Discretionary', 'Communication Services', 'Industrials', 'Financials', 'Materials', 'Energy'];
const DEF = ['Utilities', 'Consumer Staples', 'Health Care', 'Real Estate'];
const QUAD = {
  Leading: {c: 'var(--up)', cls: 'q-lead', act: 'Longs', why: 'beating the market and still accelerating'},
  Improving: {c: '#4f7cf7', cls: 'q-imp', act: 'Early longs', why: 'lagged over 3 months but turning up this month'},
  Weakening: {c: '#d4a514', cls: 'q-weak', act: 'Take profits', why: 'still ahead over 3 months but losing steam'},
  Lagging: {c: 'var(--dn)', cls: 'q-lag', act: 'Shorts', why: 'behind the market and still falling back'},
};
const med = a => { const b = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

function sectorRows() {
  const {S} = B(), mk20 = med(S.map(s => s.r20)), mk63 = med(S.map(s => s.r63)), g = {};
  const SEC = {Technology: 'Information Technology', Finance: 'Financials', 'Basic Materials': 'Materials', Telecommunications: 'Communication Services'};
  for (const s of S) { const k = SEC[s.sec] ?? s.sec; if (k && !['Miscellaneous', 'Other'].includes(k)) (g[k] ??= []).push(s); }
  return Object.entries(g).map(([k, a]) => {
    const r20 = med(a.map(s => s.r20)), r63 = med(a.map(s => s.r63));
    const x = (r63 ?? 0) - (mk63 ?? 0), y = (r20 ?? 0) - (mk20 ?? 0);
    const q = x >= 0 ? (y >= 0 ? 'Leading' : 'Weakening') : (y >= 0 ? 'Improving' : 'Lagging');
    return {k, a, n: a.length, a50: 100 * a.filter(s => s.a50).length / a.length, r20, r63, x, y, q, score: x + 2 * y,
      s2: 100 * a.filter(s => s.stg === 2).length / Math.max(1, a.filter(s => s.stg).length), s4: 100 * a.filter(s => s.stg === 4).length / Math.max(1, a.filter(s => s.stg).length)};
  }).sort((p, q) => ['Leading', 'Improving', 'Weakening', 'Lagging'].indexOf(p.q) - ['Leading', 'Improving', 'Weakening', 'Lagging'].indexOf(q.q) || q.score - p.score);
}

window.BPMoney = () => {
  const {esc, fmt, sgn, pctCls} = B(); if (!$('#mm-map')) return;
  const secs = window.BPSectors = sectorRows();
  // ---- 1. money map
  const off = secs.filter(r => OFF.includes(r.k)), def = secs.filter(r => DEF.includes(r.k));
  const avg = a => a.length ? a.reduce((t, r) => t + r.y, 0) / a.length : 0, gap = avg(off) - avg(def);
  const risk = gap > 1 ? ['Risk-on', 'good', 'Growth and cyclical sectors are beating defensive ones this month: investors are taking risk.']
    : gap < -1 ? ['Risk-off', 'bad', 'Defensive sectors (utilities, staples, health care, real estate) are beating growth this month: money is hiding.']
    : ['Mixed', 'neu', 'Growth and defensive sectors are moving about the same: no clear risk appetite.'];
  const inn = [...secs].sort((a, b) => b.y - a.y).slice(0, 3), out = [...secs].sort((a, b) => a.y - b.y).slice(0, 3);
  // rotation map: right = beat the market over 3 months, up = beating it this month
  const sm = $('#mm-map').clientWidth ? $('#mm-map').clientWidth < 560 : innerWidth < 640, W = sm ? 340 : 600, Hh = sm ? 320 : 340, mx = Math.max(...secs.map(r => Math.abs(r.x)), 4) * 1.15, my = Math.max(...secs.map(r => Math.abs(r.y)), 2) * 1.25;
  const X = v => W / 2 + (W / 2 - 14) * v / mx, Y = v => Hh / 2 - (Hh / 2 - 14) * v / my, mxN = Math.max(...secs.map(r => r.n));
  const SHORT = {'Communication Services': 'Comms', 'Information Technology': 'Technology', 'Consumer Discretionary': 'Cons. discretionary', 'Consumer Staples': 'Cons. staples'}, nmS = k => SHORT[k] ?? k;
  const pts = secs.map(r => ({r, x: X(r.x), y: Y(r.y), R: 6 + 9 * Math.sqrt(r.n / mxN)})), placed = [];
  // place each label on the first side where it hits no dot and no other label
  const lab = pts.map(p => { const w = nmS(p.r.k).length * (sm ? 6.4 : 7) + 4, h = 15;
    const opt = [[p.x + p.R + 4, p.y - h / 2], [p.x - p.R - 4 - w, p.y - h / 2], [p.x - w / 2, p.y - p.R - h - 2], [p.x - w / 2, p.y + p.R + 2], [p.x + p.R, p.y - p.R - h], [p.x + p.R, p.y + p.R], [p.x - p.R - w, p.y - p.R - h], [p.x - p.R - w, p.y + p.R]];
    const bad = ([x, y]) => (x < 2 || x + w > W - 2 || y < 2 || y + h > Hh - 2 ? 100 : 0) + placed.filter(q => x < q.x + q.w && x + w > q.x && y < q.y + h && y + h > q.y).length * 10 + pts.filter(q => q !== p && x < q.x + q.R && x + w > q.x - q.R && y < q.y + q.R && y + h > q.y - q.R).length * 4;
    const [x, y] = opt.reduce((a, b) => bad(b) < bad(a) ? b : a); placed.push({x, y, w}); return `<text class="rm-l" x="${(x + 2).toFixed(1)}" y="${(y + 12).toFixed(1)}">${esc(nmS(p.r.k))}</text>`; }).join('');
  const quad = [['Improving', 0, 0, 10, 20, 'start'], ['Leading', W / 2, 0, W - 10, 20, 'end'], ['Lagging', 0, Hh / 2, 10, Hh - 10, 'start'], ['Weakening', W / 2, Hh / 2, W - 10, Hh - 10, 'end']];
  const by1M = [...secs].sort((a, b) => b.y - a.y), mb = Math.max(...secs.map(r => Math.abs(r.y)), 1);
  $('#mm-map').innerHTML = `<figure class="rm"><figcaption>Rotation map <small>right: ahead over 3 months · up: ahead this month</small></figcaption><svg viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Sector rotation map: ${secs.map(r => `${esc(r.k)} ${r.q}`).join(', ')}">` +
    quad.map(([q, x, y, tx, ty, a]) => `<rect x="${x}" y="${y}" width="${W / 2}" height="${Hh / 2}" fill="${QUAD[q].c}" opacity=".1"/><text class="rm-q" x="${tx}" y="${ty}" text-anchor="${a}" style="fill:${QUAD[q].c}">${q}</text>`).join('') +
    `<path d="M${W / 2},0V${Hh}M0,${Hh / 2}H${W}" stroke="var(--rule)"/>` + pts.map(p => `<circle data-sec="${esc(p.r.k)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.R.toFixed(1)}" fill="${QUAD[p.r.q].c}"><title>${esc(p.r.k)}: ${p.r.q}. 1 month ${sgn(p.r.y)} pts, 3 months ${sgn(p.r.x)} pts against the average stock</title></circle>`).join('') + lab + `</svg></figure>
    <div class="db"><b class="db-t">This month <small>points against the average stock</small></b>${by1M.map(r => `<button type="button" data-sec="${esc(r.k)}" aria-pressed="false" title="${esc(r.k)}: ${QUAD[r.q].why}"><i class="dot" style="background:${QUAD[r.q].c}"></i><span>${esc(nmS(r.k))}</span><span class="db-b" aria-hidden="true"><i style="${r.y >= 0 ? 'left:50%' : 'right:50%'};width:${(48 * Math.abs(r.y) / mb).toFixed(1)}%;background:${r.y >= 0 ? 'var(--up)' : 'var(--dn)'}"></i></span><em class="${pctCls(r.y)}">${sgn(r.y)}</em></button>`).join('')}</div>`;
  window.BPMoneySum = {inn, out, risk: risk[0], lv: risk[1], lead: secs.filter(r => r.q === 'Leading').map(r => r.k), imp: secs.filter(r => r.q === 'Improving').map(r => r.k), lag: secs.filter(r => r.q === 'Lagging').map(r => r.k)};
  $('#sec-title').textContent = `${risk[0]}: money is moving into ${inn.slice(0, 2).map(r => r.k).join(' and ')}, out of ${out.slice(0, 2).map(r => r.k).join(' and ')}`;

  // ---- 2. sector rotation table
  const bar = v => `<span class="mm-bar"><i style="width:${v}%;background:${v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--mid, var(--neu-d))' : 'var(--dn)'}"></i></span>${fmt(v, 0)}%`;
  $('#sec-tbl').innerHTML = `<table class="mm-sec"><thead><tr><th style="cursor:default">Sector</th><th style="cursor:default">Rotation</th><th class="num" style="cursor:default">Above 50-day</th><th class="num" style="cursor:default">Stage 2 / 4</th><th class="num" style="cursor:default">1M vs market</th><th class="num" style="cursor:default">3M vs market</th><th style="cursor:default">Use for</th></tr></thead><tbody>` +
    secs.map(r => `<tr data-drill="sec:${esc(r.k)}"><td>${window.BPDrillBtn(r.k)} <small class="note">${r.n}</small></td><td><span class="mm-q ${QUAD[r.q].cls}" title="${esc(QUAD[r.q].why)}">${r.q}</span></td><td class="num">${bar(r.a50)}</td>` +
      `<td class="num"><span style="color:#4f7cf7">${fmt(r.s2, 0)}%</span> / <span style="color:#e23a93">${fmt(r.s4, 0)}%</span></td><td class="num"><span class="${pctCls(r.y)}">${sgn(r.y)} pts</span></td><td class="num"><span class="${pctCls(r.x)}">${sgn(r.x)} pts</span></td><td><small>${QUAD[r.q].act}</small></td></tr>`).join('') + '</tbody></table>';

};
}
