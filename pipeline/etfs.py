"""
Industry-group ETF performance for Breadth Pulse.

Edit ETF_GROUPS to add or remove funds; any symbol Yahoo Finance knows works.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

ETF_GROUPS = [
    ("Broad market", [("SPY", "S&P 500"), ("QQQ", "Nasdaq 100"), ("DIA", "Dow 30"), ("IWM", "Russell 2000"),
                      ("MDY", "S&P MidCap 400"), ("RSP", "S&P 500 equal weight")]),
    ("Sectors", [("XLK", "Technology"), ("XLC", "Communication services"), ("XLY", "Consumer discretionary"),
                 ("XLF", "Financials"), ("XLI", "Industrials"), ("XLV", "Health care"), ("XLE", "Energy"),
                 ("XLB", "Materials"), ("XLRE", "Real estate"), ("XLP", "Consumer staples"), ("XLU", "Utilities")]),
    ("Technology", [("SMH", "Semiconductors"), ("IGV", "Software"), ("CIBR", "Cybersecurity"),
                    ("SKYY", "Cloud computing"), ("FDN", "Internet"), ("BOTZ", "Robotics & AI"),
                    ("ARKK", "Disruptive innovation")]),
    ("Financials", [("KRE", "Regional banks"), ("KBE", "Banks"), ("KIE", "Insurance"), ("IAI", "Brokers & exchanges")]),
    ("Health care", [("XBI", "Biotech"), ("IHI", "Medical devices"), ("XPH", "Pharmaceuticals")]),
    ("Industrials & transport", [("ITA", "Aerospace & defense"), ("IYT", "Transportation"),
                                 ("PAVE", "Infrastructure"), ("JETS", "Airlines")]),
    ("Consumer & housing", [("XHB", "Homebuilders"), ("XRT", "Retail"), ("PEJ", "Leisure & entertainment")]),
    ("Energy & materials", [("XOP", "Oil & gas producers"), ("OIH", "Oil services"), ("TAN", "Solar"),
                            ("URA", "Uranium"), ("XME", "Metals & mining"), ("COPX", "Copper miners"),
                            ("GDX", "Gold miners")]),
    ("Commodities, bonds & crypto", [("GLD", "Gold"), ("SLV", "Silver"), ("USO", "Crude oil"),
                                     ("CPER", "Copper"), ("UNG", "Natural gas"),
                                     ("DBA", "Agriculture"), ("UUP", "US dollar"), ("TLT", "20+ year Treasuries"),
                                     ("IBIT", "Bitcoin"), ("ETHA", "Ether")]),
]
ALL = [(s, n, g) for g, items in ETF_GROUPS for s, n in items]


BARS: dict[str, pd.DataFrame] = {}      # daily high, low and close per fund, filled by the loader, for the trade levels


def load_etfs_yahoo() -> dict[str, pd.Series]:
    import yfinance as yf
    raw = yf.download([s for s, _, _ in ALL], period="2y", interval="1d", auto_adjust=True, progress=False)
    df = raw["Close"]
    for s, _, _ in ALL:
        if s in df:
            BARS[s] = pd.DataFrame({"h": raw["High"][s], "l": raw["Low"][s], "c": df[s]}).dropna()
    return {s: df[s].dropna() for s, _, _ in ALL if s in df and df[s].notna().sum() > 5}


def make_demo_etfs(px: dict[str, pd.DataFrame], seed: int = 21) -> dict[str, pd.Series]:
    """Demo only: each fund is a random basket of the synthetic demo stocks."""
    rng = np.random.default_rng(seed)
    ret = px["close"].pct_change(fill_method=None).fillna(0)
    out = {}
    for s, _, _ in ALL:
        cols = rng.choice(ret.columns, size=25, replace=False)
        tilt = rng.normal(0, 0.0006)
        basket = ret.mean(axis=1) if s in ("SPY", "RSP") else ret[cols].mean(axis=1) + tilt
        out[s] = 100 * (1 + basket).cumprod()
    return out


def levels(b: pd.DataFrame | None) -> dict:
    """Averages, ATR and recent highs and lows, under the same names as a stock's `pl`, for the workflow's ETF tile."""
    if b is None or len(b) < 200:
        return {}
    h, l, c = b["h"], b["l"], b["c"]
    ema = lambda n: c.ewm(span=n, adjust=False).mean()  # noqa: E731
    pc = c.shift(1)
    atr = pd.concat([h - l, (h - pc).abs(), (l - pc).abs()], axis=1).max(axis=1).tail(14).mean()
    e9, e20, s50 = ema(9), ema(20), c.rolling(50).mean()
    v = {"hi": h.iloc[-1], "lo": l.iloc[-1], "hi3": h.tail(3).max(), "lo3": l.tail(3).min(), "hi15": h.tail(15).max(), "lo15": l.tail(15).min(),
         "atr": atr, "m10": e9.iloc[-1], "m20": e20.iloc[-1], "e20": e20.iloc[-1], "m50": s50.iloc[-1], "e150": ema(150).iloc[-1], "m200": c.tail(200).mean()}
    return {"adr": round(float((h / l - 1).tail(20).mean() * 100), 2),
            "pl": {**{k: round(float(x), 2) for k, x in v.items()}, "f20": int(e20.iloc[-1] < e20.iloc[-6]), "f50": int(s50.iloc[-1] < s50.iloc[-11])}}


def etf_snapshot(closes: dict[str, pd.Series]) -> list[dict]:
    rows = []
    spy = closes.get("SPY")
    for sym, name, grp in ALL:
        c = closes.get(sym)
        if c is None or len(c) < 5:
            continue
        last = float(c.iloc[-1])

        def r(n):
            return round(100 * (last / float(c.iloc[-1 - n]) - 1), 2) if len(c) > n else None

        ytd_base = c[c.index.year < c.index[-1].year]
        rows.append({
            "sym": sym, "name": name, "grp": grp, "last": round(last, 2),
            "c1": r(1), "r5": r(5), "r20": r(20), "r63": r(63), "r126": r(126), "r252": r(252),
            "ytd": round(100 * (last / float(ytd_base.iloc[-1]) - 1), 2) if len(ytd_base) else None,
            "d52": round(100 * (1 - last / float(c.tail(252).max())), 2),
            "a20": bool(last > c.ewm(span=20, adjust=False).mean().iloc[-1]), "a50": bool(last > c.tail(50).mean()),
            "a200": bool(last > c.tail(200).mean()) if len(c) >= 200 else None,
            "spark": [round(float(v), 2) for v in c.tail(126)],
            **levels(BARS.get(sym)),
            "_score": sum(w * (r(n) or 0) for w, n in ((0.4, 63), (0.2, 126), (0.2, 189), (0.2, 252))),
        })
    if rows:
        sc = pd.Series([x["_score"] for x in rows]).rank(pct=True) * 98 + 1
        spy63 = next((x["r63"] for x in rows if x["sym"] == "SPY"), None)
        for x, v in zip(rows, sc):
            x["rs"] = int(round(v))
            x["vs"] = round(x["r63"] - spy63, 2) if x["r63"] is not None and spy63 is not None else None
            del x["_score"]
    return rows


# --------------------------------------------------------------------------
# ETF themes: each fund ranked daily against the others, with the breadth of the stocks it holds
# --------------------------------------------------------------------------
SKIP_THEME = ("Broad market", "Commodities, bonds & crypto")


def themes(closes: dict[str, pd.Series], close: pd.DataFrame, high: pd.DataFrame, funds: dict,
           look: int = 5, path: int = 15) -> dict:
    """Same read as the industry-group themes, but each theme is a fund. Daily score = average
    percentile across funds of: the fund's 1 and 3-month return, its distance from the 50-day and
    from the 52-week high, and (when its holdings are known) the share of holdings above the 50-day
    and within 5% of a 26-week high. Stored for the last `path` sessions, plus now vs `look`
    sessions ago: holdings above the 50-day, near a 26-week high, median RS, and the fund's 1M return."""
    syms = [sx for sx, _, g in ALL if g not in SKIP_THEME and sx in closes and len(closes[sx]) > 260]
    if len(syms) < 8:
        return {}
    E = pd.DataFrame({sx: closes[sx] for sx in syms}).reindex(close.index).ffill()
    e20, e63 = E / E.shift(20) - 1, E / E.shift(63) - 1
    ext = E / E.rolling(50, min_periods=50).mean() - 1
    hd = E / E.rolling(252, min_periods=200).max() - 1
    a50 = close > close.rolling(50, min_periods=50).mean()
    n26 = close >= 0.95 * high.rolling(126, min_periods=100).max()
    hold = {sx: [t for t, *_ in funds.get(sx, []) if t in close.columns] for sx in syms}
    n = len(close)
    idx = [i for i in range(n - path, n) if i >= 252]
    if len(idx) <= look:
        return {}

    def rs_at(i):
        c = close.iloc[i]
        raw = sum(w * (c / close.iloc[i - k] - 1) for w, k in ((0.4, 63), (0.2, 126), (0.2, 189), (0.2, 252)))
        return raw.rank(pct=True) * 98 + 1

    def snap(i):
        rs, a, h = rs_at(i), a50.iloc[i], n26.iloc[i]
        rows = {}
        for sx in syms:
            t = hold[sx]
            ok = len(t) >= 3
            rows[sx] = {"r20": e20[sx].iloc[i], "r63": e63[sx].iloc[i], "ext": ext[sx].iloc[i], "hd": hd[sx].iloc[i],
                        "a50": float(a[t].mean()) if ok else np.nan, "n26": float(h[t].mean()) if ok else np.nan,
                        "rs": float(rs[t].median()) if ok else np.nan}
        df = pd.DataFrame(rows).T.astype(float)
        score = df[["r20", "r63", "ext", "hd", "a50", "n26"]].rank(pct=True).mean(axis=1, skipna=True) * 100
        df["rank"] = score.round(2).rank(ascending=False, method="first")
        return df

    snaps = [snap(i) for i in idx]
    now, ago = snaps[-1], snaps[-1 - look]
    ago2 = snaps[-1 - 2 * look] if len(snaps) > 2 * look else None
    r1 = lambda x: None if x is None or pd.isna(x) else round(float(x), 1)
    names = {sx: (nm, g) for sx, nm, g in ALL}
    out = []
    for sx in syms:
        pair = lambda k, m=100: [r1(ago.loc[sx, k] * m), r1(now.loc[sx, k] * m)]
        out.append({"sym": sx, "name": names[sx][0], "grp": names[sx][1], "n": len(hold[sx]),
                    "path": [None if pd.isna(sn.loc[sx, "rank"]) else int(sn.loc[sx, "rank"]) for sn in snaps],
                    "a50": pair("a50"), "n26": pair("n26"), "rs": pair("rs", 1), "r20": pair("r20"),
                    "p10": {k: (r1(ago2.loc[sx, k] * m) if ago2 is not None else None) for k, m in (("a50", 100), ("n26", 100), ("rs", 1))}})
    return {"look": look, "dates": [close.index[i].strftime("%Y-%m-%d") for i in idx], "total": len(syms), "groups": out}


