"""Fishland 4, remodelled: the swirl wall and the lobby of the Moon Tower.

python tools/blender/fishland4.py [--preview] [--fast] [--plan] [--json]

The lane down from Fishland 3's footbridge comes in at the north-west, between the end of a
long wall painted in swirls and the houses past the edge. A green path crosses the wet plaza
along the wall, under curling iron lamps, to the open front of the Moon Tower's lobby: a
checkerboard foyer with potted topiary, paintings and the elevator. The tower itself goes up
behind it, out of sight. By the wall, one neighbour gives another a present. A canal runs
along the south, behind a stone parapet. Concept: references/art/commute/swirl-wall-lobby-entrance.png.
Writes public/sets/fishland4.glb and src/set/rooms/fishland4.json.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqkit  # noqa: E402
import fbqlib as L  # noqa: E402
from street_materials import StreetMaterials  # noqa: E402

PREVIEW = '--preview' in sys.argv
FAST = '--fast' in sys.argv
PLAN = '--plan' in sys.argv
JSON_ONLY = '--json' in sys.argv
FISH, THEM = fbqkit.FISH, fbqkit.THEM
W, D = 32, 20
BED, WATER = -1.9, -1.6

S = L.reset(seed=9, fade=(0, 0, W, D, 15.0))
K = fbqkit.Kit(S, swirl_glow=0.6, W=W, D=D)
K.stones = True  # The walls, copings and steps laid from the Meshy stone pieces (fbqkit, tools/blender/meshy/).
paint = StreetMaterials(K, 'fishland4', PREVIEW)
m = K.m
add = S.add
P_, box = L.Polygon, lambda x0, z0, x1, z1: L.Polygon([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])  # noqa: E731
far = box(-18, -20, W + 18, D + 12)
swirl = paint.material('mural', fbqkit.mat_swirl('MAT_Swirl_Wall4', ['#d01c74', '#b8d028', '#7a2aa8', '#e8408a', '#d8cc98', '#a8c020'], glow=0.45))
green = paint.material('path')
lobby_wall = paint.material('lobby_wall')
lobby_in = paint.material('lobby_in')
checker = paint.material('checks', fbqkit.mat_checker('MAT_Floor_Checker'))
door_metal = paint.material('lift')
frame_pink = paint.material('frame')
tower = paint.material('tower')
tower_lit = paint.material('window')

# --- The lie of the land: the plaza, the canal south of it, the wall north of it -----------------------------
CANAL_Z = 13.6
canal = box(-18, CANAL_Z, W + 18, D + 12)
LX0, LX1, LZ0, LZ1, LH = 23.0, 32.0, 0.0, 8.2, 3.4  # The lobby.


def wall_z(x):
    """The swirl wall's front: it bows a little toward the plaza."""
    return 5.6 + 0.35 * math.sin(max(0.0, min(1.0, (x - 2.8) / 20.2)) * math.pi)


wall_line = [(2.8 + 20.2 * i / 24, wall_z(2.8 + 20.2 * i / 24)) for i in range(25)]
behind_wall = P_([(2.8, -20), (23.0, -20)] + wall_line[::-1]).buffer(0)
passage = box(-0.2, -20, 2.8, 6.2)                       # The lane in from Fishland 3.
west_block = box(-18, -20, -0.2, CANAL_Z - 0.34)          # Houses past the west edge.
lobby = box(LX0, LZ0 - 1.0, LX1 + 18, LZ1)
plaza = far.difference(canal).difference(behind_wall).difference(west_block).difference(lobby)
lip = canal.buffer(0.34, join_style='mitre').difference(canal).intersection(far)

