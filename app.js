'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem('f501.' + k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem('f501.' + k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué */ } }
};

const settings = Object.assign({ legs: 3, sets: 1, checkout: true, twoClear: false, voice: 'en', names: ['', ''] }, store.get('settings', {}));
let profiles = store.get('profiles', []);   // [nom]
let history = store.get('history', []);     // matchs terminés
let match = store.get('match', null);       // { id, config, visits, darts }

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}

function ask(text, yes = 'OK', no = 'Annuler') {
  const d = $('dialog');
  $('dialogText').textContent = text;
  $('dialogYes').textContent = yes;
  $('dialogNo').textContent = no || '';
  $('dialogNo').hidden = !no;
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true }));
}

// ---------- Accueil ----------
function renderHome() {
  show('home');
  $('resume').hidden = !match;
  $('profiles').replaceChildren(...profiles.map(p => el('option', { value: p })));
  $('players').replaceChildren(...settings.names.map((name, i) => {
    const input = el('input', { type: 'text', value: name, placeholder: `Joueur ${i + 1}`, maxLength: 20, autocomplete: 'off' });
    input.setAttribute('list', 'profiles');
    input.oninput = () => { settings.names[i] = input.value; save(); };
    const row = el('div', { className: 'playerRow' }, input);
    if (settings.names.length > 2) {
      row.append(el('button', { textContent: '✕', onclick: () => { settings.names.splice(i, 1); save(); renderHome(); } }));
    }
    return row;
  }));
  $('addPlayer').hidden = settings.names.length >= 4;
  segment('legs', [1, 2, 3, 4, 5, 6, 7], 'legs');
  segment('sets', [1, 2, 3, 4, 5], 'sets');
  $('optCheckout').checked = settings.checkout;
  $('optTwoClear').checked = settings.twoClear;
  $('optVoice').value = settings.voice;
  $('twoClearRow').hidden = !(settings.names.length === 2 && settings.sets > 1);
}
function segment(id, values, key) {
  $(id).replaceChildren(...values.map(v => el('button', {
    textContent: v, className: settings[key] === v ? 'on' : '',
    onclick: () => { settings[key] = v; save(); renderHome(); }
  })));
}
const save = () => store.set('settings', settings);

$('addPlayer').onclick = () => { settings.names.push(''); save(); renderHome(); };
$('optCheckout').onchange = e => { settings.checkout = e.target.checked; save(); };
$('optTwoClear').onchange = e => { settings.twoClear = e.target.checked; save(); };
$('optVoice').onchange = e => { settings.voice = e.target.value; save(); };
$('testVoice').onclick = () => Voice.say(settings.voice, [Voice.T[settings.voice]?.score(180)].filter(Boolean));

$('start').onclick = async () => {
  const names = settings.names.map((n, i) => n.trim() || `Joueur ${i + 1}`);
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) return ask('Deux joueurs ont le même nom.', 'OK', null);
  if (match && !await ask('Abandonner le match en cours ?', 'Abandonner')) return;
  // Un nom saisi devient un profil ; les noms par défaut ne sont pas enregistrés.
  const players = names.map((n, i) => {
    if (!settings.names[i].trim()) return n;
    const known = profiles.find(p => p.toLowerCase() === n.toLowerCase());
    if (!known) profiles.push(n);
    return known || n;
  });
  store.set('profiles', profiles);
  match = {
    id: Date.now(), visits: [], darts: [],
    config: { players, legsToWin: settings.legs, setsToWin: settings.sets, twoClear: settings.twoClear }
  };
  persist();
  openGame();
  announceGameOn();
};
$('resume').onclick = () => openGame();

// ---------- Jeu ----------
const persist = () => store.set('match', match);
const state = () => Rules.replay(match.config, match.visits);
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* non disponible */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('game').hidden) keepAwake(); });

function openGame() {
  const s = state();
  if (s.winner !== null) return finishMatch(s);   // app fermée avant « Terminer »
  show('game'); keepAwake(); renderGame();
}

