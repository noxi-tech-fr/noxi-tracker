# NoXi · tracker de productivité avec bilan IA

> Le code calcule, l'IA restitue, l'humain valide.

NoXi est une appli web installable (PWA) pour suivre ses habitudes, son humeur, son sommeil, ses heures de focus, sa semaine et ses objectifs. Chaque semaine, un **bilan IA** transforme les chiffres en quelques phrases et propose une action concrète pour la semaine suivante.

🔗 **Démo en ligne (données fictives, sans compte)** : https://noxi-tracker.vercel.app/?demo

Projet du **Jour 3** du défi « 10 jours, 10 projets IA » de Justine Combeau.

## Ce que fait l'appli

| Onglet | Contenu |
|---|---|
| **Mensuel** | jusqu'à 30 habitudes × jours du mois, objectif par habitude, courbe de progression, anneau global, jours parfaits, série en cours, humeur (émojis), sommeil et focus par jour, top 5 des habitudes |
| **Hebdo** | 3 priorités de la semaine, 7 colonnes tâches + notes, stats de la semaine et **bilan IA** |
| **Objectifs** | objectifs découpés en étapes, catégorie, échéance (en rouge si dépassée), progression |
| **Réglages ⚙** | émojis d'humeur personnalisables, export/import JSON, remise à zéro |

## Le bilan IA de la semaine

```
Déclencheur          Entre les deux                                  Résultat
bouton « Générer » → le code calcule les chiffres de la semaine   →  bilan en 5 parties :
                     (habitudes, tâches, focus, sommeil, humeur,     titre, constat, victoire,
                     priorités, meilleures habitudes / à relancer)   vigilance, conseil
                     → Gemini les met en mots (JSON strict)          → tu le gardes ou tu le refais
```

- **Le code calcule** : `weekStats()` dans `app.js` produit un JSON de chiffres. L'IA n'invente aucun chiffre, elle reçoit la consigne de ne citer que ceux-là.
- **L'IA restitue** : `api/bilan.js` (fonction Vercel) appelle l'API Gemini (`gemini-3.8-flash`, repli `gemini-flash-lite-latest`) et renvoie un JSON validé et tronqué.
- **L'humain valide** : le bilan reste un brouillon tant que tu ne cliques pas « Garder ce bilan ». Seul un bilan gardé est enregistré et synchronisé.
- **Vie privée** : seuls les chiffres, les noms d'habitudes et le texte des 3 priorités partent vers l'IA. Les notes et le détail des tâches restent chez toi.
- **Mode démo** : le bilan d'exemple est écrit par le code, sans appel à l'IA.

## Technique

- HTML / CSS / JavaScript vanilla, sans build ni framework.
- PWA : `manifest.webmanifest`, `sw.js` (hors ligne, mises à jour automatiques), icônes dans `icons/`.
- Connexion à un compte unique (cookie de session signé HMAC) : `api/login.js`, `api/_lib/auth.js`.
- Synchro entre appareils via un fichier privé **Vercel Blob** (`api/data.js`), avec copie locale pour le hors-ligne.
- Bilan IA : `api/bilan.js` + `api/_lib/gemini.js` (appel REST, nouvelles tentatives et modèle de secours).
- Hébergement : Vercel, région Paris (`cdg1`).

## Lancer en local

```powershell
npm install
npm run dev
```

Puis http://localhost:4793 (identifiants de test dans `dev/dev.env.example`, données dans `dev/.data/`).
Pour tester le bilan IA en local, définir `GEMINI_API_KEY` avant `npm run dev` :

```powershell
$env:GEMINI_API_KEY = "ta-cle"; npm run dev
```

## Variables d'environnement (Vercel)

| Variable | Rôle |
|---|---|
| `NOXI_USER`, `NOXI_PASSWORD` | identifiants du compte |
| `NOXI_SECRET` | signature des sessions |
| `BLOB_READ_WRITE_TOKEN` | accès Vercel Blob (ajouté automatiquement) |
| `GEMINI_API_KEY` | clé API Gemini (https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` *(optionnel)* | modèles à essayer, séparés par des virgules |

---

Réalisé par **Justine Combeau**, développeuse Web & IA / Automation, en recherche d'alternance (Bachelor 3 IA & Automation, Digital Campus Paris).
Portfolio : https://mon-portfolio-justine-combeau.vercel.app · GitHub : [@justinecombeaubts](https://github.com/justinecombeaubts)
