#!/usr/bin/env python3
"""
Breadth Pulse data pipeline.

Downloads daily prices for a US stock universe, computes market-breadth
metrics and per-stock scan fields, and writes one JSON file that the static
site reads.

Usage
-----
  python build_data.py                    # live: free Yahoo Finance data via yfinance
  python build_data.py --demo             # offline: synthetic prices (no network)
  python build_data.py --out ../site/data/us.json --universe sp1500

Free data used in live mode
---------------------------
  * Universe + sector/industry: Wikipedia S&P 500 / 400 / 600 constituent tables
    (falls back to pipeline/universe.csv if Wikipedia is unreachable).
  * Prices: Yahoo Finance through the `yfinance` package (unofficial, delayed
    ~15 min intraday, may rate-limit). Swap `load_prices_yahoo` for a paid API
    (Polygon, Tiingo, EODHD, FMP) when you need reliability.
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import math
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = HERE.parent / "site" / "data" / "us.json"

WIKI = {
    "sp500": "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies",
    "sp400": "https://en.wikipedia.org/wiki/List_of_S%26P_400_companies",
    "sp600": "https://en.wikipedia.org/wiki/List_of_S%26P_600_companies",
}
UNIVERSES = {
    "us_all": [],            # every US-listed common stock above --min-cap (Nasdaq screener)
    "sp500": ["sp500"],
    "sp900": ["sp500", "sp400"],
    "sp1500": ["sp500", "sp400", "sp600"],
}

HISTORY_DAYS = 1000         # max sessions of breadth history to publish (the main view shows up to 1 year)
MIN_DOLLAR_VOL = 20e6       # liquidity filter: median 50-day $ volume
WIN_1M, WIN_3M, WIN_6M, WIN_52W = 21, 63, 126, 252
# Money units and cut-offs. These are the US values (dollars); build_india.py sets its own (rupees).
DV_UNIT, CAP_UNIT = 1e6, 1e9    # `dv` is stored in $ millions, `cap` in $ billions
GRADE_DV = 1e8                  # setup grades only for stocks trading this much a day
PLAN_DV = 2e7                   # short-side trade levels only for weak stocks trading this much a day
YSYM = lambda t: t.replace(".", "-")   # noqa: E731  site ticker -> Yahoo symbol: BRK.B -> BRK-B


# --------------------------------------------------------------------------
# Universe
# --------------------------------------------------------------------------
def watch_tickers() -> set[str]:
    """Tickers on the site's hand-picked theme lists (site/ai.js): always kept in the universe
    and past the liquidity filter, so the theme pages never silently drop a name."""
    import re
    try:
        txt = (Path(__file__).resolve().parent.parent / "site" / "ai.js").read_text()
        return {t for grp in re.findall(r"t: '([A-Z .]+)'", txt) for t in grp.split()}
    except Exception:  # noqa: BLE001
        return set()


# "Common Units" are pipeline partnerships (ET, MPLX, WES), and American Depositary Shares are foreign companies: both are stocks
BAD_NAME = r"Warrant|Preferred|(?<!American )Depositary Shares? Representing|^(?!.*(?:Common Units|American Depositary)).*\bUnits?\b|\bRights?\b|\bNotes? due\b|Debentures|Acquisition Corp"


UNIVERSE_CACHE = Path(__file__).resolve().parent / ".cache" / "universe.csv"


def _nasdaq_get(url: str, tries: int = 2) -> dict:
    """GET a Nasdaq screener URL with retries: the API often times out for a minute or two."""
    import requests
    last = None
    for i in range(tries):
        try:
            r = requests.get(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json",
                                           "Origin": "https://www.nasdaq.com", "Referer": "https://www.nasdaq.com/"}, timeout=45)
            r.raise_for_status()
            return r.json()
        except Exception as exc:  # noqa: BLE001
            last = exc
            print(f"[universe] Nasdaq screener try {i + 1}/{tries} failed: {exc!r}"[:200])
            if i < tries - 1:
                time.sleep(15 * (i + 1))
    raise last


def load_universe_nasdaq(min_cap: float) -> pd.DataFrame:
    """All US-listed stocks (NYSE, Nasdaq, NYSE American) from Nasdaq's public screener.
    One request, no key; unofficial. Sector/industry use Nasdaq's classification."""
    import requests
    js = _nasdaq_get("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true")
    df = pd.DataFrame(js["data"]["rows"])
    df["cap"] = pd.to_numeric(df["marketCap"].astype(str).str.replace(",", ""), errors="coerce").fillna(0)
    df["px"] = pd.to_numeric(df["lastsale"].astype(str).str.replace("$", "").str.replace(",", ""), errors="coerce")
    yr = pd.to_numeric(df.get("ipoyear", pd.Series(index=df.index, dtype=str)), errors="coerce")
    recent_ipo = (df["cap"] == 0) & (yr >= dt.date.today().year - 1)   # new listings often have no market cap yet
    watch = df["symbol"].astype(str).str.strip().isin(watch_tickers())
    df = df[(((df["cap"] >= min_cap) | recent_ipo) & (df["px"] >= 3) | watch)
            & ~df["symbol"].astype(str).str.contains(r"[\^ ]")
            & ~df["name"].astype(str).str.contains(BAD_NAME, case=False, regex=True)]
    uni = pd.DataFrame({
        "ticker": df["symbol"].astype(str).str.strip().str.replace("/", "."),
        "name": df["name"].astype(str).str.replace(r"\s+(Common Stock|Class [A-C] Common Stock|Ordinary Shares).*$", "", regex=True),
        "sector": df["sector"].replace("", "Other").fillna("Other").astype(str),
        "industry": df["industry"].replace("", "Other").fillna("Other").astype(str),
        "cap": df["cap"].astype(float),
    }).drop_duplicates("ticker")
    # exchange: one more request for Nasdaq-listed tickers (for NAMO); the rest are NYSE / NYSE American (for NYMO)
    try:
        jq = _nasdaq_get("https://api.nasdaq.com/api/screener/stocks?tableonly=true&download=true&exchange=nasdaq", tries=2)
        nq = {str(r["symbol"]).strip().replace("/", ".") for r in jq["data"]["rows"]}
        if len(nq) > 1000:
            uni["exch"] = np.where(uni["ticker"].isin(nq), "Q", "N")
            print(f"[universe] exchange split: {int((uni['exch'] == 'Q').sum())} Nasdaq, {int((uni['exch'] == 'N').sum())} NYSE")
    except Exception as e:  # noqa: BLE001
        print(f"[universe] exchange split unavailable: {e!r}"[:200])
    print(f"[universe] {len(uni)} US stocks >= ${min_cap / 1e9:.1f}B market cap (plus recent IPOs) from Nasdaq screener")
    uni = tag_exchange(fix_sectors(uni.reset_index(drop=True)))
    try:
        UNIVERSE_CACHE.parent.mkdir(parents=True, exist_ok=True)
        uni.to_csv(UNIVERSE_CACHE, index=False)
    except Exception as exc:  # noqa: BLE001
        print(f"[universe] could not save the universe cache: {exc!r}")
    return uni


def nasdaq_listed() -> set:
    """Nasdaq-listed tickers from Nasdaq Trader's symbol directory (a different host from the screener API)."""
    import requests
    txt = requests.get("https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt", timeout=60,
                       headers={"User-Agent": "Mozilla/5.0"}).text
    out = {ln.split("|")[0].strip().replace("/", ".") for ln in txt.splitlines()[1:] if "|" in ln and not ln.startswith("File Creation")}
    if len(out) < 1000:
        raise ValueError(f"only {len(out)} symbols")
    return out


def tag_exchange(uni: pd.DataFrame) -> pd.DataFrame:
    """Add exch (Q = Nasdaq, N = NYSE / NYSE American) when it is missing, for NYMO / NAMO."""
    if "exch" in uni.columns and uni["exch"].notna().sum() > 1000:
        return uni
    try:
        nq = nasdaq_listed()
        uni["exch"] = np.where(uni["ticker"].isin(nq), "Q", "N")
        print(f"[universe] exchange split from Nasdaq Trader: {int((uni['exch'] == 'Q').sum())} Nasdaq, {int((uni['exch'] == 'N').sum())} NYSE")
    except Exception as exc:  # noqa: BLE001
        print(f"[universe] exchange split unavailable: {exc!r}"[:200])
    return uni


