"""
Extra market context for Breadth Pulse: distribution days, earnings dates,
economic calendar, market news and put/call ratios.

Every loader is optional and fails soft: if a source is down, rate-limited or
has no API key, it returns None and the site hides or labels that panel.

Free API keys (set them as environment variables / GitHub Actions secrets):
  FINNHUB_KEY  https://finnhub.io/register        earnings calendar + market news
  FRED_KEY     https://fredaccount.stlouisfed.org  economic release calendar
Without FINNHUB_KEY, earnings fall back to Nasdaq's public calendar (no key,
unofficial). Put/call ratios are read from Cboe's public daily statistics page
(no key, unofficial, may break if Cboe changes the page).
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import time

import numpy as np
import pandas as pd

UA = {"User-Agent": "Mozilla/5.0 (breadth-pulse personal dashboard)", "Accept": "application/json, text/html"}


def _get(url: str, **kw):
    import requests
    r = requests.get(url, headers={**UA, **kw.pop("headers", {})}, timeout=30, **kw)
    r.raise_for_status()
    return r


# --------------------------------------------------------------------------
# Distribution days (computed from index price + volume, no key needed)
# --------------------------------------------------------------------------
def distribution_days(df: pd.DataFrame, window: int = 25, drop: float = -0.002,
                      cancel_gain: float = 0.05) -> dict | None:
    """IBD-style count: a session where the index closes down >= 0.2% on higher
    volume than the session before. Days older than `window` sessions drop off,
    and a day is also removed once the index closes 5%+ above that day's close."""
    if df is None or "volume" not in df or df["volume"].fillna(0).sum() == 0:
        return None
    c, v = df["close"], df["volume"]
    is_dd = (c.pct_change() <= drop) & (v > v.shift(1))
    recent = df.index[-window:]
    days = []
    for d in recent[is_dd.loc[recent].values]:
        later_max = c.loc[d:].max()
        if later_max < c.loc[d] * (1 + cancel_gain):
            days.append(d.strftime("%Y-%m-%d"))
    # rolling history of the count, for a small chart
    hist = []
    for i in range(max(window, len(df) - 130), len(df)):
        win = df.index[i - window + 1:i + 1]
        n = 0
        for d in win[is_dd.loc[win].values]:
            if c.loc[d:df.index[i]].max() < c.loc[d] * (1 + cancel_gain):
                n += 1
        hist.append(n)
    return {"count": len(days), "dates": days, "hist": hist}


# --------------------------------------------------------------------------
# Earnings calendar
# --------------------------------------------------------------------------
def earnings_finnhub(key: str, tickers: set[str], days: int = 21) -> list[dict] | None:
    today = dt.date.today()
    url = (f"https://finnhub.io/api/v1/calendar/earnings?from={today}"
           f"&to={today + dt.timedelta(days=days)}&token={key}")
    rows = _get(url).json().get("earningsCalendar", [])
    out = []
    for r in rows:
        t = str(r.get("symbol", "")).replace("-", ".")
        if t in tickers:
            out.append({"t": t, "d": r.get("date"), "when": {"bmo": "before open", "amc": "after close"}.get(r.get("hour"), ""),
                        "eps": r.get("epsEstimate")})
    return sorted(out, key=lambda x: (x["d"], x["t"]))


def earnings_nasdaq(tickers: set[str], days: int = 21) -> list[dict] | None:
    """Nasdaq's public earnings calendar (no key). One request per weekday."""
    out, d = [], dt.date.today()
    end = d + dt.timedelta(days=days)
    while d <= end:
        if d.weekday() < 5:
            try:
                js = _get(f"https://api.nasdaq.com/api/calendar/earnings?date={d}",
                          headers={"Origin": "https://www.nasdaq.com", "Referer": "https://www.nasdaq.com/"}).json()
                for r in (js.get("data") or {}).get("rows") or []:
                    t = str(r.get("symbol", "")).replace("/", ".")
                    if t in tickers:
                        tm = str(r.get("time", ""))
                        out.append({"t": t, "d": str(d), "eps": None,
                                    "when": "before open" if "pre" in tm else "after close" if "after" in tm else ""})
            except Exception as exc:  # noqa: BLE001
                print(f"[earnings] nasdaq {d}: {exc}")
            time.sleep(0.6)
        d += dt.timedelta(days=1)
    return out


