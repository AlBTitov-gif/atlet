import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.ATLET_PORT || 3000);
const host = process.env.ATLET_HOST || '0.0.0.0';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid ATLET_PORT');
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.bin':'application/octet-stream', '.webmanifest':'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  try {
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const allowed = ['/', '/index.html', '/atlet.html', '/manifest.webmanifest', '/sw.js'].includes(name) || /^\/(?:js|css|icons|assets)\//.test(name);
    const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!allowed || !file.startsWith(root) || name.includes('..') || name.includes('\\')) { res.writeHead(404); res.end(); return; }
    const stat = await fs.stat(file);
    if (!stat.isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store' });
    res.end(req.method === 'HEAD' ? undefined : await fs.readFile(file));
  } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
});
server.listen(port, host, () => console.log(`Atlet preview: http://${host}:${port}`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
