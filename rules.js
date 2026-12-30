// Règles du 501 (PDC) : logique pure, sans interface.
// Un match = une configuration + la liste des volées. Tout le reste est recalculé.
(function (root) {
  'use strict';

  const START = 501;
  const value = d => d.n * d.m;            // {n: 0..20 ou 25, m: 0..3}
  const isDouble = d => d.m === 2;         // le bullseye = {n:25, m:2}
  const label = d => {
    if (!d.m) return 'Raté';
    if (d.n === 25) return d.m === 2 ? 'Bull' : '25';
    return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;
  };

  // Évalue une volée en cours à partir du score restant.
  function evaluate(remaining, darts) {
    let left = remaining;
    for (let i = 0; i < darts.length; i++) {
      left -= value(darts[i]);
      if (left === 0 && isDouble(darts[i])) return { left: 0, scored: remaining, checkout: true, bust: false, done: true, used: i + 1 };
      if (left <= 1) return { left: remaining, scored: 0, checkout: false, bust: true, done: true, used: i + 1 };
    }
    return { left, scored: remaining - left, checkout: false, bust: false, done: darts.length >= 3, used: darts.length };
  }

  const newStats = () => ({
    darts: 0, points: 0, visits: 0, first9Points: 0, first9Darts: 0,
    c180: 0, c140: 0, c100: 0, bestCheckout: 0, bestLeg: 0,
    doubleDarts: 0, checkouts: 0, legsWon: 0, setsWon: 0
  });

  // config : { players: [nom], legsToWin, setsToWin, twoClear }
  // visits : [ [dart, dart, dart], ... ]
  function replay(config, visits) {
    const n = config.players.length;
    const s = {
      scores: Array(n).fill(START), legs: Array(n).fill(0), sets: Array(n).fill(0),
      legDarts: Array(n).fill(0), last: Array(n).fill(null),
      setIndex: 0, legIndex: 0, current: 0, winner: null, event: null,
      stats: config.players.map(newStats)
    };
    for (const darts of visits) {
      if (s.winner !== null) break;
      const p = s.current, st = s.stats[p], before = s.scores[p];
      const r = evaluate(before, darts);
      const used = r.checkout ? r.used : 3;

      let left = before;
      for (let i = 0; i < r.used; i++) {
        if (left === 50 || (left <= 40 && left % 2 === 0)) st.doubleDarts++;
        left -= value(darts[i]);
      }
      const early = Math.max(0, Math.min(used, 9 - s.legDarts[p]));
      if (early) { st.first9Darts += early; st.first9Points += r.scored; }
      s.legDarts[p] += used;
      st.darts += used; st.visits++; st.points += r.scored;
      if (r.scored === 180) st.c180++;
      else if (r.scored >= 140) st.c140++;
      else if (r.scored >= 100) st.c100++;
      s.scores[p] = r.left;
      s.last[p] = { scored: r.scored, bust: r.bust };
      s.event = { player: p, scored: r.scored, bust: r.bust, leg: false, set: false, match: false, setIndex: s.setIndex, legIndex: s.legIndex };

      if (!r.checkout) { s.current = (p + 1) % n; continue; }

      s.event.leg = true;
      st.checkouts++; st.legsWon++;
      st.bestCheckout = Math.max(st.bestCheckout, before);
      st.bestLeg = st.bestLeg ? Math.min(st.bestLeg, s.legDarts[p]) : s.legDarts[p];
      s.legs[p]++;

      if (setWon(config, s, p)) {
        s.event.set = true;
        s.sets[p]++; st.setsWon++;
        if (s.sets[p] >= config.setsToWin) { s.event.match = true; s.winner = p; continue; }
        s.setIndex++; s.legIndex = 0; s.legs.fill(0);
      } else {
        s.legIndex++;
      }
      s.scores.fill(START); s.legDarts.fill(0); s.last.fill(null);
      s.current = (s.setIndex + s.legIndex) % n;   // l'engagement alterne
    }
    return s;
  }

  // Dernier set à 2 joueurs (option) : 2 manches d'écart, puis manche décisive (5-5 en 3 gagnantes).
  function setWon(config, s, p) {
    const need = config.legsToWin, mine = s.legs[p];
    if (mine < need) return false;
    const deciding = config.twoClear && config.players.length === 2 && config.setsToWin > 1 &&
      s.sets[0] === config.setsToWin - 1 && s.sets[1] === config.setsToWin - 1;
    if (!deciding) return true;
    return mine - s.legs[1 - p] >= 2 || mine >= need + 3;
  }

  // ---- Propositions de finish ----
  const ALL = [];
  for (let n = 20; n >= 1; n--) for (const m of [3, 1, 2]) ALL.push({ n, m });
  ALL.push({ n: 25, m: 1 }, { n: 25, m: 2 });
  const DOUBLES = [20, 16, 18, 12, 10, 8, 19, 17, 14, 15, 6, 4, 13, 11, 9, 7, 5, 3, 2, 1, 25];

  const setupCost = d => {
    if (d.m === 2) return d.n === 25 ? 60 : 40;
    if (d.n === 25) return 14;
    if (d.m === 3) return 4 + (20 - d.n);
    return 1 + (20 - d.n) / 20;
  };
  const finishCost = d => DOUBLES.indexOf(d.n) * 2;

  // Meilleur chemin avec au plus `dartsLeft` fléchettes, ou null.
  function checkout(score, dartsLeft) {
    if (score < 2 || score > 170 || dartsLeft < 1) return null;
    // Sur 50, avec 2 fléchettes, on préfère 10 puis D20 au bull direct.
    if (score === 50 && dartsLeft >= 2) return [{ n: 10, m: 1 }, { n: 20, m: 2 }];
    const doubles = ALL.filter(isDouble);
    for (let size = 1; size <= dartsLeft; size++) {
      let best = null, bestCost = Infinity;
      const walk = (path, rest, cost) => {
        if (path.length === size - 1) {
          for (const d of doubles) {
            if (value(d) !== rest) continue;
            const c = cost + finishCost(d);
            if (c < bestCost) { bestCost = c; best = [...path, d]; }
          }
          return;
        }
        for (const d of ALL) {
          if (rest - value(d) < 2) continue;
          // la plus grosse fléchette en premier
          const order = path.length && value(d) > value(path[path.length - 1]) ? 0.5 : 0;
          walk([...path, d], rest - value(d), cost + setupCost(d) + order);
        }
      };
      walk([], score, 0);
      if (best) return best;
    }
    return null;
  }

  const api = { START, value, label, evaluate, replay, checkout };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(this);
