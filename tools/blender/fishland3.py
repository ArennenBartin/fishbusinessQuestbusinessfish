"""Fishland 3, remodelled: the canal path under the hill.

python tools/blender/fishland3.py [--preview] [--fast] [--plan] [--json]

A path runs along the top of a canal wall painted in swirls, from the way back to the canals
(east) to a rocky bluff at the west end, where a footbridge crosses the river to the way on to
Fishland 4. North of the path the hill climbs in rock ledges to a house at the top; there is no
path up, only the ledges (and the Form on top for whoever climbs them). The big face from the
original is carved into the hillside: it hums, and once it is on record it opens. Past the
edges the river runs on east and west, the hill goes up, and the far bank has its own lights.
Concept: references/art/commute/swirl-wall-canal-path.png.
Writes public/sets/fishland3.glb and src/set/rooms/fishland3.json.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqkit  # noqa: E402
import bpy  # noqa: E402
import fbqlib as L  # noqa: E402
from street_materials import StreetMaterials  # noqa: E402

PREVIEW = '--preview' in sys.argv
FAST = '--fast' in sys.argv
PLAN = '--plan' in sys.argv
JSON_ONLY = '--json' in sys.argv
FISH, THEM = fbqkit.FISH, fbqkit.THEM
W, D = 36, 22
BED, WATER = -1.9, -1.6

S = L.reset(seed=5, fade=(0, 0, W, D, 15.0))
# The canal wall faces the camera, away from the lamps, so it carries its own glow; moss at the water.
K = fbqkit.Kit(S, swirl_glow=0.8, swirl_moss=-1.45, W=W, D=D)
K.stones = True  # The walls, copings and steps laid from the Meshy stone pieces (fbqkit, tools/blender/meshy/).
paint = StreetMaterials(K, 'fishland3', PREVIEW)
m = K.m
add = S.add
P_, box = L.Polygon, lambda x0, z0, x1, z1: L.Polygon([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])  # noqa: E731
path_mat = paint.material('path')
dash = paint.material('dash')
rockface = paint.material('rockface')
hill_top = paint.material('heath')
hill_grass = paint.material('rushes')
far = box(-18, -20, W + 18, D + 12)


# --- The canal wall's line, and the river south of it -------------------------------------------------------
def edge_z(x):
    """Where the swirl wall's top front runs: a gentle curve along the river."""
    return 14.5 + 0.3 * math.sin(x * 0.17 + 0.6)


xs = [-18 + i * 0.5 for i in range(int((W + 36) / 0.5) + 1)]
north_of_river = P_([(-18, -20), (W + 18, -20)] + [(x, edge_z(x)) for x in reversed(xs)])
south_bank = L.unary_union([box(-18, 20.2, 6.3, D + 12), box(6.3, 27.0, W + 18, D + 12)])
river = far.difference(north_of_river).difference(south_bank)
coping = north_of_river.difference(north_of_river.buffer(-0.34, join_style='mitre'))
coping = coping.intersection(box(-18, 13.0, W + 18, 16.0))


# --- The hill: ragged rock ledges, edge to edge -------------------------------------------------------------
def ragged(x0, x1, zf, depth, seed, step=0.6):
    """A ledge's front edge, wandering up to `depth` back from zf."""
    n = max(2, int((x1 - x0) / step))
    return [(x0 + (x1 - x0) * i / n, zf - depth * (0.5 + 0.3 * math.sin((x0 + (x1 - x0) * i / n) * 0.9 + seed) + 0.2 * math.sin((x0 + (x1 - x0) * i / n) * 2.3 + seed * 2)))
            for i in range(n + 1)]


CX, CZ, CA, CB, CH = 19.3, -0.4, 7.4, 4.4, 2.4


def top_z(x):
    u = (x - CX) / CA
    return CZ + CB * math.sqrt(max(0.0, 1 - u * u))


front_a = ragged(-18, W + 18, 11.5, 0.5, 1.0)
front_b = ragged(-18, W + 18, 7.0, 0.5, 2.5)
ledge_a = P_([(-18, -20), (W + 18, -20)] + front_a[::-1])
ledge_b = P_([(-18, -20), (W + 18, -20)] + front_b[::-1])
arc = [(CX + CA * math.cos(t), top_z(CX + CA * math.cos(t)) - 0.15 * math.sin(5 * t)) for t in [math.pi * i / 40 for i in range(41)]]
crown = P_(arc + [(CX - CA, -20), (CX + CA, -20)][::-1]).buffer(0)
hill_far = P_([(-18, -20), (W + 18, -20), (W + 18, -6.0), (CX + 4, -5.4), (CX - 6, -6.4), (-18, -5.8)])
# The bluff at the west end: the hill comes down to the river, and the path turns over the bridge.
bluff = P_([(-18, 9.0), (0.4, 9.4), (0.9, 11.6), (0.7, 13.6), (0.3, 14.4), (-18, 15.0)])

