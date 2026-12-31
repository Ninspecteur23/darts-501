// Annonces enregistrées avec ElevenLabs (voir tools/make-voice.py).
(function (root) {
  'use strict';
  const Ctx = root.AudioContext || root.webkitAudioContext;
  const loaded = {};   // langue -> promesse { bytes, index }
  let ctx = null, playing = [], turn = 0, recording = false;

  // À appeler pendant un toucher : Safari n'autorise le son qu'à ce moment-là.
  function unlock() {
    if (!Ctx || recording) return;
    // Sur iPhone / iPad, laisse le son passer même en mode silencieux (quand Safari le permet).
    try { if (root.navigator.audioSession) root.navigator.audioSession.type = 'playback'; } catch { /* ignoré */ }
    ctx = ctx || new Ctx();
    if (ctx.state !== 'running') ctx.resume();
  }

  function load(lang) {
    if (lang === 'off') return null;
    loaded[lang] = loaded[lang] || (async () => {
      const get = async ext => {
        const r = await fetch(`audio/voice-${lang}.${ext}`);
        if (!r.ok) throw new Error(r.status);
        return r;
      };
      const [index, bytes] = await Promise.all([get('json').then(r => r.json()), get('bin').then(r => r.arrayBuffer())]);
      return { index, bytes };
    })().catch(e => { delete loaded[lang]; throw e; });
    return loaded[lang];
  }

  // Décode un seul extrait MP3 : très peu de mémoire.
  function clipBuffer(voice, [from, size]) {
    return new Promise((ok, ko) => ctx.decodeAudioData(voice.bytes.slice(from, from + size), ok, ko));
  }

  // Synthèse vocale de l'appareil, pour les prénoms des invités.
  const synth = root.speechSynthesis;
  let utterance = null, primed = false;   // garder une référence : sinon Safari peut abandonner l'annonce

  // Résout quand le prénom est dit (ou au bout de 2,5 s si la voix ne répond pas).
  function speak(lang, text, onStatus) {
    const report = message => onStatus && onStatus(message);
    if (!synth) { report('Cet appareil ne propose pas de synthèse vocale.'); return Promise.resolve(); }
    session('playback');
    return new Promise(done => {
      let started = false;
      const timer = setTimeout(() => { if (!started) report('La voix de l’appareil n’a pas démarré.'); done(); }, 2500);
      const end = () => { clearTimeout(timer); done(); };
      if (synth.speaking || synth.pending) synth.cancel();
      utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang === 'fr' ? 'fr-FR' : 'en-GB';
      utterance.onstart = () => { started = true; report('La voix est lancée. Rien entendu ? Monte le volume.'); };
      utterance.onend = end;
      utterance.onerror = e => { if (!['canceled', 'interrupted'].includes(e.error)) report(`La voix a échoué (${e.error}).`); end(); };
      synth.speak(utterance);
      synth.resume();
    });
  }

  // iPhone : la première annonce doit partir d'un toucher. On en lance une muette.
  function prime() {
    if (primed || !synth || recording) return;
    primed = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  }

  function stop() {
    turn++;
    if (synth && (synth.speaking || synth.pending)) synth.cancel();
    for (const s of playing) s.stop();
    playing = [];
  }

  const session = type => { try { if (root.navigator.audioSession) root.navigator.audioSession.type = type; } catch { /* ignoré */ } };
  const decode = bytes => new Promise((ok, ko) => ctx.decodeAudioData(bytes.slice(0), ok, ko)?.catch(() => {}));

  // Retire les silences d'un enregistrement et le met au niveau des autres annonces.
  function clean(buffer) {
    const data = buffer.getChannelData(0);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v));
    if (peak < 0.02) return null;   // rien entendu
    const limit = peak * 0.08;
    let from = 0, to = data.length - 1;
    while (Math.abs(data[from]) < limit) from++;
    while (Math.abs(data[to]) < limit) to--;
    from = Math.max(0, from - Math.round(buffer.sampleRate * 0.03));
    to = Math.min(data.length, to + Math.round(buffer.sampleRate * 0.12));
    const out = ctx.createBuffer(1, to - from, buffer.sampleRate);
    out.getChannelData(0).set(data.subarray(from, to).map(v => v * 0.9 / peak));
    return out;
  }

  async function nameBuffer(name, lang) {
    try {
      const bytes = await root.Names.get(name, lang);
      return bytes ? clean(await decode(bytes)) : null;
    } catch { return null; }
  }

  // Enregistre quelques secondes au micro. Renvoie { stop, done } ; done donne les octets audio.
  async function record(seconds = 3) {
    stop();
    recording = true;
    session('play-and-record');
    let stream;
    const release = () => { stream?.getTracks().forEach(t => t.stop()); recording = false; session('playback'); };
    try {
      stream = await root.navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream), chunks = [];
      recorder.ondataavailable = e => chunks.push(e.data);
      const done = new Promise((ok, ko) => {
        recorder.onstop = async () => {
          release();
          try {
            const bytes = await new Blob(chunks).arrayBuffer();
            unlock();
            if (!clean(await decode(bytes))) throw new Error('silence');
            ok(bytes);
          } catch (e) { ko(e); }
        };
      });
      recorder.start();
      const end = () => { if (recorder.state === 'recording') recorder.stop(); };
      setTimeout(end, seconds * 1000);
      return { stop: end, done };
    } catch (e) { release(); throw e; }
  }

  // keys : noms des annonces à enchaîner ; « name:Prénom » joue le prénom enregistré, s'il existe. onStatus(texte) sert au bouton de test.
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
    // Une annonce absente (20e manche…) est remplacée par sa forme générale : shot_leg, start…
    const one = k => {
      if (k.startsWith('guest:')) return { guest: k.slice(6) };
      if (k.startsWith('name:')) return nameBuffer(k.slice(5), lang);
      const clip = voice.index[k] || voice.index[k.replace(/_\d+$/, '')];
      return clip ? clipBuffer(voice, clip) : null;
    };
    let parts;
    try { parts = (await Promise.all(keys.map(one))).filter(Boolean); } catch { return report('La voix n’a pas pu être lue.'); }
    if (mine !== turn) return;
    let at = ctx.currentTime + 0.05;
    for (const part of parts) {
      if (part.guest) {
        // attend la fin des extraits précédents, puis laisse parler l'appareil
        await new Promise(ok => setTimeout(ok, Math.max(0, at - ctx.currentTime) * 1000));
        if (mine !== turn) return;
        await speak(lang, part.guest);
        if (mine !== turn) return;
        at = ctx.currentTime + 0.1;
        continue;
      }
      const source = ctx.createBufferSource();
      source.buffer = part;
      source.connect(ctx.destination);
      source.start(at);
      playing.push(source);
      at += part.duration + 0.15;
    }
    report(ctx.state === 'running' ? 'La voix est lancée. Rien entendu ? Monte le volume.' : 'Le son est bloqué : touche à nouveau le bouton.');
  }

  // Vérifie qu'un fichier importé est bien un son.
  async function isSound(bytes) {
    unlock();
    try { return !!clean(await decode(bytes)); } catch { return false; }
  }

  root.Voice = { say, stop, load, unlock, record, isSound, speak, prime };
})(this);
