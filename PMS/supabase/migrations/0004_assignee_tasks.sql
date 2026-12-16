-- PMS 0004: assignees can add their own (private) tasks to a project assigned to them.
--
-- Run this in Supabase: SQL Editor -> New query -> paste -> Run. Run 0001, 0002 and 0003 first.
--
-- The rules after this script:
--   * A task belongs to whoever CREATED it (tasks.user_id). A task an assignee adds to someone else's
--     project is therefore private to that assignee: the project owner never sees it.
--   * On tasks the project owner created, an assignee can change only status, notes and estimated
--     completion date (the existing guard). On tasks they created themselves they can change anything.
--   * In a project they do not own, an assignee may give their own task to nobody or to the project
--     owner, never to a third person (that person would learn the project's name).
--   * A project assignee sees only the OWNER's tasks plus their own, never another assignee's.
--   * The owner has complete control: deleting a project deletes every task in it, including private
--     ones. The assignee is told (activity notice) and the notice says how many of their own tasks went.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- May the signed-in user file a task of their own in project `pid`, with this assignee?
create function pms_can_file_task(pid uuid, task_assignee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects p
     where p.id = pid
       and (p.user_id = auth.uid()
            or (p.assignee_id = auth.uid() and (task_assignee is null or task_assignee = p.user_id))))
$$;

-- For a project's owner: how many tasks other people added to it (a count only, never the tasks).
create function pms_foreign_task_count(pid uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from tasks t join projects p on p.id = t.project_id
   where p.id = pid and p.user_id = auth.uid() and t.user_id <> p.user_id
$$;

-- A project's name for someone who owns it, is assigned it, is assigned one of its tasks, or filed
-- a task in it (so their leftovers keep a name even after the project is taken back).
create or replace function pms_project_name(pid uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.name from projects p
   where p.id = pid
     and (p.user_id = auth.uid() or p.assignee_id = auth.uid()
          or exists (select 1 from tasks t where t.project_id = p.id
                       and (t.assignee_id = auth.uid() or t.user_id = auth.uid())))
$$;

-- ---------------------------------------------------------------------------
-- Task policies
-- ---------------------------------------------------------------------------
drop policy "tasks select" on tasks;
drop policy "tasks insert" on tasks;
drop policy "tasks update" on tasks;

-- Visible to its creator, its assignee, and the assignee of its project when the PROJECT OWNER created it.
create policy "tasks select" on tasks for select to authenticated using (
  user_id = auth.uid() or assignee_id = auth.uid()
  or exists (select 1 from projects p where p.id = tasks.project_id
                and p.assignee_id = auth.uid() and p.user_id = tasks.user_id));

create policy "tasks insert" on tasks for insert to authenticated with check (
  user_id = auth.uid() and pms_can_file_task(project_id, assignee_id));

-- Which COLUMNS a non-creator may change is decided by the pms_guard trigger below.
create policy "tasks update" on tasks for update to authenticated
  using (user_id = auth.uid() or assignee_id = auth.uid()
         or exists (select 1 from projects p where p.id = tasks.project_id
                       and p.assignee_id = auth.uid() and p.user_id = tasks.user_id))
  with check (user_id = auth.uid() or assignee_id = auth.uid()
         or exists (select 1 from projects p where p.id = tasks.project_id
                       and p.assignee_id = auth.uid() and p.user_id = tasks.user_id));
-- "tasks delete" stays: only the creator may delete a task.

-- ---------------------------------------------------------------------------
-- Guard trigger: add the rules for moving a task or giving it to someone.
-- ---------------------------------------------------------------------------
create or replace function pms_guard() returns trigger language plpgsql as $$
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
  elsif tg_table_name = 'tasks' then
    -- The creator moves their task to another project, or hands it to someone.
    -- (to_jsonb because this function also serves projects, which have no project_id column)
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

-- ---------------------------------------------------------------------------
-- Activity log: remember the actor's name (the assignee may lose sight of a deleted project's owner),
-- and summarise a project deletion in ONE row instead of one row per task.
-- ---------------------------------------------------------------------------
alter table activity add column actor_name text;

create or replace function pms_actor_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(display_name, email) from profiles where id = auth.uid()
$$;

-- Runs BEFORE a project is deleted (afterwards its tasks are already gone and cannot be counted).
create function pms_project_predelete() returns trigger language plpgsql security definer set search_path = public as $$
declare total int; theirs int;
begin
  select count(*), count(*) filter (where user_id = old.assignee_id) into total, theirs
    from tasks where project_id = old.id;
  insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, actor_name, action, changes)
  values ('project', old.id, old.name, old.user_id, old.assignee_id, auth.uid(), pms_actor_name(), 'deleted',
          jsonb_build_object('tasks_deleted', total, 'assignee_tasks_deleted', theirs));
  return old;
end $$;
create trigger projects_b_predelete_trg before delete on projects for each row execute function pms_project_predelete();

create or replace function pms_log() returns trigger language plpgsql security definer set search_path = public as $$
declare
  kind text := case tg_table_name when 'projects' then 'project' else 'task' end;
  o jsonb; n jsonb; k text; ch jsonb := '{}'; act text;
begin
  if tg_op = 'DELETE' then
    if kind = 'project' then return old; end if;                 -- logged by pms_project_predelete
    if not exists (select 1 from projects where id = old.project_id) then return old; end if; -- deleted along with its project
    o := to_jsonb(old);
    insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, actor_name, action)
    values (kind, old.id, coalesce(o->>'name', o->>'title'), old.user_id, old.assignee_id, auth.uid(), pms_actor_name(), 'deleted');
    return old;
  elsif tg_op = 'INSERT' then
    n := to_jsonb(new);
    insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, actor_name, action)
    values (kind, new.id, coalesce(n->>'name', n->>'title'), new.user_id, new.assignee_id, auth.uid(), pms_actor_name(), 'created');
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
  insert into activity (item_kind, item_id, item_title, owner_id, assignee_id, actor_id, actor_name, action, changes)
  values (kind, new.id, coalesce(n->>'name', n->>'title'), new.user_id,
          coalesce(new.assignee_id, old.assignee_id), auth.uid(), pms_actor_name(), act, ch);
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
revoke all on function pms_can_file_task(uuid, uuid), pms_foreign_task_count(uuid), pms_actor_name(),
              pms_project_predelete() from public, anon;
grant execute on function pms_can_file_task(uuid, uuid), pms_foreign_task_count(uuid), pms_actor_name()
              to authenticated;