FX, FZ = 15.6, 10.6  # The big face, carved into the foot of the hill.
FACE = (6.5, 2.75, 3.0)  # The face's rock: across, up, into the hill (made with Meshy, fbqkit.meshy_prop).
face_box = box(FX - FACE[0] / 2 + 0.2, FZ + 0.85 - FACE[2], FX + FACE[0] / 2 - 0.2, FZ + 0.85)
# Cut through the entire wavy front of the terrace. A footprint-only cut leaves
# a thin strip of retaining wall standing across the right cheek.
face_cut = box(face_box.bounds[0], face_box.bounds[1], face_box.bounds[2], 16.0)
ledge_a = ledge_a.difference(face_cut)
path = box(-18, 10.9, W + 18, 16.0).intersection(north_of_river).difference(coping).difference(ledge_a).difference(bluff).difference(face_box.buffer(0.02))
bridge_a, bridge_b = (2.75, 14.0), (2.75, 20.5)

# --- Build the ground --------------------------------------------------------------------------------------------
K.road('path', path, 0.0, mat=path_mat, open_to=L.unary_union([coping, river, L.LineString([bridge_a, bridge_b]).buffer(1.3, cap_style='flat')]))
for x in range(4, W + 14, 3):
    z = (edge_z(x) - 0.34 + 11.5) / 2 + 0.2
    if 0.8 < x < W - 0.5 or x > W:
        g = 'ground' if x < W else 'beyond'
        add(g, L.quad('SM_Env_Dash', [(x, 0.012, z + 0.12), (x + 0.9, 0.012, z + 0.12), (x + 0.9, 0.012, z - 0.12), (x, 0.012, z - 0.12)], dash))
K.area('SM_Env_Coping', coping, m['stone_light'], 0.1)
K.faces('SM_Env_CopingFace', north_of_river, 0.0, 0.1, m['stone_light'])
K.faces('SM_Env_SwirlWall', north_of_river, BED - 0.3, 0.0, m['swirl'])
K.water('river', river, WATER)
K.area('SM_Env_RiverBed', river, m['stone'], BED)
K.terrace_area('a', ledge_a.difference(ledge_b).difference(bluff), 0.8, top=hill_top, face=rockface, coping=False)
K.terrace_area('b', ledge_b.difference(crown).difference(hill_far), 1.6, top=hill_top, face=rockface, coping=False)
K.terrace_area('c', crown.difference(hill_far), CH, top=hill_top, face=rockface, coping=False)
K.terrace_area('far', hill_far, CH + 1.2, top=hill_top, face=rockface, coping=False, solid=False)
K.terrace_area('bluff', bluff, 2.0, top=hill_top, face=rockface, coping=False)
K.terrace_area('south-bank', south_bank, 0.0, top=m['yard'], face=m['blocks'], base=BED - 0.3, coping=True)
S.solid('bed', (-1, BED - 1, 13.0), (W + 1, BED, D + 1))
# The ground's solid follows the wall's curve exactly: nothing to stand on past its edge.
S.prism('ground', north_of_river.intersection(box(-1.0, -1.0, W + 1.0, D + 1.0)), -1.2, 0.0)
S.prism('coping', coping.intersection(box(-1.0, -1.0, W + 1.0, D + 1.0)), 0.0, 0.1)
K.edges(W, D)

# --- The footbridge over the river, and the landing on the far bank -----------------------------------------------
deck = K.bridge('foot', bridge_a, bridge_b, 2.5, y=0.1, mat=m['timber'])
K.pave('the landing', box(0.6, 20.2, 5.2, D + 0.5), 0.0)
K.pave('the lane to Fishland 4', box(0.8, 20.6, 4.2, D + 6), 0.0)
S.door((0.8, -1, D - 0.55), (4.2, 2, D + 0.5), 'fishland4')
S.entrance('fishland4', (2.5, 0, 20.9), (0, -1))
K.lamp(5.4, 20.9, side=1)
K.lamp(4.3, edge_z(4.3) - 0.17, side=-1, y=0.1)
# The east end: back to the canals.
S.door((W - 0.55, -1, 11.0), (W + 0.5, 2, 14.6), 'fishland2')
S.entrance('fishland2', (W - 1.5, 0, 12.9), (-1, 0))

