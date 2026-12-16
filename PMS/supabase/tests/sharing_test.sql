-- Sharing rules, run AS the signed-in role with three users (A owner, B assignee, C stranger).
-- Needs 0001 + 0002 + 0003 applied. One transaction, rolled back.
begin;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@x.org'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'b@x.org'),
  ('cccccccc-0000-0000-0000-000000000001', 'c@x.org');
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon;
insert into ids values ('A','aaaaaaaa-0000-0000-0000-000000000001'),('B','bbbbbbbb-0000-0000-0000-000000000001'),
  ('C','cccccccc-0000-0000-0000-000000000001'),
  ('P1','a0000000-0000-0000-0000-000000000001'),('P2','a0000000-0000-0000-0000-000000000002'),
  ('T1','b0000000-0000-0000-0000-000000000001'),('T2','b0000000-0000-0000-0000-000000000002'),
  ('T3','b0000000-0000-0000-0000-000000000003'),('T4','b0000000-0000-0000-0000-000000000004'),
  ('T5','b0000000-0000-0000-0000-000000000005');
create function pg_temp.id(n text) returns uuid language sql as $$ select id from ids where name = n $$;
create function pg_temp.as_user(n text) returns void language sql as $$ select set_config('request.uid', pg_temp.id(n)::text, true) $$;
grant execute on function pg_temp.id(text), pg_temp.as_user(text) to authenticated, anon;
-- profiles were created by the signup trigger
do $$ begin assert (select count(*) from profiles where email in ('a@x.org','b@x.org','c@x.org')) = 3, 'signup trigger creates profiles'; end $$;
set local role authenticated;

-- ===== A builds two projects with two tasks each, plus a dated task =====
select pg_temp.as_user('A');
insert into projects (id, name, quadrant, importance, effort, due_date) values
  (pg_temp.id('P1'), 'Alpha', 'B', 2, 2, '2099-01-01'), (pg_temp.id('P2'), 'Beta', 'B', 2, 2, '2099-01-01');
insert into tasks (id, project_id, title, quadrant, importance, effort, due_date) values
  (pg_temp.id('T1'), pg_temp.id('P1'), 'one',   'B', 2, 2, '2099-01-01'),
  (pg_temp.id('T2'), pg_temp.id('P1'), 'two',   'B', 2, 2, '2099-01-01'),
  (pg_temp.id('T3'), pg_temp.id('P2'), 'three', 'B', 2, 2, '2099-01-01'),
  (pg_temp.id('T4'), pg_temp.id('P2'), 'four',  'B', 2, 2, '2099-01-01'),
  (pg_temp.id('T5'), pg_temp.id('P1'), 'dated', 'B', 2, 2, quit_today() + 14);

do $$ begin
  assert (select id from find_user_by_email(' B@X.org ')) = pg_temp.id('B'), 'find by email, any case';
  assert (select count(*) from find_user_by_email('a@x.org')) = 0, 'cannot find yourself';
  assert (select count(*) from find_user_by_email('b')) = 0, 'no partial matches';
end $$;

-- A cannot assign to self, or hand over ownership
do $$ declare failed boolean := false; begin
  begin update tasks set assignee_id = pg_temp.id('A') where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assigning to yourself must fail';
  failed := false;
  begin update tasks set user_id = pg_temp.id('B') where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'changing the owner must fail';
end $$;

-- ===== A assigns T1 and T5 to B =====
update tasks set assignee_id = pg_temp.id('B') where id in (pg_temp.id('T1'), pg_temp.id('T5'));

-- A adds a holiday on the next weekday so owner-held holidays are tested
do $$ declare d date := quit_today() + 1; begin
  while extract(isodow from d) >= 6 loop d := d + 1; end loop;
  insert into holidays (day, name) values (d, 'test holiday');
end $$;
create temp table a_view as select id, code, business_days_left from tasks_ranked where id in (pg_temp.id('T1'), pg_temp.id('T5'));
grant select on a_view to authenticated;

