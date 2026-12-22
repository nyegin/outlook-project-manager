// Geliştirme için basit statik sunucu. Bağımlılık yok.
// node server.js          -> http://localhost:3000 (tarayıcıda deneme)
// node server.js --https  -> https://localhost:3443 (Outlook'a yükleyip deneme; önce: npm run certs)
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs');
const port = Number(process.env.PORT || (process.argv.includes('--https') ? 3443 : 3000));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.xml': 'application/xml', '.ico': 'image/x-icon'
};

function handler(req, res) {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (url.includes('\0')) { res.writeHead(400); return res.end(); }
  let file = path.normalize(path.join(root, url));
  const rel = path.relative(root, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Bulunamadı'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}

if (process.argv.includes('--https')) {
  const dir = path.join(os.homedir(), '.office-addin-dev-certs');
  const opts = { key: fs.readFileSync(path.join(dir, 'localhost.key')), cert: fs.readFileSync(path.join(dir, 'localhost.crt')) };
  https.createServer(opts, handler).listen(port, '127.0.0.1', () => console.log(`https://localhost:${port}`));
} else {
  http.createServer(handler).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
