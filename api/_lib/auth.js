// Connexion NoXi : un seul compte, défini par les variables d'environnement
// NOXI_USER et NOXI_PASSWORD (à régler dans Vercel). NOXI_SECRET signe la session.
const { createHmac, timingSafeEqual } = require('node:crypto');

const COOKIE = 'noxi_session';
const MAX_AGE = 180 * 24 * 3600; // 6 mois

const secret = () => process.env.NOXI_SECRET || '';
const configured = () => !!(process.env.NOXI_USER && process.env.NOXI_PASSWORD && secret());

// comparaison à durée constante (via HMAC pour égaliser les longueurs)
function same(a, b) {
  const h = v => createHmac('sha256', secret()).update(String(v)).digest();
  return timingSafeEqual(h(a), h(b));
}

function checkCredentials(user, password) {
  if (!configured()) return false;
  const u = same(String(user || '').trim().toLowerCase(), process.env.NOXI_USER.trim().toLowerCase());
  const p = same(String(password || ''), process.env.NOXI_PASSWORD);
  return u && p;
}

const sign = exp => createHmac('sha256', secret()).update('noxi:' + exp).digest('hex');

function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Strict${secure()}`;
}
const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict${secure()}`;
const secure = () => (process.env.NOXI_DEV ? '' : '; Secure');

function isLoggedIn(req) {
  if (!configured()) return false;
  const raw = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  const expected = sign(exp);
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  return body || {};
}

module.exports = { configured, checkCredentials, sessionCookie, clearCookie, isLoggedIn, readBody };
