-- Roles (0006). E executive, M admin, U user, V user, X a second executive.
--   E owns PE (+task TE); M owns PM; U owns PU (assigned to V, +task TU); V owns PV.
begin;
insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-000000000006','e6@x.org'),('a0000000-0000-0000-0000-000000000006','m6@x.org'),
  ('b0000000-0000-0000-0000-000000000006','u6@x.org'),('c0000000-0000-0000-0000-000000000006','v6@x.org'),
  ('d0000000-0000-0000-0000-000000000006','x6@x.org');
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('E','e0000000-0000-0000-0000-000000000006'),('M','a0000000-0000-0000-0000-000000000006'),
  ('U','b0000000-0000-0000-0000-000000000006'),('V','c0000000-0000-0000-0000-000000000006'),('X','d0000000-0000-0000-0000-000000000006'),
  ('PE','11111111-0000-0000-0000-000000000006'),('PM','22222222-0000-0000-0000-000000000006'),
  ('PU','33333333-0000-0000-0000-000000000006'),('PV','44444444-0000-0000-0000-000000000006'),
  ('TE','55555555-0000-0000-0000-000000000006'),('TU','66666666-0000-0000-0000-000000000006');
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
create function pg_temp.as_user(n text) returns void language sql as $$ select set_config('request.uid', pg_temp.id(n)::text, true) $$;
grant execute on function pg_temp.id(text), pg_temp.as_user(text) to authenticated;

-- roles are assigned by an administrator in the database (no signed-in user here)
update profiles set role = 'executive' where id in (pg_temp.id('E'), pg_temp.id('X'));
update profiles set role = 'admin' where id = pg_temp.id('M');
do $$ begin assert (select role from profiles where id = pg_temp.id('U')) = 'user', 'default role is user'; end $$;

set local role authenticated;
select pg_temp.as_user('E');
insert into projects (id, name, quadrant, importance, effort, due_date) values (pg_temp.id('PE'), 'Exec project', 'B', 2, 2, '2099-01-01');
insert into tasks (id, project_id, title, quadrant, importance, effort, due_date) values (pg_temp.id('TE'), pg_temp.id('PE'), 'exec task', 'B', 2, 2, '2099-01-01');
select pg_temp.as_user('M');
insert into projects (id, name, quadrant, importance, effort, due_date) values (pg_temp.id('PM'), 'Admin project', 'B', 2, 2, '2099-01-01');
select pg_temp.as_user('U');
insert into projects (id, name, quadrant, importance, effort, due_date) values (pg_temp.id('PU'), 'User project', 'B', 2, 2, '2099-01-01');
insert into tasks (id, project_id, title, quadrant, importance, effort, due_date) values (pg_temp.id('TU'), pg_temp.id('PU'), 'user task', 'B', 2, 2, '2099-01-01');
update projects set assignee_id = pg_temp.id('V') where id = pg_temp.id('PU');
select pg_temp.as_user('V');
insert into projects (id, name, quadrant, importance, effort, due_date) values (pg_temp.id('PV'), 'V project', 'B', 2, 2, '2099-01-01');

-- user: only what they own or are assigned, exactly as before
select pg_temp.as_user('U');
do $$ begin
  assert (select count(*) from projects) = 1, 'U sees only their own project';
  assert (select count(*) from tasks) = 1, 'U sees only their own task';
  assert (select count(*) from profiles where id = pg_temp.id('E')) = 0, 'U cannot read an executive profile';
end $$;
select pg_temp.as_user('V');
do $$ begin
  assert (select count(*) from projects) = 2, 'V sees own project and the one assigned to them';
  assert (select role from projects_ranked where id = pg_temp.id('PU')) = 'assignee';
  assert (select count(*) from projects where id in (pg_temp.id('PE'), pg_temp.id('PM'))) = 0, 'V sees no executive/admin project';
end $$;