# --------------------------------------------------------------------------
# Holdings: which stocks each ETF owns
# --------------------------------------------------------------------------
SSGA_URL = "https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-{sym}.xlsx"
TICKER_RE = r"^[A-Z]{1,5}([.-][A-Z])?$"


def _ssga_holdings(sym: str) -> list[list] | None:
    """Full daily holdings for State Street SPDR funds (SPY, XLK, XBI, KRE, XOP, ...). Free, no key."""
    import io
    import requests
    r = requests.get(SSGA_URL.format(sym=sym.lower()), headers={"User-Agent": "Mozilla/5.0"}, timeout=30)
    if r.status_code != 200 or len(r.content) < 2000:
        return None
    raw = pd.read_excel(io.BytesIO(r.content), header=None)
    hdr = next(i for i, row in raw.iterrows() if "Ticker" in row.values and "Weight" in row.values)
    df = raw.iloc[hdr + 1:].set_axis(raw.iloc[hdr].values, axis=1)
    df = df[["Ticker", "Weight"]].dropna()
    df["Ticker"] = df["Ticker"].astype(str).str.strip().str.upper()
    df["Weight"] = pd.to_numeric(df["Weight"], errors="coerce")
    df = df[df["Ticker"].str.match(TICKER_RE) & df["Weight"].notna()].sort_values("Weight", ascending=False)
    return [[t.replace("-", "."), round(float(w), 2)] for t, w in zip(df["Ticker"], df["Weight"])] or None


