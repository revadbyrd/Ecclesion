-- Runs AS the signed-in role, the way the apps do. Needs 0001 + 0002 applied.
begin;
insert into auth.users values ('00000000-0000-0000-0000-0000000000c1') on conflict do nothing;
set local role authenticated;
select set_config('request.uid','00000000-0000-0000-0000-0000000000c1', true);

insert into projects (id, name, quadrant, importance, effort, due_date)
  values ('d0000000-0000-0000-0000-000000000001','Test project','B',2,3,'2099-01-01');
insert into tasks (project_id, title, quadrant, importance, effort, due_date, est_completion_date)
  values ('d0000000-0000-0000-0000-000000000001','Test task','B',2,2,'2099-01-01','2099-01-02');
update tasks set status = '1IP' where title = 'Test task';

do $$ begin
  assert (select count(*) from projects_ranked) = 1, 'projects_ranked readable';
  assert (select count(*) from tasks_ranked where project_name = 'Test project') = 1, 'tasks_ranked readable';
  assert (select count(*) from codes) = 44, 'codes readable';
  assert (select count(*) from task_filter_statuses) > 0, 'filters readable';
  perform purge_closed();
  begin
    update codes set caption = 'x';
    raise exception 'codes must not be writable';
  exception when insufficient_privilege then null; end;
  raise notice 'GRANT TESTS PASSED';
end $$;
rollback;

-- Signed-out (anon) visitors get nothing.
begin;
set local role anon;
do $$ begin
  begin perform 1 from projects_ranked; raise exception 'anon can read projects_ranked';
  exception when insufficient_privilege then null; end;
  begin perform 1 from codes; raise exception 'anon can read codes';
  exception when insufficient_privilege then null; end;
  raise notice 'ANON BLOCKED';
end $$;
rollback;