-- admin: own records + executive-owned records, nothing from ordinary users
select pg_temp.as_user('M');
do $$ begin
  assert (select count(*) from projects) = 2, 'M sees own + the executive project';
  assert (select count(*) from projects where id = pg_temp.id('PE')) = 1;
  assert (select count(*) from projects where id in (pg_temp.id('PU'), pg_temp.id('PV'))) = 0, 'M cannot see user projects';
  assert (select count(*) from tasks) = 1 and (select count(*) from tasks where id = pg_temp.id('TE')) = 1, 'M sees the executive task only';
  assert (select role from projects_ranked where id = pg_temp.id('PM')) = 'owner';
  assert (select role from projects_ranked where id = pg_temp.id('PE')) = 'manager', 'M manages the executive project';
  assert (select role from tasks_ranked where id = pg_temp.id('TE')) = 'manager';
  assert (select project_name from tasks_ranked where id = pg_temp.id('TE')) = 'Exec project';
  assert (select owner_name from projects_ranked where id = pg_temp.id('PE')) = 'e6@x.org', 'M can read the executive name';
  assert (select count(*) from profiles where id = pg_temp.id('U')) = 0, 'M cannot read an ordinary user profile';
end $$;

-- executive: everything
select pg_temp.as_user('E');
do $$ begin
  assert (select count(*) from projects) = 4, 'E sees every project';
  assert (select count(*) from tasks) = 2, 'E sees every task';
  assert (select count(*) from projects_ranked) = 4 and (select count(*) from tasks_ranked) = 2;
  assert (select role from projects_ranked where id = pg_temp.id('PE')) = 'owner';
  assert (select role from projects_ranked where id = pg_temp.id('PU')) = 'viewer';
  assert (select role from tasks_ranked where id = pg_temp.id('TU')) = 'viewer';
  assert (select count(*) from profiles) = 5, 'E can read every profile';
end $$;
select pg_temp.as_user('X');
do $$ begin assert (select count(*) from projects) = 4, 'a second executive sees every project'; end $$;

-- viewing is read-only
select pg_temp.as_user('E');
do $$ declare n int; failed boolean := false; begin
  update projects set name = 'hacked' where id = pg_temp.id('PU'); get diagnostics n = row_count;
  assert n = 0, 'E cannot edit a user project';
  update tasks set status = '1IP' where id = pg_temp.id('TU'); get diagnostics n = row_count;
  assert n = 0, 'E cannot change a user task';
  delete from tasks where id = pg_temp.id('TU'); get diagnostics n = row_count;
  assert n = 0, 'E cannot delete an individual task they do not own';
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('PU'), 'sneak', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'E cannot add a task to someone else''s project';
end $$;
-- an executive cannot change an admin's record, only view it
do $$ declare n int; begin
  update projects set name = 'hacked' where id = pg_temp.id('PM'); get diagnostics n = row_count;
  assert n = 0, 'E cannot edit an admin project';
  assert (select role from projects_ranked where id = pg_temp.id('PM')) = 'viewer', 'admin project is view-only for E';
end $$;

-- admin: full read-write on what they can see
select pg_temp.as_user('M');
do $$ declare n int; failed boolean := false; begin
  update projects set name = 'Exec project (edited by admin)', importance = 3, due_date = '2099-02-02', notes = 'n' where id = pg_temp.id('PE'); get diagnostics n = row_count;
  assert n = 1, 'M can edit every column of an executive project';
  update tasks set title = 'renamed by admin', status = '1IP', due_date = '2099-03-03' where id = pg_temp.id('TE'); get diagnostics n = row_count;
  assert n = 1, 'M can edit an executive task';
  update projects set assignee_id = pg_temp.id('U') where id = pg_temp.id('PE'); get diagnostics n = row_count;
  assert n = 1, 'M can assign the executive project';
  update projects set assignee_id = null where id = pg_temp.id('PE');
  -- but never the owner
  begin update projects set user_id = pg_temp.id('M') where id = pg_temp.id('PE'); exception when others then failed := true; end;
  assert failed, 'M cannot change the owner'; failed := false;
  -- files a task of their own in the executive's project
  insert into tasks (id, project_id, title, quadrant, importance, effort) values ('77777777-0000-0000-0000-000000000006', pg_temp.id('PE'), 'admin task in exec project', 'B', 2, 2);
  assert (select user_id from tasks where id = '77777777-0000-0000-0000-000000000006') = pg_temp.id('M'), 'the new task belongs to the admin';
  -- cannot file in an ordinary user's project (it is not visible to them)
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('PU'), 'no', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'M cannot file in a user project'; failed := false;
  update projects set name = 'hacked' where id = pg_temp.id('PU'); get diagnostics n = row_count;
  assert n = 0, 'M still cannot touch an ordinary user''s project';
  delete from projects where id = pg_temp.id('PV'); get diagnostics n = row_count;
  assert n = 0, 'M cannot delete a user project';
  assert (select count(*) from activity where item_id = pg_temp.id('PE') and actor_id = pg_temp.id('M')) >= 1, 'the change is logged with the admin as actor';
