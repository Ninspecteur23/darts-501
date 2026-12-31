#!/usr/bin/env python3
"""Fabrique les annonces avec ElevenLabs : un fichier audio par langue et son index.

Lancer depuis la racine du dépôt : python3 tools/make-voice.py DOSSIER_CACHE DOSSIER_WHISPER
Nécessite ffmpeg, numpy, num2words, sherpa-onnx et le modèle sherpa-onnx-whisper-small.
Les nombres sont découpés sur les silences. Un nombre n'est gardé que si Whisper
entend bien ce nombre ; les manquants sont redemandés un par un. La clé est lue dans ELEVENLABS_API_KEY
(ou ajoutée par le proxy). Les réponses sont gardées dans le cache : relancer
le script ne redépense pas de crédits."""
import base64, hashlib, json, os, re, subprocess, sys, urllib.request
from pathlib import Path
import numpy as np
from num2words import num2words

VOICES = {'en': 'TX3LPaxmHKxFdv7VOQHJ',   # Liam
          'fr': 'N2lVS1w4EtoT3dr4eOWO'}   # Callum
IMPOSSIBLE = {163, 166, 169, 172, 173, 175, 176, 178, 179}   # ni score ni finish
LEGS, SETS, RATE = 13, 9, 44100
EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth']
FR = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième',
      'onzième', 'douzième', 'treizième']

def batches(lang):
    """[(consigne de ton, [(clé, texte)])]"""
    en = lang == 'en'
    def number(v):
        if v < 100:
            return f'{v}.'
        words = num2words(v, lang='en_GB' if en else 'fr').capitalize()
        return words + ('!' if en else ' !')
    scores = [v for v in range(1, 180) if v not in IMPOSSIBLE]
    out = [('[cheerful]', [('0', 'No score.' if en else 'Aucun point.')] + [(str(v), number(v)) for v in scores if v < 30])]
    for tone, lo, hi in (('[cheerful]', 30, 60), ('[excited]', 60, 100), ('[excited][shouting]', 100, 125),
                         ('[excited][shouting]', 125, 150), ('[excited][shouting]', 150, 180)):
        out.append((tone, [(str(v), number(v)) for v in scores if lo <= v < hi]))
    calls = [('require', 'You require...' if en else 'Il te reste...'),
             ('shot_match', 'Game shot, and the match!' if en else 'Et le match est gagné !'),
             ('shot_leg', 'Game shot, and the leg!' if en else 'Et la manche est remportée !'),
             ('shot_set', 'Game shot, and the set!' if en else 'Et le set est remporté !'),
             ('start', 'Game on!' if en else 'C’est parti !')]
    for i in range(LEGS):
        o = EN[i] if en else FR[i]
        calls.append((f'shot_leg_{i+1}', f'Game shot, and the {o} leg!' if en else f'Et la {o} manche est remportée !'))
        calls.append((f'start_{i+1}', f'{o.capitalize()} leg. Game on!' if en else f'{o.capitalize()} manche. C’est parti !'))
    for i in range(SETS):
        o = EN[i] if en else ('premier' if i == 0 else FR[i])
        calls.append((f'shot_set_{i+1}', f'Game shot, and the {o} set!' if en else f'Et le {o} set est remporté !'))
        calls.append((f'set_{i+1}', f'{o.capitalize()} set.'))
    out += [('[excited]', calls[i:i + 17]) for i in range(0, len(calls), 17)]
    return out

def request(lang, text, cache):
    body = json.dumps({'text': text, 'model_id': 'eleven_v3', 'language_code': lang}, sort_keys=True).encode()
    file = cache / (hashlib.sha1(VOICES[lang].encode() + body).hexdigest() + '.json')
    if not file.exists():
        headers = {'Content-Type': 'application/json'}
        if os.environ.get('ELEVENLABS_API_KEY'):
            headers['xi-api-key'] = os.environ['ELEVENLABS_API_KEY']
        url = f'https://api.elevenlabs.io/v1/text-to-speech/{VOICES[lang]}/with-timestamps?output_format=mp3_44100_128'
        with urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=300) as r:
            print('  crédits', r.headers.get('character-cost'), flush=True)
            file.write_bytes(r.read())
    return json.loads(file.read_text())

