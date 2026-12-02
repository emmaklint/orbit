-- Orbit, slice 3 UI: a planned date and a deadline on tasks, and anchors
-- (fixed points in a day, like "Pickup 15:30").
--
-- How to run: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> Run. Run it once.
--
-- Tasks get two separate dates (Emma, Dec 2):
--   * planned_for: the day you picked it for. Moving a task to another day
--     changes only this.
--   * deadline: when it's really due. Never changed by moving the task.
--
-- Privacy rules, same as before:
--   * anchors: each signed-in user can select/insert/update/delete ONLY their
--     own rows. Logged-out visitors get no access.

-- ---------------------------------------------------------------------------
-- tasks: planned date and deadline
-- ---------------------------------------------------------------------------
alter table public.tasks add column if not exists planned_for date;
alter table public.tasks add column if not exists deadline date;

create index if not exists tasks_user_planned_idx on public.tasks (user_id, planned_for);

-- ---------------------------------------------------------------------------
-- anchors
-- ---------------------------------------------------------------------------
create table public.anchors (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  day         date not null,
  at          time not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index anchors_user_day_idx on public.anchors (user_id, day);

create trigger anchors_set_updated_at
  before update on public.anchors
  for each row execute function public.set_updated_at();

alter table public.anchors enable row level security;

create policy "anchors: select own" on public.anchors
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "anchors: insert own" on public.anchors
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "anchors: update own" on public.anchors
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "anchors: delete own" on public.anchors
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.anchors from anon, authenticated;
grant select, insert, update, delete on public.anchors to authenticated;
