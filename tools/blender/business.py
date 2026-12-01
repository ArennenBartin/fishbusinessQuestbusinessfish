"""The Moon Tower's business floors: fbq-1's hallway, office lobby, offices and supply rooms.

python tools/blender/business.py [hallway|officelobby|office|records|accounts|supply ...] [--preview] [--fast] [--json]
  hallway      the collections hall, from the atrium's west door to the office lobby
  officelobby  the waiting room the offices open off
  office       fbq-1's Office1, the central office: two rows of desks, one of them Fish's
  records      the records desk: a row of desks along the back wall, the clerk at the end
  accounts     the other side office, filing along a wall
  supply       two supply rooms in yellow carpet off a brick vestibule
  --preview / --fast / --json   as in tower.py

Writes public/sets/<room>.glb and src/set/rooms/<room>.json. Brief: docs/business-brief.md;
concepts: references/art/rooms/fbq-collections-hall.png, fbq-waiting-planter.png,
fbq-records-desk.png. The room helpers (shells, ways out, fixtures, baking) are tower.py's.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqlib as L  # noqa: E402  (imports bpy, which bmesh needs first)
import bmesh  # noqa: E402
import fbqkit  # noqa: E402
import tower as TW  # noqa: E402
import towerkit as T  # noqa: E402
from mathutils import Matrix  # noqa: E402

FISH, THEM = TW.FISH, TW.THEM
WHICH = [a for a in sys.argv[1:] if not a.startswith('--')] or ['hallway']
# The hall's walls in the concept: black, with red strokes like flames.
DARK_SWIRL = ['#060408', '#060408', '#7a101c', '#060408', '#b8202c', '#060408', '#060408', '#4a0a14']


# --- Materials ---------------------------------------------------------------------------------
def mat_brick_floor(name, palette=('#5c1218', '#701a22', '#4a0e14', '#7e1e26', '#64161d'), mortar='#0a0406', scale=2.0):
    """The offices' floor in the concepts: small dark red bricks in courses, black between them."""

    def build(n):
        br = n.node('ShaderNodeTexBrick')
        br.offset = 0.5
        br.inputs['Color1'].default_value = (0, 0, 0, 1)
        br.inputs['Color2'].default_value = (1, 1, 1, 1)
        br.inputs['Mortar'].default_value = (0, 0, 0, 1)
        br.inputs['Scale'].default_value = scale
        br.inputs['Mortar Size'].default_value = 0.05
        br.inputs['Brick Width'].default_value = 0.95
        br.inputs['Row Height'].default_value = 0.26
        n.wire(n.warp(1.5, 0.05), br.inputs['Vector'])
        tone = n.node('ShaderNodeSeparateColor')
        n.wire(br.outputs['Color'], tone.inputs['Color'])
        k = len(palette)
        col = n.ramp(tone.outputs['Red'], [(i / k, c) for i, c in enumerate(palette)], constant=True)
        col = n.mix(1.0, col, n.brush(['#ffffff', '#e0d0d0', '#c0aeae'], 7.0, 0.35), 'MULTIPLY')
        col = n.mix(br.outputs['Fac'], col, mortar)
        n.color(col)
        n.emit(col, 0.1)

    return L.material(name, build)


def mats():
    """Each room's own copies (fbqlib.reset() clears the scene between rooms)."""
    return {
        'checker': fbqkit.mat_checker('MAT_Floor_Checker'),
        'swirl': fbqkit.mat_swirl('MAT_Swirl_Dark', palette=DARK_SWIRL, glow=0.2, moss_below=-9.0),
        'spiral': fbqkit.mat_swirl('MAT_Spiral_Yellow', palette=['#f0d020', '#201808', '#f0d020', '#c8a010', '#201808'], scale=0.6, glow=0.5, moss_below=-9.0),
        'brick': mat_brick_floor('MAT_Floor_Brick'),
        'exit': L.mat_emit('MAT_ExitSign', '#18c048', 3.0),
        'exit_white': L.mat_emit('MAT_ExitWhite', '#f0fff0', 4.0),
        'skirting': L.mat_emit('MAT_Skirting', '#f0a0c8', 1.2),
        'eye': L.mat_emit('MAT_EyeWhite', '#f4f0e8', 1.2),
        'iris': L.mat_flat('MAT_EyeIris', '#2a1060', 0.1),
        'leaf': L.mat_flat('MAT_Leaf', '#3ab030', 0.25),
        'canvas': L.mat_patch('MAT_Canvas_Pink', ['#f8e0f0', '#e040b8', '#8a1a9a', '#ffb0e0', '#40104a'], scale=9.0, bristle=0.45, reach=0.05),
    }