-- ===== B (assignee of two tasks) =====
select pg_temp.as_user('B');
do $$ declare failed boolean := false; n integer; begin
  assert (select count(*) from tasks_ranked) = 2, 'B sees exactly the two assigned tasks';
  assert (select count(*) from tasks_ranked where id = pg_temp.id('T2')) = 0, 'B cannot see unassigned T2';
  assert (select count(*) from projects_ranked) = 0, 'B sees no projects';
  assert (select count(*) from projects) = 0, 'B cannot read the projects table';
  assert (select project_name from tasks_ranked where id = pg_temp.id('T1')) = 'Alpha', 'B sees the project name only';
  assert (select role from tasks_ranked where id = pg_temp.id('T1')) = 'assignee';
  assert (select owner_name from tasks_ranked where id = pg_temp.id('T1')) = 'a@x.org', 'B sees who assigned it';
  assert (select count(*) from profiles) = 2, 'B sees own and the assigner profile only';

  -- shared code and shared business days (A's holiday counts for B too)
  assert (select code from tasks_ranked where id = pg_temp.id('T1')) = (select code from a_view where id = pg_temp.id('T1')), 'same QUIT code';
  assert (select business_days_left from tasks_ranked where id = pg_temp.id('T5')) = (select business_days_left from a_view where id = pg_temp.id('T5')), 'same business-day count';

  -- allowed edits
  update tasks set status = '1IP', notes = 'working on it', est_completion_date = '2099-02-02' where id = pg_temp.id('T1');
  assert (select status from tasks where id = pg_temp.id('T1')) = '1IP', 'assignee can change status';

  -- forbidden edits
  begin update tasks set title = 'hacked' where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot rename'; failed := false;
  begin update tasks set due_date = '2000-01-01' where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot change the due date'; failed := false;
  begin update tasks set importance = 1 where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot change the QUIT digits'; failed := false;
  begin update tasks set assignee_id = pg_temp.id('C') where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot reassign'; failed := false;
  begin update tasks set closed_on = '2000-01-01' where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot set closed_on'; failed := false;
  begin update tasks set project_id = pg_temp.id('P2') where id = pg_temp.id('T1'); exception when others then failed := true; end;
  assert failed, 'assignee cannot move the task'; failed := false;
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('P1'), 'sneaky', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'assignee cannot add tasks to the project'; failed := false;
  begin update tasks set status = '1IP' where id = pg_temp.id('T2'); get diagnostics n = row_count; assert n = 0; exception when others then failed := true; end;
  assert not failed, 'update of an unseen task changes nothing';
  delete from tasks where id = pg_temp.id('T1'); get diagnostics n = row_count;
  assert n = 0, 'assignee cannot delete';
  begin update projects set status = 'CMP' where id = pg_temp.id('P1'); get diagnostics n = row_count; assert n = 0; exception when others then failed := true; end;
  assert not failed, 'assignee cannot touch an unshared project';

  -- completing closes it with the frozen urgency, stamped by the database
  update tasks set status = '5CP' where id = pg_temp.id('T1');
  assert (select closed_on from tasks where id = pg_temp.id('T1')) = quit_today(), 'closing stamps closed_on';
end $$;

-- ===== A sees B's changes =====
select pg_temp.as_user('A');
do $$ begin
  assert (select count(*) from tasks_ranked) = 5, 'A still sees all five tasks';
  assert (select assignee_name from tasks_ranked where id = pg_temp.id('T1')) = 'b@x.org';
  assert (select count(*) from activity where actor_id = pg_temp.id('B') and item_id = pg_temp.id('T1')
            and changes ? 'status') >= 1, 'A sees the status change B made';
  assert (select changes->'status'->>1 from activity where actor_id = pg_temp.id('B') and item_id = pg_temp.id('T1')
            order by id limit 1) = '1IP', 'activity records old and new value';
end $$;

-- ===== B sees that A assigned it =====
select pg_temp.as_user('B');
do $$ begin
  assert (select count(*) from activity where actor_id = pg_temp.id('A') and changes ? 'assignee_id') >= 1, 'B sees the assignment event';
end $$;

-- ===== C, a stranger, sees nothing =====
select pg_temp.as_user('C');
do $$ begin
  assert (select count(*) from tasks_ranked) = 0 and (select count(*) from projects_ranked) = 0, 'C sees no work';
  assert (select count(*) from activity) = 0, 'C sees no activity';
  assert (select count(*) from profiles) = 1, 'C sees only their own profile';
  assert (select count(*) from tasks) = 0 and (select count(*) from projects) = 0;
end $$;

-- ===== A assigns a whole project (P2) to B =====
select pg_temp.as_user('A');
update projects set assignee_id = pg_temp.id('B') where id = pg_temp.id('P2');
select pg_temp.as_user('B');
do $$ declare failed boolean := false; n integer; begin
  assert (select count(*) from projects_ranked) = 1, 'B sees the assigned project';
  assert (select count(*) from tasks_ranked where project_name = 'Beta') = 2, 'B sees all tasks of an assigned project';
  assert (select count(*) from tasks_ranked where id = pg_temp.id('T2')) = 0, 'but not tasks of other projects';
  update projects set status = 'PND', notes = 'checking' where id = pg_temp.id('P2');
  update tasks set status = '1VR' where id = pg_temp.id('T3');
  begin update projects set name = 'Renamed' where id = pg_temp.id('P2'); exception when others then failed := true; end;
  assert failed, 'project assignee cannot rename'; failed := false;
  begin update tasks set title = 'x' where id = pg_temp.id('T3'); exception when others then failed := true; end;
  assert failed, 'project assignee cannot rename its tasks'; failed := false;
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('P2'), 'sneaky', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'project assignee cannot add tasks'; failed := false;
  delete from projects where id = pg_temp.id('P2'); get diagnostics n = row_count;
  assert n = 0, 'project assignee cannot delete';
end $$;

-- ===== Declining =====
do $$ declare failed boolean := false; begin
  perform decline_assignment('task', pg_temp.id('T5'));
  assert (select count(*) from tasks_ranked where id = pg_temp.id('T5')) = 0, 'declined task disappears for B';
  begin perform decline_assignment('task', pg_temp.id('T2')); exception when others then failed := true; end;
  assert failed, 'cannot decline something not assigned to you';
end $$;
select pg_temp.as_user('A');
do $$ begin
  assert (select count(*) from tasks where id = pg_temp.id('T5') and assignee_id is null) = 1, 'declined task stays with A, unassigned';
  assert (select count(*) from activity where action = 'declined' and actor_id = pg_temp.id('B')) = 1, 'A is told it was declined';
end $$;

-- ===== A unassigns the project; B loses access =====
update projects set assignee_id = null where id = pg_temp.id('P2');
select pg_temp.as_user('B');
do $$ begin
  assert (select count(*) from projects_ranked) = 0 and (select count(*) from tasks_ranked where project_name = 'Beta') = 0, 'unassign removes access';
  assert (select count(*) from activity where action = 'changed' and changes ? 'assignee_id'
            and actor_id = pg_temp.id('A') and item_kind = 'project') >= 1, 'B was told about the unassignment';
end $$;

-- ===== Another user cannot attach a task to A's project, or read activity =====
select pg_temp.as_user('C');
do $$ declare failed boolean := false; begin
  begin insert into tasks (project_id, title, quadrant, importance, effort) values (pg_temp.id('P1'), 'intruder', 'B', 2, 2); exception when others then failed := true; end;
  assert failed, 'a stranger cannot add a task to someone else''s project';
end $$;

-- ===== Realtime publication =====
reset role;
do $$ begin
  assert (select count(*) from pg_publication_tables where pubname = 'supabase_realtime'
            and tablename in ('projects','tasks','activity')) = 3, 'tables are published to Realtime';
  raise notice 'SHARING TESTS PASSED';
end $$;
rollback;

-- Signed-out visitors cannot look anyone up or read new tables.
begin;
set local role anon;
do $$ declare failed boolean := false; begin
  begin perform * from find_user_by_email('a@x.org'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot look up users'; failed := false;
  begin perform 1 from profiles; exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot read profiles'; failed := false;
  begin perform 1 from activity; exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot read activity';
  raise notice 'SHARING ANON BLOCKED';
end $$;
rollback;
