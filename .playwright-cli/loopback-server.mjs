import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const origin = 'http://127.0.0.1:4175';
const dist = resolve('dist');
const user = {
  id: '00000000-0000-4000-8000-000000000005',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'p05@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};
const now = Math.floor(Date.now() / 1000);
const exp = now + 3600;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const token =
  b64({ alg: 'HS256', typ: 'JWT' }) +
  '.' +
  b64({ sub: user.id, aud: 'authenticated', role: 'authenticated', iat: now, exp }) +
  '.' +
  Buffer.from('fixture-only').toString('base64url');
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const json = (value, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body, 'utf8') > 4096) return json({ message: 'Fixture request too large' }, 413);
      }
      const data = JSON.parse(body);
      if (data.email !== user.email || data.password !== 'fixture-only-password') {
        return json({ message: 'Invalid fixture login' }, 400);
      }
      return json({
        access_token: token,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: exp,
        refresh_token: 'fixture-refresh',
        user,
      });
    }
    if (url.pathname === '/v1/me' || url.pathname === '/v1/billing/status' || url.pathname === '/auth/v1/user') {
      // This server is a disposable local fixture, not production auth.
      if (req.headers.authorization !== 'Bearer ' + token || Math.floor(Date.now() / 1000) >= exp) {
        return json({ message: 'Fixture authorization required' }, 401);
      }
      if (url.pathname === '/auth/v1/user') return json(user);
      if (url.pathname === '/v1/me') {
        return json({
          profile: {
            id: user.id,
            handle: 'p05-fixture',
            display_name: 'P05 fixture',
            account_status: 'active',
          },
        });
      }
      return json({
        active: true,
        subscription: null,
        effective_expires_at: new Date(Date.now() + 86400000).toISOString(),
      });
    }
    if (req.method !== 'GET') return json({ message: 'Unsupported fixture request' }, 404);
    const filePath = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!filePath.startsWith(dist + sep)) return json({ message: 'Invalid path' }, 400);
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': types[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

server.listen(4175, '127.0.0.1', () => {
  console.log('LOOPBACK_READY');
});
