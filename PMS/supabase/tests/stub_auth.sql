-- Minimal stand-in for Supabase's auth schema, so the migration and tests run on plain PostgreSQL.
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
grant usage on schema public to anon;

-- Supabase has this publication; the migration adds its tables to it.
do $$ begin create publication supabase_realtime; exception when duplicate_object then null; end $$;
