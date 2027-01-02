"""Checks the published data: fresh, complete, consistent with itself, and equal to prices fetched separately.
Usage: python audit/data.py [base url or local site folder] [in]     (standard library only; "in" checks the India data)"""
import concurrent.futures as cf, csv, datetime as dt, io, json, math, random, re, sys, time, urllib.request, urllib.parse
from zoneinfo import ZoneInfo
IN = "in" in sys.argv[1:]; ARGS = [a for a in sys.argv[1:] if a != "in"]
BASE = (ARGS[0] if ARGS else "https://ignitetrader.github.io/us-market-breadth").rstrip("/")
NY = ZoneInfo("Asia/Kolkata" if IN else "America/New_York"); now = dt.datetime.now(NY); bad = []; note = []

def get(u, tries=3):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read()
        except Exception as e:
            if i == tries - 1: raise
            time.sleep(1 + i)
def load(n): return json.loads(get(f"{BASE}/data/{n}?t={time.time()}") if BASE.startswith("http") else open(f"{BASE}/data/{n}").read())
def yahoo(s, rng="1y"):
    r = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(s)}?range={rng}&interval=1d"))["chart"]["result"][0]
    q = r["indicators"]["quote"][0]; adj = r["indicators"].get("adjclose", [{}])[0].get("adjclose") or q["close"]
    return [(str(dt.datetime.fromtimestamp(t, dt.timezone.utc if s.endswith("-USD") else NY).date()), c, a) for t, c, a in zip(r["timestamp"], q["close"], adj) if c is not None]

def nse(path, name, close):                                   # one of NSE's daily files as {name: close}, or None when there is none for that day
    try: rows = list(csv.DictReader(io.StringIO(get(f"https://nsearchives.nseindia.com/{path}", 2).decode("utf-8", "ignore")), skipinitialspace=True))
    except Exception: return None
    return {r[name].strip(): float(r[close]) for r in rows if (r.get(close) or "-").strip() not in ("", "-") and r.get("SERIES", "EQ").strip() in ("EQ", "BE", "BZ")} if rows and name in rows[0] else None
IDX = {"NIFTY": "^NSEI", "BANKNIFTY": "^NSEBANK", "CNXIT": "^CNXIT", "INDIAVIX": "^INDIAVIX", "CNX500": "^CRSLDX", "USDINR": "INR=X"}
NSEIDX = {"NIFTY": "Nifty 50", "BANKNIFTY": "Nifty Bank", "CNXIT": "Nifty IT", "INDIAVIX": "India VIX", "CNX500": "Nifty 500", "NIFTYMIDCAP150": "Nifty Midcap 150", "NIFTYSMLCAP250": "Nifty Smallcap 250"}
WORLD = ("USDINR", "GC=F", "BZ=F", "SI=F", "INR=X")             # rupee and commodities keep other hours

d = load("in.json" if IN else "us.json"); S = d["stocks"]; by = {s["t"]: s for s in S}
# 1. Fresh: the newest finished session, taken from the S&P 500 itself so holidays are right
spx = yahoo("^NSEI" if IN else "^GSPC"); done = [x for x in spx if x[0] < str(now.date()) or now.hour >= 18]; last = done[-1][0]
if IN:                                                         # Yahoo can be a day late for India: NSE's own index file settles it
    for k in range(5):
        day = now.date() - dt.timedelta(days=k)
        if str(day) > last and nse(f"content/indices/ind_close_all_{day:%d%m%Y}.csv", "Index Name", "Closing Index Value"): last = str(day); break
if d["asOf"] < last: bad.append(f"Data is from {d['asOf']}, but the last finished session is {last}")
if d.get("mode") != "live": bad.append(f"Site shows {d.get('mode')} data")
if d["history"][-1]["d"] != d["asOf"]: bad.append(f"Breadth history ends {d['history'][-1]['d']}, not {d['asOf']}")
for x in d["indices"] + d["mkts"]:
    e = x.get("at") or x["dates"][-1]
    lag = 5 if x["sym"] == "^KS11" or IN and x["sym"] in WORLD else 0       # Korea has its own holidays
    if e < str(dt.date.fromisoformat(d["asOf"]) - dt.timedelta(days=lag)): bad.append(f"{x['name']} is behind: {e}")
try:
    st = load("status-in.json" if IN else "status.json")
    if not st.get("ok"): bad.append(f"Last data build failed: {st.get('msg')}")
except Exception as e: note.append(f"status.json not readable: {e}")
# 2. Broken numbers and duplicates
def walk(v, p=""):
    if isinstance(v, float) and not math.isfinite(v): bad.append(f"Not a number at {p}")
    elif isinstance(v, dict): [walk(x, f"{p}.{k}") for k, x in v.items()]
    elif isinstance(v, list): [walk(x, f"{p}[{i}]") for i, x in enumerate(v)]
walk(d)
if len(by) != len(S): bad.append(f"{len(S) - len(by)} tickers listed twice")
for s in S:
    m = [k for k in ("n", "sec", "ind", "px", "c1", "dv") if s.get(k) in (None, "")]
    if m: bad.append(f"{s['t']} has no {', '.join(m)}")
    if s["px"] <= 0: bad.append(f"{s['t']} price {s['px']}")
    if abs(s.get("c1") or 0) > 40: note.append(f"{s['t']} moved {s['c1']}% in a day: confirm it is real, not a split")
