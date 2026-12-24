-- User roles: executive, admin, user.
--   * user       sees records they own and records assigned to them (as before).
--   * admin      sees all of that PLUS every record owned by an executive.
--   * executive  sees every project and task in the database.
-- Writing:
--   * user and executive can change what they OWN (and, as assignees, what the sharing rules allow).
--     Records they can see but do not own are read-only: role = 'viewer' in the ranked views.
--   * admin has read-write on everything they can see: their own records AND those owned by an
--     executive (role = 'manager' on the executive's records), except DELETING records they do not own.
-- Creating: executive and user always own what they create. An admin may create a record for
--   themselves or for an executive, never for anyone else. An existing record's owner never changes.
-- Deleting: everyone (executive, admin, user) can delete only what they own. Deleting a project always
--   deletes its tasks, whoever owns them.
-- Roles are changed by an executive through set_user_role() (the Roles screen), or in the SQL editor.
-- Every role change is written to the activity log (item_kind = 'person').
-- Roles are set only here in the database (SQL editor / Table Editor). People cannot change their own.
-- Run after 0001-0005. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- The role itself
-- ---------------------------------------------------------------------------
alter table profiles add column if not exists role text not null default 'user';
do $$ begin
  alter table profiles add constraint profiles_role_check check (role in ('executive','admin','user'));
exception when duplicate_object then null; end $$;

-- Only display_name may be edited through the API. (The trigger below is a second lock.)
revoke update on profiles from authenticated;
grant update (display_name) on profiles to authenticated;

create or replace function pms_lock_role() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and current_user in ('authenticated', 'anon') and new.role is distinct from old.role then
    raise exception 'Roles can only be changed through the Roles screen (executives) or in the database';
  end if;
  return new;
end $$;
drop trigger if exists profiles_lock_role_trg on profiles;
create trigger profiles_lock_role_trg before update on profiles for each row execute function pms_lock_role();

-- ---------------------------------------------------------------------------
-- Helpers (security definer so row-level security does not recurse)
-- ---------------------------------------------------------------------------
create or replace function pms_my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from profiles where id = auth.uid()), 'user')
$$;

-- True when the signed-in person's role lets them see records owned by `owner`.
create or replace function pms_sees_owner(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case pms_my_role()
           when 'executive' then true
           when 'admin' then exists (select 1 from profiles where id = owner and role = 'executive')
           else false end
$$;

-- True when the signed-in person is an admin and `owner` is an executive: the admin may change that
-- executive's records as if they were their own (except the owner).
create or replace function pms_manages(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select pms_my_role() = 'admin' and exists (select 1 from profiles where id = owner and role = 'executive')
$$;

revoke all on function pms_my_role(), pms_sees_owner(uuid), pms_manages(uuid) from public, anon;
grant execute on function pms_my_role(), pms_sees_owner(uuid), pms_manages(uuid) to authenticated;

-- An admin may also file a task in an executive's project.
create or replace function pms_can_file_task(pid uuid, task_assignee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects p
     where p.id = pid
       and (p.user_id = auth.uid() or pms_manages(p.user_id)
            or (p.assignee_id = auth.uid() and (task_assignee is null or task_assignee = p.user_id))))
$$;

-- ---------------------------------------------------------------------------
-- Read policies (insert / update / delete policies are unchanged, so viewing is read-only)
-- ---------------------------------------------------------------------------
drop policy if exists "projects select" on projects;
create policy "projects select" on projects for select to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid() or pms_sees_owner(user_id));

drop policy if exists "tasks select" on tasks;
create policy "tasks select" on tasks for select to authenticated using (
  user_id = auth.uid() or assignee_id = auth.uid() or pms_sees_owner(user_id)
  or exists (select 1 from projects p where p.id = tasks.project_id
                and p.assignee_id = auth.uid() and p.user_id = tasks.user_id));

-- Write policies: an admin can change and delete executive-owned records. (Insert stays "you are the
-- owner"; an admin's new task in an executive's project is allowed by pms_can_file_task and is the admin's own.)
drop policy if exists "projects update" on projects;
create policy "projects update" on projects for update to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid() or pms_manages(user_id))
  with check (user_id = auth.uid() or assignee_id = auth.uid() or pms_manages(user_id));

drop policy if exists "tasks update" on tasks;
create policy "tasks update" on tasks for update to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid() or pms_manages(user_id)
         or exists (select 1 from projects p where p.id = tasks.project_id
                       and p.assignee_id = auth.uid() and p.user_id = tasks.user_id))
  with check (user_id = auth.uid() or assignee_id = auth.uid() or pms_manages(user_id)
         or exists (select 1 from projects p where p.id = tasks.project_id
                       and p.assignee_id = auth.uid() and p.user_id = tasks.user_id));
