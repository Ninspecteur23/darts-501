const test = require('node:test');
const assert = require('node:assert');
const R = require('../rules.js');

const d = (n, m = 1) => ({ n, m });
const T20 = d(20, 3), miss = d(0, 0);
const cfg = (o = {}) => ({ players: ['A', 'B'], legsToWin: 3, setsToWin: 1, twoClear: false, ...o });
// Une manche en 9 fléchettes pour le joueur qui engage, l'autre rate tout.
const nineDarter = [[T20, T20, T20], [miss, miss, miss], [T20, T20, T20], [miss, miss, miss], [T20, d(19, 3), d(12, 2)]];

test('finish sur un double obligatoire', () => {
  assert.equal(R.evaluate(40, [d(20, 2)]).checkout, true);
  assert.equal(R.evaluate(50, [d(25, 2)]).checkout, true);
  assert.equal(R.evaluate(40, [d(20), d(20)]).bust, true);
  assert.equal(R.evaluate(41, [d(20, 2)]).bust, true);   // reste 1
  assert.equal(R.evaluate(32, [T20]).left, 32);
});

test('9 fléchettes et alternance de l’engagement', () => {
  const s = R.replay(cfg(), nineDarter);
  assert.deepEqual(s.legs, [1, 0]);
  assert.equal(s.current, 1);
  assert.equal(s.stats[0].bestLeg, 9);
  assert.equal(s.stats[0].bestCheckout, 141);
  assert.equal(s.stats[0].c180, 2);
  assert.equal(s.stats[0].first9Darts, 9);
});

function playLegs(config, winners) {
  const visits = [];
  for (const w of winners) {
    if (R.replay(config, visits).current !== w) visits.push([miss, miss, miss]);
    visits.push([T20, T20, T20], [miss, miss, miss], [T20, T20, T20], [miss, miss, miss], [T20, d(19, 3), d(12, 2)]);
  }
  return R.replay(config, visits);
}

test('manches gagnantes puis sets', () => {
  assert.equal(playLegs(cfg(), [0, 0, 0]).winner, 0);
  const s = playLegs(cfg({ setsToWin: 2 }), [0, 0, 0]);
  assert.deepEqual([s.winner, s.sets, s.legs, s.current], [null, [1, 0], [0, 0], 1]);
});

test('dernier set : 2 manches d’écart, manche décisive à 5-5', () => {
  const c = cfg({ setsToWin: 2, twoClear: true });
  const toDecider = [0, 0, 0, 1, 1, 1];
  assert.equal(playLegs(c, [...toDecider, 0, 0, 1, 1, 0]).winner, null);
  assert.equal(playLegs(c, [...toDecider, 0, 0, 1, 1, 0, 0]).winner, 0);
  assert.equal(playLegs(c, [...toDecider, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1]).winner, 1);
});

test('propositions de finish', () => {
  const f = (s, n = 3) => R.checkout(s, n)?.map(R.label).join(' ') ?? null;
  assert.equal(f(170), 'T20 T20 Bull');
  assert.equal(f(40), 'D20');
  assert.equal(f(32), 'D16');
  for (const bogey of [169, 168, 166, 165, 163, 162, 159]) assert.equal(f(bogey), null);
  assert.equal(f(100, 1), null);
  for (let s = 2; s <= 170; s++) {
    const p = R.checkout(s, 3);
    if (p) assert.equal(R.evaluate(s, p).checkout, true, String(s));
  }
});
