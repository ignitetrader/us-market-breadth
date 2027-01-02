#!/usr/bin/env python3
"""
Breadth Pulse data pipeline for India (NSE). Writes site/data/in.json with the same shape as us.json, so every page of
the site works on both markets. The calculations are the US ones (build_data.compute); this file supplies India's
stock list, symbols, rupee cut-offs, indexes, ETFs, index members and calendar.

  python build_india.py --out ../site/data/in.json

Free sources, no keys
  * Daily prices: Yahoo Finance (`.NS` symbols), with the newest sessions filled from NSE's own daily report, because
    Yahoo can take most of a day to post the last NSE close.
  * Stock list: pipeline/india_universe.csv (committed) plus any liquid new listing found in NSE's daily report.
  * Market caps, results dates, splits: NSE's daily report (PR zip). Index members: niftyindices.com.
  Every NSE file is optional: if NSE refuses the request, the build carries on with Yahoo and the last good copies.

Money in in.json: `dv` and `dv10` are in Rs crore a day, `cap` is in Rs thousand crore (RELIANCE is about 1,665).
"""
from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import re
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

import build_data as bd
import etfs
import extras
import members
import views

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache" / "india"
UNIVERSE = HERE / "india_universe.csv"
OUT = HERE.parent / "site" / "data" / "in.json"
SITE_THEMES = HERE.parent / "site" / "market.js"
CRORE = 1e7

# ---- India's settings for the shared calculations ----
bd.MIN_DOLLAR_VOL = 25 * CRORE      # Rs 25 crore a day, median of 50 sessions
bd.DV_UNIT, bd.CAP_UNIT = CRORE, 1e10
bd.GRADE_DV, bd.PLAN_DV = 100 * CRORE, 25 * CRORE
bd.PRICE_CACHE = CACHE / "prices.pkl.gz"
bd.YSYM = lambda t: t + ".NS"
members.LAST_GOOD = CACHE / "members.json"
views.TIERS = [("Mega cap", 1e12, np.inf), ("Large cap", 3e11, 1e12), ("Mid cap", 1e11, 3e11), ("Small cap", 0, 1e11)]


def watch_tickers() -> set[str]:
    """Names on the India theme lists (site/market.js, the THEMES_IN block). Unlike the US, they must still pass the liquidity cut."""
    try:
        txt = SITE_THEMES.read_text().split("THEMES_IN", 1)[1].split("END_THEMES_IN", 1)[0]
        return {t for grp in re.findall(r"t: '([^']+)'", txt) for t in grp.split()}
    except Exception:  # noqa: BLE001
        return set()


bd.watch_tickers = lambda: set()

# --------------------------------------------------------------------------
# NSE files
# --------------------------------------------------------------------------
NSE = "https://nsearchives.nseindia.com"
UA = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
KEEP_SESSIONS = 30        # results dates are announced up to about a month ahead


def _get(url: str, timeout: int = 20) -> bytes:
    import requests
    r = requests.get(url, headers=UA, timeout=timeout)
    r.raise_for_status()
    return r.content


def _num(s: pd.Series) -> pd.Series:
    return pd.to_numeric(s.astype(str).str.replace(",", "").str.strip(), errors="coerce")


def parse_pr(raw: bytes) -> dict:
    """One session from NSE's daily report: bars, shares outstanding, results dates, splits and bonuses, ETF symbols."""
    z = zipfile.ZipFile(io.BytesIO(raw))
    name = lambda p: next((n for n in z.namelist() if n.lower().startswith(p) and re.match(rf"{p}\d", n.lower())), None)  # noqa: E731
    read = lambda p: z.read(name(p)).decode("latin-1")  # noqa: E731
    out = {"bars": {}, "shares": {}, "bm": [], "split": [], "etf": [], "names": {}}
    p = pd.read_csv(io.StringIO(read("pd")), dtype=str)
    p.columns = p.columns.str.strip()
    for c in ("SERIES", "SYMBOL"):
        p[c] = p[c].fillna("").str.strip()
    p = p[p["SERIES"].isin(["EQ", "BE", "BZ"]) & (p["SYMBOL"] != "")]
    cols = {k: _num(p[c]) for k, c in (("o", "OPEN_PRICE"), ("h", "HIGH_PRICE"), ("l", "LOW_PRICE"), ("c", "CLOSE_PRICE"), ("v", "NET_TRDQTY"), ("x", "NET_TRDVAL"))}
    for i, (sym, ser) in enumerate(zip(p["SYMBOL"], p["SERIES"])):
        b = [float(cols[k].iloc[i]) for k in "ohlcvx"]
        if np.isfinite(b).all() and b[3] > 0 and (sym not in out["bars"] or ser == "EQ"):
            out["bars"][sym] = b + [ser]
    if name("mcap"):
        m = pd.read_csv(io.StringIO(read("mcap")), dtype=str)
        m.columns = m.columns.str.strip()
        for sym, ser, nm, n in zip(m["Symbol"].str.strip(), m["Series"].str.strip(), m["Security Name"].str.strip(), _num(m["Issue Size"])):
            if ser in ("EQ", "BE", "BZ") and n > 0:
                out["shares"][sym], out["names"][sym] = float(n), nm
    if name("bm"):
        for ln in read("bm").splitlines():
            g = re.search(r"\s(\S+)\s*:\s*(\d{2}-[A-Z]{3}-\d{4})\s*:\s*(.*)", ln)
            if g and re.search(r"financial results|quarterly results", g[3], re.I):
                out["bm"].append([g[1], dt.datetime.strptime(g[2].title(), "%d-%b-%Y").strftime("%Y-%m-%d")])
    if name("bc"):
        b = pd.read_csv(io.StringIO(read("bc")), dtype=str).fillna("")
        b.columns = b.columns.str.strip()
        for sym, ex, why in zip(b["SYMBOL"].str.strip(), b["EX_DT"].str.strip(), b["PURPOSE"]):
            if re.search(r"spl(i)?t|bonus|sub.?div|consolid|demerg|scheme", why, re.I):
                out["split"].append([sym, ex])
    if name("etf"):
        e = pd.read_csv(io.StringIO(read("etf")), dtype=str)
        e.columns = e.columns.str.strip()
        out["etf"] = sorted(e["SYMBOL"].dropna().str.strip()) if "SYMBOL" in e else []
    if len(out["bars"]) < 1000:
        raise ValueError(f"only {len(out['bars'])} bars")
    return out


