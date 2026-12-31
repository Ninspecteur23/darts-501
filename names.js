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

  root.Names = {
    get: name => run('readonly', s => s.get(key(name))),
    set: (name, bytes) => run('readwrite', s => s.put(bytes, key(name))),
    remove: name => run('readwrite', s => s.delete(key(name)))
  };
})(this);
