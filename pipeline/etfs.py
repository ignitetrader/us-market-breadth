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
                                     ("TLT", "20+ year Treasuries"), ("IBIT", "Bitcoin")]),
]
ALL = [(s, n, g) for g, items in ETF_GROUPS for s, n in items]


def load_etfs_yahoo() -> dict[str, pd.Series]:
    import yfinance as yf
    df = yf.download([s for s, _, _ in ALL], period="2y", interval="1d", auto_adjust=True, progress=False)["Close"]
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
            "a20": bool(last > c.tail(20).mean()), "a50": bool(last > c.tail(50).mean()),
            "a200": bool(last > c.tail(200).mean()) if len(c) >= 200 else None,
            "spark": [round(float(v), 2) for v in c.tail(126)],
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
