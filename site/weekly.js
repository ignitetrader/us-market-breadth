{
/* Weekly watchlist: the long and short lists frozen on Sunday by pipeline/weekly.py (data/weekly.json).
   The names stay fixed for the week; prices and verdicts come live from us.json. The Decision workflow can be switched to these names only. */
const B = () => window.BP;
const $ = s => document.querySelector(s);

/* {week, L: Map, S: Map, madeTxt, old} or null when there is no list */
window.BPWeek = () => {
  const R = window.BPWeekRaw; if (!R?.long || !R.short || B().D.mode === 'demo') return null;
  const {parseD, dShort} = B(), et = new Date(new Date().toLocaleString('en-US', {timeZone: 'America/New_York'})), start = parseD(R.week);
  return {...R, L: new Map(R.long.map((x, i) => [x.t, {...x, i: i + 1}])), S: new Map(R.short.map((x, i) => [x.t, {...x, i: i + 1}])),
    madeTxt: `made from ${dShort(R.asOf)} closing prices`, old: (et - start) / 864e5 >= 7.75};   // still fine on the Sunday the next one is made
};

/* why a stock is or is not on the list, for the one-stock check */
window.BPWeekWhy = (s, sh) => {
  const W = window.BPWeek(); if (!W) return null; const side = sh ? 'short' : 'long', on = (sh ? W.S : W.L).get(s.t);
  if (on) return ['good', `Yes, #${on.i} on the ${side} list.`];
  if ((sh ? W.L : W.S).has(s.t)) return ['bad', `No, it is on the ${sh ? 'long' : 'short'} list.`];
  return W[side + 'More'].includes(s.t) ? ['neu', `No. It qualified but ranked below the cut when the list was made. Wait for Sunday's list.`] : ['neu', 'No. It did not qualify when the list was made.'];
};

let side = null;                   // null = follow the market bias
window.BPWeekPage = () => {
  const box = $('#wk-tbl'); if (!box) return;
  const {D, S, esc, fmt, sgn, dShort, parseD, sig, table, saveFile, tv} = B(), W = window.BPWeek();
  if (!W) { $('#wk-sub').textContent = 'No weekly list yet. The first one is made on Sunday.'; $('#wk-side').hidden = $('#wk-tv').hidden = true; $('#wk-chg').hidden = true; window.BPWeekSum = null; return; }
  const k = side ?? (sig()?.side === 'short' ? 'S' : 'L'), sh = k === 'S', name = sh ? 'short' : 'long';
  const g = D.rotation?.groups ?? [], byG = new Map(g.map(x => [x.g, x])), by = new Map(S.map(s => [s.t, s]));
  const rows = [...W[k].values()].map(w => { const s = by.get(w.t); if (!s) return null; const x = byG.get(s.ind), vd = window.BPVerdict(s);
    const go = vd.lv === (sh ? 'short' : 'good'), off = sh ? s.a50 : !s.a50, c = sh ? window.BPFlush(s) : window.BPChase(s);
    return {...s, wk: w, wkt: s.t, wkc: 100 * (s.px / w.px - 1), wkg: 100 * (1 - s.px / w.px), vd, go, off: off && !go, vds: go ? 5 : off ? 0 : {sw: 3, neu: 2}[vd.lv] ?? 1, ch: c, gr: x?.rank ?? null, gn: g.length, gmv: x?.prev != null ? x.prev - x.rank : 0}; }).filter(Boolean)
    .sort((a, b) => a.wk.i - b.wk.i);
  const n = f => rows.filter(f).length, fri = parseD(W.week); fri.setDate(fri.getDate() + 4);
  window.BPWeekSum = {side: k, n: rows.length, go: n(r => r.go), off: n(r => r.off), wait: n(r => !r.go && !r.off)};
  $('#wk-title').textContent = `Weekly watchlist, ${dShort(W.week)} to ${fri.toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}`;
  $('#wk-sub').innerHTML = `${W.L.size} longs and ${W.S.size} shorts from ${W.scanned.toLocaleString()} stocks scanned, ${W.madeTxt}. The names don't change until the next Sunday scan.${W.old ? ' <b>This list is from an earlier week.</b>' : ''}`;
  // the running score, both sides, next to SPY; a fall counts as a gain on the short list
  const avg = K => { const a = [...W[K].values()].map(w => by.has(w.t) ? 100 * (by.get(w.t).px / w.px - 1) : null).filter(x => x != null); return a.length ? a.reduce((p, q) => p + q, 0) / a.length * (K === 'S' ? -1 : 1) : null; };
  const spy = (D.indices ?? []).find(i => i.sym === 'SPY'), sc = spy && W.spy ? 100 * (spy.last / W.spy - 1) : null, num = v => v == null ? '–' : `<b class="${v >= 0 ? 'pos' : 'neg'}">${sgn(v)}%</b>`;
  $('#wk-now').innerHTML = `<p class="note"><b>Average since the list was made:</b> longs ${num(avg('L'))}, shorts ${num(avg('S'))} (a fall is a gain), SPY ${num(sc)}. This is every name on the list, not trades taken at an entry price.</p>`
    + `<p class="fl-warn"><b>A watchlist, not a buy list.</b> Over five years of past prices these lists did no better than the average stock, and trading every setup on them lost a little.${!sh && spy && !spy.a50 ? ' <b>SPY is below its 50-day now, which is when long setups lost the most.</b>' : ''}</p>`;
  const L = W.last, part = (t, r) => r ? `${t} ${sgn(r.avg)}% on average (${r.up} of ${r.n} rose)` : '';
  $('#wk-last').innerHTML = L ? `<p class="note"><b>Last week's list</b>, ${esc(dShort(L.from))} to ${esc(dShort(L.to))}: ${[part('longs', L.long), part('shorts', L.short), L.spy != null ? `SPY ${sgn(L.spy)}%` : ''].filter(Boolean).join(', ')}.</p>` : '';
  document.querySelectorAll('#wk-side button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.s === k); b.textContent = `${b.dataset.s === 'S' ? 'Shorts' : 'Longs'} (${W[b.dataset.s].size})`;
    b.onclick = () => { side = b.dataset.s; window.BPWeekPage(); window.BPLook?.('weekly'); }; });
  $('#wk-tbl').hidden = sh; $('#wk-tbl-s').hidden = !sh;
  table(sh ? 'wk-tbl-s' : 'wk-tbl', rows, ['wkt', 'vds', 'rs', 'px', sh ? 'wkg' : 'wkc', sh ? 'szone' : 'czone', 'grp', 'ind', 'ed'], 'vds');
  const link = t => `<a href="${tv(t)}" target="_blank" rel="noopener">${esc(t)}</a>`, nw = rows.filter(r => r.wk.new).map(r => r.t), out = W[name + 'Out'] ?? [], more = W[name + 'More'] ?? [];
  $('#wk-chg').innerHTML = `<summary>What changed, and who just missed</summary><ul>${L ? `<li><b>New this week (${nw.length}):</b> ${nw.map(link).join(', ') || 'none'}</li><li><b>Dropped (${out.length}):</b> ${out.map(link).join(', ') || 'none'}</li>` : ''}<li><b>Qualified but ranked below the cut (${more.length}):</b> ${more.slice(0, 40).map(link).join(', ') || 'none'}${more.length > 40 ? ` and ${more.length - 40} more` : ''}</li></ul>`;
  $('#wk-tv').onclick = e => { const sec = (h, m) => m.size ? `###${h},${[...m.keys()].join(',')}` : '', a = [sec('Weekly longs', W.L), sec('Weekly shorts', W.S)];
    saveFile((sh ? a.reverse() : a).filter(Boolean).join(','), `Weekly watchlist ${W.week}`, 'txt', e.currentTarget); };
};
}
