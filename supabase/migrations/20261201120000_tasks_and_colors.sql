-- Orbit, slice 3: tasks, loop colours, and distance "close" renamed to "now".
-- Tasks without a loop (loop_id is null) are captured items waiting to be sorted.
--
-- How to run: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> Run. Run it once. Same privacy rules as before:
--   * tasks: each signed-in user can select/insert/update/delete ONLY their own
--     rows, and can only attach tasks to loops they own (or to no loop).
--   * Logged-out visitors get no access.

-- ---------------------------------------------------------------------------
-- loops: distance close -> now, plus a colour
-- ---------------------------------------------------------------------------
alter table public.loops drop constraint if exists loops_distance_check;
update public.loops set distance = 'now' where distance = 'close';
alter table public.loops alter column distance set default 'now';
alter table public.loops
  add constraint loops_distance_check check (distance in ('now', 'soon', 'resting'));

alter table public.loops
  add column color text not null default 'coral'
  check (color in ('coral', 'orange', 'blue', 'lime', 'pink'));

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  loop_id     uuid references public.loops (id) on delete cascade, -- null = in Capture
  title       text not null check (char_length(title) between 1 and 500),
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index tasks_user_id_idx on public.tasks (user_id);
create index tasks_loop_id_idx on public.tasks (loop_id);

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

alter table public.tasks enable row level security;

create policy "tasks: select own" on public.tasks
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "tasks: insert own, into own loop" on public.tasks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (loop_id is null
         or exists (select 1 from public.loops l where l.id = loop_id and l.user_id = (select auth.uid())))
  );

create policy "tasks: update own, within own loops" on public.tasks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (loop_id is null
         or exists (select 1 from public.loops l where l.id = loop_id and l.user_id = (select auth.uid())))
  );

create policy "tasks: delete own" on public.tasks
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.tasks from anon, authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
