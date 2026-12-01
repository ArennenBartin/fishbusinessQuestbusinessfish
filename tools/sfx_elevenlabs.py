"""Make the game's sound effects with ElevenLabs' sound-effects API, in place of RPG Maker's.

  ELEVENLABS_API_KEY=... python3 tools/sfx_elevenlabs.py                 # every sound in SOUNDS
  ELEVENLABS_API_KEY=... python3 tools/sfx_elevenlabs.py Crash Knock     # just these
  ELEVENLABS_API_KEY=... python3 tools/sfx_elevenlabs.py Crash --takes 3 # three takes; the first is used
  python3 tools/sfx_elevenlabs.py --use Crash=2                          # use take 2 instead (no API call)

The sounds the commute inherited from fbq-1 were RPG Maker MZ's own (Attack3, Blow1, ...) and one
slice of RPG Maker MV's Laugh ('SE hover', the dialogue blip). Their licence lets them ship only in
games made with RPG Maker, so each is remade here from a prompt (docs/asset-audit.md). A new sound
keeps the old file name, public/commute/audio/se/<name>.ogg, so no code changes, and is trimmed and
levelled to the length and loudness the old one had (TARGET), so the mix stays where it was.

Every raw take is kept in references/audio/sfx/<name>.<take>.wav, and references/audio/sfx/
manifest.json records the prompt, settings and date of each: the record of where the sounds came
from. Needs numpy and oggenc (vorbis-tools: `brew install vorbis-tools`).
"""
import datetime
import json
import math
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SE = os.path.join(HERE, '..', 'public', 'commute', 'audio', 'se')
RAW = os.path.join(HERE, '..', 'references', 'audio', 'sfx')
MANIFEST = os.path.join(RAW, 'manifest.json')
API = 'https://api.elevenlabs.io/v1/sound-generation'
RATE = 24000  # pcm_24000: 16-bit little-endian mono. 44.1 kHz needs ElevenLabs' Pro tier.

# What each sound does in the game, said as a prompt. The game is a surreal office drawn in crayon,
# a little warped, like an old tape: the sounds are paper, desks, staplers and cheap plastic, never
# swords or magic. (name: prompt, prompt influence)
SOUNDS = {
    # Fish's audit strike, and a swing that misses.
    'Attack3': ('A quick whoosh of a rolled-up paper ledger swung hard, ending in a dry papery slap, '
                'slightly warped like an old tape, office', 0.55),
    # Something soft knocked over, a body slammed into a wall.
    'Blow1': ('A short dull thump of a cardboard archive box dropped on carpet, soft and close', 0.6),
    # A metal prop hit, a resident "reviewed".
    'Blow3': ('A short hollow clang of a steel filing cabinet being kicked, dry room, slight wobble', 0.6),
    # Reading a file, finding a clue.
    'Book1': ('A single crisp page turn in a thick paper ledger, close up', 0.65),
    # "No": not enough TP, face the target, refused.
    'Buzzer3': ('A short low two-tone error buzz from a cheap plastic office intercom, slightly detuned', 0.6),
    # Menu: back out.
    'Cancel2': ('A soft two-note descending plastic blip like a cheap pocket calculator key, gentle UI cancel', 0.6),
    # Fish falls; a resident is beaten.
    'Collapse1': ('A long woozy downward pitch slide, an office chair slowly deflating while loose papers '
                  'slide to the floor, dreamy, warped tape, fading out', 0.5),
    # A picture comes off the wall, something burns away, a fire hit.
    'Crash': ('A framed picture crashing to a hard office floor, glass and cardboard clatter, short, empty room', 0.55),
    # Menu: move the cursor.
    'Cursor3': ('A tiny soft click of a ballpoint pen, very short', 0.7),
    # Fish or a resident takes a hit.
    'Damage4': ('A sharp rubbery smack with a short boing wobble, like being swatted with a clipboard, cartoonish', 0.55),
    # Menu: confirm.
    'Decision2': ('A short bright rubber stamp thunk on paper with a tiny bell ding, UI confirm', 0.6),
    # A door opens; a wall becomes a door.
    'Door1': ('An old office door opening quickly with a latch click and a short creak', 0.6),
    # Put on a form, bolt something down, DEF up.
    'Equip1': ('A quick metallic snap of a binder clip clamping onto a stack of paper', 0.65),
    # Payday, an item, a level up.
    'Item3': ('A short cheerful cash register bell with a soft sparkle, slightly detuned like an old tape', 0.55),
    # Bolted, too heavy, stuck.
    'Knock': ('A single dull knuckle knock on a hollow wooden desk', 0.7),
    # Walking through a doorway into the next room.
    'Move1': ('A soft muffled whoosh of stepping through a doorway into another room, a little air and two quick footsteps', 0.5),
    # Unbolting a prop.
    'Open1': ('A small metal latch unlocking with a soft click', 0.65),
    # Pushing furniture.
    'Push': ('A short scrape of a wooden office chair pushed across a hard floor', 0.6),
    # Healing, a plant reclassified, a fire put out.
    'Recovery': ('A gentle rising shimmering chime, soft and calm, like a photocopier light sweeping warm, healing', 0.5),
    # The dialogue blip, played once per few letters at a random pitch.
    'SE hover': ('A single very short soft muted typewriter key tap with a faint warm pitched blip, lo-fi', 0.6),
}

