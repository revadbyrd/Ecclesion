-- Assignees adding their own private tasks (0004). A owns, B is assignee, C is a stranger, D a later assignee.
begin;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'a4@x.org'), ('bbbbbbbb-0000-0000-0000-0000000000a1', 'b4@x.org'),
  ('cccccccc-0000-0000-0000-0000000000a1', 'c4@x.org'), ('dddddddd-0000-0000-0000-0000000000a1', 'd4@x.org');
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
insert into ids values ('A','aaaaaaaa-0000-0000-0000-0000000000a1'),('B','bbbbbbbb-0000-0000-0000-0000000000a1'),
  ('C','cccccccc-0000-0000-0000-0000000000a1'),('D','dddddddd-0000-0000-0000-0000000000a1'),
  ('P','a0000000-0000-0000-0000-0000000000a1'),('Q','a0000000-0000-0000-0000-0000000000a2'),
  ('AT','b0000000-0000-0000-0000-0000000000a1'),('BT','b0000000-0000-0000-0000-0000000000a2');
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
create function pg_temp.as_user(n text) returns void language sql as $$ select set_config('request.uid', pg_temp.id(n)::text, true) $$;
grant execute on function pg_temp.id(text), pg_temp.as_user(text) to authenticated;
set local role authenticated;

-- A: project P (assigned to B) with one task AT; project Q (not shared)
select pg_temp.as_user('A');
insert into projects (id, name, quadrant, importance, effort, due_date) values
  (pg_temp.id('P'), 'Shared', 'B', 2, 2, '2099-01-01'), (pg_temp.id('Q'), 'Private', 'B', 2, 2, '2099-01-01');
insert into tasks (id, project_id, title, quadrant, importance, effort, due_date) values
  (pg_temp.id('AT'), pg_temp.id('P'), 'owner task', 'B', 2, 2, '2099-01-01');
update projects set assignee_id = pg_temp.id('B') where id = pg_temp.id('P');

-- B adds a task of their own
select pg_temp.as_user('B');
do $$ declare failed boolean := false; begin
  insert into tasks (id, project_id, title, quadrant, importance, effort) values
    (pg_temp.id('BT'), pg_temp.id('P'), 'my own task', 'B', 3, 1);
  assert (select count(*) from tasks_ranked) = 2, 'B sees the owner task and their own';
  assert (select project_name from tasks_ranked where id = pg_temp.id('BT')) = 'Shared';
  assert (select role from tasks_ranked where id = pg_temp.id('BT')) = 'owner', 'B owns their task';
  -- full control of their own task
  update tasks set title = 'renamed', importance = 2, due_date = '2099-02-02', notes = 'n' where id = pg_temp.id('BT');
  -- limited on the owner's task: status, notes, estimated completion are allowed
  update tasks set status = '1IP', notes = 'working', est_completion_date = '2099-01-01' where id = pg_temp.id('AT');
  begin update tasks set title = 'x' where id = pg_temp.id('AT'); exception when others then failed := true; end;
  assert failed, 'B cannot rename the owner task'; failed := false;
  begin update tasks set due_date = '2099-03-03' where id = pg_temp.id('AT'); exception when others then failed := true; end;
  assert failed, 'B cannot change the owner task due date'; failed := false;
  -- cannot file in a project they do not own or are not assigned
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('Q'), 'nope', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'B cannot add to an unshared project'; failed := false;
  -- cannot give a task to a third person, may give it to the owner
  begin update tasks set assignee_id = pg_temp.id('C') where id = pg_temp.id('BT'); exception when others then failed := true; end;
  assert failed, 'B cannot hand their task to a third person'; failed := false;
  begin insert into tasks (project_id, title, quadrant, importance, effort, assignee_id) values (pg_temp.id('P'), 'to c', 'B', 2, 2, pg_temp.id('C')); exception when others then failed := true; end;
  assert failed, 'B cannot create a task for a third person'; failed := false;
  -- cannot move a task into an unshared project
  begin update tasks set project_id = pg_temp.id('Q') where id = pg_temp.id('BT'); exception when others then failed := true; end;
  assert failed, 'B cannot move their task into an unshared project';
end $$;