# --- Furniture from boxes -----------------------------------------------------------------------
class Thing:
    """A piece of furniture built from boxes and posts in its own frame (x across, y up, z to its
    front), one mesh per material; placed and turned like a kit piece."""

    def __init__(self, name):
        self.name, self.parts = name, {}

    def bm(self, mat):
        key = mat if isinstance(mat, str) else mat.name
        if key not in self.parts:
            self.parts[key] = (mat, bmesh.new())
        return self.parts[key][1]

    def box(self, mat, x0, x1, y0, y1, z0, z1):
        m = Matrix.Translation(((x0 + x1) / 2, -(z0 + z1) / 2, (y0 + y1) / 2)) @ Matrix.Diagonal((x1 - x0, z1 - z0, y1 - y0, 1.0))
        bmesh.ops.create_cube(self.bm(mat), size=1.0, matrix=m)
        return self

    def post(self, mat, x, z, y0, y1, r, seg=8):
        bmesh.ops.create_cone(self.bm(mat), cap_ends=True, segments=seg, radius1=r, radius2=r, depth=y1 - y0,
                              matrix=Matrix.Translation((x, -z, (y0 + y1) / 2)))
        return self

    def place(self, S, group, at, facing=(0.0, 1.0)):
        m = Matrix.Translation(L.B(*at)) @ Matrix.Rotation(T.face_yaw(*facing), 4, 'Z')
        objs = []
        for i, (mat, bm) in enumerate(self.parts.values()):
            b = bm.copy()
            bmesh.ops.transform(b, matrix=m, verts=b.verts)
            bmesh.ops.recalc_face_normals(b, faces=b.faces)
            objs.append(L.mesh_obj(f'SM_{self.name}_{i}', b, T.tmat(mat) if isinstance(mat, str) else mat))
        if group:
            S.add(group, *objs)
        return objs


class MeshyThing:
    """A Meshy prop (fbqkit.meshy_prop) that places like a Thing; `shift` moves it south of the
    point it's placed at (a monitor's keyboard lies in front of it)."""

    def __init__(self, kind, shift=0.0, tint=None):
        self.kind, self.shift, self.tint = kind, shift, tint

    def place(self, S, group, at, facing=(0.0, 1.0)):
        objs = fbqkit.meshy_prop(self.kind, (at[0], at[1], at[2] + self.shift), facing, tint=self.tint)
        if group:
            S.add(group, *objs)
        return objs


def plastic_chair(mat='plastic_pink'):
    # Made with Meshy; the hallway's red ones are the same chair turned toward red.
    return MeshyThing('chair', tint=(22, 1.05, 0.9) if mat == 'chair_red' else None)


def swivel_chair():
    return MeshyThing('swivel')


def monitor():
    return MeshyThing('monitor', shift=0.07)


def laptop():
    t = Thing('Laptop')
    t.box('steel', -0.17, 0.17, 0.0, 0.02, -0.1, 0.12)
    t.box('steel', -0.17, 0.17, 0.02, 0.25, -0.13, -0.1)
    t.box('screen', -0.15, 0.15, 0.04, 0.23, -0.1, -0.095)
    return t


def desk_printer():
    t = Thing('DeskPrinter')
    t.box('porcelain', -0.22, 0.22, 0.0, 0.18, -0.16, 0.16)
    t.box('paper', -0.16, 0.16, 0.18, 0.2, -0.12, 0.1)
    t.box('black', -0.17, 0.17, 0.1, 0.12, 0.16, 0.17)
    return t


def whiteboard():
    t = Thing('Whiteboard')
    t.box('steel', -0.98, 0.98, 1.22, 2.38, 0.0, 0.04)
    t.box('whiteboard', -0.92, 0.92, 1.28, 2.32, 0.04, 0.05)
    for mat, x0, x1, y in (('chair_red', -0.7, -0.1, 2.05), ('cobalt_enamel', -0.6, 0.5, 1.85), ('jade_enamel', 0.1, 0.7, 2.15),
                           ('cobalt_enamel', -0.75, -0.3, 1.6), ('chair_red', 0.2, 0.75, 1.55)):
        t.box(mat, x0, x1, y, y + 0.025, 0.05, 0.055)
    return t


def notice():
    t = Thing('Notice').box('paper', -0.22, 0.22, 2.0, 2.56, 0.0, 0.02)
    for i in range(6):
        t.box('black', -0.16, 0.16 - (i % 3) * 0.05, 2.44 - i * 0.07, 2.455 - i * 0.07, 0.02, 0.025)
    return t


def file_box():
    t = Thing('FileBox').box('cobalt_enamel', -0.34, 0.34, 0.0, 0.36, -0.24, 0.24)
    for i in range(6):
        x = -0.26 + i * 0.1
        t.box('folder', x - 0.035, x + 0.035, 0.2, 0.46 + (i % 2) * 0.03, -0.18, 0.18)
    return t


def keys():
    return Thing('Keys').box('monitor_beige', -0.2, 0.2, 0.0, 0.025, -0.07, 0.07)


movable = TW.movable


def fixture_details(name, line, **extra):
    return {'name': name, 'account': [FISH(line)], 'hit': [THEM('— *thunk*')], **extra}


