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

const settings = Object.assign({ guestVoice: false, first: 'list', legs: 3, sets: 1, checkout: true, twoClear: false, voice: 'en', players: [] }, store.get('settings', {}));
// data : { people: profils, history: matchs terminés }, partagé entre appareils
let data = store.get('data', null);
if (!data) {   // reprise des données de la première version
  const people = {};
  for (const name of store.get('profiles', [])) people[Sync.key(name)] = { name, added: 1, removed: 0 };
  data = Sync.merge({ people, history: store.get('history', []) }, Sync.empty());
}
let cloud = store.get('cloud', null);       // { repo, token }
const saveData = () => store.set('data', data);
const profiles = () => Sync.names(data);
function addProfile(name) {
  const k = Sync.key(name), old = data.people[k];
  if (old && old.added > old.removed) return old.name;
  data.people[k] = { name, added: Date.now(), removed: old?.removed || 0 };
  saveData();
  syncNow();
  return name;
}
let match = store.get('match', null);       // { id, config, visits, darts }

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
}

function ask(text, yes = 'OK', no = 'Annuler', withInput = false, other = '') {
  const d = $('dialog'), input = $('dialogInput');
  $('dialogText').textContent = text;
  $('dialogYes').textContent = yes;
  $('dialogNo').textContent = no || '';
  $('dialogNo').hidden = !no;
  $('dialogAlt').textContent = other;
  $('dialogAlt').hidden = !other;
  input.hidden = !withInput;
  input.value = '';
  d.returnValue = '';
  d.showModal();
  if (withInput) input.focus();
  return new Promise(res => d.addEventListener('close', () => {
    const ok = d.returnValue === 'yes';
    if (other) return res(d.returnValue);   // 'yes', 'alt' ou annulé
    res(withInput ? (ok ? input.value.trim() : '') : ok);
  }, { once: true }));
}

// ---------- Accueil ----------
const selected = name => settings.players.findIndex(p => Sync.key(p.name) === Sync.key(name));

function pick(name, guest) {
  if (settings.players.length >= 4) return ask('4 joueurs au maximum.', 'OK', null);
  if (selected(name) >= 0) return ask('Ce joueur est déjà dans la partie.', 'OK', null);
  settings.players.push({ name, guest });
  save();
  renderHome();
}

function renderHome() {
  show('home');
  $('resume').hidden = !match;
  const known = profiles();
  settings.players = settings.players.filter(p => p.guest || known.includes(p.name));
  $('chips').replaceChildren(
    ...known.map(name => el('button', {
      textContent: name, className: selected(name) >= 0 ? 'on' : '',
      onclick: () => {
        const i = selected(name);
        if (i < 0) return pick(name, false);
        settings.players.splice(i, 1); save(); renderHome();
      }
    })),
    el('button', { id: 'addGuest', className: 'ghost', textContent: '+ Invité', onclick: async () => {
      const name = await ask('Prénom de l’invité', 'Ajouter', 'Annuler', true);
      if (name) pick(name, !known.some(k => Sync.key(k) === Sync.key(name)));
    } }),
    el('button', { id: 'addProfile', className: 'ghost', textContent: '+ Profil', onclick: async () => {
      const name = await ask('Nouveau profil (ses stats sont gardées)', 'Créer', 'Annuler', true);
      if (!name) return;
      const final = addProfile(name);
      if (selected(final) < 0 && settings.players.length < 4) return pick(final, false);
      renderHome();
    } }));
  $('players').replaceChildren(...settings.players.map((p, i) => el('div', { className: 'playerRow' },
    el('span', {}, `${i + 1}. ${p.name}`, el('small', { textContent: p.guest ? 'invité' : '' })),
    el('button', { textContent: '✕', onclick: () => { settings.players.splice(i, 1); save(); renderHome(); } }))));
  $('playersHelp').hidden = settings.players.length >= 1;
  $('firstBlock').hidden = settings.players.length < 2;
  $('swap').hidden = settings.first !== 'list';
  $('first').replaceChildren(...[['list', 'Ordre'], ['random', 'Au sort'], ['bull', 'Au bull']].map(([value, label]) => el('button', {
    textContent: label, className: settings.first === value ? 'on' : '',
    onclick: () => { settings.first = value; save(); renderHome(); }
  })));
  $('start').disabled = !settings.players.length;
  segment('legs', [1, 2, 3, 4, 5, 6, 7], 'legs');
  segment('sets', [1, 2, 3, 4, 5], 'sets');
  $('optCheckout').checked = settings.checkout;
  $('optTwoClear').checked = settings.twoClear;
  $('optVoice').value = settings.voice;
  $('optGuestVoice').checked = settings.guestVoice;
  $('testGuest').hidden = !settings.guestVoice;
  $('twoClearRow').hidden = !(settings.players.length === 2 && settings.sets > 1);
}
function segment(id, values, key) {
  $(id).replaceChildren(...values.map(v => el('button', {
    textContent: v, className: settings[key] === v ? 'on' : '',
    onclick: () => { settings[key] = v; save(); renderHome(); }
  })));
}
const save = () => store.set('settings', settings);

