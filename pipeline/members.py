"""Index membership (S&P 500, Nasdaq 100, Russell 2000) and today's breadth counts for each index.

Free sources, no keys:
  S&P 500      State Street SPY daily holdings (fallback: Wikipedia list)
  Nasdaq 100   Nasdaq.com list (fallback: Wikipedia constituents table)
  Russell 2000 iShares IWM holdings CSV (fallback: US stocks ranked 1,001-3,000 by market cap)
If every source for an index fails, the last list that loaded is reused (kept in pipeline/.cache)
and its date is shown in the source name.
"""
from __future__ import annotations

import datetime as dt
import io
import json
import re
from pathlib import Path

import numpy as np
import pandas as pd

UA = {"User-Agent": "Mozilla/5.0 (breadth-pulse personal dashboard)"}
BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
           "Accept": "text/csv,application/json,text/html;q=0.9,*/*;q=0.8", "Accept-Language": "en-US,en;q=0.9"}
NASDAQ_HDR = {"User-Agent": "Mozilla/5.0", "Accept": "application/json",
              "Origin": "https://www.nasdaq.com", "Referer": "https://www.nasdaq.com/"}
TICKER_RE = re.compile(r"^[A-Z]{1,5}([.][A-Z])?$")
IWM_BASE = "https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/"
IWM_CSVS = (IWM_BASE + "latest-holdings.csv",
            IWM_BASE + "1467271812596.ajax?fileType=csv&fileName=IWM_holdings&dataType=fund")
NDX_WIKIS = ("https://en.wikipedia.org/wiki/List_of_NASDAQ-100_companies", "https://en.wikipedia.org/wiki/Nasdaq-100")
LAST_GOOD = Path(__file__).resolve().parent / ".cache" / "members.json"
SPX_WIKI = "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"


def _clean(tickers) -> list[str]:
    out = []
    for t in tickers:
        t = str(t).strip().upper().replace("-", ".").replace("/", ".").replace(" ", ".")
        if TICKER_RE.match(t):
            out.append(t)
    return sorted(set(out))


def _wiki_tickers(url: str) -> list[str]:
    import requests
    r = requests.get(url, headers=UA, timeout=30)
    if r.status_code != 200:
        print(f"[members] {url}: HTTP {r.status_code}")
    html = r.text
    for tb in pd.read_html(io.StringIO(html)):
        col = next((c for c in tb.columns if str(c).strip() in ("Ticker", "Symbol", "Ticker symbol")), None)
        if col is not None and len(tb) >= 90:
            return _clean(tb[col])
    return []


def _spx() -> tuple[list[str], str]:
    try:
        import etfs
        h = etfs._ssga_holdings("SPY")
        if h and len(h) >= 450:
            return _clean(t for t, _ in h), "State Street SPY holdings"
    except Exception as exc:  # noqa: BLE001
        print(f"[members] SPY holdings failed: {exc}")
    return _wiki_tickers(SPX_WIKI), "Wikipedia"


def _ndx() -> tuple[list[str], str]:
    import requests
    try:
        js = requests.get("https://api.nasdaq.com/api/quote/list-type/nasdaq100", headers=NASDAQ_HDR, timeout=30).json()
        rows = (js.get("data") or {}).get("data", {}).get("rows") or []
        t = _clean(r.get("symbol") for r in rows)
        if len(t) >= 90:
            return t, "Nasdaq.com Nasdaq-100 list"
        print(f"[members] ndx nasdaq.com: {len(t)} rows")
    except Exception as exc:  # noqa: BLE001
        print(f"[members] ndx nasdaq.com failed: {exc!r}")
    for url in NDX_WIKIS:
        t = _wiki_tickers(url)
        if len(t) >= 90:
            return t, "Wikipedia"
    return [], "Wikipedia"


def _rut_proxy() -> tuple[list[str], str]:
    """Russell's own rule: the Russell 2000 is US stocks ranked 1,001-3,000 by market cap."""
    import requests
    js = requests.get("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true", headers=NASDAQ_HDR, timeout=60).json()
    df = pd.DataFrame(js["data"]["rows"])
    df["cap"] = pd.to_numeric(df["marketCap"].astype(str).str.replace(",", ""), errors="coerce").fillna(0)
    df = df[~df["symbol"].astype(str).str.contains(r"[\^ ]") & (df["cap"] > 0)
            & ~df["name"].astype(str).str.contains(r"warrant|right|unit|preferred|depositary|notes due|ETF|fund|trust", case=False)]
    df = df.sort_values("cap", ascending=False).iloc[1000:3000]
    return _clean(df["symbol"].astype(str).str.replace("/", ".")), "proxy: US stocks ranked 1,001-3,000 by market cap"


def _rut() -> tuple[list[str], str]:
    for url in IWM_CSVS:
        try:
            return _rut_ishares(url)
        except Exception as exc:  # noqa: BLE001
            print(f"[members] rut iShares failed: {exc!r}"[:300])
    return _rut_proxy()