def load_universe_cached() -> pd.DataFrame | None:
    """Last good Nasdaq universe: the run cache first, then the committed site data."""
    try:
        if UNIVERSE_CACHE.exists():
            uni = pd.read_csv(UNIVERSE_CACHE, keep_default_na=False, na_values=[""])
            age = (time.time() - UNIVERSE_CACHE.stat().st_mtime) / 86400
            if len(uni) > 1000:
                print(f"[universe] using the cached Nasdaq universe ({len(uni)} stocks, {age:.1f} days old)")
                return tag_exchange(fix_sectors(uni))
    except Exception as exc:  # noqa: BLE001
        print(f"[universe] universe cache unreadable: {exc!r}")
    try:
        prev = Path(__file__).resolve().parent.parent / "site" / "data" / "us.json"
        st = json.loads(prev.read_text())["stocks"]
        if len(st) > 1500 and sum(1 for x in st if x.get("cap")) > 1000:
            uni = pd.DataFrame({"ticker": [x["t"] for x in st], "name": [x.get("n", x["t"]) for x in st],
                                "sector": [x.get("sec") or "Other" for x in st], "industry": [x.get("ind") or "Other" for x in st],
                                "cap": [float(x.get("cap") or 0) * 1e9 for x in st]})
            if sum(1 for x in st if x.get("ex")) > 1000:
                uni["exch"] = [x.get("ex") or "N" for x in st]
            print(f"[universe] using the universe from the last site data ({len(uni)} stocks)")
            return tag_exchange(fix_sectors(uni))
    except Exception as exc:  # noqa: BLE001
        print(f"[universe] last site data unusable: {exc!r}")
    return None


# ---- sectors: Nasdaq's sector field is far from the GICS sectors traders use (Visa and Walmart sit in
# "Consumer Discretionary", Alphabet and GE in "Technology", bitcoin miners in "Finance"). Rebuild a GICS-style
# sector from the industry, with overrides for the large names whose industry label misleads.
IND_FIX = {"SPCX": "Aerospace"}   # SpaceX is filed under "Computer Software: Programming Data Processing"
MINERS = {"IREN", "CIFR", "CLSK", "CORZ", "HUT", "MARA", "RIOT", "WULF", "IOND", "APLD", "BTDR", "BITF", "HIVE"}
GICS = {
    "Communication Services": "GOOGL GOOG META NFLX DIS CHTR CMCSA TMUS T VZ SPOT RDDT PINS SNAP TTWO EA RBLX WBD PARA FOX FOXA NWSA NWS LYV TTD MTCH IAC OMC IPG ROKU SIRI LBRDK LBRDA FWONA FWONK TKO NXST",
    "Consumer Discretionary": "AMZN TSLA HD LOW NKE SBUX MCD BKNG ABNB EBAY ETSY CVNA DASH RIVN LCID GME FLUT UPBD",
    "Financials": "V MA PYPL AXP FI FIS GPN COIN HOOD SOFI AFRM TOST XYZ CPAY WEX PAGS STNE KSPI OTF TXCP BRK.A BRK.B",
    "Consumer Staples": "WMT COST PG KO PEP CL KMB MDLZ TGT DG DLTR KR PM MO EL CHD CLX KVUE BJ",
    "Industrials": "SPCX GE GEV UBER CTAS PAYX ADP VRSK CPRT RSG WM ROL FA YMM ESE TRI FERG",
    "Information Technology": "AKAM IBM ACN BELFB",
    "Materials": "ARIS GEF",
}
GICS_T = {t: sec for sec, ts in GICS.items() for t in ts.split()}
IND_SEC = [  # (substring of the Nasdaq industry, GICS sector); first match wins
    ("Bitcoin Miners", "Information Technology"),
    ("Package Goods", "Consumer Staples"), ("Food Distributors", "Consumer Staples"), ("Food Chains", "Consumer Staples"),
    ("Packaged Foods", "Consumer Staples"), ("Beverages", "Consumer Staples"), ("Meat/Poultry", "Consumer Staples"),
    ("Farming/Seeds", "Consumer Staples"), ("Specialty Foods", "Consumer Staples"), ("Drug Stores", "Consumer Staples"), ("Tobacco", "Consumer Staples"),
    ("Broadcasting And Communications Equipment", "Information Technology"),
    ("Broadcasting", "Communication Services"), ("Cable & Other Pay", "Communication Services"), ("Movies/Entertainment", "Communication Services"),
    ("Newspapers", "Communication Services"), ("Publishing", "Communication Services"), ("Advertising", "Communication Services"),
    ("Oil and Gas Field Machinery", "Energy"), ("Oil/Gas Transmission", "Energy"), ("Oil & Gas Production", "Energy"), ("Oilfield", "Energy"),
    ("Integrated oil", "Energy"), ("Oil Refining", "Energy"), ("Coal Mining", "Energy"),
    ("Natural Gas Distribution", "Utilities"), ("Power Generation", "Utilities"), ("Electric Utilities", "Utilities"), ("Water Supply", "Utilities"),
    ("Chemicals", "Materials"), ("Paints/Coatings", "Materials"), ("Containers/Packaging", "Materials"), ("Steel/Iron", "Materials"),
    ("Precious Metals", "Materials"), ("Metal Mining", "Materials"), ("Aluminum", "Materials"), ("Forest Products", "Materials"), ("Paper", "Materials"),
    ("Mining & Quarrying", "Materials"), ("Other Metals", "Materials"), ("Building Materials", "Materials"), ("Plastic Products", "Materials"),
    ("Semiconductors", "Information Technology"), ("Electronic Components", "Information Technology"), ("EDP Services", "Information Technology"),
    ("Computer", "Information Technology"), ("Electronics Distribution", "Information Technology"),
    ("Biotechnology", "Health Care"), ("Medical", "Health Care"), ("Hospital", "Health Care"), ("Pharmaceutical", "Health Care"),
    ("Ophthalmic", "Health Care"), ("Precision Instruments", "Health Care"), ("Health", "Health Care"), ("Medicinal", "Health Care"),
    ("Real Estate", "Real Estate"), ("Building operators", "Real Estate"),
    ("Bank", "Financials"), ("Insur", "Financials"), ("Investment", "Financials"), ("Finance", "Financials"), ("Savings", "Financials"), ("Trusts", "Financials"),
    ("Aerospace", "Industrials"), ("Military", "Industrials"), ("Ordnance", "Industrials"), ("Industrial Machinery", "Industrials"), ("Electrical Products", "Industrials"),
    ("Engineering & Construction", "Industrials"), ("Pipeline", "Industrials"), ("Air Freight", "Industrials"), ("Marine Transportation", "Industrials"),
    ("Trucking", "Industrials"), ("Railroads", "Industrials"), ("Integrated Freight", "Industrials"), ("Transportation Services", "Industrials"),
    ("Business Services", "Industrials"), ("Professional Services", "Industrials"), ("Diversified Commercial", "Industrials"), ("Environmental", "Industrials"),
    ("Pollution Control", "Industrials"), ("Fluid Controls", "Industrials"), ("Metal Fabrications", "Industrials"), ("Construction/Ag Equipment", "Industrials"),
    ("Misc Corporate Leasing", "Industrials"), ("Office Equipment", "Industrials"), ("Wholesale Distributors", "Industrials"), ("Multi-Sector", "Industrials"),
    ("Building Products", "Industrials"), ("Rental/Leasing", "Industrials"), ("Tools/Hardware", "Industrials"),
]
SEC_NAME = {"Technology": "Information Technology", "Finance": "Financials", "Basic Materials": "Materials", "Telecommunications": "Communication Services"}

def gics_sector(t: str, nas_sec: str, ind: str) -> str:
    if t in GICS_T:
        return GICS_T[t]
    if "Telecommunications Equipment" in ind:
        return "Communication Services" if nas_sec == "Telecommunications" else "Information Technology"
    if "Industrial Specialties" in ind:
        return "Health Care" if nas_sec == "Health Care" else "Materials"
    if "Other Consumer Services" in ind:
        return "Real Estate" if nas_sec == "Real Estate" else "Consumer Discretionary"
    if "Consumer Electronics/Appliances" in ind:
        return "Consumer Discretionary"
    for key, sec in IND_SEC:
        if key in ind:
            return sec
    return SEC_NAME.get(nas_sec, nas_sec)

def fix_sectors(uni: pd.DataFrame) -> pd.DataFrame:
    m = uni["ticker"].isin(MINERS)
    uni.loc[m, "industry"] = "Bitcoin Miners & AI Data Centers"
    for t, ind in IND_FIX.items():   # names whose Nasdaq industry is plainly wrong
        uni.loc[uni["ticker"] == t, "industry"] = ind
    uni["sector"] = [gics_sector(t, s, i) for t, s, i in zip(uni["ticker"], uni["sector"].astype(str), uni["industry"].astype(str))]
    return uni


def load_universe(name: str, min_cap: float = 1e9) -> pd.DataFrame:
    if name == "us_all":
        try:
            return load_universe_nasdaq(min_cap)
        except Exception as exc:  # noqa: BLE001
            print(f"[universe] Nasdaq screener failed ({exc})")
            uni = load_universe_cached()
            if uni is not None:
                return uni
            print("[universe] no cached universe; falling back to S&P 1500")
            name = "sp1500"
    return load_universe_wiki(name)


