# PMS — Priority Management System

A priority (time) management system: capture tasks, rank them by urgency and
importance (Eisenhower matrix), and schedule focused time blocks.

| Part | Folder | Stack |
|------|--------|-------|
| Database + auth | `supabase/` | Supabase (PostgreSQL, Row Level Security) |
| Website | `web/` | Vite + React + TypeScript |
| Mobile app | `mobile/` | Expo (React Native) + TypeScript |

## The QUIT Priority system
Every task has a four-character code, e.g. `B312`. Sorting codes ascending gives the order to work.
**Q**uadrant · **U**rgency · **I**mportance · **T**ime (effort).

| Char | Plane | Values |
|---|---|---|
| 1 | Quadrant (letter) | **A** Scheduled Work · **B** To-Do-List Item · **C** Futuristic Item · **D** Pending |
| 2 | Urgency | **0** Overdue · **1** Preeminent · **2** Very Urgent · **3** Urgent · **4** Not Urgent |
| 3 | Importance | **1** Money Maker/Superior · **2** Goal Related · **3** Relationship Building/Marketing · **4** Work Enhancement |
| 4 | Effort (Time) | **1** Quick · **2** Standard · **3** Lengthy · **4** Labor Intensive |

- **Urgency is automatic**, computed from business days (Mon–Fri, minus holidays you list) between today (Dallas time) and the due date:
  past due = 0; due today or "Stop everything" = 1; 1–2 days = 2; 3–7 days = 3; more than 7 = 4. Overdue beats "Stop everything".
- The other three characters change only when you change them.
- Completed tasks keep their code, sort to the bottom, and are removed 7 business days after the completion date.
- The full rules are in `docs/priority-management-coding/SKILL.md`; `scripts/pmc.py` there is the reference implementation.
  The SQL (`quit_urgency`, view `tasks_ranked`) is tested against it in `supabase/tests/`.

## Setup
1. Create a Supabase project (supabase.com).
2. Run `supabase/migrations/0001_init.sql` in the Supabase SQL editor (or `supabase db push` with the CLI).
3. Copy the project URL and the **anon** key into `web/.env` and `mobile/.env` (see each `.env.example`).
   Never commit the `service_role` key.
4. Web: `cd web && npm install && npm run dev`
5. Mobile: `cd mobile && npm install && npx expo start`

## Tests
`supabase/tests/compare_urgency.py` checks the SQL urgency against `pmc.py`; `supabase/tests/view_test.sql` checks the
ranked list, completion freezing and the 7-business-day cleanup. Both need a Postgres with `0001_init.sql` applied
(the tests stub Supabase's `auth` schema if you run them outside Supabase).

See `docs/ROADMAP.md` for planned work.
