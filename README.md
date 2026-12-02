# Meja Orbit

A home-screen web app (PWA). React + Konsta UI (iOS look on iPhone, Material on Android) + Tailwind, built with Vite. Vercel serverless functions in `api/`.

- Slice 1: web push test (below).
- Slice 2: email-code login and a plain list of loops, saved in Supabase.
- Basics round (Dec 2 handoff): Loops tab with loop pages, inbox, capture, Today with pick-from-loops, swipe actions, undo toasts, task details. No styling of our own yet. Run `supabase/migrations/20261202120000_planned_date_and_anchors.sql` in Supabase → SQL Editor first.

Files in `src/`: `main.jsx` (startup, login, tabs), `loops.jsx` (Loops, loop page, inbox, task rows), `today.jsx`, `sheets.jsx` (capture, pick, details, move to loop), `settings.jsx`, `ui.jsx` (toasts, sheets as dialogs, swipe rows, edit in place), `stack.jsx` (page stack, edge swipe back), `nav.js` (Back button handling), `store.js` (all data access), `dev-db.js` (local test data). Static files (`sw.js`, `manifest.json`, `icons/`) live in `public/`.

## Slice 2: login + database

- `app.js`: login (email -> 6-digit code) and the loops list. Uses Supabase from the browser with the anon key only.
- `api/config.js`: hands the page `SUPABASE_URL` + `SUPABASE_ANON_KEY`. Refuses to serve a service-role/secret key.
- `supabase/migrations/…_loops_and_events.sql`: the tables and Row Level Security policies. Run it in Supabase → SQL Editor.
- `scripts/dev.js`: local dev server (Vite with hot reload, plus `api/`). `npm install`, `npm run dev`, then open http://localhost:3000. Reads `.env.local`. Add `?theme=ios` or `?theme=material` to check either look.
- Local test mode: on localhost the app skips login and uses fake data kept in the browser (`dev-db.js`). Settings → Reset test data starts over. Open http://localhost:3000/?login to use your real account. Never active on a deployed site.

Env vars (Vercel → Project → Settings → Environment Variables, and `.env.local` locally):

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `SUPABASE_ANON_KEY` | the `anon` / publishable key from the same page. Never the `service_role` / secret key. |

## MCP: let AI apps use Orbit

`api/mcp.js` is an MCP server (Streamable HTTP, stateless) at `/api/mcp`. Claude, ChatGPT and other AI apps can use it to work with your Orbit.

Tools: `list_loops`, `list_sparks`, `add_spark`, `add_task`, `add_loop`, `complete_task`, `move_task`, `set_loop_distance`. Nothing can be deleted through it. Day planning isn't in yet.

How it stays private:
- You create an **AI key** in the app (Loops → scroll down → AI assistants). It's shown once. Only its SHA-256 hash is stored (`mcp_tokens`).
- The AI app sends the key as `Authorization: Bearer orbit_…`. The server uses only the public anon key and passes the AI key to the `mcp_*` database functions. Each function resolves the key to one user and only touches that user's rows.
- Removing a key in the app cuts that AI app off immediately.

Setup: run `supabase/migrations/20261202000000_mcp_keys_and_tools.sql` in Supabase → SQL Editor, then deploy. No new env vars.

Connect Claude Code (the app shows this command with your URL and key filled in):

```bash
claude mcp add --transport http orbit https://YOUR-DOMAIN/api/mcp --header "Authorization: Bearer orbit_…"
```

Other apps that let you set a URL and a header (Claude Desktop via config, Cursor, etc.) work the same way. Claude.ai and ChatGPT connectors need OAuth sign-in instead of a pasted key; that's the next slice.

## Slice 1: push test

- `index.html`: one button, "Turn on notifications"
- `sw.js`: shows a notification on `push`
- `manifest.json` + `icons/`: `display: standalone`, name, icon
- `api/test-push.js`: `GET` returns the public VAPID key, `POST` takes a PushSubscription and immediately pushes "It works 🦆" back

## Env vars (Vercel → Project → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY` | from `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | from the same command, keep secret |
| `VAPID_SUBJECT` | `mailto:you@yourdomain` (Apple rejects placeholder addresses) |

Redeploy after adding or changing them.

## Testing on iPhone (iOS 16.4+)

1. Open the deployed URL in Safari.
2. Share, then Add to Home Screen, then Add.
3. Open Meja from the home screen (not from Safari).
4. Tap "Turn on notifications" and choose Allow.
5. The notification arrives within a few seconds.
