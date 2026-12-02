-- Orbit, MCP slice 1: AI keys, and the functions the MCP server (api/mcp.js) calls.
--
-- How to run: Supabase dashboard -> SQL Editor -> New query -> paste this whole
-- file -> Run. Run it once.
--
-- How it works:
--   * In the app (Loops -> bottom -> AI assistants) you create an "AI key". The
--     key is shown once; only its SHA-256 hash is stored here.
--   * An AI app (Claude, ChatGPT, ...) sends that key to /api/mcp. The server
--     holds no secret of its own: it uses the public anon key and passes the AI
--     key into the mcp_* functions below.
--   * Each mcp_* function turns the key into a user id, and only ever reads or
--     changes that user's loops and tasks. A wrong or removed key gets nothing.
--   * The functions can add and change things but never delete loops or tasks.
--
-- Privacy rules this file enforces:
--   * mcp_tokens: users can list and remove their own keys, never see any hash,
--     and can only create keys through create_mcp_token() (max 10 each).
--   * Logged-out visitors can call the mcp_* functions, but they do nothing
--     without a valid key (64 random hex characters, not guessable).
--   * mcp_user() (key -> user id) can't be called from outside at all.

-- ---------------------------------------------------------------------------
-- mcp_tokens
-- ---------------------------------------------------------------------------
create table public.mcp_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 100),
  token_hash    bytea not null unique,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

create index mcp_tokens_user_id_idx on public.mcp_tokens (user_id);

alter table public.mcp_tokens enable row level security;

create policy "mcp_tokens: select own" on public.mcp_tokens
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "mcp_tokens: delete own" on public.mcp_tokens
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.mcp_tokens from anon, authenticated;
-- Column list on purpose: token_hash is never readable through the API.
grant select (id, name, created_at, last_used_at) on public.mcp_tokens to authenticated;
grant delete on public.mcp_tokens to authenticated;

-- Create a key for the signed-in user. Returns the key; it can't be shown again.
create function public.create_mcp_token(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tok text;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if (select count(*) from public.mcp_tokens where user_id = uid) >= 10 then
    raise exception 'You already have 10 AI keys. Remove one first.';
  end if;
  tok := 'orbit_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.mcp_tokens (user_id, name, token_hash)
  values (uid, btrim(p_name), sha256(convert_to(tok, 'UTF8')));
  return tok;
end;
$$;

-- ---------------------------------------------------------------------------
-- Key -> user id. Internal only.
-- ---------------------------------------------------------------------------
create function public.mcp_user(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  update public.mcp_tokens
     set last_used_at = now()
   where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8'))
  returning user_id into uid;
  if uid is null then
    raise exception 'This Orbit AI key is wrong or has been removed. Create a new one in Orbit.'
      using errcode = '28000';
  end if;
  return uid;
end;
$$;

-- Small JSON helpers, so every tool returns the same shapes.
create function public.mcp_task_json(t public.tasks)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'loop_id', t.loop_id, 'done', t.done_at is not null);
$$;

create function public.mcp_loop_json(l public.loops)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('id', l.id, 'name', l.name, 'distance', l.distance, 'color', l.color);
$$;

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

-- Loops (optionally only one distance), each with its open tasks.
create function public.mcp_list_loops(p_token text, p_distance text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
begin
  return (
    select coalesce(jsonb_agg(
      public.mcp_loop_json(l) || jsonb_build_object('open_tasks', (
        select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title) order by t.created_at), '[]'::jsonb)
        from public.tasks t
        where t.loop_id = l.id and t.done_at is null
      ))
      order by array_position(array['now', 'soon', 'resting'], l.distance), l.created_at
    ), '[]'::jsonb)
    from public.loops l
    where l.user_id = uid
      and (p_distance is null or l.distance = p_distance)
  );
end;
$$;

