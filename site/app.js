{
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (v, d = 1) => v == null || isNaN(v) ? '–' : Number(v).toFixed(d);
const sgn = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : '') + Number(v).toFixed(d);
const pctCls = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';
const money = v => '$' + Math.round(v).toLocaleString('en-US');
const REG = [
  {k:'Broad strength', c:'var(--up)', min:65},
  {k:'Constructive', c:'var(--up2)', min:50},
  {k:'Mixed', c:'var(--mid)', min:35},
  {k:'Broad weakness', c:'var(--dn)', min:0},
];
const regColor = s => REG.find(r => s >= r.min).c;
const parseD = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dShort = s => parseD(s).toLocaleDateString('en-US', {month:'short', day:'numeric'});
const dLong = s => parseD(s).toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric', year:'numeric'});
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('bp.' + k)) ?? d; } catch { return d; } },
                set(k, v) { try { localStorage.setItem('bp.' + k, JSON.stringify(v)); } catch {} } };

let D, H, S, range = store.get('range', 126);

/* ---------- loading with real progress ---------- */
async function load() {
  const res = await fetch('data/us.json', {cache: 'no-cache'});
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const reader = res.body?.getReader?.();
  if (!reader) return res.json();
  const chunks = []; let got = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    $('#loading').textContent = `Loading market data… ${(got / 1024).toFixed(0)} KB`;
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

/* ---------- hero ---------- */
function hero() {
  const last = H.at(-1), wk = H.at(-6) ?? H[0];
  const ch = last.score - wk.score;
  const dir = Math.abs(ch) < 2 ? 'holding steady' : ch > 0 ? `up ${fmt(ch, 0)} points in a week` : `down ${fmt(-ch, 0)} points in a week`;
  $('#title').textContent = `${last.regime}: breadth scores ${fmt(last.score, 0)} of 100, ${dir}`;
  const net52 = last.nh52 - last.nl52;
  $('#lede').textContent = `${fmt(last.p50, 0)}% of ${D.universe.toLocaleString()} liquid US stocks trade above their 50-day average and ${fmt(last.p200, 0)}% above their 200-day. ` +
    `${last.nh52} made 52-week highs against ${last.nl52} ${last.nl52 === 1 ? 'low' : 'lows'} (${sgn(net52, 0)} net). Session of ${dLong(last.d)}.`;
  const et = new Date(new Date().toLocaleString('en-US', {timeZone: 'America/New_York'})), mins = et.getHours() * 60 + et.getMinutes();
  const etD = `${et.getFullYear()}-${String(et.getMonth() + 1).padStart(2, '0')}-${String(et.getDate()).padStart(2, '0')}`;
  const isOpen = et.getDay() > 0 && et.getDay() < 6 && !(window.NYSE_HOLIDAYS ?? []).some(h => h[0] === etD) && mins >= 570 && mins < 960;
  const ago = Math.round((Date.now() - new Date(D.generatedAt)) / 60000);
  $('#meta').innerHTML = `Market ${isOpen ? 'open' : 'closed'} · <span class="refr" title="Data built ${esc(new Date(D.generatedAt).toLocaleString())}">Refreshed <b>${esc(new Date(D.generatedAt).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}))}</b> (${ago < 1 ? 'just now' : ago < 90 ? ago + ' min ago' : ago < 2880 ? Math.round(ago / 60) + ' h ago' : Math.round(ago / 1440) + ' d ago'})</span> · prices to ${esc(dLong(D.asOf))} · ${D.mode !== 'live' ? '<span class="tag">Demo data</span>' : isOpen && ago > 60 ? `<span class="tag stale" title="The 30-minute refresh has not run or failed since ${esc(new Date(D.generatedAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}))}. Check the Actions tab on GitHub.">Not refreshing</span>` : '<span class="tag live">Live data</span>'}`;
  $('#src').textContent = `Source: ${D.source}. Built ${new Date(D.generatedAt).toLocaleString()}.`;
  const so = D.extras?.sources ?? {};
  $('#src2').textContent = `Earnings: ${so.earnings ?? 'not loaded'}. Economic calendar: ${so.econ ?? 'not loaded'}. News: ${so.news ?? 'not loaded (needs free Finnhub key)'}. Put/call: Cboe daily statistics. Distribution days: computed from index price and volume.`;
}

/* ---------- data-update failure banner (status.json is written by every workflow run) ---------- */
async function buildStatus() {
  try {
    const r = await fetch('data/status.json?t=' + Date.now()); if (!r.ok) return;
    const st = await r.json(), el = $('#buildfail'); if (!el) return;
    if (st.ok === false) {
      el.hidden = false;
      el.innerHTML = `<b>Data update failed</b> at ${esc(new Date(st.at).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}))}. You're seeing the last good data (prices to ${esc(dLong(D.asOf))}). It retries on the next scheduled run.${st.msg ? ` <small>${esc(st.msg)}</small>` : ''}`;
    } else el.hidden = true;
  } catch { /* no status file yet */ }
}

/* ---------- generic svg time chart ---------- */
function timeChart(box, opts) {
  const svg = $('svg', box), tip = $('.tip', box);
  const draw = () => {
    const W = box.clientWidth, Hh = box.clientHeight, rows = H.slice(-range);
    if (!W || Hh < 60) return;
    const m = {l: 36, r: 8, t: 10, b: 24}, iw = W - m.l - m.r, ih = Hh - m.t - m.b;
    const [y0, y1] = opts.domain(rows);
    const y = v => m.t + ih - (v - y0) / (y1 - y0) * ih;
    const bw = iw / rows.length, x = i => m.l + i * bw;
    let g = '';
    for (const t of opts.ticks(y0, y1)) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--rule)" ${t === 0 ? 'stroke="var(--mute)"' : ''}/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
    let lastM = -1, lastX = -99;
    rows.forEach((r, i) => {
      const mo = parseD(r.d).getMonth();
      if (mo !== lastM && x(i) - lastX > (W < 520 ? 70 : 46)) {
        g += `<text x="${x(i)}" y="${Hh - 6}">${parseD(r.d).toLocaleDateString('en-US', {month: 'short'})}</text>`; lastX = x(i);
      }
      lastM = mo;
    });
    g += opts.marks(rows, {x, y, bw, y0});
    g += `<line class="cur" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" stroke="var(--ink)" stroke-width="1" style="display:none"/>`;
    svg.innerHTML = g;
    svg.onpointermove = e => {
      const rc = svg.getBoundingClientRect(), i = Math.floor((e.clientX - rc.left - m.l) / bw);
      if (i < 0 || i >= rows.length) return hide();
      const cx = x(i) + bw / 2, cur = $('.cur', svg);
      cur.setAttribute('x1', cx); cur.setAttribute('x2', cx); cur.style.display = '';
      tip.style.display = 'block'; tip.style.left = Math.min(Math.max(cx, 90), W - 90) + 'px'; tip.style.top = (e.clientY - rc.top) + 'px';
      tip.innerHTML = opts.tip(rows[i]);
    };
    const hide = () => { tip.style.display = 'none'; const c = $('.cur', svg); if (c) c.style.display = 'none'; };
    svg.onpointerleave = hide;
  };
  const ro = new ResizeObserver(draw); ro.observe(box);
  return draw;
}

const charts = [];
function buildCharts() {
}
const niceStep = a => { const raw = a / 2, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p; return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * p; };
function setRange(n) {
  range = n; store.set('range', n);
  $$('#range button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n));
  charts.forEach(f => f());
}

/* ---------- Weinstein stage analysis: market split, history, sectors ---------- */
const STG = [[1, 'S1', 'Basing', '#8a8f98'], [2, 'S2', 'Advancing', '#4f7cf7'], [3, 'S3', 'Topping', '#d4a514'], [4, 'S4', 'Declining', '#e23a93']];
const stgHealth = p => p[2] >= 50 ? ['Strong', 'pos'] : p[2] > p[4] ? ['Healthy', 'pos'] : p[4] < 50 ? ['Mixed', ''] : p[4] < 66 ? ['Weak', 'neg'] : ['Bearish', 'neg'];
let stgSort = 4, stgDir = 1, stgRng = +store.get('stg.rng', '252'), stgOn = store.get('stg.on', [1, 2, 3, 4]), stgPool = [], stgL = null, stgName = 'All stocks';
function stages(pool, Lc, name) {
  const box = $('#stg'); if (!box) return;
  if (pool) { stgPool = pool; stgL = Lc; stgName = name; }
  const st = stgPool.filter(s => s.stg), tot = st.length;
  const cnt = {1: 0, 2: 0, 3: 0, 4: 0};
  if (tot) st.forEach(s => cnt[s.stg]++);
  else { const L = stgL ?? H.at(-1) ?? {}; for (const k of [1, 2, 3, 4]) cnt[k] = L['s' + k] ?? 0; }
  const all = cnt[1] + cnt[2] + cnt[3] + cnt[4];
  if (!all) { box.innerHTML = '<div class="empty">Stage data appears after the next data update.</div>'; return; }
  const P = {}; for (const k of [1, 2, 3, 4]) P[k] = 100 * cnt[k] / all;
  const [hl, hc] = stgHealth(P);
  $('#stg-h').innerHTML = `Stage analysis <small class="note">· ${esc(stgName)} · ${all.toLocaleString()} stocks · market health <b class="${hc}">${hl}</b></small>`;
  $('#stg-bar').innerHTML = STG.map(([k, , n, c]) => `<i style="width:${P[k]}%;background:${c}" title="${n}: ${fmt(P[k], 0)}%"></i>`).join('');
  $('#stg-leg').innerHTML = STG.map(([k, l, n, c]) => `<div><b><i style="background:${c}"></i>${l} <small>${n}</small></b><span>${cnt[k].toLocaleString()} · ${fmt(P[k], 0)}%</span></div>`).join('');
  $('#stg-tog').innerHTML = STG.map(([k, l, , c]) => `<button type="button" data-k="${k}" aria-pressed="${stgOn.includes(k)}"><i style="background:${c}"></i>${l}</button>`).join('');
  $$('#stg-tog button').forEach(b => b.onclick = () => { const k = +b.dataset.k; stgOn = stgOn.includes(k) ? stgOn.filter(x => x !== k) : [...stgOn, k].sort(); store.set('stg.on', stgOn); stages(); });
  $$('#stg-rng button').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.n === stgRng); b.onclick = () => { stgRng = +b.dataset.n; store.set('stg.rng', stgRng); stages(); }; });
  drawStgFig();
  if (!tot) { $('#stg-tbl').innerHTML = '<tbody><tr><td class="note">The sector table appears after the next data update.</td></tr></tbody>'; return; }
  const secs = Object.entries(st.reduce((a, s) => ((a[s.sec] ??= []).push(s), a), {})).map(([k, a]) => {
    const c = {1: 0, 2: 0, 3: 0, 4: 0}; a.forEach(s => c[s.stg]++); const p = {}; for (const j of [1, 2, 3, 4]) p[j] = 100 * c[j] / a.length; return {k, n: a.length, p};
  }).sort((a, b) => (stgSort === 'k' ? stgDir * a.k.localeCompare(b.k) : stgDir * (a.p[stgSort] - b.p[stgSort])) || b.n - a.n);
  const maxIn = k => Math.max(...secs.map(x => x.p[k]));
  const th = (k, l) => `<th class="${k === 'k' ? '' : 'num'}" data-sk="${k}">${l}${stgSort === k ? (stgDir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  $('#stg-tbl').innerHTML = `<thead><tr>${th('k', 'Sector')}<th style="cursor:default">Distribution</th>${STG.map(([k, l]) => th(k, l)).join('')}<th style="cursor:default">Health</th></tr></thead><tbody>` +
    secs.map(x => { const [h, c] = stgHealth(x.p); return `<tr><td><b>${esc(x.k)}</b> <small class="note">(${x.n})</small></td><td class="stg-dist"><div class="stg-bar sm">${STG.map(([k, , , col]) => `<i style="width:${x.p[k]}%;background:${col}"></i>`).join('')}</div></td>` +
      STG.map(([k, , , col]) => `<td class="num"${(k === 2 && x.p[2] === maxIn(2)) || (k === 4 && x.p[4] >= 50) ? ` style="color:${col};font-weight:600"` : ''}>${fmt(x.p[k], 0)}%</td>`).join('') + `<td class="${c}"><b>${h}</b></td></tr>`; }).join('') + '</tbody>';
  $$('#stg-tbl th[data-sk]').forEach(t => t.onclick = () => { const k = t.dataset.sk === "k" ? "k" : +t.dataset.sk; if (stgSort === k) stgDir = -stgDir; else { stgSort = k; stgDir = k === 'k' ? 1 : -1; } stages(); });
}
let stgDraw = null;
function drawStgFig() {
  const box = $('#stg-fig'); if (!box) return;
  const first = !stgDraw;
  stgDraw = () => {
    const svg = $('svg', box), tip = $('.tip', box), W = box.clientWidth, Hh = box.clientHeight; if (!W) return;
    const rr = H.filter(r => r.s1 != null).slice(-stgRng); if (rr.length < 2) { svg.innerHTML = ''; return; }
    const m = {l: 40, r: 8, t: 8, b: 22}, iw = W - m.l - m.r, ih = Hh - m.t - m.b;
    const pct = (r, k) => { const t = r.s1 + r.s2 + r.s3 + r.s4; return t ? 100 * r['s' + k] / t : 0; };
    const x = i => m.l + iw * i / (rr.length - 1), y = v => m.t + ih - v / 100 * ih;
    let g = '';
    for (const t of [0, 25, 50, 75, 100]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--rule)"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`;
    let lastX = -99, lastLbl = '';
    rr.forEach((r, i) => { const dd = parseD(r.d), lbl = rr.length > 400 ? String(dd.getFullYear()) : dd.toLocaleDateString('en-US', {month: 'short'}); if (lbl !== lastLbl && x(i) - lastX > 50) { g += `<text x="${x(i)}" y="${Hh - 5}">${lbl}</text>`; lastX = x(i); } lastLbl = lbl; });
    for (const [k, , , c] of STG) if (stgOn.includes(k)) g += `<path d="${rr.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(pct(r, k)).toFixed(1)}`).join('')}" fill="none" stroke="${c}" stroke-width="1.8"/>`;
    g += `<line class="cur" y1="${m.t}" y2="${m.t + ih}" stroke="var(--ink)" style="display:none"/>`;
    svg.innerHTML = g;
    svg.onpointermove = e => { const rc = svg.getBoundingClientRect(), i = Math.round((e.clientX - rc.left - m.l) / iw * (rr.length - 1)); if (i < 0 || i >= rr.length) return; const cu = $('.cur', svg); cu.setAttribute('x1', x(i)); cu.setAttribute('x2', x(i)); cu.style.display = '';
      tip.style.display = 'block'; tip.style.left = Math.min(Math.max(x(i), 90), W - 90) + 'px'; tip.style.top = (e.clientY - rc.top) + 'px';
      tip.innerHTML = `${esc(dShort(rr[i].d))} ${parseD(rr[i].d).getFullYear()}<br>` + STG.map(([k, l, n, c]) => `<span style="color:${c}">●</span> ${l} ${n}: <b>${fmt(pct(rr[i], k), 0)}%</b> (${rr[i]['s' + k]})`).join('<br>'); };
    svg.onpointerleave = () => { tip.style.display = 'none'; const cu = $('.cur', svg); if (cu) cu.style.display = 'none'; };
  };
  if (first) new ResizeObserver(() => stgDraw()).observe(box);
  stgDraw();
}

