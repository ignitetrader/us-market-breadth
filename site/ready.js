{
/* Ready tomorrow: the names to act on next session, with entry, stop, risk and shares from the position sizer.
   Held up best: strong stocks still near their highs while SPY pulls back (the likely next leaders).
   Breadth extremes (Verdict page): days when the 4.5% movers or the share above the 20 and 50-day hit
   the edge of their one-year range, which usually means a pause or a bounce is near. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

const sizeOf = (entry, stop) => {
  const acct = +($('#sz-acct')?.value ?? 0), riskP = +($('#sz-risk')?.value ?? 0), capP = +($('#sz-cap')?.value ?? 100);
  const per = Math.abs(entry - stop); if (!acct || !per) return 0;
  return Math.max(0, Math.floor(Math.min(acct * riskP / 100 / per, acct * capP / 100 / entry)));
};

window.BPReadyList = () => {
  const box = $('#rd-body'); if (!box) return;
  const {S, D, esc, fmt, tv, saveFile, sig} = B(), G = sig?.(), $f = v => '$' + fmt(v, 2);
  const liquid = s => (s.dv ?? 0) >= 20;
  const earnSoon = s => s.ed != null && s.ed >= 0 && s.ed <= 7;
  const longs = S.filter(s => liquid(s)).map(s => ({s, v: window.BPVerdict(s)})).filter(z => z.v.lv === 'good' && z.v.plan)
    .map(z => ({...z, R: window.BPReady(z.s)})).sort((a, b) => b.R.score - a.R.score || b.s.rs - a.s.rs).slice(0, 15);
  const shorts = S.filter(s => liquid(s)).map(s => ({s, v: window.BPVerdict(s)})).filter(z => z.v.lv === 'short' && z.v.plan)
    .sort((a, b) => a.s.rs - b.s.rs).slice(0, 10);
  const taken = new Set(longs.map(z => z.s.t));
  const forming = S.filter(s => liquid(s) && !taken.has(s.t) && s.a50 && (s.rs ?? 0) >= 80 && (s.tt ?? 0) >= 7 && !window.BPBaseFlag(s))
    .map(s => ({s, R: window.BPReady(s)})).filter(z => z.R.score >= 55 && !z.R.ext).sort((a, b) => b.R.score - a.R.score).slice(0, 16);
  const row = (z, sh) => { const p = z.v.plan, sz = sizeOf(p.entry, p.stop), T = window.BPTT(z.s);
    return `<tr><td><a href="${tv(z.s.t)}" target="_blank" rel="noopener"><b>${esc(z.s.t)}</b></a>${earnSoon(z.s) ? ' <b style="color:var(--acc)" title="earnings within a week">●</b>' : ''} <small class="note">${esc((z.s.ind ?? '').slice(0, 28))}</small></td>` +
      `<td class="num">${z.s.rs ?? '–'}</td><td class="num">${T ? `${T.n}/8` : '–'}</td>${sh ? '' : `<td><span class="rd ${z.R.lv}">${esc(z.R.tag)} <small>${z.R.score}</small></span></td>`}` +
      `<td><small>${esc(p.type)}</small></td><td class="num"><b>${$f(p.entry)}</b></td><td class="num">${$f(p.stop)}</td><td class="num">${fmt(p.risk, 1)}%</td>` +
      `<td class="num">${$f(p.t1)} / ${$f(p.t2)}</td><td class="num">${sz ? sz.toLocaleString() : '–'}</td></tr>`; };
  const head = sh => `<thead><tr><th style="cursor:default">Stock</th><th class="num" style="cursor:default">RS</th><th class="num" style="cursor:default">Template</th>${sh ? '' : '<th style="cursor:default">Entry readiness</th>'}<th style="cursor:default">Setup</th><th class="num" style="cursor:default">${sh ? 'Sell below' : 'Buy above'}</th><th class="num" style="cursor:default">Stop</th><th class="num" style="cursor:default">Risk</th><th class="num" style="cursor:default">Target 2R / 3R</th><th class="num" style="cursor:default">Shares</th></tr></thead>`;
  const side = G?.side ?? 'both';
  // held up best: strong names still near their highs; matters most when SPY is 5%+ off its high
  const spy = (D.indices ?? []).find(i => i.sym === 'SPY'), dd = spy?.d52 ?? null;
  const held = S.filter(s => liquid(s) && (s.rs ?? 0) >= 80 && s.a50 && s.d52 != null && s.d52 <= 10).sort((a, b) => a.d52 - b.d52 || b.rs - a.rs).slice(0, 20);
  const hChip = s => { const X = window.BPChipX(s); return `<a class="chip h6${X.cls}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · ${fmt(s.d52, 1)}% off its high · RS ${s.rs}${esc(X.txt)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`; };
  const fChip = z => `<a class="chip h3" href="${tv(z.s.t)}" target="_blank" rel="noopener" title="${esc(z.s.n)} · RS ${z.s.rs} · template ${z.s.tt}/8 · readiness ${z.R.score} · 10-day range ${fmt(z.s.t10, 1)}%">${esc(z.s.t)}<span class="r">${z.R.score}</span></a>`;
  box.innerHTML = `<p class="note rd-bias">Market bias: <b>${esc(G?.env?.[0] ?? '–')}</b>${side === 'long' ? ': favour the long list.' : side === 'short' ? ': favour the short list; keep longs small.' : ': both lists at half size.'} Shares come from your Position sizer settings (account, risk per trade, max capital).</p>
    <div class="ls-h good"><b>Longs ready tomorrow</b><span>${longs.length} buy setups that pass the trend template and base checks, most ready first</span><button class="btn" id="rd-tv-l" type="button">TradingView list ⬇</button></div>
    <div class="scroll">${longs.length ? `<table class="rd-t">${head(false)}<tbody>${longs.map(z => row(z, false)).join('')}</tbody></table>` : '<p class="empty">No buy setup passes every check today. Check the almost-ready list below.</p>'}</div>
    <h3 class="bxh">Almost ready <small class="note">RS 80+, template 7/8+, clean base, readiness 55+ but no entry trigger yet. The number is readiness.</small></h3>
    <div class="chips">${forming.map(fChip).join('') || '<span class="note">None right now.</span>'}</div>
    <div class="ls-h bad" style="margin-top:18px"><b>Shorts ready tomorrow</b><span>${shorts.length} short setups in weak groups, weakest first</span><button class="btn" id="rd-tv-s" type="button">TradingView list ⬇</button></div>
    <div class="scroll">${shorts.length ? `<table class="rd-t">${head(true)}<tbody>${shorts.map(z => row(z, true)).join('')}</tbody></table>` : '<p class="empty">No short setup today.</p>'}</div>
    <h3 class="bxh">Held up best <small class="note">RS 80+, above the 50-day and within 10% of the 52-week high. SPY is ${dd == null ? '–' : fmt(dd, 1) + '%'} off its high${dd != null && dd >= 5 ? ': these are holding up in a pullback, the likely next leaders.' : ': this list matters most when SPY pulls back 5% or more.'}</small></h3>
    <div class="chips">${held.map(hChip).join('') || '<span class="note">None.</span>'}</div>`;
  window.BPReadySum = {nl: longs.length, ns: shorts.length, top: longs.slice(0, 3).map(z => z.s.t), sh: shorts.slice(0, 3).map(z => z.s.t), nf: forming.length, dd};
  $('#rd-title').textContent = longs.length ? `${longs.length} long${longs.length > 1 ? 's' : ''} and ${shorts.length} short${shorts.length === 1 ? '' : 's'} ready for tomorrow${longs[0] ? `: ${longs[0].s.t} is the most ready` : ''}` : `No long passes every check today; ${shorts.length} short setup${shorts.length === 1 ? '' : 's'}`;
  $('#rd-tv-l').onclick = e => saveFile(longs.map(z => z.s.t).join(','), 'Longs ready', 'txt', e.currentTarget);
  $('#rd-tv-s').onclick = e => saveFile(shorts.map(z => z.s.t).join(','), 'Shorts ready', 'txt', e.currentTarget);
};

window.BPExtremes = () => {
  const box = $('#bx-ext'); if (!box) return;
  const {H, fmt} = B(); if (!H?.length) return;
  const yr = H.slice(-252), t = yr.at(-1);
  const pct = (arr, v) => Math.round(100 * arr.filter(x => x < v).length / Math.max(1, arr.length - 1));
  const share = (r, a, b) => r[a] != null && r[b] != null && r[a] + r[b] > 0 ? 100 * r[a] / (r[a] + r[b]) : null;
  const u = yr.map(r => r.u45 ?? 0), d = yr.map(r => r.d45 ?? 0), p20 = yr.map(r => share(r, 'a20', 'b20')).filter(v => v != null), p50 = yr.map(r => share(r, 'a50', 'b50')).filter(v => v != null);
  const tu = t.u45 ?? 0, td = t.d45 ?? 0, t20 = share(t, 'a20', 'b20'), t50 = share(t, 'a50', 'b50');
  const pu = pct(u, tu), pd = pct(d, td), q20 = t20 == null ? null : pct(p20, t20), q50 = t50 == null ? null : pct(p50, t50);
  const run = (() => { let k = 0; for (let i = yr.length - 1; i > 0 && (yr[i].u45 ?? 0) > (yr[i - 1].u45 ?? 0); i--) k++; return k; })();
  const tile = (lbl, val, q, lv, note) => `<div class="ext-t ${lv}"><span class="mm-k">${lbl}</span><b>${val}</b><small>${q == null ? '' : `${q}th percentile of the year`}</small><p>${note}</p></div>`;
  const msgs = [];
  const lu = pu >= 97 || run >= 4 ? 'bad' : 'neu', ld = pd >= 97 ? 'good' : 'neu';
  if (pd >= 97) msgs.push(['good', `Selling climax: ${td} stocks fell 4.5%+ today, one of the biggest counts of the year. A sharp bounce often follows within a day or two.`]);
  if (pu >= 97) msgs.push(['bad', `Buying burst: ${tu} stocks rose 4.5%+ today, one of the biggest counts of the year. After a burst like this the market often pauses.`]);
  if (run >= 4) msgs.push(['bad', `Stocks up 4.5%+ have risen ${run} days in a row: moves come in 3–5 day waves, so a pause is likely.`]);
  const l20 = q20 == null ? 'neu' : q20 >= 90 ? 'bad' : q20 <= 10 ? 'good' : 'neu', l50 = q50 == null ? 'neu' : q50 >= 90 ? 'bad' : q50 <= 10 ? 'good' : 'neu';
  if (l20 === 'bad' || l50 === 'bad') msgs.push(['bad', 'Short-term overbought: the share of stocks above their 20 or 50-day is near a one-year high. Expect a pause; don\'t chase.']);
  if (l20 === 'good' || l50 === 'good') msgs.push(['good', 'Short-term oversold: the share of stocks above their 20 or 50-day is near a one-year low. Turning points often start here; watch for a strong up day.']);
  const head = msgs.length ? msgs[0] : ['neu', 'No breadth extreme today: no timing signal from the 4.5% movers or the 20 and 50-day counts.'];
  box.innerHTML = `<div class="ext-head ${head[0]}"><span class="mm-k">Breadth extremes</span><b>${head[1]}</b>${msgs.slice(1).map(m => `<p class="${m[0] === 'good' ? 'pos' : 'neg'}">${m[1]}</p>`).join('')}</div>
    <div class="ext-grid">${tile('Stocks up 4.5%+ today', tu, pu, lu, run >= 2 ? `rising ${run} days in a row` : 'extreme = 97th percentile or 4 rising days')}${tile('Stocks down 4.5%+ today', td, pd, ld, 'extreme = 97th percentile: bounce likely')}${tile('Above the 20-day', t20 == null ? '–' : fmt(t20, 0) + '%', q20, l20, '90th+ = overbought, 10th or lower = oversold')}${tile('Above the 50-day', t50 == null ? '–' : fmt(t50, 0) + '%', q50, l50, '90th+ = overbought, 10th or lower = oversold')}</div>`;
};
}
