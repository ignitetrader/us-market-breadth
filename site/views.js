{
/* NYSE full-day holidays and early closes (verify at nyse.com) */
window.NYSE_HOLIDAYS = [
  ['2026-11-26', 'Thanksgiving: market closed'], ['2026-11-27', 'Early close 1:00 pm ET'],
  ['2026-12-24', 'Christmas Eve: early close 1:00 pm ET'], ['2026-12-25', 'Christmas: market closed'],
  ['2027-01-01', "New Year's Day: market closed"], ['2027-01-18', 'Martin Luther King Jr. Day: market closed'],
  ['2027-02-15', "Presidents' Day: market closed"], ['2027-03-26', 'Good Friday: market closed'],
  ['2027-05-31', 'Memorial Day: market closed'], ['2027-06-18', 'Juneteenth (observed): market closed'],
  ['2027-07-05', 'Independence Day (observed): market closed'], ['2027-09-06', 'Labor Day: market closed'],
  ['2027-11-25', 'Thanksgiving: market closed'], ['2027-11-26', 'Early close 1:00 pm ET'],
  ['2027-12-24', 'Christmas (observed): market closed'],
  ['2028-01-17', 'Martin Luther King Jr. Day: market closed'], ['2028-02-21', "Presidents' Day: market closed"],
  ['2028-04-14', 'Good Friday: market closed'],
].map(([d, t]) => [d, t]);

const V = window.BPViews = {};
const B = () => window.BP;
const copyOut = async (btn, text) => {
  const {toast, $} = B(), box = $('.copybox', btn.closest('.panel'));
  try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); if (box) box.style.display = 'none'; }
  catch { if (box) { box.value = text; box.style.display = 'block'; box.select(); } toast('Clipboard blocked: text is selected below, press Ctrl/Cmd+C'); }
};
const median = a => { const b = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

/* ============================ SECTOR ROTATION ============================ */
V.rot = () => {
  const {D, S, H, $, $$, esc, fmt, sgn, pctCls, tv, chip, rsBadge, regColor, REG, dShort, dLong} = B();
  const R = D.rotation ?? {groups: [], top: 7, tiers: null};
  const G = R.groups, TOP = R.top ?? 7, top = G.filter(g => g.rank <= TOP);
  const byG = {};
  for (const s of S) (byG[s.ind] ??= []).push(s);
  const stats = g => {
    const a = byG[g] ?? [];
    return {a, n: a.length, lead: a.filter(s => s.rs >= 80).length, near: a.filter(s => s.d52 != null && s.d52 <= 5).length,
      setups: a.filter(s => s.sd || s.sw).length, c1: median(a.map(s => s.c1)), r5: median(a.map(s => s.r5)), r20: median(a.map(s => s.r20)),
      r252: median(a.map(s => s.r252)), d52: median(a.map(s => s.d52)), a50: a.length ? 100 * a.filter(s => s.a50).length / a.length : 0,
      up: a.filter(s => s.c1 > 0).length, dn: a.filter(s => s.c1 < 0).length};
  };
  const topSet = new Set(top.map(g => g.g));
  const L = H.at(-1), P = H.at(-2) ?? L;

  // ---- the read
  const ix = s => (D.etfs ?? []).find(e => e.sym === s) ?? (D.indices ?? []).find(i => i.sym === s);
  const spx = (D.indices ?? []).find(i => i.sym === '^GSPC');
  const lead = top[0] ? stats(top[0].g) : null;
  $('#r-title').textContent = top[0] ? `${top[0].g} leads the market's industry groups` : 'Sector rotation';
  $('#r-readtext').innerHTML = `<p>${fmt(L.p50, 0)}% of stocks are above their 50-day average. ${L.nh1m} made 1-month highs against ${L.nl1m} lows; ${L.nh6m} made 6-month highs against ${L.nl6m} lows.</p>` +
    (top[0] ? `<p>The strongest group is <b>${esc(top[0].g)}</b> (score ${fmt(top[0].score, 0)}, ${top[0].weeks} week${top[0].weeks === 1 ? '' : 's'} in the top ${TOP}), with ${lead.lead} of ${lead.n} stocks rated RS 80+. ` +
      `${top.filter(g => g.prev == null || g.prev > TOP).length} of today's top ${TOP} are new this week.</p>` : '') +
    (spx ? `<p>The S&amp;P 500 is ${spx.d52 < 0.5 ? 'at' : fmt(spx.d52) + '% below'} its 52-week high.</p>` : '');
  $('#r-strip').innerHTML = ['SPY', 'QQQ', 'DIA', 'IWM', 'MDY', 'RSP'].map(s => ix(s)).filter(Boolean).map(e =>
    `<span><b>${esc(e.sym)}</b> ${esc(e.name)} <span class="${pctCls(e.c1)}">${sgn(e.c1)}%</span></span>`).join('');

  // ---- top 7
  const supL = a50 => a50 >= 70 ? ['strong', 'var(--up)', '#fff'] : a50 >= 50 ? ['some', 'var(--g1)', 'var(--ink)'] : ['thin', 'var(--g0)', 'var(--ink)'];
  const mv = g => g.prev == null ? '<span class="mv" style="color:var(--acc)">new</span>' : g.prev === g.rank ? '<span class="mv" style="color:var(--mute)">=</span>'
    : g.prev > g.rank ? `<span class="mv pos">▲ from ${g.prev}</span>` : `<span class="mv neg">▼ from ${g.prev}</span>`;
  const sparkS = h => { const v = h.map(x => x ?? 0), n = v.length - 1; return `<svg class="spark" style="width:70px;height:22px" viewBox="0 0 100 28" preserveAspectRatio="none"><polyline fill="none" stroke="var(--up)" stroke-width="1.5" vector-effect="non-scaling-stroke" points="${v.map((x, i) => `${(100 * i / n).toFixed(1)},${(27 - 26 * x / 100).toFixed(1)}`).join(' ')}"/></svg>`; };
  $('#r-top-title').textContent = top.length ? `Top ${TOP} groups: ${top.slice(0, 3).map(g => g.g).join(', ')} lead` : 'Top groups';
  $('#r-top7').innerHTML = `<table class="t7"><thead><tr><th style="cursor:default">#</th><th style="cursor:default">Group</th><th style="cursor:default">Weeks in top ${TOP}</th><th class="num" style="cursor:default">Leaders</th><th class="num" style="cursor:default">Near high</th><th class="num" style="cursor:default">Setups</th><th class="num" style="cursor:default">1D</th><th class="num" style="cursor:default">1W</th><th class="num" style="cursor:default">1M</th><th style="cursor:default">Support</th><th class="num" style="cursor:default">Score</th><th style="cursor:default">13 weeks</th></tr></thead><tbody>` +
    top.map(g => { const t = stats(g.g), sp = supL(t.a50); return `<tr><td><span class="rk">${g.rank}</span></td><td><b>${esc(g.g)}</b> <small style="color:var(--mute)">${t.n} stocks</small><br>${mv(g)}</td><td class="num">${g.weeks}</td>` +
      `<td class="num">${t.lead}/${t.n}</td><td class="num">${t.near}</td><td class="num">${t.setups}</td>` +
      ['c1', 'r5', 'r20'].map(k => `<td class="num"><span class="${pctCls(t[k])}">${sgn(t[k])}%</span></td>`).join('') +
      `<td><span class="sup" style="background:${sp[1]};color:${sp[2]}">${sp[0]}</span></td><td class="num"><div class="scorebar"><b>${fmt(g.score, 0)}</b><span><i style="width:${g.score}%"></i></span></div></td><td>${sparkS(g.hist)}</td></tr>`; }).join('') + '</tbody></table>';

  // ---- highs vs lows table
  $('#r-hl-title').textContent = `Net new highs: ${sgn(L.nh1m - L.nl1m, 0)} (1M), ${sgn(L.nh52 - L.nl52, 0)} (52W)`;
  $('#r-hltbl').innerHTML = `<table><thead><tr><th style="cursor:default">Window</th><th class="num" style="cursor:default">New lows</th><th class="num" style="cursor:default">Net</th><th class="num" style="cursor:default">New highs</th><th class="num" style="cursor:default">Yesterday's net</th></tr></thead><tbody>` +
    [['1 month', 'nh1m', 'nl1m'], ['6 months', 'nh6m', 'nl6m'], ['52 weeks', 'nh52', 'nl52']].map(([l, h, lo]) =>
      `<tr><td>${l}</td><td class="num neg">${L[lo]}</td><td class="num"><b class="${pctCls(L[h] - L[lo])}">${sgn(L[h] - L[lo], 0)}</b></td><td class="num pos">${L[h]}</td><td class="num"><span class="${pctCls(P[h] - P[lo])}">${sgn(P[h] - P[lo], 0)}</span></td></tr>`).join('') + '</tbody></table>';

  // ---- sessions heat
  const heat = n => {
    const rows = H.slice(-n), strong = rows.filter(r => r.score >= 50).length;
    $('#r-heat-title').textContent = `${strong} of the last ${rows.length} sessions read constructive or better`;
    $('#r-heat').innerHTML = rows.map(x => `<div title="${esc(dLong(x.d))}: score ${fmt(x.score, 0)}, ${esc(x.regime)}" style="background:${regColor(x.score)}"></div>`).join('');
    $$('#r-heat-rng button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n));
  };
  $$('#r-heat-rng button').forEach(b => b.onclick = () => heat(+b.dataset.n));
  heat(126);
  $('#r-heat-legend').innerHTML = REG.map(r => `<span><i style="background:${r.c}"></i>${esc(r.k)}</span>`).join('');

  // ---- money flow by size
  const T = R.tiers;
  if (T?.length) {
    const best = T.reduce((a, b) => b.points > a.points || (b.points === a.points && b.r20 > a.r20) ? b : a);
    const capTxt = t => t.hi == null ? `$${t.lo / 1e9}B+` : t.lo === 0 ? `under $${t.hi / 1e9}B` : `$${t.lo / 1e9}–${t.hi / 1e9}B`;
    $('#r-flow-title').textContent = `Money is favouring ${best.tier.toLowerCase()} stocks (${best.points} of 24 points)`;
    const rows = [['Points (of 24)', t => `<b>${t.points}</b>`], ['Net money, 20 days', t => `<span class="${pctCls(t.flow20)}">${t.flow20 >= 0 ? '+' : '−'}$${fmt(Math.abs(t.flow20), 1)}B</span>`],
      ['Net money, 5 days', t => `<span class="${pctCls(t.flow5)}">${t.flow5 >= 0 ? '+' : '−'}$${fmt(Math.abs(t.flow5), 1)}B</span>`],
      ['1-month return (median)', t => `<span class="${pctCls(t.r20)}">${sgn(t.r20)}%</span>`], ['1-week return (median)', t => `<span class="${pctCls(t.r5)}">${sgn(t.r5)}%</span>`],
      ['Above 20-day average', t => `${fmt(t.a20, 0)}%`], ['Above 10-day average', t => `${fmt(t.a10, 0)}%`],
      ['Share of trading, 5 days', t => `${fmt(t.share5)}%`], ['Change in share vs prior 5 days', t => `<span class="${pctCls(t.shareChg)}">${sgn(t.shareChg, 2)} pts</span>`], ['Stocks', t => t.n]];
    $('#r-flowtbl').innerHTML = `<table class="flow"><thead><tr><th style="cursor:default"></th>${T.map(t => `<th class="${t === best ? 'lead' : ''}" style="cursor:default">${esc(t.tier)}<br><small>${capTxt(t)}</small></th>`).join('')}</tr></thead><tbody>` +
      rows.map(([l, f]) => `<tr><td>${l}</td>${T.map(t => `<td class="${t === best ? 'lead' : ''}">${f(t)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  } else $('#r-flowtbl').innerHTML = '<div class="empty">Market cap data was not available in this build (it comes from the Nasdaq stock list).</div>';

  // ---- strongest in top 7
  const strongLists = top.map(g => ({g, a: [...(byG[g.g] ?? [])].filter(s => s.rs != null).sort((a, b) => b.rs - a.rs).slice(0, 6)}));
  const pc = v => `<span class="${pctCls(v)}">${sgn(v)}%</span>`;
  $('#r-strongtbl').innerHTML = strongLists.map(({g, a}) => `<div class="card"><h3><span class="rk" style="width:22px;height:22px;font-size:11px;margin-right:6px">${g.rank}</span>${esc(g.g)}</h3><table><thead><tr><th style="cursor:default">Stock</th><th class="num" style="cursor:default">RS</th><th class="num" style="cursor:default">1D</th><th class="num" style="cursor:default">1W</th><th class="num" style="cursor:default">From high</th><th class="num" style="cursor:default">$M/day</th></tr></thead><tbody>` +
    a.map(s => `<tr><td><a href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)}">${esc(s.t)}</a></td><td class="num">${rsBadge(s.rs)}</td><td class="num">${pc(s.c1)}</td><td class="num">${pc(s.r5)}</td><td class="num">−${fmt(s.d52)}%</td><td class="num">${s.dv == null ? '–' : Math.round(s.dv).toLocaleString()}</td></tr>`).join('') + '</tbody></table></div>').join('');

  // ---- setups
  const order = g => topSet.has(g) ? G.find(x => x.g === g).rank : 100 + (G.find(x => x.g === g)?.rank ?? 999);
  const daily = S.filter(s => s.sd), dg = {};
  for (const s of daily) (dg[s.ind] ??= []).push(s);
  const dgs = Object.keys(dg).sort((a, b) => order(a) - order(b));
  $('#r-daily-title').textContent = `Daily setups: ${daily.length} stocks across ${dgs.length} groups`;
  $('#r-dailylist').innerHTML = dgs.map(g => `<div class="dgrp"><b>${esc(g)}</b>${topSet.has(g) ? '<span class="tag7">Top 7</span>' : ''}<div class="chips">${dg[g].sort((a, b) => (b.rs ?? 0) - (a.rs ?? 0)).map(s => chip(s).replace(/<\/a>$/, `<span class="k">${s.sd === 'tight' ? 'T' : 'P'}</span><span class="r">${s.rs ?? '–'}</span></a>`)).join('')}</div></div>`).join('') || '<div class="empty">No daily setups today.</div>';
  const weekly = S.filter(s => s.sw).sort((a, b) => order(a.ind) - order(b.ind) || (b.rs ?? 0) - (a.rs ?? 0));
  $('#r-weekly-title').textContent = `Weekly setups: ${weekly.length} stocks 3 weeks tight`;
  $('#r-weeklylist').innerHTML = weekly.map(s => `<li><a href="${tv(s.t)}" target="_blank" rel="noopener"><b>${esc(s.t)}</b></a> <small>${esc(s.ind)} · RS ${s.rs ?? '–'}</small>${topSet.has(s.ind) ? '<span class="tag7">Top 7</span>' : ''}</li>`).join('') || '<li>No weekly setups this week.</li>';

  // ---- all groups
  const renderRank = () => {
    const q = $('#r-find').value.trim().toLowerCase();
    $('#r-ranktbl').innerHTML = `<table><thead><tr><th style="cursor:default">#</th><th style="cursor:default">Group</th><th class="num" style="cursor:default">Score</th><th class="num" style="cursor:default">Near 52W high</th><th class="num" style="cursor:default">1D</th><th class="num" style="cursor:default">1W</th><th class="num" style="cursor:default">1M</th><th class="num" style="cursor:default">1Y</th><th class="num" style="cursor:default">Median off high</th><th class="num" style="cursor:default">Up / down today</th></tr></thead><tbody>` +
      G.filter(g => !q || g.g.toLowerCase().includes(q)).map(g => { const t = stats(g.g); return `<tr><td>${g.rank}</td><td>${esc(g.g)} ${mv(g)}${g.rank <= TOP ? '<span class="tag7">Top 7</span>' : ''}</td><td class="num"><b>${fmt(g.score, 0)}</b></td><td class="num">${t.near}/${t.n}</td>` +
        ['c1', 'r5', 'r20', 'r252'].map(k => `<td class="num">${pc(t[k])}</td>`).join('') + `<td class="num">${fmt(t.d52)}%</td><td class="num"><span class="pos">${t.up}</span> / <span class="neg">${t.dn}</span></td></tr>`; }).join('') + '</tbody></table>';
  };
  $('#r-find').addEventListener('input', renderRank); renderRank();

  // ---- copy buttons
  const tvList = groups => groups.map(([name, a]) => a.length ? `###${name.replace(/,/g, ' ')},${a.map(s => s.t).join(',')}` : '').filter(Boolean).join(',');
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-rcopy]'); if (!b) return;
    const k = b.dataset.rcopy;
    const text = k === 'top7' ? tvList(top.map(g => [g.g, [...(byG[g.g] ?? [])].sort((a, b) => (b.rs ?? 0) - (a.rs ?? 0))]))
      : k === 'strong' ? tvList(strongLists.map(x => [x.g.g, x.a])) : k === 'daily' ? tvList(dgs.map(g => [g, dg[g]])) : tvList([['Weekly setups', weekly]]);
    copyOut(b, text);
  });
};

/* ============================ BREADTH HISTORY ============================ */
V.hist = () => {
  const {D, S, H, $, $$, esc, fmt, sgn, pctCls, tv, chip, dShort, dLong, parseD, csv, daysTo, todayStr, X, toast} = B();
  const per100 = (r, k) => r.n ? 100 * r[k] / r.n : null;
  // derived series
  const rows = H.map((r, i) => {
    const w = H.slice(Math.max(0, i - 9), i + 1);
    const ad10 = w.reduce((a, x) => a + (x.n ? 100 * (x.adv - x.dec) / x.n : 0), 0) / w.length;
    let rv = null;
    if (i >= 20 && r.spx != null) { const rets = []; for (let j = i - 19; j <= i; j++) if (H[j].spx && H[j - 1].spx) rets.push(Math.log(H[j].spx / H[j - 1].spx)); const m = rets.reduce((a, b) => a + b, 0) / rets.length; rv = rets.length > 10 ? Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1) * 252) * 100 : null; }
    return {...r, hl52: per100(r, 'nh52') - per100(r, 'nl52'), ad10, up25: per100(r, 'thUp'), rv};
  });
  const L = rows.at(-1), first = rows[0];
  $('#h-lede').textContent = `Each card compares the latest session (${dLong(L.d)}) with all ${rows.length.toLocaleString()} sessions since ${dLong(first.d)}.`;

  // ---- cards with percentile
  const pctile = (k, v) => { const a = rows.map(r => r[k]).filter(x => x != null); return a.length ? 100 * a.filter(x => x < v).length / a.length : null; };
  const ago = (k, n) => rows.length > n && rows.at(-1 - n)[k] != null && L[k] != null ? L[k] - rows.at(-1 - n)[k] : null;
  const CARDS = [
    ['p50', 'Stocks above 50-day average', v => fmt(v, 0) + '%', 1], ['p200', 'Stocks above 200-day average', v => fmt(v, 0) + '%', 1],
    ['p20', 'Stocks above 20-day average', v => fmt(v, 0) + '%', 1], ['hl52', '52-week highs minus lows, per 100', v => sgn(v, 1), 1],
    ['ad10', 'Rising minus falling, per 100 (10-day avg)', v => sgn(v, 1), 1], ['up25', 'Up 25%+ in a month, per 100', v => fmt(v, 1), 1],
    ['mcc', 'McClellan oscillator', v => sgn(v, 0), 0], ['vix', 'VIX (expected volatility)', v => fmt(v, 1), 1], ['rv', 'S&P 500 actual volatility (20-day)', v => fmt(v, 1) + '%', 1],
  ].filter(([k]) => L[k] != null);
  $('#h-title').textContent = `Today against history: ${fmt(L.p50, 0)}% of stocks above the 50-day, higher than ${fmt(pctile('p50', L.p50), 0)}% of sessions`;
  $('#h-cards').innerHTML = CARDS.map(([k, label, f, dp]) => {
    const p = pctile(k, L[k]);
    const txt = p == null ? '' : p >= 50 ? `Higher than ${fmt(p, 0)}% of sessions` : `Lower than ${fmt(100 - p, 0)}% of sessions`;
    const d = n => { const v = ago(k, n); return v == null ? '–' : (v > 0 ? '+' : '') + fmt(v, dp); };
    return `<div class="hc"><span>${esc(label)}</span><b>${f(L[k])}</b><div class="pbar" title="Percentile ${fmt(p, 0)}"><i style="left:calc(${p ?? 50}% - 1px)"></i></div><div class="pct">${txt}</div><div class="dl"><span>1W ${d(5)}</span><span>1M ${d(21)}</span><span>3M ${d(63)}</span></div></div>`;
  }).join('');

  // ---- calendar
  const t0 = todayStr(), lim = 28;
  const {upcoming, impTag} = B(), seen = new Set();
  const ev = [...(window.NYSE_HOLIDAYS ?? []).map(([d, t]) => ({d, t, k: 'h'})), ...upcoming(20).map(e => ({d: e.d, t: e.ev, k: 'e', imp: e.imp}))]
    .filter(e => daysTo(e.d) >= 0 && daysTo(e.d) <= lim && !seen.has(e.d + e.t) && seen.add(e.d + e.t)).sort((a, b) => a.d.localeCompare(b.d));
  $('#h-cal').innerHTML = ev.length ? ev.map(e => `<li class="${e.imp === 'High' ? 'hi' : ''}"><time>${esc(dShort(e.d))}</time><span>${esc(e.t)} ${impTag(e.imp)}<small>${e.k === 'h' ? 'NYSE schedule' : /FOMC|Fed/.test(e.t) ? 'Federal Reserve' : 'US economic data'}${(D.extras?.sources?.econ ?? '').startsWith('demo') && e.k === 'e' && !/Fed/.test(e.t) ? ' (sample date)' : ''}</small></span></li>`).join('') : '<li><span></span><span>Nothing scheduled.</span></li>';

  // ---- what changed in the last 5 sessions
  const ch = [];
  const cross = (k, lvl, up, dn, inv) => { for (let i = rows.length - 5; i < rows.length; i++) { const a = rows[i - 1]?.[k], b = rows[i]?.[k]; if (a == null || b == null) continue; if (a < lvl && b >= lvl) ch.push([rows[i].d, inv ? 'dn' : 'up', up]); if (a >= lvl && b < lvl) ch.push([rows[i].d, inv ? 'up' : 'dn', dn]); } };
  cross('p50', 50, 'Most stocks are back above their 50-day average (crossed 50%)', 'Fewer than half of stocks are now above their 50-day average');
  cross('p200', 50, 'Most stocks are back above their 200-day average', 'Fewer than half of stocks are now above their 200-day average');
  cross('mcc', 0, 'McClellan oscillator turned positive (breadth momentum up)', 'McClellan oscillator turned negative (breadth momentum down)');
  cross('hl52', 0, 'More 52-week highs than lows again', 'More 52-week lows than highs');
  cross('vix', 20, 'VIX rose above 20 (investors more nervous)', 'VIX fell below 20 (fear easing)', true);
  cross('p20', 80, 'Over 80% of stocks above the 20-day: short-term overbought', 'Dropped back under 80% above the 20-day');
  cross('p20', 20, 'Recovered from oversold: back above 20% of stocks over the 20-day', 'Under 20% of stocks above the 20-day: short-term oversold');
  const sp = rows.map(r => r.spx), sma50 = i => { const a = sp.slice(i - 49, i + 1); return a.length === 50 && a.every(x => x != null) ? a.reduce((x, y) => x + y) / 50 : null; };
  for (let i = rows.length - 5; i < rows.length; i++) { const m0 = sma50(i - 1), m1 = sma50(i); if (m0 && m1 && sp[i - 1] != null && sp[i] != null) { if (sp[i - 1] < m0 && sp[i] >= m1) ch.push([rows[i].d, 'up', 'S&P 500 closed back above its 50-day average']); if (sp[i - 1] >= m0 && sp[i] < m1) ch.push([rows[i].d, 'dn', 'S&P 500 closed below its 50-day average']); } }
  const last5 = rows.slice(-5), ex = last5.find(r => r.up25 >= 3);
  if (ex) ch.push([ex.d, 'up', `Burst of momentum: ${fmt(ex.up25, 1)} in 100 stocks up 25%+ in a month`]);
  ch.sort((a, b) => b[0].localeCompare(a[0]));
  $('#h-changed-title').textContent = ch.length ? `What changed in the last 5 sessions: ${ch.length} signal${ch.length > 1 ? 's' : ''}` : 'What changed in the last 5 sessions: no key lines crossed';
  $('#h-changes').innerHTML = ch.length ? ch.map(([d, k, t]) => `<li><i style="background:${k === 'up' ? 'var(--up)' : 'var(--dn)'}"></i><time>${esc(dShort(d))}</time><span>${esc(t)}</span></li>`).join('') : `<li><i style="background:var(--mid)"></i><time></time><span>No breadth line crossed a key level. Readings are drifting within their recent range.</span></li>`;

  // ---- charts
  let rng = 252;
  const line = (box, sets, opts = {}) => {
    const svg = $('svg', box), tip = $('.tip', box);
    const draw = () => {
      const W = box.clientWidth, Hh = box.clientHeight; if (!W) return;
      const rr = rows.slice(-rng), m = {l: 40, r: 10, t: 10, b: 22}, iw = W - m.l - m.r, ih = Hh - m.t - m.b;
      const ser = sets.map(s => ({...s, v: s.f(rr)}));
      const all = ser.flatMap(s => s.v).filter(x => x != null && isFinite(x));
      let y0 = Math.min(...all, opts.zero ? 0 : Infinity), y1 = Math.max(...all, opts.zero ? 0 : -Infinity);
      if (opts.fixed) [y0, y1] = opts.fixed; const pad = (y1 - y0) * 0.06 || 1; if (!opts.fixed) { y0 -= pad; y1 += pad; }
      const x = i => m.l + iw * i / Math.max(1, rr.length - 1), y = v => m.t + ih - (v - y0) / (y1 - y0) * ih;
      const st = B().niceStep((y1 - y0) / 1.5); let g = '';
      for (let t = Math.ceil(y0 / st) * st; t <= y1; t += st) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${Math.abs(t) < 1e-9 && opts.zero ? 'var(--mute)' : 'var(--rule)'}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${+t.toFixed(1)}</text>`;
      let lastX = -99, lastLbl = '';
      rr.forEach((r, i) => { const dd = parseD(r.d), lbl = rr.length > 400 ? String(dd.getFullYear()) : dd.toLocaleDateString('en-US', {month: 'short'}); if (lbl !== lastLbl && x(i) - lastX > 50) { g += `<text x="${x(i)}" y="${Hh - 5}">${lbl}</text>`; lastX = x(i); } lastLbl = lbl; });
      for (const s of ser) { let d = '', pen = false; s.v.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.w ?? 1.6}"/>`; }
      g += `<line class="cur" y1="${m.t}" y2="${m.t + ih}" stroke="var(--ink)" style="display:none"/>`;
      svg.innerHTML = g;
      svg.onpointermove = e => { const rc = svg.getBoundingClientRect(), i = Math.round((e.clientX - rc.left - m.l) / iw * (rr.length - 1)); if (i < 0 || i >= rr.length) return; const c = $('.cur', svg); c.setAttribute('x1', x(i)); c.setAttribute('x2', x(i)); c.style.display = '';
        tip.style.display = 'block'; tip.style.left = Math.min(Math.max(x(i), 80), W - 80) + 'px'; tip.style.top = (e.clientY - rc.top) + 'px';
        tip.innerHTML = `${esc(dShort(rr[i].d))} ${esc(String(parseD(rr[i].d).getFullYear()))}<br>` + ser.map(s => `${esc(s.name)}: <b>${s.v[i] == null ? '–' : fmt(s.v[i], 1)}</b>`).join('<br>'); };
      svg.onpointerleave = () => { tip.style.display = 'none'; const c = $('.cur', svg); if (c) c.style.display = 'none'; };
    };
    const ro = new ResizeObserver(draw); ro.observe(box); return draw;
  };
  const norm = k => rr => { const b = rr.find(r => r[k] != null)?.[k]; return rr.map(r => r[k] != null && b ? 100 * r[k] / b : null); };
  const draws = [
    line($('#hc-idx'), [{name: 'S&P 500', c: 'var(--ink)', f: norm('spx'), w: 2}, {name: 'Russell 2000', c: 'var(--acc)', f: norm('rut')}]),
    line($('#hc-hl'), [{name: 'Net highs per 100', c: 'var(--up)', f: rr => rr.map(r => r.hl52)}], {zero: true}),
    line($('#hc-50'), [{name: '% above 50-day', c: 'var(--up)', f: rr => rr.map(r => r.p50)}], {fixed: [0, 100]}),
    line($('#hc-ad'), [{name: 'Net rising per 100', c: 'var(--ink)', f: rr => rr.map(r => r.ad10)}], {zero: true}),
  ];
  const setR = n => { rng = n; $$('#h-rng button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n)); draws.forEach(f => f()); };
  $$('#h-rng button').forEach(b => b.onclick = () => setR(+b.dataset.n)); setR(252);

  // ---- sectors
  const allMed = median(S.map(s => s.r63));
  const secs = Object.entries(S.reduce((a, s) => ((a[s.sec] ??= []).push(s), a), {})).map(([k, a]) => ({k, a, n: a.length, a50: 100 * a.filter(s => s.a50).length / a.length, r63: median(a.map(s => s.r63)), r20: median(a.map(s => s.r20))}))
    .map(x => ({...x, rel: x.r63 != null && allMed != null ? x.r63 - allMed : null})).sort((a, b) => (b.rel ?? -1e9) - (a.rel ?? -1e9));
  $('#h-sec-title').textContent = secs.length ? `Sectors: ${secs.slice(0, 3).map(x => x.k).join(', ')} lead over 3 months` : 'Sectors';
  $('#h-sectbl').innerHTML = `<div class="sect" style="border:0"><div style="display:grid;grid-template-columns:minmax(0,15em) 4em minmax(0,1fr) 6em 6em;gap:12px;font-size:13px;color:var(--mute);padding-bottom:6px"><span>Sector</span><span style="text-align:right">Stocks</span><span>Above 50-day</span><span style="text-align:right">3M vs average stock</span><span style="text-align:right">1M median</span></div></div>` +
    secs.map((x, i) => `<details class="sect"><summary><span>${esc(x.k)}${i < 3 ? '<span class="tag7">Leader</span>' : ''}</span><span class="num">${x.n}</span><div class="gbar" title="${fmt(x.a50, 0)}%"><i style="width:${x.a50}%;background:${x.a50 >= 60 ? 'var(--up)' : x.a50 >= 40 ? 'var(--mid)' : 'var(--dn)'}"></i></div><span class="num ${pctCls(x.rel)}">${sgn(x.rel)} pts</span><span class="num ${pctCls(x.r20)}">${sgn(x.r20)}%</span></summary>` +
      `<div class="chips">${[...x.a].filter(s => s.rs != null).sort((a, b) => b.rs - a.rs).slice(0, 30).map(s => chip(s).replace(/<\/a>$/, `<span class="r">${s.rs}</span></a>`)).join('')}</div></details>`).join('');

  // ---- last 30 days
  const r30 = () => {
    const n = $('#h-30all').checked ? 30 : 10, rr = rows.slice(-n).reverse();
    $('#h-30tbl').innerHTML = `<table><thead><tr>${['Date', 'S&P 500', '>50-day', '>200-day', 'Net 52W highs /100', 'Net rising /100', 'Up 25% /100', 'VIX'].map((h, i) => `<th class="${i ? 'num' : ''}" style="cursor:default">${h}</th>`).join('')}</tr></thead><tbody>` +
      rr.map(r => { const i = rows.indexOf(r), pv = rows[i - 1], sc = r.spx != null && pv?.spx ? 100 * (r.spx / pv.spx - 1) : null; return `<tr><td>${esc(dShort(r.d))}</td><td class="num"><span class="${pctCls(sc)}">${sc == null ? '–' : sgn(sc) + '%'}</span></td><td class="num">${fmt(r.p50, 0)}%</td><td class="num">${fmt(r.p200, 0)}%</td><td class="num"><span class="${pctCls(r.hl52)}">${sgn(r.hl52)}</span></td><td class="num"><span class="${pctCls(r.n ? 100 * (r.adv - r.dec) / r.n : 0)}">${r.n ? sgn(100 * (r.adv - r.dec) / r.n, 0) : '–'}</span></td><td class="num">${fmt(r.up25)}</td><td class="num">${r.vix == null ? '–' : fmt(r.vix)}</td></tr>`; }).join('') + '</tbody></table>';
  };
  $('#h-30all').addEventListener('input', r30); r30();

  // ---- commodities
  const C = (D.etfs ?? []).filter(e => e.grp === 'Commodities, bonds & crypto');
  const trend = e => e.a50 && e.a200 ? ['Uptrend', 'pos'] : e.a50 === false && e.a200 === false ? ['Downtrend', 'neg'] : ['Mixed', ''];
  const upN = C.filter(e => trend(e)[0] === 'Uptrend').length;
  $('#h-com-title').textContent = C.length ? `${upN} of ${C.length} commodity, bond, dollar and crypto funds are in uptrends` : 'Commodities';
  $('#h-comtbl').innerHTML = C.length ? `<table><thead><tr>${['Asset', 'Price', 'Day', '1M', '3M', 'Off high', 'Trend', '6 months'].map((h, i) => `<th class="${i && i < 6 ? 'num' : ''}" style="cursor:default">${h}</th>`).join('')}</tr></thead><tbody>` +
    C.map(e => { const t = trend(e); return `<tr><td><a href="${tv(e.sym)}" target="_blank" rel="noopener"><b>${esc(e.sym)}</b></a> ${esc(e.name)}</td><td class="num">${fmt(e.last, 2)}</td>${['c1', 'r20', 'r63'].map(k => `<td class="num"><span class="${pctCls(e[k])}">${sgn(e[k])}%</span></td>`).join('')}<td class="num">${fmt(e.d52)}%</td><td><b class="${t[1]}">${t[0]}</b></td><td>${B().spark(e.spark, e.spark.at(-1) >= e.spark[0])}</td></tr>`; }).join('') + '</tbody></table>' : '<div class="empty">Not available in this build.</div>';

  // ---- data + downloads
  $('#h-datatext').textContent = `Breadth history: ${rows.length} sessions (${dLong(first.d)} to ${dLong(L.d)}), ${D.universe.toLocaleString()} stocks today, counted equally. Prices: ${D.source}. Downloads work on your own site; inside a preview window the file is copied instead.`;
  const files = {
    breadth: () => csv(rows.map(r => ({date: r.d, stocks: r.n, above20: r.p20, above50: r.p50, above200: r.p200, advancers: r.adv, decliners: r.dec, new_high_52w: r.nh52, new_low_52w: r.nl52, new_high_1m: r.nh1m, new_low_1m: r.nl1m, up25_1m: r.thUp, down25_1m: r.thDn, mcclellan: r.mcc, score: r.score, spx: r.spx, rut: r.rut, vix: r.vix})),
      ['date', 'stocks', 'above20', 'above50', 'above200', 'advancers', 'decliners', 'new_high_52w', 'new_low_52w', 'new_high_1m', 'new_low_1m', 'up25_1m', 'down25_1m', 'mcclellan', 'score', 'spx', 'rut', 'vix']),
    sectors: () => csv(secs.map(x => ({sector: x.k, stocks: x.n, pct_above_50d: fmt(x.a50, 1), r3m_median: x.r63, r3m_vs_avg: fmt(x.rel, 2), r1m_median: x.r20})), ['sector', 'stocks', 'pct_above_50d', 'r3m_median', 'r3m_vs_avg', 'r1m_median']),
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-hdl]'); if (!b) return;
    const text = files[b.dataset.hdl]();
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/csv'})); a.download = `${b.dataset.hdl}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      if (window.self !== window.top) copyOut(b, text);
    } catch { copyOut(b, text); }
  });
};
}