def decode(data, filters='anull'):
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0', '-af', filters, '-f', 'f32le', '-ar', str(RATE), '-ac', '1', 'pipe:1'],
                       input=data, capture_output=True, check=True)
    return np.frombuffer(p.stdout, 'float32')

def trim(a):
    loud = np.flatnonzero(np.abs(a) > 0.015)
    return a[max(0, loud[0] - RATE // 100):loud[-1] + RATE // 12] if len(loud) else a

def segments(response, pause=0.35):
    """Découpe une réponse à chaque silence d'au moins `pause` secondes."""
    audio = decode(base64.b64decode(response['audio_base64']), 'loudnorm=I=-16:TP=-1.5')
    hop = RATE // 100
    quiet = [np.sqrt(np.mean(audio[i:i + hop] ** 2)) < 0.012 for i in range(0, len(audio) - hop, hop)]
    cuts, start = [0], None
    for i, q in enumerate(quiet + [False]):
        if q and start is None:
            start = i
        elif not q and start is not None:
            if i - start >= pause * 100:
                cuts.append((start + i) // 2 * hop)
            start = None
    parts = [trim(audio[a:b]) for a, b in zip(cuts, cuts[1:] + [len(audio)])]
    return [p for p in parts if np.abs(p).max() > 0.03]

def quietest(audio, start, end):
    """Milieu du plus long silence entre deux instants."""
    hop = RATE // 100
    a, b = max(0, int(start * RATE)), min(len(audio), int(end * RATE))
    rms = np.array([np.sqrt(np.mean(audio[i:i + hop] ** 2)) for i in range(a, max(a + 1, b - hop), hop)])
    quiet = rms < max(rms.min() * 2, 0.012)
    best, run = (0, int(rms.argmin())), 0
    for i, q in enumerate(quiet):
        run = run + 1 if q else 0
        if run > best[0]:
            best = (run, i - run // 2)
    return a + best[1] * hop

def split(response, texts):
    """Pour les phrases : découpe aux positions des caractères données par ElevenLabs."""
    al = response.get('alignment') or response['normalized_alignment']
    chars = ''.join(al['characters'])
    spans, pos = [], 0
    for t in texts:
        i = chars.index(t, pos)
        pos = i + len(t)
        spans.append((al['character_start_times_seconds'][i], al['character_end_times_seconds'][pos - 1]))
    audio = decode(base64.b64decode(response['audio_base64']), 'loudnorm=I=-16:TP=-1.5')
    cuts = [0] + [quietest(audio, a[1] - 0.25, b[0] + 0.25) for a, b in zip(spans, spans[1:])] + [len(audio)]
    return [trim(audio[a:b]) for a, b in zip(cuts, cuts[1:])]

class Ear:
    """Whisper, pour vérifier ce que dit chaque extrait."""
    def __init__(self, folder, lang):
        import sherpa_onnx
        self.lang = lang
        self.model = sherpa_onnx.OfflineRecognizer.from_whisper(
            encoder=f'{folder}/small-encoder.int8.onnx', decoder=f'{folder}/small-decoder.int8.onnx',
            tokens=f'{folder}/small-tokens.txt', language=lang, num_threads=4)
        words = lambda v: self.plain(num2words(v, lang='en_GB' if lang == 'en' else 'fr'))
        self.numbers = {words(v): str(v) for v in range(1, 181)}

    def plain(self, text):
        text = re.sub(r'[^a-zà-ÿ0-9]', '', text.lower())
        return text.replace('and', '') if self.lang == 'en' else text

    def hear(self, audio):
        stream = self.model.create_stream()
        stream.accept_waveform(RATE, np.concatenate([np.zeros(RATE // 4), decode(encode(audio)), np.zeros(RATE // 2)]))
        self.model.decode_stream(stream)
        return stream.result.text

    def number(self, audio):
        """Le nombre entendu, ou None."""
        t = self.plain(self.hear(audio))
        if t in ('noscore', 'nscore', 'aucunpoint'):
            return '0'
        return t if t.isdigit() else self.numbers.get(t)

def in_sentence(ear, k, tone, cache):
    """Un mot isolé est souvent mal prononcé en français : on le demande dans une phrase, puis on le découpe."""
    words = num2words(int(k), lang='fr')
    tries = []
    for carrier in ('Tu marques...', 'Le score est de...', 'Et voici...'):
        text = f'{words} !'
        response = request('fr', f'{tone} {carrier} {text}', cache)
        audio = decode(base64.b64decode(response['audio_base64']), 'loudnorm=I=-16:TP=-1.5')
        part = split(response, [carrier, text])[1]
        heard = ear.hear(audio)
        plain = ear.plain(heard)
        if k in plain or ear.plain(words) in plain:
            return part
        tries.append(part)
        print('fr', k, 'douteux :', repr(heard), flush=True)
    (cache / f'douteux-fr-{k}.mp3').write_bytes(encode(tries[0]))
    return tries[0]

def encode(audio):
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
                        '-b:a', '64k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'],
                       input=audio.astype('float32').tobytes(), capture_output=True, check=True)
    return p.stdout

def main(cache, whisper):
    cache.mkdir(parents=True, exist_ok=True)
    for lang in ('en', 'fr'):
        ear, clips, wanted = Ear(whisper, lang), {}, {}
        for n, (tone, items) in enumerate(batches(lang)):
            print(lang, 'lot', n, len(items), flush=True)
            response = request(lang, tone + ' ' + '\n\n'.join(t for _, t in items), cache)
            if items[0][0].isdigit():
                keys = {k for k, _ in items}
                wanted.update({k: (tone, t) for k, t in items})
                for part in segments(response):
                    heard = ear.number(part)
                    if heard in keys and heard not in clips and len(part) < 4 * RATE:
                        clips[heard] = part
            else:
                clips.update(zip([k for k, _ in items], split(response, [t for _, t in items])))
        missing = [k for k in wanted if k not in clips]
        print(lang, 'à refaire :', len(missing), missing, flush=True)
        for k in missing:
            tone, _ = wanted[k]
            if lang == 'fr' and k != '0':
                clips[k] = in_sentence(ear, k, tone, cache)
                continue
            v = int(k)
            words = num2words(v, lang='en_GB' if lang == 'en' else 'fr').capitalize() if v else None
            text = ('No score.' if lang == 'en' else 'Aucun point.') if not v else words + ('.' if v < 60 else ' !' if lang == 'fr' else '!')
            part = trim(decode(base64.b64decode(request(lang, tone + ' ' + text, cache)['audio_base64']), 'loudnorm=I=-16:TP=-1.5'))
            heard = ear.number(part)
            if heard != k:
                (cache / f'douteux-{lang}-{k}.mp3').write_bytes(encode(part))
                print(lang, k, 'douteux : entendu', repr(ear.hear(part)), flush=True)
            clips[k] = part
        clips['180'] = trim(decode(Path(f'tools/takes/180-{lang}.mp3').read_bytes(), 'loudnorm=I=-14:TP=-1.5'))
        index, out = {}, bytearray()
        for key, audio in clips.items():
            data = encode(audio)
            index[key] = [len(out), len(data)]   # position et taille en octets
            out += data
        Path(f'audio/voice-{lang}.bin').write_bytes(out)
        Path(f'audio/voice-{lang}.json').write_text(json.dumps(index, separators=(',', ':')))

if __name__ == '__main__':
    main(Path(sys.argv[1]), sys.argv[2])