$('swap').onclick = () => { settings.players.push(settings.players.shift()); save(); renderHome(); };
$('optCheckout').onchange = e => { settings.checkout = e.target.checked; save(); };
$('optTwoClear').onchange = e => { settings.twoClear = e.target.checked; save(); };
$('optVoice').onchange = e => { settings.voice = e.target.value; save(); Voice.load(settings.voice)?.catch(() => {}); };
$('testVoice').onclick = () => Voice.say(settings.voice, ['180'], text => { $('voiceStatus').textContent = text; });
document.addEventListener('pointerdown', () => { Voice.unlock(); if (settings.guestVoice) Voice.prime(); });
$('optGuestVoice').onchange = e => { settings.guestVoice = e.target.checked; save(); $('voiceStatus').textContent = ''; renderHome(); };
$('testGuest').onclick = () => {
  const guest = settings.players.find(p => p.guest)?.name || 'Camille';
  Voice.speak(settings.voice === 'fr' ? 'fr' : 'en', guest, text => { $('voiceStatus').textContent = text; });
};

// Fenêtre à plusieurs boutons ; renvoie l'index choisi, ou -1.
function choose(text, labels) {
  const d = $('choice');
  $('choiceText').textContent = text;
  d.returnValue = '';
  $('choiceButtons').replaceChildren(
    ...labels.map((label, i) => el('button', { textContent: label, onclick: () => d.close(String(i)) })),
    el('button', { className: 'ghost', textContent: 'Annuler', onclick: () => d.close('') }));
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === '' ? -1 : +d.returnValue), { once: true }));
}

// Désigne le premier lanceur et fait tourner la liste pour le placer en tête.
async function order(players) {
  if (players.length < 2 || settings.first === 'list') return players;
  let i;
  if (settings.first === 'random') {
    i = Math.floor(Math.random() * players.length);
    if (!await ask(`🎲 Tirage au sort\n${players[i].name} commence !`, 'C’est parti')) return null;
  } else {
    i = await choose('Chacun lance au bull.\nQui est le plus proche ?', players.map(p => p.name));
    if (i < 0) return null;
  }
  return [...players.slice(i), ...players.slice(0, i)];
}

function startMatch(players, rules) {
  match = {
    id: Date.now(), visits: [], darts: [],
    config: { players: players.map(p => p.name), guests: players.map(p => p.guest), ...rules }
  };
  taps = [];
  persist();
  openGame();
  announceGameOn();
}

