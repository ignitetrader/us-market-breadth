#!/usr/bin/env python3
"""
Weekly watchlist: a frozen long list and short list for one trading week.

Every Sunday the data job refreshes the whole market and this script then picks the names to work from
Monday to Friday. The site's Decision workflow uses only these names until the next Sunday.

  python weekly.py            # build the list if this trading week does not have one yet
  python weekly.py --force    # rebuild it now

A list belongs to the Monday it starts on. On Sunday that is the next day; on any other day it is the
Monday of the current week, so a Sunday run that GitHub skipped is made up by the first run after it.

To qualify (the same trend rules as a Buy or Short setup on the site, minus the entry pattern):
  both    trades $20M+ a day and moves 1.5%+ a day (ADR), which drops names pinned by a takeover offer
  long    RS 70+, above the 50-day and a rising 200-day, industry group in the stronger half
  short   RS 40 or lower, below the 50-day and a falling 200-day, industry group in the weaker half
Qualifiers are then scored 0 to 100 (see score()) and the best 50 a side kept, at most 6 from one group.
Every liquid mega cap that qualifies ($200B+, $1B+ a day) is added on top, because the workflow hunts there first.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parent.parent / "site" / "data"
SIZE, PER_GROUP = 50, 6
MIN_DV, MIN_ADR = 20, 1.5
MEGA_CAP, MEGA_DV = 200, 1000            # $B market value, $M traded a day
ET = ZoneInfo("America/New_York")


def week_of(day: dt.date) -> dt.date:
    """Monday of the trading week a list made on `day` is for (Sunday looks ahead)."""
    return day + dt.timedelta(days=1) if day.weekday() == 6 else day - dt.timedelta(days=day.weekday())


def price_fit(s: dict, short: bool) -> float:
    """1 = at its 10 and 20-day averages, falling to 0 at 4 average daily ranges past them in the trend direction,
    or 2 on the wrong side. A name far from its averages is unlikely to offer an entry within the week."""
    p = s.get("pl") or {}
    if not p.get("m10") or not p.get("m20"):
        return 0.0
    x = (s["px"] / ((p["m10"] + p["m20"]) / 2) - 1) * 100 / s["adr"]
    x = -x if short else x
    return max(0.0, 1 - (x / 4 if x > 0 else -x / 2))


def score(s: dict, short: bool, rank: int, n: int) -> float:
    """40% relative strength, 25% industry group rank, 20% price near its averages, 15% near the 52-week high (long)
    or far below it (short)."""
    rs = (100 - s["rs"]) / 99 if short else s["rs"] / 99
    grp = (rank - 1) / max(1, n - 1) if short else (n - rank) / max(1, n - 1)
    d52 = min(1.0, (s.get("d52") or 0) / 50) if short else max(0.0, 1 - (s.get("d52") or 0) / 25)
    return round(100 * (0.40 * rs + 0.25 * grp + 0.20 * price_fit(s, short) + 0.15 * d52), 1)


def pick(data: dict, short: bool) -> tuple[list[dict], list[str]]:
    """(names on the list, tickers that qualified but did not make it), best first."""
    groups = data["rotation"]["groups"]
    n, rank = len(groups), {g["g"]: g["rank"] for g in groups}
    rows = []
    for s in data["stocks"]:
        if s.get("rs") is None or (s.get("dv") or 0) < MIN_DV or (s.get("adr") or 0) < MIN_ADR:
            continue
        r = rank.get(s["ind"], (n + 1) // 2)              # unranked small groups count as middling, as on the site
        if short:
            ok = s["rs"] <= 40 and not s["a50"] and not s["a200"] and s.get("u200") is False and r > n / 2
        else:
            ok = s["rs"] >= 70 and s["a50"] and s["a200"] and s.get("u200") is not False and r <= n / 2
        if ok:
            rows.append({"t": s["t"], "px": s["px"], "rs": s["rs"], "ind": s["ind"], "gr": r, "sc": score(s, short, r, n),
                         "co": re.sub(r"\s*(Series|Class) [A-Z]$", "", s["n"]), "dv": s["dv"], "mega": (s.get("cap") or 0) >= MEGA_CAP and s["dv"] >= MEGA_DV})
    best = {}                                              # two share classes of one company: keep the busier one
    for x in rows:
        if x["co"] not in best or x["dv"] > best[x["co"]]["dv"]:
            best[x["co"]] = x
    out, rest, per, kept = [], [], {}, 0
    for x in sorted(best.values(), key=lambda x: (-x["sc"], x["t"])):
        fits = kept < SIZE and per.get(x["ind"], 0) < PER_GROUP
        if fits:
            per[x["ind"]] = per.get(x["ind"], 0) + 1
            kept += 1
        if fits or x["mega"]:
            out.append({k: x[k] for k in ("t", "px", "rs", "ind", "gr", "sc")})
        else:
            rest.append(x["t"])
    return out, rest


def review(prev: dict, data: dict) -> dict:
    """How last week's list did, from the price it was frozen at to now, next to SPY."""
    px = {s["t"]: s["px"] for s in data["stocks"]}

    def side(rows):
        r = [100 * (px[x["t"]] / x["px"] - 1) for x in rows if px.get(x["t"]) and x["px"]]
        return {"avg": round(sum(r) / len(r), 2), "up": sum(v > 0 for v in r), "n": len(r)} if r else None

    spy = spy_of(data)
    return {"week": prev["week"], "from": prev["asOf"], "to": data["asOf"], "long": side(prev["long"]), "short": side(prev["short"]),
            "spy": round(100 * (spy / prev["spy"] - 1), 2) if spy and prev.get("spy") else None}


def spy_of(data: dict) -> float | None:
    return next((i["last"] for i in data.get("indices", []) if i["sym"] == "SPY"), None)


def build(data: dict, prev: dict | None, week: dt.date, now: dt.datetime) -> dict:
    out = {"week": str(week), "asOf": data["asOf"], "made": now.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "mode": data.get("mode"), "spy": spy_of(data), "scanned": len(data["stocks"])}
    older = prev if prev and prev["week"] < str(week) else None
    for k, short in (("long", False), ("short", True)):
        rows, rest = pick(data, short)
        was = {x["t"] for x in older[k]} if older else set()
        for x in rows:
            if older and x["t"] not in was:
                x["new"] = True
        out[k] = rows
        out[k + "More"] = rest
        out[k + "Out"] = sorted(was - {x["t"] for x in rows})
    # a rebuild inside the same week keeps the review of the week before
    out["last"] = review(older, data) if older else (prev or {}).get("last")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DATA / "us.json"))
    ap.add_argument("--out", default=str(DATA / "weekly.json"))
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    now, out = dt.datetime.now(ET), Path(a.out)
    week = week_of(now.date())
    prev = json.loads(out.read_text()) if out.exists() else None
    if prev and prev["week"] >= str(week) and not a.force:
        print(f"[weekly] list for the week of {prev['week']} is in place")
        return
    data = json.loads(Path(a.data).read_text())
    if data.get("mode") != "live":
        print("[weekly] no live data, list not changed")
        return
    res = build(data, prev, week, now)
    if not res["long"] and not res["short"]:
        raise SystemExit("[weekly] nothing qualified: check the data file")
    out.write_text(json.dumps(res, separators=(",", ":")))
    print(f"[weekly] week of {week} from {data['asOf']} prices: {len(res['long'])} longs, {len(res['short'])} shorts")


if __name__ == "__main__":
    main()
