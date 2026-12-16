-- Sharing: assign a project or task to another user.
--   * One shared QUIT code: the owner sets it; the assignee sees the same code and due date.
--   * The assignee may change only status, notes (and a task's estimated completion date).
--   * An assignee of a project sees all of its tasks; an assignee of a single task sees only that
--     task and its project's name.
--   * Every change is logged (activity) and tables are published to Supabase Realtime so the
--     other person's screen updates while the app is open.
-- Run after 0001 and 0002. Replaces the views and the projects/tasks policies from 0001.

-- ---------------------------------------------------------------------------
-- Profiles: who a user is, so people can be found by email and shown by name.
-- ---------------------------------------------------------------------------
create table profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  display_name text,
  created_at   timestamptz not null default now()
);

insert into profiles (id, email)
select id, email from auth.users where email is not null on conflict do nothing;

create function pms_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email) values (new.id, coalesce(new.email, '')) on conflict do nothing;
  return new;
end $$;
create trigger pms_new_user_trg after insert on auth.users
  for each row execute function pms_new_user();

-- ---------------------------------------------------------------------------
-- Assignee columns
-- ---------------------------------------------------------------------------
alter table projects add column assignee_id uuid references auth.users(id) on delete set null,
  add constraint projects_assignee_not_owner check (assignee_id is distinct from user_id);
alter table tasks add column assignee_id uuid references auth.users(id) on delete set null,
  add constraint tasks_assignee_not_owner check (assignee_id is distinct from user_id);
create index projects_assignee_idx on projects (assignee_id);
create index tasks_assignee_idx    on tasks (assignee_id);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so row-level security does not recurse)
-- ---------------------------------------------------------------------------
-- True when the signed-in user and `other` share an assigned project or task, in either direction.
create function pms_shares_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from projects where (user_id = auth.uid() and assignee_id = other)
                                           or (assignee_id = auth.uid() and user_id = other))
      or exists (select 1 from tasks    where (user_id = auth.uid() and assignee_id = other)
                                           or (assignee_id = auth.uid() and user_id = other))
$$;

-- A project's name, for someone who is assigned only one of its tasks.
create function pms_project_name(pid uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.name from projects p
   where p.id = pid
     and (p.user_id = auth.uid() or p.assignee_id = auth.uid()
          or exists (select 1 from tasks t where t.project_id = p.id and t.assignee_id = auth.uid()))
$$;

-- Find a person by exact email so an item can be assigned to them. Never lists users.
create function find_user_by_email(p_email text) returns table (id uuid, email text, display_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.email, p.display_name from profiles p
   where auth.uid() is not null and p.id <> auth.uid() and lower(p.email) = lower(trim(p_email))
$$;

-- Holidays belong to the owner; both people must see the same business-day count and urgency.
alter function quit_business_days(date, date, uuid) security definer;
alter function quit_business_days(date, date, uuid) set search_path = public;

-- ---------------------------------------------------------------------------
-- Profile access: your own profile, and anyone you share an assignment with.
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;
create policy "read own or shared profiles" on profiles for select to authenticated
  using (id = auth.uid() or pms_shares_with(id));
create policy "update own profile" on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Projects and tasks: owner or assignee. Replaces the owner-only policies from 0001.
-- ---------------------------------------------------------------------------
drop policy "own projects" on projects;
drop policy "own tasks" on tasks;

create policy "projects select" on projects for select to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid());
create policy "projects insert" on projects for insert to authenticated
  with check (user_id = auth.uid());
create policy "projects update" on projects for update to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid())
  with check (user_id = auth.uid() or assignee_id = auth.uid());
create policy "projects delete" on projects for delete to authenticated
  using (user_id = auth.uid());

-- Tasks: visible to the owner, the task's assignee, and the assignee of the task's project.
create policy "tasks select" on tasks for select to authenticated using (
  user_id = auth.uid() or assignee_id = auth.uid()
  or project_id in (select id from projects where assignee_id = auth.uid()));