$('start').onclick = async () => {
  if (!settings.players.length) return;
  Voice.unlock();
  if (match && !await ask('Abandonner le match en cours ?', 'Abandonner')) return;
  const players = await order(settings.players);
  if (players) startMatch(players, { legsToWin: settings.legs, setsToWin: settings.sets, twoClear: settings.twoClear });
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

// Annonces de début de manche : « second set, first leg, game on ».
const gameOn = s => [match.config.setsToWin > 1 ? `set_${s.setIndex + 1}` : null, `start_${s.legIndex + 1}`].filter(Boolean);
// Profil : prénom enregistré. Invité : voix de l'appareil, si l'option est activée.
const nameKey = i => !match.config.guests?.[i] ? `name:${match.config.players[i]}` :
  settings.guestVoice ? `guest:${match.config.players[i]}` : null;
const announceGameOn = () => { const s = state(); Voice.say(settings.voice, [...gameOn(s), nameKey(s.current)].filter(Boolean)); };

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
      onclick: () => { match.darts.splice(i, 1); taps.splice(i, 1); persist(); renderGame(); }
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
    [[20, 44, 1], [44, 60, 3], [60, 83, 1], [83, 100, 2]].forEach(([r1, r2, m]) => {
      const fill = m === 1 ? (dark ? '#16181b' : '#e9dfc4') : (dark ? '#d93a3a' : '#1f9d55');
      svg('path', { d: sector(r1, r2, a, a + step), fill, 'data-n': n, 'data-m': m });
    });
    svg('text', { x: 107.5 * Math.sin(i * step), y: -107.5 * Math.cos(i * step), 'text-anchor': 'middle', 'dominant-baseline': 'central' }).textContent = n;
  });
  svg('circle', { r: 20, fill: '#1f9d55', 'data-n': 25, 'data-m': 1 });
  svg('circle', { r: 9, fill: '#d93a3a', 'data-n': 25, 'data-m': 2 });
  svg('g', { id: 'markers' });
}
// Allume les cases touchées pendant la volée.
function drawMarkers() {
  const g = $('board').querySelector('#markers');
  taps.length = Math.min(taps.length, match.darts.length);
  g.replaceChildren();
  match.darts.forEach((d, i) => {
    const cell = taps[i] || (d.m && $('board').querySelector(`[data-n="${d.n}"][data-m="${d.m}"]`));
    if (!cell || !d.m) return;
    const copy = cell.cloneNode();
    copy.removeAttribute('data-n');
    copy.setAttribute('class', 'hit');
    g.append(copy);
  });
}

