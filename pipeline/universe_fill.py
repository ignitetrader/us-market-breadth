"""Keep the stock list complete when Nasdaq's screener is down.

The screener is the main source, but it can be unreachable for days. The fallback (the last good list) is
frozen: it never gains new listings (Anthropic, ticker ANT, went missing this way) and only ever loses names.
This module compares the list with the official symbol directory (nasdaqtrader.com, a different host), finds
liquid common stocks that are missing, and adds them with a market cap and industry from Yahoo. It also drops
exchange-traded funds, which are not stocks and distort the breadth counts.
"""
from __future__ import annotations

import json
import warnings
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd

CACHE = Path(__file__).resolve().parent / ".cache" / "universe-fill.json"
RULES = 2                      # raise when the rules below change, so an older scan is not reused
MAX_AGE_H = 20                 # look for missing names about once a day; between scans reuse the last result
DIR_URL = "https://www.nasdaqtrader.com/dynamic/SymDir/"
NOT_STOCK = r"Warrant|Preferred|^(?!.*(?:Common Units|American Depositary)).*\bUnits?\b|\bRights?\b|\bNotes? due\b|Debentures|Acquisition Corp|\bETNs?\b|\bFund\b|Municipal|Secured Lending"

# Yahoo industry -> the Nasdaq industry name used by the rest of the site, so new names join the right group
IND = {
    "Software—Application": "Computer Software: Prepackaged Software", "Software—Infrastructure": "Computer Software: Prepackaged Software",
    "Information Technology Services": "EDP Services", "Internet Content & Information": "Computer Software: Programming Data Processing",
    "Computer Hardware": "Computer Manufacturing", "Communication Equipment": "Telecommunications Equipment",
    "Semiconductors": "Semiconductors", "Semiconductor Equipment & Materials": "Semiconductors", "Electronic Components": "Electronic Components",
    "Solar": "Semiconductors", "Electrical Equipment & Parts": "Electrical Products", "Biotechnology": "Biotechnology: Pharmaceutical Preparations",
    "Drug Manufacturers—General": "Biotechnology: Pharmaceutical Preparations", "Drug Manufacturers—Specialty & Generic": "Biotechnology: Pharmaceutical Preparations",
    "Medical Devices": "Medical/Dental Instruments", "Medical Instruments & Supplies": "Medical/Dental Instruments",
    "Medical Care Facilities": "Hospital/Nursing Management", "Health Information Services": "Misc Health and Biotechnology Services",
    "Diagnostics & Research": "Biotechnology: In Vitro & In Vivo Diagnostic Substances", "Healthcare Plans": "Accident &Health Insurance",
    "Banks—Regional": "Major Banks", "Banks—Diversified": "Major Banks", "Asset Management": "Investment Managers",
    "Capital Markets": "Investment Bankers/Brokers/Service", "Credit Services": "Finance: Consumer Services", "Mortgage Finance": "Finance: Consumer Services",
    "Insurance—Property & Casualty": "Property-Casualty Insurers", "Insurance—Life": "Life Insurance", "Insurance Brokers": "Specialty Insurers",
    "Aerospace & Defense": "Aerospace", "Specialty Industrial Machinery": "Industrial Machinery/Components", "Auto Parts": "Auto Parts:O.E.M.",
    "Auto Manufacturers": "Auto Manufacturing", "Restaurants": "Restaurants", "Packaged Foods": "Packaged Foods", "Travel Services": "Transportation Services",
    "Beverages—Wineries & Distilleries": "Beverages (Production/Distribution)", "Beverages—Non-Alcoholic": "Beverages (Production/Distribution)",
    "Department Stores": "Department/Specialty Retail Stores", "Apparel Manufacturing": "Apparel", "Leisure": "Recreational Games/Products/Toys",
    "Entertainment": "Services-Misc. Amusement & Recreation", "Furnishings, Fixtures & Appliances": "Home Furnishings", "Publishing": "Newspapers/Magazines",
    "Advertising Agencies": "Advertising", "Specialty Business Services": "Business Services", "Education & Training Services": "Other Consumer Services",
    "Rental & Leasing Services": "Rental/Leasing Companies", "Pollution & Treatment Controls": "Pollution Control Equipment",
    "Oil & Gas Midstream": "Oil/Gas Transmission", "Oil & Gas E&P": "Oil & Gas Production", "Oil & Gas Equipment & Services": "Oilfield Services/Equipment",
    "Gold": "Precious Metals", "Silver": "Precious Metals", "Other Industrial Metals & Mining": "Metal Mining", "Specialty Chemicals": "Specialty Chemicals",
    "Packaging & Containers": "Containers/Packaging", "Building Materials": "Building Materials",
    "Utilities—Regulated Electric": "Electric Utilities: Central", "Utilities—Renewable": "Power Generation",
    "Utilities—Independent Power Producers": "Power Generation", "Utilities—Regulated Water": "Water Supply", "Utilities—Regulated Gas": "Natural Gas Distribution",
}

# Yahoo sector -> the sector names used by the rest of the site (only for industries the list doesn't have yet)
SEC = {"Technology": "Information Technology", "Healthcare": "Health Care", "Financial Services": "Financials",
       "Consumer Cyclical": "Consumer Discretionary", "Consumer Defensive": "Consumer Staples", "Basic Materials": "Materials"}