# --- Ways ---------------------------------------------------------------------------------------------------
green_path = K.way([[(1.4, -2.0), (1.4, 5.8), (4.6, 9.6), (11.5, 11.0), (19.0, 10.6), (24.8, 9.6), (27.5, 8.7)]], 2.0).intersection(plaza)
K.area('SM_Env_GreenPath', green_path, green, 0.012)
K.pave('the green path', green_path, 0.0)
K.area('SM_Env_Plaza', plaza.difference(lip).difference(green_path), m['wet'], 0.0)
K.pave('the plaza', plaza.difference(lip).intersection(box(0, 0, W, D)), 0.0, place=True)
K.canal('canal', canal.intersection(far), water=WATER, bed=BED)
S.prism('ground', plaza.difference(lip).intersection(box(-1.0, -1.0, W + 1.0, CANAL_Z + 1)), -1.2, 0.0)
S.prism('lip', lip.intersection(box(-1.0, -1.0, W + 1.0, CANAL_Z + 1)), -1.2, 0.12)  # The capstones along the canal.
K.edges(W, D)

# --- The swirl wall, with its cap of painted stone, and curled lamps along it --------------------------------
wall_area = L.LineString(wall_line).buffer(0.35, cap_style='flat', join_style='mitre')
wall_area = L.unary_union([wall_area, behind_wall.intersection(box(2.8, -2.0, 23.0, 6.5))])
add('dressing', L.sides('SM_Env_Swirl', wall_area.intersection(box(2.8, wall_z(2.8) - 0.8, 23.0, 7.0)), -0.2, 2.5, swirl))
cap = L.LineString(wall_line).buffer(0.45, cap_style='flat', join_style='mitre')
K.faces('SM_Env_SwirlCap', cap, 2.5, 2.8, m['blocks'], group='dressing')
K.area('SM_Env_SwirlCapTop', cap, m['stone_light'], 2.8, group='dressing')
S.prism('swirl-wall', cap, 0.0, 2.8)
# Past the wall's cap: the edge of the place, too tall to climb onto.
S.prism('behind-wall', behind_wall.intersection(box(2.8, -1.0, 23.0, 6.5)).difference(cap), 0.0, 6.0)
S.solid('swirl-end', (2.55, 0.0, 4.2), (2.85, 2.9, 6.2))
K.block('the swirl wall', wall_area, 0.0, 2.8)
add('dressing', L.box('SM_Env_SwirlEnd', (2.55, -0.2, 4.2), (2.85, 2.9, 6.2), m['blocks'], faces=['west', 'south', 'top', 'east'], bevel=0.04))
for x in (5.4, 11.0, 16.6, 21.2):
    K.curled_lamp(x, wall_z(x) + 0.75, side=-1)
    K.block('curled lamp', L.Point(x, wall_z(x) + 0.75).buffer(0.2), 0.0, 3.0)