def nse_sessions(n: int = KEEP_SESSIONS) -> dict[str, dict]:
    """{session date: parsed daily report}, oldest first. Each day is downloaded once and kept in the run cache."""
    f = CACHE / "sessions.json"
    try:
        have = json.loads(f.read_text())
    except (OSError, ValueError):
        have = {"days": {}, "none": []}
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
    today, want, d = now.date(), [], now.date()
    while len(want) < n + 12:
        want.append(d)
        d -= dt.timedelta(days=1)
    miss, got = 0, 0

    def one(day):
        try:
            return day, parse_pr(_get(f"{NSE}/archives/equities/bhavcopy/pr/PR{day:%d%m%y}.zip")), None
        except Exception as exc:  # noqa: BLE001
            return day, None, exc
    todo = [x for x in want if str(x) not in have["days"] and str(x) not in have["none"] and x.weekday() < 5 and not (x == today and now.hour < 16)]
    with ThreadPoolExecutor(4) as ex:
        for day, res, exc in ex.map(one, todo):
            if res:
                have["days"][str(day)] = res
                got += 1
            elif ("404" in str(exc) or isinstance(exc, zipfile.BadZipFile)) and (today - day).days > 2:
                have["none"].append(str(day))       # a holiday
            else:
                miss += 1
                err = exc
    days = dict(sorted(have["days"].items())[-n:])
    for k in list(days)[:-8]:                       # prices only matter for the newest sessions
        days[k] = {"bm": days[k]["bm"], "split": days[k]["split"]}
    have = {"days": days, "none": sorted(have["none"])[-40:]}
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(have, separators=(",", ":")))
    print(f"[nse] daily reports: {got} new, {len(days)} kept, newest {max(days, default='none')}" + (f"; {miss} failed, e.g. {err!r}"[:160] if miss else ""))
    return days


def nse_indices(days: list[str]) -> dict[str, dict[str, list[float]]]:
    """{date: {index name: [close, volume]}} from NSE's daily index file."""
    out = {}
    for d in days:
        try:
            t = pd.read_csv(io.BytesIO(_get(f"{NSE}/content/indices/ind_close_all_{dt.date.fromisoformat(d):%d%m%Y}.csv")), dtype=str)
            out[d] = {str(n).strip().lower(): [float(c), float(v) if v == v else 0.0] for n, c, v in zip(t["Index Name"], _num(t["Closing Index Value"]), _num(t["Volume"])) if c == c}
        except Exception as exc:  # noqa: BLE001
            print(f"[nse] index file {d}: {exc!r}"[:160])
    return out


def index_list(name: str) -> list[str]:
    """Members of an NSE index, newest list first, then the last one that loaded."""
    f = CACHE / "lists.json"
    try:
        good = json.loads(f.read_text())
    except (OSError, ValueError):
        good = {}
    for base in ("https://www.niftyindices.com/IndexConstituent/", NSE + "/content/indices/"):
        try:
            t = pd.read_csv(io.BytesIO(_get(base + name + ".csv")))
            t = [s.strip() for s in t["Symbol"].astype(str) if not s.startswith("DUMMY")]
            if len(t) >= 8:
                good[name] = t
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(json.dumps(good))
                return t
        except Exception as exc:  # noqa: BLE001
            print(f"[lists] {name}: {exc!r}"[:140])
    return good.get(name, [])


# --------------------------------------------------------------------------
# Stock list: sector and industry
# --------------------------------------------------------------------------
SEC = {"Technology": "Information Technology", "Healthcare": "Health Care", "Financial Services": "Financials",
       "Consumer Cyclical": "Consumer Discretionary", "Consumer Defensive": "Consumer Staples", "Basic Materials": "Materials"}