def load_universe_wiki(name: str) -> pd.DataFrame:
    """Return DataFrame[ticker, name, sector, industry]."""
    frames = []
    try:
        import requests
        headers = {"User-Agent": "breadth-pulse/1.0 (personal dashboard)"}
        for key in UNIVERSES[name]:
            html = requests.get(WIKI[key], headers=headers, timeout=30).text
            tables = pd.read_html(io.StringIO(html))
            t = next(tb for tb in tables if "Symbol" in tb.columns or "Ticker symbol" in tb.columns)
            t = t.rename(columns={"Ticker symbol": "Symbol", "Company": "Security"})
            frames.append(pd.DataFrame({
                "ticker": t["Symbol"].astype(str).str.strip(),
                "name": t["Security"].astype(str),
                "sector": t["GICS Sector"].astype(str),
                "industry": t.get("GICS Sub-Industry", t["GICS Sector"]).astype(str),
            }))
        uni = pd.concat(frames).drop_duplicates("ticker")
        print(f"[universe] {len(uni)} tickers from Wikipedia ({name})")
        return uni.reset_index(drop=True)
    except Exception as exc:  # noqa: BLE001
        fallback = HERE / "universe.csv"
        if fallback.exists():
            print(f"[universe] Wikipedia failed ({exc}); using {fallback.name}")
            return pd.read_csv(fallback)
        raise SystemExit(f"Could not load universe: {exc}. Add pipeline/universe.csv "
                         "with columns ticker,name,sector,industry.")


# --------------------------------------------------------------------------
# Prices
# --------------------------------------------------------------------------
def load_prices_yahoo(tickers: list[str], period: str = "3y", batch: int = 150) -> dict[str, pd.DataFrame]:
    """Return dict of wide DataFrames (date x ticker): open/high/low/close/volume."""
    import yfinance as yf

    ysym = {t: YSYM(t) for t in tickers}
    back = {v: k for k, v in ysym.items()}
    parts = {f: [] for f in ("Open", "High", "Low", "Close", "Volume")}
    syms = list(ysym.values())
    for i in range(0, len(syms), batch):
        chunk = syms[i:i + batch]
        for attempt in range(3):
            try:
                df = yf.download(chunk, period=period, interval="1d", auto_adjust=True,
                                 group_by="column", threads=True, progress=False)
                break
            except Exception as exc:  # noqa: BLE001
                print(f"[prices] batch {i // batch} attempt {attempt + 1} failed: {exc}")
                time.sleep(5 * (attempt + 1))
        else:
            continue
        # single tickers fail at random ("database is locked"): retry them one by one, or they lose today's bar
        got = df["Close"] if "Close" in df.columns.get_level_values(0) else pd.DataFrame()
        bad = [s for s in chunk if s not in got.columns or got[s].isna().all()]
        if bad and len(bad) <= 20 and len(chunk) > 1:
            try:
                again = yf.download(bad, period=period, interval="1d", auto_adjust=True, group_by="column", threads=False, progress=False)
                ok = [s for s in bad if s in again["Close"].columns and again["Close"][s].notna().any()]
                if ok:
                    print(f"[prices] recovered on retry: {', '.join(ok)}")
                    df = pd.concat([df.drop(columns=[c for c in df.columns if c[1] in ok]), again.loc[:, [c for c in again.columns if c[1] in ok]]], axis=1)
            except Exception as exc:  # noqa: BLE001
                print(f"[prices] retry failed for {len(bad)} tickers: {exc!r}"[:200])
        for f in parts:
            if f in df.columns.get_level_values(0):
                parts[f].append(df[f])
        print(f"[prices] {min(i + batch, len(syms))}/{len(syms)}")
        time.sleep(1)
    out = {}
    for f, lst in parts.items():
        wide = pd.concat(lst, axis=1) if lst else pd.DataFrame()
        wide = wide.loc[:, ~wide.columns.duplicated()].rename(columns=back).sort_index()
        out[f.lower()] = wide
    return _drop_thin(out)


def _drop_thin(out: dict[str, pd.DataFrame]) -> dict[str, pd.DataFrame]:
    """Yahoo sometimes returns a stray latest row (a date only a handful of tickers have). Drop trailing
    rows covering under half the usual number of tickers so "today" isn't a nearly empty session."""
    c = out.get("close")
    if c is None or len(c) <= 5:
        return out
    cov = c.notna().sum(axis=1)
    typical = cov.iloc[-30:].median()
    keep = len(c)
    while keep > 1 and cov.iloc[keep - 1] < 0.5 * typical:
        keep -= 1
    if keep < len(c):
        print(f"[prices] dropped {len(c) - keep} thin trailing row(s): "
              f"{', '.join(f'{d.date()} ({int(cov.loc[d])} tickers)' for d in c.index[keep:])}")
        last = c.index[keep - 1]
        out = {k: v.loc[v.index <= last] for k, v in out.items()}
    return out


# ---------------------------------------------------------------------------
# Price cache: keep ~3 years of daily bars between runs (GitHub Actions cache, not the repo) and download
# only the last month each run. Far fewer bytes from Yahoo, so far fewer blocked or partial downloads.
# ---------------------------------------------------------------------------
PRICE_CACHE = Path(__file__).resolve().parent / ".cache" / "prices.pkl.gz"
FIELDS = ("open", "high", "low", "close", "volume")


def _read_cache() -> dict[str, pd.DataFrame] | None:
    try:
        if PRICE_CACHE.exists():
            c = pd.read_pickle(PRICE_CACHE)
            if isinstance(c, dict) and "close" in c and not c["close"].empty:
                return {k: v.astype("float64") for k, v in c.items()}
    except Exception as exc:  # noqa: BLE001
        print(f"[cache] unreadable, ignoring: {exc}")
    return None


def _write_cache(px: dict[str, pd.DataFrame], keep_rows: int, old: dict[str, pd.DataFrame] | None = None) -> None:
    """Save px, keeping every other ticker already in the cache (the main universe and index members share it)."""
    if old is None:
        old = _read_cache()
    if old is not None:
        px = {f: (px[f].combine_first(old[f]) if f in old else px[f]).sort_index() for f in FIELDS if f in px}
    try:
        PRICE_CACHE.parent.mkdir(parents=True, exist_ok=True)
        tmp = PRICE_CACHE.with_suffix(".tmp")
        pd.to_pickle({k: v.iloc[-keep_rows:].astype("float32") for k, v in px.items() if k in FIELDS}, tmp, compression="gzip")
        tmp.replace(PRICE_CACHE)
        print(f"[cache] saved {px['close'].shape[1]} tickers x {min(len(px['close']), keep_rows)} days "
              f"({PRICE_CACHE.stat().st_size / 1e6:.1f} MB)")
    except Exception as exc:  # noqa: BLE001
        print(f"[cache] not saved: {exc}")


def _keep_newest(full: dict[str, pd.DataFrame], cache: dict[str, pd.DataFrame], f: str) -> pd.DataFrame:
    """full[f], plus the cached bars that are newer than a ticker's last downloaded one. Yahoo can blank out the newest
    session for hours after the close; without this a refetched ticker (every recent listing, e.g. ANT) loses
    today's bar and drops off the site. Cached bars are put on the scale of the new download (splits, dividends)."""
    fu, fc, cc, cb = full[f], full["close"], cache["close"], cache.get(f)
    if cb is None:
        return fu
    add = {}
    for t in fu.columns:
        if t not in cb.columns or t not in fc.columns:
            continue
        got = fc[t].dropna()
        old = cb[t].dropna()
        if got.empty:
            add[t] = old                              # nothing came back: keep what we had
            continue
        tail = old[old.index > got.index[-1]]
        if tail.empty:
            continue
        both = got.index.intersection(cc[t].dropna().index)
        k = float(got[both[-1]] / cc[t][both[-1]]) if len(both) else 1.0
        add[t] = tail / k if f == "volume" else tail * k
    return fu.combine_first(pd.DataFrame(add)) if add else fu