-- Only a project's owner may add tasks to it.
create policy "tasks insert" on tasks for insert to authenticated with check (
  user_id = auth.uid() and project_id in (select id from projects where user_id = auth.uid()));
create policy "tasks update" on tasks for update to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid()
         or project_id in (select id from projects where assignee_id = auth.uid()))
  with check (
    (user_id = auth.uid() and project_id in (select id from projects where user_id = auth.uid()))
    or assignee_id = auth.uid()
    or project_id in (select id from projects where assignee_id = auth.uid()));
create policy "tasks delete" on tasks for delete to authenticated
  using (user_id = auth.uid());

-- RLS cannot limit WHICH columns change, so a trigger does: the owner can never be changed, and
-- anyone who is not the owner may change only status, notes (and a task's estimated completion).
-- Named "a_guard" so it runs before the touch trigger from 0001. Skipped when there is no signed-in
-- user (the SQL editor and the service role).
create function pms_guard() returns trigger language plpgsql as $$
declare allowed text[];
begin
  if auth.uid() is null then return new; end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'The owner of an item cannot be changed';
  end if;
  if auth.uid() <> old.user_id then
    -- status_type is a generated constant, not yet filled in when a BEFORE trigger runs, so ignore it
    allowed := case tg_table_name when 'tasks' then array['status','notes','est_completion_date','status_type']
                                  else array['status','notes','status_type'] end;
    -- declining an assignment: the assignee may clear themselves
    if new.assignee_id is null and old.assignee_id = auth.uid() then
      allowed := allowed || array['assignee_id'];
    end if;
    if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
      raise exception 'Assignees can change only status, notes%',
        case when tg_table_name = 'tasks' then ' and estimated completion date' else '' end;
    end if;
  end if;
  return new;
end $$;
create trigger projects_a_guard_trg before update on projects for each row execute function pms_guard();
create trigger tasks_a_guard_trg    before update on tasks    for each row execute function pms_guard();

-- An assignee can walk away from an item. The item stays with its owner.
create function decline_assignment(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  perform set_config('pms.action', 'declined', true);
  if p_kind = 'task' then
    update tasks set assignee_id = null where id = p_id and assignee_id = auth.uid();
  elsif p_kind = 'project' then
    update projects set assignee_id = null where id = p_id and assignee_id = auth.uid();
  else
    raise exception 'Unknown kind %', p_kind;
  end if;
  get diagnostics n = row_count;
  perform set_config('pms.action', '', true);
  if n = 0 then raise exception 'Nothing to decline'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Activity log: who changed what. Written only by the trigger below.
-- ---------------------------------------------------------------------------
create table activity (
  id          bigint generated always as identity primary key,
  item_kind   text not null check (item_kind in ('project','task')),
  item_id     uuid not null,
  item_title  text,
  owner_id    uuid not null,
  assignee_id uuid,
  actor_id    uuid,
  action      text not null,                    -- created | changed | deleted | declined
  changes     jsonb not null default '{}',      -- {"status": ["2IQ","1IP"], ...}
  created_at  timestamptz not null default now()
);
create index activity_owner_idx    on activity (owner_id, created_at desc);
create index activity_assignee_idx on activity (assignee_id, created_at desc);

alter table activity enable row level security;
create policy "read activity of my items" on activity for select to authenticated
  using (owner_id = auth.uid() or assignee_id = auth.uid());

create function pms_log() returns trigger language plpgsql security definer set search_path = public as $$
declare
  kind text := case tg_table_name when 'projects' then 'project' else 'task' end;
  o jsonb; n jsonb; k text; ch jsonb := '{}'; act text;
begin
  if tg_op = 'DELETE' then
    o := to_jsonb(old);
    insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, action)
    values (kind, old.id, coalesce(o->>'name', o->>'title'), old.user_id, old.assignee_id, auth.uid(), 'deleted');
    return old;
  elsif tg_op = 'INSERT' then
    n := to_jsonb(new);
    insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, action)
    values (kind, new.id, coalesce(n->>'name', n->>'title'), new.user_id, new.assignee_id, auth.uid(), 'created');
    return new;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  foreach k in array array['name','title','status','notes','due_date','est_completion_date','quadrant',
                           'importance','effort','pinned','manual_urgency','assignee_id','project_id'] loop
    if (n->k) is distinct from (o->k) then
      ch := ch || jsonb_build_object(k, jsonb_build_array(o->k, n->k));
    end if;
  end loop;
  if ch = '{}'::jsonb then return new; end if;
  act := coalesce(nullif(current_setting('pms.action', true), ''), 'changed');
  insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, action, changes)
  values (kind, new.id, coalesce(n->>'name', n->>'title'), new.user_id,
          coalesce(new.assignee_id, old.assignee_id), auth.uid(), act, ch);
  return new;
