{
/* Money flow page: one top-down path, one side at a time.
   1 sector (the map and list drawn by money.js; pick one, or keep the three with the most money moving)
   -> 2 industry group inside it (daily rank from themes.js) -> 3 the names to act on, with their price check, and a fund that covers the same ground.
   Each step only shows what is left after the one before it. */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const SEC_FUND = {'Communication Services': 'XLC', 'Information Technology': 'XLK', Industrials: 'XLI', 'Health Care': 'XLV', Energy: 'XLE', Utilities: 'XLU', 'Real Estate': 'XLRE', Materials: 'XLB', 'Consumer Discretionary': 'XLY', 'Consumer Staples': 'XLP', Financials: 'XLF'};
const SHOW = 8;
const st = {short: null, sec: null, grp: null, all: false};   // short: null until the market bias sets the side

// every ranked group with its home sector (where most of its stocks sit)
function groups() {
  const {S} = B(), home = {}, rows = window.BPThemesSum?.rows ?? [];
  for (const r of window.BPSectors ?? []) for (const s of r.a) if (s.ind) { const h = home[s.ind] ??= {}; h[r.k] = (h[r.k] ?? 0) + 1; }
  return rows.filter(r => home[r.g]).map(r => ({...r, sec: Object.entries(home[r.g]).sort((a, b) => b[1] - a[1])[0][0]}));
}
const moving = sh => { const M = window.BPMoneySum ?? {}; return (sh ? M.out : M.inn)?.filter(r => sh ? r.y < 0 : r.y > 0).map(r => r.k) ?? []; };
const rising = r => r.side === 'up' && r.verdict !== 'Mixed' && r.steam !== 'Faded', falling = r => r.side === 'dn' && r.verdict !== 'Mixed' && r.steam !== 'Bouncing';
// strong half (or climbing) for longs, weak half (or sliding) for shorts; up to three movers always make the cut
function pickGroups(G, secs, sh, max = 6) {
  const N = window.BPThemesSum?.N ?? 1, mv = sh ? falling : rising, other = sh ? rising : falling;
  const pool = G.filter(r => secs.includes(r.sec) && !other(r) && (mv(r) || (sh ? r.now > N / 2 : r.now <= N / 2)) && names([r], sh).length).sort((a, b) => sh ? b.now - a.now : a.now - b.now);
  const must = pool.filter(mv).slice(0, 3);
  return [...new Set([...must, ...pool])].slice(0, max).sort((a, b) => sh ? b.now - a.now : a.now - b.now);
}
const ord = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
function names(gs, sh) {
  return gs.flatMap(g => g.a.map(s => ({s, g: g.g}))).filter(({s}) => s.rs != null && (s.dv ?? 0) >= 20 && (sh ? !s.a50 && s.rs <= 50 : s.a50 && s.rs >= 50))
    .map(z => ({...z, v: window.BPVerdict(z.s)})).filter(z => sh ? z.v.lv !== 'good' : !['short', 'sw'].includes(z.v.lv))
    .sort((a, b) => (ord[a.v.lv] ?? 2) - (ord[b.v.lv] ?? 2) || (sh ? a.s.rs - b.s.rs : b.s.rs - a.s.rs));
}
// funds that cover the same ground: the sector fund, or any fund with at least half its listed weight in the chosen group
function funds(secs, grp) {
  const {D} = B(), E = new Map((D.etfs ?? []).map(e => [e.sym, e]));
  if (!grp) return secs.map(k => E.get(SEC_FUND[k])).filter(Boolean);
  const own = new Set(grp.a.map(s => s.t)), out = [];
  for (const [sym, h] of Object.entries(D.etfHold?.funds ?? {})) { const e = E.get(sym); if (!e || ['Broad market', 'Sectors'].includes(e.grp)) continue;
    const t = h.reduce((a, x) => a + (x[1] ?? 1), 0), w = h.reduce((a, x) => a + (own.has(x[0]) ? x[1] ?? 1 : 0), 0); if (t && w / t >= 0.5) out.push([w / t, e]); }
  return out.length ? out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]) : [E.get(SEC_FUND[grp.sec])].filter(Boolean);
}
const line = (path, N, c) => { const p = path.map((v, i) => v == null ? null : `${(80 * i / (path.length - 1)).toFixed(1)},${(3 + 20 * (v - 1) / Math.max(1, N - 1)).toFixed(1)}`).filter(Boolean); return `<svg viewBox="0 0 80 26" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p.join(' ')}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`; };