GROUPS = [  # (industry shown on the site, its sector, Yahoo industries that belong to it)
    ("Private banks", "Financials", "Banks—Regional|Banks—Diversified"),
    ("Lenders (NBFCs)", "Financials", "Credit Services|Financial Conglomerates"),
    ("Housing finance", "Financials", "Mortgage Finance"),
    ("Capital markets & asset managers", "Financials", "Asset Management|Capital Markets|Financial Data & Stock Exchanges"),
    ("Insurance", "Financials", "Insurance—Life|Insurance—Diversified|Insurance—Reinsurance|Insurance Brokers|Insurance—Property & Casualty"),
    ("Pharmaceuticals", "Health Care", "Drug Manufacturers—Specialty & Generic|Drug Manufacturers—General|Biotechnology"),
    ("Hospitals, diagnostics & devices", "Health Care", "Medical Care Facilities|Diagnostics & Research|Health Information Services|Medical Devices|Medical Instruments & Supplies|Healthcare Plans|Medical Distribution|Pharmaceutical Retailers"),
    ("Automakers & tractors", "Consumer Discretionary", "Auto Manufacturers|Farm & Heavy Construction Machinery"),
    ("Auto parts & tyres", "Consumer Discretionary", "Auto Parts"),
    ("Consumer durables", "Consumer Discretionary", "Furnishings, Fixtures & Appliances"),
    ("Jewellery & watches", "Consumer Discretionary", "Luxury Goods"),
    ("Textiles, apparel & footwear", "Consumer Discretionary", "Textile Manufacturing|Apparel Manufacturing|Footwear & Accessories"),
    ("Retail", "Consumer Discretionary", "Apparel Retail|Department Stores|Specialty Retail|Discount Stores|Auto & Truck Dealerships"),
    ("Hotels, travel & restaurants", "Consumer Discretionary", "Lodging|Restaurants|Travel Services|Resorts & Casinos|Leisure"),
    ("Internet platforms", "Consumer Discretionary", "Internet Retail|Internet Content & Information"),
    ("Food & beverages", "Consumer Staples", "Packaged Foods|Beverages—Wineries & Distilleries|Beverages—Brewers|Beverages—Non-Alcoholic|Farm Products|Food Distribution|Tobacco|Confectioners"),
    ("Household & personal products", "Consumer Staples", "Household & Personal Products"),
    ("IT services", "Information Technology", "Information Technology Services|Consulting Services"),
    ("Software & fintech", "Information Technology", "Software—Application|Software—Infrastructure"),
    ("Electronics manufacturing", "Information Technology", "Electronic Components|Consumer Electronics|Computer Hardware|Semiconductors|Semiconductor Equipment & Materials|Electronics & Computer Distribution|Scientific & Technical Instruments"),
    ("Telecom & networks", "Communication Services", "Telecom Services|Communication Equipment"),
    ("Media & entertainment", "Communication Services", "Entertainment|Broadcasting|Advertising Agencies|Electronic Gaming & Multimedia|Publishing"),
    ("Construction & engineering", "Industrials", "Engineering & Construction|Infrastructure Operations"),
    ("Industrial machinery", "Industrials", "Specialty Industrial Machinery|Tools & Accessories|Pollution & Treatment Controls|Waste Management|Industrial Distribution"),
    ("Metal products & forgings", "Industrials", "Metal Fabrication"),
    ("Electrical equipment & cables", "Industrials", "Electrical Equipment & Parts"),
    ("Solar equipment", "Industrials", "Solar"),
    ("Aerospace & defence", "Industrials", "Aerospace & Defense"),
    ("Railways", "Industrials", "Railroads"),
    ("Ports, shipping & logistics", "Industrials", "Marine Shipping|Integrated Freight & Logistics|Trucking|Airlines|Airports & Air Services"),
    ("Conglomerates", "Industrials", "Conglomerates"),
    ("Business services", "Industrials", "Specialty Business Services|Staffing & Employment Services|Rental & Leasing Services|Business Equipment & Supplies|Education & Training Services|Security & Protection Services"),
    ("Oil, gas & coal", "Energy", "Oil & Gas Refining & Marketing|Oil & Gas Equipment & Services|Oil & Gas E&P|Oil & Gas Integrated|Oil & Gas Midstream|Thermal Coal|Coking Coal|Oil & Gas Drilling"),
    ("Steel & iron ore", "Materials", "Steel"),
    ("Aluminium, copper, zinc & mining", "Materials", "Aluminum|Copper|Other Industrial Metals & Mining|Gold|Silver|Other Precious Metals & Mining"),
    ("Chemicals & paints", "Materials", "Specialty Chemicals|Chemicals"),
    ("Fertilisers & crop inputs", "Materials", "Agricultural Inputs"),
    ("Cement & building materials", "Materials", "Building Materials|Building Products & Equipment"),
    ("Packaging & paper", "Materials", "Packaging & Containers|Paper & Paper Products|Lumber & Wood Production"),
    ("Power producers & grid", "Utilities", "Utilities—Independent Power Producers|Utilities—Renewable|Utilities—Regulated Electric|Utilities—Diversified|Utilities—Regulated Water"),
    ("City gas", "Utilities", "Utilities—Regulated Gas"),
    ("Real estate", "Real Estate", "Real Estate—Development|Real Estate—Diversified|Real Estate Services|REIT—Office|REIT—Retail"),
]
BY_IND = {y: (g, s) for g, s, ys in GROUPS for y in ys.split("|")}
G_SEC = {g: s for g, s, _ in GROUPS} | {"State-owned (PSU) banks": "Financials"}
MOVE = {  # names whose Yahoo industry puts them in the wrong group
    "State-owned (PSU) banks": "SBIN BANKBARODA PNB CANBK UNIONBANK INDIANB BANKINDIA IOB UCOBANK CENTRALBK MAHABANK PSB",
    "Railways": "IRFC RVNL IRCON RITES RAILTEL IRCTC CONCOR JWL TITAGARH TEXRAIL KERNEX QUADFUTURE HBLENGINE",
    "Aerospace & defence": "ASTRAMICRO MTARTECH KRISHNADEF MIDHANI BEML PREMEXPLN SOLARINDS DYNAMATECH AZAD AXISCADES DCXINDIA PTCIL AVANTEL SWANCORP",
    "Capital markets & asset managers": "CAMS KFINTECH",
    "Lenders (NBFCs)": "JIOFIN", "IT services": "CYIENT LATENTVIEW REDINGTON IKS SAGILITY INDGN", "Internet platforms": "POLICYBZR URBANCO CARTRADE NAZARA AFFLE IXIGO",
    "Automakers & tractors": "ASHOKLEY", "Auto parts & tyres": "TIINDIA EXIDEIND ARE&M BHARATFORG", "Electronics manufacturing": "CPPLUS PGEL KRN AMBER",
    "Consumer durables": "BLUESTARCO HAVELLS LGEINDIA ATOMBERG VGUARD", "Industrial machinery": "THERMAX 3MINDIA ACE AJAXENGG", "Power producers & grid": "NAVA GMRP&UI ADANIENSOL",
    "Chemicals & paints": "SRF GODREJIND KAMAHOLD DCMSHRIRAM", "Aluminium, copper, zinc & mining": "NMDC LLOYDSME GMDCLTD GRAVITA SANDUMA KIOCL NSLNISP",
    "Steel & iron ore": "NSLNISP", "Jewellery & watches": "IGIL", "Retail": "LENSKART", "Oil, gas & coal": "GAIL", "Cement & building materials": "GRASIM",
    "Conglomerates": "ADANIENT", "Hospitals, diagnostics & devices": "SYNGENE SAILIFE", "Textiles, apparel & footwear": "RAYMONDLSL",
}
MOVED = {t: g for g, ts in MOVE.items() for t in ts.split()}