def _yahoo_top_holdings(sym: str) -> list[list] | None:
    """Top 10 holdings from Yahoo Finance for any ETF. Free, no key."""
    import yfinance as yf
    th = yf.Ticker(sym).funds_data.top_holdings
    if th is None or th.empty:
        return None
    out = []
    for t, row in th.iterrows():
        t = str(t).upper().replace("-", ".")
        if pd.Series([t]).str.match(TICKER_RE).iloc[0]:
            out.append([t, round(100 * float(row.get("Holding Percent", 0) or 0), 2)])
    return out or None


def load_holdings(max_per_fund: int = 200) -> dict:
    """{"funds": {sym: [[ticker, weight%], ...]}, "src": {sym: "full" | "top10"}}"""
    import time
    funds, src = {}, {}
    for sym, _, grp in ALL:
        if grp == "Commodities, bonds & crypto":
            continue                      # these hold futures, bonds or bitcoin, not stocks
        h, kind = None, None
        try:
            h, kind = _ssga_holdings(sym), "full"
        except Exception as exc:  # noqa: BLE001
            print(f"[holdings] {sym} ssga: {exc}")
        if not h:
            try:
                h, kind = _yahoo_top_holdings(sym), "top10"
            except Exception as exc:  # noqa: BLE001
                print(f"[holdings] {sym} yahoo: {exc}")
        if h:
            funds[sym], src[sym] = h[:max_per_fund], kind
        time.sleep(0.5)
    print(f"[holdings] {len(funds)} funds ({sum(v == 'full' for v in src.values())} full lists)")
    return {"funds": funds, "src": src}