/* ---------- market breadth today (index cards, breadth and momentum bars) ---------- */
let bxSel = store.get('bx.sel', 'all');
function breadthToday() {
  const NAMES = {all: 'All stocks', spx: 'S&P 500', ndx: 'Nasdaq 100', rut: 'Russell 2000'};
  const BX = D.bx ?? {};
  if (bxSel !== 'all' && !BX[bxSel]) bxSel = 'all';
  const L = bxSel === 'all' ? H.at(-1) : BX[bxSel];
  const I = Object.fromEntries((D.indices ?? []).map(i => [i.sym, i]));
  const cards = [['spx', '^GSPC'], ['ndx', '^NDX'], ['rut', '^RUT']];
  const idxCards = cards.map(([k, sym]) => {
    const e = I[sym], ok = !!BX[k];
    const sub = ok ? `${BX[k].n.toLocaleString()} stocks` : 'members not available';
    const body = !e || e.last == null ? '<div class="bx-px">–</div>' : (() => {
      const ch = e.c1 == null ? null : e.last - e.last / (1 + e.c1 / 100), c = (e.c1 ?? 0) >= 0 ? 'bx-up' : 'bx-dn';
      return `<div class="bx-px">${e.last.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div><div class="bx-ch ${c}"><span>${ch == null ? '' : (ch >= 0 ? '+' : '') + ch.toFixed(2)}</span><span>${e.c1 == null ? '' : (e.c1 >= 0 ? '+' : '') + e.c1.toFixed(2) + '%'}</span></div>`;
    })();
    return `<div class="bx-ic static"><span class="bx-nm"><b>${NAMES[k]}</b><small>${sub}</small></span>${body}</div>`;
  }).join('');
  if ($('#idx-cards')) $('#idx-cards').innerHTML = idxCards;   // index cards live in Indexes & VIX
  const MK = D.mkts ?? [], MKC = {VIX: '#16a34a', SPY: '#111827', QQQ: '#1d4ed8', IWM: '#0ea5e9', KOSPI: '#0f766e', BTCUSD: '#f7931a', GOLD: '#c9a227', SILVER: '#9ca3af', OILUSD: '#1f2937'};
  if ($('#mk-cards')) $('#mk-cards').innerHTML = MK.length ? MK.map(m => {
    const up = (m.c1 ?? 0) >= 0, c = up ? 'bx-up' : 'bx-dn', dp = m.last >= 1000 ? 0 : 2;
    return `<div class="mk-c" title="${esc(m.name)}${m.at ? ' · ' + m.at : ''}"><div class="mk-h"><i style="background:${MKC[m.lab] ?? 'var(--neu-d)'}">${esc(m.lab[0])}</i><b>${esc(m.lab)}</b></div>` +
      `<div class="mk-px">${m.last.toLocaleString('en-US', {minimumFractionDigits: dp, maximumFractionDigits: dp})}</div>` +
      `<div class="bx-ch ${c}"><span>${(m.ch >= 0 ? '+' : '') + m.ch.toLocaleString('en-US', {minimumFractionDigits: dp, maximumFractionDigits: dp})}</span><span>${(up ? '+' : '') + m.c1.toFixed(2)}%</span></div></div>`;
  }).join('') : '<div class="empty">Market cards appear after the next data run.</div>';
  // Market breadth keeps a small switch to show breadth for one index's stocks
  $('#bx-idx').innerHTML = `<div class="seg" role="group" aria-label="Breadth for">${['all', ...cards.map(c => c[0])].map(k => `<button type="button" data-k="${k}" aria-pressed="${bxSel === k}"${k === 'all' || BX[k] ? '' : ' disabled'}>${NAMES[k]}</button>`).join('')}</div>`;
  $('#bx-scope').innerHTML = `Breadth below: <b>${NAMES[bxSel]}</b>${bxSel === 'all' ? ` (${(H.at(-1).n ?? D.universe).toLocaleString()} US stocks above $1B)` : ` members (${L.n.toLocaleString()} of ${L.members.toLocaleString()} with prices${/^proxy/.test(D.bxSrc?.[bxSel] ?? '') ? '; approximated as US stocks ranked 1,001 to 3,000 by market cap, the rule Russell uses' : ''})`}` +
    '';
  $$('#bx-idx [data-k], #bx-scope [data-k]').forEach(b => b.onclick = () => { bxSel = bxSel === b.dataset.k ? 'all' : b.dataset.k; store.set('bx.sel', bxSel); breadthToday(); });
  const bar = (title, u, d, lu, ld) => {
    if (u == null || d == null) return `<div class="bx-row"><div class="bx-top"><b>${title}</b><span class="bx-na">updates with the next data refresh</span></div></div>`;
    const p = u + d ? Math.round(100 * u / (u + d)) : null, c = p == null ? 'bx-na' : p >= 50 ? 'bx-up' : 'bx-dn';
    return `<div class="bx-row"><div class="bx-top"><b>${title}</b><span class="${c}">${p == null ? 'none today' : p + '%'}</span></div>
      <div class="bx-trk"><i class="${c}" style="width:${p ?? 0}%"></i></div>
      <div class="bx-sub"><span>${u.toLocaleString()} ${lu}</span><span>${d.toLocaleString()} ${ld}</span></div></div>`;
  };
  const st = [L.s1, L.s2, L.s3, L.s4], tot = st.reduce((x, y) => x + (y ?? 0), 0);
  $('#bx-mkt').innerHTML = bar('New Highs vs New Lows', L.nh52, L.nl52, 'Highs', 'Lows') + bar('Advance vs Decline', L.adv, L.dec, 'Advance', 'Decline');
  $('#bx-mom').innerHTML = bar('Up from Open vs Down from Open', L.uo, L.do, 'Up', 'Down') + bar('Up on Volume vs Down on Volume', L.uv, L.dv, 'Up', 'Down') + bar('Up 4% vs Down 4%', L.u4a, L.d4a, 'Up', 'Down');
  const ap = Math.round(100 * L.adv / Math.max(1, L.adv + L.dec));
  const letter = {spx: 's', ndx: 'n', rut: 'r'}[bxSel];
  stages(bxSel === 'all' ? S : S.filter(s => s.ix?.includes(letter)), L, NAMES[bxSel]);
  $('#bx-title').textContent = `${bxSel === 'all' ? '' : NAMES[bxSel] + ': '}${ap}% of stocks are up today${L.s2 != null && tot ? `; ${Math.round(100 * L.s2 / tot)}% are in a Stage 2 uptrend` : ''}`;
}

