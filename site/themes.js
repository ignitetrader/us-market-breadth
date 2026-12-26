{
/* Rising and falling themes.
   The idea: money is made when a group climbs from the middle of the ranking into the strongest
   ones (and, on the short side, when a group slides from the middle into the weakest), not by
   sitting in the #1 group. For every industry group we compare today with 5 sessions ago:
   rank, share of its stocks above the 50-day, share near a 26-week high and median RS, then
   run a steam check on the daily rank path (did the move hold?). */
const B = () => window.BP;
const $ = s => document.querySelector(s);
const STEAM = {
  up: {Accelerating: ['good', 'still climbing: best rank of the week today'], Holding: ['good', 'kept almost all of its gains'], Stalling: ['neu', 'gave back part of the climb'], Faded: ['bad', 'gave back most of the climb: likely a false start']},
  dn: {Accelerating: ['bad', 'still falling: worst rank of the week today'], Holding: ['bad', 'stayed near its lows'], Stalling: ['neu', 'bounced part of the drop'], Bouncing: ['good', 'bounced back most of the drop: no new shorts']},
};
const VERD = {
  'Breaking in': ['good', 'crossed from the middle into the strongest themes'],
  Climbing: ['good', 'moving up fast, not in the strongest themes yet'],
  'Losing the lead': ['bad', 'dropped out of the strongest themes'],
  'Breaking down': ['bad', 'fell from the middle into the weakest themes'],
  Sliding: ['bad', 'moving down fast, not in the weakest themes yet'],
  Mixed: ['neu', 'rank moved but the stocks inside it do not confirm the move'],
};

function analyse(src = 'grp') {
  const {D, S} = B(), T = src === 'etf' ? D.etfThemes : D.rotation?.themes;
  if (!T?.groups?.length) return null;
  const byT = new Map(S.map(s => [s.t, s])), HF = D.etfHold?.funds ?? {};
  const N = T.total, L = T.look, Q = Math.max(3, Math.round(N / 5)), thr = Math.max(4, Math.round(N * 0.08)), tol = Math.max(2, Math.round(N * 0.03));
  const byI = {};
  for (const s of S) if (s.ind) (byI[s.ind] ??= []).push(s);
  const dl = p => p && p[0] != null && p[1] != null ? p[1] - p[0] : null;
  const rows = T.groups.map(g => {
    const P = g.path, now = P.at(-1), ago = P.at(-1 - L), d = ago != null ? ago - now : 0, w = P.slice(-1 - L).filter(x => x != null);
    const da50 = dl(g.a50), dn26 = dl(g.n26), drs = dl(g.rs);
    const r = src === 'etf'
      ? {...g, g: `${g.sym} · ${g.name}`, now, ago, d, da50, dn26, drs, a: (HF[g.sym] ?? []).map(([t]) => byT.get(t)).filter(Boolean), side: null, verdict: null, steam: null, sc: 0}
      : {...g, now, ago, d, da50, dn26, drs, a: byI[g.g] ?? [], side: null, verdict: null, steam: null, sc: 0};
    if (ago == null) return r;
    if (d >= thr && ago > Q) {
      r.side = 'up';
      const c = (da50 >= 5) + (dn26 >= 3) + (drs >= 3);
      r.conf = c;
      r.verdict = c === 0 ? 'Mixed' : now <= Q ? 'Breaking in' : 'Climbing';
      const best = Math.min(...w), back = now - best;
      r.steam = now === best && now < (P.at(-3) ?? now + 1) ? 'Accelerating' : back <= tol ? 'Holding' : back > (ago - best) / 2 ? 'Faded' : 'Stalling';
    } else if (d <= -thr && ago <= N - Q) {
      r.side = 'dn';
      const c = (da50 <= -5) + (dn26 <= -3) + (drs <= -3);
      r.conf = c;
      r.verdict = c === 0 ? 'Mixed' : ago <= Q && now > Q ? 'Losing the lead' : now > N - Q ? 'Breaking down' : 'Sliding';
      const worst = Math.max(...w), back = worst - now;
      r.steam = now === worst && now > (P.at(-3) ?? now - 1) ? 'Accelerating' : back <= tol ? 'Holding' : back > (worst - ago) / 2 ? 'Bouncing' : 'Stalling';
    }
    // plain read for every group (the 'Strong themes' table): direction of the inside-the-group breadth and whether the rank held
    const pos = (da50 > 0) + (dn26 > 0) + (drs > 0), neg = (da50 < 0) + (dn26 < 0) + (drs < 0);
    // two-way comparison: leg 1 = 10 sessions ago -> 5 sessions ago, leg 2 = 5 sessions ago -> now
    r.r10 = P.at(-1 - 2 * L) ?? null; r.d1 = r.r10 != null ? r.r10 - ago : null;
    const p10 = g.p10 ?? {}; r.t50 = [p10.a50 ?? null, g.a50?.[0], g.a50?.[1]]; r.t26 = [p10.n26 ?? null, g.n26?.[0], g.n26?.[1]]; r.trs = [p10.rs ?? null, g.rs?.[0], g.rs?.[1]];
    const sg = v => v == null ? 0 : v > tol ? 1 : v < -tol ? -1 : 0, s1 = sg(r.d1), s2 = sg(d);
    r.trend = s2 > 0 ? (s1 > 0 ? 'Improving' : 'Turning up') : s2 < 0 ? (s1 < 0 ? 'Weakening' : s1 > 0 ? 'Rolling over' : 'Turning down') : s1 > 0 ? 'Holding gains' : s1 < 0 ? 'Basing' : 'Steady';
    if ((s2 > 0 && neg >= 2) || (s2 < 0 && pos >= 2)) r.trend = 'Mixed';
    const bst = Math.min(...w);
    r.hold = now - bst <= tol ? 'Holding' : 'Slipping';
    if (r.side) {
      const k = r.side === 'up' ? 1 : -1, st = {Accelerating: 8, Holding: 4, Stalling: -4, Faded: -15, Bouncing: -15}[r.steam];
      r.sc = Math.abs(d) * 100 / N + 0.5 * k * ((da50 ?? 0) + (dn26 ?? 0) + (drs ?? 0)) + st +
        (['Breaking in', 'Breaking down', 'Losing the lead'].includes(r.verdict) ? 12 : 0) - (r.verdict === 'Mixed' ? 12 : 0);
    }
    return r;
  });
  const rise = rows.filter(r => r.side === 'up').sort((a, b) => b.sc - a.sc), fall = rows.filter(r => r.side === 'dn').sort((a, b) => b.sc - a.sc);
  const lead = rows.find(r => r.now === 1);
  if (lead) { let k = 0; for (let i = lead.path.length - 1; i >= 0 && lead.path[i] != null && lead.path[i] <= 3; i--) k++; lead.top3 = k; }
  return {T, N, L, Q, rows, rise, fall, lead, src};
}

const picks = (r, short) => {
  const ord = {good: 0, short: 0, sw: 1, neu: 2, bad: 3};
  return r.a.filter(s => s.rs != null && (short ? !s.a50 : s.a50)).map(s => ({s, v: window.BPVerdict(s)}))
    .sort((a, b) => (ord[a.v.lv] ?? 2) - (ord[b.v.lv] ?? 2) || (short ? a.s.rs - b.s.rs : b.s.rs - a.s.rs)).slice(0, 6);
};

// leaders = top 3 today; risers = from the middle, climbing fast with their stocks confirming; slip = a top group falling away
function pickLR({rows, rise, fall, Q}) {
  const leaders = rows.filter(r => r.ago != null).sort((a, b) => a.now - b.now).slice(0, 3);
  let risers = rise.filter(r => r.verdict !== 'Mixed' && r.steam !== 'Faded' && !leaders.includes(r)).sort((a, b) => a.now - b.now).slice(0, 5);
  const loose = !risers.length; if (loose) risers = rise.filter(r => !leaders.includes(r)).slice(0, 3);
  const slip = fall.find(r => r.ago <= Q && r.verdict !== 'Mixed') ?? rows.filter(r => r.ago != null && r.ago <= Q && r.d < 0 && r.trend !== 'Steady').sort((a, b) => a.d - b.d)[0];
  return {leaders, risers, loose, slip, best: [...risers].sort((a, b) => b.sc - a.sc)[0], L1: leaders[0]};
}

window.BPThemes = () => {
  const box = $('#th-body'); if (!box) return;
  const {esc, fmt, sgn, pctCls, tv, saveFile, sig, store} = B(), G = sig(), side = G?.side ?? 'both';
  const AG = analyse('grp'), AE = analyse('etf');
  if (AG) window.BPThemesSum = {rise: AG.rise, fall: AG.fall, lead: AG.lead, N: AG.N, Q: AG.Q, ...pickLR(AG)};
  if (AE) window.BPThemesEtf = {rise: AE.rise, fall: AE.fall, lead: AE.lead, N: AE.N, Q: AE.Q};
  let srcK = store.get('th.src', 'grp'); if (srcK === 'etf' && !AE) srcK = 'grp';
  const segEl = $('#th-src');
  if (segEl) {
    segEl.innerHTML = `<button data-s="grp" aria-pressed="${srcK === 'grp'}">Industry groups${AG ? ` <small>${AG.N}</small>` : ''}</button><button data-s="etf" aria-pressed="${srcK === 'etf'}"${AE ? '' : ' disabled'}>ETF themes${AE ? ` <small>${AE.N}</small>` : ''}</button>`;
    segEl.onclick = e => { const b = e.target.closest('button[data-s]'); if (!b || b.disabled) return; store.set('th.src', b.dataset.s); window.BPThemes(); };
  }
  const A = srcK === 'etf' ? AE : AG;
  if (!A) { box.innerHTML = '<p class="empty">Theme history is not in the data file yet. It appears after the next data run.</p>'; return; }
  const {N, L, Q, rows, rise, fall, lead, T} = A, isE = srcK === 'etf', U = isE ? 'ETFs' : 'groups', U1 = isE ? 'ETF' : 'group';
  const pill = (txt, lv, why) => `<span class="th-pill ${lv}" title="${esc(why)}">${esc(txt)}</span>`;
  const chip = ({s, v}) => `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs} · ${esc(v.v)}: ${esc(v.why)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`;
  const TR = {Improving: 'good', 'Turning up': 'good', 'Holding gains': 'good', Steady: 'neu', Basing: 'neu', Mixed: 'neu', 'Rolling over': 'bad', 'Turning down': 'bad', Weakening: 'bad'};
  const nm = r => isE ? `${r.sym} (${r.name})` : r.g;
  const pp = v => v == null ? null : Math.round(v);
  const chg = v => v == null ? '' : pp(v) === 0 ? ' <small class="note">+0</small>' : ` <small class="${v > 0 ? 'pos' : 'neg'}">${v > 0 ? '+' : ''}${pp(v)}</small>`;
  const chgTxt = (v, what) => v == null ? '' : pp(v) === 0 ? ' (no change)' : ` (${v > 0 ? 'up' : 'down'} ${Math.abs(pp(v))} point${Math.abs(pp(v)) === 1 ? '' : 's'})`;
  const steam = r => r.side === 'up' ? r.steam : r.hold;   // risers: steam check on the climb; leaders: did it hold its best rank
  const stLv = t => ['Accelerating', 'Holding'].includes(t) ? 'good' : ['Faded', 'Slipping'].includes(t) ? 'bad' : 'neu';

  // leaders: the top 3 today; risers: groups from the middle that climbed fast and whose stocks confirm it
  const {leaders, risers, loose, slip, best, L1} = pickLR(A);

  const sent = (r, lead) => `<b>${esc(nm(r))}</b> ${lead ? `ranks ${r.now} of ${N} ${U}` : `is <b class="pos">${esc(r.trend)}</b>${r.now > (L1?.now ?? 1) ? ' but ranks lower' : ''}: ${r.now} of ${N}`}${r.d === 0 ? ', unchanged from five sessions ago' : `, ${r.d > 0 ? 'up' : 'down'} ${Math.abs(r.d)} place${Math.abs(r.d) === 1 ? '' : 's'} from ${r.ago}`}${lead ? `, and its verdict is ${esc(r.trend)}` : ''}. ` +
    `${fmt(r.a50?.[1], 0)}% of its ${isE ? 'holdings' : 'stocks'} are above their 50-DMA${chgTxt(r.da50)} and ${fmt(r.n26?.[1], 0)}% are near a 26-week high${chgTxt(r.dn26)}, with a median RS of ${fmt(r.rs?.[1], 0)}.`;
  const para1 = leaders.length ? `<p>${sent(leaders[0], true)}${leaders.length > 1 ? ` Behind it: ${leaders.slice(1).map(r => `<b>${esc(nm(r))}</b> at ${r.now}${r.d ? ` (${r.d > 0 ? 'up' : 'down'} ${Math.abs(r.d)})` : ' (unchanged)'}`).join(' and ')}.` : ''}</p>` : '';
  const para2 = best ? `<p>${sent(best, false)} The steam check shows <b>${esc(best.steam)}</b>${loose ? ', but the stocks inside it do not confirm the climb yet' : ''}.${risers.length > 1 ? ` Also rising from the middle: ${risers.filter(r => r !== best).map(r => `${esc(nm(r))} (${r.ago} → ${r.now})`).join(', ')}.` : ''}</p>`
    : `<p>No ${U1} has climbed ${Math.max(4, Math.round(N * 0.08))}+ places out of the middle of the ranking in the last ${L} sessions. That usually means leadership is stable: stick with the leaders or wait.</p>`;

  const row = (r, lead) => `<tr${lead ? '' : ' class="up"'}><td><b>${isE ? `<a href="${tv(r.sym)}" target="_blank" rel="noopener">${esc(r.sym)}</a> <small class="note">${esc(r.name)}</small>` : esc(r.g)}</b>${lead ? '' : ' <span class="th-new">rising</span>'}</td>` +
    `<td>${pill(r.trend, TR[r.trend], 'two-leg read of the rank: 10 to 5 sessions ago, then 5 sessions ago to now')}</td>` +
    `<td class="num">${r.r10 == null ? '–' : `<span class="${r.d1 > 0 ? 'pos' : r.d1 < 0 ? 'neg' : ''}">${r.r10} → ${r.ago}</span>`}</td>` +
    `<td class="num"><span class="${r.d > 0 ? 'pos' : r.d < 0 ? 'neg' : ''}">${r.ago} → ${r.now}</span></td>` +
    `<td class="num">${fmt(r.a50?.[1], 0)}%${chg(r.da50)}</td><td class="num">${fmt(r.n26?.[1], 0)}%${chg(r.dn26)}</td><td class="num">${fmt(r.rs?.[1], 0)}</td>` +
    `<td>${pill(steam(r), stLv(steam(r)), r.side === 'up' ? (STEAM.up[r.steam]?.[1] ?? '') : r.hold === 'Holding' ? "today's rank is within a few places of its best this week" : "today's rank has slipped from its best this week")}</td></tr>`;
  const table = `<table class="th-t th-strong"><thead><tr><th style="cursor:default">${isE ? 'Fund' : 'Group'}</th><th style="cursor:default" title="read from both rank legs">Verdict<br><small>both legs</small></th><th class="num" style="cursor:default">Rank of ${N},<br>${2 * L} → ${L} sessions ago</th><th class="num" style="cursor:default">Rank of ${N},<br>${L} sessions ago → now</th><th class="num" style="cursor:default">Above 50-DMA<br>(pts)</th><th class="num" style="cursor:default">Near 26W high<br>(pts)</th><th class="num" style="cursor:default">Median RS</th><th style="cursor:default">Steam check</th></tr></thead><tbody>` +
    leaders.map(r => row(r, true)).join('') + risers.map(r => row(r, false)).join('') + '</tbody></table>';

  const view = best && L1
    ? `<p class="th-view"><b>My view:</b> money is rarely made by buying, or staying in, the top-ranked ${U1}. It is made when a ${U1} from the middle of the ranking crosses into the strong ones. So <b>${esc(nm(best))}</b>, at rank ${best.now} and ${esc(best.trend.toLowerCase())}, has more room to run than <b>${esc(nm(L1))}</b> at number ${L1.now}. ${esc(nm(L1))} can still pay, but the larger move should come from the riser${loose ? ', once its stocks confirm the climb' : ''}.</p>`
    : `<p class="th-view"><b>My view:</b> with no ${U1} crossing up from the middle, there is no early theme to buy. ${L1 ? `Stick to the leaders (${esc(nm(L1))}) on pullbacks, or wait.` : ''}</p>`;
  // ---- long side / short side: the themes to work and their best names
  const upOK = r => ['Improving', 'Turning up', 'Holding gains'].includes(r.trend);
  const longT = [...new Set([best, ...risers, ...leaders.filter(upOK)].filter(Boolean))].slice(0, 3);
  const dnOK = r => ['Weakening', 'Turning down', 'Rolling over'].includes(r.trend);
  const shortT = [...new Set([slip, ...fall.filter(r => r.verdict !== 'Mixed'), ...rows.filter(r => r.ago != null && r.now > N - Q && dnOK(r)).sort((a, b) => b.now - a.now)].filter(Boolean))].slice(0, 3);
  const sideCard = (r, sh) => { const p = picks(r, sh);
    return `<li><div class="lsg-top"><span class="rk">${r.now}</span><b>${isE ? `<a href="${tv(r.sym)}" target="_blank" rel="noopener">${esc(r.sym)}</a> <span class="note" style="font-weight:400">${esc(r.name)}</span>` : esc(r.g)}</b>${pill(r.trend, TR[r.trend], 'two-leg rank read')}<span class="lsg-m">rank ${r.r10 ?? '–'} → ${r.ago} → ${r.now} of ${N} · ${fmt(r.a50?.[1], 0)}% above 50-day · median RS ${fmt(r.rs?.[1], 0)}</span></div>` +
      `<div class="chips">${p.length ? p.map(chip).join('') : `<span class="note">No ${sh ? 'weak name below' : 'strong name above'} its 50-day.</span>`}</div></li>`; };
  const sides = `<div class="ls th-sides">
      <div><div class="ls-h good"><b>Long side</b><span>${U} to buy from, with their strongest names above the 50-day</span></div><ol class="lsg">${longT.map(r => sideCard(r, false)).join('') || `<li class="empty">No ${U1} is rising right now.</li>`}</ol></div>
      <div><div class="ls-h bad"><b>Short side</b><span>${U} to short from, with their weakest names below the 50-day</span></div><ol class="lsg">${shortT.map(r => sideCard(r, true)).join('') || `<li class="empty">No ${U1} is falling right now.</li>`}</ol></div>
    </div>`;

  box.innerHTML = `${sides}<div class="scroll">${table}</div><details class="how"><summary>The full read, and my view</summary><div class="th-read">${para1}${para2}${view}</div></details>`;
  window.BPThemesNow = {N, L, Q, leaders, risers, slip, best, L1, nm}; window.BPLook?.('themes');

  $('#th-title').textContent = best
    ? `${nm(best)} is rising from the middle (${best.ago} → ${best.now})${L1 ? `; ${nm(L1)} still leads` : ''}`
    : `No ${U1} is crossing up this week${L1 ? `: ${nm(L1)} leads` : ''}`;
};
}
