-- Run after 0001_init.sql. Pins "today" to check tasks_ranked against the QUIT rules in SKILL.md.
-- Tests only: replaces quit_today() with a fixed date inside a rolled-back transaction.
begin;
insert into auth.users values ('00000000-0000-0000-0000-000000000001');
select set_config('request.uid','00000000-0000-0000-0000-000000000001', true);
create or replace function quit_today() returns date language sql stable as $$ select date '2026-12-22' $$;

insert into tasks (id, title, quadrant, importance, effort, due_date, pinned) values
 ('10000000-0000-0000-0000-000000000001','example due 12/24',      'B',2,2,'2026-12-24',false), -- 2 biz days -> B222
 ('10000000-0000-0000-0000-000000000002','overdue B',              'B',1,2,'2026-12-21',false), -- B012
 ('10000000-0000-0000-0000-000000000003','pinned stop-everything', 'B',1,1,null,       true),  -- B111
 ('10000000-0000-0000-0000-000000000004','pinned but overdue',     'B',3,3,'2026-12-18',true),  -- B033
 ('10000000-0000-0000-0000-000000000005','scheduled far',          'A',4,4,'2027-02-01',false), -- A444
 ('10000000-0000-0000-0000-000000000006','future no date',         'C',2,1,null,       false),  -- C421 (manual urgency 4)
 ('10000000-0000-0000-0000-000000000007','pending due today',      'D',1,2,'2026-12-22',false), -- D112
 ('10000000-0000-0000-0000-000000000008','done Tue, due 12/24',    'B',2,2,'2026-12-24',false);

-- Complete #8 on 12/22 (2 biz days to due -> frozen urgency 2), and an old one.
update tasks set completed_on = '2026-12-22' where id = '10000000-0000-0000-0000-000000000008';
insert into tasks (id, title, quadrant, importance, effort, due_date, completed_on, final_urgency) values
 ('10000000-0000-0000-0000-000000000009','done 12/15 (5 biz days ago, kept)','B',2,2,'2026-12-10','2026-12-15',3), -- final urgency 3 kept -> B322
 ('10000000-0000-0000-0000-00000000000a','done 12/10 (gone)',          'B',2,2,'2026-12-09','2026-12-10',3); -- 8 biz days: hidden

select code, title, is_done, business_days_left from tasks_ranked order by is_done, code;

do $$
declare got text; want text := 'A444,B012,B033,B111,B222,C421,D112,B222,B322';
begin
  select string_agg(code, ',' order by is_done, code) into got from tasks_ranked;
  if got <> want then raise exception 'ORDER MISMATCH got % want %', got, want; end if;
  if (select count(*) from tasks_ranked where title like 'done 12/10%') <> 0 then raise exception 'old completed task should be hidden'; end if;
  if purge_completed() <> 1 then raise exception 'purge should delete exactly the 12/10 task'; end if;
  raise notice 'VIEW TESTS PASSED';
end $$;
rollback;
