const { configured, checkCredentials, sessionCookie, clearCookie, isLoggedIn, readBody } = require('./_lib/auth');

const wait = ms => new Promise(r => setTimeout(r, ms));

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ error: 'not_configured' });

  if (req.method === 'GET') return res.status(200).json({ loggedIn: isLoggedIn(req) });

  if (req.method === 'DELETE') { // déconnexion
    res.setHeader('Set-Cookie', clearCookie());
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST') {
    const { user, password } = readBody(req);
    if (!checkCredentials(user, password)) {
      await wait(900); // freine les essais en rafale
      return res.status(401).json({ error: 'bad_credentials' });
    }
    res.setHeader('Set-Cookie', sessionCookie());
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ error: 'method' });
};