def load_prices_cached(tickers: list[str], period: str = "3y", keep_rows: int = 800) -> dict[str, pd.DataFrame]:
    """Same result as load_prices_yahoo(tickers, period), but incremental when a recent cache exists."""
    cache = _read_cache()
    if cache is not None and (pd.Timestamp.now().normalize() - cache["close"].index.max()).days > 20:
        print("[cache] older than 20 days, doing a full download")
        cache = None
    if cache is None:
        px = load_prices_yahoo(tickers, period=period)
        _write_cache(px, keep_rows, old={})
        return px
    c = cache["close"]
    have = [t for t in tickers if t in c.columns and c[t].notna().sum() >= 60]
    new = [t for t in tickers if t not in set(have)]
    print(f"[cache] {len(have)} tickers cached through {c.index.max().date()}; {len(new)} new need full history")
    fresh = load_prices_yahoo(have, period="1mo") if have else {}
    if have and (not fresh or fresh.get("close") is None or fresh["close"].empty):
        print("[cache] incremental download returned nothing; using a full download")
        px = load_prices_yahoo(tickers, period=period)
        _write_cache(px, keep_rows, old=cache)
        return px
    # Yahoo back-adjusts history after splits and dividends: if the overlap disagrees, refetch that ticker in full
    refetch = list(new)
    if have:
        fc = fresh["close"]
        ov = fc.index.intersection(c.index)[:-1]          # skip the newest shared day (may have been partial)
        if len(ov):
            cols = [t for t in have if t in fc.columns]
            ratio = (fc.loc[ov, cols] / c.loc[ov, cols]).median()
            drift = ratio[(ratio - 1).abs() > 0.001].index.tolist()
            if drift:
                print(f"[cache] {len(drift)} tickers re-adjusted by Yahoo (split/dividend), refetching: {', '.join(drift[:15])}{' …' if len(drift) > 15 else ''}")
            refetch += drift
        missing = [t for t in have if t not in fc.columns]
        if missing:
            print(f"[cache] {len(missing)} cached tickers got no new bars today")
    if have and len(refetch) - len(new) > 0.4 * len(have):
        print("[cache] too many re-adjusted tickers; doing a full download")
        px = load_prices_yahoo(tickers, period=period)
        _write_cache(px, keep_rows, old=cache)
        return px
    full = load_prices_yahoo(refetch, period=period) if refetch else {}
    merged = {}
    for f in FIELDS:
        base = cache.get(f, pd.DataFrame())
        upd = fresh.get(f, pd.DataFrame()) if fresh else pd.DataFrame()
        m = upd.combine_first(base) if not upd.empty else base.copy()      # fresh bars win on shared dates
        if full and f in full and not full[f].empty:
            fu = _keep_newest(full, cache, f)
            m = m.drop(columns=[t for t in fu.columns if t in m.columns])
            m = pd.concat([m, fu], axis=1)
        merged[f] = m.sort_index()
    _write_cache(merged, keep_rows, old={})                                  # merged already holds every cached ticker
    start = merged["close"].index.max() - pd.DateOffset(years=int(period.rstrip("y")) if period.endswith("y") else 3)
    out = {f: merged[f].loc[merged[f].index >= start].reindex(columns=tickers) for f in FIELDS}
    return _drop_thin(out)


