// Profils et matchs, partagés entre appareils par un dépôt GitHub privé.
(function (root) {
  'use strict';

  const empty = () => ({ people: {}, history: [] });
  const key = name => name.trim().toLowerCase();

  // Fusion de deux jeux de données. Un profil est actif s'il a été ajouté après sa dernière suppression.
  function merge(a, b) {
    const people = {};
    for (const src of [a.people || {}, b.people || {}]) {
      for (const [k, p] of Object.entries(src)) {
        const o = people[k];
        people[k] = o ? {
          name: p.added > o.added ? p.name : o.name,
          added: Math.max(o.added, p.added), removed: Math.max(o.removed, p.removed)
        } : { name: p.name, added: p.added || 0, removed: p.removed || 0 };
      }
    }
    const matches = new Map();
    for (const m of [...(a.history || []), ...(b.history || [])]) matches.set(m.id, m);
    const history = [...matches.values()]
      .map(m => ({ ...m, players: m.players.filter(p => m.id > (people[key(p.name)]?.removed || 0)) }))
      .filter(m => m.players.length)
      .sort((x, y) => x.id - y.id);
    const sorted = Object.fromEntries(Object.keys(people).sort().map(k => [k, people[k]]));
    return { people: sorted, history };
  }

  const names = data => Object.values(data.people).filter(p => p.added > p.removed).map(p => p.name)
    .sort((a, b) => a.localeCompare(b, 'fr'));

  const toBase64 = text => {
    let bin = '';
    for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte);
    return btoa(bin);
  };
  const fromBase64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));

  class SyncError extends Error {
    constructor(status) {
      super(status === 401 ? 'Clé refusée ou expirée.' :
        status === 403 ? 'La clé n’a pas le droit d’écrire dans ce dépôt (ou limite GitHub atteinte).' :
        status === 404 ? 'Dépôt introuvable, ou la clé n’y a pas accès.' : `Erreur GitHub ${status}.`);
      this.status = status;
    }
  }

  async function api(cfg, path, options = {}) {
    return fetch(`https://api.github.com/repos/${cfg.repo}${path}`, {
      ...options, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}` }
    });
  }

  // Refuse un dépôt public : les données y seraient visibles par tous.
  async function check(cfg) {
    const res = await api(cfg, '');
    if (!res.ok) throw new SyncError(res.status);
    if (!(await res.json()).private) throw new Error('Ce dépôt est public. Choisis un dépôt privé.');
  }

  async function read(cfg, path, missing) {
    const res = await api(cfg, `/contents/${path}`);
    if (res.status === 404) return { data: missing, sha: undefined };
    if (!res.ok) throw new SyncError(res.status);
    const file = await res.json();
    let content = file.content;
    if (!content) {   // au-delà de 1 Mo
      const blob = await api(cfg, `/git/blobs/${file.sha}`);
      if (!blob.ok) throw new SyncError(blob.status);
      content = (await blob.json()).content;
    }
    return { data: JSON.parse(fromBase64(content)), sha: file.sha };
  }

  // Lit un fichier du dépôt, fusionne, réécrit si besoin. Recommence si l'autre appareil a écrit entre-temps.
  async function update(cfg, path, missing, combine, normalize, message) {
    for (let attempt = 0; ; attempt++) {
      const remote = await read(cfg, path, missing);
      const merged = combine(remote.data);
      if (JSON.stringify(merged) === JSON.stringify(normalize(remote.data))) return merged;
      const res = await api(cfg, `/contents/${path}`, {
        method: 'PUT',
        body: JSON.stringify({ message, content: toBase64(JSON.stringify(merged)), sha: remote.sha })
      });
      if (res.ok) return merged;
      if (![409, 422].includes(res.status) || attempt >= 3) throw new SyncError(res.status);
    }
  }

  const sync = (cfg, local) => update(cfg, 'data.json', empty(), remote => merge(remote, local),
    remote => merge(remote, empty()), 'Mise à jour des statistiques');

  // Prénoms enregistrés : { clé: { updated, audio (base64) ou null } } ; le plus récent l'emporte.
  function mergeNames(a, b) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) if (!out[k] || v.updated > out[k].updated) out[k] = v;
    return Object.fromEntries(Object.keys(out).sort().map(k => [k, out[k]]));
  }
  const syncNames = (cfg, local) => update(cfg, 'names.json', {}, remote => mergeNames(remote, local),
    remote => mergeNames(remote, {}), 'Mise à jour des prénoms');

  const exported = { merge, names, key, empty, check, sync, mergeNames, syncNames };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.Sync = exported;
})(this);