# 3. Universe
if len(S) < (400 if IN else 1700): bad.append(f"Only {len(S)} stocks")
h = d["history"]
if len(h) > 2 and abs(h[-1]["n"] - h[-2]["n"]) > 40: bad.append(f"Stock count jumped {h[-2]['n']} to {h[-1]['n']}")
for k, n in ((("spx", 49), ("ndx", 145), ("rut", 240)) if IN else (("spx", 495), ("ndx", 98), ("rut", 1800))):
    if d["bx"][k]["n"] < n: bad.append(f"{k}: only {d['bx'][k]['n']} members have prices")
    if d["bx"][k]["adv"] + d["bx"][k]["dec"] > d["bx"][k]["n"]: bad.append(f"{k}: advancers + decliners exceed members")
# 4. Recount breadth from the stock rows
adv, dec = sum((s["c1"] or 0) > 0 for s in S), sum((s["c1"] or 0) < 0 for s in S)
if abs(adv - h[-1]["adv"]) > 15 or abs(dec - h[-1]["dec"]) > 15: bad.append(f"Advancers/decliners {h[-1]['adv']}/{h[-1]['dec']}, recount {adv}/{dec}")
for k in ("p20", "p50", "p200", "score"):
    if not 0 <= h[-1][k] <= 100: bad.append(f"{k} out of range: {h[-1][k]}")
# 5. Prices against a separate Yahoo request: the biggest names, the indexes, ETFs and a random sample
random.seed(str(now.date()))
big = [s["t"] for s in sorted(S, key=lambda s: -s["dv"])[:40]]; rest = [s["t"] for s in S if s["t"] not in big]
want = [(t, by[t]["px"], by[t].get("r20")) for t in big + random.sample(rest, 60)]
want += [(x["sym"], x["last"], x.get("r20")) for x in d["indices"] + d["etfs"]]
if IN:
    day = dt.date.fromisoformat(d["asOf"])
    BH = nse(f"products/content/sec_bhavdata_full_{day:%d%m%Y}.csv", "SYMBOL", "CLOSE_PRICE"); IC = nse(f"content/indices/ind_close_all_{day:%d%m%Y}.csv", "Index Name", "Closing Index Value")
    if not BH: note.append(f"NSE has not published its price file for {day} yet, so prices are checked against Yahoo only")
    want = [w for w in want if w[0] != "NIFTY50EW"]              # worked out from the members, nobody publishes it
    for t, px, _ in want + [(s["t"], s["px"], 0) for s in S]:     # every price against NSE's own file
        v = (IC or {}).get(NSEIDX[t]) if t in NSEIDX else (BH or {}).get(t)
        if v and abs(px / v - 1) > .006: bad.append(f"{t} shows {px}, NSE says {v} for {day}")
        elif BH and not v and t not in WORLD: note.append(f"{t} is not in NSE's file for {day}")
    bad[:] = list(dict.fromkeys(bad))
    want = [w for w in want if w[0] not in ("NIFTYMIDCAP150", "NIFTYSMLCAP250")]
def check(a):
    t, px, r20 = a
    try: q = [x for x in yahoo((IDX.get(t) or (t if "=" in t else t + ".NS")) if IN else t.replace(".", "-") if t[0] != "^" else t, "3mo") if x[0] <= d["asOf"]]
    except Exception as e: return ("note", f"{t}: no separate price ({e})")
    if t.endswith("-USD"): return None                        # trades all night, so two requests never match
    if IN and t in WORLD: return None
    if IN and BH and q and q[-1][0] != d["asOf"]: return None    # Yahoo is late, and NSE's file was checked above
    if not q or q[-1][0] != d["asOf"]: return ("note", f"{t}: Yahoo's own last price is {q[-1][0] if q else 'missing'}")
    if abs(px / q[-1][1] - 1) > .006: return ("bad", f"{t} shows {px}, Yahoo says {q[-1][1]:.2f} for {d['asOf']}")
    if r20 is not None and len(q) > 21:
        r = min(((v / q[-21][i] - 1) * 100 for i, v in ((1, q[-1][1]), (2, q[-1][2]))), key=lambda r: abs(r - r20))
        if abs(r - r20) > 1: return ("bad", f"{t} 20-day return shows {r20}%, recomputed {r:.2f}%")
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(check, want):
        if r: (bad if r[0] == "bad" else note).append(r[1])
# 6. Calendar and news
X = d["extras"]; today = str(now.date())
for k in ("earnings", "econ", "news"):
    if not X.get(k): bad.append(f"No {k}")
early = [e["t"] for e in X.get("earnings") or [] if e["t"] in ("JPM", "WFC", "C", "BAC", "USB", "STT") and e["when"] == "after close"]
if early: bad.append(f"Banks that report before the open are marked after close: {', '.join(early)}")
if X.get("news") and max(n["ts"] for n in X["news"])[:10] < str(now.date() - dt.timedelta(days=4)): bad.append("News is more than 4 days old")
if X.get("econ") and max(e["d"] for e in X["econ"]) < today: bad.append("Economic calendar has no future events")
old = [e for e in X.get("earnings") or [] if e["d"] < d["asOf"]]
if old: bad.append(f"{len(old)} past earnings dates still listed")
print(f"{len(bad)} data issues ({len(S)} stocks, {len(want)} prices checked, as of {d['asOf']}, built {d['generatedAt']})")
for b in bad[:60]: print("-", b)
for n in note[:40]: print("  note:", n)
