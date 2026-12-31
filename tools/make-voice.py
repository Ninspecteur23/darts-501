#!/usr/bin/env python3
"""Fabrique la voix de robot : un fichier audio par langue et l'index des annonces.
Format : µ-law 8 bits, 11025 Hz, mono.
Nécessite espeak-ng et ffmpeg. Lancer depuis la racine du dépôt."""
import array, json, subprocess, tempfile, wave
from pathlib import Path

N = 28
EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
      'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth']
EN += ['twenty ' + w for w in EN[:8]]
FR = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième',
      'onzième', 'douzième', 'treizième', 'quatorzième', 'quinzième', 'seizième', 'dix-septième', 'dix-huitième',
      'dix-neuvième', 'vingtième', 'vingt et unième', 'vingt-deuxième', 'vingt-troisième', 'vingt-quatrième',
      'vingt-cinquième', 'vingt-sixième', 'vingt-septième', 'vingt-huitième']

def phrases(lang):
    en = lang == 'en'
    p = {str(v): f'{v}!' if v >= 100 else str(v) for v in range(1, 181)}
    p['0'] = 'No score' if en else 'Aucun point'
    p['require'] = 'You require' if en else 'Il te reste'
    p['shot_match'] = 'Game shot, and the match!' if en else 'Guème chotte ! Et le match !'
    for i in range(N):
        leg, st = (EN[i], EN[i]) if en else (FR[i], 'premier' if i == 0 else FR[i])
        p[f'shot_leg_{i+1}'] = f'Game shot, and the {leg} leg!' if en else f'Guème chotte ! Et la {leg} manche !'
        p[f'shot_set_{i+1}'] = f'Game shot, and the {st} set!' if en else f'Guème chotte ! Et le {st} set !'
        p[f'set_{i+1}'] = f'{st} set'
        p[f'start_{i+1}'] = f'{leg} leg. Game on!' if en else f'{leg} manche. Guème onne !'
    return p

IN_RATE, RATE = 22050, 11025

def trim(pcm):
    """Retire les silences au début et à la fin."""
    a = array.array('h', pcm)
    loud = [i for i, v in enumerate(a) if abs(v) > 300]
    return a[max(0, loud[0] - 200):loud[-1] + 600].tobytes()

for lang, voice in (('en', 'en-gb'), ('fr', 'fr')):
    index, audio = {}, bytearray()
    with tempfile.TemporaryDirectory() as tmp:
        for key, text in phrases(lang).items():
            raw = f'{tmp}/a.wav'
            subprocess.run(['espeak-ng', '-v', voice, '-s', '150', '-p', '30', '-a', '140', '-w', raw, text], check=True)
            with wave.open(raw) as w:
                assert w.getframerate() == IN_RATE and w.getsampwidth() == 2
                pcm = trim(w.readframes(w.getnframes()))
            clip = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', str(IN_RATE), '-ac', '1', '-i', 'pipe:0',
                                   '-f', 'mulaw', '-ar', str(RATE), 'pipe:1'], input=pcm, capture_output=True, check=True).stdout
            index[key] = [len(audio), len(clip)]   # position et longueur en échantillons
            audio += clip
    Path(f'audio/voice-{lang}.ulaw').write_bytes(audio)
    Path(f'audio/voice-{lang}.json').write_text(json.dumps(index, separators=(',', ':')))