# --- The way in from Fishland 3: the lane between the wall's end and the houses -----------------------------
K.garden_wall('passage-w', [(-0.2, -2.0), (-0.2, 13.0)], 0.0, 2.2)
K.flight('in', (1.4, 0.6), (1.4, -2.4), 2.0, 0.0, 1.0, solid=False, group='beyond')
S.door((0.2, -1, -0.5), (2.6, 2, 0.55), 'fishland3')
S.entrance('fishland3', (1.5, 0, 2.2), (0, 1))
K.lamp(2.6, 1.6, side=1)
for i, (x, z, mat, t) in enumerate([(-3.6, 3.0, 'blue', 70), (-3.8, 9.8, 'pink', 80)]):
    K.house(f'west-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, beyond=True, lamp=False, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i))

# --- The lobby: open-fronted, roof cut away so the camera sees in -------------------------------------------
add('dressing', L.box('SM_Lobby_Back', (LX0, -0.2, LZ0 - 0.6), (LX1 + 0.5, LH, LZ0 + 0.4), lobby_wall, faces=['top']))
add('dressing', L.box('SM_Lobby_BackIn', (LX0, 0, LZ0 + 0.4), (LX1, LH, LZ0 + 0.41), lobby_in, faces=['south']))
for name, x0, x1, face in (('W', LX0, LX0 + 0.7, 'east'), ('E', LX1 - 0.7, LX1 + 0.5, 'west')):
    add('dressing', L.box(f'SM_Lobby_Side{name}', (x0, -0.2, LZ0), (x1, LH, LZ1), lobby_wall, faces=['south', 'top', 'west' if name == 'W' else 'east'], bevel=0.05))
    add('dressing', L.box(f'SM_Lobby_SideIn{name}', (x0, 0, LZ0), (x1, LH, LZ1), lobby_in, faces=[face]))
    S.solid(f'lobby-{name}', (x0, 0, LZ0), (x1, LH, LZ1))
add('dressing', L.box('SM_Lobby_Lintel', (LX0, LH - 0.3, LZ1 - 0.4), (LX1 + 0.5, LH + 0.15, LZ1), lobby_wall, faces=['south', 'top', 'bottom'], bevel=0.05))
S.solid('lobby-back', (LX0, 0, -1), (LX1, LH, LZ0 + 0.4))
add('dressing', L.quad('SM_Lobby_Floor', [(LX0 + 0.7, 0.02, LZ1), (LX1 - 0.7, 0.02, LZ1), (LX1 - 0.7, 0.02, LZ0 + 0.4), (LX0 + 0.7, 0.02, LZ0 + 0.4)], checker))
add('dressing', L.box('SM_Lobby_Step', (LX0 + 0.7, 0, LZ1 - 0.1), (LX1 - 0.7, 0.06, LZ1 + 0.3), m['stone_light'], faces=['top', 'south']))
S.solid('lobby-floor', (LX0 + 0.7, -1, LZ0), (LX1 - 0.7, 0.02, LZ1))
K.pave('the lobby', box(LX0 + 0.7, LZ0 + 0.4, LX1 - 0.7, LZ1 + 0.3), 0.0, place=True)
K.block('lobby walls', L.unary_union([box(LX0, LZ0, LX0 + 0.7, LZ1), box(LX1 - 0.7, LZ0, LX1 + 0.5, LZ1)]), 0.0, LH)
# The forecourt: the plaza east of the path, in front of the lobby, to the east edge.
K.garden_wall('forecourt-e', [(W - 0.25, LZ1 + 0.2), (W - 0.25, CANAL_Z - 0.4)], 0.0, 1.6)
# The elevator, in a pink frame, with its dial above.
EX = 27.5
add('dressing', L.box('SM_Elev_Frame', (EX - 1.0, 0, LZ0 + 0.4), (EX + 1.0, 2.75, LZ0 + 0.62), frame_pink, bevel=0.04))
add('dressing', L.box('SM_Elev_DoorL', (EX - 0.72, 0, LZ0 + 0.62), (EX - 0.01, 2.35, LZ0 + 0.66), door_metal))
add('dressing', L.box('SM_Elev_DoorR', (EX + 0.01, 0, LZ0 + 0.62), (EX + 0.72, 2.35, LZ0 + 0.66), door_metal))
add('dressing', L.disc('SM_Elev_Dial', (EX, 2.55, LZ0 + 0.64), 0.13, m['brass']))
add('dressing', L.box('SM_Elev_Button', (EX + 1.15, 1.05, LZ0 + 0.41), (EX + 1.35, 1.35, LZ0 + 0.46), m['brass']))
add('dressing', L.blob('SM_Elev_ButtonLit', (EX + 1.25, 1.2, LZ0 + 0.47), (0.04, 0.04, 0.02), m['bulb']))
S.door((EX - 0.75, -0.5, LZ0 + 0.66), (EX + 0.75, 2, LZ0 + 1.1), 'elevator')
S.entrance('elevator', (EX, 0, LZ0 + 2.0), (0, 1))
# Sconces, paintings, a bench, pipes along the top of the back wall, and the topiary.
for x in (EX - 2.4, EX + 2.4):
    add('dressing', L.beam('SM_Lobby_SconceArm', (x, 2.3, LZ0 + 0.42), (x, 2.35, LZ0 + 0.7), 0.03, m['brass']))
    add('dressing', L.cone('SM_Lobby_SconceCup', (x, 2.2, LZ0 + 0.72), (x, 2.45, LZ0 + 0.72), 0.16, m['brass'], verts=10))
    add('dressing', L.blob('SM_Lobby_SconceBulb', (x, 2.42, LZ0 + 0.72), (0.09, 0.07, 0.09), m['bulb']))
    L.lamp_light('LGT_Sconce', (x, 2.48, LZ0 + 1.12), '#ffc281', energy=100, radius=0.34)
    S.glow((x, 2.42, LZ0 + 0.72), '#ffb050', r=0.7)
# Warm bounce from the two sconces reaches the doors between them.
L.lamp_light('LGT_VestibuleBounce', (EX, 3.4, LZ0 + 2.5), '#ffd39b', energy=95, radius=1.25)
painting = paint.material('painting', swirl.copy())
for x in (24.0, 25.2, 29.9):
    add('dressing', L.box('SM_Lobby_Painting', (x, 1.5, LZ0 + 0.41), (x + 0.9, 2.3, LZ0 + 0.46), m['brass']))
    add('dressing', L.box('SM_Lobby_Canvas', (x + 0.07, 1.57, LZ0 + 0.46), (x + 0.83, 2.23, LZ0 + 0.47), painting))
for y, z in ((3.05, LZ0 + 0.55), (2.9, LZ0 + 0.7)):
    add('dressing', L.beam('SM_Lobby_Pipe', (LX0 + 0.7, y, z), (LX1 - 0.7, y, z), 0.05, m['iron'], verts=8))
add('dressing', L.box('SM_Lobby_Bench', (LX0 + 0.8, 0.4, 3.2), (LX0 + 1.4, 0.48, 5.4), m['timber']))
for z in (3.35, 5.25):
    add('dressing', L.box('SM_Lobby_BenchLeg', (LX0 + 0.85, 0, z - 0.05), (LX0 + 1.35, 0.4, z + 0.05), m['timber']))
S.solid('lobby-bench', (LX0 + 0.8, 0, 3.2), (LX0 + 1.4, 0.48, 5.4), name='Bench', look='none',
        account=[FISH('Bench status: for waiting for the elevator.')], hit=[THEM('*clack*')], noise='Knock')
for i, (x, z) in enumerate([(LX0 + 1.3, 1.3), (LX1 - 1.3, 1.3), (LX1 - 1.3, 6.4)]):
    S.prop(f'fishland4:tree:{i}', 'tree', (x, 0, z))
# The Moon Tower itself, going up behind its lobby past where the camera looks.
for i in range(4):
    x0, x1 = LX0 - 2 + i * 0.6, LX1 + 6 - i * 0.6
    y0 = 3.4 + i * 4.0
    add('beyond', L.box(f'SM_Tower{i}', (x0, y0, -12 + i * 0.5), (x1, y0 + 4.0, -0.6 + i * 0.4), tower, faces=['south', 'top', 'east', 'west']))
    for k in range(int((x1 - x0) / 1.6)):
        wx = x0 + 0.8 + k * 1.6
        add('beyond', L.box(f'SM_TowerWin{i}{k}', (wx - 0.25, y0 + 1.4, -0.58 + i * 0.4), (wx + 0.25, y0 + 2.4, -0.55 + i * 0.4), tower_lit))

# --- The present, and the clutter by the wall ----------------------------------------------------------------
S.npc('fishland4:3', (7.2, 0, 7.05), (1, 0), model='giver')           # Humming, holding out a present.
S.npc('fishland4:gift', (8.78, 0, 7.37), (-0.98, -0.2), model='receiver', name='Neighbour',
      talk=[THEM('A present.'), THEM('Not for you. For me.')],
      account=[FISH('Neighbor status: receiving a present.'), FISH('Accounted.')],
      hit=[[THEM('Careful! It might be fragile.')], [THEM('...It was fragile.')]])
K.crates('wall', 4.0, wall_z(4.0) + 0.85, 3)
K.bucket('a', 5.2, wall_z(5.2) + 1.35)
K.bucket('b', 9.2, wall_z(9.2) + 0.7)
K.bucket('c', 20.0, wall_z(20.0) + 0.75)
S.prop('fishland4:stool:0', 'stool', (6.0, 0, 7.9))
S.prop('fishland4:crate:0', 'crate', (14.0, 0, 7.3))
S.prop('fishland4:bucket:0', 'bucket', (18.6, 0, 12.1))

# --- The canal: a stone parapet with posts along it, the fence at the west end, stairs down ----------------------
K.parapet('canal-w', [(3.6, CANAL_Z - 0.55), (12.9, CANAL_Z - 0.55)], 0.0, h=0.45, thick=0.4)
K.parapet('canal-e', [(14.5, CANAL_Z - 0.55), (W + 18, CANAL_Z - 0.55)], 0.0, h=0.45, thick=0.4)
K.fence(-0.2, CANAL_Z - 0.5, 3.0, CANAL_Z - 0.5, solid=True)
pale = paint.material('pale_stone')
K.flight('canal', (13.2, CANAL_Z + 0.55), (9.8, CANAL_Z + 0.55), 1.0, WATER, 0.0, mat=pale)
add('dressing', L.box('SM_Env_StairLanding', (13.2, BED, CANAL_Z + 0.05), (14.2, 0.0, CANAL_Z + 1.05), pale, faces=['top', 'south', 'east'], bevel=0.03))
S.solid('stair-landing', (13.2, BED, CANAL_Z + 0.05), (14.2, 0.0, CANAL_Z + 1.05))
K.pave('the top of the canal stair', box(13.2, CANAL_Z - 0.8, 14.2, CANAL_Z + 1.05), 0.0)
for i, (x, z) in enumerate([(26.5, 16.0), (29.8, 15.0), (6.0, 17.6)]):
    K.rock(f'w{i}', x, z, 0.8, y=WATER - 0.3)
K.mooring(22.0, 15.4, y=WATER, rope_to=(23.4, 15.9))
K.boat('canal', 24.2, 16.4, WATER + 0.44, turn=10)
# Past the south edge: the far side of the canal, its quay and houses.
K.terrace_area('far-bank', box(-18, 24.0, W + 18, D + 12), 0.0, base=BED - 0.3, solid=False)
for i, (x, mat, t) in enumerate([(4.0, 'blue', 4), (13.0, 'pink', -6), (22.0, 'blue', 8), (31.0, 'pink', -4)]):
    K.house(f'far-{i}', x, 27.4, m[mat], 2.2, 1.8, 2.8, turn=t, beyond=True, lamp=i % 2 == 0, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i + 1))

L.sun('LGT_Moon', (0.45, -1.0, -0.55), '#7aa8e8', 1.0)
L.sun('LGT_Rim', (-0.8, -0.5, 0.6), '#3ab8e0', 1.1)

ROOM = dict(key='fishland4', name='Fishland 4', size={'w': W, 'd': D, 'h': 3}, model='sets/fishland4.glb', bgm='Fishies', light='night',
            camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 17, 'past': 2.0}, fishStart=S.entrances['fishland3']['at'])

OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')
os.makedirs(OUT, exist_ok=True)
if PLAN:
    K.plan_svg(os.path.join(OUT, 'fishland4-plan.svg'), [(plaza, '#1a1a22'), (canal, '#0a2030'), (behind_wall, '#2a2440'), (lobby, '#402040')])
    K.check()
    sys.exit(0)
K.lay_stones()
K.check()
if JSON_ONLY:
    pass
elif PREVIEW:
    for name, target in [('w', (9, 0.6, 8)), ('e', (24, 0.6, 7))]:
        L.preview(os.path.join(OUT, f'fishland4-preview-{name}.png'), target, distance=17)
else:
    paint.export(S.groups, OUT, FAST)
S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', 'fishland4.json'), **ROOM)
