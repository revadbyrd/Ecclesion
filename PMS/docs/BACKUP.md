# Backups (free Supabase plan, manual)

The free Supabase plan does **not** back up your database automatically
([Supabase](https://supabase.com/kb/faqs/platform/free-plan-backups)). The paid Pro plan does: daily, kept 7 days
([Supabase](https://supabase.com/docs/guides/platform/backups)). Until then, a person makes the copies.

**What is already safe:** the tables, rules and codes are the files in `supabase/migrations/` (in GitHub).
Only the **data** needs backing up: projects, tasks, holidays, time blocks, people and activity.

## Every week (about 5 minutes) — Friday afternoon suggested

**A. Full copy of everything (the owner does this)**
1. Browser: Supabase website, open the project, **Table Editor** (left menu).
2. For each table `projects`, `tasks`, `holidays`, `time_blocks`, `profiles`, `activity`: open it and use its **Export** option to download a CSV file.
   (Menu names are from memory; the option is in the table's toolbar.)
3. File Explorer: put the six files in a folder named with the date, for example `Ecclesion backup 2026-12-18`.
4. Copy that folder somewhere other than the computer you work on (an external drive or a private cloud folder).

**B. A personal copy (anyone, from the website)**
1. Sign in to Ecclesion Priorities, click the **?** button, then **Download a backup copy of my data**.
2. It saves `ecclesion-backup-YYYY-MM-DD.json` with everything that person can see. Keep it private.

## Keep
Keep the last 4 weekly copies and one a month. Delete older ones.

## What these copies do and do not protect
- **Protect against:** deleted or changed projects and tasks, a bad edit, a mistaken project delete.
- **Do not protect well against:** losing the whole Supabase project. People's sign-in accounts live in a part of Supabase these exports do not include, so a rebuild means re-adding people, and the data would then need its `user_id` values matched to the new accounts. A full database dump with the Supabase command-line tool (`supabase db dump`, which needs Docker) is the safer copy for that case; ask before relying on this.
- **Private by design:** the files contain private work. Never put them in the GitHub repository (it is public), a shared folder or an email.

## Restoring deleted rows (project still exists)
1. Open the dated CSV for the table in Table Editor's **Import data** option, or ask Claude to prepare the rows as SQL.
2. Restore `projects` before `tasks` (every task belongs to a project).
3. Test on a copy first when possible.

## Later options
- **Pro plan** ($25/month at last check): automatic daily backups, 7 days, restore from **Database, Backups**.
- **Automatic weekly dump** with a GitHub Action, as described by
  [Supabase](https://supabase.com/docs/guides/deployment/ci/backups). **Only in a separate PRIVATE repository** with the database
  connection string stored as an Actions secret. Never in this public repository: artifacts or commits there would expose everyone's data.