/* ---------- verdict: rule-based signals ---------- */
const SIGC = {good: 'var(--up)', warn: 'var(--neu)', bad: 'var(--dn)'};
let SIG = null;
const idx = sym => (D.indices ?? []).find(i => i.sym === sym);
function signals() {
  const L = H.at(-1), W = H.at(-6) ?? H[0], P = H.at(-2) ?? L, out = [];
  // m = what the Verdict tile shows: v = big figure, w = a few words, p = 0..1 along a bearish / mixed / bullish scale
  const add = (name, lvl, text, m) => out.push({name, lvl, text, m: {...m, p: clampTo(lvl, m.p)}});
  const Z = {bad: [0.03, 0.32], warn: [0.35, 0.65], good: [0.68, 0.97]}, clampTo = (l, p) => Math.min(Z[l][1], Math.max(Z[l][0], p));
  // place v on the scale: lo..a is the bearish third, a..b the mixed third, b..hi the bullish third (works for falling scales too)
  const at = (v, lo, a, b, hi) => { const f = (x, y) => Math.min(1, Math.max(0, (v - x) / (y - x))); return (f(lo, a) + f(a, b) + f(b, hi)) / 3; };
  const ch = L.score - W.score;
  add('Breadth score', L.score >= 50 ? (ch < -15 ? 'warn' : 'good') : L.score >= 35 ? 'warn' : 'bad',
    `${fmt(L.score, 0)} of 100 (${L.regime.toLowerCase()}), ${sgn(ch, 0)} in 5 sessions.`,
    {v: fmt(L.score, 0), w: `${sgn(ch, 0)} in 5 days`, p: at(L.score, 0, 35, 50, 100)});
  add('Long-term trend', L.p200 >= 60 ? 'good' : L.p200 >= 40 ? 'warn' : 'bad',
    `${fmt(L.p200, 0)}% of stocks are above their 200-day average${L.p200 >= 60 ? ': most are in uptrends' : L.p200 >= 40 ? ': about half' : ': most are in downtrends'}.`,
    {v: `${fmt(L.p200, 0)}%`, w: 'above 200-day', p: at(L.p200, 0, 40, 60, 100)});
  add('Breadth momentum', L.mcc > 0 ? 'good' : L.mcc > -50 ? 'warn' : 'bad',
    `McClellan oscillator ${sgn(L.mcc, 0)}${P.mcc <= 0 && L.mcc > 0 ? ', just crossed above zero (early positive sign)' : P.mcc >= 0 && L.mcc < 0 ? ', just crossed below zero' : L.mcc > 0 ? ', positive' : ', negative'}.`,
    {v: sgn(L.mcc, 0), w: P.mcc <= 0 && L.mcc > 0 ? 'just turned positive' : P.mcc >= 0 && L.mcc < 0 ? 'just turned negative' : L.mcc > 0 ? 'positive' : 'negative', p: at(L.mcc, -120, -50, 0, 120)});
  add('New highs vs lows', L.nh52 > L.nl52 ? 'good' : L.nh52 === L.nl52 ? 'warn' : 'bad',
    `${L.nh52} stocks at 52-week highs, ${L.nl52} at 52-week lows.`,
    {v: `${L.nh52} : ${L.nl52}`, w: 'highs : lows', p: L.nh52 / Math.max(1, L.nh52 + L.nl52)});
  const sp = idx('^GSPC');
  if (sp) add('S&P 500 trend', sp.a50 && sp.a200 ? 'good' : sp.a200 ? 'warn' : 'bad',
    `${sp.a50 ? 'Above' : 'Below'} its 50-day and ${sp.a200 ? 'above' : 'below'} its 200-day average, ${fmt(sp.d52)}% off its 52-week high.`,
    {v: sp.a50 && sp.a200 ? 'Uptrend' : sp.a200 ? 'Pullback' : sp.a50 ? 'Rebound' : 'Downtrend', w: `${fmt(sp.d52)}% off high`, p: sp.a50 && sp.a200 ? 0.83 : sp.a200 ? 0.5 : sp.a50 ? 0.25 : 0.12});
  const rsp = idx('RSP'), spy = idx('SPY');
  if (sp && rsp && spy) {
    const gap = rsp.r20 - spy.r20, narrow = sp.d52 <= 3 && L.p50 < 55;
    add('Broad or narrow', narrow ? 'bad' : gap < -2 ? 'warn' : 'good',
      narrow ? `The index is near its high but only ${fmt(L.p50, 0)}% of stocks are above their 50-day: a narrow rally.` :
      `Equal-weight S&P ${gap >= 0 ? 'leads' : 'trails'} the regular one by ${fmt(Math.abs(gap))} points over 20 sessions${gap < -2 ? ': big stocks are doing the lifting' : ': the average stock is keeping up'}.`,
      {v: narrow ? 'Narrow' : gap < -2 ? 'Top-heavy' : 'Broad', w: `equal-weight ${sgn(gap)} pts`, p: narrow ? 0.17 : at(gap, -8, -5, -2, 4)});
  }
  const ddc = X().dist?.['^GSPC']?.count;
  if (ddc != null) add('Big-money selling', ddc <= 3 ? 'good' : ddc <= 5 ? 'warn' : 'bad',
    `${ddc} distribution days on the S&P 500 in the last 25 sessions${ddc <= 3 ? ': normal' : ddc <= 5 ? ': building up' : ': heavy, often seen before corrections'}.`,
    {v: `${ddc} ${ddc === 1 ? 'day' : 'days'}`, w: ddc <= 3 ? 'normal selling' : ddc <= 5 ? 'building up' : 'heavy selling', p: at(ddc, 9, 5.5, 3.5, 0)});
  const vix = idx('^VIX');
  if (vix) add('Fear gauge (VIX)', vix.last < 25 ? 'good' : vix.last < 30 ? 'warn' : 'bad',
    `${fmt(vix.last)}: ${vix.last < 15 ? 'calm' : vix.last < 25 ? 'normal' : vix.last < 30 ? 'stressed' : 'panic'}.`,
    {v: fmt(vix.last), w: vix.last < 15 ? 'calm' : vix.last < 25 ? 'normal' : vix.last < 30 ? 'stressed' : 'panic', p: at(vix.last, 45, 30, 25, 10)});
  const hh = H.slice(-10), u10 = hh.reduce((a, x) => a + (x.up4 ?? 0), 0), d10 = hh.reduce((a, x) => a + (x.dn4 ?? 0), 0);
  if (L.up4 != null) { const r = d10 ? u10 / d10 : (u10 ? 99 : 1);
    add('Breakout odds', r >= 2 ? 'good' : r > 0.5 ? 'warn' : 'bad',
      `${u10} stocks burst up 4%+ vs ${d10} down over 10 sessions (ratio ${fmt(r, 2)})${r >= 2 ? ': breakouts are following through, longs have the edge' : r > 0.5 ? ': choppy, both breakouts and breakdowns often fail' : ': breakdowns are following through, shorts have the edge'}.`,
      {v: d10 ? `${fmt(r, 2)}×` : u10 ? 'All up' : '–', w: r >= 2 ? 'breakouts working' : r > 0.5 ? 'choppy' : 'breakdowns working', p: at(r, 0, 0.5, 2, 4)}); }
  const pts = out.reduce((a, o) => a + (o.lvl === 'good' ? 2 : o.lvl === 'warn' ? 1 : 0), 0) / out.length;
  // Market bias for a two-sided swing trader. pts runs 0 (every check bearish) to 2 (every check bullish).
  // env = [label, colour, text, side, long size multiplier, short size multiplier]
  const BIAS = [
    [1.5, 'Long bias', 'var(--up)', 'Most checks are bullish. Press longs: breakouts and pullbacks in RS 80+ stocks at full size. Shorts only as small hedges in the weakest groups.', 'long', 1, 0.25],
    [1.2, 'Lean long', 'var(--up2, var(--up))', 'More checks bullish than bearish. Favour longs in leading groups at normal size; keep shorts small and only on clean breakdowns.', 'long', 1, 0.5],
    [0.9, 'Two-sided', 'var(--neu-d)', 'Checks are split. Trade both sides at half size: long the strongest stocks in the strongest groups, short the weakest in the weakest. Take profits sooner.', 'both', 0.5, 0.5],
    [0.5, 'Lean short', '#b5487a', 'More checks bearish than bullish. Favour shorts on failed bounces and breakdowns in lagging groups at normal size; longs only in rare RS 90+ leaders, small.', 'short', 0.5, 1],
    [-1, 'Short bias', 'var(--dn)', 'Most checks are bearish. Press shorts (or puts) on weak stocks bouncing into falling averages, at full size. New longs are low odds: keep them tiny or skip.', 'short', 0.25, 1]];
  const bz = BIAS.find(b => pts >= b[0]);
  // stretched markets: don't chase in the direction of the move
  const wash = L.p20 != null && (L.p20 <= 15 || L.mcc <= -90), hot = L.p20 != null && (L.p20 >= 85 || L.mcc >= 90);
  const env = [bz[1], bz[2], bz[3] + (wash ? ' Note: the market is washed out (very few stocks above the 20-day), so snap-back rallies are likely: cover into weakness and short only failed bounces, never after a flush.' : hot ? ' Note: the market is stretched (most stocks far above the 20-day): don\'t chase breakouts here; buy pullbacks or wait.' : ''), bz[4], bz[5], bz[6]];
  if (wash) env[5] = Math.min(env[5], 0.5);
  if (hot) env[4] = Math.min(env[4], 0.5);
  SIG = {out, pts, env, side: env[3], lm: env[4], sm: env[5], wash, hot};
  const e = $('#env'); e.textContent = env[0]; e.style.background = env[1];
  $('#env-text').textContent = env[2] + ' Education, not advice.';
  $('#signals').innerHTML = out.map(o => `<li><i style="background:${SIGC[o.lvl]}"></i><b>${esc(o.name)}</b><span>${esc(o.text)}</span></li>`).join('');
}

