// Serveur local : sert l'appli et fait tourner /api sans Vercel.
// Le stockage Blob est remplacé par des fichiers dans dev/.data.
// Identifiants de test (local uniquement) : voir dev/dev.env.example.
//
//   npm run dev   →   http://localhost:4793
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(__dirname, '.data');
const PORT = Number(process.env.PORT) || 4793;

// variables de dev (jamais utilisées en production)
for (const line of fs.readFileSync(path.join(__dirname, 'dev.env.example'), 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const blobFile = p => path.join(DATA_DIR, decodeURIComponent(p));
const fakeBlob = {
  async get(p) {
    if (!fs.existsSync(blobFile(p))) return null;
    return { statusCode: 200, stream: new Response(fs.readFileSync(blobFile(p))).body };
  },
  async put(p, body) {
    fs.mkdirSync(path.dirname(blobFile(p)), { recursive: true });
    fs.writeFileSync(blobFile(p), body);
    return { pathname: p };
  },
};
const blobModule = require.resolve('@vercel/blob');
require.cache[blobModule] = { id: blobModule, filename: blobModule, loaded: true, exports: fakeBlob };

const ROUTES = { '/api/login': 'api/login.js', '/api/data': 'api/data.js', '/api/bilan': 'api/bilan.js' };
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

const readBody = req => new Promise((ok, ko) => {
  const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => ok(Buffer.concat(chunks).toString('utf8'))); req.on('error', ko);
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const route = ROUTES[url.pathname.replace(/\/$/, '')];
    if (route) {
      req.query = Object.fromEntries(url.searchParams);
      const raw = await readBody(req);
      req.body = raw ? JSON.parse(raw) : undefined;
      res.status = c => { res.statusCode = c; return res; };
      res.json = p => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(p)); };
      res.send = p => res.end(p);
      return await require(path.join(ROOT, route))(req, res);
    }
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.join(ROOT, rel);
    const hidden = rel.split('/').some(p => p.startsWith('.') || p === 'node_modules' || p === 'dev' || p === 'api');
    if (!file.startsWith(ROOT) || hidden || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end('Erreur serveur');
  }
}).listen(PORT, () => console.log(`NoXi (dev) : http://localhost:${PORT}`));