# --- Stairs down the canal wall, along its face, for whoever ends up in the water ----------------------------------
pale = paint.material('pale_stone')
for i, x0 in enumerate((27.6, 6.4)):
    zf = edge_z(x0 + 1.6) + 0.55
    K.flight(f'canal{i}', (x0, zf), (x0 + 3.2, zf), 1.0, WATER, 0.0, mat=pale)
    add('dressing', L.box(f'SM_Env_StairLanding{i}', (x0 + 3.2, BED, zf - 0.5), (x0 + 4.0, 0.0, zf + 0.5), pale, faces=['top', 'south', 'east'], bevel=0.03))
    S.solid(f'stair-landing-{i}', (x0 + 3.2, BED, zf - 0.5), (x0 + 4.0, 0.0, zf + 0.5))
    K.pave(f'the top of the canal stair {i}', box(x0 + 3.2, edge_z(x0 + 3.6) - 0.5, x0 + 4.0, zf + 0.5), 0.0)

# --- The hill: boulders, grass, the house on top, the Form ----------------------------------------------------------
for i, x in enumerate([3.5, 9.0, 13.0, 25.5, 29.5, 34.0]):
    K.rock(f'b{i}', x, 7.0 + 0.35, 0.5 - 0.06 * (i % 3), y=0.8)
for i, x in enumerate([1.5, 6.5, 30.0, 33.5]):
    K.rock(f'c{i}', x, 3.4, 0.45, y=1.6)
for i, x in enumerate([12.6, 26.3]):
    K.rock(f'd{i}', x, top_z(x) + 0.45, 0.45, y=1.6)
K.tufts('a', 1.5, 7.6, W, 10.4, 0.8, 44, hill_grass)
K.tufts('b', 1.0, 0.6, W, 6.4, 1.6, 36, hill_grass)
K.tufts('c', CX - 5, 0.2, CX + 5, 2.6, CH, 10, hill_grass)
K.tufts('bluff', -2.0, 10.0, 0.4, 13.6, 2.0, 6, hill_grass)
K.house('fl3-hill', 19.6, 1.5, m['blue'], 2.0, 1.5, 2.6, turn=6, y=CH, locked=[FISH('Door status: shut. A long way up to knock.')], model=fbqkit.HOUSE, tint=fbqkit.shade('blue', 2))
K.clothesline(23.0, 1.4, 25.0, 1.3, ['cloth_white', 'cloth_pink'], y=CH)
brow = [(x, top_z(x) - 0.35) for x in (12.6, 13.6, 14.6, 15.6)]
for (ax, az), (bx, bz) in zip(brow, brow[1:]):
    K.fence(ax, az, bx, bz, y=CH)
S.pickup('hill-form', 'DEF-a2', (15.0, CH + 0.45, 1.6))
# Past the north edge: the hill goes on up, with its own fence and a house.
K.fence(-6.0, -6.6, 8.0, -6.6, y=CH + 1.2)
K.house('far-hill-0', 4.0, -9.0, m['pink'], 2.0, 1.6, 2.6, turn=-6, y=CH + 1.2, beyond=True, stitched=True, model=fbqkit.HOUSE, tint=fbqkit.shade('pink', 2))
K.house('far-hill-1', 29.0, -8.6, m['blue'], 2.0, 1.6, 2.6, turn=8, y=CH + 1.2, beyond=True, model=fbqkit.HOUSE, tint=fbqkit.shade('blue', 0))

# --- The big face: carved into the hillside, humming ------------------------------------------------------------------
# A landmark made with Meshy from the concept: a staring stone face in a mossy outcrop, its open
# mouth the way into the chamber behind (faceroom), its front where the path runs.
# The low shale arch faces the canal, with its open mouth centred on the interaction.
face = fbqkit.meshy_prop('face', (FX, -0.05, FZ + 0.85 - FACE[2] / 2), size=FACE, name='SM_Face')[0]
add('dressing', face)
# This side of the hill faces away from the moon: a warm lamp in front picks the carving out, and
# its eyes glow a little, as the old face's did.
lamp = bpy.data.objects.new('LGT_Face', bpy.data.lights.new('LGT_Face', 'POINT'))
lamp.data.energy, lamp.data.color, lamp.data.shadow_soft_size = 260.0, L.hexc('#ffd6a0')[:3], 0.8
lamp.location = L.B(FX, 2.6, FZ + 3.2)
bpy.context.scene.collection.objects.link(lamp)
for ex in (-1.25, 1.2):
    S.glow((FX + ex, 1.75, FZ + 0.7), '#7ad8ff', r=0.35, floor=0.0, reflect=False)
