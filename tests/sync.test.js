const test = require('node:test');
const assert = require('node:assert');
const S = require('../sync.js');

const person = (name, added = 1, removed = 0) => ({ [name.toLowerCase()]: { name, added, removed } });
const game = (id, ...names) => ({ id, players: names.map(name => ({ name })) });

test('la fusion réunit les deux appareils sans doublon', () => {
  const a = { people: person('Ana'), history: [game(10, 'Ana', 'Bo')] };
  const b = { people: person('Bo'), history: [game(10, 'Ana', 'Bo'), game(20, 'Bo')] };
  const m = S.merge(a, b);
  assert.deepEqual(S.names(m), ['Ana', 'Bo']);
  assert.deepEqual(m.history.map(x => x.id), [10, 20]);
});

test('une suppression ne réapparaît pas, un profil recréé repart de zéro', () => {
  const old = { people: person('Ana'), history: [game(10, 'Ana')] };
  const gone = S.merge({ people: person('Ana', 1, 15), history: [] }, old);
  assert.deepEqual([S.names(gone), gone.history], [[], []]);
  const back = S.merge(gone, { people: person('Ana', 20), history: [game(30, 'Ana'), game(10, 'Ana')] });
  assert.deepEqual(S.names(back), ['Ana']);
  assert.deepEqual(back.history.map(x => x.id), [30]);
});

test('prénoms : le plus récent l’emporte, une suppression se propage', () => {
  const a = { 'ana': { updated: 5, audio: 'AAA' }, 'bo|en': { updated: 1, audio: 'B' } };
  const b = { 'ana': { updated: 9, audio: null }, 'bo|fr': { updated: 2, audio: 'C' } };
  const m = S.mergeNames(a, b);
  assert.deepEqual(Object.keys(m), ['ana', 'bo|en', 'bo|fr']);
  assert.equal(m.ana.audio, null);
  assert.deepEqual(S.mergeNames(b, a), m);
});