def merge_holdings_cache(fresh: dict, cache_path, as_of: str, max_age_days: int = 45) -> dict:
    """Holdings sources fail now and then (Yahoo answers 401). Fill any fund missing today from the last
    good copy (holdings change slowly), then save today's fresh lists back into the cache."""
    import datetime as dt
    import json
    from pathlib import Path
    cache_path = Path(cache_path)
    try:
        cache = json.loads(cache_path.read_text())
    except Exception:  # noqa: BLE001
        cache = {"funds": {}, "src": {}, "seen": {}}
    for k in ("funds", "src", "seen"):
        cache.setdefault(k, {})
    funds, src, cached = dict(fresh.get("funds", {})), dict(fresh.get("src", {})), {}
    today = dt.date.fromisoformat(as_of)
    for sym, lst in cache["funds"].items():
        seen = cache["seen"].get(sym)
        if sym in funds or not lst or not seen:
            continue
        if (today - dt.date.fromisoformat(seen)).days <= max_age_days:
            funds[sym], src[sym], cached[sym] = lst, cache["src"].get(sym, "top10"), seen
    for sym, lst in fresh.get("funds", {}).items():
        cache["funds"][sym], cache["src"][sym], cache["seen"][sym] = lst, fresh["src"].get(sym, "top10"), as_of
    try:
        cache_path.write_text(json.dumps(cache, separators=(",", ":")))
    except Exception as exc:  # noqa: BLE001
        print(f"[holdings] cache not saved: {exc}")
    if cached:
        print(f"[holdings] {len(cached)} funds filled from cache: {', '.join(sorted(cached))}")
    return {"funds": funds, "src": src, "cached": cached}


def make_demo_holdings(stocks: list[dict], seed: int = 31) -> dict:
    rng = np.random.default_rng(seed)
    tick = [s["t"] for s in stocks]
    funds, src = {}, {}
    for sym, _, grp in ALL:
        if grp == "Commodities, bonds & crypto":
            continue
        n = int(rng.integers(10, 40))
        picks = rng.choice(tick, size=n, replace=False)
        w = np.sort(rng.dirichlet(np.ones(n)) * 100)[::-1]
        funds[sym] = [[str(t), round(float(x), 2)] for t, x in zip(picks, w)]
        src[sym] = "full" if n > 15 else "top10"
    return {"funds": funds, "src": src}
