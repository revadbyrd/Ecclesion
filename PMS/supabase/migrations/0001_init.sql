-- PMS schema, built on Bishop's QUIT Priority system.
-- Code = Quadrant letter + Urgency digit + Importance digit + Effort(Time) digit, e.g. B312.
-- Reference spec: PMS/docs/priority-management-coding/SKILL.md (and scripts/pmc.py).
-- Only urgency is automatic; it is computed in the view tasks_ranked, never stored.

create table projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  color       text,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Days that do not count as business days (Mon-Fri are counted by default).
create table holidays (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day     date not null,
  name    text,
  primary key (user_id, day)
);

create table tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id       uuid references projects(id) on delete set null,
  title            text not null check (length(trim(title)) > 0),
  notes            text,
  -- Q: A Scheduled Work, B To-Do-List Item, C Futuristic Item, D Pending (waiting on someone)
  quadrant         char(1) not null check (quadrant in ('A','B','C','D')),
  -- I: 1 Money Maker/Superior, 2 Goal Related, 3 Relationship Building/Marketing, 4 Work Enhancement
  importance       smallint not null check (importance between 1 and 4),
  -- T: 1 Quick, 2 Standard, 3 Lengthy, 4 Labor Intensive
  effort           smallint not null check (effort between 1 and 4),
  due_date         date,
  -- "Stop everything, do it now": urgency 1 unless overdue.
  pinned           boolean not null default false,
  -- U when there is no due date and not pinned (default 4).
  manual_urgency   smallint not null default 4 check (manual_urgency between 0 and 4),
  completed_on     date,
  -- Urgency frozen at completion so a finished task keeps its code.
  final_urgency    smallint check (final_urgency between 0 and 4),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index tasks_user_idx on tasks (user_id, completed_on, due_date);
create index tasks_project_idx on tasks (project_id);

create table time_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id    uuid references tasks(id) on delete cascade,
  title      text,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_blocks_user_start_idx on time_blocks (user_id, starts_at);

-- "Today" in Bishop's time zone (Dallas), not the server's.
create function quit_today() returns date language sql stable as $$
  select (now() at time zone 'America/Chicago')::date
$$;

-- Business days after d_from up to and including d_to (0 if d_to <= d_from).
create function quit_business_days(d_from date, d_to date, uid uuid) returns integer
language sql stable as $$
  select case when d_to <= d_from then 0 else (
    select count(*)::int
    from generate_series(d_from + 1, d_to, interval '1 day') g(d)
    where extract(isodow from g.d) < 6
      and not exists (select 1 from holidays h where h.user_id = uid and h.day = g.d::date)
  ) end
$$;

-- Urgency digit. Order of rules matches pmc.py:
-- completed -> frozen; overdue -> 0 (beats pin); pinned -> 1; dated -> by business days; else manual.
create function quit_urgency(
  due date, pinned boolean, manual smallint, completed date, final smallint, uid uuid,
  today date default quit_today()
) returns smallint language plpgsql stable as $$
declare n integer;
begin
  if completed is not null then return coalesce(final, manual); end if;
  if due is not null and due < today then return 0; end if;
  if pinned then return 1; end if;
  if due is null then return manual; end if;
  n := quit_business_days(today, due, uid);
  if n <= 0 then return 1; end if;
  if n <= 2 then return 2; end if;
  if n <= 7 then return 3; end if;
  return 4;
end $$;

-- On completion: stamp the date (if the app did not) and freeze urgency. Reopening clears both.
create function tasks_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.completed_on is not null and old.completed_on is null then
    new.final_urgency := quit_urgency(old.due_date, old.pinned, old.manual_urgency, null, null, old.user_id);
  elsif new.completed_on is null then
    new.final_urgency := null;
  end if;
  return new;
end $$;
create trigger tasks_touch_trg before update on tasks
  for each row execute function tasks_touch();

-- The list Bishop works from. Sort by is_done, then code (plain text order).
-- Completed tasks stay for 7 business days after completion, then drop out (purge_completed deletes them).
create view tasks_ranked with (security_invoker = true) as
select t.*,
       u.urgency,
       t.quadrant || u.urgency::text || t.importance::text || t.effort::text as code,
       (t.completed_on is not null) as is_done,
       case when t.completed_on is null and t.due_date is not null
            then quit_business_days(quit_today(), t.due_date, t.user_id) end as business_days_left
from tasks t
cross join lateral (
  select quit_urgency(t.due_date, t.pinned, t.manual_urgency, t.completed_on, t.final_urgency, t.user_id) as urgency
) u
where t.completed_on is null
   or quit_business_days(t.completed_on, quit_today(), t.user_id) < 7;

-- Delete completed tasks past the 7-business-day window (call from the app or a scheduled job).
create function purge_completed() returns integer language plpgsql security invoker as $$
declare n integer;
begin
  delete from tasks
   where user_id = auth.uid()
     and completed_on is not null
     and quit_business_days(completed_on, quit_today(), user_id) >= 7;
  get diagnostics n = row_count;
  return n;
end $$;

-- Row Level Security: users see and change only their own rows.
alter table projects    enable row level security;
alter table holidays    enable row level security;
alter table tasks       enable row level security;
alter table time_blocks enable row level security;

create policy "own projects"    on projects    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own holidays"    on holidays    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own tasks"       on tasks       for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own time blocks" on time_blocks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
