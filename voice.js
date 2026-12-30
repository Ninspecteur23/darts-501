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

  function say(lang, phrases) {
    if (!synth || !T[lang]) return;
    synth.cancel();
    const { locale } = T[lang];
    const voices = synth.getVoices().filter(v => v.lang.replace('_', '-').startsWith(lang));
    const voice = voices.find(v => v.lang.replace('_', '-') === locale && /daniel|arthur|thomas/i.test(v.name)) ||
      voices.find(v => v.lang.replace('_', '-') === locale) || voices[0];
    for (const text of phrases) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = locale;
      if (voice) u.voice = voice;
      if (text.endsWith('!')) u.pitch = 1.1;
      synth.speak(u);
    }
  }

  root.Voice = { T, say, stop: () => synth && synth.cancel() };
})(this);
