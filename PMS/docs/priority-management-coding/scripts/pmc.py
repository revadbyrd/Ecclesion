#!/usr/bin/env python3
"""Priority Management Code helper (urgency 0 = overdue): urgency from business days, code building, CSV refresh/sort."""
import argparse, csv, sys
from datetime import date, timedelta

def parse_date(s):
    return date.fromisoformat(s.strip())

def business_days_until(today, due, holidays=frozenset()):
    """Business days after `today` up to and including `due`. <=0 if due is today or past."""
    if due <= today:
        return 0
    n, d = 0, today
    while d < due:
        d += timedelta(days=1)
        if d.weekday() < 5 and d not in holidays:
            n += 1
    return n

def urgency(due, today=None, holidays=frozenset()):
    today = today or date.today()
    if due < today: return 0   # overdue and not completed
    n = business_days_until(today, due, holidays)
    if n <= 0: return 1
    if n <= 2: return 2
    if n <= 7: return 3
    return 4

def build(q, u, i, e):
    assert q in "ABCD" and all(x in "1234" for x in (str(u), str(i), str(e))), "invalid digit"
    return f"{q}{u}{i}{e}"

def hol(s):
    return frozenset(parse_date(x) for x in s.split(",")) if s else frozenset()

RETAIN_DAYS = 7  # completed tasks leave the list this many business days after completion

def refresh_rows(rows, today, holidays):
    """Recompute urgency. Completed tasks keep their code, stay at the bottom, and are
    dropped RETAIN_DAYS business days after the completion date in the `done` column."""
    yes = ("y", "yes", "true", "1")
    kept = []
    for r in rows:
        code = r["code"].strip().upper()
        done = r.get("done", "").strip()
        if done:
            try:
                n = business_days_until(parse_date(done), today, holidays)
            except ValueError:
                n = None
                if done.lower() not in yes: raise
            if n is not None and n >= RETAIN_DAYS:
                print(f"removed (completed {done}): {r.get('task','')}", file=sys.stderr)
                continue
            if n is None:
                print(f"no completion date, cannot age out: {r.get('task','')}", file=sys.stderr)
            r["code"], r["changed_from"], r["_done"] = code, "", True
            kept.append(r); continue
        if len(code) != 4:
            kept.append(r); continue
        old = code
        pinned = r.get("pin", "").strip().lower() in yes
        if r.get("due", "").strip() and parse_date(r["due"]) < today:
            code = code[0] + "0" + code[2:]            # overdue beats a pin
        elif pinned:
            code = code[0] + "1" + code[2:]
        elif r.get("due", "").strip():
            code = code[0] + str(urgency(parse_date(r["due"]), today, holidays)) + code[2:]
        r["code"] = code
        r["changed_from"] = old if old != code else ""
        kept.append(r)
    return kept

def main():
    p = argparse.ArgumentParser()
    sp = p.add_subparsers(dest="cmd", required=True)
    for name in ("urgency", "code", "refresh", "sort"):
        s = sp.add_parser(name)
        s.add_argument("--today"); s.add_argument("--holidays", default="")
        if name in ("urgency", "code"): s.add_argument("--due", required=True)
        if name == "urgency": s.add_argument("--verbose", action="store_true", help="also print the business-day count")
        if name == "code":
            for a in ("quadrant", "importance", "effort"): s.add_argument("--" + a, required=True)
        if name in ("refresh", "sort"):
            s.add_argument("file"); s.add_argument("--out")
    a = p.parse_args()
    today = parse_date(a.today) if a.today else date.today()
    h = hol(a.holidays)
    if a.cmd == "urgency":
        u = urgency(parse_date(a.due), today, h)
        print(f"{u} business_days={business_days_until(today, parse_date(a.due), h)}" if a.verbose else u)
    elif a.cmd == "code":
        print(build(a.quadrant.upper(), urgency(parse_date(a.due), today, h), a.importance, a.effort))
    else:
        with open(a.file, newline="") as f: rows = list(csv.DictReader(f))
        rows = refresh_rows(rows, today, h)
        if a.cmd == "sort": rows.sort(key=lambda r: (r.get("_done", False), r["code"]))  # completed last
        fields = [k for k in (rows[0].keys() if rows else []) if k != "_done"]
        w = csv.DictWriter(open(a.out, "w", newline="") if a.out else sys.stdout, fieldnames=fields, extrasaction="ignore")
        w.writeheader(); w.writerows(rows)

if __name__ == "__main__":
    main()
