// Local dev server: Vite for the app (with hot reload) and api/*.js run like
// Vercel does. Reads env vars from .env.local (never committed).
// Run with: npm run dev
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer as createVite } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const port = Number(process.env.PORT) || 3000;

const envFile = path.join(root, '.env.local');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const server = http.createServer();
const vite = await createVite({
  root,
  server: { middlewareMode: true, hmr: { server } },
  appType: 'spa',
});

server.on('request', async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/')) return vite.middlewares(req, res);

  const file = path.join(root, url.pathname + '.js');
  if (!file.startsWith(path.join(root, 'api')) || !fs.existsSync(file)) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); return res; };
  let body = '';
  for await (const chunk of req) body += chunk;
  try { req.body = body ? JSON.parse(body) : undefined; } catch { req.body = body; }
  const mod = await import(pathToFileURL(file).href + '?t=' + Date.now());
  return mod.default(req, res);
});

server.listen(port, () => console.log(`Orbit dev server on http://localhost:${port}`));
