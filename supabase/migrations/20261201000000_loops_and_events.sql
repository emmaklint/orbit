-- Meja Orbit, slice 2: loops + events, locked down with Row Level Security.
--
-- How to run: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> Run. Safe to read top to bottom; nothing else is set up anywhere.
--
-- Privacy rules this file enforces:
--   * loops:  each signed-in user can select/insert/update/delete ONLY their own rows.
--   * events: each signed-in user can insert ONLY their own events, and nobody can
--             read, change or delete events through the app's API.
--   * Logged-out visitors (the "anon" role) get no access to either table.
--   * events has no content columns, and event_type is limited to short
--     snake_case names (like "signed_in") so free text can't be smuggled in.

-- ---------------------------------------------------------------------------
-- loops
-- ---------------------------------------------------------------------------
create table public.loops (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 500),
  distance    text not null default 'close' check (distance in ('close', 'soon', 'resting')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index loops_user_id_idx on public.loops (user_id);

-- Keep updated_at current on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger loops_set_updated_at
  before update on public.loops
  for each row execute function public.set_updated_at();

alter table public.loops enable row level security;

create policy "loops: select own" on public.loops
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "loops: insert own" on public.loops
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "loops: update own" on public.loops
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "loops: delete own" on public.loops
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- events (write-only analytics, no content ever)
-- ---------------------------------------------------------------------------
create table public.events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_type  text not null check (event_type ~ '^[a-z][a-z0-9_]{0,39}$'),
  created_at  timestamptz not null default now()
);

create index events_user_id_idx on public.events (user_id);

alter table public.events enable row level security;

-- Insert only. There are deliberately NO select, update or delete policies,
-- so with RLS on, those are denied for everyone using the app's keys.
create policy "events: insert own" on public.events
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Table permissions (belt and braces on top of RLS)
-- ---------------------------------------------------------------------------
revoke all on public.loops  from anon, authenticated;
revoke all on public.events from anon, authenticated;

grant select, insert, update, delete on public.loops to authenticated;
grant insert on public.events to authenticated;
