"""Bake the opening commute from the original RPG Maker MZ project.

Usage: python3 tools/bake_commute.py "<path to fbq1 project>" public/commute
(map data is written to src/commute/commute-data.json)

Draws each map's tile layers with RPG Maker MZ's own sheet math, splits
"star" tiles into an upper layer, computes per-tile passage the way
Game_Map.checkPassage does, lifts furniture tiles out of the paint so the
new engine can move them, and extracts transfers, talk events, NPCs and
printers from the event data. Dialogue is copied verbatim.

Nothing of RPG Maker's own (its RTP: the World_/Inside_/Outside_/Dungeon_ tile
sheets and their SF_ versions, its sound effects, Balloon.png, the chest sheet)
is written: those may ship only in games made with RPG Maker
(docs/asset-audit.md). Their stand-ins come from tools/paint_props.py (bed,
balloon, printer) and tools/sfx_elevenlabs.py (sound effects).
"""
import json, os, re, shutil, sys
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
T = 48
tilesets = json.load(open(f'{SRC}/data/Tilesets.json'))
_sheets = {}


def sheet(name):
    if name not in _sheets:
        p = f'{SRC}/img/tilesets/{name}.png'
        _sheets[name] = Image.open(p).convert('RGBA') if name and os.path.exists(p) else None
    return _sheets[name]


# RPG Maker's own tile sheets, by name. fbq-1 kept filtered copies of some under the same names.
RTP_SHEET = re.compile(r'^(SF_)?(World|Outside|Inside|Dungeon)_(A[1-5]|B|C|D|E)$')


