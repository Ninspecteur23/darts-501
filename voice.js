// Annonces avec la synthèse vocale de l'appareil (fonctionne hors ligne).
(function (root) {
  'use strict';
  const synth = root.speechSynthesis;
  const LEG_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh'];
  const LEG_FR = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième', 'onzième'];
  const SET_FR = ['premier', ...LEG_FR.slice(1)];

  const T = {
    en: {
      locale: 'en-GB',
      score: v => v === 180 ? 'One hundred and eighty!' : v === 0 ? 'No score' : `${v}`,
      require: (name, v) => `${name}, you require ${v}`,
      shot: e => e.match ? 'Game shot, and the match!' :
        e.set ? `Game shot, and the ${LEG_EN[e.setIndex]} set!` : `Game shot, and the ${LEG_EN[e.legIndex]} leg!`,
      gameOn: (s, l, name, sets) => `${sets ? LEG_EN[s] + ' set, ' : ''}${LEG_EN[l]} leg, ${name} to throw first. Game on!`
    },
    fr: {
      locale: 'fr-FR',
      score: v => v === 180 ? 'Cent quatre-vingts !' : v === 0 ? 'Aucun point' : `${v}`,
      require: (name, v) => `${name}, il te reste ${v}`,
      shot: e => e.match ? 'Game shot ! Et le match !' :
        e.set ? `Game shot ! Et le ${SET_FR[e.setIndex]} set !` : `Game shot ! Et la ${LEG_FR[e.legIndex]} manche !`,
      gameOn: (s, l, name, sets) => `${sets ? SET_FR[s] + ' set, ' : ''}${LEG_FR[l]} manche, ${name} commence. Game on !`
    }
  };

  let pending = [];   // garde les annonces en mémoire : sinon Safari peut les abandonner

  // Aucune voix imposée : l'appareil prend sa voix par défaut pour la langue.
  // onStatus(texte) sert au bouton de test.
  function say(lang, phrases, onStatus) {
    const report = text => onStatus && onStatus(text);
    if (!T[lang]) return report('Les annonces sont désactivées : choisis Anglais ou Français.');
    if (!synth) return report('Cet appareil ne propose pas de synthèse vocale.');
    // Sur iPhone / iPad, laisse le son passer même en mode silencieux (quand Safari le permet).
    try { if (root.navigator.audioSession) root.navigator.audioSession.type = 'playback'; } catch { /* ignoré */ }
    if (synth.speaking || synth.pending) synth.cancel();
    let started = false;
    pending = phrases.map(text => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = T[lang].locale;
      u.onstart = () => { started = true; report('La voix est lancée. Rien entendu ? Monte le volume et désactive le mode silencieux.'); };
      u.onerror = e => { if (!['canceled', 'interrupted'].includes(e.error)) report(`La voix a échoué (${e.error}).`); };
      synth.speak(u);
      return u;
    });
    synth.resume();
    if (onStatus) setTimeout(() => { if (!started) report('La voix n’a pas démarré. Ferme complètement l’application, rouvre-la et réessaie.'); }, 4000);
  }

  root.Voice = { T, say, stop: () => synth && synth.cancel() };
})(this);