-- Tasks: only their owner can delete one (an executive deleting a PROJECT removes its tasks too).
drop policy if exists "tasks delete" on tasks;
create policy "tasks delete" on tasks for delete to authenticated using (user_id = auth.uid());

-- Create: you own what you create. An admin may also create a project for an executive (nobody else).
create or replace function pms_is_executive(who uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = who and role = 'executive')
$$;
revoke all on function pms_is_executive(uuid) from public, anon;
grant execute on function pms_is_executive(uuid) to authenticated;

drop policy if exists "projects insert" on projects;
create policy "projects insert" on projects for insert to authenticated
  with check (user_id = auth.uid() or (pms_my_role() = 'admin' and pms_is_executive(user_id)));

-- May `owner` hold a task of their own in project `pid`? (the project's owner, or its assignee who may
-- give the task only to the project owner). Used when an admin creates a task for someone else.
create or replace function pms_owner_can_hold_task(owner uuid, pid uuid, task_assignee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects p
     where p.id = pid
       and (p.user_id = auth.uid() or pms_manages(p.user_id))          -- a project the admin can work in
       and (p.user_id = owner
            or (p.assignee_id = owner and (task_assignee is null or task_assignee = p.user_id))))
$$;
revoke all on function pms_owner_can_hold_task(uuid, uuid, uuid) from public, anon;
grant execute on function pms_owner_can_hold_task(uuid, uuid, uuid) to authenticated;

drop policy if exists "tasks insert" on tasks;
create policy "tasks insert" on tasks for insert to authenticated with check (
  (user_id = auth.uid() and pms_can_file_task(project_id, assignee_id))
  or (pms_my_role() = 'admin' and user_id <> auth.uid() and pms_is_executive(user_id)
      and pms_owner_can_hold_task(user_id, project_id, assignee_id)));


-- The column guard: an admin managing an executive's record is treated like its owner (may change any
-- column except the owner); everyone else keeps the limits from 0003/0004.
create or replace function pms_guard() returns trigger language plpgsql as $$
declare allowed text[];
begin
  if auth.uid() is null then return new; end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'The owner of an item cannot be changed';
  end if;
  if auth.uid() <> old.user_id and not pms_manages(old.user_id) then
    allowed := case tg_table_name when 'tasks' then array['status','notes','est_completion_date','status_type']
                                  else array['status','notes','status_type'] end;
    if new.assignee_id is null and old.assignee_id = auth.uid() then
      allowed := allowed || array['assignee_id'];
    end if;
    if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
      raise exception 'Assignees can change only status, notes%',
        case when tg_table_name = 'tasks' then ' and estimated completion date' else '' end;
    end if;
  elsif tg_table_name = 'tasks' then
    if (to_jsonb(new)->>'project_id') is distinct from (to_jsonb(old)->>'project_id')
       or ((to_jsonb(new)->>'assignee_id') is distinct from (to_jsonb(old)->>'assignee_id')
           and (to_jsonb(new)->>'assignee_id') is not null) then
      if not pms_can_file_task((to_jsonb(new)->>'project_id')::uuid, (to_jsonb(new)->>'assignee_id')::uuid) then
        raise exception 'You can file a task only in a project you own or are assigned, and in a project you do not own you can give it only to the project owner';
      end if;
    end if;
  end if;
  return new;