window.BPHunt = () => {
  const box = $('#hunt'); if (!box) return;
  const {esc, fmt, sgn, pctCls, tv, sig, rsBadge, saveFile} = B(), G = groups(), N = window.BPThemesSum?.N ?? G.length, side = sig()?.side;
  // the header's one-line path for each side: best sector, best group in it, best name in that
  const path = sh => { for (const k of moving(sh)) { const g = pickGroups(G, [k], sh), m = g.find(sh ? falling : rising) ?? g[0]; if (m) return [{'Communication Services': 'Comms', 'Information Technology': 'Technology', 'Consumer Discretionary': 'Cons. discretionary', 'Consumer Staples': 'Cons. staples'}[k] ?? k, m.g, names([m], sh)[0]?.s.t]; } return null; };
  window.BPPath = {long: path(false), short: path(true)};
  if (st.short == null) st.short = side === 'short';
  const head = (n, t, s, x = '') => `<div class="fl-h"><b class="fl-n">${n}</b><h3>${t}</h3><small>${s}</small>${x}</div>`;

  const draw = () => {
    const sh = st.short, secs = st.sec ? [st.sec] : moving(sh), gs = pickGroups(G, secs, sh, st.sec ? 10 : 6);
    if (st.grp && !gs.some(g => g.g === st.grp)) st.grp = null;
    const g1 = gs.find(g => g.g === st.grp), list = names(g1 ? [g1] : gs, sh), shown = st.all ? list : list.slice(0, SHOW), F = funds(secs, g1);
    document.querySelectorAll('#mm-map [data-sec]').forEach(b => { const on = secs.includes(b.dataset.sec); if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', on); else b.classList.toggle('dim', !on); });
    const tag = r => rising(r) ? ['Rising', 'good'] : falling(r) ? ['Falling', 'bad'] : sh ? (r.now > N - (window.BPThemesSum?.Q ?? 0) ? ['Weakest fifth', 'bad'] : ['Weak half', 'neu']) : r.now <= (window.BPThemesSum?.Q ?? 0) ? ['Top fifth', 'good'] : ['Strong half', 'neu'];
    const grpRow = r => { const [t, lv] = tag(r); return `<button type="button" data-grp="${esc(r.g)}" aria-pressed="${r.g === st.grp}"><b class="rk">${r.now}</b><span class="ht-n">${esc(r.g)}<small>${esc(r.sec)} · ${fmt(r.a50?.[1], 0)}% above 50-day</small></span>${line(r.path, N, lv === 'bad' ? 'var(--dn)' : lv === 'good' ? 'var(--up)' : 'var(--neu)')}<span class="th-pill ${lv}" title="Rank ${r.ago ?? '–'} five sessions ago, ${r.now} now, of ${N}">${t}</span></button>`; };
    const PX = sh ? {zone: ['In short zone', 'good'], near: ['Near short zone', 'neu'], ext: ['Flushed', 'warn'], under: ['Above 20-day', 'neu']} : {zone: ['In buy zone', 'good'], near: ['Near buy zone', 'neu'], ext: ['Extended', 'warn'], under: ['Below 20-day', 'neu']};
    const nameRow = ({s, g, v}) => { const c = sh ? window.BPFlush?.(s) : window.BPChase?.(s), [t, lv] = PX[c?.state] ?? ['–', 'neu'], setup = v.lv === (sh ? 'short' : 'good') && v.plan;
      return `<li class="${setup ? 'on' : ''}"><a href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)}">${esc(s.t)}</a><span class="ht-g">${esc(g)}</span>${rsBadge(s.rs)}<span class="ht-p ${lv}">${t}</span><span class="ht-do" title="${esc(v.why ?? '')}">${setup ? `<b>${sh ? 'Short below' : 'Buy above'} $${fmt(v.plan.entry, 2)}</b> stop $${fmt(v.plan.stop, 2)}` : c && c.state !== 'zone' && c.alert != null ? `Alert at $${fmt(c.alert, 2)}` : 'Wait for a setup'}</span></li>`; };
    const where = st.sec ?? (secs.length > 1 ? `the ${secs.length} sectors ${sh ? 'losing' : 'gaining'} the most` : secs[0] ?? 'no sector');
    box.innerHTML = `<div class="fl-side"><h3>Follow it down</h3><div class="seg" role="group" aria-label="Side"><button type="button" data-side="L" aria-pressed="${!sh}">Longs</button><button type="button" data-side="S" aria-pressed="${sh}">Shorts</button></div></div>
      ${(side === 'long' && sh) || (side === 'short' && !sh) ? "<p class=\"fl-warn\">Against today's market bias: keep it small.</p>" : ''}
      ${head(2, sh ? 'Weakest groups' : 'Strongest groups', `In ${esc(where)}. Select one to narrow the names.`, st.sec ? '<button class="btn sm fl-btn" type="button" data-clear>Clear sector</button>' : '')}
      ${gs.length ? `<div class="ht-gs">${gs.map(grpRow).join('')}</div>` : !G.length ? '<p class="note">Group ranks are missing from this data file. They return with the next data run.</p>' : `<p class="note">No ${sh ? 'weak' : 'strong'} group in ${esc(where)} today. Try ${sh ? 'Longs' : 'Shorts'} or another sector.</p>`}
      ${head(3, sh ? 'Names to short' : 'Names to buy', `${g1 ? `In ${esc(g1.g)}` : 'From the groups above'}. Setups first, then ${sh ? 'lowest' : 'highest'} RS.`, list.length ? '<button class="btn sm fl-btn" type="button" data-save>TradingView ⬇</button>' : '')}
      ${list.length ? `<ul class="ht-ns">${shown.map(nameRow).join('')}</ul>${list.length > SHOW ? `<button class="btn wf-all" type="button" data-all aria-expanded="${st.all}">${st.all ? `Show the first ${SHOW}` : `Show all ${list.length}`}</button>` : ''}` : '<p class="note">No liquid name fits here today.</p>'}
      ${F.length ? `<p class="ht-f"><span>Or use a fund:</span>${F.map(e => `<a class="chip" href="${tv(e.sym)}" target="_blank" rel="noopener">${esc(e.sym)} <small>${esc(e.name)}</small> <span class="${pctCls(e.r20)}">${sgn(e.r20)}%</span></a>`).join('')}<small class="note">1 month</small></p>` : ''}`;
    const save = box.querySelector('[data-save]'); if (save) save.onclick = e => { const by = {}; for (const z of list) (by[z.g] ??= []).push(z.s.t); saveFile(Object.entries(by).map(([g, a]) => `###${g.replace(/,/g, ' ')},${a.join(',')}`).join(','), sh ? 'Money flow shorts' : 'Money flow longs', 'txt', e.currentTarget); };
  };
  const refocus = q => box.querySelector(q)?.focus({preventScroll: true});
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.side) { st.short = d.side === 'S'; st.grp = null; st.all = false; draw(); refocus(`[data-side=${d.side}]`); }
    else if (d.grp != null) { st.grp = st.grp === d.grp ? null : d.grp; st.all = false; draw(); refocus(`[data-grp="${CSS.escape(d.grp)}"]`); }
    else if ('clear' in d) { st.sec = st.grp = null; st.all = false; draw(); }
    else if ('all' in d) { st.all = !st.all; draw(); refocus('[data-all]'); } };
  $('#mm-map').onclick = e => { const b = e.target.closest('[data-sec]'); if (!b) return; st.sec = st.sec === b.dataset.sec ? null : b.dataset.sec; st.grp = null; st.all = false; draw(); };
  draw();
};
}
