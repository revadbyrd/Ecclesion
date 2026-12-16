#!/usr/bin/env bash
# Usage: run.sh "<psql connection args>"   e.g.  run.sh "-h /tmp -p 5439 -U postgres -d t"
# Applies stub_auth.sql + the migration to an EMPTY database, then runs the tests.
set -euo pipefail
cd "$(dirname "$0")"
P="psql $1 -v ON_ERROR_STOP=1 -q"
$P -f stub_auth.sql
$P -f ../migrations/0001_init.sql
$P -f view_test.sql 2>&1 | grep -E "NOTICE|ERROR|ASSERT" || true
python3 -I compare_urgency.py "psql $1"
