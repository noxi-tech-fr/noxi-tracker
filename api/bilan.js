// Bilan IA de la semaine.
// Le code (app.js) calcule les chiffres de la semaine, Gemini les met en mots,
// et c'est la personne qui décide de garder le bilan ou non.
const { configured, isLoggedIn, readBody } = require('./_lib/auth');
const { generateJson } = require('./_lib/gemini');

const MAX_BYTES = 12_000;
const cut = (s, n) => String(s ?? '').slice(0, n);

function buildPrompt(stats) {
  return `Tu es le coach bienveillant de NoXi, un tracker de productivité.
Voici les chiffres d'UNE semaine, déjà calculés par l'appli (JSON). Ne recalcule rien, n'invente aucun chiffre :
cite uniquement ceux qui sont fournis. Les valeurs null veulent dire « pas renseigné ».

${JSON.stringify(stats)}

Rédige un bilan court, en français, en tutoyant, ton chaleureux mais honnête, sans culpabiliser.
Réponds UNIQUEMENT avec ce JSON :
{
  "titre": "4 à 7 mots qui résument la semaine",
  "constat": "2 phrases : ce que disent les chiffres (habitudes, tâches, focus, sommeil, humeur)",
  "victoire": "1 phrase : la plus belle réussite de la semaine, avec un chiffre",
  "vigilance": "1 phrase : le point qui a coincé, avec un chiffre",
  "conseil": "1 action concrète et précise pour la semaine prochaine (une seule)"
}`;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method' }); }
  if (!configured()) return res.status(503).json({ error: 'not_configured' });
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'login' });

  const { stats } = readBody(req);
  if (!stats || typeof stats !== 'object' || JSON.stringify(stats).length > MAX_BYTES) return res.status(400).json({ error: 'bad_body' });

  try {
    const out = await generateJson(buildPrompt(stats));
    const bilan = {
      titre: cut(out.titre, 90), constat: cut(out.constat, 500), victoire: cut(out.victoire, 300),
      vigilance: cut(out.vigilance, 300), conseil: cut(out.conseil, 300),
    };
    if (!bilan.constat) throw new Error('bilan vide');
    return res.status(200).json({ bilan });
  } catch (e) {
    if (e.code === 'no_key') return res.status(503).json({ error: 'no_key' });
    console.error('bilan error', e.message);
    return res.status(502).json({ error: 'ai' });
  }
};

module.exports.buildPrompt = buildPrompt;