-- Open sparks (captured, not in a loop yet), newest first.
create function public.mcp_list_sparks(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
begin
  return (
    select coalesce(jsonb_agg(public.mcp_task_json(t) order by t.created_at desc), '[]'::jsonb)
    from (
      select * from public.tasks
      where user_id = uid and loop_id is null and done_at is null
      order by created_at desc
      limit 200
    ) t
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes
-- ---------------------------------------------------------------------------

create function public.mcp_add_spark(p_token text, p_title text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  t public.tasks;
begin
  insert into public.tasks (user_id, loop_id, title)
  values (uid, null, btrim(p_title))
  returning * into t;
  return public.mcp_task_json(t);
end;
$$;

create function public.mcp_add_task(p_token text, p_loop_id uuid, p_title text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  t public.tasks;
begin
  if not exists (select 1 from public.loops where id = p_loop_id and user_id = uid) then
    raise exception 'No loop with that id. Use list_loops to find it.';
  end if;
  insert into public.tasks (user_id, loop_id, title)
  values (uid, p_loop_id, btrim(p_title))
  returning * into t;
  return public.mcp_task_json(t);
end;
$$;

-- New loop. Without a colour it gets the one used least so far.
create function public.mcp_add_loop(p_token text, p_name text, p_distance text default 'soon', p_color text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  v_color text := p_color;
  l public.loops;
begin
  if p_distance not in ('now', 'soon', 'resting') then
    raise exception 'distance must be now, soon or resting';
  end if;
  if v_color is null then
    select x.c into v_color
    from unnest(array['coral', 'orange', 'blue', 'lime', 'pink']) with ordinality as x(c, i)
    order by (select count(*) from public.loops where user_id = uid and color = x.c), x.i
    limit 1;
  elsif v_color not in ('coral', 'orange', 'blue', 'lime', 'pink') then
    raise exception 'color must be coral, orange, blue, lime or pink';
  end if;
  insert into public.loops (user_id, name, distance, color)
  values (uid, btrim(p_name), p_distance, v_color)
  returning * into l;
  return public.mcp_loop_json(l);
end;
$$;

-- Mark a task done (or not done again).
create function public.mcp_set_task_done(p_token text, p_task_id uuid, p_done boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  t public.tasks;
begin
  update public.tasks
     set done_at = case when p_done then coalesce(done_at, now()) else null end
   where id = p_task_id and user_id = uid
  returning * into t;
  if t.id is null then
    raise exception 'No task with that id.';
  end if;
  return public.mcp_task_json(t);
end;
$$;

-- Move a task or spark into a loop. p_loop_id null sends it back to sparks.
create function public.mcp_move_task(p_token text, p_task_id uuid, p_loop_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  t public.tasks;
begin
  if p_loop_id is not null
     and not exists (select 1 from public.loops where id = p_loop_id and user_id = uid) then
    raise exception 'No loop with that id. Use list_loops to find it.';
  end if;
  update public.tasks
     set loop_id = p_loop_id
   where id = p_task_id and user_id = uid
  returning * into t;
  if t.id is null then
    raise exception 'No task with that id.';
  end if;
  return public.mcp_task_json(t);
end;
$$;

create function public.mcp_set_loop_distance(p_token text, p_loop_id uuid, p_distance text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := public.mcp_user(p_token);
  l public.loops;
begin
  if p_distance not in ('now', 'soon', 'resting') then
    raise exception 'distance must be now, soon or resting';
  end if;
  update public.loops
     set distance = p_distance
   where id = p_loop_id and user_id = uid
  returning * into l;
  if l.id is null then
    raise exception 'No loop with that id. Use list_loops to find it.';
  end if;
  return public.mcp_loop_json(l);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can call what. Supabase grants new functions to everyone by default,
-- so take it all back first, then hand out exactly what's needed.
-- ---------------------------------------------------------------------------
revoke execute on function
  public.create_mcp_token(text),
  public.mcp_user(text),
  public.mcp_task_json(public.tasks),
  public.mcp_loop_json(public.loops),
  public.mcp_list_loops(text, text),
  public.mcp_list_sparks(text),
  public.mcp_add_spark(text, text),
  public.mcp_add_task(text, uuid, text),
  public.mcp_add_loop(text, text, text, text),
  public.mcp_set_task_done(text, uuid, boolean),
  public.mcp_move_task(text, uuid, uuid),
  public.mcp_set_loop_distance(text, uuid, text)
from public, anon, authenticated;

-- Signed-in users (the app) create keys.
grant execute on function public.create_mcp_token(text) to authenticated;

-- The MCP server calls these with the anon key + an AI key.
grant execute on function
  public.mcp_list_loops(text, text),
  public.mcp_list_sparks(text),
  public.mcp_add_spark(text, text),
  public.mcp_add_task(text, uuid, text),
  public.mcp_add_loop(text, text, text, text),
  public.mcp_set_task_done(text, uuid, boolean),
  public.mcp_move_task(text, uuid, uuid),
  public.mcp_set_loop_distance(text, uuid, text)
to anon;