# --------------------------------------------------------------------------
# Economic calendar (FRED release dates, free key)
# --------------------------------------------------------------------------
# FRED lists every date a release's data is *updated*, not scheduled meetings. Some releases
# (e.g. the FOMC target-range series) update daily, so we match exact release names only and
# take Fed decision dates from the Fed's official calendar instead.
# Source: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm (update once a year).
MAJOR_RELEASES = [  # (exact FRED release name, label shown, why it matters, impact)
    ("Consumer Price Index", "CPI inflation", "Inflation surprise moves rate expectations", "High"),
    ("Employment Situation", "Jobs report (payrolls)", "Biggest monthly data point for the economy", "High"),
    ("Personal Income and Outlays", "PCE inflation", "The Fed's preferred inflation gauge", "High"),
    ("Producer Price Index", "PPI inflation", "Pipeline inflation", "Medium"),
    ("Gross Domestic Product", "GDP", "Economic growth", "Medium"),
    ("Advance Monthly Sales for Retail and Food Services", "Retail sales", "Consumer spending", "Medium"),
    ("Job Openings and Labor Turnover Survey", "JOLTS job openings", "Labour demand", "Medium"),
]
FOMC_WHY = "Interest-rate decision at 2:00 pm ET, press conference 2:30 pm; often the most volatile day of the month"
# Decision day = second day of each two-day meeting.
FOMC_DECISIONS = [
    "2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09",
    "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-11-17",
    "2028-01-26",  # tentative per the Fed's 2027 calendar release
]
FOMC_OTHER = [("2027-10-27", "Fed strategy meeting (no rate decision)", "Policy-framework review; no decision announced", "Medium")]


def fomc_events(days: int = 45) -> list[dict]:
    today, end = dt.date.today(), dt.date.today() + dt.timedelta(days=days)
    out = [{"d": d, "ev": "Fed rate decision (FOMC)", "why": FOMC_WHY, "imp": "High"} for d in FOMC_DECISIONS]
    out += [{"d": d, "ev": e, "why": w, "imp": i} for d, e, w, i in FOMC_OTHER]
    return [e for e in out if str(today) <= e["d"] <= str(end)]


def merge_events(*lists) -> list[dict]:
    """One row per event: drop exact repeats and the same event again within 5 days."""
    out, last = [], {}
    for e in sorted((e for l in lists if l for e in l), key=lambda x: (x["d"], x["ev"])):
        prev = last.get(e["ev"])
        if prev and (dt.date.fromisoformat(e["d"]) - dt.date.fromisoformat(prev)).days < 5:
            continue
        last[e["ev"]] = e["d"]
        out.append(e)
    return out


def econ_fred(key: str, days: int = 45) -> list[dict] | None:
    today = dt.date.today()
    url = ("https://api.stlouisfed.org/fred/releases/dates"
           f"?api_key={key}&file_type=json&realtime_start={today}&realtime_end={today + dt.timedelta(days=days)}"
           "&include_release_dates_with_no_data=true&order_by=release_date&sort_order=asc&limit=1000")
    names = {n.lower(): (lbl, why, imp) for n, lbl, why, imp in MAJOR_RELEASES}
    out = []
    for r in _get(url).json().get("release_dates", []):
        name, d = (r.get("release_name") or "").strip().lower(), r.get("date")
        if name in names and d and d >= str(today):
            lbl, why, imp = names[name]
            out.append({"d": d, "ev": lbl, "why": why, "imp": imp})
    return merge_events(out)


