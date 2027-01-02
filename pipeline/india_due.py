"""Says whether the India data needs a rebuild now: prints "due=1" or "due=0" (used by update-india.yml).
GitHub's own timer runs late or not at all, so the workflow is started often and this decides if there is work.
Usage: python pipeline/india_due.py <event name>     (standard library only)"""
import datetime as dt, json, sys

OPEN, CLOSE, OFFICIAL = dt.time(3, 45), dt.time(10, 10), dt.time(11, 30)     # UTC: 9:15 AM, 3:40 PM and 5:00 PM in India


def due(event: str, now: dt.datetime, built: dt.datetime) -> bool:
    if event == "workflow_dispatch":
        return True
    if now.weekday() < 5 and OPEN <= now.time() < CLOSE:
        return event == "schedule"                                           # market hours: refresh on the timer only
    for t in (OFFICIAL, CLOSE):                                              # once after the close, once more with NSE's own report
        d = now.date()
        while d.weekday() > 4 or dt.datetime.combine(d, t, dt.timezone.utc) > now:
            d -= dt.timedelta(days=1)
        if built < dt.datetime.combine(d, t, dt.timezone.utc):
            return True
    return False


if __name__ == "__main__":
    try:
        built = dt.datetime.fromisoformat(json.load(open("site/data/in.json"))["generatedAt"].replace("Z", "+00:00"))
    except (OSError, ValueError, KeyError):
        built = dt.datetime(2000, 1, 1, tzinfo=dt.timezone.utc)
    print(f"due={int(due(sys.argv[1], dt.datetime.now(dt.timezone.utc), built))}")