def make_demo_prices(n_stocks: int = 600, n_days: int = 780, seed: int = 7):
    """Synthetic universe + correlated random-walk prices with market regimes."""
    rng = np.random.default_rng(seed)
    sectors = {
        "Information Technology": ["Semiconductors", "Application Software", "IT Services", "Hardware"],
        "Health Care": ["Biotechnology", "Medical Devices", "Pharmaceuticals", "Health Services"],
        "Financials": ["Regional Banks", "Asset Management", "Insurance", "Payments"],
        "Industrials": ["Aerospace & Defense", "Machinery", "Transportation", "Building Products"],
        "Consumer Discretionary": ["Retail", "Restaurants", "Homebuilders", "Leisure"],
        "Energy": ["Oil & Gas E&P", "Oilfield Services", "Refining"],
        "Utilities": ["Electric Utilities", "Gas Utilities"],
        "Materials": ["Chemicals", "Metals & Mining"],
        "Communication Services": ["Interactive Media", "Telecom"],
        "Consumer Staples": ["Food Products", "Household Products"],
        "Real Estate": ["REITs"],
    }
    pairs = [(s, i) for s, inds in sectors.items() for i in inds]
    syll = ["AR", "BEX", "CO", "DYN", "EL", "FOR", "GRA", "HEL", "ION", "JU", "KYR", "LU",
            "MER", "NO", "OR", "PAX", "QU", "RHO", "SOL", "TER", "UL", "VAN", "WEX", "ZEN"]
    seen, rows = set(), []
    while len(rows) < n_stocks:
        t = (rng.choice(syll) + "".join(rng.choice(list("ABCDEFGHIKLMNOPRSTUVWXZ"), 2)))[:4]
        if t in seen:
            continue
        seen.add(t)
        s, ind = pairs[rng.integers(len(pairs))]
        rows.append({"ticker": t, "name": f"{t.title()} Demo Corp", "sector": s, "industry": ind,
                     "cap": float(np.exp(rng.normal(np.log(12e9), 1.4)))})
    uni = pd.DataFrame(rows)
    uni["exch"] = np.where(np.arange(len(uni)) % 2 == 0, "N", "Q")

    dates = pd.bdate_range(end=pd.Timestamp.today().normalize(), periods=n_days)
    # market factor with regime changes
    regime = np.repeat(rng.choice([0.0010, 0.0002, -0.0016, 0.0006, -0.0006], size=n_days // 60 + 1), 60)[:n_days]
    mkt = regime + rng.normal(0, 0.009, n_days)
    ind_idx = {p: k for k, p in enumerate(pairs)}
    ind_f = rng.normal(0, 0.006, (n_days, len(pairs))) + rng.normal(0, 0.0006, len(pairs))
    closes, highs, lows, vols, opens = {}, {}, {}, {}, {}
    for _, r in uni.iterrows():
        beta = rng.uniform(0.6, 1.6)
        k = ind_idx[(r.sector, r.industry)]
        ret = beta * mkt + ind_f[:, k] + rng.normal(rng.normal(0, 0.0005), rng.uniform(0.01, 0.025), n_days)
        px = rng.uniform(15, 400) * np.exp(np.cumsum(ret))
        rngd = np.abs(rng.normal(0, 0.012, n_days))
        closes[r.ticker] = px
        skew = np.clip(ret / 0.03, -1, 1)                 # up days close near the high, down days near the low
        highs[r.ticker] = px * (1 + rngd * (1 - 0.8 * skew))
        lows[r.ticker] = px * (1 - rngd * (1 + 0.8 * skew))
        vols[r.ticker] = rng.uniform(3e5, 8e6) * np.exp(rng.normal(0, 0.3, n_days)) * (1 + 15 * np.abs(ret))
        prev = np.concatenate([[px[0]], px[:-1]]) * (1 + rng.normal(0, 0.004, n_days))
        opens[r.ticker] = np.clip(prev, lows[r.ticker], highs[r.ticker])
    mk = lambda d: pd.DataFrame(d, index=dates)  # noqa: E731
    return uni, {"open": mk(opens), "close": mk(closes), "high": mk(highs), "low": mk(lows), "volume": mk(vols)}


INDEX_SYMBOLS = [  # (yahoo symbol, display name)
    ("^GSPC", "S&P 500"), ("^NDX", "Nasdaq 100"), ("^IXIC", "Nasdaq Composite"), ("^RUT", "Russell 2000"),
    ("RSP", "S&P 500 equal weight (RSP)"), ("SPY", "S&P 500 ETF (SPY)"), ("QQQ", "Nasdaq 100 ETF (QQQ)"), ("^VIX", "VIX volatility index"),
    ("BTC-USD", "Bitcoin (BTCUSD)"), ("GC=F", "Gold"), ("SI=F", "Silver"), ("CL=F", "Crude oil (WTI)"),
]


def load_indices_yahoo(period: str = "3y") -> dict[str, pd.DataFrame]:
    """Return {symbol: DataFrame[close, volume]}."""
    import yfinance as yf
    df = yf.download([s for s, _ in INDEX_SYMBOLS], period=period, interval="1d",
                     auto_adjust=True, progress=False)
    out = {}
    for s, _ in INDEX_SYMBOLS:
        if s in df["Close"]:
            out[s] = pd.DataFrame({"close": df["Close"][s], "volume": df["Volume"][s]}).dropna(subset=["close"])
    # Yahoo's evening batch sometimes lacks today's bar for the funds only, which leaves SPY a day behind the
    # S&P 500 and can flip its trend checks: ask again for any fund that ends before the index does
    if "^GSPC" in out:
        for s in ("RSP", "SPY", "QQQ"):
            if s in out and out[s].index[-1] < out["^GSPC"].index[-1]:
                try:
                    one = yf.Ticker(s).history(period=period, interval="1d", auto_adjust=True)
                    one.index = one.index.tz_localize(None).normalize()
                    one = pd.DataFrame({"close": one["Close"], "volume": one["Volume"]}).dropna(subset=["close"])
                    if one.index[-1] > out[s].index[-1]:
                        out[s] = one
                    print(f"[indices] {s} was a day behind, now to {out[s].index[-1].date()}")
                except Exception as exc:  # noqa: BLE001
                    print(f"[indices] {s} is behind and the retry failed: {exc!r}"[:200])
    return out


def make_demo_indices(px: dict[str, pd.DataFrame], seed: int = 11) -> dict[str, pd.DataFrame]:
    """Synthetic index series built from the demo stocks (cap-weighted, equal-weighted, etc.)."""
    rng = np.random.default_rng(seed)
    ret = px["close"].pct_change(fill_method=None).fillna(0)
    caps = pd.Series(rng.uniform(0.5, 3.0, ret.shape[1]), index=ret.columns)
    small = caps.rank(pct=True) < 0.4
    def idx(w, base):
        return base * (1 + (ret * (w / w.sum())).sum(axis=1)).cumprod()
    spx = idx(caps, 5000.0)
    out = {"^GSPC": spx, "^IXIC": idx(caps * rng.uniform(0.5, 2.0, len(caps)), 16000.0),
           "^RUT": idx(small.astype(float) + 1e-9, 2100.0), "RSP": idx(caps * 0 + 1, 160.0),
           "SPY": spx / 10}
    out["QQQ"] = out["^IXIC"] / 30
    out["^NDX"] = out["^IXIC"] * 1.35
    vol = spx.pct_change().rolling(20, min_periods=5).std() * np.sqrt(252) * 100
    out["^VIX"] = (vol * 1.15 + 3).bfill().clip(lower=9)
    for k, base in (("BTC-USD", 60000.0), ("GC=F", 2400.0), ("SI=F", 28.0), ("CL=F", 75.0)):
        out[k] = base * pd.Series(np.exp(np.cumsum(rng.normal(0, 0.015, len(spx)))), index=spx.index)
    frames = {}
    for k, c in out.items():
        r = c.pct_change().fillna(0)
        # volume: higher on down days, with noise
        v = 4e9 * (1 + 8 * r.abs() + 0.4 * (r < 0)) * np.exp(rng.normal(0, 0.15, len(c)))
        frames[k] = pd.DataFrame({"close": c, "volume": v})
    return frames


def index_snapshot(frames: dict[str, pd.DataFrame]) -> list[dict]:
    rows = []
    for sym, name in INDEX_SYMBOLS:
        c = frames[sym]["close"] if sym in frames else None
        if c is None or len(c) < 30:
            continue
        last = float(c.iloc[-1])
        r = lambda n: round(100 * (last / float(c.iloc[-1 - n]) - 1), 2) if len(c) > n else None  # noqa: E731
        # Bitcoin trades every day, so a month is 30 of its bars, not 20, and a year 365
        m1, m3, y1 = (30, 91, 365) if sym == "BTC-USD" else (20, 63, 252)
        ma50, ma200 = c.tail(50).mean(), c.tail(200).mean()
        rows.append({
            "sym": sym, "name": name, "last": round(last, 2), "c1": r(1), "r20": r(m1), "r63": r(m3),
            "d52": round(100 * (1 - last / float(c.tail(y1).max())), 2),
            "a50": bool(last > ma50), "a200": bool(last > ma200),
            "spark": [round(float(v), 2) for v in c.tail(HISTORY_DAYS)],
            "dates": [d.strftime("%Y-%m-%d") for d in c.tail(HISTORY_DAYS).index],
        })
    return rows


MARKET_CARDS = [  # (yahoo symbol, card label, display name) for the quick market cards
    ("^VIX", "VIX", "Volatility index"), ("SPY", "SPY", "S&P 500 ETF"), ("QQQ", "QQQ", "Nasdaq 100 ETF"),
    ("IWM", "IWM", "Russell 2000 ETF"), ("^KS11", "KOSPI", "Korea composite"), ("BTC-USD", "BTCUSD", "Bitcoin"),
    ("GC=F", "GOLD", "Gold futures"), ("SI=F", "SILVER", "Silver futures"), ("CL=F", "OILUSD", "WTI crude futures"),
]


def market_cards(demo: bool = False, idx: dict | None = None) -> list[dict]:
    """Last price, day change and a 30-session spark for each quick market card."""
    if demo:
        rng = np.random.default_rng(5)
        base = {"^VIX": 16, "SPY": 600, "QQQ": 520, "IWM": 220, "^KS11": 2600, "BTC-USD": 90000, "GC=F": 2650, "SI=F": 31, "CL=F": 70}
        series = {s: pd.Series(base[s] * np.exp(np.cumsum(rng.normal(0, 0.012, 40)))) for s, _, _ in MARKET_CARDS}
    else:
        import yfinance as yf
        df = yf.download([s for s, _, _ in MARKET_CARDS], period="3mo", interval="1d", auto_adjust=True, progress=False)["Close"]
        series = {s: df[s].dropna() for s, _, _ in MARKET_CARDS if s in df}
    out = []
    for s, lab, name in MARKET_CARDS:
        c = series.get(s)
        if c is None or len(c) < 2:
            continue
        last, prev = float(c.iloc[-1]), float(c.iloc[-2])
        out.append({"sym": s, "lab": lab, "name": name, "last": round(last, 2), "ch": round(last - prev, 2),
                    "c1": round(100 * (last / prev - 1), 2), "spark": [round(float(v), 2) for v in c.tail(30)],
                    "at": c.index[-1].strftime("%Y-%m-%d") if hasattr(c.index[-1], "strftime") else None})
    return out


# --------------------------------------------------------------------------
# Metrics
# --------------------------------------------------------------------------
def regime_label(score: float) -> str:
    if score >= 65:
        return "Broad strength"
    if score >= 50:
        return "Constructive"
    if score >= 35:
        return "Mixed"
    return "Broad weakness"


def momentum_bursts(close: pd.DataFrame, high: pd.DataFrame, low: pd.DataFrame, vol: pd.DataFrame) -> dict:
    """Stockbee-style momentum bursts on the latest session.
    Bullish: close up 4%+ on higher volume than the day before (100k+ shares), closing in the top 30% of the range.
    Bearish: the mirror image (down 4%+, closing in the bottom 30%).
    2LYNCH checks (proxies built from daily data):
      2  not up (down) two days in a row before today
      L  linear prior move: 30-day closes track a straight line (|correlation with time| >= 0.6) in the burst direction,
         or a flat orderly base
      Y  young move: at most 2 earlier bursts in the same direction over the last 30 sessions
      N  prior day was negative (positive, for bearish) or a narrow range (< 70% of the 20-day average range)
      C  consolidation: prior 10-day range under 15% of price and prior 5-day volume below the 50-day average
      H  close near the high (low): top (bottom) 30% of today's range"""
    if len(close) < 70:
        return {}
    chg = close.pct_change(fill_method=None)
    rng = (high - low)
    pos = (close - low) / rng.replace(0, np.nan)               # 0 = closed at low, 1 = at high
    vup = vol > vol.shift(1)
    bull = (chg >= 0.04) & vup & (vol >= 100_000) & (pos >= 0.7)
    bear = (chg <= -0.04) & vup & (vol >= 100_000) & (pos <= 0.3)
    up4_any, dn4_any = (chg >= 0.04) & vup, (chg <= -0.04) & vup
    last = close.iloc[-1]
    tt = np.arange(30)
    seg = close.iloc[-31:-1]
    corr = seg.apply(lambda c: np.corrcoef(tt, c.values)[0, 1] if c.notna().all() and c.std() > 0 else np.nan)
    flat = (seg.max() / seg.min() - 1) <= 0.12
    prior_rng = rng.iloc[-2] / rng.iloc[-22:-2].mean()
    hi10, lo10 = high.iloc[-11:-1].max(), low.iloc[-11:-1].min()
    base_tight = (hi10 - lo10) / last <= 0.15
    dry = vol.iloc[-6:-1].mean() < vol.iloc[-51:-1].mean()
    ti65 = close.iloc[-7:].mean() / close.iloc[-65:].mean()
    out = {}
    for t in close.columns:
        side = "up" if bool(bull.iloc[-1].get(t, False)) else "dn" if bool(bear.iloc[-1].get(t, False)) else None
        if not side:
            continue
        up = side == "up"
        c2 = (chg[t].iloc[-2] <= 0 or chg[t].iloc[-3] <= 0) if up else (chg[t].iloc[-2] >= 0 or chg[t].iloc[-3] >= 0)
        cl = bool(pd.notna(corr[t]) and ((corr[t] >= 0.6) if up else (corr[t] <= -0.6))) or bool(flat[t])
        prev = (up4_any if up else dn4_any)[t].iloc[-31:-1].sum()
        cy = prev <= 2
        cn = bool((chg[t].iloc[-2] <= 0) if up else (chg[t].iloc[-2] >= 0)) or bool(prior_rng[t] < 0.7)
        cc = bool(base_tight[t]) and bool(dry[t])
        ch = True
        chk = [bool(c2), bool(cl), bool(cy), bool(cn), bool(cc), ch]
        out[t] = {"d": side, "chk": chk, "n": int(sum(chk)),
                  "hi": round(float(high[t].iloc[-1]), 2), "lo": round(float(low[t].iloc[-1]), 2),
                  "vr": round(float(vol[t].iloc[-1] / vol[t].iloc[-51:-1].mean()), 2) if vol[t].iloc[-51:-1].mean() > 0 else None,
                  "ti": round(float(ti65[t]), 3) if pd.notna(ti65[t]) else None}
    return out


def ema(c, n: int, min_periods: int = 0):
    """Exponential moving average as TradingView draws it. The site uses one set of price averages everywhere:
    9 EMA, 20 EMA, 50 SMA, 150 EMA and 200 SMA."""
    return c.ewm(span=n, adjust=False, min_periods=min_periods).mean()


def setup_grades(close: pd.DataFrame, low: pd.DataFrame, vol: pd.DataFrame, dv20: pd.Series) -> dict:
    """A+/A/B/C/D setup grade per liquid stock (9/20 EMA, 50 and 200 SMA, accumulation days).
    Stored only for stocks trading $100M+ a day, which covers every liquid mega cap."""
    keep = dv20[dv20 >= GRADE_DV].index
    if len(keep) == 0 or len(close) < 210:
        return {}
    c, lo, v = close[keep], low[keep], vol[keep]
    e9, e20 = ema(c, 9), ema(c, 20)
    # recent listings (SPCX, ANT) use the history they have: 50 and 200 MA from 10+ sessions, flagged "young"
    m50, m200 = c.rolling(50, min_periods=10).mean(), c.rolling(200, min_periods=10).mean()
    nobs = c.notna().sum()
    last = c.iloc[-1]
    touch = ((lo.iloc[-5:] <= e9.iloc[-5:] * 1.005) | (lo.iloc[-5:] <= e20.iloc[-5:] * 1.005)).any()
    held = (c.iloc[-5:] >= e20.iloc[-5:] * 0.99).all()
    vavg = v.shift(1).rolling(50, min_periods=20).mean()
    acc = ((c.pct_change(fill_method=None) > 0) & (v >= 1.5 * vavg)).iloc[-15:].sum()
    out = {}
    for t in keep:
        L, a, b, f, s = last[t], e9.iloc[-1][t], e20.iloc[-1][t], m50.iloc[-1][t], m200.iloc[-1][t]
        if any(pd.isna(x) for x in (L, a, b, f, s)):
            continue
        n50 = abs(L / f - 1) <= 0.03
        if L > a and L > b and L > f and L > s:
            if touch[t] and held[t]:
                g, note = ("A+", "tested the 9/20 EMA on heavy buying") if acc[t] >= 2 else ("A", "tested the 9/20 EMA, no heavy buying")
            else:
                g, note = "A", "extended: above every average, wait for a pullback to the 9/20 EMA"
        elif L < a and L < b and n50:
            g, note = "B", "holding at the 50 SMA"
        elif L > f and L >= s:
            g, note = "B", "pulling back toward the 50 SMA"
        elif min(f, s) <= L <= max(f, s):
            g, note = "C", "stuck between the 50 and 200 SMA"
        elif L < s and L < f and L < a and L < b:
            g, note = "D", "below every average"
        else:
            g, note = "D", "below the 50 and 200 SMA, bouncing short term"
        r = lambda x: round(float(x), 2)  # noqa: E731
        out[t] = {"g": g, "note": note, "e9": r(a), "e20": r(b), "m50": r(f), "m200": r(s), "acc": int(acc[t])}
        if nobs[t] < 200:
            out[t]["young"] = int(nobs[t])
            out[t]["note"] += f" (listed {int(nobs[t])} sessions ago: averages from that history)"
    return out


def compute(uni: pd.DataFrame, px: dict[str, pd.DataFrame]) -> dict:
    close, high, low, vol = px["close"], px["high"], px["low"], px["volume"]
    close = close.dropna(how="all")
    cols = [c for c in close.columns if c in set(uni.ticker)]
    close, high, low, vol = (d.reindex(index=close.index, columns=cols) for d in (close, high, low, vol))
    opn = px.get("open", pd.DataFrame()).reindex(index=close.index, columns=cols)

    # liquidity filter on latest median dollar volume
    dvol = (close * vol).rolling(50, min_periods=3).median().iloc[-1]   # min 3 days so new IPOs count
    liquid = dvol[dvol >= MIN_DOLLAR_VOL].index
    wt = watch_tickers()
    liquid = liquid.union(pd.Index([t for t in wt if t in dvol.index and pd.notna(dvol[t])]))
    if wt:
        miss_u = sorted(t for t in wt if t not in set(uni.ticker))
        miss_p = sorted(t for t in wt if t in set(uni.ticker) and (t not in close.columns or close[t].notna().sum() == 0))
        print(f"[ai-watch] {len(wt)} tickers; not in the Nasdaq universe: {miss_u or 'none'}; no prices: {miss_p or 'none'}")
    if len(liquid) < 50:                       # keep something usable on tiny universes
        liquid = dvol.dropna().index
    close, high, low, vol, opn = close[liquid], high[liquid], low[liquid], vol[liquid], opn[liquid]
    valid = close.notna()

    chg = close.pct_change(fill_method=None)
    adv = (chg > 0).sum(axis=1)
    dec = (chg < 0).sum(axis=1)

    e20 = ema(close, 20, 20)
    def avg(n):                                # the 20 is an EMA, the 40 (T2108), 50 and 200 are SMAs
        return e20 if n == 20 else close.rolling(n, min_periods=n).mean()

    def pct_above(n):
        ma = avg(n)
        has = ma.notna() & valid
        return 100 * ((close > ma) & has).sum(axis=1) / has.sum(axis=1).replace(0, np.nan)

    p20, p50, p200 = pct_above(20), pct_above(50), pct_above(200)

    def new_hl(n):
        prior_hi = high.shift(1).rolling(n, min_periods=n).max()
        prior_lo = low.shift(1).rolling(n, min_periods=n).min()
        return (high > prior_hi).sum(axis=1), (low < prior_lo).sum(axis=1)

    nh1, nl1 = new_hl(WIN_1M)
    nh6, nl6 = new_hl(WIN_6M)
    nh52, nl52 = new_hl(WIN_52W)

    r20 = close / close.shift(20) - 1
    th_up = (r20 >= 0.25).sum(axis=1)
    th_dn = (r20 <= -0.25).sum(axis=1)
    up50 = (r20 >= 0.50).sum(axis=1)
    nval = valid.sum(axis=1)

    # Stockbee-style Market Monitor: 4% movers on rising volume, and big movers over 20/34/65 days
    vup = vol > vol.shift(1)
    big_vol = vol >= 100_000
    up4 = ((chg >= 0.04) & vup & big_vol).sum(axis=1)
    dn4 = ((chg <= -0.04) & vup & big_vol).sum(axis=1)
    r65 = close / close.shift(65) - 1
    r34 = close / close.shift(34) - 1
    u25q, d25q = (r65 >= 0.25).sum(axis=1), (r65 <= -0.25).sum(axis=1)
    d50m = (r20 <= -0.50).sum(axis=1)
    u13, d13 = (r34 >= 0.13).sum(axis=1), (r34 <= -0.13).sum(axis=1)
    t40 = pct_above(40)

    # Momentum breadth (today's card): close vs open, big moves on heavy volume, plain 4% moves
    u_open, d_open = (close > opn).sum(axis=1), (close < opn).sum(axis=1)
    vavg = vol.shift(1).rolling(50, min_periods=20).mean()
    heavy = (vol >= 2 * vavg) & big_vol
    u_vol, d_vol = ((chg > 0) & heavy).sum(axis=1), ((chg < 0) & heavy).sum(axis=1)
    u4a, d4a = (chg >= 0.04).sum(axis=1), (chg <= -0.04).sum(axis=1)

    # Daily breadth table: 4.5% movers, 20% moves in 5 sessions, counts above/below the 20 EMA and 50 SMA
    u45, d45 = (chg >= 0.045).sum(axis=1), (chg <= -0.045).sum(axis=1)
    r5 = close / close.shift(5) - 1
    u20w, d20w = (r5 >= 0.20).sum(axis=1), (r5 <= -0.20).sum(axis=1)
    def above_below(n):
        ma = avg(n)
        has = ma.notna() & valid
        return ((close > ma) & has).sum(axis=1), ((close <= ma) & has).sum(axis=1)
    a20, b20 = above_below(20)
    a50, b50 = above_below(50)

    # Weinstein stage analysis on the 150 EMA (about 30 weeks) and its 4-week slope
    ma150 = ema(close, 150, 150)
    rising = ma150 > ma150.shift(20)
    has150 = ma150.notna() & valid
    above = close > ma150
    st1 = (has150 & above & ~rising).sum(axis=1)     # basing / recovering: above a falling average
    st2 = (has150 & above & rising).sum(axis=1)      # advancing: above a rising average
    st3 = (has150 & ~above & rising).sum(axis=1)     # topping: below a still-rising average
    st4 = (has150 & ~above & ~rising).sum(axis=1)    # declining: below a falling average

    ad_share = 100 * (adv / (adv + dec).replace(0, np.nan)).rolling(10, min_periods=1).mean()
    hl_share = 100 * ((nh1 + 1) / (nh1 + nl1 + 2)).rolling(5, min_periods=1).mean()
    score = pd.concat([p20, p50, p200, ad_share, hl_share], axis=1).mean(axis=1)

    # cumulative advance/decline line and ratio-adjusted McClellan oscillator
    ad_line = (adv - dec).cumsum()
    rana = 1000 * (adv - dec) / (adv + dec).replace(0, np.nan)
    mcc = rana.ewm(span=19, adjust=False).mean() - rana.ewm(span=39, adjust=False).mean()
    # NYMO / NAMO: the same ratio-adjusted McClellan oscillator for NYSE-listed and Nasdaq-listed stocks of our
    # universe, plus their summation indexes (running total of the oscillator: the intermediate trend)
    exo = {}
    ex = uni.drop_duplicates("ticker").set_index("ticker")["exch"] if "exch" in uni.columns else None
    if ex is not None:
        for code, key in (("N", "ny"), ("Q", "na")):
            cols = [c for c in close.columns if ex.get(c) == code]
            if len(cols) >= 50:
                a_, d_ = (chg[cols] > 0).sum(axis=1), (chg[cols] < 0).sum(axis=1)
                r_ = 1000 * (a_ - d_) / (a_ + d_).replace(0, np.nan)
                osc = r_.ewm(span=19, adjust=False).mean() - r_.ewm(span=39, adjust=False).mean()
                exo[key + "mo"], exo[key + "si"] = osc, osc.cumsum()
                o = osc.dropna()
                if len(o) > 10:
                    print(f"[mcclellan] {key}mo last 6: {[round(float(x), 1) for x in o.iloc[-6:]]}; "
                          f"{key}si 5d change {float(o.cumsum().iloc[-1] - o.cumsum().iloc[-6]):+.0f}, prior 5d {float(o.cumsum().iloc[-6] - o.cumsum().iloc[-11]):+.0f}; "
                          f"40d min {float(o.iloc[-40:].min()):.0f} max {float(o.iloc[-40:].max()):.0f}")

    hist = pd.DataFrame({
        "score": score, "adv": adv, "dec": dec, "p20": p20, "p50": p50, "p200": p200,
        "nh1m": nh1, "nl1m": nl1, "nh6m": nh6, "nl6m": nl6, "nh52": nh52, "nl52": nl52,
        "thUp": th_up, "thDn": th_dn, "adl": ad_line, "mcc": mcc, "up50": up50, "n": nval,
        "up4": up4, "dn4": dn4, "u25q": u25q, "d25q": d25q, "d50m": d50m, "u13": u13, "d13": d13, "t40": t40,
        "uo": u_open, "do": d_open, "uv": u_vol, "dv": d_vol, "u4a": u4a, "d4a": d4a,
        "s1": st1, "s2": st2, "s3": st3, "s4": st4, **exo,
        "u45": u45, "d45": d45, "u20w": u20w, "d20w": d20w, "a20": a20, "b20": b20, "a50": a50, "b50": b50,
    }).dropna(subset=["p200"]).tail(HISTORY_DAYS)

    history = []
    for d, r in hist.iterrows():
        row = {"d": d.strftime("%Y-%m-%d")}
        for k, v in r.items():
            if k in ("nymo", "namo", "nysi", "nasi"):
                row[k] = None if pd.isna(v) else round(float(v), 1)
                continue
            row[k] = round(float(v), 1) if k in ("score", "p20", "p50", "p200", "mcc", "t40") else int(v)
        row["thrust"] = row["thUp"] - row["thDn"]
        row["regime"] = regime_label(row["score"])
        history.append(row)

    # ---- per-stock snapshot (latest session) ----
    last = close.iloc[-1]

    def ret(n):
        return (last / close.iloc[-1 - n] - 1) if len(close) > n else pd.Series(np.nan, index=close.columns)

    rets = {n: ret(n) for n in (1, 5, 10, 20, 63, 126, 189, 252)}
    rs_raw = 0.4 * rets[63] + 0.2 * rets[126] + 0.2 * rets[189] + 0.2 * rets[252]
    rs = (rs_raw.rank(pct=True) * 98 + 1).round()

    def hi_n(n):
        return high.iloc[-n:].max()

    def prior_hi(n):
        return high.iloc[-n - 1:-1].max()

    hi1, hi3, hi6, hi52 = hi_n(WIN_1M), hi_n(WIN_3M), hi_n(WIN_6M), hi_n(WIN_52W)
    today_hi = high.iloc[-1]
    ph1, ph3, ph6, ph52 = (prior_hi(n) for n in (WIN_1M, WIN_3M, WIN_6M, WIN_52W))
    ma50 = close.iloc[-50:].mean()
    ma200 = close.iloc[-200:].mean()
    meta = uni.drop_duplicates("ticker").set_index("ticker")
    nobs = valid.sum()
    # provisional RS for recent listings (under a year of prices, e.g. SPCX, ANT): rank the return since listing
    # against every stock's return over the same number of sessions. Flagged "rsp" in the output.
    rsp = set()
    for t in rs.index[rs.isna()]:
        n = int(nobs[t]) - 1
        if n < 10 or len(close) <= n or pd.isna(last[t]):
            continue
        peer = (last / close.iloc[-1 - n] - 1).replace([np.inf, -np.inf], np.nan).dropna()
        if t in peer.index and len(peer) > 50:
            rs[t] = round(float(peer.rank(pct=True)[t]) * 98 + 1)
            rsp.add(t)
    dv20 = (close * vol).iloc[-20:].mean()
    dv10 = (close * vol).iloc[-10:].mean()
    a20s = last > ema(close, 20).iloc[-1]
    # Weinstein stage per stock (same rule as the history counts): 150 EMA and its 20-day slope
    m150 = ma150
    m150_up = m150.iloc[-1] > m150.iloc[-21]
    stage = pd.Series(np.where(last > m150.iloc[-1], np.where(m150_up, 2, 1), np.where(m150_up, 3, 4)), index=close.columns).where(m150.iloc[-1].notna())
    import views
    setup = views.setups(close, high, low)
    # trade-plan levels (only stored for candidates, to keep the file small): strong names above the 50-day,
    # setups, and weak liquid names ($20M+ a day, the same bar as the long side's chip lists) for short plans
    prev_c = close.shift(1)
    tr = pd.concat([high - low, (high - prev_c).abs(), (low - prev_c).abs()]).groupby(level=0).max().reindex(close.index)
    atr14 = tr.iloc[-14:].mean()
    hi10, lo10, lo5 = high.iloc[-10:].max(), low.iloc[-10:].min(), low.iloc[-5:].min()
    hi3, lo15 = high.iloc[-3:].max(), low.iloc[-15:].min()               # for short pullbacks: the bounce high and the low it came from
    e20_, s50_ = ema(close, 20), close.rolling(50).mean()
    f20, f50 = e20_.iloc[-1] < e20_.iloc[-6], s50_.iloc[-1] < s50_.iloc[-11]   # is the average falling (over 5 and 10 sessions)?
    ma20 = e20_.iloc[-1]
    vdu = vol.iloc[-5:].mean() / vol.iloc[-50:].mean()
    vtd = vol.iloc[-1] / vol.iloc[-50:].mean()
    r2 = lambda v: None if pd.isna(v) else round(float(v), 2)  # noqa: E731
    bursts = momentum_bursts(close, high, low, vol)
    # Jeff Sun-style swing metrics
    adr = ((high / low - 1).iloc[-20:].mean() * 100)                    # ADR%: average daily range, 20 sessions
    ext50 = (last - close.iloc[-50:].mean()) / atr14                     # ATR multiples above the 50-day average
    m200 = close.rolling(200).mean()
    up200 = m200.iloc[-1] > m200.iloc[-21]                               # 200-day average rising over a month
    dret = close.pct_change().iloc[-63:]
    vadj = (last / close.iloc[-64] - 1) / (dret.std() * np.sqrt(63))   # return per unit of volatility
    vars_ = (vadj.rank(pct=True) * 98 + 1).round()
    e9 = ema(close, 9).iloc[-1]
    grades = setup_grades(close, low, vol, dv20)

    stocks = []
    no_bar = [t for t in close.columns if pd.isna(last[t])]
    if no_bar:
        print(f"[coverage] {len(no_bar)} liquid stocks left out, no price for the latest session: {', '.join(no_bar[:40])}")
    for t in close.columns:
        if pd.isna(last[t]):
            continue
        m = meta.loc[t]
        f = lambda s: None if pd.isna(s[t]) else round(float(s[t]) * 100, 2)  # noqa: E731  (s = Series)
        stocks.append({
            "t": t, "n": str(m["name"])[:40], "sec": m["sector"], "ind": m["industry"],
            "px": round(float(last[t]), 2), "c1": f(rets[1]),
            "r5": f(rets[5]), "r10": f(rets[10]), "r20": f(rets[20]), "r63": f(rets[63]),
            "r126": f(rets[126]), "r252": f(rets[252]),
            "d1m": round(float(100 * (1 - last[t] / hi1[t])), 2),
            "d3m": round(float(100 * (1 - last[t] / hi3[t])), 2),
            "d6m": round(float(100 * (1 - last[t] / hi6[t])), 2),
            "d52": round(float(100 * (1 - last[t] / hi52[t])), 2),
            # a "fresh N-period high" needs (almost) N sessions of history, so new IPOs don't qualify early
            "h1m": bool(nobs[t] > WIN_1M * 0.9 and today_hi[t] > ph1[t]),
            "h3m": bool(nobs[t] > WIN_3M * 0.9 and today_hi[t] > ph3[t]),
            "h6m": bool(nobs[t] > WIN_6M * 0.9 and today_hi[t] > ph6[t]),
            "h52": bool(nobs[t] > WIN_52W * 0.9 and today_hi[t] > ph52[t]),
            "age": int(nobs[t]),
            "cap": round(float(m["cap"]) / CAP_UNIT, 2) if "cap" in m and pd.notna(m["cap"]) and m["cap"] > 0 else None,
            **({"ex": m["exch"]} if "exch" in m and isinstance(m["exch"], str) else {}),
            "dv": round(float(dv20[t]) / DV_UNIT, 1) if pd.notna(dv20[t]) else None,
            "dv10": round(float(dv10[t]) / DV_UNIT, 1) if pd.notna(dv10[t]) else None,
            "a20": bool(a20s[t]),
            "sd": setup.get(t, {}).get("sd"), "sw": setup.get(t, {}).get("sw", False),
            "rs": None if pd.isna(rs[t]) else int(rs[t]),
            **({"rsp": True} if t in rsp else {}),
            "a50": bool(last[t] > ma50[t]), "a200": bool(last[t] > ma200[t]),
            # % distance from the 50 and 200-day averages
            "p50": r2(100 * (last[t] / ma50[t] - 1)), "p200": r2(100 * (last[t] / ma200[t] - 1)),
            "adr": r2(adr[t]), "rv": r2(vtd[t]), "x50": r2(ext50[t]), "u200": bool(up200[t]) if pd.notna(m200.iloc[-21][t]) else None,
            "vars": None if pd.isna(vars_[t]) else int(vars_[t]),
            "stg": None if pd.isna(stage[t]) else int(stage[t]),
        })
        if t in bursts:
            stocks[-1]["mb"] = bursts[t]
        if t in grades:
            stocks[-1]["sp"] = grades[t]
        if (pd.notna(rs[t]) and rs[t] >= 60 and last[t] > ma50[t]) or t in setup or (pd.notna(dv20[t]) and dv20[t] >= PLAN_DV and (last[t] < ma50[t] or (pd.notna(rs[t]) and rs[t] <= 40))):
            stocks[-1]["pl"] = {"hi": r2(high.iloc[-1][t]), "lo": r2(low.iloc[-1][t]), "hi10": r2(hi10[t]), "lo10": r2(lo10[t]),
                                "lo5": r2(lo5[t]), "atr": r2(atr14[t]), "m20": r2(ma20[t]), "m50": r2(ma50[t]),
                                "vdu": r2(vdu[t]), "vtd": r2(vtd[t]), "m10": r2(e9[t]),
                                # the averages by name; m10 and m20 above are the old keys for the 9 and 20 EMA
                                "e9": r2(e9[t]), "e20": r2(ma20[t]), "e150": r2(m150.iloc[-1][t]), "m200": r2(ma200[t]),
                                "hi3": r2(hi3[t]), "lo15": r2(lo15[t]), "f20": int(f20[t]), "f50": int(f50[t])}

    rot = views.group_scores(close, high, meta["industry"])
    try:
        rot["themes"] = views.themes(close, high, meta["industry"])
    except Exception as exc:  # noqa: BLE001
        print(f"[themes] skipped: {exc}")
        rot["themes"] = {}
    try:  # money flow by size tier (no longer shown on the site; kept in the data file)
        rot["tiers"] = views.cap_tiers(close, vol, meta["cap"] if "cap" in meta else pd.Series(dtype=float))
    except Exception as exc:  # noqa: BLE001
        print(f"[tiers] skipped: {exc}")
        rot["tiers"] = []
    return {
        "rotation": rot,
        "asOf": close.index[-1].strftime("%Y-%m-%d"),
        "universe": len(stocks),
        "history": history,
        "stocks": stocks,
    }


def write_json(data: dict, out: Path) -> None:
    """Write the site's data file. NaN and infinity are not valid JSON, so they become null."""
    out.parent.mkdir(parents=True, exist_ok=True)
    bad = []

    def clean(o, path="data"):
        """Replace NaN/inf (not valid JSON) with null so one bad value can't block the whole update."""
        if isinstance(o, dict):
            return {k: clean(v, f"{path}.{k}") for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [clean(v, path) for v in o]
        if isinstance(o, (float, np.floating)) and not math.isfinite(float(o)):
            if len(bad) < 5:
                bad.append(path)
            return None
        return o
    data = clean(data)
    if bad:
        print(f"[json] replaced non-finite values with null, e.g. {', '.join(sorted(set(bad)))}")
    out.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False,
                              default=lambda o: None))
    print(f"[done] {out}  stocks={data['universe']} history={len(data['history'])} "
          f"asOf={data['asOf']} size={out.stat().st_size / 1024:.0f} KB")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true", help="synthetic data, no network")
    ap.add_argument("--universe", default="us_all", choices=list(UNIVERSES))
    ap.add_argument("--min-cap", type=float, default=1e9, help="us_all: minimum market cap in $")
    ap.add_argument("--years", type=int, default=3, help="years of price history to download (longer = longer breadth history)")
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    a = ap.parse_args()

    if a.demo:
        uni, px = make_demo_prices()
        idx = make_demo_indices(px)
        source = "Demo data (synthetic prices, not real stocks)"
    else:
        uni = load_universe(a.universe, a.min_cap)
        if a.universe == "us_all" and "cap" in uni:
            try:   # add liquid stocks the list lacks (new listings while the screener is down), drop funds
                import universe_fill
                uni = fix_sectors(universe_fill.fill(uni, watch_tickers(), a.min_cap, MIN_DOLLAR_VOL, load_prices_yahoo))
                UNIVERSE_CACHE.parent.mkdir(parents=True, exist_ok=True)
                uni.to_csv(UNIVERSE_CACHE, index=False)      # so the list no longer shrinks from one fallback to the next
            except Exception as exc:  # noqa: BLE001
                print(f"[fill] skipped: {exc!r}"[:300])
        px = load_prices_cached(uni.ticker.tolist(), period=f"{a.years}y")
        try:
            idx = load_indices_yahoo(period=f"{a.years}y")
        except Exception as exc:  # noqa: BLE001
            print(f"[indices] failed: {exc}")
            idx = {}
        source = "Yahoo Finance via yfinance (delayed, unofficial)"

    data = compute(uni, px)
    data["indices"] = index_snapshot(idx)
    try:
        data["mkts"] = market_cards(a.demo)
        print(f"[markets] {len(data['mkts'])} cards")
    except Exception as exc:  # noqa: BLE001
        print(f"[markets] failed: {exc}")
        data["mkts"] = []
    for key, sym in (("spx", "^GSPC"), ("ndx", "^IXIC"), ("rut", "^RUT"), ("vix", "^VIX")):
        if sym in idx:
            ser = idx[sym]["close"]
            ser.index = ser.index.strftime("%Y-%m-%d")
            for row in data["history"]:
                v = ser.get(row["d"])
                row[key] = round(float(v), 2) if v is not None and pd.notna(v) else None
    # Index members (S&P 500, Nasdaq 100, Russell 2000): today's breadth for each
    import members
    try:
        mem, msrc = members.demo_members(data["stocks"]) if a.demo else members.load_members()
        if not a.demo:
            have = set(px["close"].columns)
            extra = sorted({t for lst in mem.values() for t in lst} - have)
            if extra:
                print(f"[members] downloading {len(extra)} index members outside the main universe")
                xp = load_prices_cached(extra, period="2y")
                px = {k: pd.concat([px[k], xp[k]], axis=1) if k in xp and not xp[k].empty else px[k] for k in px}
        data["bx"] = {k: members.index_counts(px, v) for k, v in mem.items()}
        data["bxSrc"] = msrc
        letter = {"spx": "s", "ndx": "n", "rut": "r"}
        sets = {k: set(v) for k, v in mem.items()}
        for st in data["stocks"]:
            ix = "".join(letter[k] for k in ("spx", "ndx", "rut") if k in sets and st["t"] in sets[k])
            if ix:
                st["ix"] = ix
    except Exception as exc:  # noqa: BLE001
        print(f"[members] failed: {exc}")
        data["bx"], data["bxSrc"] = {}, {}

    import etfs
    try:
        ecl = etfs.make_demo_etfs(px) if a.demo else etfs.load_etfs_yahoo()
        data["etfs"] = etfs.etf_snapshot(ecl)
        data["etfHold"] = etfs.make_demo_holdings(data["stocks"]) if a.demo else etfs.load_holdings()
        if not a.demo:
            data["etfHold"] = etfs.merge_holdings_cache(data["etfHold"], Path(a.out).parent / "etf-holdings-cache.json", data["asOf"])
        try:
            data["etfThemes"] = etfs.themes(ecl, px["close"], px["high"], data["etfHold"].get("funds", {}))
            print(f"[etf-themes] {data['etfThemes'].get('total', 0)} funds")
        except Exception as exc:  # noqa: BLE001
            print(f"[etf-themes] skipped: {exc}")
            data["etfThemes"] = {}
    except Exception as exc:  # noqa: BLE001
        print(f"[etfs] failed: {exc}")
        data["etfs"] = data.get("etfs", [])
        data.setdefault("etfHold", {"funds": {}, "src": {}})
    import extras
    data["extras"] = (extras.load_demo([s["t"] for s in data["stocks"]], idx) if a.demo
                      else extras.load_live({s["t"] for s in data["stocks"]}, idx))
    data.update({
        "market": "US",
        "mode": "demo" if a.demo else "live",
        "source": source,
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    })
    write_json(data, Path(a.out))


if __name__ == "__main__":
    main()