def classify(t: str, ysec: str | None, yind: str | None) -> tuple[str, str]:
    """(sector, industry) shown on the site."""
    if t in MOVED:
        return G_SEC[MOVED[t]], MOVED[t]
    g = BY_IND.get((yind or "").replace(" - ", "—"))
    return (g[1], g[0]) if g else (SEC.get(ysec or "", ysec or "Other"), yind or "Other")


def lookup(t: str) -> dict:
    """Name, sector and industry of a new listing from Yahoo's search."""
    import yfinance as yf
    try:
        q = next((x for x in yf.Search(t + ".NS", max_results=5, news_count=0).quotes if x.get("symbol") == t + ".NS"), {})
    except Exception:  # noqa: BLE001
        return {}
    if q.get("quoteType") != "EQUITY" or not q.get("industry"):
        return {}
    sec, ind = classify(t, q.get("sector"), q.get("industry"))
    return {"ticker": t, "name": clean_name(q.get("longname") or q.get("shortname") or t), "sector": sec, "industry": ind}


def clean_name(n: str) -> str:
    return re.sub(r"\s+(Limited|Ltd\.?|LTD)\s*$", "", str(n).strip()).strip() or str(n)


def load_universe(sess: dict) -> pd.DataFrame:
    uni = pd.read_csv(UNIVERSE, keep_default_na=False)
    uni["shares"] = pd.to_numeric(uni["shares"], errors="coerce")
    full = [s for s in sess.values() if s.get("bars")]
    if full:
        last, fnd = full[-1], CACHE / "new-names.json"
        etf = {t for s in full for t in s["etf"]}
        busy = {t for s in full[-5:] for t, b in s["bars"].items() if b[6] == "EQ" and b[5] >= 10 * CRORE} - etf - set(uni["ticker"])
        try:
            known = json.loads(fnd.read_text())
        except (OSError, ValueError):
            known = {}
        ask = sorted(t for t in busy if t not in known or (not known[t].get("ticker") and time.time() - known[t].get("at", 0) > 2 * 86400))
        with ThreadPoolExecutor(4) as ex:
            for t, r in zip(ask, ex.map(lookup, ask)):
                known[t] = r or {"at": time.time()}        # funds, trusts and names Yahoo lacks: ask again in two days
        fnd.parent.mkdir(parents=True, exist_ok=True)
        fnd.write_text(json.dumps(known))
        add = [known[t] for t in sorted(busy) if known.get(t, {}).get("ticker")]
        if add:
            print(f"[universe] {len(add)} liquid names added to the committed list: {', '.join(r['ticker'] for r in add[:30])}")
            uni = pd.concat([uni, pd.DataFrame(add)], ignore_index=True)
        # trade-for-trade names (BE, BZ) are under exchange restrictions: leave them out while they are
        tt = {t for t, b in last["bars"].items() if b[6] != "EQ"}
        gone = uni["ticker"].isin(tt | etf)
        if gone.any():
            print(f"[universe] left out, trade-for-trade: {', '.join(uni.loc[gone, 'ticker'])}"[:300])
            uni = uni[~gone].reset_index(drop=True)
        sh = uni["ticker"].map(last["shares"])
        uni["shares"] = sh.fillna(uni["shares"])
    print(f"[universe] {len(uni)} NSE stocks")
    return uni


def fill_from_nse(px: dict[str, pd.DataFrame], sess: dict, what: str = "stocks") -> dict[str, pd.DataFrame]:
    """Yahoo posts an NSE session late and with gaps: fill missing bars of the newest sessions from NSE's daily report.
    A name with a split or bonus going ex on or after that day is skipped, since its history is on the old scale."""
    days = [(pd.Timestamp(d), s) for d, s in sess.items() if s.get("bars")]
    split = {}
    for _, s in sess.items():
        for t, ex in s["split"]:
            split[t] = max(split.get(t, ""), ex)
    px = {f: px[f].copy() for f in bd.FIELDS}
    close = px["close"]
    added, odd = {}, []
    for d, s in days:
        if d <= close.index[-1] and d not in close.index:
            continue
        new = {f: {} for f in bd.FIELDS}
        for t in close.columns:
            b = s["bars"].get(t)
            if b is None or (d in close.index and pd.notna(close.at[d, t])):
                continue
            prev = close[t][close.index < d].dropna()
            if len(prev) and (abs(b[3] / prev.iloc[-1] - 1) > 0.25 or split.get(t, "") >= str(d.date()) and str(dt.date.today()) >= split[t]):
                odd.append(f"{t} {d.date()}")
                continue
            for f, v in zip(("open", "high", "low", "close", "volume"), b):
                new[f][t] = v
        if new["close"]:
            added[str(d.date())] = len(new["close"])
            row = {f: pd.DataFrame([new[f]], index=[d]) for f in bd.FIELDS}
            px = {f: px[f].combine_first(row[f]).sort_index()[list(close.columns)] for f in bd.FIELDS}
            close = px["close"]
    if added:
        print(f"[nse] filled {what} Yahoo lacks: {added}")
    if odd:
        print(f"[nse] not filled, price scale unclear (split, bonus or a move over 25%): {', '.join(odd[:20])}")
    return px


