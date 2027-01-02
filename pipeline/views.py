"""
Extra calculations for the "Sector rotation" view:
  * industry group scores, ranks, rank change and weeks in the top 7
  * money flow by company size (mega / large / mid / small cap)
  * daily and weekly chart setups per stock
"""
from __future__ import annotations

import numpy as np
import pandas as pd

TOP_N = 7
MIN_GROUP = 5
TIERS = [("Mega cap", 200e9, np.inf), ("Large cap", 20e9, 200e9), ("Mid cap", 5e9, 20e9), ("Small cap", 0, 5e9)]


# --------------------------------------------------------------------------
# Industry group scores
# --------------------------------------------------------------------------
def group_scores(close: pd.DataFrame, high: pd.DataFrame, groups: pd.Series, weeks: int = 13) -> dict:
    """Score each industry 0-100 on five equally weighted measures, each as a percentile
    rank across groups: median 1-month return, median 3-month return, share above the
    50-day average, share within 5% of the 52-week high, share of RS leaders (top 20%
    of all stocks on 3-month return). Scored weekly so rank change and weeks-in-top-7
    can be shown."""
    r20 = close / close.shift(20) - 1
    r63 = close / close.shift(63) - 1
    a50 = close > close.rolling(50, min_periods=50).mean()
    near = close >= 0.95 * high.rolling(252, min_periods=120).max()
    lead = r63.rank(axis=1, pct=True) >= 0.8
    g = groups.reindex(close.columns)
    sizes = g.value_counts()
    keep = sizes[sizes >= MIN_GROUP].index

    def score_at(i: int) -> pd.Series:
        df = pd.DataFrame({"g": g, "r20": r20.iloc[i], "r63": r63.iloc[i], "a50": a50.iloc[i].astype(float),
                           "near": near.iloc[i].astype(float), "lead": lead.iloc[i].astype(float)})
        df = df[df["g"].isin(keep) & df["r20"].notna()]
        agg = df.groupby("g").agg(r20=("r20", "median"), r63=("r63", "median"), a50=("a50", "mean"),
                                  near=("near", "mean"), lead=("lead", "mean"))
        return (agg.rank(pct=True).mean(axis=1) * 100).round(1)

    n = len(close)
    hist = {}
    for w in range(weeks):
        i = n - 1 - 5 * w
        if i >= 63:
            hist[w] = score_at(i)
    now = hist[0].sort_values(ascending=False)
    rank_now = now.rank(ascending=False, method="first").astype(int)
    prev = hist.get(1)
    rank_prev = prev.rank(ascending=False, method="first").astype(int) if prev is not None else None
    out = []
    for grp, sc in now.items():
        streak = 0
        for w in sorted(hist):
            s = hist[w]
            if grp in s.index and s.rank(ascending=False, method="first")[grp] <= TOP_N:
                streak += 1
            else:
                break
        out.append({"g": grp, "score": float(sc), "rank": int(rank_now[grp]),
                    "prev": int(rank_prev[grp]) if rank_prev is not None and grp in rank_prev.index else None,
                    "weeks": streak, "n": int(sizes[grp]),
                    "hist": [float(hist[w].get(grp, np.nan)) if not np.isnan(hist[w].get(grp, np.nan)) else None
                             for w in sorted(hist, reverse=True)]})
    return {"groups": out, "top": TOP_N}


# --------------------------------------------------------------------------
# Rising and falling themes: daily rank path plus inside-the-group breadth, now vs N sessions ago
# --------------------------------------------------------------------------
def themes(close: pd.DataFrame, high: pd.DataFrame, groups: pd.Series, look: int = 5, path: int = 15) -> dict:
    """For each industry group: its daily rank over the last `path` sessions (same score as
    group_scores), and now vs `look` sessions ago: share above the 50-day, share within 5% of a
    26-week and 52-week high, median RS rating (1-99) and median 1-month return."""
    r20 = close / close.shift(20) - 1
    r63 = close / close.shift(63) - 1
    a50 = close > close.rolling(50, min_periods=50).mean()
    near = close >= 0.95 * high.rolling(252, min_periods=120).max()
    n26 = close >= 0.95 * high.rolling(126, min_periods=100).max()
    lead = r63.rank(axis=1, pct=True) >= 0.8
    g = groups.reindex(close.columns)
    sizes = g.value_counts()
    keep = sizes[sizes >= MIN_GROUP].index
    n = len(close)
    idx = [i for i in range(n - path, n) if i >= 252]
    if len(idx) <= look:
        return {}

    def rs_at(i):
        c = close.iloc[i]
        raw = sum(w * (c / close.iloc[i - k] - 1) for w, k in ((0.4, 63), (0.2, 126), (0.2, 189), (0.2, 252)))
        return raw.rank(pct=True) * 98 + 1

    def stats_at(i):
        df = pd.DataFrame({"g": g, "r20": r20.iloc[i], "r63": r63.iloc[i], "a50": a50.iloc[i].astype(float),
                           "near": near.iloc[i].astype(float), "lead": lead.iloc[i].astype(float),
                           "n26": n26.iloc[i].astype(float), "rs": rs_at(i)})
        df = df[df["g"].isin(keep) & df["r20"].notna()]
        agg = df.groupby("g").agg(r20=("r20", "median"), r63=("r63", "median"), a50=("a50", "mean"),
                                  near=("near", "mean"), lead=("lead", "mean"), n26=("n26", "mean"), rs=("rs", "median"))
        score = agg[["r20", "r63", "a50", "near", "lead"]].rank(pct=True).mean(axis=1) * 100
        agg["rank"] = score.round(1).rank(ascending=False, method="first")
        return agg

    snaps = [stats_at(i) for i in idx]
    now, ago = snaps[-1], snaps[-1 - look]
    ago2 = snaps[-1 - 2 * look] if len(snaps) > 2 * look else None
    r1 = lambda x: None if x is None or pd.isna(x) else round(float(x), 1)
    out = []
    for grp in now.index:
        pth = [int(s.loc[grp, "rank"]) if grp in s.index else None for s in snaps]
        a = ago.loc[grp] if grp in ago.index else None
        nw = now.loc[grp]
        pair = lambda k, m=100: [r1(a[k] * m) if a is not None else None, r1(nw[k] * m)]
        b = ago2.loc[grp] if ago2 is not None and grp in ago2.index else None
        p10 = {k: (r1(b[k] * m) if b is not None else None) for k, m in (("a50", 100), ("n26", 100), ("rs", 1))}
        out.append({"g": grp, "n": int(sizes[grp]), "path": pth,
                    "a50": pair("a50"), "n26": pair("n26"), "n52": pair("near"), "rs": pair("rs", 1), "r20": pair("r20"), "p10": p10})
    return {"look": look, "dates": [close.index[i].strftime("%Y-%m-%d") for i in idx], "total": len(now), "groups": out}