FIX = {"VYLR": ("Consumer Staples", "Farming/Seeds/Milling")}   # Yahoo still calls this one a shell company


def directory() -> tuple[dict[str, tuple[str, str]], set[str]]:
    """({ticker: (name, Q or N)} for common stocks, {ETF tickers}) from the official symbol directory."""
    import requests
    stocks, funds = {}, set()
    for f, test, etf, ex in (("nasdaqlisted.txt", 3, 6, "Q"), ("otherlisted.txt", 6, 4, "N")):
        r = requests.get(DIR_URL + f, timeout=60, headers={"User-Agent": "Mozilla/5.0"})
        txt, code, n0 = r.text, r.status_code, len(stocks)
        for ln in txt.splitlines()[1:]:
            r = ln.split("|")
            if len(r) < 8 or r[test] != "N":
                continue
            t = r[0].strip().replace("/", ".")
            if r[etf] == "Y":
                funds.add(t)
            elif not re.search(NOT_STOCK, r[1], re.I) and not re.search(r"[$^ ]", t):
                stocks[t] = (r[1], ex)
        # check each file: with one refused, half the market would look "not listed" and never be added
        if len(stocks) - n0 < 1500:
            raise ValueError(f"symbol directory: {f} gave only {len(stocks) - n0} stocks (HTTP {code})")
    return stocks, funds


def clean_name(n: str) -> str:
    return re.sub(r"\s*(-\s*)?((Class [A-C] )?(Common (Stock|Shares|Units)|Ordinary Shares)|American Depositary Shares).*$", "", n).strip(" -,") or n


def _facts(t: str) -> dict:
    import yfinance as yf
    y, out = t.replace(".", "-"), {}
    try:
        q = next((x for x in yf.Search(y, max_results=5, news_count=0).quotes if x.get("symbol") == y), {})
        out.update(sector=q.get("sector"), industry=q.get("industry"))
    except Exception:  # noqa: BLE001
        pass
    try:
        warnings.simplefilter("ignore", DeprecationWarning)      # fast_info: no login needed, unlike info
        out["cap"] = float(yf.Ticker(y).fast_info["marketCap"] or 0)
    except Exception:  # noqa: BLE001
        pass
    return out


def scan(stocks: dict, have: set[str], watch: set[str], min_cap: float, min_dv: float, load) -> list[dict]:
    """Liquid common stocks above min_cap that the list lacks. Watch-list tickers are kept whatever their size."""
    cand = sorted(t for t in stocks if t not in have)
    px = load(cand, period="1mo", batch=300)
    dv = (px["close"] * px["volume"]).median()
    last = px["close"].ffill().iloc[-1]
    pick = [t for t in dv.index if t in watch or (dv[t] >= 0.7 * min_dv and last[t] >= 3)]     # a month's median runs under or over the 50-day one: the build applies the exact cut
    with ThreadPoolExecutor(4) as ex:
        facts = dict(zip(pick, ex.map(_facts, pick)))
    rows = []
    for t in pick:
        f = facts[t]
        if t not in watch and (f.get("cap") or 0) < min_cap:
            continue
        ind = f.get("industry") or "Other"
        rows.append({"ticker": t, "name": clean_name(stocks[t][0]), "sector": f.get("sector") or "Other",
                     "industry": IND.get(ind, ind), "cap": f.get("cap") or 0.0, "exch": stocks[t][1]})
    return rows


def fill(uni: pd.DataFrame, watch: set[str], min_cap: float, min_dv: float, load) -> pd.DataFrame:
    try:
        stocks, funds = directory()
    except Exception as exc:  # noqa: BLE001
        print(f"[fill] {exc}; reusing the last scan"[:300])
        stocks, funds = None, set()
    etf = uni["ticker"].isin(funds)
    if etf.any():
        print(f"[fill] removed {int(etf.sum())} funds from the stock list: {', '.join(uni.loc[etf, 'ticker'])}")
        uni = uni[~etf]
    have, rows = set(uni["ticker"]), None
    try:
        c = json.loads(CACHE.read_text())
        if stocks is None or c.get("rules") == RULES and (time.time() - c["at"]) / 3600 < MAX_AGE_H and not (watch & set(stocks)) - have - {r["ticker"] for r in c["rows"]}:
            rows = c["rows"]
    except Exception:  # noqa: BLE001
        pass
    if rows is None and stocks is None:
        rows = []
    if rows is None:
        rows = scan(stocks, have, watch, min_cap, min_dv, load)
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps({"at": time.time(), "rules": RULES, "rows": rows}))
    add = [r for r in rows if r["ticker"] not in have]
    if add:
        print(f"[fill] added {len(add)} liquid stocks missing from the list: {', '.join(r['ticker'] for r in sorted(add, key=lambda r: -r['cap'])[:25])}{' …' if len(add) > 25 else ''}")
        by_ind = uni.groupby("industry")["sector"].agg(lambda x: x.mode().iat[0]).to_dict()
        for r in add:       # same sector as the stocks already in that industry
            r["sector"], r["industry"] = FIX.get(r["ticker"], (by_ind.get(r["industry"]) or SEC.get(r["sector"], r["sector"]), r["industry"]))
        uni = pd.concat([uni, pd.DataFrame(add)], ignore_index=True)
    return uni.drop_duplicates("ticker").reset_index(drop=True)