pts = [tuple(round(c, 3) for c in (v.co.x, v.co.z, -v.co.y)) for v in face.data.vertices]
S.hull('face', [(x, max(0.0, y), z) for x, y, z in pts[::max(1, len(pts) // 240)]])
K.block('the face', face_box, 0.0, FACE[1])
S.spots.append({'id': 'fishland3:4', 'box': {'min': {'x': FX - 1.6, 'y': 0, 'z': FZ - 0.6}, 'max': {'x': FX + 1.6, 'y': 2.4, 'z': FZ + 0.85}},
                'opensTo': 'faceroom'})  # Once on record, the face opens onto a chamber in the hill.
S.entrance('faceroom', (FX, 0, FZ + 1.9), (0, 1))

# --- Lamps along the path, posts and rocks in the water, a few crates ---------------------------------------------------
for x in (8.0, 13.0, 21.0, 27.0, 33.0):  # Along the wall's edge, one by the face so it's lit.
    K.lamp(x, edge_z(x) - 0.17, side=1, y=0.1)
for i, (x, z, to) in enumerate([(9.0, 17.5, (11.6, 18.2)), (11.6, 18.2, None), (24.0, 19.5, (26.0, 19.0)), (26.0, 19.0, None)]):
    K.mooring(x, z, y=WATER, rope_to=to)
for i, (x, z) in enumerate([(14.0, 18.6), (19.0, 20.4), (31.5, 17.6), (-4.0, 18.0)]):
    K.rock(f'w{i}', x, z, 0.5, y=WATER - 0.2)
K.boat('river', 17.0, 16.6, WATER + 0.44, turn=-8)
K.crates('ledge', 23.5, 9.7, 2, y=0.8)
S.prop('fishland3:crate:0', 'crate', (25.0, 0, 12.4))
S.prop('fishland3:bucket:0', 'bucket', (10.2, 0, 12.3))
# The far bank, past the south edge: reeds, a fence, lamps and houses of the next quarter.
K.tufts('reeds', 7.0, 27.3, W + 10, 29.0, 0.0, 30, hill_grass)
for x, side in [(10.0, 1), (22.0, -1), (34.0, 1)]:
    K.lamp(x, 27.6, side=side, solid=False, group='beyond')
for i, (x, mat, t) in enumerate([(14.0, 'blue', 4), (27.0, 'pink', -6), (40.0, 'blue', 8)]):
    K.house(f'far-bank-{i}', x, 30.6, m[mat], 2.2, 1.8, 2.8, turn=t, beyond=True, lamp=False, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i))
K.tufts('landing', 0.6, 21.2, 5.6, 22.0, 0.0, 6, hill_grass)

# Let the lanterns cast across the path below their opaque cages.
for light in L.collection('COL_Lights').objects:
    if light.name.startswith('LGT_Lantern'):
        light.location.z -= 0.37
        light.data.energy = 125
        light.data.color = L.hexc('#ffbd70')[:3]

L.sun('LGT_Moon', (0.65, -0.75, -0.35), '#acb9c8', 0.82)
L.sun('LGT_Rim', (-0.8, -0.5, 0.6), '#819ba8', 0.42)

ROOM = dict(key='fishland3', name='Fishland 3', size={'w': W, 'd': D, 'h': 3}, model='sets/fishland3.glb', bgm='Fishies', light='night',
            camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 17, 'past': 2.0}, fishStart=S.entrances['fishland2']['at'])

OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')
os.makedirs(OUT, exist_ok=True)
if PLAN:
    K.plan_svg(os.path.join(OUT, 'fishland3-plan.svg'), [(river, '#0a2030'), (ledge_a, '#2a2440'), (ledge_b, '#352a50'), (crown, '#403060'), (bluff, '#503050')])
    K.check()
    sys.exit(0)
K.lay_stones()
K.check()
if JSON_ONLY:
    pass
elif PREVIEW:
    for name, target in [('w', (8, 0.6, 12)), ('e', (24, 0.6, 12))]:
        L.preview(os.path.join(OUT, f'fishland3-preview-{name}.png'), target, distance=17)
else:
    paint.export(S.groups, OUT, FAST)
S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', 'fishland3.json'), **ROOM)