function addDart(dart, cell) {
  const s = state();
  if (Rules.evaluate(s.scores[s.current], match.darts).done) return;
  taps.length = match.darts.length;
  taps.push(cell);
  match.darts.push(dart);
  persist();
  renderGame();
}
$('board').addEventListener('pointerdown', e => {
  const cell = e.target.closest('[data-n]');
  if (cell) addDart({ n: +cell.dataset.n, m: +cell.dataset.m }, cell);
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
  const s = state(), e = s.event, names = match.config.players;
  renderGame();

  const phrases = [];
  if (e.leg) {
    phrases.push(e.match ? 'shot_match' : e.set ? `shot_set_${e.setIndex + 1}` : `shot_leg_${e.legIndex + 1}`);
    phrases.push(nameKey(e.player));
    if (!e.match) phrases.push(...gameOn(s), nameKey(s.current));
  } else {
    phrases.push(String(e.scored));
    const left = s.scores[s.current];
    if (Rules.checkout(left, 3)) phrases.push(nameKey(s.current), 'require', String(left));
  }
  Voice.say(settings.voice, phrases.filter(Boolean));

  if (!e.leg) return;
  const what = e.match ? 'le match' : e.set ? 'le set' : 'la manche';
  const ok = await ask(names.length === 1 ? `🎯 ${names[0]} termine ${what} !` : `🎯 ${names[e.player]} remporte ${what} !`, e.match ? 'Terminer' : 'Continuer', 'Corriger');
  if (!ok) return $('undo').onclick();
  if (e.match) finishMatch(s);
};

let finished = null;   // dernier match, pour le résumé et la revanche

function finishMatch(s, unfinished = false) {
  const { players: names, guests = [], ...rules } = match.config;
  // Les invités ne sont pas enregistrés.
  const players = names.map((name, i) => ({ name, won: s.winner === i, ...s.stats[i] })).filter((_, i) => !guests[i]);
  const id = match.id;
  if (players.length && !data.history.some(m => m.id === id)) {
    data.history.push({
      id, date: new Date().toISOString(), solo: names.length === 1, unfinished,
      legsToWin: rules.legsToWin, setsToWin: rules.setsToWin, players
    });
    saveData();
  }
  finished = { players: names.map((name, i) => ({ name, guest: !!guests[i] })), rules, result: s, unfinished };
  match = null;
  persist();
  syncNow();
  renderSummary();
}

function renderSummary() {
  const { players, rules, result: s, unfinished } = finished, solo = players.length === 1;
  show('summary');
  $('sumTitle').textContent = unfinished ? 'Partie interrompue' : solo ? '🎯 Terminé !' : `🏆 ${players[s.winner].name}`;
  const multi = rules.setsToWin > 1;
  $('sumScore').textContent = solo ? '' : `${multi ? 'Sets' : 'Manches'} : ${players.map((p, i) => `${p.name} ${multi ? s.stats[i].setsWon : s.stats[i].legsWon}`).join(' · ')}`;
  const rows = [
    ['Moyenne', st => average(st)],
    ['9 premières', st => average({ points: st.first9Points, darts: st.first9Darts })],
    ['Manches', st => st.legsWon],
    ['180', st => st.c180],
    ['140 à 179', st => st.c140],
    ['100 à 139', st => st.c100],
    ['Meilleur finish', st => st.bestCheckout || '–'],
    ['Meilleure manche', st => st.bestLeg ? `${st.bestLeg} fl.` : '–'],
    ['Doubles', st => st.doubleDarts ? `${Math.round(100 * st.checkouts / st.doubleDarts)} %` : '–']
  ];
  const row = (tag, label, cells) => el('tr', {}, el('th', { textContent: label }),
    ...cells.map((c, i) => el(tag, { textContent: c, className: !solo && s.winner === i ? 'win' : '' })));
  $('sumTable').replaceChildren(
    row('th', '', players.map(p => p.name)),
    ...rows.map(([label, value]) => row('td', label, s.stats.map(value))));
  $('sumNote').textContent = players.some(p => p.guest) ? 'Les statistiques des invités ne sont pas gardées.' : '';
  $('rematch').textContent = solo ? 'Rejouer' : 'Revanche';
}

// Mêmes joueurs, mêmes réglages. Avec « Ordre », c'est au suivant de commencer.
$('rematch').onclick = async () => {
  Voice.unlock();
  const { players, rules } = finished;
  const next = settings.first === 'list' ? [...players.slice(1), players[0]] : await order(players);
  if (next) startMatch(next, rules);
};
$('sumMenu').onclick = () => { Voice.stop(); renderHome(); };
$('sumStats').onclick = () => {
  Voice.stop();
  const p = finished.players.find(p => !p.guest);
  renderStats(p?.name, 'last');
};

// Arrête la partie avant la fin : seules les volées validées comptent.
$('end').onclick = async () => {
  const worthSaving = match.visits.length && (match.config.guests || []).some(g => !g);
  const choice = worthSaving ?
    await ask('Terminer la partie ?\nSeules les volées validées comptent.', 'Enregistrer les stats', 'Annuler', false, 'Ne rien enregistrer') :
    await ask('Terminer la partie ?', 'Terminer') && 'alt';
  if (choice !== 'yes' && choice !== 'alt') return;
  Voice.stop();
  wakeLock?.release();
  if (choice === 'yes') return finishMatch(state(), true);
  match = null;
  persist();
  renderHome();
};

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
  const names = profiles();
  if (!names.includes(player)) player = names[0];
  $('statPlayer').replaceChildren(...names.map(n => el('option', { value: n, textContent: n })));
  $('statPlayer').value = player || '';
  renderName();

  const mine = data.history.filter(m => m.players.some(p => p.name === player));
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
  const versus = chosen.filter(m => !m.solo && !m.unfinished).map(m => m.players.find(p => p.name === player));
  const cards = [
    ['Matchs gagnés', `${versus.filter(r => r.won).length} / ${versus.length}`],
    ['Parties en solo', chosen.filter(m => m.solo).length],
    ['Parties interrompues', chosen.filter(m => m.unfinished).length],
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
  // Face-à-face avec les autres profils
  for (const other of names.filter(n => n !== player)) {
    const duels = chosen.filter(m => !m.unfinished).map(m => [m.players.find(p => p.name === player), m.players.find(p => p.name === other)]).filter(d => d[1]);
    if (duels.length) cards.push([`Face à ${other}`, `${duels.filter(d => d[0].won).length} – ${duels.filter(d => d[1].won).length}`]);
  }
  $('statBody').replaceChildren(el('div', { className: 'grid' },
    ...cards.map(([label, v]) => el('div', { className: 'stat' }, el('b', { textContent: v }), el('span', { textContent: label })))));
}

// Recharge la dernière version ; les profils, les stats et la clé sont conservés.
$('update').onclick = async () => {
  try { await fetch('sw.js', { cache: 'reload' }); } catch { return ask('Pas de connexion internet.', 'OK', null); }
  for (const r of await navigator.serviceWorker?.getRegistrations() || []) await r.unregister();
  for (const k of await window.caches?.keys() || []) await caches.delete(k);
  await Promise.all(['./', 'index.html', 'style.css', 'rules.js', 'names.js', 'voice.js', 'sync.js', 'app.js'].map(f => fetch(f, { cache: 'reload' })));
  location.reload();
};

$('openStats').onclick = () => renderStats();
$('back').onclick = renderHome;
$('statPlayer').onchange = () => renderStats();
$('statPeriod').onchange = () => renderStats();

$('export').onclick = async () => {
  const file = new File([JSON.stringify(data)], 'flechettes-501.json', { type: 'application/json' });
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
    const incoming = JSON.parse(await file.text());
    if (!incoming.people || !Array.isArray(incoming.history)) throw new Error('format');
    data = Sync.merge(data, incoming);
    saveData();
    syncNow();
    renderStats();
    ask('Données importées.', 'OK', null);
  } catch { ask('Ce fichier n’est pas une sauvegarde valide.', 'OK', null); }
};
$('deleteProfile').onclick = async () => {
  const name = $('statPlayer').value;
  if (!name || !await ask(`Supprimer le profil « ${name} » et ses statistiques ?`, 'Supprimer')) return;
  data.people[Sync.key(name)].removed = Date.now();
  await Names.remove(name).catch(() => {});
  data = Sync.merge(data, Sync.empty());
  saveData();
  syncNow();
  renderStats('', 'all');
};

