-- Run this once in Supabase: SQL Editor > New query > paste > Run.
create table if not exists tracker_data (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
-- Lock the table. Only the server (which uses the service key) can read or write it.
alter table tracker_data enable row level security;
