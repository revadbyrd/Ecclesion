#!/usr/bin/env python3
"""Check SQL quit_urgency() against the reference pmc.py for many today/due pairs.
Usage: compare_urgency.py "<psql command>"  (psql must reach a DB with 0001_init.sql applied)"""
import subprocess, sys, uuid
from datetime import date, timedelta
sys.path.insert(0, __file__.rsplit("/", 3)[0] + "/docs/priority-management-coding/scripts")
import pmc

psql = sys.argv[1].split()
def run(sql):
    r = subprocess.run(psql + ["-At", "-v", "ON_ERROR_STOP=1", "-c", sql], capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout.strip().splitlines()

uid = str(uuid.uuid4())
run(f"insert into auth.users values ('{uid}')")
HOL = {date(2026, 12, 25), date(2027, 1, 1)}
for h in HOL: run(f"insert into holidays(user_id, day) values ('{uid}', '{h}')")

bad = total = 0
for with_hol in (False, True):
    hs = frozenset(HOL) if with_hol else frozenset()
    for t in range(0, 21):                      # 3 weeks of "today" values incl. weekends
        today = date(2026, 12, 14) + timedelta(days=t)
        for off in range(-9, 25):
            due = today + timedelta(days=off)
            for pinned in (False, True):
                exp = pmc.urgency(due, today, hs)
                if off >= 0 and pinned: exp = 1
                # holidays are per-user rows; disable them by using a second user without any
                u = uid if with_hol else str(uuid.uuid4())
                got = int(run(
                    f"select quit_urgency('{due}', {str(pinned).lower()}, 4::smallint, null, null, '{u}', '{today}')")[0])
                total += 1
                if got != exp:
                    bad += 1
                    if bad <= 15: print(f"MISMATCH today={today} due={due} pinned={pinned} hol={with_hol}: sql={got} py={exp}")
print(f"{total} cases, {bad} mismatches")
sys.exit(1 if bad else 0)
