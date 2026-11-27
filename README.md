# Meja: push test (slice 1)

A minimal PWA that proves web push works on iPhone from a home screen web app.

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