function announceGameOn() {
  const s = state(), t = Voice.T[settings.voice];
  if (t) Voice.say(settings.voice, [t.gameOn(s.setIndex, s.legIndex, match.config.players[s.current], match.config.setsToWin > 1)]);
}

const average = st => st.darts ? (st.points * 3 / st.darts).toFixed(2) : '–';

function renderGame() {
  const s = state(), c = match.config, p = s.current;
  const turn = Rules.evaluate(s.scores[p], match.darts);
  const multi = c.setsToWin > 1;

  $('matchInfo').textContent = `${multi ? `Set ${s.setIndex + 1} · ` : ''}Manche ${s.legIndex + 1} — ${c.legsToWin} manche${c.legsToWin > 1 ? 's' : ''}${multi ? ` / ${c.setsToWin} sets` : ''}`;
  $('mute').textContent = settings.voice === 'off' ? '🔇' : '🔊';
  $('turn').textContent = `À ${c.players[p]} de jouer`;

  $('darts').replaceChildren(
    ...[0, 1, 2].map(i => el('button', {
      textContent: match.darts[i] ? Rules.label(match.darts[i]) : '–',
      disabled: !match.darts[i],
      title: 'Toucher pour retirer',
      onclick: () => { match.darts.splice(i, 1); persist(); renderGame(); }
    })),
    el('div', { className: 'total' + (turn.bust ? ' bust' : ''), textContent: turn.bust ? 'BUST' : turn.scored })
  );

  let hint = '';
  if (turn.checkout) hint = 'Game shot ! Valide la volée.';
  else if (turn.bust) hint = 'Bust : la volée ne compte pas.';
  else if (settings.checkout && !turn.done) {
    const path = Rules.checkout(turn.left, 3 - match.darts.length);
    if (path) hint = `Finish ${turn.left} : ${path.map(Rules.label).join(' · ')}`;
  }
  $('hint').textContent = hint;

  $('undo').disabled = !match.darts.length && !match.visits.length;
  $('miss').disabled = turn.done;
  $('validate').disabled = !turn.done;

  $('scores').replaceChildren(...c.players.map((name, i) => {
    const st = s.stats[i], last = s.last[i];
    return el('div', { className: 'p' + (i === p ? ' active' : '') },
      el('div', { className: 'name', textContent: name }),
      el('div', { className: 'score', textContent: i === p ? turn.left : s.scores[i] }),
      el('div', { className: 'meta', textContent: `${multi ? `Sets ${s.sets[i]} · ` : ''}Manches ${s.legs[i]}` }),
      el('div', { className: 'meta', textContent: `Moy. ${average(st)} · Dern. ${last ? (last.bust ? 'bust' : last.scored) : '–'}` }));
  }));
  drawMarkers();
}

// Cible : les anneaux double et triple sont élargis pour être faciles à toucher.
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const NS = 'http://www.w3.org/2000/svg';
let taps = [];
function svg(tag, attrs, parent = $('board')) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent.append(node);
  return node;
}
function sector(r1, r2, a1, a2) {
  const pt = (r, a) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
  return `M${pt(r1, a1)}L${pt(r2, a1)}A${r2} ${r2} 0 0 1 ${pt(r2, a2)}L${pt(r1, a2)}A${r1} ${r1} 0 0 0 ${pt(r1, a1)}Z`;
}
function buildBoard() {
  svg('circle', { r: 114, fill: '#000', 'data-n': 0, 'data-m': 0 });
  const step = Math.PI / 10;
  ORDER.forEach((n, i) => {
    const a = i * step - step / 2, dark = i % 2 === 0;
    [[20, 50, 1], [50, 68, 3], [68, 80, 1], [80, 99, 2]].forEach(([r1, r2, m]) => {
      const fill = m === 1 ? (dark ? '#16181b' : '#e9dfc4') : (dark ? '#d93a3a' : '#1f9d55');
      svg('path', { d: sector(r1, r2, a, a + step), fill, 'data-n': n, 'data-m': m });
    });
    svg('text', { x: 107 * Math.sin(i * step), y: -107 * Math.cos(i * step), 'text-anchor': 'middle', 'dominant-baseline': 'central' }).textContent = n;
  });
  svg('circle', { r: 20, fill: '#1f9d55', 'data-n': 25, 'data-m': 1 });
  svg('circle', { r: 9, fill: '#d93a3a', 'data-n': 25, 'data-m': 2 });
  svg('g', { id: 'markers' });
}
function drawMarkers() {
  const g = $('board').querySelector('#markers');
  taps.length = Math.min(taps.length, match.darts.length);
  g.replaceChildren();
  taps.forEach(t => t && svg('circle', { class: 'marker', cx: t.x, cy: t.y, r: 2.6 }, g));
}

