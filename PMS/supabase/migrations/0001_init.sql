-- PMS initial schema. Every row belongs to one user; RLS enforces it.

create type task_status as enum ('todo', 'doing', 'done', 'dropped');

create table projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  color       text,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table tasks (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id       uuid references projects(id) on delete set null,
  title            text not null check (length(trim(title)) > 0),
  notes            text,
  urgent           boolean not null default false,
  important        boolean not null default false,
  -- 1 Do now, 2 Schedule, 3 Delegate, 4 Eliminate
  quadrant         smallint generated always as (
                     case when urgent and important then 1
                          when important then 2
                          when urgent then 3
                          else 4 end) stored,
  status           task_status not null default 'todo',
  due_at           timestamptz,
  estimate_minutes integer check (estimate_minutes > 0),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table time_blocks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id    uuid references tasks(id) on delete cascade,
  title      text,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index tasks_user_status_idx on tasks (user_id, status, quadrant, due_at);
create index tasks_project_idx on tasks (project_id);
create index time_blocks_user_start_idx on time_blocks (user_id, starts_at);

-- Keep updated_at / completed_at in step.
create function tasks_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and old.status is distinct from 'done' then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end $$;

create trigger tasks_touch_trg before update on tasks
  for each row execute function tasks_touch();

-- Row Level Security: users see and change only their own rows.
alter table projects    enable row level security;
alter table tasks       enable row level security;
alter table time_blocks enable row level security;

create policy "own projects"    on projects    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own tasks"       on tasks       for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own time blocks" on time_blocks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
