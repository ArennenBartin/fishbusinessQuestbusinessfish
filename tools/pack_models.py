"""Pack a built game's models for hosts that won't serve .glb files (the published page).

  VITE_PACKED_MODELS=1 npx vite build --base=./ --outDir <dir>
  python3 tools/pack_models.py <dir>

Each <name>.glb becomes <name>.glb.json, {"glb": <base64>}, which the view's modelBytes() reads.
A model whose base64 is over 12 MB is split, to stay under a host's per-file limit for text: the
head file says {"parts": n} and the pieces are <name>.glb.0.json, <name>.glb.1.json and so on.
The .glb files are removed.
"""
import base64
import json
import os
import sys

CHUNK = 12_000_000


def pack(root):
    for folder, _, names in os.walk(root):
        for name in names:
            if not name.endswith('.glb'):
                continue
            path = os.path.join(folder, name)
            with open(path, 'rb') as f:
                b64 = base64.b64encode(f.read()).decode()
            parts = [b64[i:i + CHUNK] for i in range(0, len(b64), CHUNK)]
            with open(path + '.json', 'w') as f:
                json.dump({'glb': b64} if len(parts) == 1 else {'parts': len(parts)}, f, separators=(',', ':'))
            if len(parts) > 1:
                for i, part in enumerate(parts):
                    with open(f'{path}.{i}.json', 'w') as f:
                        json.dump({'glb': part}, f, separators=(',', ':'))
            os.remove(path)
            print('packed', os.path.relpath(path, root), f'({len(parts)} part{"s" if len(parts) > 1 else ""})')


if __name__ == '__main__':
    pack(sys.argv[1] if len(sys.argv) > 1 else 'dist')