function addDart(dart, point) {
  const s = state();
  if (Rules.evaluate(s.scores[s.current], match.darts).done) return;
  taps.length = match.darts.length;
  taps.push(point);
  match.darts.push(dart);
  persist();
  renderGame();
}
$('board').addEventListener('pointerdown', e => {
  const target = e.target.closest('[data-n]');
  if (!target) return;
  const m = $('board').getScreenCTM().inverse();
  const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  target.classList.add('flash');
  setTimeout(() => target.classList.remove('flash'), 150);
  addDart({ n: +target.dataset.n, m: +target.dataset.m }, point);
});
$('miss').onclick = () => addDart({ n: 0, m: 0 }, null);

// Corriger : retire la dernière fléchette, sinon rouvre la volée précédente.
$('undo').onclick = () => {
  if (match.darts.length) match.darts.pop();
  else match.darts = match.visits.pop() || [];
  taps = [];
  Voice.stop();
  persist();
  renderGame();
};

$('validate').onclick = async () => {
  match.visits.push(match.darts);
  match.darts = [];
  taps = [];
  persist();
  const s = state(), e = s.event, t = Voice.T[settings.voice], names = match.config.players;
  renderGame();

  if (t) {
    const phrases = [];
    if (e.leg) {
      phrases.push(t.shot(e));
      if (!e.match) phrases.push(t.gameOn(s.setIndex, s.legIndex, names[s.current], match.config.setsToWin > 1));
    } else {
      phrases.push(t.score(e.scored));
      const left = s.scores[s.current];
      if (Rules.checkout(left, 3)) phrases.push(t.require(names[s.current], left));
    }
    Voice.say(settings.voice, phrases);
  }

  if (!e.leg) return;
  const what = e.match ? 'le match' : e.set ? 'le set' : 'la manche';
  const ok = await ask(`🎯 ${names[e.player]} remporte ${what} !`, e.match ? 'Terminer' : 'Continuer', 'Corriger');
  if (!ok) return $('undo').onclick();
  if (e.match) finishMatch(s);
};

function finishMatch(s) {
  history.push({
    id: match.id, date: new Date().toISOString(),
    legsToWin: match.config.legsToWin, setsToWin: match.config.setsToWin,
    players: match.config.players.map((name, i) => ({ name, won: s.winner === i, ...s.stats[i] }))
  });
  store.set('history', history);
  match = null;
  persist();
  renderStats(history.at(-1).players[s.winner].name, 'last');
}

$('quit').onclick = () => { Voice.stop(); wakeLock?.release(); renderHome(); };
$('mute').onclick = () => {
  if (settings.voice === 'off') settings.voice = store.get('lastVoice', 'en');
  else { store.set('lastVoice', settings.voice); settings.voice = 'off'; Voice.stop(); }
  save();
  renderGame();
};

// ---------- Statistiques ----------
const monthKey = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