// ---------- Prénoms enregistrés (sur cet appareil) ----------
let recorder = null;
async function renderName(message) {
  const name = $('statPlayer').value;
  $('nameCard').hidden = !name;
  if (!name || recorder) return;
  const [mic, en, fr] = await Names.has(name).catch(() => []);
  const has = mic || en || fr;
  const detail = [mic && 'micro', en && 'fichier anglais', fr && 'fichier français'].filter(Boolean).join(', ');
  if (name !== $('statPlayer').value || recorder) return;
  $('namePlay').hidden = $('nameDelete').hidden = !has;
  $('nameRecord').textContent = has ? '🎙 Recommencer' : '🎙 Enregistrer';
  $('nameStatus').textContent = message || (has ? `Prénom de ${name} enregistré (${detail}).` : `Aucun enregistrement pour ${name}.`);
}
$('nameRecord').onclick = async () => {
  if (recorder) return recorder.stop?.();
  const name = $('statPlayer').value;
  recorder = {};   // évite un double lancement pendant la demande d'accès au micro
  let message;
  try {
    recorder = await Voice.record();
    $('nameStatus').textContent = `Dis « ${name} » maintenant…`;
    $('nameRecord').textContent = '⏹ Arrêter';
    const bytes = await recorder.done;
    await Names.remove(name);   // le micro remplace les fichiers importés
    await Names.set(name, bytes);
    syncNow();
    Voice.say(settings.voice === 'off' ? 'en' : settings.voice, [`name:${name}`]);
  } catch (e) {
    message = e.message === 'silence' ? 'Rien entendu : recommence plus près du micro.' :
      e.name === 'NotAllowedError' ? 'Accès au micro refusé. Autorise-le dans les réglages.' : 'L’enregistrement a échoué.';
  }
  recorder = null;
  renderName(message);
};
let importLang = 'en';
for (const [id, lang] of [['nameImportEn', 'en'], ['nameImportFr', 'fr']]) {
  $(id).onclick = () => { importLang = lang; $('nameFile').click(); };
}
$('nameFile').onchange = async e => {
  const file = e.target.files[0], name = $('statPlayer').value;
  e.target.value = '';
  if (!file || !name) return;
  if (file.size > 500000) return renderName('Fichier trop lourd : il faut un extrait de quelques secondes.');
  const bytes = await file.arrayBuffer();
  if (!await Voice.isSound(bytes)) return renderName('Ce fichier n’est pas un son lisible.');
  await Names.set(name, bytes, importLang);
  syncNow();
  Voice.say(importLang, [`name:${name}`]);
  renderName();
};
$('namePlay').onclick = () => Voice.say(settings.voice === 'off' ? 'en' : settings.voice, [`name:${$('statPlayer').value}`]);
$('nameDelete').onclick = async () => { await Names.remove($('statPlayer').value).catch(() => {}); syncNow(); renderName(); };

