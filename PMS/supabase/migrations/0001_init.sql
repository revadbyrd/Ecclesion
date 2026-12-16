-- PMS schema, built on Bishop's QUIT Priority system.
-- QUIT code = Quadrant letter + Urgency digit + Importance digit + Effort(Time) digit, e.g. B312.
-- Projects and tasks each have their own QUIT code, due date and status code.
-- Reference spec: PMS/docs/priority-management-coding/SKILL.md (and scripts/pmc.py).
-- Urgency is the only automatic digit; it is computed in the views, never stored.

-- ---------------------------------------------------------------------------
-- Code tables (CodeType / Code / Caption), read-only for app users.
-- ---------------------------------------------------------------------------
create table codes (
  code_type text     not null,
  code      text     not null check (code = trim(code) and length(code) > 0),
  caption   text     not null,
  sort      smallint not null default 0,
  primary key (code_type, code)
);

insert into codes (code_type, code, caption, sort) values
  ('PMS.PriorityImportance','1','Requested By Superior/Money Maker',1),
  ('PMS.PriorityImportance','2','Goal Related',2),
  ('PMS.PriorityImportance','3','Customer Related',3),
  ('PMS.PriorityImportance','4','Work Enhancement',4),
  ('PMS.PriorityQuadrant','A','Scheduled',1),
  ('PMS.PriorityQuadrant','B','To Do List',2),
  ('PMS.PriorityQuadrant','C','Futuristic',3),
  ('PMS.PriorityQuadrant','D','Pending',4),
  ('PMS.PriorityTime','1','Quick Task',1),
  ('PMS.PriorityTime','2','Standard Effort',2),
  ('PMS.PriorityTime','3','Lengthy Task',3),
  ('PMS.PriorityTime','4','Labor Intensive',4),
  -- 0 is not in Bishop's code list; it comes from the QUIT skill (past due, not done). Computed, never chosen.
  ('PMS.PriorityUrgency','0','Overdue',0),
  ('PMS.PriorityUrgency','1','Preeminent',1),
  ('PMS.PriorityUrgency','2','Very Urgent',2),
  ('PMS.PriorityUrgency','3','Standard',3),
  ('PMS.PriorityUrgency','4','Not Urgent',4),
  ('PMS.ProjectStatus','CMP','Completed',1),
  ('PMS.ProjectStatus','CNC','Cancelled',2),
  ('PMS.ProjectStatus','FTR','Future',3),
  ('PMS.ProjectStatus','INP','In Progress',4),
  ('PMS.ProjectStatus','ONG','Ongoing',5),
  ('PMS.ProjectStatus','PND','Pending/On Hold',6),
  ('PMS.TaskFilter','ALL','All Tasks',1),
  ('PMS.TaskFilter','CLS','Closed Tasks',2),
  ('PMS.TaskFilter','FLU','Followup Tasks',3),
  ('PMS.TaskFilter','INC','Incomplete Tasks',4),
  ('PMS.TaskFilter','PND','Pending Tasks',5),
  ('PMS.TaskFilter','QUE','Queued Tasks',6),
  ('PMS.TaskStatus','1IP','In Progress',1),
  ('PMS.TaskStatus','1VR','Verifying',2),
  ('PMS.TaskStatus','2FU','Follow-Up',3),
  ('PMS.TaskStatus','2IQ','In Queue',4),
  ('PMS.TaskStatus','2RD','Redirect',5),
  ('PMS.TaskStatus','3ON','Ongoing',6),
  ('PMS.TaskStatus','3OS','Staff Ongoing',7),
  ('PMS.TaskStatus','4AR','Awaiting Response',8),
  ('PMS.TaskStatus','4DG','Delegated',9),
  ('PMS.TaskStatus','4HD','Pending/On Hold',10),
  ('PMS.TaskStatus','4RV','Awaiting Review',11),
  ('PMS.TaskStatus','4UR','Update Requested',12),
  ('PMS.TaskStatus','5CL','Cancelled',13),
  ('PMS.TaskStatus','5CP','Completed',14),
  ('PMS.TaskStatus','6RN','Renegotiate Deadline',15);

-- Which task statuses each TaskFilter shows. These groupings are my reading of the
-- captions, not something Bishop specified: edit the rows to change a filter.
create table task_filter_statuses (
  filter_type text not null generated always as ('PMS.TaskFilter') stored,
  filter_code text not null,
  status_type text not null generated always as ('PMS.TaskStatus') stored,
  status      text not null,
  primary key (filter_code, status),
  foreign key (filter_type, filter_code) references codes (code_type, code),
  foreign key (status_type, status)      references codes (code_type, code)
);