-- A does not see B's task, nor an activity row about it
select pg_temp.as_user('A');
do $$ begin
  assert (select count(*) from tasks where id = pg_temp.id('BT')) = 0, 'A cannot see B''s private task';
  assert (select count(*) from tasks_ranked) = 1, 'A sees only their own task';
  assert (select open_tasks from projects_ranked where id = pg_temp.id('P')) = 1, 'A project count excludes B''s task';
  assert (select count(*) from activity where item_id = pg_temp.id('BT')) = 0, 'A gets no activity for B''s task';
  assert pms_foreign_task_count(pg_temp.id('P')) = 1, 'A can count (not read) tasks added by others';
  assert pms_foreign_task_count(pg_temp.id('Q')) = 0;
end $$;

-- C cannot read the count or the task
select pg_temp.as_user('C');
do $$ begin
  assert pms_foreign_task_count(pg_temp.id('P')) = 0, 'a stranger gets no count';
  assert (select count(*) from tasks) = 0;
end $$;

-- B hands a task to the owner: A sees it, in limited mode
select pg_temp.as_user('B');
update tasks set assignee_id = pg_temp.id('A') where id = pg_temp.id('BT');
select pg_temp.as_user('A');
do $$ declare failed boolean := false; begin
  assert (select count(*) from tasks where id = pg_temp.id('BT')) = 1, 'A sees a task B gave to them';
  update tasks set status = '1IP' where id = pg_temp.id('BT');
  begin update tasks set title = 'hijack' where id = pg_temp.id('BT'); exception when others then failed := true; end;
  assert failed, 'A is limited on a task B created';
end $$;
select pg_temp.as_user('B');
update tasks set assignee_id = null where id = pg_temp.id('BT');

-- A takes the project back and gives it to D: D must not see B's task; B still can
select pg_temp.as_user('A');
update projects set assignee_id = pg_temp.id('D') where id = pg_temp.id('P');
select pg_temp.as_user('D');
do $$ declare n int; begin
  assert (select count(*) from tasks) = 1, 'D sees only the owner task';
  assert (select count(*) from tasks where id = pg_temp.id('BT')) = 0, 'D cannot see B''s private task';
  update tasks set status = '1IP' where id = pg_temp.id('BT'); get diagnostics n = row_count;
  assert n = 0, 'D cannot touch B''s task';
end $$;
select pg_temp.as_user('B');
do $$ begin
  assert (select count(*) from tasks_ranked where id = pg_temp.id('BT')) = 1, 'B keeps their task after losing the project';
  assert (select project_name from tasks_ranked where id = pg_temp.id('BT')) = 'Shared', 'and still sees its project name';
  assert (select count(*) from tasks where id = pg_temp.id('AT')) = 0, 'but no longer the owner task';
  update tasks set title = 'still mine' where id = pg_temp.id('BT');
  update tasks set assignee_id = null where id = pg_temp.id('BT');
end $$;

-- A gives it back to B; B adds a second task; A deletes the project (owner has full control)
select pg_temp.as_user('A');
update projects set assignee_id = pg_temp.id('B') where id = pg_temp.id('P');
select pg_temp.as_user('B');
insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('P'), 'second', 'B', 2, 2);
do $$ declare n int; begin
  delete from projects where id = pg_temp.id('P'); get diagnostics n = row_count;
  assert n = 0, 'B cannot delete the project';
end $$;
select pg_temp.as_user('A');
delete from projects where id = pg_temp.id('P');
do $$ begin
  assert (select count(*) from tasks where project_id = pg_temp.id('P')) = 0;
  assert (select count(*) from activity where action = 'deleted' and item_kind = 'project' and item_id = pg_temp.id('P')) = 1,
    'one deletion row, not one per task';
  assert (select count(*) from activity where action = 'deleted' and item_kind = 'task' and item_title in ('owner task','still mine','second')) = 0,
    'no per-task deletion rows for a cascade';
end $$;
select pg_temp.as_user('B');
do $$ declare a activity; begin
  select * into a from activity where action = 'deleted' and item_kind = 'project' and item_id = pg_temp.id('P');
  assert a.id is not null, 'B is told the project was deleted';
  assert a.actor_name = 'a4@x.org', 'the notice names who deleted it';
  assert (a.changes->>'assignee_tasks_deleted')::int = 2, 'it counts the tasks B added';
  assert (a.changes->>'tasks_deleted')::int = 3;
end $$;
select pg_temp.as_user('D');
do $$ begin assert (select count(*) from activity where action = 'deleted') = 0, 'D, no longer assigned, hears nothing'; end $$;

reset role;
do $$ begin raise notice 'ASSIGNEE TASK TESTS PASSED'; end $$;
rollback;
