# PMS — Priority Management System

A priority (time) management system: capture tasks, rank them by urgency and
importance (Eisenhower matrix), and schedule focused time blocks.

| Part | Folder | Stack |
|------|--------|-------|
| Database + auth | `supabase/` | Supabase (PostgreSQL, Row Level Security) |
| Website | `web/` | Vite + React + TypeScript |
| Mobile app | `mobile/` | Expo (React Native) + TypeScript |

## Core concepts
- **Task** — something to do, flagged `urgent` and/or `important`, with optional due date and time estimate.
- **Quadrant** (computed in the database): 1 Do now (urgent+important), 2 Schedule (important), 3 Delegate (urgent), 4 Eliminate (neither).
- **Project** — optional grouping for tasks.
- **Time block** — a scheduled slot of time, optionally tied to a task.

## Setup
1. Create a Supabase project (supabase.com).
2. Run `supabase/migrations/0001_init.sql` in the Supabase SQL editor (or `supabase db push` with the CLI).
3. Copy the project URL and the **anon** key into `web/.env` and `mobile/.env` (see each `.env.example`).
   Never commit the `service_role` key.
4. Web: `cd web && npm install && npm run dev`
5. Mobile: `cd mobile && npm install && npx expo start`

See `docs/ROADMAP.md` for planned work.