def worker_desk(S, id, at, on=('monitor',), user='front', chair=True, name=None, account=None, hit=None):
    """An office desk (MoonTower's writing desk, in the concepts' yellow) with its screens facing
    the camera, as in the concept. Its worker stands in front of it, back to the camera, facing the
    screen; user='back' sits behind it facing out (the records clerk). An empty desk gets a swivel
    chair in front of it."""
    x, _, z = at
    extra = {'name': name, 'look': 'desk', 'account': account, 'hit': hit} if name else fixture_details(
        'Desk', 'Desk status: at work.', look='desk')
    if user == 'back':  # The clerk answers when Fish faces the front of the desk.
        extra = {}
    T.piece(S, 'room', 'desk_writing', at, (0.0, 1.0), solid=id, remap={'wood_red': 'desk_yellow'}, **extra)
    for k, what in enumerate(on):
        off = (k - (len(on) - 1) / 2) * 0.42
        p = (x + off, 0.76, z)
        if what == 'keys':  # facing whoever sits behind
            keys().place(S, 'room', (x, 0.76, z - 0.18), (0.0, 1.0))
            continue
        build, kind, shift = {'monitor': (monitor, 'monitor', 0.07), 'laptop': (laptop, 'laptop', 0),
                              'printer': (desk_printer, 'deskPrinter', 0)}[what]
        movable(S, f'{id}-{what}{k}', kind, (p[0], p[1], p[2] + shift), build().place(S, None, p))
    if chair and user == 'front':
        cp = (x, 0, z + 0.75)
        movable(S, f'{id}-chair', 'swivelChair', cp, swivel_chair().place(S, None, cp, (0.0, -1.0)))


def at_desk(at, user='front'):
    """Where a desk's worker stands, and which way they face: in front of it, facing it; or
    behind it, facing out."""
    return ((at[0], 0, at[2] + 0.62), (0.0, -1.0)) if user == 'front' else ((at[0], 0, at[2] - 0.62), (0.0, 1.0))


# --- Shells, doors ------------------------------------------------------------------------------
def room_shell(S, W, D, H, floor, wall, back=None, skirting=None):
    """Floor, and the north, west and east walls: like tower.shell, but with any materials."""
    S.add('room', L.quad('SM_Floor', [(0, 0, D), (W, 0, D), (W, 0, 0), (0, 0, 0)], floor))
    S.add('shell', L.box('SM_Wall_north', (-0.4, 0, -0.4), (W + 0.4, H, 0), back or wall, faces=['south', 'top']))
    S.add('shell', L.box('SM_Wall_west', (-0.4, 0, 0), (0, H, D), wall, faces=['east', 'top']))
    S.add('shell', L.box('SM_Wall_east', (W, 0, 0), (W + 0.4, H, D), wall, faces=['west', 'top']))
    if skirting:
        S.add('shell', L.box('SM_Skirting_n', (0, 0.0, 0), (W, 0.06, 0.03), skirting, faces=['south', 'top']))
        S.add('shell', L.box('SM_Skirting_w', (0, 0.0, 0), (0.03, 0.06, D), skirting, faces=['east', 'top']))
        S.add('shell', L.box('SM_Skirting_e', (W - 0.03, 0.0, 0), (W, 0.06, D), skirting, faces=['west', 'top']))
    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    S.solid('wall-n', (-1, 0, -1), (W + 1, H, 0))
    S.solid('wall-w', (-1, 0, 0), (0, H, D))
    S.solid('wall-e', (W, 0, 0), (W + 1, H, D))
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))


def north_door(S, x, to, label=None):
    """A double door in the north wall onto another room, with its marked way in and out."""
    T.double_door(S, 'room', (x, 0, 0.02), (0.0, 1.0))
    T.piece(S, 'room', 'number_plate_wall', (x, 2.98, 0.02), (0.0, 1.0), scale=1.6)
    S.door((x - 0.65, -0.5, -0.4), (x + 0.65, 2.0, 0.65), to)
    S.entrance(to, (x, 0, 1.6), (0.0, 1.0))


def south_door(S, W, D, to, x=None):
    """The way out on the camera's side, as fbq-1 leaves its offices: down the screen."""
    x = W / 2 if x is None else x
    S.add('room', L.box('SM_Doormat', (x - 0.65, 0, D - 0.9), (x + 0.65, 0.02, D - 0.1), L.mat_flat('MAT_Doormat', '#2a1418'), faces=['top']))
    S.door((x - 0.7, -0.5, D - 0.55), (x + 0.7, 2.0, D + 0.5), to)
    S.entrance(to, (x, 0, D - 1.6), (0.0, -1.0))
    return (x, 0, D - 1.6)