def _rut_ishares(url: str) -> tuple[list[str], str]:
    import requests
    r = requests.get(url, headers=BROWSER, timeout=60)
    r.raise_for_status()
    text = r.content.decode("utf-8-sig", errors="replace")
    if "\x00" in text:                                  # UTF-16 file
        text = r.content.decode("utf-16", errors="replace")
    lines = text.splitlines()
    start = next((i for i, ln in enumerate(lines) if "ticker" in ln.lower() and ("," in ln or "\t" in ln)), None)
    if start is None:
        raise ValueError(f"no Ticker header in {len(lines)} lines; starts {text[:160]!r}")
    sep = "\t" if lines[start].count("\t") > lines[start].count(",") else ","
    df = pd.read_csv(io.StringIO("\n".join(lines[start:])), sep=sep, on_bad_lines="skip", dtype=str)
    df.columns = [str(c).strip().strip('"') for c in df.columns]
    tcol = next(c for c in df.columns if "ticker" in c.lower())
    acol = next((c for c in df.columns if c.lower() == "asset class"), None)
    if acol:
        df = df[df[acol].astype(str).str.strip() == "Equity"]
    t = _clean(df[tcol].dropna())
    if len(t) < 1000:
        raise ValueError(f"only {len(t)} tickers parsed; header {lines[start][:160]!r}")
    return t, "iShares IWM holdings"


def load_members() -> tuple[dict[str, list[str]], dict[str, str]]:
    mem, src = {}, {}
    try:
        good = json.loads(LAST_GOOD.read_text())
    except (OSError, ValueError):
        good = {}
    for key, fn in (("spx", _spx), ("ndx", _ndx), ("rut", _rut)):
        t, s = [], ""
        try:
            t, s = fn()
        except Exception as exc:  # noqa: BLE001
            print(f"[members] {key} failed: {exc!r}")
        if len(t) >= 80:
            good[key] = {"t": t, "src": s, "d": str(dt.date.today())}
        elif key in good:
            g = good[key]
            t, s = g["t"], f"{g['src']}, saved {g['d']}"
        else:
            print(f"[members] {key}: too few tickers ({len(t)}), skipped")
            continue
        mem[key], src[key] = t, s
        print(f"[members] {key}: {len(t)} tickers from {s}")
    try:
        LAST_GOOD.parent.mkdir(parents=True, exist_ok=True)
        LAST_GOOD.write_text(json.dumps(good))
    except OSError as exc:
        print(f"[members] could not save the lists: {exc}")
    return mem, src


def demo_members(stocks: list[dict], seed: int = 41) -> tuple[dict[str, list[str]], dict[str, str]]:
    rng = np.random.default_rng(seed)
    by_cap = sorted(stocks, key=lambda s: -(s.get("cap") or rng.uniform(1, 100)))
    t = [s["t"] for s in by_cap]
    ndx = sorted(rng.choice(t[:250], size=min(100, len(t[:250])), replace=False).tolist())
    return {"spx": t[:300], "ndx": ndx, "rut": t[-350:]}, {k: "demo" for k in ("spx", "ndx", "rut")}


def index_counts(px: dict[str, pd.DataFrame], tickers: list[str]) -> dict | None:
    """Latest-session breadth counts for one index's members (same rules as the all-stock history)."""
    close = px["close"]
    cols = [t for t in tickers if t in close.columns]
    if len(cols) < 20:
        return None
    tail = 300
    c = close[cols].tail(tail)
    o = px.get("open", pd.DataFrame()).reindex(index=c.index, columns=cols)
    h = px["high"].reindex(index=c.index, columns=cols)
    lo = px["low"].reindex(index=c.index, columns=cols)
    v = px["volume"].reindex(index=c.index, columns=cols)
    last = c.iloc[-1]
    alive = last.notna()
    chg = c.iloc[-1] / c.iloc[-2] - 1
    hi_prior = h.shift(1).rolling(252, min_periods=252).max().iloc[-1]
    lo_prior = lo.shift(1).rolling(252, min_periods=252).min().iloc[-1]
    vavg = v.shift(1).rolling(50, min_periods=20).mean().iloc[-1]
    heavy = (v.iloc[-1] >= 2 * vavg) & (v.iloc[-1] >= 100_000)
    ma = close[cols].ewm(span=150, adjust=False, min_periods=150).mean().tail(tail)    # 150 EMA, from the full history
    m_now, m_prev = ma.iloc[-1], ma.iloc[-21] if len(ma) > 21 else ma.iloc[0]
    has = m_now.notna() & alive
    above, rising = last > m_now, m_now > m_prev
    n = lambda m: int((m & alive).sum())  # noqa: E731
    return {
        "members": len(tickers), "n": int(alive.sum()),
        "adv": n(chg > 0), "dec": n(chg < 0),
        "nh52": n(h.iloc[-1] > hi_prior), "nl52": n(lo.iloc[-1] < lo_prior),
        "uo": n(last > o.iloc[-1]), "do": n(last < o.iloc[-1]),
        "uv": n((chg > 0) & heavy), "dv": n((chg < 0) & heavy),
        "u4a": n(chg >= 0.04), "d4a": n(chg <= -0.04),
        "s1": n(has & above & ~rising), "s2": n(has & above & rising),
        "s3": n(has & ~above & rising), "s4": n(has & ~above & ~rising),
    }
