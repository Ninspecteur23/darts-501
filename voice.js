// Voix de robot enregistrée dans l'application (voir tools/make-voice.py).
(function (root) {
  'use strict';
  const Ctx = root.AudioContext || root.webkitAudioContext;
  const loaded = {};   // langue -> promesse { bytes, index }
  let ctx = null, playing = [], turn = 0;

  // À appeler pendant un toucher : Safari n'autorise le son qu'à ce moment-là.
  function unlock() {
    if (!Ctx) return;
    // Sur iPhone / iPad, laisse le son passer même en mode silencieux (quand Safari le permet).
    try { if (root.navigator.audioSession) root.navigator.audioSession.type = 'playback'; } catch { /* ignoré */ }
    ctx = ctx || new Ctx();
    if (ctx.state !== 'running') ctx.resume();
  }

  const RATE = 11025;
  // Table de décodage µ-law
  const MULAW = Float32Array.from({ length: 256 }, (_, i) => {
    const u = ~i & 255, t = (((u & 15) << 3) + 132) << ((u & 112) >> 4);
    return ((u & 128) ? 132 - t : t - 132) / 32768;
  });

  function load(lang) {
    if (lang === 'off') return null;
    loaded[lang] = loaded[lang] || (async () => {
      const get = async ext => {
        const r = await fetch(`audio/voice-${lang}.${ext}`);
        if (!r.ok) throw new Error(r.status);
        return r;
      };
      const [index, bytes] = await Promise.all([get('json').then(r => r.json()), get('ulaw').then(r => r.arrayBuffer())]);
      return { index, bytes: new Uint8Array(bytes) };
    })().catch(e => { delete loaded[lang]; throw e; });
    return loaded[lang];
  }

  // Décode un seul extrait : très peu de mémoire.
  function clipBuffer(voice, [from, length]) {
    const buffer = ctx.createBuffer(1, length, RATE), out = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) out[i] = MULAW[voice.bytes[from + i]];
    return buffer;
  }

  function stop() {
    turn++;
    for (const s of playing) s.stop();
    playing = [];
  }

  // keys : noms des annonces à enchaîner. onStatus(texte) sert au bouton de test.
  async function say(lang, keys, onStatus) {
    const report = text => onStatus && onStatus(text);
    if (lang === 'off') return report('Les annonces sont désactivées : choisis Anglais ou Français.');
    if (!Ctx) return report('Cet appareil ne permet pas de jouer le son.');
    stop();
    unlock();
    const mine = turn;
    let voice;
    try { voice = await load(lang); } catch { return report('La voix n’a pas pu être chargée. Vérifie la connexion.'); }
    if (mine !== turn) return;
    let at = ctx.currentTime + 0.05;
    for (const key of keys) {
      if (!voice.index[key]) continue;
      const source = ctx.createBufferSource();
      source.buffer = clipBuffer(voice, voice.index[key]);
      source.connect(ctx.destination);
      source.start(at);
      playing.push(source);
      at += source.buffer.duration + 0.15;
    }
    report(ctx.state === 'running' ? 'La voix est lancée. Rien entendu ? Monte le volume.' : 'Le son est bloqué : touche à nouveau le bouton.');
  }

  root.Voice = { say, stop, load, unlock };
})(this);