end $$;
-- the executive (owner) sees the admin's edit and the admin's task, read-only
select pg_temp.as_user('E');
do $$ declare n int; begin
  assert (select name from projects where id = pg_temp.id('PE')) = 'Exec project (edited by admin)', 'E sees the admin edit';
  assert (select role from tasks_ranked where id = '77777777-0000-0000-0000-000000000006') = 'viewer', 'the admin task is view-only for E';
  update tasks set title = 'x' where id = '77777777-0000-0000-0000-000000000006'; get diagnostics n = row_count;
  assert n = 0, 'E cannot edit the admin task';
end $$;
-- the admin may NOT delete the executive's records
select pg_temp.as_user('M');
do $$ declare n int; begin
  delete from tasks where id = pg_temp.id('TE'); get diagnostics n = row_count;
  assert n = 0, 'M cannot delete an executive task';
  delete from projects where id = pg_temp.id('PE'); get diagnostics n = row_count;
  assert n = 0, 'M cannot delete an executive project';
  assert (select can_delete from projects_ranked where id = pg_temp.id('PE')) = false, 'view says: no delete for M';
  assert (select can_delete from projects_ranked where id = pg_temp.id('PM')) = true;
  delete from tasks where id = '77777777-0000-0000-0000-000000000006'; get diagnostics n = row_count;
  assert n = 1, 'M can delete the task they own';
end $$;

-- creating for someone else: only an admin may choose the owner
select pg_temp.as_user('M');
do $$ declare failed boolean := false; begin
  insert into projects (id, name, quadrant, importance, effort, user_id) values
    ('88888888-0000-0000-0000-000000000006', 'Made by admin for exec', 'B', 2, 2, pg_temp.id('E'));
  assert (select user_id from projects where id = '88888888-0000-0000-0000-000000000006') = pg_temp.id('E'), 'admin chose the owner of a project';
  insert into tasks (id, project_id, title, quadrant, importance, effort, user_id) values
    ('99999999-0000-0000-0000-000000000006', '88888888-0000-0000-0000-000000000006', 'Made by admin for exec', 'B', 2, 2, pg_temp.id('E'));
  assert (select user_id from tasks where id = '99999999-0000-0000-0000-000000000006') = pg_temp.id('E'), 'admin chose the owner of a task';
  -- cannot hand a task to someone who is not the project owner or assignee
  begin insert into tasks (project_id, title, quadrant, importance, effort, user_id) values
    ('88888888-0000-0000-0000-000000000006', 'x', 'B', 2, 2, pg_temp.id('U')); exception when others then failed := true; end;
  assert failed, 'a task cannot be created for someone outside the project'; failed := false;
  -- an admin may create only for themselves or an executive, never for an ordinary user or another admin
  begin insert into projects (name, quadrant, importance, effort, user_id) values ('x', 'B', 2, 2, pg_temp.id('U')); exception when others then failed := true; end;
  assert failed, 'an admin cannot create a project for an ordinary user'; failed := false;
  begin insert into tasks (project_id, title, quadrant, importance, effort, user_id) values
    ('88888888-0000-0000-0000-000000000006', 'x', 'B', 2, 2, pg_temp.id('V')); exception when others then failed := true; end;
  assert failed, 'an admin cannot create a task for an ordinary user'; failed := false;
end $$;
select pg_temp.as_user('U');
-- user and executive cannot create for anyone else
do $$ declare failed boolean := false; begin
  begin insert into projects (name, quadrant, importance, effort, user_id) values ('x', 'B', 2, 2, pg_temp.id('V')); exception when others then failed := true; end;
  assert failed, 'U cannot create a project for V'; failed := false;
end $$;
select pg_temp.as_user('E');
do $$ declare failed boolean := false; begin
  begin insert into projects (name, quadrant, importance, effort, user_id) values ('x', 'B', 2, 2, pg_temp.id('U')); exception when others then failed := true; end;
  assert failed, 'E cannot create a project for U'; failed := false;
  begin insert into tasks (project_id, title, quadrant, importance, effort, user_id) values (pg_temp.id('PE'), 'x', 'B', 2, 2, pg_temp.id('U')); exception when others then failed := true; end;
  assert failed, 'E cannot create a task for U';
end $$;