# --------------------------------------------------------------------------
# Market news (Finnhub, free key)
# --------------------------------------------------------------------------
def news_finnhub(key: str, n: int = 12) -> list[dict] | None:
    rows = _get(f"https://finnhub.io/api/v1/news?category=general&token={key}").json()
    out = []
    for r in rows[:n]:
        out.append({"h": r.get("headline", "")[:200], "src": r.get("source", ""), "url": r.get("url", ""),
                    "ts": dt.datetime.fromtimestamp(r.get("datetime", 0), dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")})
    return out


# --------------------------------------------------------------------------
# Put/call ratios (Cboe daily statistics page, no key, best effort)
# --------------------------------------------------------------------------
def put_call_cboe() -> dict | None:
    html = _get("https://www.cboe.com/markets/us/options/market-statistics/daily/").text
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\\u0026|&amp;", "&", text)
    out = {}
    for key, pat in (("total", r"TOTAL PUT/CALL RATIO"), ("index", r"INDEX PUT/CALL RATIO"),
                     ("equity", r"EQUITY PUT/CALL RATIO")):
        m = re.search(pat + r"[^0-9]{0,80}?([0-9]+\.[0-9]+)", text, re.I)
        if m:
            out[key] = float(m.group(1))
    return out or None


# --------------------------------------------------------------------------
# Orchestration
# --------------------------------------------------------------------------
def safe(name, fn, *a, **kw):
    try:
        res = fn(*a, **kw)
        print(f"[extras] {name}: {'ok' if res else 'empty'}")
        return res
    except Exception as exc:  # noqa: BLE001
        print(f"[extras] {name} failed: {exc}")
        return None


def load_live(tickers: set[str], idx_frames: dict[str, pd.DataFrame]) -> dict:
    fk, rk = os.getenv("FINNHUB_KEY"), os.getenv("FRED_KEY")
    earn = safe("earnings (finnhub)", earnings_finnhub, fk, tickers) if fk else None
    if earn is None:
        earn = safe("earnings (nasdaq)", earnings_nasdaq, tickers)
    return {
        "dist": {s: safe(f"distribution {s}", distribution_days, idx_frames.get(s)) for s in ("^GSPC", "^IXIC")},
        "earnings": earn,
        "econ": merge_events(fomc_events(), safe("economic calendar (fred)", econ_fred, rk) if rk else None),
        "news": safe("news (finnhub)", news_finnhub, fk) if fk else None,
        "putcall": safe("put/call (cboe)", put_call_cboe),
        "sources": {"earnings": "Finnhub" if fk else "Nasdaq public calendar", "econ": "FRED + Fed calendar" if rk else "Fed calendar only (add FRED key for data releases)",
                    "news": "Finnhub" if fk else None},
    }


def load_demo(tickers: list[str], idx_frames: dict[str, pd.DataFrame], seed: int = 5) -> dict:
    rng = np.random.default_rng(seed)
    today = dt.date.today()
    bdays = [today + dt.timedelta(days=i) for i in range(1, 22) if (today + dt.timedelta(days=i)).weekday() < 5
             and ((today + dt.timedelta(days=i)).month, (today + dt.timedelta(days=i)).day) not in {(1, 1), (7, 4), (12, 25)}]
    pick = rng.choice(tickers, size=min(60, len(tickers)), replace=False)
    earn = sorted([{"t": str(t), "d": str(bdays[rng.integers(len(bdays))]),
                    "when": str(rng.choice(["before open", "after close"])), "eps": round(float(rng.uniform(0.2, 3)), 2)}
                   for t in pick], key=lambda x: (x["d"], x["t"]))
    ev = [(e, w, i) for _, e, w, i in MAJOR_RELEASES]
    econ = merge_events(fomc_events(), [{"d": str(bdays[min(len(bdays) - 1, 1 + 2 * i)]), "ev": e, "why": w, "imp": imp}
                                        for i, (e, w, imp) in enumerate(ev)])
    return {
        "dist": {s: distribution_days(idx_frames.get(s)) for s in ("^GSPC", "^IXIC")},
        "earnings": earn, "econ": econ, "news": None,
        "putcall": {"total": 0.86, "index": 1.12, "equity": 0.58},
        "sources": {"earnings": "demo", "econ": "demo (sample schedule)", "news": None},
    }