function renderStats(player = $('statPlayer').value, period = $('statPeriod').value || 'all') {
  show('statsScreen');
  const names = [...new Set([...profiles, ...history.flatMap(m => m.players.map(p => p.name))])];
  if (!names.includes(player)) player = names[0];
  $('statPlayer').replaceChildren(...names.map(n => el('option', { value: n, textContent: n })));
  $('statPlayer').value = player || '';

  const mine = history.filter(m => m.players.some(p => p.name === player));
  const months = [...new Set(mine.map(m => monthKey(m.date)))].sort().reverse();
  const years = [...new Set(months.map(m => m.slice(0, 4)))];
  const options = [['all', 'Tout'], ['last', 'Dernier match'],
    ...months.map(m => [m, new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })]),
    ...years.map(y => [y, `Année ${y}`])];
  if (!options.some(o => o[0] === period)) period = 'all';
  $('statPeriod').replaceChildren(...options.map(([value, textContent]) => el('option', { value, textContent })));
  $('statPeriod').value = period;

  const chosen = period === 'all' ? mine : period === 'last' ? mine.slice(-1) : mine.filter(m => monthKey(m.date).startsWith(period));
  if (!chosen.length) return $('statBody').replaceChildren(el('p', { className: 'card note', textContent: 'Aucun match terminé pour l’instant.' }));

  const rows = chosen.map(m => m.players.find(p => p.name === player));
  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  const max = k => Math.max(0, ...rows.map(r => r[k]));
  const bestLegs = rows.map(r => r.bestLeg).filter(Boolean);
  const cards = [
    ['Matchs gagnés', `${rows.filter(r => r.won).length} / ${rows.length}`],
    ['Manches gagnées', sum('legsWon')],
    ['Moyenne (3 fléch.)', average({ points: sum('points'), darts: sum('darts') })],
    ['Moyenne 9 premières', average({ points: sum('first9Points'), darts: sum('first9Darts') })],
    ['Réussite aux doubles', sum('doubleDarts') ? `${Math.round(100 * sum('checkouts') / sum('doubleDarts'))} %` : '–'],
    ['Meilleur finish', max('bestCheckout') || '–'],
    ['Meilleure manche', bestLegs.length ? `${Math.min(...bestLegs)} fléch.` : '–'],
    ['180', sum('c180')],
    ['140 à 179', sum('c140')],
    ['100 à 139', sum('c100')]
  ];
  $('statBody').replaceChildren(el('div', { className: 'grid' },
    ...cards.map(([label, v]) => el('div', { className: 'stat' }, el('b', { textContent: v }), el('span', { textContent: label })))));
}

$('openStats').onclick = () => renderStats();
$('back').onclick = renderHome;
$('statPlayer').onchange = () => renderStats();
$('statPeriod').onchange = () => renderStats();

$('export').onclick = async () => {
  const file = new File([JSON.stringify({ profiles, history })], 'flechettes-501.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = el('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('import').onclick = () => $('importFile').click();
$('importFile').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.profiles) || !Array.isArray(data.history)) throw new Error('format');
    profiles = [...new Set([...profiles, ...data.profiles])];
    const known = new Set(history.map(m => m.id));
    history = [...history, ...data.history.filter(m => !known.has(m.id))].sort((a, b) => a.id - b.id);
    store.set('profiles', profiles);
    store.set('history', history);
    renderStats();
    ask('Données importées.', 'OK', null);
  } catch { ask('Ce fichier n’est pas une sauvegarde valide.', 'OK', null); }
};
$('deleteProfile').onclick = async () => {
  const name = $('statPlayer').value;
  if (!name || !await ask(`Supprimer le profil « ${name} » et ses statistiques ?`, 'Supprimer')) return;
  profiles = profiles.filter(p => p !== name);
  for (const m of history) m.players = m.players.filter(p => p.name !== name);
  history = history.filter(m => m.players.length);
  store.set('profiles', profiles);
  store.set('history', history);
  renderStats('', 'all');
};

buildBoard();
renderHome();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
