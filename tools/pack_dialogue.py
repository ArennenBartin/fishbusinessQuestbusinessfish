"""Pack a built game's voice clips into a few files, for hosts that limit how many files a game
may have (itch.io: 1,000; a Claude artifact: 511).

  VITE_PACKED_DIALOGUE=1 npx vite build --base=./ --outDir <dir>
  python3 tools/pack_dialogue.py <dir>

The clips in <dir>/commute/audio/dialogue are laid end to end in pack-0.mp3, pack-1.mp3 ... (about
a megabyte each), and pack.json says where each clip lies: {"<key>": [pack, offset, length]}. The
game's audio loader (src/commute/audio.ts) cuts each clip out of its pack. The loose clips are
removed.
"""
import json
import os
import sys

PACK = 1_000_000


def pack(root):
    folder = os.path.join(root, 'commute', 'audio', 'dialogue')
    names = sorted(n for n in os.listdir(folder) if n.endswith('.mp3') and not n.startswith('pack-'))
    index, n, out, size = {}, 0, None, 0
    for name in names:
        data = open(os.path.join(folder, name), 'rb').read()
        if out is None or size + len(data) > PACK:
            if out:
                out.close()
                n += 1
            out, size = open(os.path.join(folder, f'pack-{n}.mp3'), 'wb'), 0
        index[name[:-4]] = [n, size, len(data)]
        out.write(data)
        size += len(data)
        os.remove(os.path.join(folder, name))
    if out:
        out.close()
    with open(os.path.join(folder, 'pack.json'), 'w') as f:
        json.dump(index, f, separators=(',', ':'))
    print(f'packed {len(index)} clips into {n + 1} files')


if __name__ == '__main__':
    pack(sys.argv[1] if len(sys.argv) > 1 else 'dist')