def listing_dates() -> dict[str, str]:
    f = CACHE / "listed.json"
    try:
        t = pd.read_csv(io.BytesIO(_get(NSE + "/content/equities/EQUITY_L.csv")), dtype=str)
        t.columns = t.columns.str.strip()
        out = {s.strip(): dt.datetime.strptime(d.strip().title(), "%d-%b-%Y").strftime("%Y-%m-%d") for s, d in zip(t["SYMBOL"], t["DATE OF LISTING"])}
        f.write_text(json.dumps(out))
        return out
    except Exception as exc:  # noqa: BLE001
        print(f"[nse] listing dates: {exc!r}"[:140])
    try:
        return json.loads(f.read_text())
    except (OSError, ValueError):
        return {}


def drop_short_history(px: dict, sess: dict) -> dict:
    """Yahoo has no or little history for some long-listed names (renamed or moved from the SME board). Left in, they would
    look like new listings. Keep a short history only when the stock really listed about when its prices start."""
    close = px["close"]
    n, listed = close.notna().sum(), listing_dates()
    bars = [(d, s["bars"]) for d, s in sess.items() if s.get("bars")]
    bad = []
    for t in n.index[(n > 0) & (n < 252)]:
        first = close[t].first_valid_index()
        if t in listed:
            late = (first - pd.Timestamp(listed[t])).days > 12
        else:
            late = bool(bars) and str(first.date()) == bars[0][0] and t in bars[0][1]
        if late:
            bad.append(t)
    if bad:
        print(f"[nse] {len(bad)} names left out, price history too short for their listing date: {', '.join(bad[:40])}")
    return {f: v.drop(columns=bad) for f, v in px.items()}


def adjust_demergers(px: dict) -> dict:
    """Yahoo does not adjust for demergers (Vedanta, 2026): the stock opens far below the last close and looks like a crash.
    Scale the older bars down when the open is 35%+ below the previous close, or exactly a third below (a 1-for-2 bonus),
    and say so in the log."""
    op, cl = px["open"], px["close"]
    gap = op / cl.ffill().shift(1) - 1
    px = {f: v.copy() for f, v in px.items()}
    hit = (gap < -0.35) | ((gap + 1 / 3).abs() < 0.003)
    for t in gap.columns[hit.any()]:
        for d in gap.index[hit[t]]:
            k = 1 + gap.at[d, t]
            print(f"[adjust] {t} {d.date()}: opened {100 * (k - 1):.0f}% lower, treated as a demerger or an unadjusted split")
            old = cl.index < d
            for f in ("open", "high", "low", "close"):
                px[f].loc[old, t] *= k
            px["volume"].loc[old, t] /= k
    return px


# --------------------------------------------------------------------------
# Indexes, market cards
# --------------------------------------------------------------------------
INDEXES = [  # (symbol on the site, Yahoo symbol, name, NSE index name)
    ("NIFTY", "^NSEI", "Nifty 50", "nifty 50"), ("BANKNIFTY", "^NSEBANK", "Nifty Bank", "nifty bank"),
    ("CNXIT", "^CNXIT", "Nifty IT", "nifty it"), ("NIFTYMIDCAP150", "NIFTYMIDCAP150.NS", "Nifty Midcap 150", "nifty midcap 150"),
    ("NIFTYSMLCAP250", "NIFTYSMLCAP250.NS", "Nifty Smallcap 250", "nifty smallcap 250"), ("CNX500", "^CRSLDX", "Nifty 500", "nifty 500"),
    ("NIFTY50EW", None, "Nifty 50 equal weight (today's members)", "nifty50 equal weight"),
    ("NIFTYBEES", "NIFTYBEES.NS", "Nifty 50 ETF (NIFTYBEES)", None), ("BANKBEES", "BANKBEES.NS", "Nifty Bank ETF (BANKBEES)", None),
    ("INDIAVIX", "^INDIAVIX", "India VIX volatility index", "india vix"),
    ("USDINR", "INR=X", "US dollar in rupees", None), ("GC=F", "GC=F", "Gold (US$)", None), ("BZ=F", "BZ=F", "Brent crude oil (US$)", None),
]
bd.INDEX_SYMBOLS = [(s, n) for s, _, n, _ in INDEXES]
bd.MARKET_CARDS = [("^INDIAVIX", "VIX", "India volatility index"), ("^NSEI", "NIFTY", "Nifty 50"), ("^NSEBANK", "BANK", "Nifty Bank"),
                   ("^CNXIT", "IT", "Nifty IT"), ("^BSESN", "SENSEX", "BSE Sensex"), ("INR=X", "USDINR", "US dollar in rupees"),
                   ("GC=F", "GOLD", "Gold futures (US$)"), ("SI=F", "SILVER", "Silver futures (US$)"), ("BZ=F", "BRENT", "Brent crude (US$)")]