# --------------------------------------------------------------------------
# Money flow by company size
# --------------------------------------------------------------------------
def cap_tiers(close: pd.DataFrame, vol: pd.DataFrame, caps: pd.Series) -> list[dict] | None:
    caps = caps.reindex(close.columns)
    if caps.isna().all() or (caps.fillna(0) == 0).all():
        return None
    ret = close.pct_change(fill_method=None)
    dv = close * vol
    signed = np.sign(ret) * dv                      # up-day dollar volume minus down-day dollar volume
    tot5 = dv.iloc[-5:].sum().sum()
    tot5p = dv.iloc[-10:-5].sum().sum()
    ema9, ema20 = (close.ewm(span=k, adjust=False).mean().iloc[-1] for k in (9, 20))
    last = close.iloc[-1]
    rows = []
    for name, lo, hi in TIERS:
        cols = caps[(caps >= lo) & (caps < hi)].index
        if len(cols) < 3:
            continue
        r5 = (last[cols] / close[cols].iloc[-6] - 1).median()
        r20 = (last[cols] / close[cols].iloc[-21] - 1).median()
        sh5 = dv[cols].iloc[-5:].sum().sum() / tot5 if tot5 else np.nan
        sh5p = dv[cols].iloc[-10:-5].sum().sum() / tot5p if tot5p else np.nan
        rows.append({
            "tier": name, "lo": lo, "hi": None if np.isinf(hi) else hi, "n": int(len(cols)),
            "r5": round(100 * float(r5), 2), "r20": round(100 * float(r20), 2),
            "flow5": round(float(signed[cols].iloc[-5:].sum().sum()) / 1e9, 2),
            "flow20": round(float(signed[cols].iloc[-20:].sum().sum()) / 1e9, 2),
            "a10": round(100 * float((last[cols] > ema9[cols]).mean()), 1),
            "a20": round(100 * float((last[cols] > ema20[cols]).mean()), 1),
            "share5": round(100 * float(sh5), 1), "shareChg": round(100 * float(sh5 - sh5p), 2),
        })
    # points: rank the tiers on six measures, 4 points for best ... 1 for worst (max 24)
    keys = ["r5", "r20", "flow5", "flow20", "a20", "shareChg"]
    if rows:
        df = pd.DataFrame(rows)
        pts = sum(df[k].rank(method="min", na_option="bottom").fillna(0) for k in keys)   # best tier gets len(df) points per measure
        for r, p in zip(rows, pts):
            r["points"] = int(p) if pd.notna(p) else 0
        rows.sort(key=lambda r: ["Mega cap", "Large cap", "Mid cap", "Small cap"].index(r["tier"]))
    return rows


# --------------------------------------------------------------------------
# Chart setups
# --------------------------------------------------------------------------
def setups(close: pd.DataFrame, high: pd.DataFrame, low: pd.DataFrame) -> dict[str, dict]:
    """Daily 'tight' : 10-day range under 8% of price, above rising 50-day average,
                       within 15% of the 52-week high.
       Daily 'pullback': strong 3-month trend (+15%), above 50 and 200-day averages,
                       down over the last 5 days and back within 3% of the 20 EMA.
       Weekly '3 weeks tight': last 3 weekly closes within 1.5% of each other, above the
                       10-week (50-day) average."""
    last = close.iloc[-1]
    rng10 = (high.iloc[-10:].max() - low.iloc[-10:].min()) / last
    ema20 = close.ewm(span=20, adjust=False).mean().iloc[-1]
    sma50 = close.rolling(50).mean()
    s50, s50p = sma50.iloc[-1], sma50.iloc[-11]
    sma200 = close.iloc[-200:].mean()
    hi52 = high.iloc[-252:].max()
    r63 = last / close.iloc[-64] - 1
    r5 = last / close.iloc[-6] - 1
    wk = close.iloc[[-11, -6, -1]]                      # last three weekly closes (approx. Fridays)
    wt = (wk.max() / wk.min() - 1) <= 0.015
    out = {}
    for t in close.columns:
        if pd.isna(last[t]) or pd.isna(s50[t]):
            continue
        d = None
        if rng10[t] <= 0.08 and last[t] > s50[t] > s50p[t] and last[t] >= 0.85 * hi52[t]:
            d = "tight"
        elif (r63[t] >= 0.15 and last[t] > s50[t] and last[t] > sma200[t] and r5[t] < 0
              and abs(last[t] / ema20[t] - 1) <= 0.03):
            d = "pullback"
        w = bool(wt[t] and last[t] > s50[t])
        if d or w:
            out[t] = {"sd": d, "sw": w}
    return out
