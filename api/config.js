// GET /api/config -> { supabaseUrl, supabaseAnonKey }
//
// The page has no build step, so it reads its public Supabase settings from here.
// Both values are public by design (they ship to every browser); Row Level
// Security in the database is what protects the data.
//
// Safety net: refuse to serve anything that looks like the secret service role
// key, so a mix-up in Vercel settings can never leak it to browsers.
export default function handler(req, res) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    return res.status(500).json({ error: 'Missing SUPABASE_URL or SUPABASE_ANON_KEY env var' });
  }

  if (looksSecret(key)) {
    return res.status(500).json({
      error: 'SUPABASE_ANON_KEY holds a secret/service role key. Use the anon (or publishable) key instead.',
    });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ supabaseUrl: url, supabaseAnonKey: key });
}

export function looksSecret(key) {
  if (key.startsWith('sb_secret_')) return true;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload.role !== 'anon';
  } catch {
    return true;
  }
}
