"""The seven ordinary houses of Fishland 2, each its own place inside.

python tools/blender/houses.py [house1 house2 ...] [--preview] [--fast] [--json] [--art-only]

In the original they were one map; here each neighbour has made their dome their own. What the
original put in each house stays: its picture on the wall, its stool and poufs, its printer and
the Form it prints, and its resident. Around those:

  house1  the parlour: a stove, an armchair and a reading lamp, a bookcase to climb
  house2  the bath house: a copper tub to climb into, towels, a screen, jars of salts
  house3  moving out: furniture under dust sheets, boxes, a ladder, pale squares on the wall
  house4  the tailor's: a cutting table, rails of clothes, a dress form, a sewing machine
  house5  the tower watcher's: a telescope at the window, drawings of the tower pinned
          everywhere, a model of it stacked to the ceiling that Fish can climb
  house7  the archive: shelves of files to the roof, a desk and its lamp, a ladder
  house8  the greenhouse: potting bench, pots and hanging baskets, glowing mushrooms, a hammock

Writes public/sets/<house>.glb and src/set/rooms/<house>.json. Use --art-only to skip room data.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqlib as L  # noqa: E402
import interior_materials as ink  # noqa: E402
from domekit import Dome, facing_in, ribs, sconce, wall_normal, wall_point, wall_t, window  # noqa: E402

PREVIEW = '--preview' in sys.argv
FAST = '--fast' in sys.argv
JSON_ONLY = '--json' in sys.argv  # Rewrite each room's JSON without rendering or baking.
ALL = ['house1', 'house2', 'house3', 'house4', 'house5', 'house7', 'house8']
WHICH = [a for a in sys.argv[1:] if not a.startswith('--')] or ALL
OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')
FISH = lambda t: {'face': 'Actor1', 'text': t}  # noqa: E731
THEM = lambda t: {'face': '', 'text': t}  # noqa: E731

with open(os.path.join(L.ROOT, 'src', 'commute', 'commute-data.json')) as f:
    ORIGINAL = json.load(f)['maps']
FORM_BY_ITEM = {2: 'DEF-a2', 3: 'DEF-b2', 4: 'ART-f', 7: 'MED-5', 13: 'MED-p'}


def back_z(dome, x, y=0.0):
    """How far north the back wall stands at x and height y (the wall leans in as it rises)."""
    k = math.sqrt(max(0.05, 1 - (y / dome.lean) ** 2))
    xf = dome.cx + (x - dome.cx) / k
    return dome.front - (dome.front - dome.wall_z(min(max(xf, dome.cx - dome.a), dome.cx + dome.a))) * k


def against(dome, x0, x1, h, gap=0.06):
    """The nearest z a thing x0..x1 wide and h tall can stand to the back wall."""
    return max(back_z(dome, x, y) for x in (x0, (x0 + x1) / 2, x1) for y in (0.0, h)) + gap


class House:
    """One house: its shell, its materials, and the original's things put where they now go."""

    def __init__(self, key, W, D, H, plaster, wains, floor, rug, eye_x=None, seed=11):
        self.key, self.W, self.D, self.H = key, W, D, H
        self.S = S = L.reset(seed=seed)
        self.add = S.add
        self.dome = dome = Dome(cx=W / 2, front=D, a=W / 2, b=D - 0.6)
        self.m = m = {
            'plaster': L.mat_patch(f'MAT_Plaster_{key}', plaster, 3.5),
            'wainscot': L.mat_wood(f'MAT_Wood_Wainscot_{key}', wains[0], wains[1], planks=14.0),
            'rail': L.mat_flat('MAT_Wood_Rail', '#6a3a24'),
            'crust': L.mat_flat('MAT_Shell_Crust', '#ffb0e8', 0.15),
            'floor': L.mat_wood(f'MAT_Wood_Floor_{key}', floor[0], floor[1], planks=9.0),
            'bone': L.mat_flat('MAT_Bone_Rib', '#e8dcc8', 0.2),
            'oak': L.mat_wood('MAT_Wood_Furniture', '#8a5228', '#2a1206', planks=4.0),
            'dark': L.mat_wood('MAT_Wood_Dark', '#4a2614', '#120804', planks=4.0),
            'pale': L.mat_wood('MAT_Wood_Pale', '#b88a5a', '#4a2a14', planks=5.0),
            'brass': L.mat_flat('MAT_Brass', '#c89a4a', 0.2),
            'iron': L.mat_flat('MAT_Iron', '#24202a', 0.2),
            'moon': L.mat_emit('MAT_Emissive_Moonglass', '#6a9ae8', 1.4),
            'flame': L.mat_emit('MAT_Emissive_Flame', '#ffc070', 4.0),
            'bulb': L.mat_emit('MAT_Emissive_Bulb', '#ffd890', 3.0),
            'rug': L.mat_cloth(f'MAT_Cloth_Rug_{key}', rug[0], rug[1]),
            'sheet': L.mat_cloth('MAT_Cloth_Sheet', '#e0d4cc', '#b03a70'),
            'blanket': L.mat_cloth(f'MAT_Cloth_Blanket_{key}', rug[1], '#e0d4cc'),
            'paper': L.mat_flat('MAT_Paper', '#e8e4d8', 0.1),
            'doormat': L.mat_flat('MAT_Doormat', '#3a2418'),
        }
        add = self.add
        add('shell', dome.shell('SM_Shell', [0, 0.9, 0.98, 2.2, H], [m['wainscot'], m['rail'], m['plaster'], m['plaster']]))
        add('shell', dome.rim('SM_Rim', H, 0.28, m['crust']))
        for side, t in ((-1, 0.0), (1, 1.0)):
            x, _, z = dome.at(t, 0)
            x2 = x + side * 0.28
            add('shell', L.box(f'SM_CutEnd{side}', (min(x, x2), 0, D - 0.02), (max(x, x2), H, D), m['crust'], faces=['south']))
        add('shell', *ribs('SM_Rib', dome, [0.14, 0.27, 0.73, 0.86], 0.98, H - 0.05, 0.05, m['bone']))
        add('room', L.slab('SM_Floor', dome.outline() + [(W, D + 0.5), (0, D + 0.5)], 0.06, m['floor'], -0.06))
        add('room', L.box('SM_Doormat', (W / 2 - 0.6, 0, D - 0.85), (W / 2 + 0.6, 0.02, D - 0.15), m['doormat']))
        # The eye: a big round window in the back wall, moonlight coming in.
        ex = eye_x if eye_x is not None else W / 2
        add('room', *window('SM_Eye', dome, ex, 2.15, 0.8, m['moon'], m['dark']))
        L.lamp_light('LGT_Moonlight', (ex, 2.0, 2.0), '#7aa8ff', 60.0, 0.6)
        S.glow(wall_point(dome, ex, 2.15, 0.1), '#7aa8ff', r=1.0, reflect=False)
        L.lamp_light('LGT_Ceiling', (W / 2, 4.2, D * 0.52), '#ffc890', 240.0, 1.2)
        L.lamp_light('LGT_Fill', (W / 2, 3.2, D - 1.4), '#ff9ad0', 55.0, 1.0)
        L.sun('LGT_Sky', (0.2, -1.0, 0.6), '#4a5aa0', 0.25)
        dome.colliders(S, 6.0)
        S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
        S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))  # The cut-away side. Invisible.
        S.door((W / 2 - 0.7, -0.5, D - 0.55), (W / 2 + 0.7, 2, D + 0.5), 'fishland2')
        self.orig = ORIGINAL[key]

    # --- Things anyone's house has --------------------------------------------------------------
    def piece(self, id, mn, mx, name, line, hit='*thunk*', noise='Knock', **kw):
        self.S.solid(id, mn, mx, name=name, look='none', account=[FISH(line)], hit=[THEM(hit)], noise=noise, **kw)

    def sconce(self, x, y=2.3):
        m = self.m
        self.add('room', *sconce(f'Sconce_{x:g}', self.dome, x, y, m['brass'], m['flame']))
        c = wall_point(self.dome, x, y, 0.0)
        f = facing_in(self.dome, c)
        self.S.glow((c[0] + f[0] * 0.28, y + 0.05, c[2] + f[2] * 0.28), '#ffb050', r=0.55, reflect=False)

    def bed(self, x0, z0, x1, z1, line, head='n', h=0.55):
        """A bed: frame, sheet, blanket, pillow at the head end. Bouncy."""
        m, add = self.m, self.add
        add('room', L.box('SM_BedFrame', (x0, 0, z0), (x1, 0.32, z1), m['oak'], bevel=0.03))
        add('room', L.box('SM_BedSheet', (x0 + 0.05, 0.32, z0 + 0.05), (x1 - 0.05, 0.5, z1 - 0.05), m['sheet'], bevel=0.04))
        if head == 'n':
            add('room', L.box('SM_BedBlanket', (x0 + 0.03, 0.42, z0 + (z1 - z0) * 0.4), (x1 - 0.03, 0.56, z1 - 0.03), m['blanket'], bevel=0.04))
            add('room', L.blob('SM_Pillow', ((x0 + x1) / 2, 0.58, z0 + 0.4), ((x1 - x0) * 0.36, 0.1, 0.22), m['sheet']))
            add('room', L.box('SM_BedHead', (x0 - 0.05, 0, z0 - 0.1), (x1 + 0.05, 0.95, z0 + 0.02), m['dark'], bevel=0.02))
        else:
            add('room', L.box('SM_BedBlanket', (x0 + (x1 - x0) * 0.4, 0.42, z0 + 0.03), (x1 - 0.03, 0.56, z1 - 0.03), m['blanket'], bevel=0.04))
            add('room', L.blob('SM_Pillow', (x0 + 0.4, 0.58, (z0 + z1) / 2), (0.22, 0.1, (z1 - z0) * 0.36), m['sheet']))
        self.S.solid('bed', (x0, 0, z0), (x1, h, z1), name='Bed', bounce=True, noise='Push', account=[FISH(line)], hit=[THEM('*boing*')])

    def table(self, id, x0, z0, x1, z1, h, name, line, top=None, legs=None, round_=False):
        m, add = self.m, self.add
        if round_:
            cx, cz, r = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2
            add('room', L.cylinder(f'SM_{id}_Top', (cx, h - 0.06, cz), r, 0.06, top or m['oak'], verts=20, rz=(z1 - z0) / 2))
            add('room', L.cylinder(f'SM_{id}_Stem', (cx, 0.04, cz), 0.06, h - 0.1, legs or m['dark'], verts=8))
            add('room', L.cylinder(f'SM_{id}_Foot', (cx, 0, cz), 0.25, 0.05, legs or m['dark'], verts=12))
        else:
            add('room', L.box(f'SM_{id}_Top', (x0, h - 0.07, z0), (x1, h, z1), top or m['oak'], bevel=0.02))
            for i, (x, z) in enumerate(((x0 + 0.08, z0 + 0.08), (x1 - 0.08, z0 + 0.08), (x0 + 0.08, z1 - 0.08), (x1 - 0.08, z1 - 0.08))):
                add('room', L.box(f'SM_{id}_Leg{i}', (x - 0.04, 0, z - 0.04), (x + 0.04, h - 0.07, z + 0.04), legs or m['dark']))
        self.piece(id, (x0, 0, z0), (x1, h, z1), name, line)

    def chair(self, id, x, z, facing='s', mat=None):
        """A plain wooden chair; its back on the side away from where it faces."""
        m, add = self.m, self.add
        mat = mat or m['oak']
        add('room', L.box(f'SM_{id}_Seat', (x - 0.24, 0.42, z - 0.24), (x + 0.24, 0.48, z + 0.24), mat, bevel=0.01))
        for i, (dx, dz) in enumerate(((-0.2, -0.2), (0.2, -0.2), (-0.2, 0.2), (0.2, 0.2))):
            add('room', L.box(f'SM_{id}_Leg{i}', (x + dx - 0.03, 0, z + dz - 0.03), (x + dx + 0.03, 0.42, z + dz + 0.03), mat))
        bz = {'s': -1, 'n': 1}.get(facing)
        if bz:
            add('room', L.box(f'SM_{id}_Back', (x - 0.24, 0.48, z + bz * 0.24 - 0.03), (x + 0.24, 1.0, z + bz * 0.24 + 0.03), mat))
        else:
            bx = -1 if facing == 'e' else 1
            add('room', L.box(f'SM_{id}_Back', (x + bx * 0.24 - 0.03, 0.48, z - 0.24), (x + bx * 0.24 + 0.03, 1.0, z + 0.24), mat))
        self.piece(id, (x - 0.25, 0, z - 0.25), (x + 0.25, 0.48, z + 0.25), 'Chair', 'Chair status: tucked in. Somebody sits here.')

    def books(self, id, x0, x1, y, z0, z1, mats, n=None, h=(0.22, 0.32)):
        """A row of books (or files) standing on a shelf from x0 to x1."""
        import random
        rnd = random.Random(f'{id}:{x0}:{y}')
        x = x0 + 0.02
        i = 0
        while x < x1 - 0.06:
            w = rnd.uniform(0.04, 0.09)
            hh = rnd.uniform(*h)
            self.add('room', L.box(f'SM_{id}_Book{i}', (x, y, z0 + rnd.uniform(0, 0.05)), (min(x1, x + w), y + hh, z1), mats[rnd.randrange(len(mats))]))
            x += w + rnd.uniform(0.0, 0.015)
            i += 1
            if rnd.random() < 0.08:
                x += 0.12

    def shelves(self, id, x0, x1, z0, depth, h, rows, name, line, fill=None):
        """A tall open shelf unit standing at z0 (its back), rows of things on it."""
        m, add = self.m, self.add
        z1 = z0 + depth
        add('room', L.box(f'SM_{id}_Back', (x0, 0, z0), (x1, h, z0 + 0.04), m['dark']))
        for x in (x0, x1 - 0.05):
            add('room', L.box(f'SM_{id}_Side', (x, 0, z0), (x + 0.05, h, z1), m['dark']))
        for k in range(rows + 1):
            y = 0.06 + k * (h - 0.1) / rows
            add('room', L.box(f'SM_{id}_Board{k}', (x0, y - 0.04, z0), (x1, y, z1), m['oak']))
            if fill and k < rows:
                fill(k, y, x0 + 0.06, x1 - 0.06, z0 + 0.05, z1 - 0.03)
        self.piece(id, (x0, 0, z0), (x1, h, z1), name, line)

    def pot(self, id, x, z, r, h, leaf, pot=None, y=0.0, leaves=6, solid=True):
        """A pot with a leafy plant."""
        m, add = self.m, self.add
        pot = pot or L.mat_patch('MAT_Pot_Clay', ['#a8502a', '#b85c30', '#984624'], 8.0, 0.25, reach=0.3)
        add('room', L.cylinder(f'SM_{id}_Pot', (x, y, z), r, r * 1.3, pot, verts=12))
        for i in range(leaves):
            a = i * 2.4
            add('room', L.blob(f'SM_{id}_Leaf{i}', (x + math.cos(a) * r * 0.6, y + r * 1.3 + h * (0.4 + 0.12 * (i % 3)), z + math.sin(a) * r * 0.6),
                               (r * 0.45, h * 0.45, r * 0.3), leaf, pitch=25, yaw=math.degrees(a)))
        if solid:
            self.piece(f'pot-{id}', (x - r, y, z - r), (x + r, y + r * 1.3, z + r), 'Plant pot', 'Plant status: watered. Thriving, unlike some.', '*tok*')

    def wall_sheet(self, id, x, y, w, h, mat, off=0.05):
        """Something flat pinned to the curved wall: a drawing, a pale square where a picture was."""
        t = wall_t(self.dome, x, y)
        n = wall_normal(self.dome, t, y)
        c = wall_point(self.dome, x, y, off)
        side = (n[2], 0, -n[0])
        sl = math.hypot(side[0], side[2]) or 1
        side = (side[0] / sl, 0, side[2] / sl)
        if side[0] < 0:
            side = (-side[0], 0, -side[2])
        pts = [(c[0] - side[0] * w / 2, c[1] - h / 2, c[2] - side[2] * w / 2), (c[0] + side[0] * w / 2, c[1] - h / 2, c[2] + side[2] * w / 2),
               (c[0] + side[0] * w / 2, c[1] + h / 2, c[2] + side[2] * w / 2), (c[0] - side[0] * w / 2, c[1] + h / 2, c[2] - side[2] * w / 2)]
        ob = L.quad(f'SM_{id}', pts, mat)
        ob.data.polygons[0].flip() if (ob.data.polygons[0].normal.dot(L.Vector((n[0], -n[2], n[1]))) < 0) else None
        self.add('room', ob)

    # --- The original's things ----------------------------------------------------------------------
    def keep(self, picture, stool, poufs, printer=None, resident=None, resident_facing=(0, 1)):
        """Put the original house's things where they go now: picture (x, y) on the back wall,
        stool (x, z), poufs [(x, z), ...] in the order the original lists them, the printer
        (x, z), the resident (x, z)."""
        S, o = self.S, self.orig
        it = iter(poufs)
        for i, p in enumerate(o['props']):
            kind = p['kind']
            pid = f'{self.key}:{kind}:{i}'
            if kind == 'bed':
                continue
            if kind == 'picture':
                x, y = picture
                at = wall_point(self.dome, x, y, 0.07)
                S.prop(pid, 'picture', (round(at[0], 3), y, round(at[2], 3)), bolted=True)
            elif kind == 'stool':
                S.prop(pid, 'stool', (stool[0], 0, stool[1]), known=True)
            elif kind == 'pouf':
                x, z = next(it)
                S.prop(pid, 'pouf', (x, 0, z), known=False)
        for p in o['printers']:
            S.prop(p['id'], 'printer', (printer[0], 0, printer[1]), form=FORM_BY_ITEM[p['item']])
        for n in o['npcs']:
            S.npc(n['id'], (resident[0], 0, resident[1]), resident_facing)

    def finish(self, sizes=None, cam=16):
        W, D, H, key = self.W, self.D, self.H, self.key
        room = dict(key=key, name='A house', size={'w': W, 'd': D, 'h': H}, model=f'sets/{key}.glb', bgm='', light='indoor',
                    camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': cam}, fishStart={'x': W / 2, 'y': 0, 'z': D - 1.0})
        sizes = sizes or {'shell': 1024, 'room': 2048}
        if not JSON_ONLY:
            os.makedirs(OUT, exist_ok=True)
            ink.render_set(key, self.S.groups, sizes, OUT, (W / 2, 0.6, D * 0.56), cam, PREVIEW, FAST)
        if '--art-only' not in sys.argv:
            self.S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', f'{key}.json'), **room)


# --- house1: the parlour ---------------------------------------------------------------------------
def house1():
    h = House('house1', 11.0, 8.0, 3.7, ['#2c4686', '#38569a', '#26407a', '#40609e', '#30488c'], ('#2a2a5a', '#0c0a1e'), ('#a8643a', '#3a1a0c'),
              ('#8a2a3a', '#d0609a'), eye_x=5.5, seed=21)
    m, add, d = h.m, h.add, h.dome
    add('room', L.cylinder('SM_Rug', (5.4, 0, 4.7), 2.2, 0.02, m['rug'], verts=32, rz=1.35))
    # The stove in the west curve, its pipe up through the shell, a glow in its grate.
    sz = against(d, 1.7, 2.7, 1.1)
    add('room', L.box('SM_Stove', (1.7, 0, sz), (2.7, 0.95, sz + 0.7), m['iron'], bevel=0.04))
    add('room', L.box('SM_StoveGrate', (1.9, 0.2, sz + 0.7), (2.5, 0.55, sz + 0.72), L.mat_emit('MAT_Emissive_Coals', '#ff6a20', 3.0)))
    add('room', L.beam('SM_StovePipe', (2.2, 0.95, sz + 0.35), (2.2, h.H + 0.6, sz + 0.35), 0.09, m['iron'], verts=10))
    L.lamp_light('LGT_Stove', (2.2, 0.5, sz + 1.2), '#ff7a30', 60.0, 0.4)
    h.S.glow((2.2, 0.4, sz + 0.75), '#ff7a30', r=0.6, reflect=False)
    h.piece('stove', (1.7, 0, sz), (2.7, 0.95, sz + 0.7), 'Stove', 'Stove status: lit. Warm on one side.', '*clang*')
    # The armchair and the reading lamp on a round table beside it.
    ax, az = 3.7, 4.0
    chair_mat = L.mat_cloth('MAT_Cloth_Armchair', '#6a2a5a', '#8a3a7a')
    add('room', L.box('SM_ArmSeat', (ax - 0.5, 0.2, az - 0.45), (ax + 0.5, 0.5, az + 0.45), chair_mat, bevel=0.06))
    add('room', L.box('SM_ArmBack', (ax - 0.5, 0.5, az - 0.5), (ax + 0.5, 1.15, az - 0.28), chair_mat, bevel=0.06))
    for s in (-1, 1):
        add('room', L.box('SM_ArmRest', (ax + s * 0.5 - 0.12, 0.2, az - 0.45), (ax + s * 0.5 + 0.12, 0.72, az + 0.45), chair_mat, bevel=0.05))
    add('room', L.box('SM_ArmBase', (ax - 0.55, 0, az - 0.5), (ax + 0.55, 0.2, az + 0.5), m['dark']))
    h.piece('armchair', (ax - 0.62, 0, az - 0.5), (ax + 0.62, 0.5, az + 0.45), 'Armchair', 'Armchair status: sat in. Still warm.', '*fwump*', 'Push')
    h.S.solid('armchair-back', (ax - 0.55, 0.5, az - 0.52), (ax + 0.55, 1.15, az - 0.26))
    h.table('side-table', 4.6, 3.55, 5.3, 4.25, 0.62, 'Side table', 'Side table status: holding a lamp and a book.', round_=True)
    add('room', L.cylinder('SM_LampStem', (4.95, 0.62, 3.9), 0.03, 0.5, m['brass'], verts=8))
    add('room', L.cone('SM_LampShade', (4.95, 1.0, 3.9), (4.95, 1.32, 3.9), 0.26, L.mat_cloth('MAT_Cloth_Shade', '#e0a060'), verts=12))
    add('room', L.blob('SM_LampBulb', (4.95, 1.05, 3.9), (0.07, 0.07, 0.07), m['bulb']))
    L.lamp_light('LGT_Reading', (4.95, 1.0, 4.1), '#ffc070', 45.0, 0.3)
    h.S.glow((4.95, 1.05, 3.9), '#ffc070', r=0.5, reflect=False)
    add('room', L.box('SM_Book', (4.75, 0.62, 4.05), (5.05, 0.66, 4.22), L.mat_flat('MAT_Book_Red', '#a02a2a')))
    # The bookcase against the back wall, east of the eye: climb it from the stool.
    bz = against(d, 6.6, 8.6, 2.0)
    book_mats = [L.mat_flat(f'MAT_Book_{c}', c) for c in ('#a02a2a', '#2a5aa0', '#d8b04a', '#3a7a4a', '#6a2a8a', '#e0d4cc')]
    h.shelves('bookcase', 6.6, 8.6, bz, 0.42, 2.0, 4, 'Bookcase', 'Bookcase status: full. Every one of them read.',
              fill=lambda k, y, x0, x1, z0, z1: h.books(f'b{k}', x0, x1, y, z0, z1, book_mats))
    add('room', L.cylinder('SM_Jar', (7.9, 2.0, bz + 0.2), 0.12, 0.28, m['moon'], verts=10))
    # The bed in the east curve.
    h.bed(9.0, 2.6, 10.1, 4.7, 'Bed status: made. Nothing about it is unusual.')
    # A writing desk by the door, with its chair.
    h.table('desk', 7.6, 5.5, 9.0, 6.2, 0.78, 'Writing desk', 'Desk status: tidy. A letter, unsent.')
    add('room', L.box('SM_Letter', (8.0, 0.78, 5.7), (8.4, 0.79, 5.95), m['paper']))
    h.chair('desk-chair', 8.3, 6.6, 'n')
    h.sconce(3.05)
    h.sconce(8.0, 2.5)
    h.keep(picture=(4.0, 1.55), stool=(4.4, 5.6), poufs=[(2.4, 5.6)], printer=(1.8, 6.2), resident=(6.2, 4.9))
    h.finish()


# --- house2: the bath house --------------------------------------------------------------------------
def house2():
    h = House('house2', 10.5, 7.6, 3.6, ['#1e5e6a', '#24707a', '#1a5460', '#2a7a86', '#206a70'], ('#d8d4cc', '#3a6a70'), ('#8a5a3a', '#2a160a'),
              ('#2a5a6a', '#e0d4cc'), seed=22)
    m, add, d = h.m, h.add, h.dome
    copper = L.mat_patch('MAT_Copper', ['#b8642a', '#c87434', '#a85420', '#d08a4a'], 6.0, 0.25, reach=0.3)
    bathwater = L.mat_emit('MAT_Emissive_Bathwater', '#4ac8c8', 0.6)
    towel = [L.mat_cloth('MAT_Cloth_Towel_W', '#e0d4cc', '#2a7a86'), L.mat_cloth('MAT_Cloth_Towel_P', '#d0609a')]
    # The tub: copper, round-ended, deep. Fish can climb in.
    cx, cz, rx, rz, th = 5.25, 3.2, 1.35, 0.85, 0.7
    from shapely import affinity
    oval = lambda a, b: affinity.scale(L.Point(cx, cz).buffer(1.0, quad_segs=10), a, b)  # noqa: E731
    add('room', L.sides('SM_Tub', oval(rx, rz), 0.08, th, copper))                      # The outside of the tub,
    add('room', L.sides('SM_TubInside', oval(rx - 0.08, rz - 0.08), 0.1, th, copper, outward=False))  # its inside,
    add('room', L.surface('SM_TubLip', oval(rx + 0.04, rz + 0.04).difference(oval(rx - 0.08, rz - 0.08)), copper, th))  # its rolled lip,
    add('room', L.surface('SM_TubWater', oval(rx - 0.08, rz - 0.08), bathwater, 0.45))   # and the water in it.
    for i, (x, z) in enumerate(((cx - rx + 0.3, cz - 0.4), (cx + rx - 0.3, cz - 0.4), (cx - rx + 0.3, cz + 0.4), (cx + rx - 0.3, cz + 0.4))):
        add('room', L.blob(f'SM_TubFoot{i}', (x, 0.06, z), (0.1, 0.08, 0.1), m['brass']))
    L.lamp_light('LGT_Bath', (cx, 1.2, cz + 0.4), '#6ae0e0', 30.0, 0.6)
    # Its rim is solid all round; inside, the bottom is low enough to stand in.
    S = h.S
    for i, (mn, mx) in enumerate((((cx - rx, 0, cz - rz), (cx + rx, th, cz - rz + 0.14)), ((cx - rx, 0, cz + rz - 0.14), (cx + rx, th, cz + rz)),
                                  ((cx - rx, 0, cz - rz), (cx - rx + 0.14, th, cz + rz)), ((cx + rx - 0.14, 0, cz - rz), (cx + rx, th, cz + rz)))):
        h.piece(f'tub-{i}', mn, mx, 'Bathtub', 'Tub status: full. Warm, still.', '*bong*')
    S.solid('tub-floor', (cx - rx, 0, cz - rz), (cx + rx, 0.12, cz + rz))
    # A towel rail on the west, a screen on the east, jars of salts on a shelf on the back wall.
    add('room', L.beam('SM_TowelRail', (1.4, 1.1, 4.0), (1.4, 1.1, 5.6), 0.03, m['brass']))
    for i, (z0, z1) in enumerate(((4.1, 4.7), (4.85, 5.5))):
        add('room', L.quad(f'SM_Towel{i}', [(1.43, 0.45, z1), (1.43, 0.45, z0), (1.43, 1.12, z0), (1.43, 1.12, z1)], towel[i]))
        add('room', L.quad(f'SM_TowelB{i}', [(1.37, 0.45, z0), (1.37, 0.45, z1), (1.37, 1.12, z1), (1.37, 1.12, z0)], towel[i]))
    for x0, x1 in ((1.3, 1.5),):
        add('room', L.box('SM_TowelStand', (x0, 0, 3.9), (x1, 1.15, 4.0), m['brass']))
        add('room', L.box('SM_TowelStand2', (x0, 0, 5.6), (x1, 1.15, 5.7), m['brass']))
    h.piece('towel-rail', (1.25, 0, 3.9), (1.55, 1.15, 5.7), 'Towel rail', 'Towels status: dry. Folded, nearly.', '*fwip*', 'Push')
    screen_mat = L.mat_cloth('MAT_Cloth_Screen', '#c8a8d0', '#8a5a9a')
    pts = [(8.2, 4.6), (8.7, 4.1), (9.3, 4.4), (9.8, 3.9)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        add('room', L.quad(f'SM_Screen{i}', [(a[0], 0.05, a[1]), (b[0], 0.05, b[1]), (b[0], 1.6, b[1]), (a[0], 1.6, a[1])], screen_mat))
        add('room', L.quad(f'SM_ScreenB{i}', [(b[0], 0.05, b[1] - 0.02), (a[0], 0.05, a[1] - 0.02), (a[0], 1.6, a[1] - 0.02), (b[0], 1.6, b[1] - 0.02)], screen_mat))
        add('room', L.beam(f'SM_ScreenTop{i}', (a[0], 1.6, a[1]), (b[0], 1.6, b[1]), 0.025, m['dark']))
    h.piece('screen', (8.2, 0, 3.9), (9.8, 1.6, 4.6), 'Folding screen', 'Screen status: folded out. Nobody behind it.', '*fwip*', 'Push')
    shz = against(d, 3.0, 4.2, 1.7, 0.02)
    add('room', L.box('SM_SaltShelf', (3.0, 1.5, shz), (4.2, 1.55, shz + 0.25), m['pale']))
    for i, (x, c) in enumerate(((3.2, '#e8a0c8'), (3.5, '#a0e8d8'), (3.8, '#f0e0a0'), (4.05, '#c0a0f0'))):
        add('room', L.cylinder(f'SM_SaltJar{i}', (x, 1.55, shz + 0.12), 0.08, 0.2, L.mat_emit(f'MAT_Salt{i}', c, 0.6), verts=10))
    h.pot('fern-a', 7.3, 2.4, 0.28, 0.9, L.mat_patch('MAT_Leaf', ['#3a6a1a', '#4a7e22', '#2e5a14'], 10.0, 0.3, reach=0.2))
    h.pot('fern-b', 3.0, 2.3, 0.24, 0.8, L.mat_patch('MAT_Leaf', ['#3a6a1a', '#4a7e22', '#2e5a14'], 10.0, 0.3, reach=0.2))
    h.bed(8.4, 5.0, 9.6, 6.7, 'Bed status: damp. Somebody went straight from the bath.')
    h.sconce(2.6)
    h.sconce(7.9)
    h.keep(picture=(6.9, 1.5), stool=(3.6, 5.6), poufs=[(6.3, 5.7), (2.6, 6.3)], printer=(6.9, 6.3), resident=(4.9, 4.6), resident_facing=(0, 1))
    h.finish()


# --- house3: moving out ----------------------------------------------------------------------------------
def house3():
    h = House('house3', 11.0, 8.0, 3.7, ['#5a5470', '#645e7a', '#524c66', '#6a6482', '#5e587a'], ('#3a3446', '#141018'), ('#8a7a6a', '#2a221a'),
              ('#5a5a6a', '#8a8a9a'), seed=23)
    m, add, d = h.m, h.add, h.dome
    dust = L.mat_cloth('MAT_Cloth_Dust', '#d8d0c8', '#c8c0b8')
    card = L.mat_patch('MAT_Cardboard', ['#a07a4a', '#b08a58', '#906a3e', '#a88050'], 5.0, 0.2, reach=0.2)
    pale = L.mat_patch('MAT_Plaster_Pale', ['#7a748e', '#847e98', '#726c86'], 3.5)

    def sheeted(id, x0, z0, x1, z1, hgt, name, line):
        add('room', L.box(f'SM_{id}_Under', (x0 + 0.05, 0, z0 + 0.05), (x1 - 0.05, hgt - 0.1, z1 - 0.05), m['dark']))
        add('room', L.blob(f'SM_{id}_Sheet', ((x0 + x1) / 2, hgt * 0.55, (z0 + z1) / 2), ((x1 - x0) * 0.58, hgt * 0.5, (z1 - z0) * 0.62), dust))
        add('room', L.box(f'SM_{id}_Hem', (x0 - 0.04, 0, z0 - 0.04), (x1 + 0.04, hgt * 0.55, z1 + 0.04), dust, bevel=0.05))
        h.piece(id, (x0, 0, z0), (x1, hgt, z1), name, line, '*fwump*', 'Push')

    sheeted('sofa', 1.6, against(d, 1.6, 3.8, 0.9), 3.8, against(d, 1.6, 3.8, 0.9) + 0.9, 0.9, 'Something under a sheet', 'Sofa status: covered. Moving day.')
    sheeted('wardrobe', 8.2, against(d, 8.2, 9.2, 1.9), 9.2, against(d, 8.2, 9.2, 1.9) + 0.7, 1.9, 'Something under a sheet', 'Wardrobe status: covered. Empty, by the sound.')
    sheeted('table', 5.0, 4.4, 6.6, 5.2, 0.8, 'Something under a sheet', 'Table status: covered. The chairs are already gone.')
    for i, (x, z, n) in enumerate(((9.3, 5.6, 3), (2.0, 5.6, 2), (6.9, 2.0, 2))):
        for k in range(n):
            w = 0.7 - k * 0.08
            add('room', L.box(f'SM_Box{i}{k}', (x - w / 2, k * 0.5, z - w / 2 + 0.03 * k), (x + w / 2, (k + 1) * 0.5, z + w / 2 - 0.03 * k), card, bevel=0.02))
            add('room', L.box(f'SM_BoxTape{i}{k}', (x - 0.05, (k + 1) * 0.5, z - w / 2), (x + 0.05, (k + 1) * 0.5 + 0.005, z + w / 2), L.mat_flat('MAT_Tape', '#c8b890')))
        h.piece(f'boxes-{i}', (x - 0.35, 0, z - 0.35), (x + 0.35, n * 0.5, z + 0.35), 'Boxes', 'Box status: packed. Labelled: MISC.', '*thud*')
    add('room', L.beam('SM_RolledRug', (2.4, 0.16, 6.35), (4.4, 0.16, 6.1), 0.16, m['rug'], verts=12))
    h.piece('rolled-rug', (2.3, 0, 5.95), (4.5, 0.32, 6.55), 'Rolled rug', 'Rug status: rolled. Going, like everything.', '*fwump*', 'Push')
    # A ladder leaning on the back wall, and pale squares where pictures used to hang.
    lz = back_z(d, 4.6, 2.6)
    for s in (-0.25, 0.25):
        add('room', L.beam('SM_LadderRail', (4.6 + s, 0, lz + 0.7), (4.6 + s, 2.6, lz + 0.05), 0.035, m['pale']))
    for k in range(1, 8):
        t = k / 8
        add('room', L.beam('SM_LadderRung', (4.35, 2.6 * t, lz + 0.7 - 0.65 * t), (4.85, 2.6 * t, lz + 0.7 - 0.65 * t), 0.025, m['pale']))
    for i, (x, y, w, hh) in enumerate(((2.6, 1.7, 0.7, 0.55), (7.4, 1.6, 0.9, 0.7), (8.6, 2.2, 0.5, 0.5), (3.6, 2.5, 0.5, 0.4))):
        h.wall_sheet(f'Ghost{i}', x, y, w, hh, pale, off=0.03)
    # The bed, stripped to the mattress.
    mattress = L.mat_cloth('MAT_Cloth_Mattress', '#d8d0b8', '#a8a0c8')
    add('room', L.box('SM_BedFrame', (9.0, 0, 2.8), (10.1, 0.32, 4.8), m['oak'], bevel=0.03))
    add('room', L.box('SM_Mattress', (9.05, 0.32, 2.85), (10.05, 0.52, 4.75), mattress, bevel=0.05))
    h.S.solid('bed', (9.0, 0, 2.8), (10.1, 0.52, 4.8), name='Bed', bounce=True, noise='Push',
              account=[FISH('Bed status: stripped. The springs stay.')], hit=[THEM('*boing*')])
    h.sconce(3.05)
    h.keep(picture=(6.4, 1.45), stool=(4.6, 5.0), poufs=[(7.4, 6.3), (3.0, 4.6)], printer=(7.6, 4.6))
    h.finish()


# --- house4: the tailor's ----------------------------------------------------------------------------------
def house4():
    h = House('house4', 11.5, 8.0, 3.8, ['#7a2264', '#8e2a72', '#6a1a58', '#9a3478', '#7e2a5a'], ('#3a1430', '#100410'), ('#9a5a34', '#301408'),
              ('#3a1a5a', '#d0a040'), seed=24)
    m, add, d = h.m, h.add, h.dome
    cloths = [L.mat_cloth(f'MAT_Cloth_Garment{i}', c, s) for i, (c, s) in enumerate((('#d0609a', None), ('#3a5aa8', '#e0d4cc'), ('#e0c040', None),
                                                                                     ('#2a8a7a', None), ('#e0d4cc', '#b03a70'), ('#8a3ad0', None)))]
    # The cutting table, bolts of cloth on it, shears.
    h.table('cutting-table', 3.0, 3.3, 6.2, 4.2, 0.88, 'Cutting table', 'Table status: covered in pins. Mind the pins.')
    for i, (x0, x1, z, r) in enumerate(((3.2, 4.6, 3.55, 0.12), (3.3, 4.5, 3.85, 0.1), (4.9, 6.0, 3.6, 0.11))):
        add('room', L.beam(f'SM_Bolt{i}', (x0, 0.88 + r, z), (x1, 0.88 + r, z), r, cloths[i], verts=12))
    add('room', L.box('SM_Fabric', (4.8, 0.88, 3.85), (6.0, 0.9, 4.15), cloths[4]))
    add('room', L.beam('SM_Shears', (5.1, 0.92, 3.9), (5.5, 0.92, 4.05), 0.015, m['iron']))
    # Rails of clothes along the back wall, east of the eye.
    rz_ = against(d, 6.8, 9.6, 1.9) + 0.25
    for x in (6.8, 9.6):
        add('room', L.beam('SM_RailPost', (x, 0, rz_), (x, 1.85, rz_), 0.03, m['brass']))
    add('room', L.beam('SM_RailBar', (6.8, 1.82, rz_), (9.6, 1.82, rz_), 0.025, m['brass']))
    for i in range(9):
        x = 7.0 + i * 0.29
        c = cloths[i % len(cloths)]
        add('room', L.beam(f'SM_Hanger{i}', (x - 0.1, 1.7, rz_), (x + 0.1, 1.7, rz_), 0.01, m['dark']))
        add('room', L.quad(f'SM_Garment{i}', [(x - 0.13, 0.7 + 0.15 * (i % 3), rz_ + 0.02), (x + 0.13, 0.7 + 0.15 * (i % 3), rz_ + 0.02),
                                              (x + 0.11, 1.7, rz_ + 0.02), (x - 0.11, 1.7, rz_ + 0.02)], c))
    h.piece('clothes-rail', (6.75, 0, rz_ - 0.2), (9.65, 1.85, rz_ + 0.2), 'Clothes rail', 'Rail status: full. Nothing in Fish\'s size.', '*fwip*', 'Push')
    # The dress form, and the sewing machine on its own table.
    add('room', L.cylinder('SM_FormStand', (2.6, 0, 5.4), 0.04, 1.0, m['dark'], verts=8))
    add('room', L.cylinder('SM_FormFoot', (2.6, 0, 5.4), 0.25, 0.05, m['dark'], verts=10))
    add('room', L.blob('SM_FormBody', (2.6, 1.3, 5.4), (0.26, 0.38, 0.2), cloths[0]))
    add('room', L.blob('SM_FormNeck', (2.6, 1.72, 5.4), (0.05, 0.08, 0.05), m['dark']))
    h.piece('dress-form', (2.35, 0, 5.15), (2.85, 1.75, 5.65), 'Dress form', 'Dress form status: pinned. Somebody\'s jacket, nearly.', '*thwump*', 'Push')
    h.table('sewing-table', 8.4, 5.0, 9.6, 5.7, 0.75, 'Sewing table', 'Sewing machine status: threaded. Mid-seam.')
    add('room', L.box('SM_SewBase', (8.6, 0.75, 5.15), (9.4, 0.85, 5.5), m['iron'], bevel=0.02))
    add('room', L.box('SM_SewArm', (9.2, 0.85, 5.2), (9.35, 1.15, 5.45), m['iron'], bevel=0.02))
    add('room', L.box('SM_SewHead', (8.65, 1.05, 5.2), (9.35, 1.2, 5.45), m['iron'], bevel=0.03))
    add('room', L.cylinder('SM_Spool', (9.0, 1.2, 5.32), 0.04, 0.08, cloths[2], verts=8))
    h.chair('sew-chair', 9.0, 6.25, 'n')
    # A tall mirror on the west curve.
    mz = 3.0
    mx = d.wall_x(mz, -1) + 0.3
    add('room', L.box('SM_MirrorFrame', (mx - 0.05, 0.1, mz - 0.4), (mx + 0.05, 1.9, mz + 0.4), m['brass'], bevel=0.02))
    add('room', L.box('SM_MirrorGlass', (mx + 0.05, 0.2, mz - 0.32), (mx + 0.06, 1.8, mz + 0.32), L.mat_emit('MAT_Mirror', '#8aa0c8', 0.35)))
    h.piece('mirror', (mx - 0.1, 0, mz - 0.45), (mx + 0.12, 1.9, mz + 0.45), 'Mirror', 'Mirror status: honest. Suit status: could be pressed.', '*tink*')
    h.bed(9.7, 2.5, 10.7, 4.3, 'Bed status: made with hospital corners. Very sharp.')
    add('room', L.cylinder('SM_Rug', (5.0, 0, 5.6), 1.6, 0.02, m['rug'], verts=28, rz=1.0))
    h.sconce(2.9)
    h.sconce(8.7, 2.6)
    h.keep(picture=(4.4, 1.6), stool=(6.4, 5.4), poufs=[(3.6, 6.4), (7.6, 6.6)], printer=(1.9, 6.7), resident=(5.0, 5.0))
    h.finish()


# --- house5: the tower watcher's ------------------------------------------------------------------------------
def house5():
    h = House('house5', 10.5, 7.6, 3.9, ['#1a2458', '#202c66', '#16204e', '#26326e', '#1c285e'], ('#1a1430', '#08060e'), ('#7a4a2a', '#24120a'),
              ('#2a2a5a', '#c8b060'), eye_x=5.25, seed=25)
    m, add, d = h.m, h.add, h.dome
    sketch = [L.mat_patch(f'MAT_Sketch{i}', ['#e8e4d8', '#d8d4c8', '#f0ece0'], 12.0, 0.4, reach=0.05) for i in range(2)]
    block = L.mat_patch('MAT_ModelTower', ['#8a8aa0', '#7a7a92', '#9a9ab2', '#6a6a84'], 6.0, 0.3, reach=0.3)
    lit = L.mat_emit('MAT_Emissive_TowerWindows', '#ffd070', 1.4)
    # The telescope on its tripod, up at the eye.
    tx, tz = 5.25, 2.5
    for a in (0, 2.1, 4.2):
        add('room', L.beam('SM_TripodLeg', (tx + 0.45 * math.cos(a), 0, tz + 0.45 * math.sin(a)), (tx, 1.1, tz), 0.025, m['dark']))
    add('room', L.beam('SM_Scope', (tx, 1.05, tz + 0.5), (tx, 1.7, tz - 0.6), 0.09, m['brass'], verts=12))
    add('room', L.cylinder('SM_ScopeEye', (tx, 1.0, tz + 0.55), 0.05, 0.1, m['iron'], verts=8))
    h.piece('telescope', (tx - 0.2, 0, tz - 0.6), (tx + 0.2, 1.65, tz + 0.55), 'Telescope', 'Telescope status: pointed at the tower. It is still there.', '*tunk*')
    # The model of the tower: stacked blocks, each smaller, up toward the roof. Fish can climb it.
    mx_, mz_ = 8.2, 3.4
    for i in range(5):
        w = 1.3 - i * 0.2
        y0, y1 = i * 0.5, (i + 1) * 0.5
        add('room', L.box(f'SM_Tier{i}', (mx_ - w / 2, y0, mz_ - w / 2), (mx_ + w / 2, y1, mz_ + w / 2), block, bevel=0.02))
        for k in range(3):
            add('room', L.box(f'SM_TierWin{i}{k}', (mx_ - w / 2 + 0.12 + k * (w - 0.24) / 3, y0 + 0.2, mz_ + w / 2), (mx_ - w / 2 + 0.2 + k * (w - 0.24) / 3, y0 + 0.32, mz_ + w / 2 + 0.01), lit))
        h.piece(f'model-{i}', (mx_ - w / 2, y0, mz_ - w / 2), (mx_ + w / 2, y1, mz_ + w / 2), 'Model tower', 'Model status: the tower, to scale. It keeps going.', '*tok*')
    add('room', L.beam('SM_TierSpire', (mx_, 2.5, mz_), (mx_, 3.1, mz_), 0.04, m['brass']))
    L.lamp_light('LGT_Model', (mx_, 1.2, mz_ + 1.2), '#ffd070', 25.0, 0.4)
    # Drawings of the tower pinned all over the walls, and a desk to draw at.
    import random
    rnd = random.Random(5)
    for i in range(26):
        x = rnd.uniform(0.9, 9.6)
        y = rnd.uniform(1.15, 3.1)
        if abs(x - 5.25) < 1.0 and abs(y - 2.15) < 1.0:
            continue
        h.wall_sheet(f'Sketch{i}', x, y, rnd.uniform(0.3, 0.45), rnd.uniform(0.4, 0.55), sketch[i % 2], off=0.04 + 0.002 * i)
    h.table('drawing-desk', 1.6, 2.9, 2.9, 3.6, 0.8, 'Drawing desk', 'Desk status: drawings of the tower. All of them taller than the last.')
    for i in range(4):
        add('room', L.box(f'SM_Drawing{i}', (1.8 + i * 0.1, 0.8 + i * 0.004, 3.0 + i * 0.05), (2.3 + i * 0.1, 0.802 + i * 0.004, 3.45 + i * 0.03), sketch[i % 2]))
    h.chair('draw-chair', 2.25, 4.0, 'n')
    h.bed(8.6, 5.0, 9.7, 6.8, 'Bed status: unslept in. The tower keeps him up.')
    add('room', L.cylinder('SM_Rug', (4.6, 0, 5.0), 1.5, 0.02, m['rug'], verts=28, rz=1.0))
    h.sconce(2.6)
    h.keep(picture=(3.3, 1.5), stool=(4.0, 5.6), poufs=[(6.4, 6.0), (2.6, 6.2)], resident=(5.4, 3.75), resident_facing=(0, -1))
    h.finish()


# --- house7: the archive ------------------------------------------------------------------------------------
def house7():
    h = House('house7', 11.0, 8.0, 3.9, ['#8a6a1e', '#9a7a26', '#7a5c18', '#a6842e', '#8e6e22'], ('#3a2a10', '#120c04'), ('#8a5a34', '#2a160a'),
              ('#6a2a1a', '#c8a040'), eye_x=6.6, seed=27)
    m, add, d = h.m, h.add, h.dome
    files = [L.mat_flat(f'MAT_File_{c}', c) for c in ('#c8b890', '#a89870', '#6a8aa8', '#a85a4a', '#e0d8c0', '#8a9a5a')]
    card = L.mat_patch('MAT_Cardboard', ['#a07a4a', '#b08a58', '#906a3e', '#a88050'], 5.0, 0.2, reach=0.2)
    # Shelves of files on both sides of the eye, up to the curve of the roof.
    for i, (x0, x1) in enumerate(((1.8, 4.6), (8.2, 9.8))):
        z0 = against(d, x0, x1, 2.6)
        h.shelves(f'files-{i}', x0, x1, z0, 0.45, 2.6, 5, 'Shelves', 'Shelf status: filed. Alphabetical, then by fear.',
                  fill=lambda k, y, a, b, c0, c1, i=i: h.books(f'f{i}{k}', a, b, y, c0, c1, files, h=(0.26, 0.36)))
    # The rolling ladder against the west shelves.
    lz = against(d, 1.8, 4.6, 2.6) + 0.5
    for s in (-0.22, 0.22):
        add('room', L.beam('SM_LadderRail', (3.3 + s, 0, lz + 0.55), (3.3 + s, 2.7, lz), 0.03, m['pale']))
    for k in range(1, 9):
        t = k / 9
        add('room', L.beam('SM_LadderRung', (3.08, 2.7 * t, lz + 0.55 * (1 - t)), (3.52, 2.7 * t, lz + 0.55 * (1 - t)), 0.022, m['pale']))
    # The desk under its green lamp, papers stacked on it.
    h.table('archive-desk', 4.8, 4.0, 6.6, 4.8, 0.8, 'Desk', 'Desk status: stamped. In tray: full. Out tray: also full.')
    add('room', L.cylinder('SM_DeskLampBase', (6.2, 0.8, 4.2), 0.1, 0.03, m['brass'], verts=10))
    add('room', L.beam('SM_DeskLampStem', (6.2, 0.83, 4.2), (6.15, 1.15, 4.3), 0.015, m['brass']))
    add('room', L.cylinder('SM_DeskLampShade', (6.1, 1.1, 4.32), 0.16, 0.08, L.mat_emit('MAT_Emissive_GreenShade', '#2a8a4a', 0.8), verts=12, rz=0.09))
    L.lamp_light('LGT_DeskLamp', (6.0, 1.0, 4.5), '#ffd890', 35.0, 0.3)
    h.S.glow((6.1, 1.05, 4.32), '#a0e8a0', r=0.45, reflect=False)
    for i in range(3):
        add('room', L.box(f'SM_Papers{i}', (5.0 + i * 0.35, 0.8, 4.2), (5.3 + i * 0.35, 0.8 + 0.05 + 0.06 * i, 4.6), files[4]))
    h.chair('archive-chair', 5.7, 3.55, 's')
    # Stacks of file boxes on the floor.
    for i, (x, z, n) in enumerate(((1.4, 5.2, 3), (9.4, 4.6, 2), (8.0, 6.4, 2))):
        for k in range(n):
            add('room', L.box(f'SM_FileBox{i}{k}', (x - 0.32, k * 0.38, z - 0.25), (x + 0.32, (k + 1) * 0.38, z + 0.25), card, bevel=0.02))
            add('room', L.box(f'SM_FileLabel{i}{k}', (x - 0.12, k * 0.38 + 0.12, z + 0.25), (x + 0.12, k * 0.38 + 0.26, z + 0.26), files[4]))
        h.piece(f'file-boxes-{i}', (x - 0.32, 0, z - 0.25), (x + 0.32, n * 0.38, z + 0.25), 'File boxes', 'Box status: archived. Do not open until never.', '*thud*')
    h.bed(0.8, 3.0, 1.8, 4.6, 'Bed status: under a stack of folders. Somebody sleeps here, between filings.')
    h.sconce(5.0, 2.6)
    h.keep(picture=(5.3, 1.45), stool=(3.2, 4.9), poufs=[(7.2, 5.4), (2.6, 6.4)], printer=(4.0, 6.6))
    h.finish()


# --- house8: the greenhouse ----------------------------------------------------------------------------------------
def house8():
    h = House('house8', 11.0, 8.0, 3.8, ['#1e5a2e', '#246a36', '#1a5028', '#2a7a3e', '#206232'], ('#2a3a1a', '#0a1006'), ('#7a5a3a', '#24160a'),
              ('#3a5a2a', '#c8a040'), seed=28)
    m, add, d = h.m, h.add, h.dome
    leaf = [L.mat_patch(f'MAT_Leaf{i}', p, 10.0, 0.3, reach=0.2) for i, p in enumerate((['#3a6a1a', '#4a7e22', '#2e5a14'], ['#2a5a3a', '#3a7a4a', '#1e4a2a'], ['#6a8a1a', '#7a9a2a', '#5a7a14']))]
    soil = L.mat_patch('MAT_Soil', ['#2a1a10', '#3a2416', '#24160c'], 6.0, 0.3, reach=0.1)
    glowcap = L.mat_emit('MAT_Emissive_Mushroom', '#7aff9a', 2.0)
    # The potting bench along the west of the back wall, pots and a sack of soil on it.
    bz = against(d, 1.8, 4.2, 0.9)
    h.table('potting-bench', 1.8, bz, 4.2, bz + 0.7, 0.9, 'Potting bench', 'Bench status: muddy. Seedlings, labelled in a hurry.', top=m['pale'])
    for i, x in enumerate((2.1, 2.6, 3.1, 3.6)):
        h.pot(f'seed{i}', x, bz + 0.35, 0.11, 0.3, leaf[i % 3], y=0.9, leaves=4, solid=False)
    add('room', L.blob('SM_SoilSack', (3.95, 1.1, bz + 0.35), (0.22, 0.22, 0.2), L.mat_cloth('MAT_Cloth_Sack', '#a08a5a')))
    # Big pots about the floor.
    for i, (x, z, r, hh) in enumerate(((5.0, 1.6, 0.34, 1.3), (6.6, 1.8, 0.3, 1.1), (9.2, 4.9, 0.3, 1.0), (1.4, 5.4, 0.32, 1.2), (6.1, 6.4, 0.24, 0.8))):
        h.pot(f'big{i}', x, z, r, hh, leaf[i % 3], leaves=7)
    # Hanging baskets from the roof, trailing leaves.
    for i, (x, z) in enumerate(((3.0, 4.0), (7.6, 3.6), (5.4, 3.0))):
        add('room', L.beam(f'SM_BasketChain{i}', (x, h.H + 0.3, z), (x, 2.5, z), 0.012, m['iron'], verts=4))
        add('room', L.blob(f'SM_Basket{i}', (x, 2.4, z), (0.25, 0.14, 0.25), L.mat_wood('MAT_Wicker', '#a87a3a', '#4a2a10', planks=20.0)))
        for k in range(6):
            a = k * 1.05
            add('room', L.blob(f'SM_Trail{i}{k}', (x + 0.22 * math.cos(a), 2.2 - 0.1 * (k % 3), z + 0.22 * math.sin(a)), (0.06, 0.22, 0.06), leaf[k % 3]))
    # A crate of glowing mushrooms, lighting the east side green.
    mx_, mz_ = 8.6, 2.6
    add('room', L.box('SM_MushCrate', (mx_ - 0.45, 0, mz_ - 0.35), (mx_ + 0.45, 0.4, mz_ + 0.35), m['pale'], bevel=0.02))
    add('room', L.box('SM_MushSoil', (mx_ - 0.4, 0.38, mz_ - 0.3), (mx_ + 0.4, 0.4, mz_ + 0.3), soil, faces=['top']))
    import random
    rnd = random.Random(8)
    for k in range(9):
        x, z = mx_ + rnd.uniform(-0.32, 0.32), mz_ + rnd.uniform(-0.24, 0.24)
        hh = rnd.uniform(0.1, 0.22)
        add('room', L.cylinder(f'SM_MushStem{k}', (x, 0.4, z), 0.02, hh, m['paper'], verts=6))
        add('room', L.blob(f'SM_MushCap{k}', (x, 0.4 + hh, z), (0.07, 0.04, 0.07), glowcap))
    L.lamp_light('LGT_Mushrooms', (mx_, 0.8, mz_ + 0.5), '#7aff9a', 40.0, 0.4)
    h.S.glow((mx_, 0.5, mz_), '#7aff9a', r=0.7, reflect=False)
    h.piece('mushrooms', (mx_ - 0.45, 0, mz_ - 0.35), (mx_ + 0.45, 0.4, mz_ + 0.35), 'Mushroom crate', 'Mushroom status: glowing. Not for the soup.', '*tok*')
    # The hammock, slung between two posts: the bed.
    for z in (3.9, 5.9):
        add('room', L.box('SM_HammockPost', (9.6, 0, z - 0.06), (9.72, 1.3, z + 0.06), m['dark']))
    pts = []
    for i in range(9):
        t = i / 8
        pts.append((3.9 + 2.0 * t, 0.95 - 0.4 * 4 * t * (1 - t)))
    hammock = L.mat_cloth('MAT_Cloth_Hammock', '#c8a060', '#a06040')
    for (z0, y0), (z1, y1) in zip(pts, pts[1:]):
        add('room', L.quad('SM_Hammock', [(9.25, y0, z0), (9.25, y1, z1), (10.05, y1, z1), (10.05, y0, z0)], hammock))
        add('room', L.quad('SM_HammockUnder', [(10.05, y0 - 0.01, z0), (10.05, y1 - 0.01, z1), (9.25, y1 - 0.01, z1), (9.25, y0 - 0.01, z0)], hammock))
    h.S.solid('bed', (9.2, 0, 4.0), (10.1, 0.62, 5.8), name='Hammock', bounce=True, noise='Push',
              account=[FISH('Hammock status: swaying. Nobody in it.')], hit=[THEM('*fwoomp*')])
    add('room', L.cylinder('SM_WateringCan', (7.4, 0, 5.4), 0.14, 0.26, L.mat_flat('MAT_Tin', '#8aa0a8', 0.2), verts=10))
    add('room', L.beam('SM_CanSpout', (7.5, 0.15, 5.4), (7.75, 0.32, 5.3), 0.02, L.mat_flat('MAT_Tin', '#8aa0a8', 0.2)))
    h.sconce(3.0)
    h.keep(picture=(3.0, 1.65), stool=(5.2, 5.4), poufs=[(3.4, 6.4), (8.4, 6.6)], printer=(6.9, 4.5))
    h.finish()


BUILDERS = {'house1': house1, 'house2': house2, 'house3': house3, 'house4': house4, 'house5': house5, 'house7': house7, 'house8': house8}
for k in WHICH:
    BUILDERS[k]()