def exit_door(S, M, W, along, to):
    """The waiting room's way out in the concept: a cream door with a little window, under a
    green sign. In the east wall, facing in."""
    t = Thing('ExitDoor')
    t.box('wood_dark', -0.66, 0.66, 0.0, 2.36, -0.04, 0.1)
    t.box('whiteboard', -0.54, 0.54, 0.02, 2.24, 0.1, 0.13)
    t.box('glass_dark', -0.24, 0.24, 1.38, 1.84, 0.13, 0.135)
    t.box('brass', 0.34, 0.44, 1.0, 1.06, 0.13, 0.18)
    t.place(S, 'room', (W, 0, along), (-1.0, 0.0))
    sign = Thing('ExitSign').box(M['exit'], -0.42, 0.42, 2.5, 2.82, 0.0, 0.08)
    sign.box(M['exit_white'], -0.3, -0.18, 2.56, 2.76, 0.08, 0.085).box(M['exit_white'], -0.05, 0.3, 2.64, 2.68, 0.08, 0.085)
    sign.box(M['exit_white'], 0.2, 0.3, 2.6, 2.72, 0.08, 0.085)
    sign.place(S, 'room', (W, 0, along), (-1.0, 0.0))
    S.glow((W - 0.15, 2.66, along), '#30f070', r=0.9, floor=0.0, reflect=False)
    L.lamp_light('LGT_Exit', (W - 0.6, 2.6, along), '#40f080', 40.0, 0.3)
    S.door((W - 1.0, -0.5, along - 0.8), (W - 0.1, 2.0, along + 0.8), to)
    S.entrance(to, (W - 1.6, 0, along), (-1.0, 0.0))


def painting(S, M, at, facing=(0.0, 1.0), w=0.9, h=0.72, y=1.3):
    """A pink framed painting of pink scribbles, as hung all along the concepts' walls."""
    t = Thing('Painting')
    t.box('plastic_pink', -w / 2 - 0.07, w / 2 + 0.07, y - 0.07, y + h + 0.07, 0.0, 0.05)
    t.box(M['canvas'], -w / 2, w / 2, y, y + h, 0.05, 0.062)
    t.place(S, 'shell', at, facing)


def lamp(S, i, at, color='#ffc890', energy=70.0):
    L.lamp_light(f'LGT_Lamp{i}', at, color, energy, 0.25)


def staff(S, id, at, facing, sprite, line):
    """One of the floors' workers (their names and the rest of what they say: src/set/business.ts)."""
    S.npc(id, at, facing, sprite=sprite, talk=[THEM(line)])


def data(key, name, W, D, H, start, distance):
    room = TW.room_data(key, name, W, D, H, start, distance)
    room['bgm'] = 'moon tower'
    return room