insert into task_filter_statuses (filter_code, status)
select 'ALL', code from codes where code_type = 'PMS.TaskStatus'
union all select 'INC', code from codes where code_type = 'PMS.TaskStatus' and code not in ('5CL','5CP')
union all select 'CLS', code from codes where code_type = 'PMS.TaskStatus' and code in ('5CL','5CP')
union all select 'PND', code from codes where code_type = 'PMS.TaskStatus' and code in ('4AR','4DG','4HD','4RV','4UR')
union all select 'FLU', '2FU'
union all select 'QUE', '2IQ';

-- Closed = finished with: Completed or Cancelled (project or task).
create function pms_is_closed(status text) returns boolean language sql immutable as $$
  select status in ('CMP','CNC','5CL','5CP')
$$;

-- ---------------------------------------------------------------------------
-- Projects: the overall category. Own QUIT code, due date and project status.
-- ---------------------------------------------------------------------------
create table projects (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name           text not null check (length(trim(name)) > 0),
  notes          text,
  color          text,
  quadrant       char(1)  not null check (quadrant in ('A','B','C','D')),
  importance     smallint not null check (importance between 1 and 4),
  effort         smallint not null check (effort between 1 and 4),
  due_date       date,
  pinned         boolean  not null default false,         -- "Stop everything, do it now": urgency 1 unless overdue
  manual_urgency smallint not null default 4 check (manual_urgency between 0 and 4), -- used only with no due date and not pinned
  status_type    text     not null generated always as ('PMS.ProjectStatus') stored,
  status         char(3)  not null default 'INP',
  closed_on      date,                                     -- set by trigger when status becomes CMP/CNC
  final_urgency  smallint check (final_urgency between 0 and 4), -- urgency frozen at close
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (status_type, status) references codes (code_type, code)
);
create index projects_user_idx on projects (user_id, closed_on, due_date);

-- ---------------------------------------------------------------------------
-- Tasks: step-by-step activities inside one project. Own QUIT code, due date,
-- estimated completion date and task status.
-- ---------------------------------------------------------------------------
create table tasks (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id            uuid not null references projects(id) on delete cascade,
  title                 text not null check (length(trim(title)) > 0),
  notes                 text,
  quadrant              char(1)  not null check (quadrant in ('A','B','C','D')),
  importance            smallint not null check (importance between 1 and 4),
  effort                smallint not null check (effort between 1 and 4),
  due_date              date,
  est_completion_date   date,                              -- forecast of when the work will actually finish
  pinned                boolean  not null default false,
  manual_urgency        smallint not null default 4 check (manual_urgency between 0 and 4),
  status_type           text     not null generated always as ('PMS.TaskStatus') stored,
  status                char(3)  not null default '2IQ',
  closed_on             date,                              -- set by trigger when status becomes 5CP/5CL
  final_urgency         smallint check (final_urgency between 0 and 4),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (status_type, status) references codes (code_type, code)
);
create index tasks_user_idx    on tasks (user_id, closed_on, due_date);
create index tasks_project_idx on tasks (project_id, status);

-- Days that do not count as business days (Mon-Fri are counted by default).
create table holidays (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day     date not null,
  name    text,
  primary key (user_id, day)
);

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

-- ---------------------------------------------------------------------------
-- QUIT urgency
-- ---------------------------------------------------------------------------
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

-- Urgency digit. Same order as pmc.py:
-- closed -> frozen; overdue -> 0 (beats pin); pinned -> 1; dated -> by business days; else manual.
create function quit_urgency(
  due date, pinned boolean, manual smallint, closed date, final smallint, uid uuid,
  today date default quit_today()
) returns smallint language plpgsql stable as $$
declare n integer;
begin
  if closed is not null then return coalesce(final, manual); end if;
  if due is not null and due < today then return 0; end if;
  if pinned then return 1; end if;
  if due is null then return manual; end if;
  n := quit_business_days(today, due, uid);
  if n <= 0 then return 1; end if;
  if n <= 2 then return 2; end if;
  if n <= 7 then return 3; end if;
  return 4;
end $$;

