"""Fishland, remodelled: the street outside Fish's home.

python tools/blender/fishland.py [--preview] [--fast] [--plan] [--json]

A hillside street of fish houses at night, from the concept (references/art/commute/
pink-houses-street.png). The wet main street runs along the bottom of the hill from the lane
to the canals (west) to Fish's own house, then climbs a ramp to the blue house at the top.
Above it, along a stone terrace, runs the upper lane, past the stitched pink house on its
terrace and back down a flight of steps to the street, so the street is a loop. Past every
edge the town goes on: more terraces and houses up the hill to the north, the lower town's
roofs below the parapet to the south, the lane on west to the canals.

The six painted voices of the original map are neighbours out on the street.
--plan writes a plan of the layout (tools/blender/out/fishland-plan.svg) and stops.
Writes public/sets/fishland.glb and src/set/rooms/fishland.json.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqkit  # noqa: E402
import fbqlib as L  # noqa: E402
from street_materials import StreetMaterials  # noqa: E402

PREVIEW = '--preview' in sys.argv
FAST = '--fast' in sys.argv
PLAN = '--plan' in sys.argv
JSON_ONLY = '--json' in sys.argv  # Rewrite the room's JSON (colliders, people) without baking.
FISH, THEM = fbqkit.FISH, fbqkit.THEM
W, D = 26, 18
UP = 1.32  # The upper lane and its terrace: six steps above the street.

S = L.reset(seed=3, fade=(0, 0, W, D, 15.0))
K = fbqkit.Kit(S, W=W, D=D)
K.stones = True  # The walls, copings and steps laid from the Meshy stone pieces (fbqkit, tools/blender/meshy/).
paint = StreetMaterials(K, 'fishland', PREVIEW)
m = K.m
add = S.add
P_ = L.Polygon
far = P_([(-18, -20), (W + 18, -20), (W + 18, D + 12), (-18, D + 12)])

# --- The lie of the land ----------------------------------------------------------------------
# The street (y=0) along the foot of the hill, and the yards beside it. Everything north of it
# is the terrace the upper lane runs along; past the south parapet the hill drops to the lower
# town's roofs.
low = P_([(-18, 10.6), (10.0, 10.6), (11.4, 9.6), (11.6, 5.6), (21.9, 5.6), (21.9, 9.0), (24.5, 9.0), (24.5, 14.2),
          (W + 18, 14.2), (W + 18, D + 0.4), (-18, D + 0.4)])
ramp_a, ramp_b, ramp_w = (23.2, 9.0), (23.2, 2.9), 2.6
ramp_slot = L.LineString([ramp_a, ramp_b]).buffer(ramp_w / 2, cap_style='flat')
steps_bot, steps_top = (8.9, 11.35), (8.9, 9.0)
steps = L.LineString([steps_bot, steps_top]).buffer(0.8, cap_style='flat')
south = P_([(-18, D + 0.4), (W + 18, D + 0.4), (W + 18, D + 12), (-18, D + 12)])
upper = far.difference(low).difference(south).difference(ramp_slot).difference(steps)
# Below the parapet: the canal quarter (Fishland 2), its quay and a canal along the bottom.
canal = P_([(-18, D + 4.4), (W + 18, D + 4.4), (W + 18, D + 6.6), (-18, D + 6.6)])
lower_town = P_([(-18, D + 0.4), (W + 18, D + 0.4), (W + 18, D + 12), (-18, D + 12)]).difference(canal)
# Higher terraces up the hill, past the north edge: the first wall stands right at the edge.
hill2 = P_([(-18, -20), (W + 18, -20), (W + 18, -2.6), (21.2, -2.6), (20.9, -0.3), (12.0, -0.6), (4.0, -0.15), (-18, -0.4)])
hill3 = P_([(-18, -20), (W + 18, -20), (W + 18, -8.4), (14.0, -7.6), (-18, -8.0)])
hill_steps = L.LineString([(12.0, -0.6), (12.0, -3.3)]).buffer(0.7, cap_style='flat')
hill2 = hill2.difference(hill_steps)

# --- Ways --------------------------------------------------------------------------------------------
street = K.way([[(-18, 13.8), (-2, 13.6), (3.5, 13.4), (8.5, 12.8), (13.0, 12.3), (17.0, 12.2), (20.2, 11.8), (22.6, 10.9), (23.2, 10.0), (23.2, 9.0)]], 3.2).intersection(low)
lane = K.way([[(23.2, 2.95), (22.6, 2.5), (19.5, 2.4), (14.0, 2.7), (10.8, 4.2), (9.3, 6.4), (8.9, 8.2), (8.9, 9.0)]], 2.2).intersection(upper.difference(hill2))

# --- Houses ------------------------------------------------------------------------------------------
shut = lambda who: [FISH(f'Door status: shut. {who}')]  # noqa: E731
# Every house is the Meshy fish house, each its own shade (fbqkit.HOUSE, fbqkit.shade).
PINK_HOUSE, shade = fbqkit.HOUSE, fbqkit.shade
P_home = K.house('home', 15.3, 7.95, m['pink'], 2.4, 1.9, 3.0, turn=-8, door_to='home', stitched=True, model=PINK_HOUSE)
P_west = K.house('fl-west', 4.6, 5.4, m['pink'], 2.3, 1.8, 2.8, turn=6, y=UP, stitched=True, plant=True, model=PINK_HOUSE, tint=shade('pink', 1),
                 locked=shut('Somebody is home. Not answering.'))
P_blue = K.house('fl-blue', 23.6, -0.45, m['blue'], 2.0, 1.6, 2.6, turn=-10, y=UP, locked=shut('Not my house.'), model=PINK_HOUSE, tint=shade('blue', 0))
step_home = K.doorstep(P_home, 1.6, 1.4, 0.0, 1.9).difference(street)
step_west = K.doorstep(P_west, 1.5, 1.2, UP, 1.8)
step_blue = K.doorstep(P_blue, 1.4, 1.1, UP, 1.6).difference(lane)
path_west = K.way([[(4.9, 8.62), (8.2, 8.62)]], 1.1).intersection(upper).difference(lane).difference(step_west)
K.pave('path to the pink house', path_west, UP)

# --- Build the ground --------------------------------------------------------------------------------
K.road('street', street, 0.0, open_to=L.unary_union([steps, ramp_slot, step_home]))
K.road('lane', lane, UP, open_to=L.unary_union([steps, ramp_slot, step_blue, path_west]))
K.area('SM_Env_Path_West', path_west, m['flags'], UP + 0.015)
K.area('SM_Env_Yard', low.difference(street).difference(step_home).difference(steps), m['yard'], 0.0)
K.terrace_area('upper', upper.difference(hill2), UP, cut=L.unary_union([lane, step_west, step_blue, path_west]))
K.terrace_area('hill2', hill2.difference(hill3), UP + 1.32, solid=False)
K.terrace_area('hill3', hill3, UP + 2.64, solid=False)
K.area('SM_Env_LowerTown', lower_town, m['wet'], -1.7)
K.faces('SM_Env_Drop', lower_town, -2.9, -1.7, m['blocks'])
K.faces('SM_Env_StreetWall', P_([(-18, D + 0.3), (W + 18, D + 0.3), (W + 18, D + 0.4), (-18, D + 0.4)]), -1.8, 0.0, m['blocks'])
K.water('canal', canal, -2.3)
K.flight('up', steps_bot, steps_top, 1.6, 0.0, UP)
K.ramp_way('up', ramp_a, ramp_b, ramp_w, 0.0, UP)
S.solid('ground', (-2, -1.2, -2), (W + 2, 0, D + 2))
K.edges(W, D)

# --- Walls, parapets, a gate: where the place stops Fish -----------------------------------------------
K.garden_wall('ramp', [(24.78, 2.7), (24.78, 14.0), (W + 18, 14.0)], UP, 1.25)
K.garden_wall('blue', [(24.78, 2.7), (25.9, 1.2)], UP, 1.25)
K.parapet('south', [(-18, D - 0.15), (W + 18, D - 0.15)], 0.0, cloths=[(1.0, 6.5, ['cloth_white', 'cloth_pink', 'cloth_violet', 'cloth_pink']), (16.0, 19.5, ['cloth_white', 'cloth_pink'])])
K.flight('hill', (12.0, -0.6), (12.0, -3.3), 1.4, UP, UP + 1.32, solid=False, group='beyond')
K.gate('hill', (11.2, -0.25), (12.8, -0.25), UP)

# --- Dressing: each house's own clutter, the street's lamps ------------------------------------------
# The pink house on the terrace: a bench and a pot by the door, crates and a barrel round the side.
K.bench('west', (1.5, 8.3), (3.4, 8.3), UP)
K.crates('west', 7.9, 3.6, 3, y=UP)
K.bucket('west', 7.0, 4.9, y=UP)
# Fish's yard: the washing line, crates and buckets.
K.clothesline(18.4, 8.7, 21.3, 7.6, ['cloth_white', 'cloth_pink', 'cloth_violet'])
K.crates('home', 20.6, 6.5, 2)
K.bucket('home-a', 19.2, 6.4)
K.bucket('home-b', 20.2, 9.3)
# The blue house at the top of the ramp.
K.crates('blue', 21.0, 0.6, 2, y=UP)
K.bucket('blue', 22.1, 0.9, y=UP)
# The street: lamps along the parapet side, crates in the corner by the terrace.
K.lamp(5.6, 16.4, side=-1)
K.lamp(13.4, 15.9, side=1)
K.lamp(20.8, 15.0, side=-1)
K.crates('corner', 23.7, 16.4, 3)
K.bucket('corner', 22.4, 17.0)
K.rock('a', 9.6, 17.0, 0.45)
for i, (x, y, z) in enumerate([(21.6, 0, 16.9), (6.9, UP, 9.7)]):
    S.prop(f'fishland:crate:{i}', 'crate', (x, y, z))
for i, (x, y, z) in enumerate([(17.6, 0, 17.0), (10.6, 0, 16.6)]):
    S.prop(f'fishland:bucket:{i}', 'bucket', (x, y, z))

# --- The town past the edges --------------------------------------------------------------------------
for i, (x, z, mat, t) in enumerate([(1.0, -4.6, 'blue', 8), (8.6, -4.9, 'pink', -6), (17.2, -4.4, 'blue', 4), (-6.4, -4.9, 'pink', 10), (31.0, -5.2, 'pink', -12)]):
    K.house(f'hill2-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, y=UP + 1.32, beyond=True, lamp=True, stitched=mat == 'pink', model=PINK_HOUSE, tint=shade(mat, i + 1))
for i, (x, z, mat, t) in enumerate([(-2.0, -11.0, 'blue', 5), (5.6, -11.6, 'pink', -4), (13.6, -10.8, 'blue', 8), (21.4, -11.6, 'pink', -8), (29.0, -11.0, 'blue', 0)]):
    K.house(f'hill3-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, y=UP + 2.64, beyond=True, lamp=False, stitched=mat == 'pink', model=PINK_HOUSE, tint=shade(mat, i + 2))
for i, (x, z, mat, t) in enumerate([(-5.0, 4.6, 'blue', 12), (-11.0, 6.0, 'pink', 6), (30.2, 3.6, 'pink', -16), (30.6, 10.4, 'blue', -20)]):
    K.house(f'side-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, y=UP, beyond=True, lamp=True, stitched=mat == 'pink', model=PINK_HOUSE, tint=shade(mat, i))
# The lower town's roofs below the south parapet, big in the corners as in the concept.
for i, (x, z, mat, t, r) in enumerate([(1.4, 20.9, 'blue', 20, 2.7), (25.2, 20.8, 'blue', -25, 2.7), (12.4, 21.4, 'pink', -4, 2.0)]):
    K.house(f'low-{i}', x, z, m[mat], r, r * 0.8, r * 1.4, turn=t, y=-1.7, beyond=True, lamp=False, stitched=mat == 'pink', model=PINK_HOUSE, tint=shade(mat, i + 1))
K.lamp(-6.0, 16.2, side=-1, solid=False, group='beyond')
K.lamp(-3.0, 11.4, side=1, solid=False, group='beyond')
for x, side in [(7.0, 1), (15.6, -1), (-4.0, 1), (32.0, -1)]:
    K.lamp(x, D + 3.6, side=side, y=-1.7, solid=False, group='beyond')
for i, (x, z) in enumerate([(10.4, D + 2.6), (19.6, D + 3.0)]):
    K.barrel(f'quay{i}', x, z, y=-1.7, solid=False, group='beyond')
K.barrel('lane-w', -1.2, 11.2, solid=False, group='beyond')
K.planter('north', 3.2, 0.3, 6.2, 1.1, UP)
K.planter('lane', 16.2, 0.4, 18.8, 1.1, UP)
K.barrel('lane', 19.4, 0.7, UP)
K.barrel('wall-w', 5.4, 11.05)
K.planter('wall-w', 0.6, 10.7, 1.9, 11.25, 0.0)
K.bench('lane', (13.6, 4.85), (15.6, 4.85), UP)

# --- People: the six painted voices, out on the street ----------------------------------------------
S.npc('fishland:11', (18.0, 0, 9.5), (1, 0), model='laundry')       # "I always like to see you on your walk to work."
S.npc('fishland:24', (3.9, UP, 9.4), (0, 1), model='hum_violet')     # Humming by the bench on the terrace.
S.npc('fishland:12', (2.4, 0, 11.3), (1, 0), model='doorman')        # "The doors lead anywhere." By the way out.
S.npc('fishland:6', (11.8, 0, 15.4), (-0.8, 0.6), model='clerk')         # "Fish accounted for."
S.npc('fishland:4', (12.7, 0, 10.9), (0.8, 0.6), model='morning')        # "Morning." Next door, as Fish comes out.
S.npc('fishland:17', (22.6, 0, 15.8), (-0.8, 0.6), model='hum_pink')     # Humming by the crates.

# --- Ways out ----------------------------------------------------------------------------------------
S.door((-0.5, -1, 12.0), (0.55, 2, 15.4), 'fishland2')
S.entrance('fishland2', (1.4, 0, 13.6), (1, 0))

# The moon from over the viewer's left shoulder lights the walls that face the street; a cyan
# rim from behind the hill picks out the domes' far edges.
L.sun('LGT_Moon', (0.45, -1.0, -0.55), '#7aa8e8', 1.0)
L.sun('LGT_Rim', (-0.8, -0.5, 0.6), '#3ab8e0', 1.1)

# The loop round the street, for the tests: out of Fish's door, west to the steps, up onto the
# terrace, along the upper lane to the blue house, down the ramp and back home.
ROUTE = [(13.8, 11.6), (8.9, 11.9), (8.9, 10.9), (8.9, 8.7), (9.4, 6.4), (10.9, 4.2), (14.0, 2.7), (19.5, 2.4), (22.5, 2.6),
         (23.2, 3.6), (23.2, 8.4), (22.4, 10.9), (17.0, 11.8)]
ROOM = dict(key='fishland', name='Fishland', size={'w': W, 'd': D, 'h': 3}, model='sets/fishland.glb', bgm='Fishies', light='night',
            camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 17, 'past': 2.0}, fishStart=S.entrances['home']['at'],
            route=[{'x': x, 'z': z} for x, z in ROUTE])

OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')
os.makedirs(OUT, exist_ok=True)
if PLAN:
    K.plan_svg(os.path.join(OUT, 'fishland-plan.svg'), [(upper, '#2a2440'), (hill2, '#352a50'), (hill3, '#403060'), (low, '#1a1a22'), (lower_town, '#0e0e14')])
    K.check()
    sys.exit(0)
K.lay_stones()
K.check()
if '--export-shell' in sys.argv:
    # The bare street alone (no houses, no clutter), for painting with Meshy (tools/blender/meshy/).
    L.export_shell(S.groups['ground'], os.path.join(OUT, 'fishland-shell.glb'))
    sys.exit(0)
if JSON_ONLY:
    pass
elif PREVIEW:
    for name, target in [('w', (7, 0.6, 9)), ('e', (18, 0.6, 9))]:
        L.preview(os.path.join(OUT, f'fishland-preview-{name}.png'), target, distance=17)
else:
    paint.export(S.groups, OUT, FAST)
S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', 'fishland.json'), **ROOM)