# --- The hallway: the collections hall ------------------------------------------------------------
def hallway():
    """fbq-1's hallway from the atrium's west door to the office lobby, as the collections hall:
    orange and blue checkerboard between black walls with red strokes, pink paintings, and a bay in
    the north wall with a clock and three red waiting chairs. Concept: fbq-collections-hall.png."""
    S = L.reset(seed=41)
    M = mats()
    B0, B1, Z0 = 10.6, 15.4, 1.9  # the bay's sides, and how deep it goes back: the hall starts there
    W, D, H = 26.0, Z0 + 6.4, 3.6
    S.add('room', L.quad('SM_Floor', [(0, 0, D), (W, 0, D), (W, 0, Z0), (0, 0, Z0)], M['checker']))
    for name, mn, mx in (('n0', (-0.4, 0, Z0 - 0.4), (B0, H, Z0)), ('n1', (B1, 0, Z0 - 0.4), (W + 0.4, H, Z0))):
        S.add('shell', L.box(f'SM_Wall_{name}', mn, mx, M['swirl'], faces=['south', 'top']))
    S.add('shell', L.box('SM_Wall_west', (-0.4, 0, Z0), (0, H, D), M['swirl'], faces=['east', 'top']))
    S.add('shell', L.box('SM_Wall_east', (W, 0, Z0), (W + 0.4, H, D), M['swirl'], faces=['west', 'top']))
    # The bay: a step up onto more checkerboard, its own walls, a clock, the chairs.
    S.add('shell', L.box('SM_BayBack', (B0 - 0.4, 0, -0.4), (B1 + 0.4, H + 0.8, 0), M['swirl'], faces=['south', 'top']))
    S.add('shell', L.box('SM_BayW', (B0 - 0.4, 0, 0), (B0, H + 0.8, Z0), M['swirl'], faces=['east', 'top', 'south']))
    S.add('shell', L.box('SM_BayE', (B1, 0, 0), (B1 + 0.4, H + 0.8, Z0), M['swirl'], faces=['west', 'top', 'south']))
    S.add('room', L.box('SM_BayStep', (B0, 0, 0), (B1, 0.2, Z0), M['checker'], faces=['top', 'south']))
    T.piece(S, 'shell', 'wall_clock', ((B0 + B1) / 2, 3.05, 0.02), (0.0, 1.0), scale=0.9)
    for i, x in enumerate((12.0, 13.0, 14.0)):
        at = (x, 0.2, 0.5)
        movable(S, f'hallway:bay-chair:{i}', 'chair', at, plastic_chair('chair_red').place(S, None, at))
    lamp(S, 0, ((B0 + B1) / 2, 2.6, 1.0), '#ffd8a0', 90.0)
    S.glow(((B0 + B1) / 2, 3.05, 0.2), '#ffe0b0', r=0.9, floor=0.2, reflect=False)
    S.solid('bay-step', (B0, 0, 0), (B1, 0.2, Z0))
    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    S.solid('wall-n0', (-1, 0, -1), (B0, H, Z0))
    S.solid('wall-n1', (B1, 0, -1), (W + 1, H, Z0))
    S.solid('bay-back', (B0 - 1, 0, -1), (B1 + 1, H, 0))
    S.solid('wall-w', (-1, 0, Z0), (0, H, D))
    S.solid('wall-e', (W, 0, Z0), (W + 1, H, D))
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))
    # Pink paintings all along, and lamps between them.
    for i, x in enumerate((2.6, 6.4, 18.8, 22.6)):
        painting(S, M, (x, 0, Z0 + 0.02))
        lamp(S, i + 1, (x + 1.9, 2.5, Z0 + 0.7))
        T.sconce(S, 'room', (x + 1.9, 2.4, Z0 + 0.02), (0.0, 1.0))
        S.glow((x + 1.9, 2.3, Z0 + 0.3), '#c8f090', r=0.7, floor=0.0, reflect=False)
    # A chair knocked over, a bin, the cyan mat.
    at = (7.85, 0.23 - 0.92 / 2, Z0 + 4.4)
    movable(S, 'hallway:fallen-chair', 'chair', at, plastic_chair('chair_red').place(S, None, at),
            rotation={'x': 0, 'y': 0, 'z': math.sqrt(0.5), 'w': math.sqrt(0.5)})
    S.add('room', L.box('SM_CyanMat', (9.4, 0, Z0 + 4.5), (10.6, 0.02, Z0 + 5.2), T.tmat('mat_cyan'), faces=['top']))
    S.prop('hallway:bin:0', 'bin', (16.2, 0, Z0 + 0.6))
    TW.way_out(S, 'west', W, Z0 + 3.4, to='officelobby')
    start = TW.way_out(S, 'east', W, Z0 + 3.4, to='lobby')
    staff(S, 'hallway:waiting', (13.0, 0.2, 1.15), (0.0, 1.0), 'workerCream', "I'm next. I've been next since the clock said this.")
    TW.fill(S, W, D, color='#ffb890', energy=170.0, y=4.0)
    L.lamp_light('LGT_CheckerFill', (W / 2, 3, D * .75), '#ff7ac0', 80, 1.2)
    TW.finish('hallway', S, data('hallway', 'The hallway', W, D, H, start, 15), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, D / 2))