-- deletes: everyone only what they own; deleting a project removes all its tasks
select pg_temp.as_user('E');
do $$ declare n int; begin
  assert (select can_delete from projects_ranked where id = pg_temp.id('PU')) = false, 'E may not delete a user project';
  assert (select can_delete from projects_ranked where id = pg_temp.id('PE')) = true;
  delete from projects where id = pg_temp.id('PU'); get diagnostics n = row_count;
  assert n = 0, 'E cannot delete a project they do not own';
  assert pms_foreign_task_count(pg_temp.id('PU')) = 0, 'no task count for a project you do not own';
  -- E owns PE: it holds E's tasks and the admin's task; all go with the project
  delete from projects where id = pg_temp.id('PE'); get diagnostics n = row_count;
  assert n = 1, 'E can delete their own project';
  assert (select count(*) from tasks where project_id = pg_temp.id('PE')) = 0, 'every task in it went too, whoever owned it';
end $$;
select pg_temp.as_user('U');
do $$ declare n int; begin
  delete from projects where id = pg_temp.id('PV'); get diagnostics n = row_count;
  assert n = 0, 'U cannot delete V''s project';
  delete from projects where id = pg_temp.id('PU'); get diagnostics n = row_count;
  assert n = 1, 'U deletes their own project (and its tasks)';
  assert (select count(*) from tasks where project_id = pg_temp.id('PU')) = 0;
end $$;

-- the Roles screen
select pg_temp.as_user('M');
do $$ declare failed boolean := false; begin
  begin perform set_user_role(pg_temp.id('U'), 'admin'); exception when others then failed := true; end;
  assert failed, 'an admin cannot change roles';
end $$;
select pg_temp.as_user('E');
do $$ declare failed boolean := false; begin
  perform set_user_role(pg_temp.id('U'), 'admin');
  assert (select role from profiles where id = pg_temp.id('U')) = 'admin', 'E changed U to admin';
  begin perform set_user_role(pg_temp.id('U'), 'boss'); exception when others then failed := true; end;
  assert failed, 'unknown role refused'; failed := false;
  perform set_user_role(pg_temp.id('U'), 'user');
  perform set_user_role(pg_temp.id('X'), 'user');   -- E remains the only executive
  begin perform set_user_role(pg_temp.id('E'), 'admin'); exception when others then failed := true; end;
  assert failed, 'the last executive cannot be demoted';
  -- the change is in the activity log
  assert (select count(*) from activity where item_kind = 'person' and item_id = pg_temp.id('U') and action = 'role_changed') = 2, 'both changes are logged';
  assert (select changes->'role' from activity where item_kind = 'person' and item_id = pg_temp.id('U') order by id limit 1) = '["user", "admin"]'::jsonb;
  assert (select actor_id from activity where item_kind = 'person' and item_id = pg_temp.id('U') limit 1) = pg_temp.id('E'), 'actor is recorded';
end $$;
select pg_temp.as_user('U');
do $$ begin assert (select count(*) from activity where item_kind = 'person') = 2, 'the person sees their own role changes'; end $$;
select pg_temp.as_user('V');
do $$ begin assert (select count(*) from activity where item_kind = 'person') = 0, 'others do not see them'; end $$;
select pg_temp.as_user('M');
do $$ begin assert (select count(*) from activity where item_kind = 'person' and item_id <> pg_temp.id('M')) = 0, 'an admin sees only their own role changes'; end $$;

-- nobody can promote themselves
select pg_temp.as_user('U');
do $$ declare failed boolean := false; n int; begin
  begin update profiles set role = 'executive' where id = pg_temp.id('U'); get diagnostics n = row_count; exception when others then failed := true; end;
  assert failed or n = 0, 'U cannot change their own role';
  assert (select role from profiles where id = pg_temp.id('U')) = 'user';
  update profiles set display_name = 'Una' where id = pg_temp.id('U');   -- own name is still editable
end $$;
select pg_temp.as_user('M');
do $$ declare failed boolean := false; begin
  begin update profiles set role = 'executive' where id = pg_temp.id('M'); exception when others then failed := true; end;
  assert failed, 'M cannot promote themselves';
end $$;
-- a stranger signed out sees nothing
reset role; select set_config('request.uid', '', true);
set local role anon;
do $$ declare failed boolean := false; begin
  begin perform count(*) from projects; exception when others then failed := true; end;
  assert failed, 'anon cannot read projects';
end $$;
reset role;
do $$ begin raise notice 'roles_test: all assertions passed'; end $$;
rollback;
