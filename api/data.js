// Données NoXi (un seul fichier privé dans Vercel Blob), réservé à la personne connectée.
const { get, put } = require('@vercel/blob');
const { configured, isLoggedIn, readBody } = require('./_lib/auth');

const KEY = 'noxi/state.json';
const MAX_BYTES = 2_000_000;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ error: 'not_configured' });
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'login' });

  try {
    if (req.method === 'GET') {
      const r = await get(KEY, { access: 'private', useCache: false }).catch(() => null);
      if (!r || !r.stream) return res.status(200).json({ state: null, updatedAt: 0 });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).send(await new Response(r.stream).text());
    }
    if (req.method === 'PUT') {
      const body = readBody(req);
      if (!body.state || typeof body.state !== 'object' || !body.state.months) return res.status(400).json({ error: 'bad_body' });
      const json = JSON.stringify({ state: body.state, updatedAt: Number(body.updatedAt) || Date.now() });
      if (json.length > MAX_BYTES) return res.status(413).json({ error: 'too_large' });
      await put(KEY, json, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json' });
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    console.error('data error', e);
    return res.status(500).json({ error: 'server' });
  }
};