def load_indices(period: str, px: dict, n50: list[str], sess: dict) -> dict[str, pd.DataFrame]:
    import yfinance as yf
    ys = [y for _, y, _, _ in INDEXES if y]
    df = yf.download(ys, period=period, interval="1d", auto_adjust=True, progress=False, threads=4)
    full = {d: s for d, s in sess.items() if s.get("bars")}
    daily = nse_indices(list(full)[-5:])
    days = px["close"].index
    out = {}
    for s, y, _, nse in INDEXES:
        if y and y in df["Close"]:
            f = pd.DataFrame({"close": df["Close"][y], "volume": df["Volume"][y]}).dropna(subset=["close"])
        elif s == "NIFTY50EW":
            cols = [t for t in n50 if t in px["close"]]
            r = px["close"][cols].pct_change(fill_method=None).mean(axis=1).fillna(0)
            f = pd.DataFrame({"close": 10000 * (1 + r).cumprod(), "volume": 0.0})
            nse = None                                    # built from the members, so it has every session already
        else:
            continue
        if nse:
            for d, row in daily.items():
                v = row.get(nse)
                if v and pd.Timestamp(d) not in f.index:
                    f.loc[pd.Timestamp(d)] = [v[0], v[1]]
        elif s in ("NIFTYBEES", "BANKBEES"):
            for d, ss in full.items():
                if s in ss["bars"] and pd.Timestamp(d) not in f.index:
                    f.loc[pd.Timestamp(d)] = [ss["bars"][s][3], ss["bars"][s][4]]
        f = f.sort_index()
        if s not in ("USDINR", "GC=F", "BZ=F"):           # a stray weekend or holiday row would shift every average
            f = f[f.index.isin(days)]
        if len(f) > 30:
            out[s] = f
    # Yahoo quotes Nifty volume in thousands, NSE in shares
    for s in ("NIFTY", "BANKNIFTY"):
        if s in out:
            v = out[s]["volume"]
            out[s]["volume"] = v.where(v > 50 * v.median(), v * 1000) if v.median() < 5e6 else v
    print("[indices] " + ", ".join(f"{s} {f.index[-1].date()}" for s, f in out.items()))
    return out


def market_cards(idx: dict) -> list[dict]:
    cards = bd.market_cards()
    for c in cards:                                       # same last close as the indexes page
        f = idx.get({"^INDIAVIX": "INDIAVIX", "^NSEI": "NIFTY", "^NSEBANK": "BANKNIFTY", "^CNXIT": "CNXIT"}.get(c["sym"], ""))
        if f is not None and str(f.index[-1].date()) > (c["at"] or ""):
            a, b = float(f["close"].iloc[-1]), float(f["close"].iloc[-2])
            c.update(last=round(a, 2), ch=round(a - b, 2), c1=round(100 * (a / b - 1), 2), at=str(f.index[-1].date()),
                     spark=[round(float(v), 2) for v in f["close"].tail(30)])
    return cards


# --------------------------------------------------------------------------
# ETFs. Holdings are the members of the index each fund tracks; weights are estimated from market cap.
# --------------------------------------------------------------------------
GROUP_OTHER = "Commodities, bonds & global"
ETFS = [
    ("Broad market", [("NIFTYBEES", "Nifty 50", "ind_nifty50list"), ("JUNIORBEES", "Nifty Next 50", "ind_niftynext50list"),
                      ("MIDCAPETF", "Nifty Midcap 150", "ind_niftymidcap150list"), ("HDFCSML250", "Nifty Smallcap 250", "ind_niftysmallcap250list"),
                      ("MONIFTY500", "Nifty 500", "ind_nifty500list")]),
    ("Banks & financials", [("BANKBEES", "Nifty Bank", "ind_niftybanklist"), ("PSUBNKBEES", "PSU banks", "ind_niftypsubanklist"),
                            ("PVTBANIETF", "Private banks", "ind_nifty_privatebanklist"), ("BFSI", "Financial services", "ind_niftyfinancelist"),
                            ("FINIETF", "Financials ex-banks", "ind_niftyfinancialservicesexbank_list"), ("MOCAPITAL", "Capital markets", "ind_niftycapitalmarkets_list")]),
    ("Sectors", [("ITBEES", "IT", "ind_niftyitlist"), ("PHARMABEES", "Pharma", "ind_niftypharmalist"), ("HEALTHIETF", "Healthcare", "ind_niftyhealthcarelist"),
                 ("AUTOBEES", "Autos", "ind_niftyautolist"), ("FMCGIETF", "Consumer staples (FMCG)", "ind_niftyfmcglist"), ("CONSUMBEES", "Consumption", "ind_niftyconsumptionlist"),
                 ("METALIETF", "Metals", "ind_niftymetallist"), ("OILIETF", "Oil & gas", "ind_niftyoilgaslist"), ("MOREALTY", "Real estate", "ind_niftyrealtylist"),
                 ("COMMOIETF", "Commodities", "ind_niftycommoditieslist")]),
    ("Capex & state-owned", [("MODEFENCE", "Defence", "ind_niftyindiadefence_list"), ("GROWWRAIL", "Railways (PSU)", "ind_niftyindiarailwayspsu_list"),
                             ("CPSEETF", "State-owned companies (CPSE)", "ind_niftycpselist"), ("INFRABEES", "Infrastructure", "ind_niftyinfralist"),
                             ("MAKEINDIA", "Manufacturing", "ind_niftyindiamanufacturing_list"), ("MOENERGY", "Energy & power", "ind_niftyenergylist")]),
    ("New themes & factors", [("EVINDIA", "Electric vehicles", "ind_niftyev_newageautomotive_list"), ("TNIDETF", "India digital", "ind_niftyindiadigital_list"),
                              ("ALPHA", "Nifty Alpha 50", "ind_nifty_Alpha_Index"), ("MOMENTUM", "Nifty 200 Momentum", "ind_nifty200momentum30_list")]),
    (GROUP_OTHER, [("GOLDBEES", "Gold", None), ("SILVERBEES", "Silver", None), ("LTGILTBEES", "Government bonds (8-13 years)", None),
                   ("MON100", "Nasdaq 100 (US)", None), ("MAFANG", "US mega-cap tech (FANG+)", None), ("HNGSNGBEES", "Hang Seng (Hong Kong)", None)]),
]
etfs.ETF_GROUPS = [(g, [(s, n) for s, n, _ in items]) for g, items in ETFS]
etfs.ALL = [(s, n, g) for g, items in etfs.ETF_GROUPS for s, n in items]
etfs.SKIP_THEME = ("Broad market", GROUP_OTHER)


