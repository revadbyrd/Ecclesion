-- Permissions for the Supabase API roles. Row Level Security (0001) decides WHICH rows a user sees;
-- these grants decide whether the signed-in role may touch the tables and views at all.
-- Safe to run more than once.

grant usage on schema public to authenticated;

-- Read-only reference data.
grant select on codes, task_filter_statuses to authenticated;

-- The user's own data (RLS limits every query to their rows).
grant select, insert, update, delete on projects, tasks, holidays, time_blocks to authenticated;

-- Ranked lists the apps read.
grant select on projects_ranked, tasks_ranked to authenticated;

grant execute on function purge_closed() to authenticated;

-- Signed-out visitors (anon) get nothing.
revoke all on codes, task_filter_statuses, projects, tasks, holidays, time_blocks,
              projects_ranked, tasks_ranked from anon;
revoke execute on function purge_closed() from anon;
