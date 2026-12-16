-- Run after 0001_init.sql (and stub_auth.sql outside Supabase).
-- Pins "today" to 2026-12-22 (a Tuesday) and checks projects/tasks against the QUIT rules in SKILL.md.
-- Everything happens in one transaction that is rolled back.
begin;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
select set_config('request.uid','00000000-0000-0000-0000-000000000001', true);
create or replace function quit_today() returns date language sql stable as $$ select date '2026-12-22' $$;

-- Codes seeded exactly as given.
do $$ begin
  assert (select count(*) from codes) = 44, 'expected 44 code rows (43 from Bishop + Overdue)';
  assert (select caption from codes where code_type='PMS.TaskStatus' and code='4RV') = 'Awaiting Review';
  assert (select caption from codes where code_type='PMS.ProjectStatus' and code='PND') = 'Pending/On Hold';
end $$;

insert into projects (id, name, quadrant, importance, effort, due_date) values
  ('a0000000-0000-0000-0000-000000000001','Website relaunch','A',2,3,'2026-12-24'),  -- 2 biz days -> A223
  ('a0000000-0000-0000-0000-000000000002','Overdue project', 'B',1,2,'2026-12-21');  -- B012
insert into projects (id, name, quadrant, importance, effort, due_date, status) values
  ('a0000000-0000-0000-0000-000000000003','Finished project','B',2,2,'2026-12-30','CMP'); -- closed today, frozen urgency 3

insert into tasks (id, project_id, title, quadrant, importance, effort, due_date, est_completion_date, pinned, status) values
  ('b0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','Draft pages',  'B',2,2,'2026-12-24','2026-12-28',false,'1IP'), -- B222, est late
  ('b0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','Stop-everything','B',1,1,null,null,true,'2IQ'),               -- B111
  ('b0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000001','Overdue pinned','B',3,3,'2026-12-18',null,true,'4AR'),         -- B033
  ('b0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000001','Far scheduled',  'A',4,4,'2027-02-01',null,false,'2FU'),      -- A444
  ('b0000000-0000-0000-0000-000000000005','a0000000-0000-0000-0000-000000000001','Future idea',    'C',2,1,null,null,false,'2IQ'),              -- C421
  ('b0000000-0000-0000-0000-000000000006','a0000000-0000-0000-0000-000000000001','Waiting on bank','D',1,2,'2026-12-22',null,false,'4HD');      -- D112

-- Close one task today (frozen urgency 2), and add one closed 5 and one closed 8 business days ago.
update tasks set status = '5CP' where id = 'b0000000-0000-0000-0000-000000000001';
insert into tasks (project_id, title, quadrant, importance, effort, due_date, status, closed_on, final_urgency) values
  ('a0000000-0000-0000-0000-000000000001','closed 12/15','B',2,2,'2026-12-10','5CL','2026-12-15',3),  -- 5 biz days: kept
  ('a0000000-0000-0000-0000-000000000001','closed 12/10','B',2,2,'2026-12-09','5CP','2026-12-10',3);  -- 8 biz days: hidden

do $$
declare got text; want text;
begin
  -- Tasks: open sorted by code, then closed sorted by code.
  select string_agg(code, ',' order by is_done, code) into got from tasks_ranked;
  want := 'A444,B033,B111,C421,D112,B222,B322';
  assert got = want, format('TASK ORDER got %s want %s', got, want);
  assert (select count(*) from tasks_ranked where title = 'closed 12/10') = 0, 'old closed task should be hidden';
  assert (select closed_on from tasks where id='b0000000-0000-0000-0000-000000000001') = '2026-12-22', 'closed_on stamped';
  assert (select est_late from tasks_ranked where id='b0000000-0000-0000-0000-000000000001') = false, 'closed task is never late';

  -- Projects.
  select string_agg(code, ',' order by is_done, code) into got from projects_ranked;
  want := 'A223,B012,B322';
  assert got = want, format('PROJECT ORDER got %s want %s', got, want);
  assert (select open_tasks from projects_ranked where name='Website relaunch') = 5, 'open task count';

  -- Reopening clears the stamp and un-freezes urgency.
  update tasks set status = '1IP' where id='b0000000-0000-0000-0000-000000000001';
  assert (select closed_on from tasks where id='b0000000-0000-0000-0000-000000000001') is null, 'reopen clears closed_on';
  assert (select code from tasks_ranked where id='b0000000-0000-0000-0000-000000000001') = 'B222', 'reopened task live urgency';
  assert (select est_late from tasks_ranked where id='b0000000-0000-0000-0000-000000000001') = true, 'est after due is flagged';

  -- Filters.
  assert (select count(*) from task_filter_statuses where filter_code='INC') = 13, 'INC = all but cancelled/completed';
  assert (select array_agg(status order by status) from task_filter_statuses where filter_code='CLS') = array['5CL','5CP'];

  -- Bad status codes are rejected (project status on a task and vice versa).
  begin
    update tasks set status = 'CMP' where id='b0000000-0000-0000-0000-000000000001';
    raise exception 'project status accepted on a task';
  exception when foreign_key_violation then null; end;
  begin
    update projects set status = '5CP' where id='a0000000-0000-0000-0000-000000000001';
    raise exception 'task status accepted on a project';
  exception when foreign_key_violation then null; end;

  -- Purge: removes the 12/10 task only; the closed project stays while it still has tasks.
  assert purge_closed() = 1, 'purge should remove exactly one row';
end $$;

-- A closed project with no tasks, closed 8 business days ago, is purged; one with tasks is not.
insert into projects (id, name, quadrant, importance, effort, status, closed_on, final_urgency) values
  ('a0000000-0000-0000-0000-000000000009','Old closed empty','B',2,2,'CNC','2026-12-10',4);
do $$ begin
  assert (select count(*) from projects_ranked where name='Old closed empty') = 0, 'old closed project hidden';
  assert purge_closed() = 1, 'old empty closed project purged';
  raise notice 'ALL TESTS PASSED';
end $$;
rollback;
