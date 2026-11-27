import webpush from 'web-push';

// GET  /api/test-push -> { publicKey } so the page can subscribe
// POST /api/test-push -> body is a PushSubscription; sends "It works 🦆" straight back
export default async function handler(req, res) {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    return res.status(500).json({
      error: 'Missing VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY or VAPID_SUBJECT env var',
    });
  }

  if (req.method === 'GET') {
    return res.status(200).json({ publicKey: VAPID_PUBLIC_KEY });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let subscription = req.body;
  if (typeof subscription === 'string') {
    try {
      subscription = JSON.parse(subscription);
    } catch {
      return res.status(400).json({ error: 'Body is not valid JSON' });
    }
  }

  if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return res.status(400).json({ error: 'Body must be a PushSubscription (endpoint + keys)' });
  }

  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const payload = JSON.stringify({ title: 'Meja', body: 'It works 🦆', url: '/' });

  try {
    const result = await webpush.sendNotification(subscription, payload, { TTL: 60, urgency: 'high' });
    return res.status(200).json({ ok: true, statusCode: result.statusCode });
  } catch (err) {
    console.error('web-push failed', err.statusCode, err.body);
    return res.status(502).json({
      error: 'Push service rejected the push',
      statusCode: err.statusCode,
      details: err.body,
    });
  }
}
