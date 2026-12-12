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

window.BPThemes = () => {
  const box = $('#th-body'); if (!box) return;
  const {esc, fmt, sgn, pctCls, tv, saveFile, sig, store} = B(), G = sig(), side = G?.side ?? 'both';
  const AG = analyse('grp'), AE = analyse('etf');
  if (AG) window.BPThemesSum = {rise: AG.rise, fall: AG.fall, lead: AG.lead, N: AG.N, Q: AG.Q};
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
  const pts = v => v == null ? '–' : `<span class="${pctCls(v)}">${sgn(v, 0)}</span>`;
  const chip = ({s, v}) => `<a class="chip ${v.lv === 'good' ? 'h6' : v.lv === 'short' ? 'sh sv' : v.lv === 'sw' ? 'sh' : ''}" href="${tv(s.t)}" target="_blank" rel="noopener" title="${esc(s.n)} · RS ${s.rs} · ${esc(v.v)}: ${esc(v.why)}">${esc(s.t)}<span class="r">${s.rs}</span></a>`;
  const pill = (txt, lv, why) => `<span class="th-pill ${lv}" title="${esc(why)}">${esc(txt)}</span>`;
  const vPill = r => pill(r.verdict, VERD[r.verdict][0], VERD[r.verdict][1]);
  const sPill = r => { const m = STEAM[r.side][r.steam]; return pill(r.steam, m[0], m[1]); };

  // rank path sparkline: y = rank (1 at top), shaded top and bottom fifth, hollow dot = 5 sessions ago
  const spark = (r, w = 180, h = 46) => {
    const P = r.path, n = P.length, X = i => 3 + i * (w - 6) / (n - 1), Y = k => 3 + (k - 1) * (h - 6) / (N - 1);
    const line = P.map((k, i) => k == null ? null : `${X(i).toFixed(1)},${Y(k).toFixed(1)}`).filter(Boolean).join(' ');
    const c = r.side === 'dn' ? 'var(--dn)' : r.side === 'up' ? 'var(--up)' : 'var(--neu-d)', ia = n - 1 - L;
    return `<svg class="th-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Rank over ${n} sessions: ${P.filter(x => x != null).join(', ')}">
      <rect x="0" y="0" width="${w}" height="${Y(Q + 0.5)}" class="z-up"/><rect x="0" y="${Y(N - Q + 0.5)}" width="${w}" height="${h - Y(N - Q + 0.5)}" class="z-dn"/>
      <line x1="${X(ia)}" x2="${X(ia)}" y1="0" y2="${h}" class="th-now5"/>
      <polyline points="${line}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${P[ia] != null ? `<circle cx="${X(ia)}" cy="${Y(P[ia])}" r="3.5" fill="var(--panel)" stroke="${c}" stroke-width="2"/>` : ''}
      <circle cx="${X(n - 1)}" cy="${Y(P[n - 1])}" r="4" fill="${c}" stroke="var(--panel)" stroke-width="2"/></svg>`;
  };
  const meter = (lbl, p, unit = '%') => {
    const a = p?.[0], b = p?.[1]; if (b == null) return '';
    const d = a == null ? null : b - a, max = unit === '%' ? 100 : 99;
    return `<div class="th-m"><span class="th-ml">${lbl}</span><span class="th-bar"><i class="was" style="width:${Math.max(0, Math.min(100, 100 * (a ?? b) / max))}%"></i><i class="is ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}" style="width:${Math.max(0, Math.min(100, 100 * b / max))}%"></i></span><span class="th-mv">${fmt(b, 0)}${unit === '%' ? '%' : ''} <small>${d == null ? '' : pts(d)}</small></span></div>`;
  };
  const why = r => {
    const up = r.side === 'up', bits = [`${up ? 'climbed' : 'dropped'} ${Math.abs(r.d)} places in ${L} sessions (#${r.ago} → #${r.now} of ${N} ${U})`];
    const pp = v => Math.round(Math.abs(v));
    if (r.da50 != null && pp(r.da50) >= 1) bits.push(`${pp(r.da50)} points ${r.da50 > 0 ? 'more' : 'fewer'} of its stocks above the 50-day`);
    if (r.dn26 != null && pp(r.dn26) >= 1) bits.push(`${pp(r.dn26)} points ${r.dn26 > 0 ? 'more' : 'fewer'} near a 26-week high`);
    if (bits.length === 1) bits.push('the stocks inside it have not changed much yet');
    if (r.d1 != null) bits.push(`the ${L} sessions before that: ${r.d1 > 0 ? `up ${r.d1} places` : r.d1 < 0 ? `down ${-r.d1} places` : 'no change'} (#${r.r10} → #${r.ago}), so the two-way read is ${r.trend.toLowerCase()}`);
    return bits.join('; ') + '.';
  };
  const card = r => {
    const short = r.side === 'dn', p = picks(r, short), ns = p.filter(x => x.v.lv === (short ? 'short' : 'good')).length;
    return `<article class="th-card ${r.side}" id="th-${encodeURIComponent(r.g).replace(/%/g, '')}">
      <header><div class="th-pills">${vPill(r)}${sPill(r)}</div><h4>${isE ? `<a href="${tv(r.sym)}" target="_blank" rel="noopener">${esc(r.sym)}</a> · ${esc(r.name)}` : esc(r.g)}</h4><small class="note">${isE ? `${r.a.length} holdings tracked · ${esc(r.grp)} · fund 1M` : `${r.n} stocks · 1M median`} <span class="${pctCls(r.r20?.[1])}">${sgn(r.r20?.[1])}%</span></small></header>
      <div class="th-journey"><div class="th-rk">${r.r10 != null ? `<span class="th-from th-f10" title="${2 * L} sessions ago">#${r.r10}</span><span class="th-ar">→</span>` : ''}<span class="th-from" title="${L} sessions ago">#${r.ago}</span><span class="th-arr ${short ? 'neg' : 'pos'}">${short ? '▼' : '▲'} ${Math.abs(r.d)}</span><span class="th-to">#${r.now}</span></div>${spark(r)}</div>
      ${meter('Above 50-day', r.a50)}${meter('Near 26-wk high', r.n26)}${meter('Median RS', r.rs, 'rs')}
      <p class="th-why">${esc(why(r))} Steam check: ${esc(STEAM[r.side][r.steam][1])}.</p>
      <div class="th-stk"><small class="note">${short ? 'Weakest names below the 50-day' : 'Strongest names above the 50-day'}${ns ? ` · ${ns} with a ${short ? 'short' : 'buy'} setup today` : ''}</small>
        <div class="chips">${p.length ? p.map(chip).join('') : `<span class="note">No stock ${short ? 'below' : 'above'} its 50-day.</span>`}</div></div>
    </article>`;
  };

  // ---- crossing map: rank 5 sessions ago (x) vs rank now (y), strong to the right and top
  const W = 640, H = 440, ml = 48, mr = 16, mt = 16, mb = 44, pw = W - ml - mr, ph = H - mt - mb;
  const x = k => ml + (N - k) * pw / (N - 1), y = k => mt + (k - 1) * ph / (N - 1);
  const qa = Q + 0.5, qb = N - Q + 0.5;
  const named = new Set([...rise.slice(0, 4), ...fall.slice(0, 4), ...(lead ? [lead] : [])].map(r => r.g));
  const short = s => s.length > 24 ? s.slice(0, 23) + '…' : s;
  const dots = rows.filter(r => r.ago != null).sort((a, b) => (a.side ? 1 : 0) - (b.side ? 1 : 0)).map(r => {
    const cx = x(r.ago), cy = y(r.now), cls = r.side ? `${r.side}${r.verdict === 'Mixed' ? ' mx' : ''}` : 'flat';
    const lab = named.has(r.g) ? `<text x="${cx + (cx > W - 190 ? -9 : 9)}" y="${cy + 4}" text-anchor="${cx > W - 190 ? 'end' : 'start'}" class="th-lab">${esc(isE ? r.sym : short(r.g))}</text>` : '';
    return `<g class="th-dot ${cls}" data-g="${esc(r.g)}" tabindex="0"><circle class="hit" cx="${cx}" cy="${cy}" r="11"/><circle cx="${cx}" cy="${cy}" r="${r.side ? 5.5 : 4}"/>${lab}</g>`;
  }).join('');
  const ticks = [1, Q, Math.round(N / 2), N - Q, N].filter((v, i, a) => a.indexOf(v) === i);
  const map = `<svg viewBox="0 0 ${W} ${H}" class="th-map" role="img" aria-label="Crossing map of ${N} ${isE ? 'ETF themes' : 'industry groups'}: rank ${L} sessions ago against rank today">
    <rect x="${ml}" y="${mt}" width="${x(qa) - ml}" height="${y(qa) - mt}" class="z-in"/>
    <rect x="${x(qb)}" y="${y(qb)}" width="${W - mr - x(qb)}" height="${mt + ph - y(qb)}" class="z-out"/>
    <rect x="${x(qa)}" y="${mt}" width="${W - mr - x(qa)}" height="${y(qa) - mt}" class="z-st"/>
    <rect x="${ml}" y="${y(qb)}" width="${x(qb) - ml}" height="${mt + ph - y(qb)}" class="z-st"/>
    <text x="${ml + 8}" y="${mt + 16}" class="z-t up">BREAKING IN ↗</text>
    <text x="${W - mr - 8}" y="${y(qa) - 8}" text-anchor="end" class="z-t">STAYED STRONG</text>
    <text x="${W - mr - 8}" y="${mt + ph - 8}" text-anchor="end" class="z-t dn">BREAKING DOWN ↘</text>
    <text x="${ml + 8}" y="${y(qb) + 16}" class="z-t">STAYED WEAK</text>
    <line x1="${x(N)}" y1="${y(N)}" x2="${x(1)}" y2="${y(1)}" class="th-diag"/>
    <text x="${x(N * 0.42)}" y="${y(N * 0.42) + 16}" class="th-diag-t" transform="rotate(${(-Math.atan2(ph, pw) * 180 / Math.PI).toFixed(1)} ${x(N * 0.42)} ${y(N * 0.42) + 16})">no change</text>
    ${ticks.map(t => `<text x="${x(t)}" y="${H - mb + 18}" text-anchor="middle" class="th-tk">#${t}</text><text x="${ml - 8}" y="${y(t) + 4}" text-anchor="end" class="th-tk">#${t}</text>`).join('')}
    <text x="${ml + pw / 2}" y="${H - 6}" text-anchor="middle" class="th-ax">Rank ${L} sessions ago → stronger</text>
    <text x="14" y="${mt + ph / 2}" text-anchor="middle" class="th-ax" transform="rotate(-90 14 ${mt + ph / 2})">Rank today → stronger</text>
    ${dots}</svg>`;

  // ---- spotlight: the best theme on the side the market favours, with the #1 group as contrast
  const sp = side === 'short' ? fall.find(r => r.verdict !== 'Mixed') : side === 'long' ? rise.find(r => r.verdict !== 'Mixed') : [rise.find(r => r.verdict !== 'Mixed'), fall.find(r => r.verdict !== 'Mixed')].filter(Boolean).sort((a, b) => b.sc - a.sc)[0];
  const spAlt = sp ? null : (side === 'short' ? fall[0] : rise[0]);
  const focus = sp ?? spAlt;
  const leadTxt = lead ? `<div class="th-lead"><span class="mm-k">For contrast: the #1 ${U1}</span><b>${esc(lead.g)}</b><small>${lead.top3 >= lead.path.length ? `in the top 3 for all ${lead.path.length} sessions shown` : `in the top 3 for the last ${lead.top3} session${lead.top3 === 1 ? '' : 's'}`} · ${fmt(lead.a50?.[1], 0)}% above the 50-day · median RS ${fmt(lead.rs?.[1], 0)}</small><p>${lead.top3 >= 8 ? 'Long-running leader: crowded. Hold winners, but new buys need a tight setup; the bigger upside is usually in the ${U} breaking in.' : lead.ago > Q ? 'A new leader that just broke in: this is the move the idea is about.' : 'Leading, but not for long. Fine for longs with tight setups.'}</p></div>` : '';
  const spot = focus ? `<div class="th-spot ${focus.side}"><span class="mm-k">${focus.side === 'up' ? 'Rising theme to work today' : 'Falling theme to work today'}${sp ? '' : ' <small>(not confirmed yet)</small>'}</span>
      <h3>${esc(focus.g)}</h3><div class="th-pills">${vPill(focus)}${sPill(focus)}</div>
      <div class="th-big"><span>#${focus.ago}</span><b class="${focus.side === 'up' ? 'pos' : 'neg'}">${focus.side === 'up' ? '→' : '→'}</b><span class="${focus.side === 'up' ? 'pos' : 'neg'}">#${focus.now}</span><small>of ${N} ${U}</small></div>
      <p>${esc(why(focus))}</p>
      <p class="th-plan"><b>${focus.side === 'up' ? 'Plan' : 'Plan'}:</b> ${focus.side === 'up' ? 'buy pullbacks or tight bases in its strongest names; drop it if the steam check turns to Faded.' : 'short failed bounces in its weakest names; drop it if the steam check turns to Bouncing.'}${(focus.side === 'up' && side === 'short') || (focus.side === 'dn' && side === 'long') ? ' Against today\'s market bias: small size or watchlist only.' : ''}</p>
      <div class="chips">${picks(focus, focus.side === 'dn').slice(0, 5).map(chip).join('')}</div></div>` : `<div class="th-spot"><span class="mm-k">Theme to work today</span><h3>No ${U1} is crossing right now</h3><p>No ${U1} moved ${Math.max(4, Math.round(N * 0.08))}+ places in ${L} sessions from the middle of the ranking. Stay with the strongest and weakest ${U} below.</p></div>`;

  // ---- summary strip
  const cnt = (a, v) => a.filter(r => r.verdict === v).length;
  const strip = [
    ['Breaking in', cnt(rise, 'Breaking in'), 'good', `crossed into the top ${Q}`],
    ['Climbing', cnt(rise, 'Climbing'), 'good', `up ${Math.max(4, Math.round(N * 0.08))}+ places, not top ${Q} yet`],
    ['Losing the lead', cnt(fall, 'Losing the lead'), 'bad', `fell out of the top ${Q}`],
    ['Breaking down', cnt(fall, 'Breaking down') + cnt(fall, 'Sliding'), 'bad', `down ${Math.max(4, Math.round(N * 0.08))}+ places toward the bottom ${Q}`],
  ].map(([k, n, lv, s]) => `<div class="th-cnt ${lv}"><b>${n}</b><span>${k}</span><small>${s}</small></div>`).join('');

  // ---- full table
  const all = rows.filter(r => r.ago != null);
  const tbl = () => {
    const k = B().store.get('th.sort', 'd'), dir = k === 'g' || k === 'now' ? 1 : -1;
    const val = r => k === 'g' ? r.g : k === 'now' ? r.now : k === 'd' ? r.d : k === 'a50' ? r.da50 ?? -999 : k === 'n26' ? r.dn26 ?? -999 : k === 'rs' ? r.rs?.[1] ?? -1 : k === 'drs' ? r.drs ?? -999 : r.d;
    const srt = [...all].sort((a, b) => { const p = val(a), q = val(b); return typeof p === 'string' ? p.localeCompare(q) : dir * (p - q); });
    const th = (key, lbl, num = true) => `<th class="${num ? 'num' : ''}${key === k ? ' sortcol' : ''}" data-tk="${key}">${lbl}</th>`;
    $('#th-tbl').innerHTML = `<table class="th-t"><thead><tr><th style="cursor:default">Verdict</th>${th('g', 'Theme', false)}${th('now', `Rank<br><small>${2 * L}d → ${L}d → now</small>`)}${th('d', 'Places<br><small>last ${L}d</small>')}${th('a50', `Above 50-day<br><small>${2 * L}d → ${L}d → now</small>`)}${th('n26', `Near 26-wk high<br><small>${2 * L}d → ${L}d → now</small>`)}${th('rs', `Median RS<br><small>${2 * L}d → ${L}d → now</small>`)}<th style="cursor:default">Rising / falling</th><th style="cursor:default">Steam</th></tr></thead><tbody>` +
      srt.map(r => `<tr class="${r.side ?? ''}"><td>${tv2(r)}</td><td><b>${esc(r.g)}</b> <small class="note">${isE ? r.a.length : r.n}</small></td><td class="num">${rtri(r)}</td><td class="num ${k === 'd' ? 'sortcol' : ''}">${r.d ? `<span class="${r.d > 0 ? 'pos' : 'neg'}">${r.d > 0 ? '▲' : '▼'} ${Math.abs(r.d)}</span>` : '<span class="note">=</span>'}</td>` +
        `<td class="num">${tri(r.t50, '%')}</td><td class="num">${tri(r.t26, '%')}</td><td class="num">${tri(r.trs)}</td>` +
        `<td>${r.verdict ? vPill(r) : '<small class="note">steady</small>'}</td><td>${r.steam ? sPill(r) : ''}</td></tr>`).join('') + '</tbody></table>';
  };

  // ---- strong themes: the groups in the top fifth today plus every rising one, read like a watchlist
  const strong = [...rows.filter(r => r.ago != null && (r.now <= Q || r.side === 'up'))].sort((a, b) => a.now - b.now);
  const TR = {Improving: 'good', 'Turning up': 'good', 'Holding gains': 'good', Steady: 'neu', Basing: 'neu', Mixed: 'neu', 'Rolling over': 'bad', 'Turning down': 'bad', Weakening: 'bad'};
  const TRW = {Improving: 'rank up in both 5-session legs: the move is building', 'Turning up': 'flat or down in the first leg, up in the last 5 sessions: an early turn', 'Holding gains': 'climbed in the first leg and held it in the last 5 sessions',
    Steady: 'little change in either leg', Basing: 'fell in the first leg, stopped falling in the last 5 sessions', Mixed: 'the rank moved one way but the stocks inside moved the other',
    'Rolling over': 'climbed in the first leg, fell back in the last 5 sessions', 'Turning down': 'flat in the first leg, down in the last 5 sessions', Weakening: 'rank down in both 5-session legs'};
  const tv2 = r => pill(r.trend, TR[r.trend], TRW[r.trend]);
  const ar = (a, b, th = 0.5) => a == null || b == null ? '<span class="th-ar">→</span>' : `<span class="th-ar ${b - a > th ? 'pos' : b - a < -th ? 'neg' : ''}">→</span>`;
  const tri = (t, u = '') => `<span class="th-tri">${t[0] == null ? '–' : fmt(t[0], 0)}${ar(t[0], t[1])}${t[1] == null ? '–' : fmt(t[1], 0)}${ar(t[1], t[2])}<b>${t[2] == null ? '–' : fmt(t[2], 0)}${u}</b></span>`;
  const rtri = r => `<span class="th-tri">${r.r10 ?? '–'}${ar(r.ago, r.r10)}${r.ago}${ar(r.now, r.ago)}<b>${r.now}</b></span>`;
  const dd = (v, u = ' pts') => v == null ? '' : Math.round(v) === 0 ? '<small class="note">=</small>' : `<small class="${pctCls(v)}">${v > 0 ? '▲' : v < 0 ? '▼' : ''}${fmt(Math.abs(v), 0)}${u}</small>`;
  const strongTbl = `<table class="th-t th-strong"><thead><tr><th style="cursor:default">Verdict</th><th style="cursor:default">Theme</th><th class="num" style="cursor:default">Rank of ${N}<br><small>${2 * L}d → ${L}d → now</small></th><th class="num" style="cursor:default">% above 50-DMA<br><small>${2 * L}d → ${L}d → now</small></th><th class="num" style="cursor:default">% near 26w high<br><small>${2 * L}d → ${L}d → now</small></th><th class="num" style="cursor:default">Median RS<br><small>${2 * L}d → ${L}d → now</small></th><th style="cursor:default">Steam check</th></tr></thead><tbody>` +
    strong.map(r => `<tr class="${r.side === 'up' ? 'up' : ''}"><td>${tv2(r)}</td><td><b>${esc(r.g)}</b> <small class="note">${isE ? r.a.length : r.n}</small>${r.side === 'up' ? ` <span class="th-new">${r.now <= Q ? 'new' : 'rising'}</span>` : ''}</td><td class="num">${rtri(r)}</td>` +
      `<td class="num">${tri(r.t50, '%')}</td><td class="num">${tri(r.t26, '%')}</td><td class="num">${tri(r.trs)}</td>` +
      `<td>${pill(r.hold, r.hold === 'Holding' ? 'good' : 'bad', r.hold === 'Holding' ? 'today\'s rank is within a few places of its best this week' : 'today\'s rank has slipped from its best this week')}</td></tr>`).join('') + '</tbody></table>';

  box.innerHTML = `<div class="th-strip">${strip}</div>
    <h3 class="bxh">Strong themes <small class="note">top ${Q} of ${N} ${U} today, plus every ${U1} climbing into them</small></h3>
    <div class="scroll">${strongTbl}</div>
    <h3 class="bxh">Crossing map</h3>
    <div class="th-top"><figure class="th-fig">${map}<div class="th-tip" hidden></div>
      <figcaption class="legend"><span><i style="background:var(--up)"></i>Rising (${rise.length})</span><span><i style="background:var(--dn)"></i>Falling (${fall.length})</span><span><i style="background:var(--neu)"></i>Steady</span><span>Faint dot = rank moved but breadth does not confirm</span></figcaption></figure>
      <div class="th-side">${spot}${leadTxt}</div></div>
    <div class="ls th-cols">
      <div><div class="ls-h good"><b>Rising: the next leaders</b><span>${rise.length} ${U}</span><button class="btn" id="th-tv-up" type="button">TradingView list ⬇</button></div>
        <div class="th-list">${rise.slice(0, 6).map(card).join('') || `<p class="empty">No ${U1} climbed ${Math.max(4, Math.round(N * 0.08))}+ places from the middle in ${L} sessions.</p>`}</div></div>
      <div><div class="ls-h bad"><b>Falling: the next laggards</b><span>${fall.length} ${U}</span><button class="btn" id="th-tv-dn" type="button">TradingView list ⬇</button></div>
        <div class="th-list">${fall.slice(0, 6).map(card).join('') || `<p class="empty">No ${U1} dropped ${Math.max(4, Math.round(N * 0.08))}+ places from the middle in ${L} sessions.</p>`}</div></div>
    </div>
    <details class="th-all"><summary>All ${all.length} ${U}: rank ${L} sessions ago vs today</summary><div class="scroll" id="th-tbl"></div></details>`;
  tbl();
  $('#th-tbl').onclick = e => { const h = e.target.closest('th[data-tk]'); if (!h) return; B().store.set('th.sort', h.dataset.tk); tbl(); };

  // hover tooltip and click-to-card on the map
  const fig = $('.th-fig'), tip = $('.th-tip'), byG = new Map(rows.map(r => [r.g, r]));
  const show = el => {
    const r = byG.get(el.dataset.g); if (!r) return;
    const fb = fig.getBoundingClientRect(), cb = el.querySelector('circle:not(.hit)').getBoundingClientRect();
    tip.innerHTML = `<b>${esc(r.g)}</b><span>${r.r10 != null ? `#${r.r10} → ` : ''}#${r.ago} → #${r.now} · ${esc(r.trend)} <span class="${r.d > 0 ? 'pos' : r.d < 0 ? 'neg' : ''}">${r.d > 0 ? '▲' : r.d < 0 ? '▼' : '='} ${Math.abs(r.d) || ''}</span></span><span>Above 50-day ${fmt(r.a50?.[1], 0)}% (${r.da50 == null ? '–' : sgn(r.da50, 0)}) · RS ${fmt(r.rs?.[1], 0)}</span>${r.verdict ? `<span>${esc(r.verdict)} · steam ${esc(r.steam)}</span>` : ''}`;
    tip.hidden = false;
    const l = cb.left - fb.left + cb.width / 2, t = cb.top - fb.top;
    tip.style.left = Math.min(Math.max(l, 110), fb.width - 110) + 'px'; tip.style.top = (t - 8) + 'px';
  };
  fig.querySelectorAll('.th-dot').forEach(el => {
    el.onmouseenter = el.onfocus = () => show(el);
    el.onmouseleave = el.onblur = () => { tip.hidden = true; };
    el.onclick = () => { const c = document.getElementById('th-' + encodeURIComponent(el.dataset.g).replace(/%/g, '')); if (c) { c.scrollIntoView({behavior: 'smooth', block: 'center'}); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1200); } };
  });

  const tvTxt = (list, sh) => list.map(r => { const p = picks(r, sh).map(x => x.s.t); if (isE) p.unshift(r.sym); return p.length ? `###${r.g.replace(/[,·]/g, ' ').replace(/\s+/g, ' ')},${p.join(',')}` : ''; }).filter(Boolean).join(',');
  $('#th-tv-up').onclick = e => saveFile(tvTxt(rise, false), isE ? 'Rising ETF themes' : 'Rising themes', 'txt', e.currentTarget);
  $('#th-tv-dn').onclick = e => saveFile(tvTxt(fall, true), isE ? 'Falling ETF themes' : 'Falling themes', 'txt', e.currentTarget);

  const top = focus ?? null;
  $('#th-title').textContent = top
    ? `${isE ? top.sym + ' (' + top.name + ')' : top.g} is ${top.side === 'up' ? (top.verdict === 'Breaking in' ? 'breaking into the leaders' : 'climbing the ranks') : (top.verdict === 'Losing the lead' ? 'losing the lead' : 'sliding toward the bottom')}: ${rise.length} ${isE ? 'ETF themes' : 'groups'} rising, ${fall.length} falling`
    : `No theme is crossing this week: ${rise.length} rising, ${fall.length} falling`;
};
}
