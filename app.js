/* NoXi — tracker de productivité (JS vanilla, données en localStorage) */
(() => {
  'use strict';

  const KEY = 'noctis-v1';
  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const JOURS_LONG = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  const MAX_HABITS = 30;
  const CATEGORIES = ['Études', 'Travail', 'Santé', 'Perso', 'Finances', 'Créatif'];
  const DEFAULT_HABITS = [
    'Se lever avant 8 h', 'Planifier sa journée', '2 h de deep work', 'Pas de réseaux avant midi',
    'Lire 20 min', 'Sport ou marche', 'Boire 1,5 L d\'eau', 'Inbox zéro', 'Revue du soir', 'Coucher avant minuit',
  ];

  const DEMO = new URLSearchParams(location.search).has('demo');
  const pad = n => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 9);
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const mKey = (y, m) => `${y}-${pad(m + 1)}`;
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const wd = d => (d.getDay() + 6) % 7; // 0 = lundi
  const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - wd(x)); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = new Date();
  const todayIso = iso(today);

  /* ---------- État ---------- */
  function blank() {
    return { months: {}, tasks: {}, notes: {}, weeks: {}, goals: [], settings: { moods: ['😫', '😕', '😐', '🙂', '🤩'] } };
  }
  function load() {
    if (DEMO) return demoState();
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.months) return Object.assign(blank(), s);
    } catch (e) { /* données illisibles : on repart de zéro */ }
    return blank();
  }
  let state = load();
  function save() {
    if (DEMO) return;
    localStorage.setItem(KEY, JSON.stringify(state));
    localStorage.setItem(KEY + ':updated', String(Date.now()));
    localStorage.setItem(KEY + ':dirty', '1');
    schedulePush();
  }

  /* ---------- Synchro en ligne (compte unique, données dans Vercel Blob) ---------- */
  let pushTimer = null;
  const syncEl = () => document.getElementById('syncState');
  function setSync(txt, cls = '') { const el = syncEl(); if (el) { el.textContent = txt; el.className = 'sync ' + cls; } }
  function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 800); setSync('…', 'busy'); }
  async function push() {
    if (DEMO || localStorage.getItem(KEY + ':dirty') !== '1') return;
    try {
      const r = await fetch('/api/data', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state, updatedAt: Number(localStorage.getItem(KEY + ':updated')) || Date.now() }),
      });
      if (r.status === 401) return showLogin();
      if (!r.ok) throw new Error(r.status);
      localStorage.removeItem(KEY + ':dirty');
      setSync('synchronisé', 'ok');
    } catch { setSync('hors ligne — sera envoyé plus tard', 'off'); }
  }
  addEventListener('online', push);

  async function pull() {
    const r = await fetch('/api/data', { cache: 'no-store' });
    if (r.status === 401 || r.status === 503) return r.status;
    if (!r.ok) throw new Error(r.status);
    const remote = await r.json();
    const localUpdated = Number(localStorage.getItem(KEY + ':updated')) || 0;
    const dirty = localStorage.getItem(KEY + ':dirty') === '1';
    if (remote.state && (!dirty || remote.updatedAt > localUpdated)) {
      state = Object.assign(blank(), remote.state);
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem(KEY + ':updated', String(remote.updatedAt));
      localStorage.removeItem(KEY + ':dirty');
      setSync('synchronisé', 'ok');
    } else if (!remote.state || dirty) {
      // rien en ligne (1re connexion) ou modifs locales plus récentes : on les envoie
      localStorage.setItem(KEY + ':dirty', '1');
      await push();
    }
    return 200;
  }

  const loginEl = document.getElementById('login');
  function showLogin(msg = '') {
    loginEl.hidden = false; document.body.classList.add('locked');
    document.getElementById('loginMsg').textContent = msg;
    setTimeout(() => document.getElementById('loginUser').focus(), 50);
  }
  function hideLogin() { loginEl.hidden = true; document.body.classList.remove('locked'); }

  loginEl.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = loginEl.querySelector('button'); btn.disabled = true;
    const msg = document.getElementById('loginMsg'); msg.textContent = '';
    try {
      const r = await fetch('/api/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: document.getElementById('loginUser').value, password: document.getElementById('loginPass').value }),
      });
      if (r.status === 401) { msg.textContent = 'Identifiant ou mot de passe incorrect.'; return; }
      if (r.status === 503) { msg.textContent = 'Les identifiants ne sont pas encore configurés sur Vercel.'; return; }
      if (!r.ok) throw new Error(r.status);
      document.getElementById('loginPass').value = '';
      localStorage.setItem(KEY + ':auth', '1');
      await pull(); hideLogin(); render();
    } catch { msg.textContent = 'Connexion impossible (réseau ?). Réessaie.'; }
    finally { btn.disabled = false; }
  });

  async function boot() {
    if (DEMO) { render(); return; }
    try {
      const status = await pull();
      if (status === 401) return showLogin();
      if (status === 503) return showLogin('Les identifiants ne sont pas encore configurés sur Vercel.');
      localStorage.setItem(KEY + ':auth', '1');
      hideLogin(); render();
    } catch {
      // hors ligne : on garde la copie locale si on s'est déjà connectée sur cet appareil
      if (localStorage.getItem(KEY + ':auth') === '1') { hideLogin(); render(); setSync('hors ligne', 'off'); }
      else showLogin('Pas de connexion internet.');
    }
  }

  function getMonth(y, m, create = true) {
    const k = mKey(y, m);
    if (state.months[k] || !create) return state.months[k] || null;
    // reprend les habitudes du dernier mois existant
    const prev = Object.keys(state.months).sort().filter(x => x < k).pop()
      || Object.keys(state.months).sort()[0];
    const habits = prev
      ? state.months[prev].habits.map(h => ({ id: h.id, name: h.name, goal: null }))
      : DEFAULT_HABITS.map(name => ({ id: uid(), name, goal: null }));
    state.months[k] = { habits, checks: {}, mood: {}, sleep: {}, focus: {} };
    save();
    return state.months[k];
  }

  const view = { tab: 'mois', y: today.getFullYear(), m: today.getMonth(), week: mondayOf(today) };
  const hash = location.hash.slice(1);
  if (['mois', 'semaine', 'objectifs'].includes(hash)) view.tab = hash;

  /* ---------- Calculs ---------- */
  // jours « écoulés » du mois (pour ne pas pénaliser les jours futurs)
  function elapsed(y, m) {
    const n = daysIn(y, m);
    if (y < today.getFullYear() || (y === today.getFullYear() && m < today.getMonth())) return n;
    if (y === today.getFullYear() && m === today.getMonth()) return today.getDate();
    return 0;
  }
  const isChecked = (M, hid, d) => !!(M.checks[hid] && M.checks[hid][d]);
  const doneOnDay = (M, d) => M.habits.reduce((s, h) => s + (isChecked(M, h.id, d) ? 1 : 0), 0);
  const habitCount = (M, h, upTo) => { let c = 0; for (let d = 1; d <= upTo; d++) if (isChecked(M, h.id, d)) c++; return c; };

  /* ---------- SVG helpers ---------- */
  function lineChart(series, max, { area = false, h = 130 } = {}) {
    const W = 600, H = h, P = 8;
    const n = Math.max(series[0].values.length, 2);
    const x = i => P + (i * (W - 2 * P)) / (n - 1);
    const y = v => H - P - (v / max) * (H - 2 * P);
    let grid = '';
    for (let i = 0; i <= 4; i++) { const gy = P + (i * (H - 2 * P)) / 4; grid += `<line class="grid-line" x1="0" x2="${W}" y1="${gy}" y2="${gy}"/>`; }
    let paths = '';
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)]));
      const segs = []; let cur = [];
      pts.forEach(p => { if (p) cur.push(p); else if (cur.length) { segs.push(cur); cur = []; } });
      if (cur.length) segs.push(cur);
      segs.forEach(seg => {
        const d = seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
        if (area && si === 0 && seg.length > 1) paths += `<path class="area" d="${d}L${seg[seg.length - 1][0]},${H - P}L${seg[0][0]},${H - P}Z"/>`;
        paths += `<path class="line ${si ? 'l2' : ''}" d="${d}"/>`;
      });
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#e2baac" stop-opacity=".45"/><stop offset="1" stop-color="#8f5159" stop-opacity="0"/>
      </linearGradient></defs>${grid}${paths}</svg>`;
  }
  function ring(pct, label, sub = '', size = 130) {
    const r = 52, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct)));
    return `<svg class="ring" viewBox="0 0 130 130" style="width:${size}px;height:${size}px" role="img" aria-label="${esc(label)}">
      <circle class="bg" cx="65" cy="65" r="${r}" fill="none" stroke-width="12"/>
      <circle class="fg" cx="65" cy="65" r="${r}" fill="none" stroke-width="12"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 65 65)"/>
      <text x="65" y="${sub ? 66 : 73}" text-anchor="middle">${esc(label)}</text>
      ${sub ? `<text class="sub" x="65" y="84" text-anchor="middle">${esc(sub)}</text>` : ''}
    </svg>`;
  }

  /* ---------- Vue mensuelle ---------- */
  function renderMonth() {
    const { y, m } = view;
    const M = getMonth(y, m);
    const n = daysIn(y, m);
    const el = elapsed(y, m);
    const offset = wd(new Date(y, m, 1));
    const wIdx = d => Math.floor((d - 1 + offset) / 7);
    const isToday = d => y === today.getFullYear() && m === today.getMonth() && d === today.getDate();
    const nb = M.habits.length;
    const moods = state.settings.moods;

    // statistiques
    const totalDone = M.habits.reduce((s, h) => s + habitCount(M, h, n), 0);
    const possible = nb * el;
    const doneElapsed = M.habits.reduce((s, h) => s + habitCount(M, h, el), 0);
    const overall = possible ? doneElapsed / possible : 0;
    const daily = Array.from({ length: n }, (_, i) => (i < el && nb ? Math.round((doneOnDay(M, i + 1) / nb) * 100) : null));
    const perfect = daily.filter(v => v === 100).length;
    let streak = 0;
    for (let d = el; d >= 1; d--) { if (nb && doneOnDay(M, d) === nb) streak++; else if (d !== el) break; else continue; }
    const sleepVals = Array.from({ length: n }, (_, i) => M.sleep[i + 1] ?? null);
    const focusVals = Array.from({ length: n }, (_, i) => M.focus[i + 1] ?? null);
    const avg = arr => { const v = arr.filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const focusTotal = focusVals.reduce((s, v) => s + (v || 0), 0);

    // en-tête des semaines
    const weeks = [];
    for (let d = 1; d <= n; d++) { const w = wIdx(d); weeks[w] = (weeks[w] || 0) + 1; }
    const weekTh = weeks.map((cnt, w) => `<th class="wk w${w}" colspan="${cnt}">Sem. ${w + 1}</th>`).join('');
    const dayTh = Array.from({ length: n }, (_, i) => {
      const d = i + 1;
      return `<th class="c w${wIdx(d)} ${isToday(d) ? 'today' : ''}"><span>${JOURS[wd(new Date(y, m, d))]}</span><b>${d}</b></th>`;
    }).join('');

    const rows = M.habits.map((h, hi) => {
      const goal = h.goal || n;
      const cnt = habitCount(M, h, n);
      const cells = Array.from({ length: n }, (_, i) => {
        const d = i + 1, on = isChecked(M, h.id, d);
        return `<td class="c w${wIdx(d)} ${isToday(d) ? 'today' : ''}"><button class="chk ${on ? 'on' : ''}" data-act="check" data-hid="${h.id}" data-d="${d}" aria-label="${esc(h.name)} le ${d}" aria-pressed="${on}"></button></td>`;
      }).join('');
      return `<tr>
        <td class="hname"><div class="hname-inner"><span class="num">${hi + 1}</span>
          <input value="${esc(h.name)}" data-act="rename" data-hid="${h.id}" aria-label="Nom de l'habitude">
          <button class="del" data-act="delhabit" data-hid="${h.id}" title="Supprimer">✕</button></div></td>
        ${cells}
        <td class="stat"><div class="stat-inner"><div class="stat-top"><span>${cnt} /</span>
          <input type="number" min="1" max="${n}" value="${goal}" data-act="goal" data-hid="${h.id}" title="Objectif du mois"></div>
          <div class="bar"><i style="width:${Math.min(100, (cnt / goal) * 100)}%"></i></div></div></td>
      </tr>`;
    }).join('');

    const footRow = (label, cls, cell) => `<tr class="${cls}"><th>${label}</th>${Array.from({ length: n }, (_, i) => `<td class="c w${wIdx(i + 1)} ${isToday(i + 1) ? 'today' : ''}">${cell(i + 1)}</td>`).join('')}<td class="stat"></td></tr>`;
    const foot = [
      footRow('Progression', 'pct', d => (d <= el && nb ? Math.round((doneOnDay(M, d) / nb) * 100) + '%' : '')),
      footRow('Faites', 'cnt', d => (d <= el ? doneOnDay(M, d) : '')),
      footRow('Humeur', 'mood', d => {
        const v = M.mood[d];
        return `<button class="mood-btn ${v == null ? 'empty' : ''}" data-act="mood" data-d="${d}" title="Humeur du ${d}">${v == null ? '·' : moods[v]}</button>`;
      }),
      footRow('Sommeil (h)', 'sleep', d => `<input class="num-in" type="number" step="0.5" min="0" max="24" placeholder="–" value="${M.sleep[d] ?? ''}" data-act="sleep" data-d="${d}" aria-label="Sommeil le ${d}">`),
      footRow('Focus (h)', 'focus', d => `<input class="num-in" type="number" step="0.5" min="0" max="24" placeholder="–" value="${M.focus[d] ?? ''}" data-act="focus" data-d="${d}" aria-label="Focus le ${d}">`),
    ].join('');

    // top habitudes
    const top = M.habits.map(h => ({ h, c: habitCount(M, h, n), g: h.goal || n }))
      .sort((a, b) => b.c / b.g - a.c / a.g).slice(0, 5);
    const moodCounts = moods.map((_, i) => Object.values(M.mood).filter(v => v === i).length);
    const moodMax = Math.max(1, ...moodCounts);

    document.getElementById('app').innerHTML = `
      <section class="row head">
        <div class="card month-card">
          <div>
            <div class="month-nav">
              <button data-act="prevMonth" aria-label="Mois précédent">‹</button>
              <div><div class="month-name">${MOIS[m]}</div><div class="month-sub">— ${y} —</div></div>
              <button data-act="nextMonth" aria-label="Mois suivant">›</button>
            </div>
          </div>
          <dl class="kv">
            <dt>Habitudes</dt><dd>${nb} / ${MAX_HABITS}</dd>
            <dt>Cases cochées</dt><dd>${totalDone}</dd>
            <dt>Jours parfaits</dt><dd>${perfect}</dd>
            <dt>Série en cours</dt><dd>${streak} j</dd>
            <dt>Focus total</dt><dd>${focusTotal.toLocaleString('fr-FR')} h</dd>
          </dl>
        </div>
        <div class="card">
          <h2 class="card-title">Progression quotidienne <small>% d'habitudes faites par jour</small></h2>
          ${lineChart([{ values: daily }], 100, { area: true })}
        </div>
        <div class="card ring-wrap">
          <h2 class="card-title">Global</h2>
          ${ring(overall, Math.round(overall * 100) + '%', `${doneElapsed} / ${possible}`)}
        </div>
      </section>

      <section class="card grid-card">
        <div class="grid-scroll">
          <table class="grid">
            <thead>
              <tr class="weeks"><th class="hcol" rowspan="2">Habitudes du mois</th>${weekTh}<th class="scol" rowspan="2">Bilan</th></tr>
              <tr class="days">${dayTh}</tr>
            </thead>
            <tbody>
              ${rows}
              <tr class="add-row"><td class="hname">${nb < MAX_HABITS ? '<button class="add-habit" data-act="addhabit">+ Ajouter une habitude</button>' : '<span class="empty-msg" style="padding:10px 14px;display:block">Maximum de 30 habitudes atteint</span>'}</td><td colspan="${n + 1}"></td></tr>
            </tbody>
            <tfoot>${foot}</tfoot>
          </table>
        </div>
      </section>

      <section class="row foot">
        <div class="card">
          <h2 class="card-title">Sommeil &amp; focus <small>moy. ${avg(sleepVals)?.toFixed(1) ?? '–'} h / nuit · ${avg(focusVals)?.toFixed(1) ?? '–'} h focus / jour</small></h2>
          ${lineChart([{ values: sleepVals }, { values: focusVals }], Math.max(10, ...sleepVals.filter(v => v != null), ...focusVals.filter(v => v != null)), { area: true })}
          <div class="legend"><span><i style="background:var(--nude)"></i>Sommeil</span><span><i style="background:var(--rose)"></i>Focus</span></div>
        </div>
        <div class="card">
          <h2 class="card-title">Humeurs du mois</h2>
          <div class="moods">${moods.map((e, i) => `<div class="mood-col"><small>${moodCounts[i]}</small><div class="col" style="height:${(moodCounts[i] / moodMax) * 80}%"></div><span>${e}</span></div>`).join('')}</div>
        </div>
        <div class="card">
          <h2 class="card-title">Top habitudes</h2>
          ${nb ? `<ol class="top-list">${top.map((t, i) => `<li><span class="rank">0${i + 1}</span><span class="lbl">${esc(t.h.name)}</span><span class="pct">${Math.min(100, Math.round((t.c / t.g) * 100))}%</span></li>`).join('')}</ol>` : '<p class="empty-msg">Ajoute une habitude pour commencer.</p>'}
        </div>
      </section>`;
  }

  /* ---------- Vue hebdo ---------- */
  function renderWeek() {
    const start = view.week;
    const wk = iso(start);
    const W = state.weeks[wk] || { prios: [{ text: '', done: false }, { text: '', done: false }, { text: '', done: false }] };
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const end = days[6];
    const fmt = d => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const moods = state.settings.moods;

    let tDone = 0, tAll = 0, focus = 0, sleep = [], moodV = [];
    const cols = days.map((d, i) => {
      const k = iso(d);
      const tasks = state.tasks[k] || [];
      tAll += tasks.length; tDone += tasks.filter(t => t.done).length;
      const M = getMonth(d.getFullYear(), d.getMonth(), false);
      const dn = d.getDate();
      let hab = '';
      if (M && M.habits.length) {
        const c = doneOnDay(M, dn);
        hab = `${c}/${M.habits.length}`;
        if (M.focus[dn] != null) focus += M.focus[dn];
        if (M.sleep[dn] != null) sleep.push(M.sleep[dn]);
        if (M.mood[dn] != null) moodV.push(M.mood[dn]);
      }
      const mood = M && M.mood[dn] != null ? moods[M.mood[dn]] : '';
      return `<article class="day ${k === todayIso ? 'is-today' : ''}" style="--wc:var(--w${i % 6})">
        <div class="day-h"><b>${JOURS_LONG[i]}</b><span>${pad(dn)}/${pad(d.getMonth() + 1)} ${mood}</span></div>
        <div class="day-body">
          <div class="day-meta"><span>habitudes ${hab || '–'}</span><span>${tasks.filter(t => t.done).length}/${tasks.length} tâches</span></div>
          <span class="lbl-s">À faire</span>
          <ul class="tasks">${tasks.map(t => `<li class="task ${t.done ? 'done' : ''}">
            <button class="chk ${t.done ? 'on' : ''}" data-act="taskToggle" data-k="${k}" data-id="${t.id}" aria-label="Cocher"></button>
            <span>${esc(t.text)}</span>
            <button class="del" data-act="taskDel" data-k="${k}" data-id="${t.id}" title="Supprimer">✕</button></li>`).join('')}</ul>
          <input class="task-add" placeholder="+ tâche (Entrée)" data-act="taskAdd" data-k="${k}">
          <textarea class="note" placeholder="Notes…" data-act="note" data-k="${k}">${esc(state.notes[k] || '')}</textarea>
        </div>
      </article>`;
    }).join('');

    const avgMood = moodV.length ? moods[Math.round(moodV.reduce((a, b) => a + b, 0) / moodV.length)] : '–';
    const avgSleep = sleep.length ? (sleep.reduce((a, b) => a + b, 0) / sleep.length).toFixed(1) + ' h' : '–';

    document.getElementById('app').innerHTML = `
      <section class="week-head">
        <div class="card">
          <div class="month-nav">
            <button data-act="prevWeek" aria-label="Semaine précédente">‹</button>
            <div><div class="week-range">${fmt(start)} → ${fmt(end)}</div><div class="month-sub">— ${end.getFullYear()} —</div></div>
            <button data-act="nextWeek" aria-label="Semaine suivante">›</button>
          </div>
          <div class="kpis">
            <div class="kpi"><b>${tAll ? Math.round((tDone / tAll) * 100) : 0}%</b><small>tâches faites</small></div>
            <div class="kpi"><b>${focus.toLocaleString('fr-FR')} h</b><small>focus</small></div>
            <div class="kpi"><b>${avgSleep}</b><small>sommeil moy.</small></div>
            <div class="kpi"><b>${avgMood}</b><small>humeur</small></div>
          </div>
        </div>
        <div class="card">
          <h2 class="card-title">Mes 3 priorités de la semaine</h2>
          <div class="prios">${W.prios.map((p, i) => `<div class="prio ${p.done ? 'done' : ''}">
            <span class="n">${i + 1}</span>
            <input type="text" value="${esc(p.text)}" placeholder="Priorité ${i + 1}" data-act="prioText" data-i="${i}" data-wk="${wk}">
            <button class="chk ${p.done ? 'on' : ''}" style="margin:0" data-act="prioToggle" data-i="${i}" data-wk="${wk}" aria-label="Priorité faite"></button>
          </div>`).join('')}</div>
        </div>
      </section>
      ${bilanCard(wk, start)}
      <section class="days7">${cols}</section>`;
  }
  function weekObj(wk) {
    if (!state.weeks[wk]) state.weeks[wk] = { prios: [0, 1, 2].map(() => ({ text: '', done: false })) };
    return state.weeks[wk];
  }

  /* ---------- Bilan IA de la semaine ----------
     Le code calcule les chiffres, l'IA (Gemini, via /api/bilan) les met en mots,
     et c'est toi qui valides : un bilan n'est enregistré que si tu cliques « Garder ». */
  const avg = a => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  function weekStats(start) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const W = state.weeks[iso(start)];
    const moods = state.settings.moods;
    const perHabit = {};
    let hDone = 0, hAll = 0, tDone = 0, tAll = 0, focus = 0;
    const sleep = [], mood = [];
    const jours = days.map((d, i) => {
      const k = iso(d), dn = d.getDate();
      const tasks = state.tasks[k] || [];
      tAll += tasks.length; tDone += tasks.filter(t => t.done).length;
      const M = getMonth(d.getFullYear(), d.getMonth(), false);
      const row = { jour: JOURS_LONG[i], habitudes: null, taches: `${tasks.filter(t => t.done).length}/${tasks.length}`, focus_h: null, sommeil_h: null, humeur: null };
      if (M && d <= today) {
        const c = doneOnDay(M, dn);
        row.habitudes = `${c}/${M.habits.length}`; hDone += c; hAll += M.habits.length;
        M.habits.forEach(h => {
          const r = perHabit[h.name] || (perHabit[h.name] = { faites: 0, jours: 0 });
          r.jours++; if (isChecked(M, h.id, dn)) r.faites++;
        });
        if (M.focus[dn] != null) { row.focus_h = M.focus[dn]; focus += M.focus[dn]; }
        if (M.sleep[dn] != null) { row.sommeil_h = M.sleep[dn]; sleep.push(M.sleep[dn]); }
        if (M.mood[dn] != null) { row.humeur = `${M.mood[dn] + 1}/${moods.length}`; mood.push(M.mood[dn] + 1); }
      }
      return row;
    });
    const habitudes = Object.entries(perHabit)
      .map(([nom, r]) => ({ nom, faites: r.faites, sur: r.jours, taux: Math.round((r.faites / r.jours) * 100) }))
      .sort((a, b) => b.taux - a.taux);
    return {
      semaine: `${days[0].toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} au ${days[6].toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
      jours_renseignes: jours.filter(j => j.habitudes).length,
      totaux: {
        habitudes_cochees: `${hDone}/${hAll}`, habitudes_pct: hAll ? Math.round((hDone / hAll) * 100) : null,
        taches_faites: `${tDone}/${tAll}`, focus_total_h: focus, sommeil_moyen_h: avg(sleep),
        humeur_moyenne: mood.length ? `${avg(mood).toLocaleString('fr-FR')}/${moods.length}` : null,
      },
      priorites: (W ? W.prios : []).filter(p => p.text.trim()).map(p => ({ texte: p.text.slice(0, 120), faite: p.done })),
      meilleures_habitudes: habitudes.slice(0, 3),
      habitudes_a_relancer: habitudes.slice(-3).reverse().filter(h => h.taux < 60),
      jours,
    };
  }
  // en mode démo : exemple écrit par le code, sans appel à l'IA (rien n'est envoyé)
  function demoBilan(st) {
    const t = st.totaux, best = st.meilleures_habitudes[0], low = st.habitudes_a_relancer[0];
    return {
      titre: 'Une semaine solide, un détail à soigner',
      constat: `Tu as coché ${t.habitudes_cochees} habitudes (${t.habitudes_pct ?? 0} %) et cumulé ${t.focus_total_h.toLocaleString('fr-FR')} h de focus. Ton sommeil tourne autour de ${t.sommeil_moyen_h != null ? t.sommeil_moyen_h.toLocaleString('fr-FR') : '?'} h par nuit, avec une humeur moyenne de ${t.humeur_moyenne ?? '?'}.`,
      victoire: best ? `« ${best.nom} » tenue ${best.faites} jours sur ${best.sur} : c'est devenu un vrai réflexe.` : 'Tu as tenu le cap.',
      vigilance: low ? (low.faites ? `« ${low.nom} » n'est passée que ${low.faites} fois sur ${low.sur}.` : `« ${low.nom} » n'a pas encore été cochée cette semaine.`) : 'Rien d\'alarmant cette semaine.',
      conseil: low ? `Accroche « ${low.nom} » à une habitude déjà solide, juste après « ${best.nom} ».` : 'Garde le même rythme et ajoute une seule nouvelle habitude.',
    };
  }
  const bilanUi = { wk: null, loading: false, draft: null, error: '' };
  function bilanCard(wk, start) {
    const kept = state.weeks[wk] && state.weeks[wk].bilan;
    const mine = bilanUi.wk === wk;
    const b = (mine && bilanUi.draft) || kept;
    const body = b ? `
      <h3 class="bilan-title">${esc(b.titre)}</h3>
      <p>${esc(b.constat)}</p>
      <ul class="bilan-points">
        <li><span>🏆</span>${esc(b.victoire)}</li>
        <li><span>⚠️</span>${esc(b.vigilance)}</li>
        <li><span>🎯</span><b>${esc(b.conseil)}</b></li>
      </ul>` : `<p class="muted">Le code calcule tes chiffres de la semaine (habitudes, tâches, focus, sommeil, humeur, priorités), l'IA les met en mots et te propose une action pour la semaine suivante. Tu choisis de garder le bilan ou non.</p>`;
    const draft = mine && bilanUi.draft;
    const actions = bilanUi.loading && mine
      ? '<span class="sync busy">L\'IA rédige ton bilan…</span>'
      : draft
        ? `<button class="btn" data-act="bilanKeep" data-wk="${wk}">✓ Garder ce bilan</button><button class="btn ghost" data-act="bilanGen" data-wk="${wk}">↻ Un autre</button><button class="btn ghost" data-act="bilanDrop" data-wk="${wk}">Ignorer</button>`
        : `<button class="btn" data-act="bilanGen" data-wk="${wk}">✨ ${kept ? 'Refaire le bilan' : 'Générer le bilan'}</button>`;
    const tag = draft ? '<small>brouillon, à valider</small>' : kept ? `<small>validé ✓ ${kept.at ? 'le ' + new Date(kept.at).toLocaleDateString('fr-FR') : ''}</small>` : '';
    return `<section class="card bilan">
      <h2 class="card-title">Bilan IA de la semaine ${tag}</h2>
      ${body}
      ${mine && bilanUi.error ? `<p class="login-msg">${esc(bilanUi.error)}</p>` : ''}
      ${DEMO && draft ? '<p class="hint">Mode démo : exemple généré par le code, sans appel à l\'IA.</p>' : ''}
      <div class="dlg-actions">${actions}</div>
    </section>`;
  }
  async function generateBilan(wk) {
    Object.assign(bilanUi, { wk, loading: true, draft: null, error: '' }); render();
    const stats = weekStats(new Date(wk + 'T00:00:00'));
    try {
      if (!stats.jours_renseignes) throw new Error('Aucun jour renseigné cette semaine : rien à analyser pour l\'instant.');
      if (DEMO) { await new Promise(r => setTimeout(r, 900)); bilanUi.draft = demoBilan(stats); return; }
      const r = await fetch('/api/bilan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stats }) });
      if (r.status === 401) { bilanUi.loading = false; return showLogin(); }
      if (r.status === 503) throw new Error('La clé GEMINI_API_KEY n\'est pas encore réglée sur Vercel.');
      if (!r.ok) throw new Error('L\'IA n\'a pas répondu, réessaie dans un instant.');
      bilanUi.draft = (await r.json()).bilan;
    } catch (e) { bilanUi.error = navigator.onLine === false ? 'Le bilan IA a besoin d\'internet.' : e.message; }
    finally { bilanUi.loading = false; if (view.tab === 'semaine') render(); }
  }

  /* ---------- Vue objectifs ---------- */
  function renderGoals() {
    const G = state.goals;
    const prog = g => (g.steps.length ? g.steps.filter(s => s.done).length / g.steps.length : 0);
    const done = G.filter(g => g.steps.length && prog(g) === 1).length;
    const avgP = G.length ? G.reduce((s, g) => s + prog(g), 0) / G.length : 0;

    document.getElementById('app').innerHTML = `
      <section class="goals-head">
        <div class="kpis">
          <div class="kpi"><b>${G.length}</b><small>objectifs</small></div>
          <div class="kpi"><b>${done}</b><small>atteints</small></div>
          <div class="kpi"><b>${Math.round(avgP * 100)}%</b><small>progression moy.</small></div>
        </div>
        <button class="btn" data-act="addGoal">+ Nouvel objectif</button>
      </section>
      ${G.length ? '' : '<p class="empty-msg">Aucun objectif pour l\'instant. Crée le premier, découpe-le en étapes et coche au fur et à mesure.</p>'}
      <section class="goals">${G.map(g => {
        const p = prog(g);
        const late = g.deadline && g.deadline < todayIso && p < 1;
        return `<article class="card goal">
          <div class="goal-top">
            ${ring(p, Math.round(p * 100) + '%', '', 64)}
            <div class="goal-fields">
              <input class="goal-title" value="${esc(g.title)}" placeholder="Nom de l'objectif" data-act="goalTitle" data-id="${g.id}">
              <div class="goal-meta">
                <select data-act="goalCat" data-id="${g.id}">${CATEGORIES.map(c => `<option ${c === g.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
                <input type="date" class="${late ? 'late' : ''}" value="${g.deadline || ''}" data-act="goalDate" data-id="${g.id}" title="Échéance">
                ${p === 1 && g.steps.length ? '<span class="goal-done-badge">atteint ✓</span>' : ''}
              </div>
            </div>
            <button class="del" style="opacity:.6" data-act="goalDel" data-id="${g.id}" title="Supprimer l'objectif">✕</button>
          </div>
          <div class="bar"><i style="width:${p * 100}%"></i></div>
          <ul class="tasks">${g.steps.map(s => `<li class="task ${s.done ? 'done' : ''}">
            <button class="chk ${s.done ? 'on' : ''}" data-act="stepToggle" data-id="${g.id}" data-sid="${s.id}" aria-label="Étape faite"></button>
            <span>${esc(s.text)}</span>
            <button class="del" data-act="stepDel" data-id="${g.id}" data-sid="${s.id}" title="Supprimer">✕</button></li>`).join('')}</ul>
          <input class="task-add" placeholder="+ étape (Entrée)" data-act="stepAdd" data-id="${g.id}">
        </article>`;
      }).join('')}</section>`;
  }

  /* ---------- Rendu global ---------- */
  function render() {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === view.tab));
    if (view.tab === 'mois') renderMonth();
    else if (view.tab === 'semaine') renderWeek();
    else renderGoals();
  }
  function rerender(focusSel) {
    render();
    if (focusSel) { const f = document.querySelector(focusSel); if (f) f.focus(); }
  }

  /* ---------- Événements ---------- */
  document.querySelector('.tabs').addEventListener('click', e => {
    const t = e.target.closest('.tab'); if (!t) return;
    view.tab = t.dataset.tab; history.replaceState(null, '', '#' + view.tab + (DEMO ? '' : ''));
    render();
  });

  const app = document.getElementById('app');
  const goal = id => state.goals.find(g => g.id === id);

  app.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'TEXTAREA' || b.tagName === 'SELECT') return;
    const a = b.dataset.act;
    const M = () => getMonth(view.y, view.m);
    switch (a) {
      case 'prevMonth': if (--view.m < 0) { view.m = 11; view.y--; } break;
      case 'nextMonth': if (++view.m > 11) { view.m = 0; view.y++; } break;
      case 'check': {
        const m = M(), { hid, d } = b.dataset;
        m.checks[hid] = m.checks[hid] || {};
        if (m.checks[hid][d]) delete m.checks[hid][d]; else m.checks[hid][d] = 1;
        break;
      }
      case 'mood': {
        const m = M(), d = b.dataset.d, v = m.mood[d];
        const next = v == null ? 0 : v + 1;
        if (next >= state.settings.moods.length) delete m.mood[d]; else m.mood[d] = next;
        break;
      }
      case 'addhabit': {
        const m = M(); if (m.habits.length >= MAX_HABITS) return;
        const id = uid(); m.habits.push({ id, name: 'Nouvelle habitude', goal: null });
        save(); rerender(`input[data-act="rename"][data-hid="${id}"]`);
        const f = document.activeElement; if (f && f.select) f.select();
        return;
      }
      case 'delhabit': {
        const m = M(); const h = m.habits.find(x => x.id === b.dataset.hid);
        if (!confirm(`Supprimer « ${h.name} » de ${MOIS[view.m]} ?`)) return;
        m.habits = m.habits.filter(x => x.id !== h.id); delete m.checks[h.id];
        break;
      }
      case 'prevWeek': view.week = addDays(view.week, -7); break;
      case 'nextWeek': view.week = addDays(view.week, 7); break;
      case 'taskToggle': { const t = state.tasks[b.dataset.k].find(x => x.id === b.dataset.id); t.done = !t.done; break; }
      case 'taskDel': state.tasks[b.dataset.k] = state.tasks[b.dataset.k].filter(x => x.id !== b.dataset.id); break;
      case 'prioToggle': { const p = weekObj(b.dataset.wk).prios[b.dataset.i]; p.done = !p.done; break; }
      case 'bilanGen': if (!bilanUi.loading) generateBilan(b.dataset.wk); return;
      case 'bilanKeep': weekObj(b.dataset.wk).bilan = { ...bilanUi.draft, at: Date.now() }; bilanUi.draft = null; break;
      case 'bilanDrop': bilanUi.draft = null; bilanUi.error = ''; render(); return;
      case 'addGoal': {
        const id = uid();
        state.goals.unshift({ id, title: '', category: CATEGORIES[0], deadline: '', steps: [] });
        save(); rerender(`.goal-title[data-id="${id}"]`); return;
      }
      case 'goalDel': { const g = goal(b.dataset.id); if (!confirm(`Supprimer l'objectif « ${g.title || 'sans nom'} » ?`)) return; state.goals = state.goals.filter(x => x !== g); break; }
      case 'stepToggle': { const s = goal(b.dataset.id).steps.find(x => x.id === b.dataset.sid); s.done = !s.done; break; }
      case 'stepDel': { const g = goal(b.dataset.id); g.steps = g.steps.filter(x => x.id !== b.dataset.sid); break; }
      default: return;
    }
    save(); render();
  });

  app.addEventListener('change', e => {
    const t = e.target, a = t.dataset.act; if (!a) return;
    const m = view.tab === 'mois' ? getMonth(view.y, view.m) : null;
    const num = v => (v === '' ? null : Math.max(0, Math.min(24, parseFloat(v))));
    switch (a) {
      case 'rename': { const h = m.habits.find(x => x.id === t.dataset.hid); h.name = t.value.trim() || h.name; break; }
      case 'goal': { const h = m.habits.find(x => x.id === t.dataset.hid); const n = parseInt(t.value, 10); h.goal = n > 0 ? Math.min(n, daysIn(view.y, view.m)) : null; break; }
      case 'sleep': case 'focus': { const v = num(t.value); if (v == null || isNaN(v)) delete m[a][t.dataset.d]; else m[a][t.dataset.d] = v; break; }
      case 'note': state.notes[t.dataset.k] = t.value; save(); return; // pas de re-rendu
      case 'prioText': weekObj(t.dataset.wk).prios[t.dataset.i].text = t.value; save(); return;
      case 'goalTitle': goal(t.dataset.id).title = t.value; save(); return;
      case 'goalCat': goal(t.dataset.id).category = t.value; break;
      case 'goalDate': goal(t.dataset.id).deadline = t.value; break;
      default: return;
    }
    save(); render();
  });

  app.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key !== 'Enter') return;
    if (t.dataset.act === 'taskAdd' && t.value.trim()) {
      const k = t.dataset.k;
      (state.tasks[k] = state.tasks[k] || []).push({ id: uid(), text: t.value.trim(), done: false });
      save(); rerender(`.task-add[data-k="${k}"]`);
    } else if (t.dataset.act === 'stepAdd' && t.value.trim()) {
      goal(t.dataset.id).steps.push({ id: uid(), text: t.value.trim(), done: false });
      save(); rerender(`.task-add[data-id="${t.dataset.id}"]`);
    } else if (t.tagName === 'INPUT' && t.type !== 'date') {
      t.blur();
    }
  });

  /* ---------- Réglages ---------- */
  const dlg = document.getElementById('settings');
  document.getElementById('openSettings').addEventListener('click', () => {
    document.getElementById('moodEdit').innerHTML = state.settings.moods
      .map((e, i) => `<input value="${esc(e)}" data-i="${i}" maxlength="4" aria-label="Humeur ${i + 1}">`).join('');
    dlg.showModal();
  });
  document.getElementById('moodEdit').addEventListener('change', e => {
    const v = e.target.value.trim(); if (!v) return;
    state.settings.moods[e.target.dataset.i] = v; save(); render();
  });
  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `noxi-${todayIso}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  document.getElementById('importInput').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data.months) throw new Error('format');
      if (!confirm('Remplacer toutes les données actuelles par ce fichier ?')) return;
      state = Object.assign(blank(), data); save(); render(); dlg.close();
    } catch { alert('Fichier invalide.'); }
    e.target.value = '';
  });
  document.getElementById('resetBtn').addEventListener('click', () => {
    if (!confirm('Effacer définitivement toutes les données de NoXi ? Pense à exporter avant.')) return;
    state = blank(); save(); render(); dlg.close();
  });

  /* ---------- Mode démo (?demo) : données fictives, rien n'est sauvegardé ---------- */
  function demoState() {
    const s = blank();
    let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const y = today.getFullYear(), m = today.getMonth();
    const habits = DEFAULT_HABITS.map((name, i) => ({ id: 'h' + i, name, goal: [null, null, 20, 15, null, 12, null, null, null, 20][i] }));
    // mois en cours + mois précédent (pour que l'hebdo et le bilan aient des données même en début de mois)
    const fill = (yy, mm, el) => {
      const M = { habits: habits.map(h => ({ ...h })), checks: {}, mood: {}, sleep: {}, focus: {} };
      habits.forEach((h, i) => {
        M.checks[h.id] = {};
        const p = 0.45 + ((i * 37) % 45) / 100;
        for (let d = 1; d <= el; d++) if (rnd() < p) M.checks[h.id][d] = 1;
      });
      for (let d = 1; d <= el; d++) {
        M.mood[d] = Math.min(4, Math.floor(rnd() * 3) + 2 - (rnd() < .15 ? 2 : 0));
        M.sleep[d] = Math.round((6 + rnd() * 2.5) * 2) / 2;
        M.focus[d] = Math.round((1 + rnd() * 4) * 2) / 2;
      }
      s.months[mKey(yy, mm)] = M;
    };
    const py = m ? y : y - 1, pm = m ? m - 1 : 11;
    fill(py, pm, daysIn(py, pm));
    fill(y, m, today.getDate());
    const mon = mondayOf(today);
    const T = [['Réviser le cours d\'automatisation', 'Envoyer 3 candidatures'], ['Atelier n8n', 'Courses'], ['Rendu projet IA'], ['Sport 18 h', 'Appeler maman'], ['Préparer l\'oral'], [], ['Meal prep']];
    T.forEach((list, i) => { const k = iso(addDays(mon, i)); s.tasks[k] = list.map((text, j) => ({ id: uid(), text, done: addDays(mon, i) < today && j === 0 })); });
    s.weeks[iso(mon)] = { prios: [{ text: 'Finir le rendu du projet IA', done: false }, { text: '5 candidatures d\'alternance', done: true }, { text: '3 séances de sport', done: false }] };
    s.goals = [
      { id: 'g1', title: 'Décrocher mon alternance', category: 'Études', deadline: `${y + 1}-01-15`, steps: [['Mettre à jour le CV', 1], ['Portfolio en ligne', 1], ['20 candidatures', 0], ['Préparer les entretiens', 0]].map(([text, done]) => ({ id: uid(), text, done: !!done })) },
      { id: 'g2', title: 'Courir 10 km', category: 'Santé', deadline: `${y + 1}-03-01`, steps: [['3 km sans pause', 1], ['5 km', 0], ['7 km', 0], ['10 km', 0]].map(([text, done]) => ({ id: uid(), text, done: !!done })) },
      { id: 'g3', title: 'Lire 12 livres cette année', category: 'Perso', deadline: `${y}-12-31`, steps: Array.from({ length: 12 }, (_, i) => ({ id: uid(), text: `Livre ${i + 1}`, done: i < 9 })) },
    ];
    return s;
  }
  if (DEMO) document.querySelector('.top').insertAdjacentHTML('afterend', '<div class="demo-banner">Mode démo — données fictives, rien n\'est enregistré.</div>');

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    if (DEMO) return;
    if (localStorage.getItem(KEY + ':dirty') === '1') await push();
    if (localStorage.getItem(KEY + ':dirty') === '1' && !confirm('Des modifications ne sont pas encore envoyées (hors ligne). Te déconnecter quand même ?')) return;
    await fetch('/api/login', { method: 'DELETE' }).catch(() => {});
    [KEY, KEY + ':updated', KEY + ':dirty', KEY + ':auth'].forEach(k => localStorage.removeItem(k));
    state = blank(); dlg.close(); document.getElementById('app').innerHTML = ''; showLogin();
  });
  if (DEMO) document.getElementById('logoutBtn').hidden = true;

  boot();

  /* ---------- Appli installable (PWA) ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
  const installBtn = document.getElementById('installBtn');
  let installEvt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; installBtn.hidden = false; });
  installBtn.addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt(); await installEvt.userChoice; installEvt = null; installBtn.hidden = true;
  });
  addEventListener('appinstalled', () => { installBtn.hidden = true; });
})();