# --- The office lobby: the waiting room -----------------------------------------------------------
def officelobby():
    """fbq-1's office lobby as the waiting room: a red carpet bordered in checkerboard, two rows of
    pink plastic chairs, potted trees, the planter with an eye, and the doors: the three offices to
    the north, the supply rooms to the west, the hallway under the exit sign. Concept:
    fbq-waiting-planter.png; fbq-1's OfficeLobby for its doors and potted trees."""
    S = L.reset(seed=42)
    M = mats()
    W, D, H = 20.0, 14.0, 4.0
    room_shell(S, W, D, H, M['checker'], M['swirl'])
    S.add('room', L.quad('SM_Carpet', [(1.6, 0.01, D - 1.6), (W - 1.6, 0.01, D - 1.6), (W - 1.6, 0.01, 1.6), (1.6, 0.01, 1.6)], T.tmat('carpet_red')))
    for x, to in ((4.0, 'records'), (10.0, 'office'), (16.0, 'accounts')):
        north_door(S, x, to)
    TW.way_out(S, 'west', W, 7.0, to='supply')
    exit_door(S, M, W, 11.0, 'hallway')
    # Two rows of chairs facing the camera, a gap down the middle.
    k = 0
    for z in (6.0, 8.3):
        for x0 in (4.6, 12.0):
            for j in range(5):
                at = (x0 + j * 0.9, 0, z)
                movable(S, f'officelobby:chair:{k}', 'chair', at, plastic_chair().place(S, None, at))
                k += 1
    # Pink paintings between the doors, fbq-1's yellow spiral on the west wall.
    for x in (7.0, 13.0):
        painting(S, M, (x, 0, 0.02))
    S.add('shell', L.box('SM_SpiralFrame', (0.0, 1.1, 2.6), (0.06, 2.3, 4.0), T.tmat('brass'), faces=['east']))
    S.add('shell', L.box('SM_Spiral', (0.06, 1.2, 2.7), (0.07, 2.2, 3.9), M['spiral'], faces=['east']))
    # Potted trees round the carpet, and the planter with the eye.
    for i, (x, z) in enumerate(((2.3, 2.4), (W - 2.3, 2.4), (2.3, D - 2.4), (W - 3.4, D - 1.4), (7.0, 1.2), (13.0, 1.2))):
        S.prop(f'officelobby:tree:{i}', 'tree', (x, 0, z))
    pot = (14.2, 0, 10.6)
    S.add('room', L.cylinder('SM_PlanterPot', pot, 0.34, 0.5, T.tmat('wallpaper_plum'), verts=16))
    S.add('room', L.blob('SM_PlanterEye', (pot[0], 0.27, pot[2] + 0.31), (0.24, 0.17, 0.06), M['eye'], seg=14, rings=8))
    S.add('room', L.blob('SM_PlanterIris', (pot[0], 0.27, pot[2] + 0.36), (0.1, 0.1, 0.025), M['iris'], seg=10, rings=6))
    for s in (-1, 1):
        S.add('room', L.blob(f'SM_PlanterLeaf{s}', (pot[0] + s * 0.14, 0.72, pot[2]), (0.16, 0.05, 0.09), M['leaf'], seg=10, rings=6))
    S.add('room', L.beam('SM_PlanterStem', (pot[0], 0.5, pot[2]), (pot[0], 0.7, pot[2]), 0.02, M['leaf'], verts=5))
    TW.fixture(S, 'officelobby:planter', (pot[0] - 0.34, 0, pot[2] - 0.34), (pot[0] + 0.34, 0.5, pot[2] + 0.34), 'Planter',
               [FISH('Plant status: watching.'), FISH('It blinks when I write.')], hit=[THEM('— The eye shuts. It opens again when you stop.')])
    for i, x in enumerate((4.0, 10.0, 16.0)):
        lamp(S, i, (x, 3.2, 1.0))
        S.glow((x, 3.3, 0.2), '#ffd8a0', r=0.8, floor=0.0, reflect=False)
    staff(S, 'officelobby:ticket', (6.4, 0, 7.15), (0.0, 1.0), 'workerCream', 'My number was called. Not out loud. I just know.')
    staff(S, 'officelobby:early', (16.9, 0, 9.4), (-1.0, 0.0), 'workerLilac', "I came in early to be early. Now I'm early for tomorrow.")
    TW.fill(S, W, D, color='#ffa890', energy=260.0, y=5.0)
    L.lamp_light('LGT_CheckerFill', (W / 2, 3, D * .75), '#ff7ac0', 80, 1.2)
    TW.finish('officelobby', S, data('officelobby', 'The office lobby', W, D, H, (W - 1.6, 0, 11.0), 17), {'shell': 2048, 'room': 2048},
              target=(W / 2, 0.6, D / 2))


# --- The offices ---------------------------------------------------------------------------------
def office_room(key, name, W, desks, seed, extra=None):
    """An office in the records desk's colours: dark wall, brick floor, yellow desks with CRTs.
    desks: (x, z, what's on it, who's there or None, a fixture's name and lines or None)."""
    S = L.reset(seed=seed)
    M = mats()
    D, H = 10.0, 3.4
    room_shell(S, W, D, H, M['brick'], T.tmat('office_wall'), skirting=M['skirting'])
    for i, (x, z, on, who, fix) in enumerate(desks):
        at = (x, 0, z)
        user = who[3] if who and len(who) > 3 else 'front'
        worker_desk(S, f'{key}-desk-{i}', at, on, user, chair=who is None, **(fix or {}))
        if who:
            spot, facing = at_desk(at, user)
            staff(S, who[0], spot, facing, who[1], who[2])
    if extra:
        extra(S, M, W, D, H)
    start = south_door(S, W, D, 'officelobby')
    for i in range(3):
        lamp(S, i, (W * (i + 1) / 4, 2.9, 3.4), '#fff0d0', 80.0)
    TW.fill(S, W, D, color='#ffc0a0', energy=200.0, y=4.0)
    TW.finish(key, S, data(key, name, W, D, H, start, 15), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, D / 2))


DESK = 'Your desk', [FISH('Desk status: mine.'), FISH('In-tray: empty. For now.')], [THEM('— *thud*. The chair spins round once on its own.')]


