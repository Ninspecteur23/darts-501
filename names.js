// Prénoms enregistrés avec le micro. Ils restent sur cet appareil : ni synchronisés, ni exportés.
(function (root) {
  'use strict';
  const key = name => name.trim().toLowerCase();
  let db = null;

  const open = () => db || (db = new Promise((ok, ko) => {
    const r = indexedDB.open('f501-names', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { db = null; ko(r.error); };
  }));

  async function run(mode, action) {
    const tx = (await open()).transaction('clips', mode);
    const req = action(tx.objectStore('clips'));
    return new Promise((ok, ko) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => ko(tx.error); });
  }

  // Une entrée : { updated, bytes } ; bytes vaut null après une suppression (pour la propager).
  // Clé « prénom » (micro, toutes langues) ou « prénom|en », « prénom|fr » (fichiers importés).
  const entry = v => v instanceof ArrayBuffer ? { updated: 1, bytes: v } : v;
  const read = async k => entry(await run('readonly', s => s.get(k)));
  const write = (k, v) => run('readwrite', s => s.put(v, k));

  root.Names = {
    // L'enregistrement à jouer pour cette langue, ou null.
    get: async (name, lang) => (await read(`${key(name)}|${lang}`))?.bytes || (await read(key(name)))?.bytes || null,
    has: async name => (await Promise.all(['', '|en', '|fr'].map(x => read(key(name) + x)))).map(v => !!v?.bytes),
    set: (name, bytes, lang) => write(key(name) + (lang ? `|${lang}` : ''), { updated: Date.now(), bytes }),
    remove: async name => {
      for (const k of ['', '|en', '|fr'].map(x => key(name) + x)) {
        if ((await read(k))?.bytes) await write(k, { updated: Date.now(), bytes: null });
      }
    },
    all: async () => {
      const keys = await run('readonly', s => s.getAllKeys());
      return Object.fromEntries(await Promise.all(keys.map(async k => [k, await read(k)])));
    },
    put: write
  };
})(this);
