// Appel à l'API Gemini (Google AI Studio) sans dépendance.
// GEMINI_API_KEY : clé à créer sur https://aistudio.google.com/apikey (variable Vercel).
// GEMINI_MODEL (optionnel) : liste de modèles séparés par des virgules, essayés dans l'ordre.
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODELS = 'gemini-3.8-flash,gemini-flash-lite-latest';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callModel(model, body, apiKey, retries = 2) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    if (res.ok) {
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
      if (!text) throw new Error(`Gemini ${model} : réponse vide`);
      return text;
    }
    if (!(res.status === 429 || res.status >= 500) || attempt >= retries) {
      throw new Error(`Gemini ${model} HTTP ${res.status} : ${(await res.text()).slice(0, 200)}`);
    }
    await sleep(attempt * 2000);
  }
}

/** Envoie une consigne et renvoie l'objet JSON produit par le modèle (repli sur le modèle suivant en cas d'échec). */
async function generateJson(prompt, { temperature = 0.7 } = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw Object.assign(new Error('GEMINI_API_KEY manquante'), { code: 'no_key' });
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature, responseMimeType: 'application/json' },
  };
  const models = String(process.env.GEMINI_MODEL || DEFAULT_MODELS).split(',').map(m => m.trim()).filter(Boolean);
  let last;
  for (const m of models) {
    try {
      const text = await callModel(m, body, apiKey);
      return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch (e) { last = e; console.warn('bilan :', e.message.slice(0, 120)); }
  }
  throw last;
}

module.exports = { generateJson };