end $$;

-- Activity: an admin also sees the log of the executive-owned records they manage (so the executive's
-- changes and the admin's own edits show up for both).
drop policy if exists "read activity of my items" on activity;
create policy "read activity of my items" on activity for select to authenticated
  using (owner_id = auth.uid() or assignee_id = auth.uid()
         or (item_kind <> 'person' and pms_manages(owner_id))
         or (item_kind = 'person' and pms_my_role() = 'executive'));   -- executives see every role change

-- Names: you can read the profile of anyone whose records you can see.
drop policy if exists "read own or shared profiles" on profiles;
create policy "read own or shared profiles" on profiles for select to authenticated
  using (id = auth.uid() or pms_shares_with(id) or pms_sees_owner(id));

-- Role changes go in the activity log: shown to the person concerned and to every executive.
alter table activity drop constraint if exists activity_item_kind_check;
alter table activity add constraint activity_item_kind_check check (item_kind in ('project', 'task', 'person'));

create or replace function pms_log_role() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, actor_name, action, changes)
    values ('person', new.id, coalesce(new.display_name, new.email), new.id, null, auth.uid(), pms_actor_name(), 'role_changed',
            jsonb_build_object('role', jsonb_build_array(old.role, new.role)));
  end if;
  return new;
end $$;
drop trigger if exists profiles_log_role_trg on profiles;
create trigger profiles_log_role_trg after update on profiles for each row execute function pms_log_role();

-- ---------------------------------------------------------------------------
-- Roles screen: an executive changes a person's role. There must always be at least one executive.
-- ---------------------------------------------------------------------------
create or replace function set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if pms_my_role() <> 'executive' then raise exception 'Only an executive can change roles'; end if;
  if p_role not in ('executive', 'admin', 'user') then raise exception 'Unknown role %', p_role; end if;
  if p_role <> 'executive'
     and (select role from profiles where id = p_user) = 'executive'
     and (select count(*) from profiles where role = 'executive') <= 1 then
    raise exception 'There must be at least one executive';
  end if;
  update profiles set role = p_role where id = p_user;
  if not found then raise exception 'No such person'; end if;
end $$;
revoke all on function set_user_role(uuid, text) from public, anon;
grant execute on function set_user_role(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Views: a record you can see but neither own nor are assigned is a 'viewer' record.
-- ---------------------------------------------------------------------------
drop view if exists tasks_ranked;
drop view if exists projects_ranked;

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
       case when p.user_id = auth.uid() then 'owner'
            when pms_manages(p.user_id) then 'manager'
            when p.assignee_id = auth.uid() then 'assignee'
            else 'viewer' end as role,
       (p.user_id = auth.uid()) as can_delete,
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
       case when t.user_id = auth.uid() then 'owner'
            when pms_manages(t.user_id) then 'manager'
            when t.assignee_id = auth.uid()
              or exists (select 1 from projects p2 where p2.id = t.project_id
                            and p2.assignee_id = auth.uid() and p2.user_id = t.user_id) then 'assignee'
            else 'viewer' end as role,
       (t.user_id = auth.uid()) as can_delete,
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

grant select on projects_ranked, tasks_ranked to authenticated;
revoke all on projects_ranked, tasks_ranked from anon;

-- ---------------------------------------------------------------------------
-- The first executive must be set here, in the Supabase SQL Editor (put their sign-in email in the quotes);
-- after that executives manage roles from the Roles screen:
--   update profiles set role = 'executive' where lower(email) = lower('someone@example.org');
-- Roles: 'executive', 'admin', 'user'. Everyone starts as 'user'.
-- ---------------------------------------------------------------------------