def sheet_name(ts, tid):
    names = ts['tilesetNames']
    return names[5 + tid // 256] if tid < 1024 else names[4] if 1536 <= tid < 1664 else ''


def tile_image(ts, tid):
    if RTP_SHEET.match(sheet_name(ts, tid)):
        return None  # never paint RPG Maker's tiles into the new game
    names = ts['tilesetNames']
    if tid < 1024:  # B, C, D, E sheets
        n = tid % 256
        sx = ((n // 128) % 2 * 8 + n % 8) * T
        sy = (n // 8 % 16) * T
        img = sheet(names[5 + tid // 256])
    elif 1536 <= tid < 1664:  # A5
        n = tid - 1536
        sx, sy = (n % 8) * T, (n // 8) * T
        img = sheet(names[4])
    else:
        return None  # The commute maps use no autotiles.
    if img is None or sx >= img.width or sy >= img.height:
        return None
    return img.crop((sx, sy, sx + T, sy + T))


MAPS = {19: 'intro', 3: 'home', 1: 'fishland', 2: 'fishland2', 4: 'house1', 5: 'house2', 6: 'house3',
        7: 'house4', 8: 'house5', 9: 'house6', 10: 'house7', 11: 'house8', 15: 'fishland3',
        13: 'fishland4', 14: 'elevator'}
KEY = {**MAPS, 12: 'lobby'}

# Furniture painted into tiles becomes a physical prop. Keyed by tileset id and the
# prop's base tile id; 'stack' lists tile ids from the top of the sprite down.
FURNITURE = {
    (8, 274): ('picture', [274]),
    (8, 284): ('stool', [284]),
    (8, 297): ('pouf', [297]),
    (8, 745): ('bed', [737, 745]),
    (9, 146): ('tree', [130, 138, 146]),
    (10, 779): ('lamp', [771, 779]),
}
# Painted neighbourhood houses that the original let Fish walk through. Their doors stay open.
SOLID_ART = {'fishland2': {518, 519, 526, 527, 640, 641, 642, 643, 648, 649, 650, 651}}


def is_furniture(tsid, tid):
    return any(k[0] == tsid and tid in stack for k, (_, stack) in FURNITURE.items())


def checkpass(flags, layers, bit):
    for tid in reversed(layers):
        f = flags[tid]
        if f & 0x10:
            continue
        if (f & bit) == 0:
            return True
        if (f & bit) == bit:
            return False
    return False


def text_of(cmds):
    """Split a page into speaker blocks: [{face, lines}]."""
    blocks, cur = [], None
    for c in cmds:
        if c['code'] == 101:
            cur = {'face': c['parameters'][0], 'lines': []}
            blocks.append(cur)
        elif c['code'] == 401 and cur is not None:
            cur['lines'].append(c['parameters'][0].rstrip())
    return [{'face': b['face'], 'text': ' '.join(b['lines']).replace('  ', ' ')} for b in blocks]


def bake(mid, key):
    m = json.load(open(f'{SRC}/data/Map{mid:03d}.json'))
    tsid = m['tilesetId']
    ts = tilesets[tsid]
    raw = ts['flags']
    flags = raw + [0] * max(0, 8192 - len(raw))
    w, h, d = m['width'], m['height'], m['data']
    at = lambda z, x, y: d[(z * h + y) * w + x]
    lower = Image.new('RGBA', (w * T, h * T))
    upper = Image.new('RGBA', (w * T, h * T))
    has_upper = False
    props = []
    passage = []
    for y in range(h):
        for x in range(w):
            layers = [at(z, x, y) for z in range(4)]
            for z, tid in enumerate(layers):
                if not tid or (z > 0 and is_furniture(tsid, tid)):
                    continue
                im = tile_image(ts, tid)
                if im is None:
                    continue
                if flags[tid] & 0x10:
                    upper.alpha_composite(im, (x * T, y * T))
                    has_upper = True
                else:
                    lower.alpha_composite(im, (x * T, y * T))
            # Passage ignores lifted furniture: props block movement on their own.
            ground = [0 if z > 0 and is_furniture(tsid, t) else t for z, t in enumerate(layers)]
            bits = 0
            for bit in (1, 2, 4, 8):
                if checkpass(flags, ground, bit):
                    bits |= bit
            if any(t in SOLID_ART.get(key, ()) for t in layers):
                bits = 0
            passage.append(bits)
            for z in range(1, 4):
                hit = FURNITURE.get((tsid, at(z, x, y)))
                if hit:
                    kind, stack = hit
                    props.append({'kind': kind, 'x': x, 'y': y, 'sprite': f'{tsid}-{stack[-1]}'})
                    if any(RTP_SHEET.match(sheet_name(ts, t)) for t in stack):
                        continue  # the bed: drawn by tools/paint_props.py instead
                    sprite = Image.new('RGBA', (T, T * len(stack)))
                    for i, t in enumerate(stack):
                        im = tile_image(ts, t)
                        if im:
                            sprite.alpha_composite(im, (0, i * T))
                    os.makedirs(f'{OUT}/props', exist_ok=True)
                    sprite.save(f'{OUT}/props/{tsid}-{stack[-1]}.png')
    os.makedirs(f'{OUT}/maps', exist_ok=True)
    lower.save(f'{OUT}/maps/{key}.png', optimize=True)
    if has_upper:
        upper.save(f'{OUT}/maps/{key}-upper.png', optimize=True)

    transfers, talks, npcs, printers, autorun = [], [], [], [], None
    for e in m['events']:
        if not e:
            continue
        page = e['pages'][0]
        cmds = page['list']
        codes = [c['code'] for c in cmds]
        img = page['image']
        if 201 in codes:
            c = next(c for c in cmds if c['code'] == 201)
            _, to, tx, ty, tdir, _fade = c['parameters']
            transfers.append({'x': e['x'], 'y': e['y'], 'to': KEY[to], 'tx': tx, 'ty': ty})
            if page['trigger'] == 3:  # The intro monologue ends in a transfer.
                autorun = {'id': e['id'], 'say': text_of(cmds)}
            continue
        if 126 in codes:  # Print Supply
            item = next(c for c in cmds if c['code'] == 126)['parameters'][0]
            printers.append({'id': f'{key}:{e["id"]}', 'x': e['x'], 'y': e['y'], 'item': item})
            continue
        if 301 in codes:
            npcs.append({'id': f'{key}:{e["id"]}', 'x': e['x'], 'y': e['y'], 'sprite': img['characterName'],
                         'index': img['characterIndex'], 'dir': img['direction'], 'battle': True, 'say': []})
            continue
        say = text_of(cmds)
        if page['trigger'] == 3 and page['conditions']['switch1Valid']:
            autorun = {'id': e['id'], 'say': say}
            continue
        if not say:
            continue
        if img['characterName']:
            npcs.append({'id': f'{key}:{e["id"]}', 'x': e['x'], 'y': e['y'], 'sprite': img['characterName'],
                         'index': img['characterIndex'], 'dir': img['direction'], 'say': say})
        else:
            talks.append({'id': f'{key}:{e["id"]}', 'x': e['x'], 'y': e['y'], 'say': say})

    for t in transfers:  # Doors and exits are always enterable.
        passage[t['y'] * w + t['x']] = 15
    # Voices painted into the scenery are grouped when neighbouring tiles say the same thing.
    groups = []
    for t in sorted(talks, key=lambda t: (t['y'], t['x'])):
        joined = None
        for g in groups:
            if g['say'] == t['say'] and any(abs(p[0] - t['x']) + abs(p[1] - t['y']) == 1 for p in g['tiles']):
                joined = g
                break
        if joined:
            joined['tiles'].append([t['x'], t['y']])
        else:
            groups.append({'id': t['id'], 'tiles': [[t['x'], t['y']]], 'say': t['say']})
    # A second pass merges groups that became adjacent.
    merged = True
    while merged:
        merged = False
        for a in groups:
            for b in groups:
                if a is not b and a['say'] == b['say'] and any(abs(p[0] - q[0]) + abs(p[1] - q[1]) == 1 for p in a['tiles'] for q in b['tiles']):
                    a['tiles'] += b['tiles']
                    groups.remove(b)
                    merged = True
                    break
            if merged:
                break

    for g in groups:  # A group is named by its lowest event id so edits elsewhere keep it stable.
        g['id'] = f"{key}:{min(int(t['id'].split(':')[1]) for t in talks if [t['x'], t['y']] in g['tiles'])}"
        g['tiles'].sort(key=lambda p: (p[1], p[0]))
    return {'key': key, 'width': w, 'height': h, 'upper': has_upper, 'passage': passage,
            'bgm': m['bgm']['name'] if m['autoplayBgm'] else '', 'transfers': transfers, 'voices': groups,
            'npcs': npcs, 'printers': printers, 'props': props, 'autorun': autorun}


def copy(rel, dest):
    os.makedirs(os.path.dirname(f'{OUT}/{dest}'), exist_ok=True)
    shutil.copyfile(f'{SRC}/{rel}', f'{OUT}/{dest}')


if __name__ == '__main__':
    world = {key: bake(mid, key) for mid, key in MAPS.items()}
    items = json.load(open(f'{SRC}/data/Items.json'))
    world_items = {str(i['id']): i['name'] for i in items if i and i['name'].endswith('Form')}
    data_path = os.path.join(os.path.dirname(__file__), '..', 'src', 'commute', 'commute-data.json')
    os.makedirs(os.path.dirname(data_path), exist_ok=True)
    json.dump({'maps': world, 'items': world_items}, open(data_path, 'w'), separators=(',', ':'))
    # fbq-1's own drawings, saved under RPG Maker's sheet names. Its !Chest (RPG Maker's chests and
    # computer) and Balloon are RPG Maker's: tools/paint_props.py draws printer and balloon instead.
    for name in ['Actor1', 'Monster', '$soul1', 'People1']:
        copy(f'img/characters/{name}.png', f'characters/{name.replace("$", "_").replace("!", "_")}.png')
    copy('img/faces/Actor1.png', 'faces/Actor1.png')
    # Beaten neighbors become this potted plant from the tower sheet (column 11, rows 2-3).
    tower = sheet('Rpg maker moon tower (2)')
    tower.crop((11 * T, 2 * T, 12 * T, 4 * T)).save(f'{OUT}/props/plant.png')
    copy('img/sv_enemies/uhh.png', 'enemies/uhh.png')
    for name in ['intro', 'Fishies', 'moon tower', 'BattleDOS']:
        copy(f'audio/bgm/{name}.ogg', f'audio/bgm/{name}.ogg')
    for name in ['printer', 'Papal Hub']:
        copy(f'audio/me/{name}.ogg', f'audio/me/{name}.ogg')
    # Only import the game's custom footstep. The other SE slots have original replacements.
    copy('audio/se/walk_sound1.ogg', 'audio/se/walk_sound1.ogg')
    copy('fonts/yoster.ttf', 'fonts/yoster.ttf')
    for k, v in world.items():
        print(k, len(v['voices']), 'voices', len(v['npcs']), 'npcs', len(v['printers']), 'printers', len(v['props']), 'props', len(v['transfers']), 'exits')