end $$;
create trigger projects_log_trg after insert or update or delete on projects for each row execute function pms_log();
create trigger tasks_log_trg    after insert or update or delete on tasks    for each row execute function pms_log();

-- ---------------------------------------------------------------------------
-- Realtime: the apps listen to these tables (row-level security still decides who hears what).
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table projects, tasks, activity;
    exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ranked views, rebuilt with who owns / who is assigned.
-- ---------------------------------------------------------------------------
drop view tasks_ranked;
drop view projects_ranked;

create view projects_ranked with (security_invoker = true) as
select p.*,
       u.urgency,
       p.quadrant || u.urgency::text || p.importance::text || p.effort::text as code,
       (p.closed_on is not null) as is_done,
       sc.caption as status_caption,
       case when p.closed_on is null and p.due_date is not null
            then quit_business_days(quit_today(), p.due_date, p.user_id) end as business_days_left,
       (select count(*) from tasks t where t.project_id = p.id and t.closed_on is null)::int as open_tasks,
       (select count(*) from tasks t where t.project_id = p.id)::int as total_tasks,
       case when p.user_id = auth.uid() then 'owner' else 'assignee' end as role,
       coalesce(op.display_name, op.email) as owner_name,
       coalesce(ap.display_name, ap.email) as assignee_name
from projects p
cross join lateral (
  select quit_urgency(p.due_date, p.pinned, p.manual_urgency, p.closed_on, p.final_urgency, p.user_id) as urgency
) u
left join codes sc    on sc.code_type = p.status_type and sc.code = p.status
left join profiles op on op.id = p.user_id
left join profiles ap on ap.id = p.assignee_id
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
       (t.closed_on is null and t.due_date is not null and t.est_completion_date > t.due_date) as est_late,
       coalesce(pr.name, pms_project_name(t.project_id)) as project_name,
       pr.code as project_code,
       case when t.user_id = auth.uid() then 'owner' else 'assignee' end as role,
       coalesce(op.display_name, op.email) as owner_name,
       coalesce(ap.display_name, ap.email) as assignee_name
from tasks t
cross join lateral (
  select quit_urgency(t.due_date, t.pinned, t.manual_urgency, t.closed_on, t.final_urgency, t.user_id) as urgency
) u
left join codes sc    on sc.code_type = t.status_type and sc.code = t.status
left join projects_ranked pr on pr.id = t.project_id
left join profiles op on op.id = t.user_id
left join profiles ap on ap.id = t.assignee_id
where t.closed_on is null
   or quit_business_days(t.closed_on, quit_today(), t.user_id) < 7;

-- ---------------------------------------------------------------------------
-- Permissions for the API roles (see 0002): signed-in users only; anon gets nothing.
-- ---------------------------------------------------------------------------
grant select on projects_ranked, tasks_ranked, profiles, activity to authenticated;
grant update (display_name) on profiles to authenticated;

revoke all on profiles, activity, projects_ranked, tasks_ranked from anon;
revoke all on function find_user_by_email(text), pms_project_name(uuid), pms_shares_with(uuid),
              decline_assignment(text, uuid) from public, anon;
grant execute on function find_user_by_email(text), pms_project_name(uuid), pms_shares_with(uuid),
              decline_assignment(text, uuid) to authenticated;