def office():
    """fbq-1's Office1, the central office: two rows of three desks, a bookcase of cubbies, the
    whiteboard, plants and a printer. Fish's desk is the middle of the front row."""
    def dress(S, M, W, D, H):
        T.piece(S, 'room', 'cubby_wall', (4.4, 0, 0.22), (0.0, 1.0), solid='cubbies',
                **fixture_details('Cubbies', 'Cubbies status: full.'))
        whiteboard().place(S, 'shell', (8.8, 0, 0.02), (0.0, 1.0))
        notice().place(S, 'shell', (11.4, 0, 0.02), (0.0, 1.0))
        S.prop('office:tree:0', 'tree', (13.2, 0, 0.7))
        S.prop('office:plant:0', 'plant', (0.7, 0, 0.7))
        S.prop('office:printer:0', 'printer', (13.0, 0, 5.4), form='MED-5')
        S.prop('office:bin:0', 'bin', (4.4, 0, 6.6))
        # The manager, in his crescent-moon chair behind the top middle desk, facing his office
        # (fbq-1 seats him there). His briefing is triggered from Fish's desk (src/set/cases.ts).
        S.npc('office:manager', (6.6, 0, 1.38), (0.0, 1.0), sprite='manager', talk=[THEM('What are you doing here? Go! Begone!')])
        S.npc('office:guy', (4.1, 0, 4.45), (0, 1), sprite='guy',
              talk=[THEM('A great day to be human! :)'), FISH('Yeah, man.')])

    name, account, hit = DESK
    office_room('office', 'The central office', 14.0, [
        (2.2, 2.0, ('monitor',), ('office:typist', 'worker', "The screen says I'm doing well. It doesn't say at what."), None),
        (6.6, 2.0, ('monitor',), None, None),
        (11.0, 2.0, ('monitor',), ('office:window', 'workerCream', 'There used to be a window here. I still look out of it.'), None),
        (2.2, 5.6, ('monitor',), None, fixture_details("Guy's desk", 'Desk status: clocked in.')),
        (6.6, 5.6, ('laptop',), None, {'name': name, 'account': account, 'hit': hit}),
        (11.0, 5.6, ('monitor',), ('office:plants', 'workerCoral', 'I water them. They water me back. It\'s a system.'), None),
    ], 43, dress)


def records():
    """The records desk: seven desks in a row along the back wall, bins between, a painting and a
    notice above, a file box on the floor, and at the end the clerk typing beside his printer, its
    paper running off the desk and down the floor. Concept: fbq-records-desk.png."""
    W = 16.0

    def dress(S, M, W, D, H):
        for i, x in enumerate((2.5, 4.7, 6.9, 11.3, 13.5)):
            S.prop(f'records:bin:{i}', 'bin', (x, 0, 2.5))
        painting(S, M, (5.0, 0, 0.02), w=1.7, h=0.85, y=1.75)
        notice().place(S, 'shell', (9.0, 0, 0.02), (0.0, 1.0))
        T.piece(S, 'room', 'flip_clock', (8.0, 0.76, 1.95), (0.0, 1.0))
        at = (9.4, 0, 7.4)
        movable(S, 'records:filebox', 'fileBox', at, file_box().place(S, None, at))
        # He's behind his desk: across it, he answers (as the bartender does across his counter).
        TW.voice_spot(S, 'records:desk', (13.9, 0, 1.5), (15.3, 1.3, 2.4), of='records:clerk',
                      talk=[THEM("Name. Floor. Reason for existing. Speak slowly, I'm typing it.")])
        # The clerk's printer, its paper running off the desk and down the floor.
        rng = __import__('random').Random(5)
        for i in range(14):
            z = 2.35 + i * 0.34
            x = 15.1 + 0.08 * math.sin(i * 1.3)
            S.add('room', L.box(f'SM_Paper{i}', (x - 0.16, 0.0, z - 0.12), (x + 0.16, 0.006 + rng.random() * 0.004, z + 0.12), T.tmat('paper'), faces=['top']))

    office_room('records', 'The records office', W, [
        (1.4, 1.95, ('monitor',), None, None),
        (3.6, 1.95, ('monitor',), ('records:filing', 'workerLilac', "Everything's filed under F. F for filed."), None),
        (5.8, 1.95, ('monitor',), None, None),
        (8.0, 1.95, (), None, None),
        (10.2, 1.95, ('monitor',), ('records:copies', 'worker', 'I make copies of the copies. The originals are resting.'), None),
        (12.4, 1.95, ('monitor',), None, None),
        (14.6, 1.95, ('printer', 'keys'), ('records:clerk', 'clerk', "Name. Floor. Reason for existing. Speak slowly, I'm typing it.", 'back'), None),
    ], 44, dress)


def accounts():
    """The other side office, in the central office's pattern, with filing cubbies along the west
    wall and a coat rack by the door."""
    def dress(S, M, W, D, H):
        for i, z in enumerate((2.2, 4.0, 5.8)):
            T.piece(S, 'room', 'cubby_wall', (0.22, 0, z), (1.0, 0.0), solid=f'cubbies-{i}',
                    **fixture_details('Cubbies', 'Cubbies status: full.'))
        T.piece(S, 'room', 'coat_rack', (12.4, 0, 8.6), (0.0, 1.0), solid='coat-rack',
                **fixture_details('Coat rack', 'Coat rack status: waiting for coats.'))
        whiteboard().place(S, 'shell', (7.0, 0, 0.02), (0.0, 1.0))
        S.prop('accounts:tree:0', 'tree', (13.3, 0, 0.7))
        S.prop('accounts:printer:0', 'printer', (2.0, 0, 8.2), form='DEF-a2')
        S.prop('accounts:bin:0', 'bin', (9.4, 0, 6.6))

    office_room('accounts', 'The accounts office', 14.0, [
        (3.6, 2.0, ('monitor',), ('accounts:sums', 'workerCoral', "It comes to the same number every time. That's what worries me."), None),
        (7.0, 2.0, ('monitor',), None, None),
        (10.4, 2.0, ('monitor', 'printer'), None, None),
        (5.3, 5.6, ('monitor',), None, None),
        (8.7, 5.6, ('monitor',), ('accounts:stamp', 'workerCream', "Approved. Approved. Approved. Sorry, it's a habit."), None),
    ], 45, dress)