def load_etfs(sess: dict) -> dict[str, pd.Series]:
    import yfinance as yf
    syms = [s for s, _, _ in etfs.ALL]
    raw = yf.download([s + ".NS" for s in syms], period="2y", interval="1d", auto_adjust=True, progress=False, threads=4)
    px = {f: raw[f.title()].rename(columns=lambda c: c[:-3]).reindex(columns=syms) for f in bd.FIELDS}
    px = {f: v.loc[px["close"].notna().sum(axis=1) > 5] for f, v in px.items()}
    px = fill_from_nse(px, sess, "funds")
    # a unit split Yahoo has not adjusted for shows up as a one-day crash: drop everything before it
    out = {}
    for s in syms:
        b = pd.DataFrame({"h": px["high"][s], "l": px["low"][s], "c": px["close"][s]}).dropna()
        jump = b["c"].pct_change().abs()
        bad = jump[jump > 0.3]
        if len(bad):
            print(f"[etfs] {s}: history before {bad.index[-1].date()} dropped (unadjusted split)")
            b = b.loc[bad.index[-1]:]
        if len(b) > 5:
            etfs.BARS[s], out[s] = b, b["c"]
    return out


def holdings(caps: dict[str, float]) -> dict:
    funds, src = {}, {}
    for _, items in ETFS:
        for s, _, lst in items:
            m = [t for t in index_list(lst) if caps.get(t)] if lst else []
            tot = sum(caps[t] for t in m)
            if m:
                funds[s] = sorted(([t, round(100 * caps[t] / tot, 2)] for t in m), key=lambda x: -x[1])[:200]
                src[s] = "index"
    print(f"[holdings] {len(funds)} funds from index lists")
    return {"funds": funds, "src": src}


# --------------------------------------------------------------------------
# Calendar, results dates, news
# --------------------------------------------------------------------------
# Update once a year. NSE holidays 2027: circular NSE/CMTR/78111 (also in site/market.js). RBI: rbi.org.in, MPC schedule for
# 2026-27 (2027-28 is announced around March). Statistics: mospi.gov.in advance release calendar.
HOLIDAYS = {"2027-01-26", "2027-03-10", "2027-03-22", "2027-03-26", "2027-04-14", "2027-04-15", "2027-04-19", "2027-05-17", "2027-06-16", "2027-10-29"}
CPI_WHY, GDP_WHY = "Retail inflation, released at 4:00 pm IST: drives what the RBI does with rates", "Economic growth, released at 4:00 pm IST"
EVENTS = [
    ("2027-01-07", "India GDP, first estimate for 2026-27", GDP_WHY, "Medium"), ("2027-01-12", "India CPI inflation", CPI_WHY, "High"),
    ("2027-01-28", "India industrial production (IIP)", "Factory, mining and power output", "Medium"),
    ("2027-02-01", "Union Budget (expected date)", "Tax and spending plans, 11:00 am IST while the market is open; one of the most volatile days of the year", "High"),
    ("2027-02-05", "RBI rate decision", "Repo rate decision at 10:00 am IST; moves banks, lenders, autos and real estate most", "High"),
    ("2027-02-12", "India CPI inflation", CPI_WHY, "High"), ("2027-02-26", "India GDP, October to December", GDP_WHY, "Medium"),
    ("2027-03-12", "India CPI inflation", CPI_WHY, "High"),
]


