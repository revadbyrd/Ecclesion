-- User roles: executive, admin, user.
--   * user       sees records they own and records assigned to them (as before).
--   * admin      sees all of that PLUS every record owned by an executive.
--   * executive  sees every project and task in the database.
-- Seeing is read-only: only the owner (or, within the sharing rules, the assignee) can change a record.
-- Records you can see but do not own are marked role = 'viewer' in the ranked views.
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
  if auth.uid() is not null and new.role is distinct from old.role then
    raise exception 'Roles can only be changed in the database by an administrator of the project';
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

revoke all on function pms_my_role(), pms_sees_owner(uuid) from public, anon;
grant execute on function pms_my_role(), pms_sees_owner(uuid) to authenticated;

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

-- Names: you can read the profile of anyone whose records you can see.
drop policy if exists "read own or shared profiles" on profiles;
create policy "read own or shared profiles" on profiles for select to authenticated
  using (id = auth.uid() or pms_shares_with(id) or pms_sees_owner(id));

-- ---------------------------------------------------------------------------
-- Views: a record you can see but neither own nor are assigned is a 'viewer' record.
-- ---------------------------------------------------------------------------
create or replace view projects_ranked with (security_invoker = true) as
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
            when p.assignee_id = auth.uid() then 'assignee'
            else 'viewer' end as role,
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

create or replace view tasks_ranked with (security_invoker = true) as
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
            when t.assignee_id = auth.uid()
              or exists (select 1 from projects p2 where p2.id = t.project_id
                            and p2.assignee_id = auth.uid() and p2.user_id = t.user_id) then 'assignee'
            else 'viewer' end as role,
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
-- To give someone a role, run this in the Supabase SQL Editor (put their sign-in email in the quotes):
--   update profiles set role = 'executive' where lower(email) = lower('someone@example.org');
-- Roles: 'executive', 'admin', 'user'. Everyone starts as 'user'.
-- ---------------------------------------------------------------------------
