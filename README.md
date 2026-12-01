# Meja Orbit

A home-screen web app (PWA). No framework, no build step: static files + Vercel serverless functions in `api/`.

- Slice 1: web push test (below).
- Slice 2: email-code login and a plain list of loops, saved in Supabase.

## Slice 2: login + database

- `app.js`: login (email -> 6-digit code) and the loops list. Uses Supabase from the browser with the anon key only.
- `api/config.js`: hands the page `SUPABASE_URL` + `SUPABASE_ANON_KEY`. Refuses to serve a service-role/secret key.
- `supabase/migrations/…_loops_and_events.sql`: the tables and Row Level Security policies. Run it in Supabase → SQL Editor.
- `scripts/dev.js`: local dev server. `npm run dev`, then open http://localhost:3000. Reads `.env.local`.

Env vars (Vercel → Project → Settings → Environment Variables, and `.env.local` locally):

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `SUPABASE_ANON_KEY` | the `anon` / publishable key from the same page. Never the `service_role` / secret key. |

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