// ---------- Synchronisation ----------
// Les prénoms vont dans un second fichier du dépôt privé.
async function syncNames(cfg) {
  const bytesToText = bytes => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
  const textToBytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
  const local = Object.fromEntries(Object.entries(await Names.all()).map(([k, v]) =>
    [k, { updated: v.updated, audio: v.bytes ? bytesToText(v.bytes) : null }]));
  const merged = await Sync.syncNames(cfg, local);
  const now = await Names.all();   // a pu changer pendant l'envoi
  for (const [k, v] of Object.entries(merged)) {
    if (!now[k] || v.updated > now[k].updated) await Names.put(k, { updated: v.updated, bytes: v.audio ? textToBytes(v.audio) : null });
  }
}

let syncing = null, syncAgain = false, syncError = '';

function renderSync() {
  $('syncForm').hidden = !!cloud;
  $('syncActions').hidden = !cloud;
  const last = store.get('lastSync', null);
  $('syncStatus').textContent = !cloud ? 'Non connecté : les données restent sur cet appareil.' :
    syncing ? 'Synchronisation…' :
    syncError ? `⚠️ ${syncError}` :
    `Connecté à ${cloud.repo}.${last ? ` Dernière synchro : ${new Date(last).toLocaleString('fr-FR')}.` : ''}`;
}

function syncNow() {
  if (!cloud) return;
  if (syncing) { syncAgain = true; return; }
  const used = cloud;
  syncing = Sync.sync(used, data).then(async merged => {
    if (cloud !== used) return;
    data = Sync.merge(data, merged);   // garde ce qui a changé pendant la synchro
    saveData();
    await syncNames(used);
    syncError = '';
    store.set('lastSync', Date.now());
  }).catch(e => {
    syncError = e instanceof TypeError ? 'Hors ligne : envoi à la prochaine connexion.' : e.message;
  }).finally(() => {
    syncing = null;
    if (syncAgain) { syncAgain = false; syncNow(); }
    renderSync();
    if (!$('home').hidden && !$('dialog').open) renderHome();
    if (!$('statsScreen').hidden) renderStats();
  });
  renderSync();
}

$('syncConnect').onclick = async () => {
  const cfg = { repo: $('syncRepo').value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''), token: $('syncToken').value.trim() };
  if (!/^[\w.-]+\/[\w.-]+$/.test(cfg.repo) || !cfg.token) return ask('Indique le dépôt (compte/nom) et la clé.', 'OK', null);
  try { await Sync.check(cfg); } catch (e) { return ask(e instanceof TypeError ? 'Pas de connexion internet.' : e.message, 'OK', null); }
  cloud = cfg;
  store.set('cloud', cloud);
  $('syncToken').value = '';
  syncNow();
};
$('syncNow').onclick = syncNow;
$('syncOff').onclick = async () => {
  if (!await ask('Déconnecter cet appareil ? La clé sera effacée, les stats restent ici.', 'Déconnecter')) return;
  cloud = null;
  syncError = '';
  store.set('cloud', null);
  renderSync();
};
window.addEventListener('online', syncNow);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });

buildBoard();
saveData();
Voice.load(settings.voice)?.catch(() => {});
const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '';
if (owner) $('syncRepo').value = `${owner}/darts-501-data`;
renderSync();
renderHome();
syncNow();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