/* ---------- indexes ---------- */
function spark(v, up) {
  const mn = Math.min(...v), mx = Math.max(...v), n = v.length - 1;
  const pts = v.map((x, i) => `${(100 * i / n).toFixed(1)},${(28 - 26 * (x - mn) / ((mx - mn) || 1) - 1).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none"><polyline fill="none" stroke="${up ? 'var(--up)' : 'var(--dn)'}" stroke-width="1.5" vector-effect="non-scaling-stroke" points="${pts}"/></svg>`;
}
function indexes() {
  const I = D.indices ?? [];
  if (!I.length) { $('#idx-tbl').innerHTML = '<div class="empty">Index data was not available in this build.</div>'; return; }
  const yes = (b, inv) => `<span class="dot" style="background:${b !== !!inv ? 'var(--up)' : 'var(--dn)'}"></span>${b ? 'Yes' : 'No'}`;
  $('#idx-tbl').innerHTML = `<table><thead><tr><th style="cursor:default">Index</th><th class="num" style="cursor:default">Last</th><th class="num" style="cursor:default">Day</th><th class="num" style="cursor:default">1 month</th><th class="num" style="cursor:default">3 months</th><th class="num" style="cursor:default">Off high</th><th style="cursor:default">Above 50d</th><th style="cursor:default">Above 200d</th><th style="cursor:default">6 months</th></tr></thead><tbody>` +
    I.map(i => { const v = i.sym === '^VIX', sp = i.spark.slice(-126); return `${i.sym === 'BTC-USD' ? '<tr class="idx-sep"><td colspan="9">Crypto &amp; commodities</td></tr>' : ''}<tr><td>${esc(i.name)}</td><td class="num">${esc(i.last.toLocaleString('en-US', {maximumFractionDigits: 2}))}</td>` +
      ['c1', 'r20', 'r63'].map(k => `<td class="num"><span class="${v ? pctCls(-i[k]) : pctCls(i[k])}">${sgn(i[k])}%</span></td>`).join('') +
      `<td class="num">${v ? '–' : fmt(i.d52) + '%'}</td><td>${yes(i.a50, v)}</td><td>${yes(i.a200, v)}</td><td>${spark(sp, v ? sp.at(-1) <= sp[0] : sp.at(-1) >= sp[0])}</td></tr>`; }).join('') + '</tbody></table>';
  const sp = idx('^GSPC'), rsp = idx('RSP'), vix = idx('^VIX');
  if (sp) $('#idx-title').textContent = `S&P 500 is ${sp.d52 < 1 ? 'at' : fmt(sp.d52) + '% below'} its 52-week high` + (vix ? `, with the VIX at ${fmt(vix.last)} (${vix.last < 15 ? 'calm' : vix.last < 25 ? 'normal' : vix.last < 30 ? 'stressed' : 'panic'})` : '');
}

/* ---------- sectors ---------- */
const med = a => { const b = a.filter(x => x != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
function sectors() {
  const g = {};
  for (const s of S) (g[s.sec] ??= []).push(s);
  const rows = Object.entries(g).map(([k, a]) => ({k, n: a.length, a50: 100 * a.filter(s => s.a50).length / a.length, a200: 100 * a.filter(s => s.a200).length / a.length,
    r20: med(a.map(s => s.r20)), r63: med(a.map(s => s.r63)), h3: 100 * a.filter(s => s.h3m).length / a.length, rs: med(a.map(s => s.rs))})).sort((a, b) => b.a50 - a.a50);
  const bar = v => `<div style="display:flex;align-items:center;gap:8px;justify-content:flex-end"><span>${fmt(v, 0)}%</span><span style="width:60px;height:8px;background:color-mix(in srgb,var(--rule) 60%,transparent);border-radius:2px;position:relative;display:inline-block"><i style="position:absolute;left:0;top:0;bottom:0;width:${v}%;background:${v >= 60 ? 'var(--up)' : v >= 40 ? 'var(--mid)' : 'var(--dn)'};border-radius:2px"></i></span></div>`;
  $('#sec-tbl').innerHTML = `<table><thead><tr>${['Sector', 'Stocks', 'Above 50d', 'Above 200d', '1M median', '3M median', 'At 3M high', 'Median RS'].map((h, i) => `<th class="${i ? 'num' : ''}" style="cursor:default">${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr><td>${esc(r.k)}</td><td class="num">${r.n}</td><td class="num">${bar(r.a50)}</td><td class="num">${bar(r.a200)}</td><td class="num"><span class="${pctCls(r.r20)}">${sgn(r.r20)}%</span></td><td class="num"><span class="${pctCls(r.r63)}">${sgn(r.r63)}%</span></td><td class="num">${fmt(r.h3, 0)}%</td><td class="num">${rsBadge(r.rs == null ? null : Math.round(r.rs))}</td></tr>`).join('') + '</tbody></table>';
  const def = ['Utilities', 'Consumer Staples', 'Health Care', 'Real Estate'];
  const top3 = rows.slice(0, 3).map(r => r.k), nDef = top3.filter(k => def.includes(k)).length;
  $('#sec-title').textContent = `${top3[0]} leads; the top three sectors are ${nDef >= 2 ? 'mostly defensive (a cautious sign)' : nDef === 1 ? 'a mix of growth and defensive' : 'growth and cyclical (risk-on)'}`;
}

/* ---------- table helper ---------- */
const tv = t => `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(t)}`;
const rsBadge = v => v == null ? '–' : `<span class="rs" style="background:${v >= 80 ? 'var(--up)' : v >= 50 ? 'var(--up2)' : v >= 30 ? 'var(--mid)' : 'var(--dn)'}">${v}</span>`;
// where the price sits against its zone (green band); the dot is the price now
const zoneBar = s => { const {lo, hi} = s.ch, w = (hi - lo) || 1, a = lo - w, b = hi + 2 * w, at = v => Math.min(98, Math.max(2, 100 * (v - a) / (b - a)));
  return `<span class="zb" aria-hidden="true"><i style="left:${at(lo).toFixed(0)}%;right:${(100 - at(hi)).toFixed(0)}%"></i><u style="left:${at(s.px).toFixed(0)}%"></u></span>`; };
const COL = {
  t: {h: 'Ticker', f: s => `<a href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)}">${esc(s.t)}</a>`},
  ind: {h: 'Industry', cls: 'sec', f: s => esc(s.ind)},
  px: {h: 'Price', num: 1, f: s => fmt(s.px, 2)},
  c1: {h: 'Day %', num: 1, f: s => `<span class="${pctCls(s.c1)}">${sgn(s.c1)}</span>`},
  r5: {h: '5d %', num: 1, f: s => `<span class="${pctCls(s.r5)}">${sgn(s.r5)}</span>`},
  r10: {h: '10d %', num: 1, f: s => `<span class="${pctCls(s.r10)}">${sgn(s.r10)}</span>`},
  r20: {h: '20d %', num: 1, f: s => `<span class="${pctCls(s.r20)}">${sgn(s.r20)}</span>`},
  r63: {h: '3m %', num: 1, f: s => `<span class="${pctCls(s.r63)}">${sgn(s.r63)}</span>`},
  r126: {h: '6m %', num: 1, f: s => `<span class="${pctCls(s.r126)}">${sgn(s.r126)}</span>`},
  r252: {h: '1y %', num: 1, f: s => `<span class="${pctCls(s.r252)}">${sgn(s.r252)}</span>`},
  d52: {h: 'Off 52w hi', num: 1, f: s => fmt(s.d52) + '%'},
  dsel: {h: 'Off high', num: 1, f: s => fmt(s.dsel) + '%'},
  rs: {h: 'RS', num: 1, f: s => rsBadge(s.rs)},
  vars: {h: 'VARS', num: 1, f: s => s.vars ?? '–'},
  adr: {h: 'ADR %', num: 1, f: s => fmt(s.adr, 1)},
  rv: {h: 'RVOL', num: 1, f: s => s.rv == null ? '–' : `<span class="${s.rv >= 1.5 ? 'pos' : ''}">${fmt(s.rv, 1)}×</span>`},
  vds: {h: 'Verdict', f: s => s.vd ? `<span class="vt ${s.vd.lv}" title="${esc(s.vd.why)}">${esc(s.vd.v)}</span><small class="vwhy">${esc(s.vd.why)}</small>` : '–'},
  mbq: {h: '2LYNCH', num: 1, f: s => `<span class="lynch">${s.mb.chk.map((ok, i) => `<i class="${ok ? 'ok' : ''}" title="${['Not up 2 days in a row', 'Linear prior move or flat base', 'Young move (≤2 earlier bursts in 30 days)', 'Prior day down or narrow', 'Tight base on drying volume', 'Closed near the high/low'][i]}: ${ok ? 'pass' : 'fail'}">${'2LYNCH'[i]}</i>`).join('')}</span> <b>${s.mb.n}</b>/6`},
  mbvr: {h: 'Volume vs avg', num: 1, f: s => s.mbvr == null ? '–' : `<span class="${s.mbvr >= 1.5 ? 'pos' : ''}">${fmt(s.mbvr, 1)}×</span>`},
  mbti: {h: 'TI65', num: 1, f: s => s.mbti == null ? '–' : `<span class="${s.mb.d === 'up' ? (s.mbti >= 1.05 ? 'pos' : '') : (s.mbti <= 0.95 ? 'neg' : '')}">${fmt(s.mbti, 2)}</span>`},
  mbplan: {h: 'Plan (next day)', f: s => `${s.mb.d === 'up' ? 'Buy above' : 'Short / puts below'} <b>$${fmt(s.mbe, 2)}</b>, stop $${fmt(s.mbs, 2)} <small class="note">(${fmt(s.mbr, 1)}%)</small>`},
  grp: {h: 'Group rank', num: 1, f: s => s.gr == null ? '–' : `<b>#${s.gr}</b> <small class="note">of ${s.gn}</small>${s.gmv ? ` <span class="${s.gmv > 0 ? 'pos' : 'neg'}">${s.gmv > 0 ? '▲' : '▼'}${Math.abs(s.gmv)}</span>` : ''}`},
  gs: {h: 'Group score', num: 1, f: s => s.gs == null ? '–' : `<span class="gsb"><i style="width:${s.gs}%;background:${s.gs >= 70 ? 'var(--up)' : s.gs >= 40 ? 'var(--neu)' : 'var(--dn)'}"></i></span>${fmt(s.gs, 0)}`},
  gtr: {h: 'Group, 13 wks', f: s => s.gh?.length > 1 ? spark(s.gh, s.gh.at(-1) >= s.gh[0]) : '–'},
  trd: {h: 'Trend 20/50/200', f: s => `<span class="tdots">${[s.a20, s.a50, s.a200].map(b => `<i style="background:${b ? 'var(--up)' : 'var(--dn)'}"></i>`).join('')}</span>`},
  x50: {h: 'ATR over 50d', num: 1, f: s => s.x50 == null ? '–' : `<span class="${s.x50 > 4 ? 'neg' : ''}">${fmt(s.x50, 1)}</span>`},
  cx: {h: 'ADR over 10d', num: 1, f: s => `<span class="${s.cx > 2 ? 'neg' : ''}">${fmt(s.cx, 1)}</span>`},
  cx20: {h: 'ADR over 20d', num: 1, f: s => `<span class="${s.cx20 > 3 ? 'neg' : ''}">${fmt(s.cx20, 1)}</span>`},
  czone: {h: 'Buy zone', num: 1, f: s => `<span style="white-space:nowrap">$${fmt(s.ch.lo, 2)}–${fmt(s.ch.hi, 2)}</span>${zoneBar(s)}`},
  cgo: {h: 'Drop to alert', num: 1, f: s => fmt(s.cgo, 1) + '%'},
  crisk: {h: 'Stop distance', num: 1, f: s => s.crisk <= 0 ? '–' : `<span class="${s.crisk > 8 ? 'neg' : ''}">${fmt(s.crisk, 1)}%</span>`},
  sx: {h: 'ADR vs 10d', num: 1, f: s => `<span class="${s.cx < -2 ? 'neg' : ''}">${fmt(s.cx, 1)}</span>`},
  sx20: {h: 'ADR vs 20d', num: 1, f: s => `<span class="${s.cx20 < -3 ? 'neg' : ''}">${fmt(s.cx20, 1)}</span>`},
  szone: {h: 'Short zone', num: 1, f: s => `<span style="white-space:nowrap">$${fmt(s.ch.lo, 2)}–${fmt(s.ch.hi, 2)}</span>${zoneBar(s)}`},
  sgo: {h: 'Bounce to alert', num: 1, f: s => fmt(s.cgo, 1) + '%'},
  cvd: {h: '5d volume vs avg', num: 1, f: s => s.cvd == null ? '–' : `<span class="${s.cvd < 0.8 ? 'pos' : ''}">${fmt(s.cvd, 1)}×</span>`},
  ed: {h: 'Earnings', f: s => s.ed != null && s.ed >= 0 ? (s.ed <= 14 ? `<span class="ebadge">${esc(dShort(s.e))} · ${s.ed}d</span>` : esc(dShort(s.e))) : ''},
};
const tables = {};
function table(id, rows, cols, sortKey, desc = true) {
  const st = tables[id] ??= {sortKey, desc, limit: 100};
  st.rows = rows; st.cols = cols;
  const k = st.sortKey, dir = st.desc ? -1 : 1;
  const sorted = [...rows].sort((a, b) => { const x = a[k], y = b[k]; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * dir; });
  st.sorted = sorted;
  const el = $('#' + id);
  if (!sorted.length) { el.innerHTML = '<div class="empty">No stocks match these filters. Try a looser setting.</div>'; return; }
  const shown = sorted.slice(0, st.limit);
  el.innerHTML = `<table><thead><tr>${cols.map(c => `<th class="${COL[c].num ? 'num' : ''}" data-k="${c}" aria-sort="${c === k ? (st.desc ? 'descending' : 'ascending') : 'none'}">${COL[c].h}${c === k ? (st.desc ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>` +
    shown.map(s => `<tr>${cols.map(c => `<td class="${COL[c].num ? 'num' : ''} ${COL[c].cls ?? ''}">${COL[c].f(s)}</td>`).join('')}</tr>`).join('') + '</tbody></table>' +
    (sorted.length > st.limit ? `<div class="empty"><button class="btn" data-more="${id}">Show ${Math.min(100, sorted.length - st.limit)} more of ${sorted.length - st.limit}</button></div>` : '');
}
document.addEventListener('click', e => {
  const th = e.target.closest('th[data-k]');
  if (th) { const id = th.closest('.tbl,.scroll').id, st = tables[id]; if (!st) return;
    const k = th.dataset.k; st.desc = st.sortKey === k ? !st.desc : k !== 't'; st.sortKey = k;
    table(id, st.rows, st.cols); }
  const mo = e.target.closest('[data-more]');
  if (mo) { const st = tables[mo.dataset.more]; st.limit += 100; table(mo.dataset.more, st.rows, st.cols); }
});

/* ---------- industry groups ---------- */
let leadGroup = 'ind', leadRows = [], groupsAll = false;
const fresh = s => s.h52 ? 4 : s.h6m ? 3 : s.h3m ? 2 : s.h1m ? 1 : 0;
const FRESH_CLS = ['', 'h1', 'h3', 'h6', 'h52'], FRESH_TXT = ['no fresh high', '1-month high', '3-month high', '6-month high', '52-week high'];
const chip = (s, find) => `<a class="chip ${FRESH_CLS[fresh(s)]}${find && s.t === find ? ' find' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.t)} · ${esc(s.n)}&#10;${FRESH_TXT[fresh(s)]} today · RS ${s.rs ?? '–'}${s.rsp ? ' (provisional, under a year of prices)' : ''}&#10;Price ${fmt(s.px, 2)} · 1M ${sgn(s.r20)}% · ${fmt(s.d52)}% off 52w high${s.e ? `&#10;Earnings ${esc(dShort(s.e))}` : ''}${s.age < 63 ? `&#10;Listed ${s.age} sessions ago` : ''}">${esc(s.t)}${s.age < 63 ? '<sup>IPO</sup>' : ''}${s.ed != null && s.ed <= 14 ? '<span class="e"></span>' : ''}</a>`;
function leaders() {
  const g = {};
  for (const s of S) (g[s[leadGroup]] ??= []).push(s);
  const sortK = $('#lead-sort').value, find = $('#lead-find').value.trim().toUpperCase();
  leadRows = Object.entries(g).filter(([, a]) => a.length >= 3).map(([k, a]) => {
    const st = [...a].sort((x, y) => fresh(y) - fresh(x) || (y.rs ?? 0) - (x.rs ?? 0));
    return {k, a: st, n: a.length, h3: a.filter(s => s.h3m).length, h1: a.filter(s => s.h1m).length,
      p3: 100 * a.filter(s => s.h3m).length / a.length, p1: 100 * a.filter(s => s.h1m).length / a.length,
      a50: 100 * a.filter(s => s.a50).length / a.length, r20: med(a.map(s => s.r20)), rs: med(a.map(s => s.rs)),
      names: st.filter(s => s.h3m).map(s => s.t)};
  }).sort((x, y) => (y[sortK] ?? -1e9) - (x[sortK] ?? -1e9) || y.p1 - x.p1);
  const top = [...leadRows].sort((x, y) => y.p3 - x.p3)[0];
  $('#lead-title').textContent = top && top.p3 > 0 ? `Explore all groups · ${top.k} leads: ${top.h3} of its ${top.n} stocks hit a 3-month high today` : 'Explore all groups · few are making new highs today';
  let rows = leadRows;
  const hit = find ? leadRows.findIndex(r => r.a.some(s => s.t === find)) : -1;
  const lim = groupsAll || find ? rows.length : 20;
  $('#groups-more').hidden = rows.length <= 20 || groupsAll || !!find;
  $('#groups-btn').textContent = `Show all ${rows.length} groups`;
  const openAll = $('#lead-open').checked;
  $('#groups').innerHTML = rows.slice(0, lim).map((r, i) => `<details class="grp"${openAll || i < 3 || i === hit ? ' open' : ''}${i === hit ? ' id="grp-hit"' : ''}><summary>
      <span class="nm">${esc(r.k)} <small>· ${r.n} stocks · median RS ${r.rs == null ? '–' : Math.round(r.rs)}</small></span>
      <div class="gbar" role="img" aria-label="${fmt(r.p3, 0)}% at 3-month highs, ${fmt(r.p1, 0)}% at 1-month highs"><i style="width:${r.p1}%;background:var(--g3)"></i><i style="width:${r.p3}%;background:var(--g6)"></i></div>
      <span class="st">${r.h3} of ${r.n} at 3M highs</span>
      <span class="who">${r.names.length ? esc(r.names.slice(0, 12).join(' · ')) + (r.names.length > 12 ? ` +${r.names.length - 12} more` : '') : 'No stocks at 3-month highs today'}</span>
    </summary><div class="chips">${r.a.map(s => chip(s, find)).join('')}</div></details>`).join('') || '<div class="empty">No groups with 3 or more stocks.</div>';
  if (find && hit < 0 && find.length >= 1) $('#groups').insertAdjacentHTML('afterbegin', `<div class="empty">${esc(find)} isn't in this dashboard's universe.</div>`);
  if (find && hit >= 0) document.getElementById('grp-hit')?.scrollIntoView({block: 'nearest'});
}

/* ---------- ETFs ---------- */
let etfView = 'grp';
const PER = {c1: '1 day', r5: '1 week', r20: '1 month', r63: '3 months', r126: '6 months', ytd: 'year to date', rs: 'RS rating'};
function etfs() {
  const E = D.etfs ?? [], per = $('#etf-per').value;
  if (!E.length) { $('#etf-body').innerHTML = '<div class="empty">ETF data was not available in this build.</div>'; return; }
  const spy = E.find(e => e.sym === 'SPY'), HF = D.etfHold?.funds ?? {};
  // the headline describes the list on screen: industry funds (not commodities/bonds), or only funds with holdings in Stocks by RS
  const pool = etfView === 'hold' ? E.filter(e => HF[e.sym]) : E.filter(e => !['Broad market', 'Sectors', 'Commodities, bonds & crypto'].includes(e.grp));
  const best = [...pool].filter(e => e[per] != null).sort((a, b) => b[per] - a[per])[0];
  const beat = E.filter(e => e.vs != null && e.vs > 0 && e.sym !== 'SPY').length;
  const what = etfView === 'hold' ? `the ${pool.length} funds with holdings` : 'industry ETFs';
  $('#etf-title').textContent = best ? `${best.sym} (${best.name}) leads ${what} ${per === 'rs' ? 'on RS rating' : `over ${PER[per]}, ${sgn(best[per])}%`}; ${beat} of ${E.length - 1} funds beat SPY over 3 months` : 'Industry group ETFs';
  const dots = e => `<span class="tdots" title="Above 20d / 50d / 200d">${[e.a20, e.a50, e.a200].map(b => `<i style="background:${b == null ? 'var(--g0)' : b ? 'var(--up)' : 'var(--dn)'}"></i>`).join('')}</span>`;
  const pc = v => v == null ? '–' : `<span class="${pctCls(v)}">${sgn(v)}%</span>`;
  etfMap();
  $('#etf-minrs-l').hidden = $('#etf-find-l').hidden = $('#etf-open-l').hidden = $('#etf-legend').hidden = etfView !== 'hold';
  if (etfView === 'hold') return etfHoldings(E, per);
  if (etfView === 'rank') {
    const rows = [...E].filter(e => e[per] != null).sort((a, b) => b[per] - a[per]);
    if (per === 'rs') {
      $('#etf-body').innerHTML = rows.map(e => `<div class="ebar"><span class="n"><a href="${tv(e.sym)}" target="_blank" rel="noopener"><b>${esc(e.sym)}</b></a> <small>${esc(e.name)}</small></span><div class="t"><i style="left:0;width:${e.rs}%;background:${e.rs >= 80 ? 'var(--up)' : e.rs >= 50 ? 'var(--up2)' : e.rs >= 30 ? 'var(--mid)' : 'var(--dn)'}"></i></div><span class="v">${e.rs}</span></div>`).join('');
      return;
    }
    const mx = Math.max(1, ...rows.map(e => Math.abs(e[per]))), z = rows.some(e => e[per] < 0) ? 50 : 0, sc = z ? 50 : 100;
    const sp = spy?.[per];
    $('#etf-body').innerHTML = rows.map(e => { const w = sc * Math.abs(e[per]) / mx; return `<div class="ebar"><span class="n"><a href="${tv(e.sym)}" target="_blank" rel="noopener"><b>${esc(e.sym)}</b></a> <small>${esc(e.name)}</small></span><div class="t">${z ? `<b style="left:50%"></b>` : ''}${sp != null && e.sym !== 'SPY' ? `<b style="left:${z + sc * sp / mx}%;background:var(--acc)" title="SPY"></b>` : ''}<i style="${e[per] >= 0 ? `left:${z}%` : `left:${z - w}%`};width:${w}%;background:${e.sym === 'SPY' || e.sym === 'QQQ' ? 'var(--acc)' : e[per] >= 0 ? 'var(--up)' : 'var(--dn)'}"></i></div><span class="v ${pctCls(e[per])}">${sgn(e[per])}%</span></div>`; }).join('') +
      `<p class="note" style="margin-top:8px">Orange tick = SPY's return over the same period. SPY and QQQ bars are orange.</p>`;
    return;
  }
  const groups = [...new Set(E.map(e => e.grp))];
  // compact table: Day, 1M and 3M always; the period you pick is added (and highlighted) if it isn't one of them
  const PC = [['c1', 'Day'], ['r5', '1W'], ['r20', '1M'], ['r63', '3M'], ['r126', '6M'], ['ytd', 'YTD']].filter(([k]) => ['c1', 'r20', 'r63'].includes(k) || k === per);
  const rot = e => { if (e.sym === 'SPY' || spy?.r20 == null || e.r20 == null || e.vs == null) return ''; const x = e.vs, y = e.r20 - spy.r20;
    const q = x >= 0 ? (y >= 0 ? ['Leading', 'q-lead'] : ['Weakening', 'q-weak']) : (y >= 0 ? ['Improving', 'q-imp'] : ['Lagging', 'q-lag']);
    return `<span class="mm-q ${q[1]}" title="3M ${sgn(x)} pts and 1M ${sgn(y)} pts vs SPY">${q[0]}</span>`; };
  const nC = 6 + PC.length;
  $('#etf-body').innerHTML = `<div class="scroll"><table class="etf"><thead><tr><th style="cursor:default">ETF</th><th class="num" style="cursor:default">Last</th>` +
    PC.map(([k, h]) => `<th class="num${k === per ? ' sortcol' : ''}" style="cursor:default"${k === per ? ' title="Rows in each group are sorted by this column"' : ''}>${h}${k === per ? ' ▼' : ''}</th>`).join('') +
    `<th class="num" style="cursor:default">vs SPY 3M</th><th style="cursor:default">Rotation</th><th style="cursor:default">Trend</th><th class="num${per === 'rs' ? ' sortcol' : ''}" style="cursor:default">RS${per === 'rs' ? ' ▼' : ''}</th><th style="cursor:default">6 months</th></tr></thead><tbody>` +
    groups.map(g => `<tr class="gh"><td colspan="${nC + 1}">${esc(g)}</td></tr>` + E.filter(e => e.grp === g).sort((a, b) => g === 'Broad market' ? 0 : (b[per] ?? -1e9) - (a[per] ?? -1e9)).map(e =>
      `<tr class="${e.sym === 'SPY' || e.sym === 'QQQ' ? 'spy' : ''}"><td class="nm"><a href="${tv(e.sym)}" target="_blank" rel="noopener">${esc(e.sym)}</a><small>${esc(e.name)}</small></td><td class="num">${fmt(e.last, 2)}</td>` +
      PC.map(([k]) => `<td class="num${k === per ? ' sortcol' : ''}">${pc(e[k])}</td>`).join('') +
      `<td class="num">${pc(e.vs)}</td><td>${rot(e)}</td><td>${dots(e)}</td><td class="num${per === 'rs' ? ' sortcol' : ''}">${rsBadge(e.rs)}</td><td>${spark(e.spark, e.spark.at(-1) >= e.spark[0])}</td></tr>`).join('')).join('') + '</tbody></table></div>' +
    `<p class="note" style="margin-top:8px">The numbers never change with the Period buttons: they only re-sort the funds inside each group, best first, by the highlighted column (Broad market keeps its fixed order).</p>`;
}

/* ETF long / short board: the 7 strongest and 7 weakest theme funds (ranked on their holdings' breadth),
   each with its best long or short candidates among the holdings */
// chip colour = today's verdict (green buy setup, purple short setup, pink short watch, grey none); grey until the verdict is ready
const vCls = s => { const v = window.BP && window.BPVerdict ? window.BPVerdict(s) : null; return !v ? '' : v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''; };
window.BPvCls = vCls;
function etfMap() {
  const box = $('#etf-map'); if (!box) return;
  const T = D.etfThemes, HF = D.etfHold?.funds ?? {};
  if (!T?.groups?.length) { box.innerHTML = ''; return; }
  const byT = new Map(S.map(s => [s.t, s])), n = T.total ?? T.groups.length, look = T.look ?? 5;
  const g = T.groups.filter(x => x.path?.length).map(x => ({...x, rank: x.path.at(-1), prev: x.path.length > look ? x.path.at(-1 - look) : null}));
  const score = x => Math.round(100 * (n - x.rank) / Math.max(1, n - 1));
  const pick = (x, sh) => (HF[x.sym] ?? []).map(([t]) => byT.get(t)).filter(s => s && s.rs != null && (sh ? !s.a50 : s.a50))
    .sort((p, q) => sh ? p.rs - q.rs : q.rs - p.rs).slice(0, 5);
  // only funds that give you stocks to trade: US holdings tracked and at least 2 candidates on that side
  const usable = (x, sh) => x.a50?.[1] != null && pick(x, sh).length >= 2;
  const long = [...g].sort((a, b) => a.rank - b.rank).filter(x => usable(x, false)).slice(0, 7);
  const short = [...g].sort((a, b) => b.rank - a.rank).filter(x => usable(x, true) && !long.includes(x)).slice(0, 7);
  const chip = (s, sh) => `<a class="chip ${vCls(s)}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs} · 1M ${sgn(s.r20)}%">${esc(s.t)}<span class="r">${s.rs}</span></a>`;
  const mv = x => x.prev == null ? '' : x.prev === x.rank ? '<small class="note">=</small>' : `<small class="${x.prev > x.rank ? 'pos' : 'neg'}">${x.prev > x.rank ? '▲' : '▼'} ${Math.abs(x.prev - x.rank)}</small>`;
  const card = (x, sh) => { const p = pick(x, sh);
    return `<li><div class="lsg-top"><span class="rk">${x.rank}</span><b><a href="${tv(x.sym)}" target="_blank" rel="noopener">${esc(x.sym)}</a> <span class="note" style="font-weight:400">${esc(x.name)}</span></b>${mv(x)}<span class="lsg-m">${x.a50?.[1] == null ? 'holdings mostly outside the US (ranked on the fund price)' : `${x.n} US holdings · ${fmt(x.a50[1], 0)}% above 50-day`} · 1M <span class="${pctCls(x.r20?.[1])}">${sgn(x.r20?.[1])}%</span>${x.rs?.[1] == null ? '' : ` · median RS ${fmt(x.rs[1], 0)}`}</span><span class="lsg-sc" title="Rank among ${n} theme funds"><i style="width:${score(x)}%;background:${sh ? 'var(--dn)' : 'var(--up)'}"></i></span></div>` +
      `<div class="chips">${p.length ? p.map(s => chip(s, sh)).join('') : `<span class="note">No holding ${sh ? 'below' : 'above'} its 50-day.</span>`}</div></li>`; };
  box.innerHTML = `<div class="ls">
      <div><div class="ls-h good"><b>Long side</b><span>${long.length} strongest theme funds with stocks to buy</span><button class="btn" id="etf-tv-long" type="button">TradingView list ⬇</button></div><ol class="lsg">${long.map(x => card(x, false)).join('')}</ol></div>
      <div><div class="ls-h bad"><b>Short side</b><span>${short.length} weakest theme funds with stocks to short</span><button class="btn" id="etf-tv-short" type="button">TradingView list ⬇</button></div><ol class="lsg">${short.map(x => card(x, true)).join('')}</ol></div>
    </div><p class="note" style="margin:6px 0 14px">Funds ranked 1–${n} on their holdings' breadth and RS; ▲▼ = rank change over ${look} sessions. Funds without at least 2 US stocks to trade on that side (for example ones holding mostly foreign miners) are skipped. Chips: the fund's strongest holdings above the 50-day (long) or weakest below it (short); the number is the RS rating.</p>`;
  const tvTxt = (list, sh) => list.map(x => { const p = pick(x, sh); return p.length ? `###${x.sym} ${x.name.replace(/[,&]/g, ' ')},${p.map(s => s.t).join(',')}` : ''; }).filter(Boolean).join(',');
  $('#etf-tv-long').onclick = e => saveFile(tvTxt(long, false), 'Long theme funds', 'txt', e.currentTarget);
  $('#etf-tv-short').onclick = e => saveFile(tvTxt(short, true), 'Short theme funds', 'txt', e.currentTarget);
}

let etfHoldRows = [];
function etfHoldings(E, per) {
  const HF = D.etfHold?.funds ?? {}, src = D.etfHold?.src ?? {}, minRs = +$('#etf-minrs').value, openAll = $('#etf-open').checked;
  const byT = new Map(S.map(s => [s.t, s])), find = $('#etf-find').value.trim().toUpperCase();
  const rows = E.filter(e => HF[e.sym] && (!find || HF[e.sym].some(([t]) => t === find))).sort((a, b) => (b[per] ?? -1e9) - (a[per] ?? -1e9));
  etfHoldRows = [];
  if (!rows.length) { $('#etf-body').innerHTML = `<div class="empty">${find ? `None of these ETFs' listed holdings include ${esc(find)}.` : 'Holdings were not available in this build.'}</div>`; return; }
  $('#etf-body').innerHTML = rows.map((e, i) => {
    const held = HF[e.sym].map(([t, w]) => ({t, w, s: byT.get(t)}));
    const tracked = held.filter(h => h.s), shown = tracked.filter(h => (h.s.rs ?? 0) >= minRs || h.t === find).sort((a, b) => (b.s.rs ?? -1) - (a.s.rs ?? -1) || fresh(b.s) - fresh(a.s));
    etfHoldRows.push({e, shown});
    const medRs = med(tracked.map(h => h.s.rs)), at3 = tracked.filter(h => h.s.h3m).length;
    const chips = shown.map(h => chip(h.s, find).replace(/<\/a>$/, `<span class="r">${h.s.rs ?? '–'}</span></a>`)).join('');
    const hidden = tracked.length - shown.length, untr = held.length - tracked.length;
    return `<details class="grp hgrp"${openAll || find || i < 5 ? ' open' : ''}><summary>
      <span class="nm"><b>${esc(e.sym)}</b> ${esc(e.name)} <small>· ${held.length} ${src[e.sym] === 'top10' ? 'top holdings' : 'holdings'} · median RS ${medRs == null ? '–' : Math.round(medRs)}</small></span>
      <span class="who" style="grid-column:auto;margin:0">${at3} of ${tracked.length} at 3-month highs</span>
      <span class="ret ${per === 'rs' ? '' : pctCls(e[per])}">${per === 'rs' ? 'RS ' + e.rs : sgn(e[per]) + '%'}</span>
    </summary><div class="chips">${chips || `<span class="note">No holdings with RS ${minRs}+.</span>`}${hidden ? `<span class="note" style="align-self:center">+${hidden} below RS ${minRs}</span>` : ''}${untr ? `<span class="note" style="align-self:center"> · ${untr} not tracked here (small or foreign)</span>` : ''}</div></details>`;
  }).join('') + `<p class="note" style="margin-top:8px">${find ? `${rows.length} ETF${rows.length === 1 ? '' : 's'} hold ${esc(find)}. ` : ''}${(() => { const miss = E.filter(e => !HF[e.sym] && e.grp !== 'Commodities, bonds & crypto').map(e => e.sym), ca = Object.keys(D.etfHold?.cached ?? {});
    return (miss.length ? `Holdings not available today for ${miss.join(', ')}, so they're not listed. ` : '') + (ca.length ? `Holdings for ${ca.join(', ')} are from the last good download (they change slowly). ` : ''); })()}ETFs are ordered by the selected period. Bond, commodity and crypto funds hold no stocks, so they're left out here.</p>`;
}

/* ---------- events, extras, news ---------- */
const X = () => D.extras ?? {};
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysTo = s => Math.round((parseD(s) - parseD(todayStr())) / 864e5);
function attachEarnings() {
  const m = {};
  for (const e of X().earnings ?? []) if (!m[e.t] || e.d < m[e.t].d) m[e.t] = e;
  for (const s of S) { const e = m[s.t]; s.e = e?.d ?? null; s.ed = e ? daysTo(e.d) : null; s.ew = e?.when ?? ''; }
}
/* trading-day helpers for the calendar */
const isHoliday = d => (window.NYSE_HOLIDAYS ?? []).some(h => h[0] === d && /closed/i.test(h[1]));
const isoD = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
function tradingDaysAhead(n) {  // list of the next n trading days, today included if it is one
  const out = [], d = parseD(todayStr());
  while (out.length < n) { const s = isoD(d); if (d.getDay() > 0 && d.getDay() < 6 && !isHoliday(s)) out.push(s); d.setDate(d.getDate() + 1); }
  return out;
}
const tdTo = s => { const t = tradingDaysAhead(40); const i = t.indexOf(s); return i < 0 ? null : i; };
const dWk = s => parseD(s).toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'});
const impTag = i => i ? `<span class="imp ${i === 'High' ? 'hi' : ''}">${esc(i)}</span>` : '';
const whenTxt = s => { const k = tdTo(s); return k === 0 ? 'today' : k === 1 ? 'next trading day' : k != null ? `in ${k} trading days` : `in ${daysTo(s)} days`; };
function upcoming(n = 10) {  // one row per event, next n trading days
  const last = tradingDaysAhead(n).at(-1), seen = new Set();
  return (X().econ ?? []).filter(e => daysTo(e.d) >= 0 && e.d <= last)
    .filter(e => { const k = e.d + '|' + e.ev; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(e => ({...e, imp: e.imp ?? (/FOMC|CPI|Jobs|PCE/.test(e.ev) ? 'High' : 'Medium')}))
    .sort((a, b) => a.d.localeCompare(b.d) || (a.imp === 'High' ? -1 : 1));
}
function events() {
  const ec = upcoming(), lastTd = tradingDaysAhead(10).at(-1);
  const hol = (window.NYSE_HOLIDAYS ?? []).filter(([d]) => daysTo(d) >= 0 && d <= lastTd).map(([d, t]) => ({d, ev: t, why: 'NYSE schedule', hol: true}));
  const rows = [...ec, ...hol].sort((a, b) => a.d.localeCompare(b.d));
  $('#econ').innerHTML = rows.length ? rows.map(e => `<li class="${e.imp === 'High' ? 'hi' : ''}${e.hol ? ' hol' : ''}"><time>${esc(dWk(e.d))}</time><span>${esc(e.ev)} ${impTag(e.imp)}<small>${esc(e.why)}${e.hol ? '' : ' · ' + whenTxt(e.d)}</small></span></li>`).join('')
    : `<li><span></span><span>No Fed decisions or major US data in the next 10 trading days.</span></li>`;
  if (ec.length && (D.extras?.sources?.econ ?? '').startsWith('demo')) $('#econ').insertAdjacentHTML('beforeend', '<li><span></span><span class="note">Sample data-release dates for the demo. Fed dates are the real schedule; live releases come from FRED.</span></li>');
  $('#econ-title').textContent = 'Economic calendar';
  const byDay = {};
  for (const s of S) if (s.e && s.ed >= 0) (byDay[s.e] ??= []).push(s);
  const days = Object.keys(byDay).sort();
  const n14 = S.filter(s => s.ed != null && s.ed >= 0 && s.ed <= 14).length;
  $('#earn-title').textContent = days.length ? `Earnings: ${n14} in the next 2 weeks` : 'Earnings ahead';
  const eChip = s => `<a class="chip ${vCls(s)}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs ?? '–'} · ${esc(s.ew || 'time not announced')}">${esc(s.t)}</a>`;
  const SLOTS = [['before open', 'Before open', 'bmo'], ['after close', 'After close', 'amc'], ['', 'Time not announced', 'tna']];
  $('#earn').innerHTML = days.length ? days.slice(0, 8).map(d => `<div class="eday"><b>${esc(dLong(d))}</b>${SLOTS.map(([k, lbl, c]) => {
      const a = byDay[d].filter(s => (k ? s.ew === k : !['before open', 'after close'].includes(s.ew))).sort((x, y) => (y.rs ?? 0) - (x.rs ?? 0));
      return a.length ? `<div class="eslot ${c}"><span class="etag">${lbl} <small>${a.length}</small></span><div class="chips">${a.map(eChip).join('')}</div></div>` : '';
    }).join('')}</div>`).join('')
    : '<div class="empty">No earnings dates loaded.</div>';
}
function idxExtras() {
  const dd = X().dist ?? {}, pc = X().putcall;
  const ddTxt = n => n == null ? '–' : n <= 3 ? 'normal' : n <= 5 ? 'caution' : 'heavy selling';
  const box = (lbl, v, note, cls, w = '') => `<div class="rd ${w}"><span>${esc(lbl)}</span><b>${esc(v)}</b><em class="${cls}">${esc(note)}</em></div>`;
  $('#idx-extra').innerHTML =
    box('S&P 500 distribution days', dd['^GSPC']?.count ?? '–', `last 25 sessions: ${ddTxt(dd['^GSPC']?.count)}`, dd['^GSPC']?.count > 5 ? 'neg' : dd['^GSPC']?.count <= 3 ? 'pos' : '') +
    box('Nasdaq distribution days', dd['^IXIC']?.count ?? '–', `last 25 sessions: ${ddTxt(dd['^IXIC']?.count)}`, dd['^IXIC']?.count > 5 ? 'neg' : dd['^IXIC']?.count <= 3 ? 'pos' : '');
}
function news() {
  const n = X().news;
  const item = x => `<li><time>${esc(new Date(x.ts).toLocaleString('en-US', {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}</time><span><a href="${/^https?:\/\//.test(x.url) ? esc(x.url) : '#'}" target="_blank" rel="noopener">${esc(x.h.replace(/ [-–|] (Reuters|CNBC|Bloomberg|MarketWatch)$/i, ''))}</a><small>${esc(x.src)}</small></span></li>`;
  $('#news-list').innerHTML = n?.length ? n.slice(0, 8).map(item).join('') + (n.length > 8 ? `<li class="news-more"><details><summary>${n.length - 8} more headlines</summary><ul class="evlist">${n.slice(8).map(item).join('')}</ul></details></li>` : '')
    : `<li><span></span><span>No headlines loaded. Add a free Finnhub API key (FINNHUB_KEY) to the data job to show the latest market news here.</span></li>`;
}

/* ---------- scanners ---------- */
const secOpts = () => '<option value="">All sectors</option>' + [...new Set(S.map(s => s.sec))].sort().map(s => `<option>${esc(s)}</option>`).join('');
function momentum() {
  const lb = $('#mom-lb').value, th = +$('#mom-th').value || 0, sec = $('#mom-sec').value;
  const pool = S.filter(s => !sec || s.sec === sec);
  const rows = pool.filter(s => s[lb] != null && s[lb] >= th);
  $('#mom-count').innerHTML = `<b>${rows.length}</b> of ${pool.length} stocks gained ${th}% or more over ${esc($('#mom-lb').selectedOptions[0].text)}.`;
  tables['mom-tbl'] && (tables['mom-tbl'].sortKey = lb);
  table('mom-tbl', rows, ['t', 'ind', 'px', lb, 'r63', 'rs'], lb);
  const g = {};
  for (const s of pool) { (g[s.ind] ??= [0, 0])[1]++; if (s[lb] != null && s[lb] >= th) g[s.ind][0]++; }
  const gr = Object.entries(g).filter(([, v]) => v[1] >= 3 && v[0]).map(([k, v]) => ({k, p: 100 * v[0] / v[1], c: v[0], n: v[1]})).sort((a, b) => b.p - a.p).slice(0, 12);
  $('#mom-groups').innerHTML = gr.map(r => `<div class="bar" style="grid-template-columns:minmax(0,1fr) minmax(0,.8fr) 3.5em"><span class="n" title="${esc(r.k)}">${esc(r.k)}</span><div class="t"><i style="width:${r.p}%"></i></div><span class="v">${r.c}/${r.n}</span></div>`).join('') || '<div class="empty">No group has movers at this setting.</div>';
}
function nearHighs() {
  const ty = $('#nh-type').value, pct = +$('#nh-pct').value, today = $('#nh-today').checked, sec = $('#nh-sec').value;
  $('#nh-pv').textContent = pct + '%';
  const dk = {52: 'd52', '6m': 'd6m', '3m': 'd3m', '1m': 'd1m'}[ty], hk = {52: 'h52', '6m': 'h6m', '3m': 'h3m', '1m': 'h1m'}[ty];
  const rows = S.filter(s => (!sec || s.sec === sec) && (today ? s[hk] : s[dk] <= pct)).map(s => ({...s, dsel: s[dk]}));
  const label = $('#nh-type').selectedOptions[0].text.toLowerCase();
  $('#nh-count').innerHTML = today ? `<b>${rows.length}</b> stocks made a new ${esc(label)} high today.` : `<b>${rows.length}</b> stocks close within ${pct}% of their ${esc(label)} high.`;
  if (tables['nh-tbl']) tables['nh-tbl'].desc = false;
  table('nh-tbl', rows, ['t', 'ind', 'px', 'c1', 'dsel', 'r63', 'rs', 'ed'], 'dsel', false);
  store.set('nh', {ty, pct, today});
}
function shortList() {
  const mx = +$('#sh-max').value, sec = $('#sh-sec').value, dn200 = $('#sh-200').checked, onlySet = $('#sh-set').checked;
  $('#sh-v').textContent = mx;
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), n = g.length;
  const rows = S.filter(s => s.rs != null && s.rs <= mx && !s.a50 && (s.dv ?? 0) >= 20 && (!sec || s.sec === sec) && (!dn200 || (!s.a200 && s.u200 === false)))
    .map(s => { const vd = window.BPVerdict(s), x = byG.get(s.ind); return {...s, vd, vds: {short: 4, sw: 3, neu: 2, bad: 1, good: 0}[vd.lv] ?? 1, gr: x?.rank ?? null, gn: n}; })
    .filter(s => !onlySet || s.vd.lv === 'short');
  const nSet = rows.filter(s => s.vd.lv === 'short').length;
  $('#sh-count').innerHTML = `<b>${rows.length}</b> weak stocks (RS ${mx} or lower, below the 50-day${dn200 ? ', below a falling 200-day' : ''}, $20M+ a day); <b>${nSet}</b> have a short setup today.`;
  table('sh-tbl', rows, ['t', 'vds', 'ind', 'grp', 'px', 'c1', 'rs', 'trd', 'r20', 'r63', 'x50', 'adr', 'rv', 'ed'], 'vds');
}
function rsList() {
  const mn = +$('#rs-min').value, sec = $('#rs-sec').value, a200 = $('#rs-200').checked;
  $('#rs-v').textContent = mn;
  const rows = S.filter(s => s.rs != null && s.rs >= mn && (!sec || s.sec === sec) && (!a200 || s.a200));
  $('#rs-count').innerHTML = `<b>${rows.length}</b> stocks rated ${mn} or higher.`;
  table('rs-tbl', rows, ['t', 'ind', 'px', 'rs', 'vars', 'adr', 'rv', 'x50', 'r63', 'r126', 'd52', 'ed'], 'rs');
}

/* ---------- session log ---------- */
const LOGC = [['d', 'Date'], ['score', 'Score'], ['regime', 'Regime'], ['adv', 'Adv'], ['dec', 'Dec'], ['p50', '>50d %'], ['p200', '>200d %'], ['nh52', '52w hi'], ['nl52', '52w lo'], ['mcc', 'McC'], ['thrust', 'Thrust']];
function sessionLog() {
  const rows = H.slice(-10).reverse();
  $('#log-tbl').innerHTML = `<table><thead><tr>${LOGC.map(([k, h]) => `<th class="${k === 'd' || k === 'regime' ? '' : 'num'}" style="cursor:default">${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr>${LOGC.map(([k]) => k === 'd' ? `<td>${esc(dShort(r.d))}</td>` : k === 'regime' ? `<td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;background:${regColor(r.score)}"></i>${esc(r.regime)}</td>` : `<td class="num">${esc(k === 'score' || k === 'mcc' ? fmt(r[k], 0) : r[k])}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
}

/* ---------- copy / export ---------- */
const csv = (rows, keys) => [keys.join(','), ...rows.map(r => keys.map(k => { const v = r[k] ?? ''; return /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v; }).join(','))].join('\n');
const STOCK_KEYS = ['t', 'n', 'sec', 'ind', 'px', 'c1', 'r5', 'r20', 'r63', 'r126', 'r252', 'd52', 'rs'];
const EXPORTS = {
  'lead-csv': () => csv(leadRows.flatMap(r => r.a.map(s => ({group: r.k, ticker: s.t, name: s.n, freshest_high: FRESH_TXT[fresh(s)], rs: s.rs, r20: s.r20, off_52w_high: s.d52, earnings: s.e ?? ''}))), ['group', 'ticker', 'name', 'freshest_high', 'rs', 'r20', 'off_52w_high', 'earnings']),
  'lead-tv': () => leadRows.map(r => r.names.length ? `###${r.k.replace(/,/g, ' ')},${r.names.join(',')}` : '').filter(Boolean).join(','),
  'mom-csv': () => csv(tables['mom-tbl']?.sorted ?? [], STOCK_KEYS), 'mom-tv': () => (tables['mom-tbl']?.sorted ?? []).map(s => s.t).join(','),
  'nh-csv': () => csv(tables['nh-tbl']?.sorted ?? [], STOCK_KEYS), 'nh-tv': () => (tables['nh-tbl']?.sorted ?? []).map(s => s.t).join(','),
  'sh-csv': () => csv(tables['sh-tbl']?.sorted ?? [], STOCK_KEYS), 'sh-tv': () => (tables['sh-tbl']?.sorted ?? []).map(s => s.t).join(','),
  'rs-csv': () => csv(tables['rs-tbl']?.sorted ?? [], STOCK_KEYS), 'rs-tv': () => (tables['rs-tbl']?.sorted ?? []).map(s => s.t).join(','),
  'etf-csv': () => etfView === 'hold' ? csv(etfHoldRows.flatMap(({e, shown}) => shown.map(h => ({etf: e.sym, etf_name: e.name, ticker: h.t, name: h.s.n, weight: h.w ?? '', rs: h.s.rs, freshest_high: FRESH_TXT[fresh(h.s)], r20: h.s.r20, r63: h.s.r63, off_52w_high: h.s.d52}))), ['etf', 'etf_name', 'ticker', 'name', 'weight', 'rs', 'freshest_high', 'r20', 'r63', 'off_52w_high']) : csv(D.etfs ?? [], ['grp', 'sym', 'name', 'last', 'c1', 'r5', 'r20', 'r63', 'r126', 'ytd', 'vs', 'd52', 'rs']),
  'etf-tv': () => etfView === 'hold' ? etfHoldRows.filter(r => r.shown.length).map(({e, shown}) => `###${(e.sym + ' ' + e.name).replace(/,/g, ' ')},${shown.map(h => h.t).join(',')}`).join(',') : [...new Set((D.etfs ?? []).map(e => e.grp))].map(g => `###${g.replace(/,/g, ' ')},` + D.etfs.filter(e => e.grp === g).map(e => e.sym).join(',')).join(','),
  'log-csv': () => csv(H.slice(-10).reverse(), LOGC.map(c => c[0])),
};
const toast = m => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 2200); };
/* Download a file (TradingView .txt watchlist or .csv). Falls back to the clipboard where downloads are blocked (preview windows). */
const FILE_NAMES = {sh: 'Short setups', lead: 'Industry groups', etf: 'ETFs', rs: 'RS leaders', nh: 'New highs', mom: 'Momentum', log: 'Session log'};
async function saveFile(text, name, ext, btn) {
  const fn = `${name.replace(/[^\w+ -]/g, '').trim().replace(/\s+/g, '-')}_${todayStr()}.${ext}`;
  const n = ext === 'txt' ? text.split(',').filter(x => x && !x.startsWith('###')).length : text.split('\n').length - 1;
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: ext === 'csv' ? 'text/csv' : 'text/plain'})); a.download = fn;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(ext === 'txt' ? `Saved ${fn} (${n} tickers). TradingView: watchlist menu → Import list…` : `Saved ${fn} (${n} rows)`);
    if (window.self === window.top) return;
  } catch { /* fall through to clipboard */ }
  const box = btn && $('.copybox', btn.closest('.panel'));
  try { await navigator.clipboard.writeText(text); toast('Download blocked here, so the list was copied to the clipboard instead'); }
  catch { if (box) { box.value = text; box.style.display = 'block'; box.select(); } toast('Download blocked: text is selected below, press Ctrl/Cmd+C'); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  const k = b.dataset.copy, [pre, ext] = k.split('-');
  const name = pre === 'etf' && etfView === 'hold' ? 'ETF stocks by RS' : FILE_NAMES[pre] ?? pre;
  saveFile(EXPORTS[k](), name, ext === 'tv' ? 'txt' : 'csv', b);
});

/* ---------- position sizer ---------- */
let side = 'long';
function sizer(from) {
  const entry = +$('#sz-entry').value, acct = +$('#sz-acct').value, riskP = +$('#sz-risk').value, capP = +$('#sz-cap').value;
  if (from === 'pct' && entry > 0) { const p = +$('#sz-stoppct').value; $('#sz-stop').value = (entry * (side === 'long' ? 1 - p / 100 : 1 + p / 100)).toFixed(2); }
  const stop = +$('#sz-stop').value;
  const per = side === 'long' ? entry - stop : stop - entry;
  if (from !== 'pct' && entry > 0) $('#sz-stoppct').value = (100 * per / entry).toFixed(2);
  const out = $('#sz-dl');
  if (!(entry > 0 && per > 0 && acct > 0)) {
    $('#sz-shares').textContent = '–'; out.innerHTML = $('#sz-ld').innerHTML = '';
    $('#sz-why').textContent = side === 'long' ? 'For a long trade the stop must be below the entry.' : 'For a short trade the stop must be above the entry.'; return;
  }
  const riskAmt = acct * riskP / 100, byRisk = Math.floor(riskAmt / per), byCap = Math.floor(acct * capP / 100 / entry);
  const sh = Math.max(0, Math.min(byRisk, byCap)), val = sh * entry, R = per;
  $('#sz-shares').textContent = sh.toLocaleString('en-US');
  const tgt = k => fmt(side === 'long' ? entry + k * R : entry - k * R, 2);
  out.innerHTML = [['Position value', money(val)], ['% of account', fmt(100 * val / acct) + '%'], ['Dollars at risk', money(sh * per)], ['Risk per share', '$' + fmt(per, 2)],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  $('#sz-ld').innerHTML = [['Stop', stop, 'r'], ['Entry', entry, 'e'], ['1R', +tgt(1), 't'], ['2R', +tgt(2), 't'], ['3R', +tgt(3), 't']].map(([l, v, c]) => `<li class="${c}"><span>${l}</span><b>$${fmt(v, 2)}</b><small>${l === 'Entry' ? '' : `${v === stop ? '−' : '+'}${money(Math.abs(v - entry) * sh).replace('-', '')}`}</small></li>`).join('');
  $('#sz-why').textContent = byCap < byRisk ? `Capped by the ${capP}% capital limit; risk alone would allow ${byRisk.toLocaleString()} shares.` : `Set by your ${riskP}% risk: ${money(riskAmt)} divided by $${fmt(per, 2)} per share.`;
  store.set('sz', {entry, stop, acct, riskP, capP, side});
}

/* ---------- boot ---------- */
function bind() {
  $$('#range button').forEach(b => b.onclick = () => setRange(+b.dataset.n));
  $$('#lead-group button').forEach(b => b.onclick = () => { leadGroup = b.dataset.g; $$('#lead-group button').forEach(x => x.setAttribute('aria-pressed', x === b)); leaders(); });
  $$('#etf-view button').forEach(b => b.onclick = () => { etfView = b.dataset.v; $$('#etf-view button').forEach(x => x.setAttribute('aria-pressed', x === b)); etfs(); });
  ['#etf-minrs', '#etf-find', '#etf-open'].forEach(q => $(q).addEventListener('input', etfs));
  const setPer = v => { $('#etf-per').value = v; store.set('etf.per', v); $$('#etf-perseg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); };
  setPer(store.get('etf.per', 'r20'));
  $$('#etf-perseg button').forEach(b => b.onclick = () => { setPer(b.dataset.v); etfs(); });
  ['#lead-sort', '#lead-find', '#lead-open'].forEach(q => $(q).addEventListener('input', leaders));
  $('#groups-btn').onclick = () => { groupsAll = true; leaders(); };
  ['#mom-lb', '#mom-th', '#mom-sec'].forEach(s => $(s).addEventListener('input', momentum));
  ['#nh-type', '#nh-pct', '#nh-today', '#nh-sec'].forEach(s => $(s).addEventListener('input', nearHighs));
  ['#rs-min', '#rs-sec', '#rs-200'].forEach(s => $(s).addEventListener('input', rsList));
  ['#sh-max', '#sh-sec', '#sh-200', '#sh-set'].forEach(s => $(s).addEventListener('input', shortList));
  ['#sz-entry', '#sz-stop', '#sz-acct', '#sz-risk', '#sz-cap'].forEach(s => $(s).addEventListener('input', () => sizer()));
  $('#sz-stoppct').addEventListener('input', () => sizer('pct'));
  $$('#sz-quick button').forEach(b => b.onclick = () => { $('#sz-stoppct').value = b.dataset.p; sizer('pct'); });
  $$('#sz-side button').forEach(b => b.onclick = () => { side = b.dataset.s; $$('#sz-side button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#sz-shares').previousElementSibling.textContent = side === 'long' ? 'Shares to buy' : 'Shares to sell short'; sizer('pct'); });
}
function restore() {
  const nh = store.get('nh', null); if (nh) { $('#nh-type').value = nh.ty; $('#nh-pct').value = nh.pct; $('#nh-today').checked = nh.today; }
  const sz = store.get('sz', null);
  if (sz) { $('#sz-entry').value = sz.entry; $('#sz-stop').value = sz.stop; $('#sz-acct').value = sz.acct; $('#sz-risk').value = sz.riskP; $('#sz-cap').value = sz.capP; }
}
load().then(data => {
  D = data; H = D.history; S = D.stocks;
  $('#loading').remove(); $$('main section').forEach(s => s.hidden = false);
  $$('.secsel').forEach(s => s.innerHTML = secOpts());
  restore(); bind(); hero(); buildCharts(); setRange([63, 126, 260].includes(range) ? range : 126);
  buildStatus(); attachEarnings(); signals(); indexes(); idxExtras(); events(); news(); sectors(); etfs(); breadthToday(); leaders(); momentum(); nearHighs(); rsList(); sessionLog(); sizer();
  window.BP = {saveFile, D, S, H, $, $$, esc, fmt, sgn, pctCls, tv, chip, fresh, rsBadge, med, spark, dShort, dLong, parseD, regColor, REG, niceStep, csv, toast, daysTo, todayStr, X, table, sig: () => SIG, upcoming, dWk, whenTxt, impTag, tradingDaysAhead, isHoliday, store};
  etfMap(); events();   // redraw verdict-coloured chips now that the verdict can run
  const views = {main: '#v-main'}, built = {main: true};   // one page: rotation and history live in the main page
  let curView = 'main';
  const secsOf = v => [...$(views[v]).children].filter(e => e.tagName === 'SECTION' && !e.classList.contains('gone'));
  const showSection = (v, id, scrollTo) => {
    const secs = secsOf(v);
    if (id !== 'all' && !secs.some(x => x.id === id)) id = secs[0].id;
    secs.forEach(x => x.classList.toggle('off', id !== 'all' && x.id !== id));
    $$(`.side nav[data-for="${v}"] a`).forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + id));
    const links = $$(`.side nav[data-for="${v}"] a:not(.all)`).filter(a => !a.dataset.goto), act = links.find(a => a.getAttribute('href') === '#' + id);
    if (act) $('#side').scrollLeft = act.offsetLeft - 40;
    const i = links.indexOf(act), pv = links[i - 1], nx = links[i + 1];
    $('#secnav').innerHTML = id === 'all' || !act ? '' : `${pv ? `<a class="btn" href="${pv.getAttribute('href')}">&larr; ${esc(pv.textContent)}</a>` : '<span></span>'}${nx ? `<a class="btn" href="${nx.getAttribute('href')}">${esc(nx.textContent)} &rarr;</a>` : ''}`;
    store.set('sec.' + v, id);
    try { history.replaceState(null, '', id === 'all' ? location.pathname + location.search : '#' + id); } catch {}
    if (scrollTo) scrollTo.scrollIntoView(); else window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize'));
  };
  const setView = (v, sec, scrollTo) => {
    if (!views[v]) v = 'main';
    curView = v;
    if (!built[v]) { built[v] = true; try { window.BPViews?.[v]?.(); } catch (e) { console.error(e); } try { window.BPTake?.(v); } catch (e) { console.error(e); } }
    for (const [k, sel] of Object.entries(views)) $(sel).hidden = k !== v;
    $$('.side nav').forEach(n => n.hidden = n.dataset.for !== v);
    $$('#viewsw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
    store.set('view', v);
    showSection(v, sec ?? store.get('sec.' + v, secsOf(v)[0].id), scrollTo);
  };
  // go to any in-page anchor: switch view + section as needed
  const goTo = id => {
    if (id === 'all') return showSection(curView, 'all');
    const el = document.getElementById(id); if (!el) return false;
    const v = Object.keys(views).find(k => el.closest(views[k])); if (!v) return false;
    const sec = el.closest('main > section');
    const pane = el.closest('.scr-pane'); if (pane) window.BPScr?.(pane.dataset.p);
    setView(v, sec.id, el !== sec ? el : null);
    return true;
  };
  for (const v of ['rot', 'hist']) { try { window.BPViews?.[v]?.(); } catch (e) { console.error(e); } }
  try { window.BPClean?.(); window.BPJournal?.(); window.BPEdu?.(); window.BPMega?.(); window.BPMonitor?.(); window.BPBursts?.(); window.BPGrades?.(); shortList(); window.BPMoney?.(); window.BPThemes?.(); window.BPAI?.(); window.BPDecide?.(); window.BPChaseStrip?.(); window.BPPullbacks?.(); window.BPFlow?.(); window.BPHeavy?.(); window.BPTidy?.(); window.BPTake?.('main'); } catch (e) { console.error(e); }
  ['#sz-acct', '#sz-risk', '#sz-cap'].forEach(q => $(q).addEventListener('change', () => { try { window.BPIdeas?.(); window.BPFlow?.(); } catch (e) { console.error(e); } }));
  BP.setView = setView; BP.goTo = goTo;
  $$('#viewsw button').forEach(b => b.onclick = () => setView(b.dataset.view));
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || a.getAttribute('href').length < 2) return;
    if (goTo(a.getAttribute('href').slice(1)) !== false) e.preventDefault();
  });
  const fitHeader = () => document.documentElement.style.setProperty('--hh', $('.top').offsetHeight + 'px');
  new ResizeObserver(fitHeader).observe($('.top')); fitHeader();
  const h0 = location.hash.slice(1);
  if (!(h0 && goTo(h0) !== false)) setView(store.get('view', 'main'));
}).catch(err => {
  $('#loading').textContent = `Could not load data/us.json (${err.message}). Run "python pipeline/build_data.py --demo" to create it.`;
});
}