# --- The supply rooms ------------------------------------------------------------------------------
def supply():
    """Two supply rooms in yellow carpet off a brick vestibule (fbq-1's tower supply rooms, its
    screenshot 23): shelving, purple cushions, a cot, a television, lamps, a printer in each."""
    S = L.reset(seed=46)
    M = mats()
    W, D, H = 16.0, 10.0, 3.2
    room_shell(S, W, D, H, M['brick'], T.tmat('office_wall'), skirting=M['skirting'])
    RZ = 5.6  # where the rooms end and the vestibule begins
    rooms = ((0.0, 7.2, 3.6), (8.8, W, 12.4))  # x0, x1, doorway
    for i, (x0, x1, dx) in enumerate(rooms):
        S.add('room', L.quad(f'SM_Carpet{i}', [(x0, 0.01, RZ), (x1, 0.01, RZ), (x1, 0.01, 0), (x0, 0.01, 0)], T.tmat('carpet_yellow')))
        # A low wall along the vestibule, with a doorway: low, so the camera sees in.
        for a, b in ((x0, dx - 0.7), (dx + 0.7, x1)):
            S.add('room', L.box(f'SM_Partition{i}{a}', (a, 0, RZ), (b, 1.1, RZ + 0.2), T.tmat('office_wall'), faces=['south', 'top', 'east', 'west']))
            S.solid(f'partition-{i}-{int(a)}', (a, 0, RZ), (b, 1.1, RZ + 0.2))
    # Between them, a wall as low as the others: from the camera both rooms show.
    S.add('room', L.box('SM_Divider', (7.2, 0, 0), (8.8, 1.1, RZ + 0.2), T.tmat('office_wall'), faces=['south', 'east', 'west', 'top']))
    S.solid('divider', (7.2, 0, 0), (8.8, 1.1, RZ + 0.2))
    # What's kept in them.
    for i, (x0, x1, dx) in enumerate(rooms):
        T.piece(S, 'room', 'shelf_pipe_2m', (x0 + 1.4, 0, 0.36), (0.0, 1.0), solid=f'shelf-{i}',
                **fixture_details('Supply shelf', 'Shelf status: supplies.'))
        S.prop(f'supply:printer:{i}', 'printer', (x1 - 1.0, 0, 0.8), form=('MED-5', 'DEF-a2')[i])
        S.prop(f'supply:pouf:{i}0', 'pouf', (x0 + 2.2, 0, 3.2))
        S.prop(f'supply:pouf:{i}1', 'pouf', (x0 + 4.6, 0, 3.6))
        S.prop(f'supply:lamp:{i}', 'lamp', (x0 + 3.4, 0, 2.6))
        painting(S, M, (x0 + 3.6, 0, 0.02), w=0.7, h=0.56)
        lamp(S, i, (x0 + 3.6, 2.6, 2.6), '#ffe6a0', 90.0)
    T.piece(S, 'room', 'cot', (0.62, 0, 3.2), (1.0, 0.0), solid='cot',
            **fixture_details('Cot', 'Cot status: ready for a break.'))
    T.piece(S, 'room', 'cabinet_tv', (W - 0.5, 0, 3.4), (-1.0, 0.0), solid='tv-cabinet',
            **fixture_details('TV cabinet', 'Cabinet status: holding something up.'))
    movable(S, 'supply:tv', 'television', (W - 0.47, 0.82, 3.4),
            T.piece(S, None, 'crt_tv', (W - 0.5, 0.82, 3.4), (-1.0, 0.0)))
    at = (10.6, 0, 4.6)
    movable(S, 'supply:trunk', 'trunk', at, T.piece(S, None, 'trunk_luggage', at))
    start = TW.way_out(S, 'east', W, 7.8, to='officelobby')
    staff(S, 'supply:toner', (13.6, 0, 2.4), (-1.0, 0.0), 'workerLilac', "They sent me for toner. I've been sent for a while.")
    lamp(S, 2, (W / 2, 2.6, 7.8), '#ffd0a0', 90.0)
    TW.fill(S, W, D, color='#ffc890', energy=200.0, y=4.0)
    TW.finish('supply', S, data('supply', 'The supply rooms', W, D, H, start, 15), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, D / 2))


for key, build in (('hallway', hallway), ('officelobby', officelobby), ('office', office), ('records', records),
                   ('accounts', accounts), ('supply', supply)):
    if key in WHICH:
        build()