# The sound each replaces: (seconds, active RMS dBFS, peak dBFS), measured from the originals.
TARGET = {
    'Attack3': (0.74, -8.2, 0.0), 'Blow1': (0.32, -9.4, 0.0), 'Blow3': (0.28, -8.1, 0.0),
    'Book1': (0.51, -12.1, 0.0), 'Buzzer3': (0.81, -10.3, 0.0), 'Cancel2': (0.46, -8.7, -0.4),
    'Collapse1': (3.00, -11.7, 0.0), 'Crash': (1.92, -8.8, 0.0), 'Cursor3': (0.11, -7.0, -0.2),
    'Damage4': (0.60, -7.6, 0.0), 'Decision2': (0.25, -8.8, 0.0), 'Door1': (0.45, -10.3, 0.0),
    'Equip1': (0.35, -10.2, 0.0), 'Item3': (1.11, -11.0, 0.0), 'Knock': (0.18, -13.5, -0.9),
    'Move1': (0.80, -11.2, -0.5), 'Open1': (0.37, -12.5, 0.0), 'Push': (0.91, -9.0, 0.0),
    'Recovery': (0.86, -11.4, 0.0), 'SE hover': (0.12, -25.1, -18.5),
}


def generate(name, key, model=None):
    prompt, influence = SOUNDS[name]
    seconds = max(0.5, round(TARGET[name][0] * 1.25, 2))  # a little room to trim; the API's floor is 0.5 s
    body = {'text': prompt, 'duration_seconds': seconds, 'prompt_influence': influence}
    if model:
        body['model_id'] = model
    req = urllib.request.Request(f'{API}?output_format=pcm_{RATE}', data=json.dumps(body).encode(),
                                 headers={'xi-api-key': key, 'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            pcm = r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f'{name}: ElevenLabs said {e.code}: {e.read().decode(errors="replace")[:400]}')
    return np.frombuffer(pcm, dtype='<i2').astype(np.float32) / 32768, body


def db(x):
    return 20 * math.log10(max(x, 1e-9))


def shape(x, name):
    """Trim the take to the sound it replaces and bring it to the same loudness."""
    seconds, rms_db, peak_db = TARGET[name]
    peak = np.abs(x).max()
    if peak == 0:
        raise SystemExit(f'{name}: the take is silent')
    # Start just before the onset; end where it has died away, or a little past the old length.
    loud = np.nonzero(np.abs(x) > peak * 0.03)[0]
    start = max(0, loud[0] - int(0.004 * RATE))
    env = np.convolve(np.abs(x), np.ones(int(0.01 * RATE)) / int(0.01 * RATE), mode='same')
    tail = np.nonzero(env > peak * 0.004)[0]  # about -48 dB: long fades keep their tail
    end = tail[-1] if len(tail) else len(x)
    end = min(end, start + int(max(seconds * 1.4, seconds + 0.12) * RATE))
    y = x[start:end].copy()
    fade_in, fade_out = int(0.002 * RATE), min(int(0.03 * RATE), len(y) // 4)
    y[:fade_in] *= np.linspace(0, 1, fade_in)
    y[len(y) - fade_out:] *= np.linspace(1, 0, fade_out)
    # Match the old sound's loudness where it is sounding; a soft knee keeps the peaks from clipping.
    active = y[np.abs(y) > np.abs(y).max() * 0.05]
    y *= 10 ** ((rms_db - db(float(np.sqrt((active ** 2).mean())))) / 20)
    ceiling = 10 ** (min(peak_db, -0.3) / 20)
    knee = ceiling * 0.7
    over = np.abs(y) > knee
    y[over] = np.sign(y[over]) * (knee + (ceiling - knee) * np.tanh((np.abs(y[over]) - knee) / (ceiling - knee)))
    return y


def write_wav(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


def read_wav(path):
    with wave.open(path) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float32) / 32768


def install(name, take):
    """Shape one raw take and encode it over the game's sound."""
    raw = read_wav(os.path.join(RAW, f'{name}.{take}.wav'))
    y = shape(raw, name)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'se.wav')
        write_wav(wav, y)
        subprocess.run(['oggenc', '-Q', '-q', '4', '-o', os.path.join(SE, name + '.ogg'), wav], check=True)
    active = y[np.abs(y) > np.abs(y).max() * 0.05]
    print(f'{name}: take {take}, {len(y) / RATE:.2f}s (was {TARGET[name][0]:.2f}s), '
          f'RMS {db(float(np.sqrt((active ** 2).mean()))):.1f} dB (was {TARGET[name][1]:.1f})')


def main():
    args = sys.argv[1:]
    takes = int(args[args.index('--takes') + 1]) if '--takes' in args else 1
    model = args[args.index('--model') + 1] if '--model' in args else None
    os.makedirs(RAW, exist_ok=True)
    manifest = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}
    if '--use' in args:
        name, take = args[args.index('--use') + 1].rsplit('=', 1)
        install(name, int(take))
        manifest[name]['used'] = int(take)
    else:
        names = [a for a in args if a in SOUNDS] or list(SOUNDS)
        unknown = [a for i, a in enumerate(args) if not a.startswith('--') and a not in SOUNDS
                   and (i == 0 or args[i - 1] not in ('--takes', '--model'))]
        if unknown:
            sys.exit(f'no prompt for: {", ".join(unknown)}')
        key = os.environ.get('ELEVENLABS_API_KEY')
        if not key:
            sys.exit('ELEVENLABS_API_KEY is not set: nothing generated.')
        for name in names:
            for take in range(1, takes + 1):
                x, body = generate(name, key, model)
                write_wav(os.path.join(RAW, f'{name}.{take}.wav'), x)
            install(name, 1)
            manifest[name] = {**body, 'model_id': model or 'eleven_text_to_sound_v2 (API default)',
                              'output_format': f'pcm_{RATE}', 'takes': takes, 'used': 1,
                              'generated': datetime.date.today().isoformat(), 'source': 'ElevenLabs sound effects API'}
    json.dump(manifest, open(MANIFEST, 'w'), indent=1, sort_keys=True)


if __name__ == '__main__':
    main()
