"""Before a deploy: if the live site holds a newer copy of the other market's data, keep that copy.
Market-hours data is deployed but not committed, so the copy in the repo can be older than the live one.
Usage: python pipeline/keep_newer.py us.json status.json     (standard library only; any failure keeps the repo's copy)"""
import json, os, pathlib, sys, time, urllib.request

owner, _, repo = os.environ.get("GITHUB_REPOSITORY", "ignitetrader/us-market-breadth").partition("/")
DATA = pathlib.Path(__file__).resolve().parent.parent / "site/data"
stamp = lambda j: j.get("generatedAt") or j.get("at") or ""

for name in sys.argv[1:]:
    f = DATA / name
    try:
        raw = urllib.request.urlopen(f"https://{owner}.github.io/{repo}/data/{name}?t={time.time()}", timeout=30).read()
        live = stamp(json.loads(raw))
        mine = stamp(json.loads(f.read_text())) if f.exists() else ""
        if live > mine:
            f.write_bytes(raw)
        print(f"[keep] {name}: {'live copy' if live > mine else 'repo copy'} (live {live or '-'}, repo {mine or '-'})")
    except Exception as e:
        print(f"[keep] {name}: repo copy ({e})")