-- Status drives completion. When status becomes closed: stamp closed_on and freeze urgency.
-- Reopening clears both. Used on both projects and tasks (same column names).
create function pms_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if pms_is_closed(new.status) then
    if tg_op = 'INSERT' or old.closed_on is null then
      new.closed_on     := coalesce(new.closed_on, quit_today());
      new.final_urgency := coalesce(new.final_urgency,
        quit_urgency(new.due_date, new.pinned, new.manual_urgency, null, null, new.user_id));
    end if;
  else
    new.closed_on := null;
    new.final_urgency := null;
  end if;
  return new;
end $$;
create trigger projects_touch_trg before insert or update on projects
  for each row execute function pms_touch();
create trigger tasks_touch_trg before insert or update on tasks
  for each row execute function pms_touch();

-- ---------------------------------------------------------------------------
-- Ranked lists. Sort by is_done, then code (plain text order).
-- Closed items stay 7 business days after closing, then drop out (purge_closed deletes them).
-- A closed project stays visible while it still has tasks.
-- ---------------------------------------------------------------------------
create view projects_ranked with (security_invoker = true) as
select p.*,
       u.urgency,
       p.quadrant || u.urgency::text || p.importance::text || p.effort::text as code,
       (p.closed_on is not null) as is_done,
       sc.caption as status_caption,
       case when p.closed_on is null and p.due_date is not null
            then quit_business_days(quit_today(), p.due_date, p.user_id) end as business_days_left,
       (select count(*) from tasks t where t.project_id = p.id and t.closed_on is null)::int as open_tasks,
       (select count(*) from tasks t where t.project_id = p.id)::int as total_tasks
from projects p
cross join lateral (
  select quit_urgency(p.due_date, p.pinned, p.manual_urgency, p.closed_on, p.final_urgency, p.user_id) as urgency
) u
left join codes sc on sc.code_type = p.status_type and sc.code = p.status
where p.closed_on is null
   or quit_business_days(p.closed_on, quit_today(), p.user_id) < 7
   or exists (select 1 from tasks t where t.project_id = p.id);

create view tasks_ranked with (security_invoker = true) as
select t.*,
       u.urgency,
       t.quadrant || u.urgency::text || t.importance::text || t.effort::text as code,
       (t.closed_on is not null) as is_done,
       sc.caption as status_caption,
       case when t.closed_on is null and t.due_date is not null
            then quit_business_days(quit_today(), t.due_date, t.user_id) end as business_days_left,
       -- forecast finishes after the deadline
       (t.closed_on is null and t.due_date is not null and t.est_completion_date > t.due_date) as est_late,
       pr.name as project_name,
       pr.code as project_code
from tasks t
cross join lateral (
  select quit_urgency(t.due_date, t.pinned, t.manual_urgency, t.closed_on, t.final_urgency, t.user_id) as urgency
) u
left join codes sc on sc.code_type = t.status_type and sc.code = t.status
left join projects_ranked pr on pr.id = t.project_id
where t.closed_on is null
   or quit_business_days(t.closed_on, quit_today(), t.user_id) < 7;

-- Delete items closed 7+ business days ago (call from the app or a scheduled job).
-- Tasks go first; a closed project is deleted only once it has no tasks left, so open work is never lost.
create function purge_closed() returns integer language plpgsql security invoker as $$
declare n integer; m integer;
begin
  delete from tasks
   where user_id = auth.uid() and closed_on is not null
     and quit_business_days(closed_on, quit_today(), user_id) >= 7;
  get diagnostics n = row_count;
  delete from projects p
   where p.user_id = auth.uid() and p.closed_on is not null
     and quit_business_days(p.closed_on, quit_today(), p.user_id) >= 7
     and not exists (select 1 from tasks t where t.project_id = p.id);
  get diagnostics m = row_count;
  return n + m;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security: users see and change only their own rows; codes are read-only.
-- ---------------------------------------------------------------------------
alter table codes                enable row level security;
alter table task_filter_statuses enable row level security;
alter table projects             enable row level security;
alter table holidays             enable row level security;
alter table tasks                enable row level security;
alter table time_blocks          enable row level security;

create policy "read codes"         on codes                for select to authenticated using (true);
create policy "read task filters"  on task_filter_statuses for select to authenticated using (true);
create policy "own projects"       on projects    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own holidays"       on holidays    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- A task may only point at one of the user's own projects (the subquery is itself filtered by RLS).
create policy "own tasks"          on tasks       for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and project_id in (select id from projects));
create policy "own time blocks"    on time_blocks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