def expiries(days: int = 45) -> list[dict]:
    """NSE monthly derivatives expiry: the last Tuesday, or the trading day before when that is a holiday."""
    out, t = [], dt.date.today()
    for k in range(3):
        y, m = t.year + (t.month - 1 + k) // 12, (t.month - 1 + k) % 12 + 1
        d = (dt.date(y + m // 12, m % 12 + 1, 1)) - dt.timedelta(days=1)
        while d.weekday() != 1:
            d -= dt.timedelta(days=1)
        while str(d) in HOLIDAYS or d.weekday() > 4:
            d -= dt.timedelta(days=1)
        if t <= d <= t + dt.timedelta(days=days):
            out.append({"d": str(d), "ev": "Monthly futures & options expiry", "why": "Index and stock contracts settle at the close; expect heavier volume and sharper swings", "imp": "Medium"})
    return out


def econ(days: int = 45) -> list[dict]:
    a, z = str(dt.date.today()), str(dt.date.today() + dt.timedelta(days=days))
    if a > "2027-02-20":
        print("[extras] calendar: add the new RBI (2027-28) and MoSPI dates to EVENTS in build_india.py")
    mine = [{"d": d, "ev": e, "why": w, "imp": i} for d, e, w, i in EVENTS if a <= d <= z]
    fed = [{**e, "why": "Decision at 2:00 pm New York time, after the NSE close: the gap shows up at the next day's open", "imp": "Medium"}
           for e in extras.fomc_events(days) if "FOMC" in e["ev"]]
    return extras.merge_events(mine, expiries(days), fed)


def results(sess: dict, tickers: set[str], days: int = 30) -> list[dict]:
    """Confirmed results dates: board meetings companies have announced to NSE. The newest notice wins."""
    when, a = {}, str(dt.date.today())
    z = str(dt.date.today() + dt.timedelta(days=days))
    for _, s in sorted(sess.items()):
        for t, d in s["bm"]:
            if t in tickers and d >= a:
                when[t] = d
    return sorted(({"t": t, "d": d, "when": "", "eps": None} for t, d in when.items() if d <= z), key=lambda x: (x["d"], x["t"]))


FEEDS = [("Economic Times", "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms"), ("Mint", "https://www.livemint.com/rss/markets")]


def news(n: int = 12) -> list[dict] | None:
    import email.utils
    import html
    out = []
    for src, url in FEEDS:
        try:
            x = _get(url).decode("utf-8", "replace")
        except Exception as exc:  # noqa: BLE001
            print(f"[news] {src}: {exc!r}"[:140])
            continue
        for it in re.findall(r"<item>(.*?)</item>", x, re.S)[:20]:
            g = lambda k: html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", (re.search(rf"<{k}[^>]*>(.*?)</{k}>", it, re.S) or [0, ""])[1])).strip()  # noqa: E731,B023
            try:
                ts = email.utils.parsedate_to_datetime(g("pubDate")).astimezone(dt.timezone.utc)
            except Exception:  # noqa: BLE001
                continue
            if g("title") and g("link").startswith("https://"):
                out.append({"h": g("title")[:200], "src": src, "url": g("link"), "ts": ts.strftime("%Y-%m-%dT%H:%MZ")})
    return sorted(out, key=lambda r: r["ts"], reverse=True)[:n] or None


def fo_stocks() -> list[str]:
    """Stocks with futures and options: the only NSE names that can be held short overnight."""
    f = CACHE / "fo.json"
    try:
        t = [ln.split(",")[1].strip() for ln in _get(NSE + "/content/fo/fo_mktlots.csv").decode("latin-1").splitlines() if ln.count(",") > 2]
        t = [x for x in t if x and x.upper() != "SYMBOL"]
        if len(t) > 100:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(t))
            return t
    except Exception as exc:  # noqa: BLE001
        print(f"[fo] {exc!r}"[:140])
    try:
        return json.loads(f.read_text())
    except (OSError, ValueError):
        return []


# --------------------------------------------------------------------------
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", type=int, default=3)
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)

    sess = nse_sessions()
    uni = load_universe(sess)
    large = set(index_list("ind_niftylargemidcap250list"))
    if len(large) >= 200:       # NSE is one exchange, so the two McClellan oscillators split by size: N = large and mid caps, Q = the rest
        uni["exch"] = np.where(uni["ticker"].isin(large), "N", "Q")
    px = bd.load_prices_cached(uni["ticker"].tolist(), period=f"{a.years}y")
    px = adjust_demergers(drop_short_history(fill_from_nse(px, sess), sess))
    last = px["close"].ffill().iloc[-1]
    uni["cap"] = uni["shares"] * uni["ticker"].map(last)
    data = bd.compute(uni, px)
    if len(data["stocks"]) < 350:
        raise RuntimeError(f"only {len(data['stocks'])} stocks came back, so the last good file stays")
    if OUT.exists() and data["asOf"] < json.loads(OUT.read_text()).get("asOf", ""):
        raise RuntimeError(f"prices end {data['asOf']}, older than the data already on the site")

    n50 = index_list("ind_nifty50list")
    idx = load_indices(f"{a.years}y", px, n50, sess)
    data["indices"] = bd.index_snapshot(idx)
    data["mkts"] = extras.safe("market cards", market_cards, idx) or []
    for key, sym in (("spx", "NIFTY"), ("ndx", "NIFTYMIDCAP150"), ("rut", "NIFTYSMLCAP250"), ("vix", "INDIAVIX")):
        if sym in idx:
            ser = idx[sym]["close"]
            ser = ser.set_axis(ser.index.strftime("%Y-%m-%d"))
            for row in data["history"]:
                v = ser.get(row["d"])
                row[key] = round(float(v), 2) if v is not None and pd.notna(v) else None

    mem = {"spx": n50, "ndx": index_list("ind_niftymidcap150list"), "rut": index_list("ind_niftysmallcap250list")}
    mem = {k: v for k, v in mem.items() if v}
    data["bx"] = {k: members.index_counts(px, v) for k, v in mem.items()}
    data["bxSrc"] = {k: "NSE Indices member list" for k in mem}
    fo = set(fo_stocks())
    for st in data["stocks"]:
        ix = "".join(l for k, l in (("spx", "s"), ("ndx", "n"), ("rut", "r")) if st["t"] in mem.get(k, ()))
        if ix:
            st["ix"] = ix
        if st["t"] in fo:
            st["fo"] = 1

    caps = {t: float(c) for t, c in zip(uni["ticker"], uni["cap"]) if c == c}
    ecl = load_etfs(sess)
    spy = ecl.get("NIFTYBEES")
    data["etfs"] = etfs.etf_snapshot({**ecl, "SPY": spy} if spy is not None else ecl)
    base = next((x["r63"] for x in data["etfs"] if x["sym"] == "NIFTYBEES"), None)
    for x in data["etfs"]:
        x["vs"] = round(x["r63"] - base, 2) if x["r63"] is not None and base is not None else None
    data["etfHold"] = holdings(caps)
    data["etfThemes"] = extras.safe("etf themes", etfs.themes, ecl, px["close"], px["high"], data["etfHold"]["funds"]) or {}

    tick = {s["t"] for s in data["stocks"]}
    data["extras"] = {
        "dist": {s: extras.safe(f"distribution {s}", extras.distribution_days, idx.get(s)) for s in ("NIFTY", "BANKNIFTY")},
        "earnings": results(sess, tick) if sess else None,
        "econ": econ(), "news": extras.safe("news", news), "putcall": None,
        "sources": {"earnings": "board meetings announced to NSE", "econ": "RBI, MoSPI, NSE and Fed calendars", "news": "Economic Times and Mint"},
    }
    data.update({"market": "IN", "mode": "live", "source": "Yahoo Finance and NSE daily reports (delayed, unofficial)",
                 "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
    wt = watch_tickers()
    if wt:
        print(f"[themes] {len(wt)} names on the India theme lists; not in the data (too thin, or the symbol changed): {', '.join(sorted(wt - tick)) or 'none'}")
    bd.write_json(data, Path(a.out))


if __name__ == "__main__":
    main()
