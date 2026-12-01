"""Fishland 2, remodelled: the canal quarter below Fish's street.

python tools/blender/fishland2.py [--preview] [--fast] [--plan] [--json]
  --preview  render previews from the game camera instead of baking
  --fast     low bake samples and sizes, for checking layout
  --plan     write a plan of the layout (tools/blender/out/fishland2-plan.svg) and stop
  --json     rewrite the room's JSON without baking

A canal runs east to west through the quarter, with a branch coming down from under the hill
Fishland stands on. Quays run along both sides; three slab bridges cross. North of the canal a
little square holds the market stall, between houses whose doors open onto the quay; the Uhh's
pink house stands across the branch. South of it, a row of houses faces a back street, with
lanes between. You come down steps from Fishland at the north edge and leave west along the
south quay, toward the swirl walls of Fishland 3. Past every edge the quarter goes on: the
canal and its quays, more houses, the hill up to Fishland.

Concept: references/art/commute/fishland2-canals.png. See docs/fishland2-brief.md.
Writes public/sets/fishland2.glb and src/set/rooms/fishland2.json.
"""
from functools import partial
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import crossing_materials as ink
import fbqkit  # noqa: E402
import fbqlib as L  # noqa: E402

PREVIEW = '--preview' in sys.argv
FAST = '--fast' in sys.argv
PLAN = '--plan' in sys.argv
JSON_ONLY = '--json' in sys.argv
FISH, THEM = fbqkit.FISH, fbqkit.THEM
W, D = 34, 28
HILL = 1.32  # Fishland's street, up the hill to the north.

S = L.reset(seed=7, fade=(0, 0, W, D, 15.0))
K = fbqkit.Kit(S, W=W, D=D)
m = K.m
for key in ink.PAPER:
    m[key] = ink.lighting_material(key, preview=PREVIEW)
bpy_world = L.bpy.context.scene.world.node_tree.nodes['Background']
bpy_world.inputs['Color'].default_value = L.hexc('#666a7b')
add = S.add
P_, box = L.Polygon, lambda x0, z0, x1, z1: L.Polygon([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])  # noqa: E731
far = box(-18, -20, W + 18, D + 12)

# --- Canals and the lie of the land ---------------------------------------------------------------
main = box(-18, 12.6, W + 18, 15.0)
branch = box(21.8, -20, 24.0, 12.6)
canals = L.unary_union([main, branch])
lips = canals.buffer(0.34, join_style='mitre').difference(canals)
hill = box(-18, -20, W + 18, -0.4).difference(branch.buffer(0.34, join_style='mitre'))
north_steps = L.LineString([(28.3, 1.0), (28.3, -1.9)]).buffer(1.1, cap_style='flat')
hill = hill.difference(north_steps)
hill2 = box(-18, -20, W + 18, -8.2).difference(branch.buffer(0.34, join_style='mitre'))
land = far.difference(canals).difference(lips).difference(hill)

# --- Ways --------------------------------------------------------------------------------------------
quay_n = box(-18, 10.0, 21.8 - 0.34, 12.6 - 0.34)          # The north quay, west of the branch.
quay_ne = box(24.0 + 0.34, 10.0, W + 18, 12.6 - 0.34)       # The north quay, east of it.
quay_s = box(-18, 15.0 + 0.34, W + 18, 17.6)                # The south quay: the way to Fishland 3.
lane_a = K.way([[(28.3, 0.9), (28.0, 2.6), (26.8, 5.0), (25.6, 7.8), (25.4, 10.4)]], 2.2).intersection(land)
square = P_([(12.6, 2.6), (15.6, 2.2), (17.2, 3.4), (17.3, 10.1), (12.1, 10.1), (12.0, 6.0)])
back = K.way([[(2.2, 24.6), (8.0, 25.3), (14.0, 24.7), (20.0, 24.3), (26.0, 25.1), (31.2, 24.6)]], 2.2)
lane_1 = K.way([[(14.2, 17.4), (13.7, 20.6), (14.0, 24.0)]], 1.8)
lane_2 = K.way([[(30.2, 17.4), (29.9, 21.0), (30.2, 24.2)]], 1.8)
bridge_e = ((24.6, 11.13), (21.2, 11.13))
bridge_m = ((17.0, 12.0), (17.0, 15.6))
bridge_w = ((6.8, 12.0), (6.8, 15.6))

# --- Houses: every door faces south, onto a way ----------------------------------------------------------
P1 = K.house('house1', 3.6, 6.3, m['blue'], 2.2, 1.8, 2.8, turn=16, door_to='house1', model=fbqkit.HOUSE, tint=fbqkit.shade('blue', 0))
P2 = K.house('house2', 9.3, 7.05, m['slate_shell'], 2.5, 2.0, 3.1, turn=-10, door_to='house2', model=fbqkit.HOUSE, tint=fbqkit.shade('slate', 0))
P3 = K.house('house3', 19.9, 6.5, m['wine_shell'], 2.3, 1.9, 2.9, turn=12, door_to='house3', model=fbqkit.HOUSE, tint=fbqkit.shade('wine', 0))
P6 = K.house('house6', 30.6, 6.8, m['pink'], 2.0, 1.8, 3.0, turn=-12, door_to='house6', stitched=True, model=fbqkit.HOUSE, tint=fbqkit.shade('pink', 1))
P4 = K.house('house4', 4.6, 20.4, m['blue'], 2.4, 1.9, 3.0, turn=-14, door_to='house4', model=fbqkit.HOUSE, tint=fbqkit.shade('blue', 1))
P5 = K.house('house5', 10.0, 21.5, m['sage_shell'], 2.1, 1.8, 2.7, turn=10, door_to='house5', model=fbqkit.HOUSE, tint=fbqkit.shade('sage', 0))
P7 = K.house('house7', 19.6, 20.1, m['slate_shell'], 2.4, 2.0, 3.0, turn=-4, door_to='house7',
             model=os.path.join(os.path.dirname(__file__), 'meshy', 'crossing-house7.glb'),
             source_bounds=((-2.46, 0, -2.06), (3.47457, 3.77604, 2.24)))
P8 = K.house('house8', 25.2, 21.6, m['wine_shell'], 2.2, 1.85, 2.8, turn=16, door_to='house8', model=fbqkit.HOUSE, tint=fbqkit.shade('wine', 1))
north_ways = L.unary_union([quay_n, quay_ne, square])
steps = [K.doorstep(P, 1.5, 1.2, 0.0, f, to=to) for P, f, to in
         [(P1, 1.8, north_ways), (P2, 2.0, north_ways), (P3, 1.9, north_ways), (P6, 1.8, north_ways), (P4, 1.9, back), (P5, 1.8, back), (P7, 2.0, back), (P8, 1.85, back)]]

ways_low = L.unary_union([quay_n, quay_ne, quay_s, lane_a, back, lane_1, lane_2])
# --- Build the ground --------------------------------------------------------------------------------
K.road('quay-n', quay_n, open_to=L.unary_union([canals, lips, square, *steps]))
K.road('quay-ne', quay_ne, open_to=L.unary_union([canals, lips, lane_a, *steps]))
K.road('quay-s', quay_s, open_to=L.unary_union([canals, lips, lane_1, lane_2]))
K.road('lane-a', lane_a.difference(quay_ne), mat=m['flags'], kerb=0.14, open_to=L.unary_union([quay_ne, north_steps]))
K.road('back', back, open_to=L.unary_union([lane_1, lane_2, *steps]))
K.road('lane-1', lane_1.difference(quay_s).difference(back), mat=m['flags'], kerb=0.14, open_to=L.unary_union([quay_s, back]))
K.road('lane-2', lane_2.difference(quay_s).difference(back), mat=m['flags'], kerb=0.14, open_to=L.unary_union([quay_s, back]))
sq = square.difference(quay_n)
K.area('SM_Env_Square', sq, m['flags'], 0.012)
K.pave('the market square', sq, 0.0, place=True)
K.area('SM_Env_Yard', land.difference(ways_low).difference(sq).difference(L.unary_union(steps)), m['yard'], 0.0)
bridge_decks = L.unary_union([L.LineString(span).buffer(1.2, cap_style='flat') for span in (bridge_e, bridge_m, bridge_w)])
K.canal('canals', canals, decks=bridge_decks)
# Shallow slab joints run across the walk. The parapets fall away at both landings.
for key, (a, b) in zip(('e', 'm', 'w'), (bridge_e, bridge_m, bridge_w)):
    length = math.dist(a, b)
    tx, tz = ((b[0]-a[0])/length, (b[1]-a[1])/length)
    def point(t, side):
        return (a[0]+t*tx-side*tz, a[1]+t*tz+side*tx)
    def strip(t0, t1, s0, s1):
        return P_([point(t0,s0), point(t1,s0), point(t1,s1), point(t0,s1)])
    deck = strip(0,length,-1.2,1.2)
    K.area('SM_Env_BridgeBed', deck, m['canal_wall'], 0.10)
    K.faces('SM_Env_BridgeFascia', deck, -0.6, 0.12, m['blocks'])
    S.wall('bridge-'+key, a,b,2.4,-0.6,0.12)
    K.pave('bridge '+key, strip(0,length,-0.96,0.96),0.12)
    for i in range(6):
        K.area('SM_Env_Bridge_Slab',strip(i*length/6+.012,(i+1)*length/6-.012,-1.2,1.2),m['bridge'],0.122)
    for sign in (-1,1):
        for i,(t0,t1,h0,h1) in enumerate([(0,.68,.16,.48),(.68,length-.68,.48,.48),(length-.68,length,.48,.16)]):
            band = strip(t0,t1,sign*.96,sign*1.2)
            def height(x,z):
                return h0+(h1-h0)*(((x-a[0])*tx+(z-a[1])*tz)-t0)/(t1-t0)
            K.area('SM_Env_RailCap',band,m['stone_light'],height=height)
            K.faces('SM_Env_RailStone',band,.12,height,m['rail_stone'])
            S.ramp(f'bridge-rail-{key}-{sign}-{i}',point(t0,sign*1.08),point(t1,sign*1.08),.24,h0,h1,.12)

# Oversailing capstones and staggered masonry pick out the dark waterline.
for row, (low, high, width, depth) in enumerate([(-.49,-.24,1.52,.045),(-.23,.015,1.36,.065),(.02,.138,1.10,.10)]):
    for start,end in [((-12,12.6),(21.8,12.6)),((24,12.6),(46,12.6)),((46,15),(-12,15)),((21.8,12.6),(21.8,-10)),((24,-10),(24,12.6))]:
        length=math.dist(start,end)
        dx,dz=(end[0]-start[0])/length,(end[1]-start[1])/length
        for i in range(-1,math.ceil(length/width)):
            l=max(0,(i+row*.38)*width)+.018
            r=min(length,(i+1+row*.38)*width)-.018
            if r<=l: continue
            outline=P_([(start[0]+t*dx-d*dz,start[1]+t*dz+d*dx) for t,d in [(l,-.08),(r,-.08),(r,depth),(l,depth)]])
            block=outline.difference(bridge_decks)
            if block.is_empty: continue
            K.area('SM_Env_QuayCap',block,m['stone_light'] if row==2 else m['canal_wall'],high)
            add('ground',L.sides('SM_Env_QuayCourse',block,low,high,m['rail_stone'] if row==2 else m['canal_wall']))
K.terrace_area('hill', hill.difference(hill2), HILL, solid=False)
K.terrace_area('hill2', hill2, HILL * 2, solid=False)
K.flight('north', (28.3, 1.0), (28.3, -1.9), 2.2, 0.0, HILL)
# The ground's solid: the land, with the canals left open down to their beds.
S.prism('ground', land.intersection(box(-1.0, -1.0, W + 1.0, D + 1.0)), -1.2, 0.0)
S.prism('lip', lips.intersection(box(-1.0, -1.0, W + 1.0, D + 1.0)), -1.2, 0.12)  # The capstones along the canals.
K.edges(W, D)

# --- Ways out ----------------------------------------------------------------------------------------
S.door((27.2, -1, -0.6), (29.4, 2.2, 0.6), 'fishland')
S.entrance('fishland', (28.3, 0, 1.6), (0, 1))
S.door((-0.5, -1, 15.4), (0.55, 2, 17.6), 'fishland3')
S.entrance('fishland3', (1.4, 0, 16.45), (1, 0))

# --- Where the quarter stops Fish ---------------------------------------------------------------------
K.gate('quay-n', (0.45, 10.1), (0.45, 12.2), 0.0)
K.gate('quay-ne', (33.55, 10.1), (33.55, 12.2), 0.0)
K.gate('quay-s-e', (33.55, 15.4), (33.55, 17.5), 0.0)
K.garden_wall('west', [(0.3, 17.8), (0.3, 27.7)], 0.0, 1.5)
K.garden_wall('south', [(0.3, 27.7), (W - 0.3, 27.7)], 0.0, 1.5)
K.garden_wall('east-s', [(W - 0.3, 17.8), (W - 0.3, 27.7)], 0.0, 1.5)
K.garden_wall('east-n', [(W - 0.3, -0.4), (W - 0.3, 9.8)], 0.0, 1.5)
K.garden_wall('west-n', [(0.3, -0.4), (0.3, 9.8)], 0.0, 1.5)
K.grates('main-w', (0.0, 12.6), (0.0, 15.0))
K.grates('main-e', (W, 12.6), (W, 15.0))
K.grates('branch', (21.8, 0.0), (24.0, 0.0))
K.parapet('hill-w', [(-18, -0.75), (27.0, -0.75)], HILL, cloths=[(6.0, 10.0, ['cloth_white', 'cloth_pink', 'cloth_violet'])])
K.parapet('hill-e', [(29.6, -0.75), (W + 18, -0.75)], HILL)

# --- The market stall: a Form on its awning, crates to climb by ----------------------------------------
AX0, AX1, AZ0, AZ1, AY = 13.0, 16.4, 4.0, 6.8, 2.3
for x, z in [(AX0 + 0.1, AZ0 + 0.1), (AX1 - 0.1, AZ0 + 0.1), (AX0 + 0.1, AZ1 - 0.1), (AX1 - 0.1, AZ1 - 0.1)]:
    add('dressing', L.box('SM_Env_AwningPost', (x - 0.07, 0, z - 0.07), (x + 0.07, AY + (0.35 if z < 5 else 0), z + 0.07), m['timber']))
    S.solid('awning-post', (x - 0.07, 0, z - 0.07), (x + 0.07, AY, z + 0.07))
add('dressing', L.quad('SM_Env_Awning', [(AX0 - 0.2, AY, AZ1 + 0.25), (AX1 + 0.2, AY, AZ1 + 0.25), (AX1 + 0.2, AY + 0.4, AZ0 - 0.1), (AX0 - 0.2, AY + 0.4, AZ0 - 0.1)], m['canvas']))
add('dressing', L.quad('SM_Env_AwningUnder', [(AX0 - 0.2, AY - 0.01, AZ0 - 0.1), (AX1 + 0.2, AY - 0.01, AZ0 - 0.1), (AX1 + 0.2, AY - 0.41, AZ1 + 0.25), (AX0 - 0.2, AY - 0.41, AZ1 + 0.25)], m['canvas']))
for i in range(7):
    x = AX0 - 0.2 + i * (AX1 - AX0 + 0.4) / 7
    add('dressing', L.quad('SM_Env_AwningFlap', [(x, AY - 0.3, AZ1 + 0.26), (x + 0.5, AY - 0.3, AZ1 + 0.26), (x + 0.5, AY, AZ1 + 0.26), (x, AY, AZ1 + 0.26)], m['canvas']))
S.hull('awning', [(x, y, z) for x in (AX0 - 0.2, AX1 + 0.2) for z, y0 in ((AZ1 + 0.25, AY), (AZ0 - 0.1, AY + 0.4)) for y in (y0 - 0.12, y0)], name='Awning', look='none',
        account=[FISH('Awning status: sagging. Something is filed on top.')], hit=[THEM('*fwump*')], noise='Push')
add('dressing', L.box('SM_Env_Counter', (AX0 + 0.4, 0, AZ0 + 0.3), (AX1 - 0.4, 0.9, AZ0 + 1.1), m['timber'], bevel=0.03))
S.solid('counter', (AX0 + 0.4, 0, AZ0 + 0.3), (AX1 - 0.4, 0.9, AZ0 + 1.1), name='Counter', look='none',
        account=[FISH('Counter status: closed. Prices: unaccounted for.')], hit=[THEM('*thunk*')], noise='Knock')
K.block('stall', box(AX0, AZ0, AX1, AZ1), 0.0, AY)
K.bench('stall', (12.3, 7.8), (14.1, 7.8))
K.bucket('stall-a', 16.9, 4.2)
K.crates('stall', 12.9, 3.0, 2)
S.pickup('awning-form', 'MED-5', ((AX0 + AX1) / 2, AY + 0.45, (AZ0 + AZ1) / 2))
for i, (x, z) in enumerate([(16.6, 8.6), (11.9, 9.3), (17.1, 3.6)]):
    S.prop(f'fishland2:crate:{i}', 'crate', (x, 0, z))
for i, (x, z) in enumerate([(5.6, 9.6), (22.2, 18.6), (2.6, 22.6)]):
    S.prop(f'fishland2:bucket:{i}', 'bucket', (x, 0, z))

# --- The Uhh's house: the blue one waits on crates by its door -----------------------------------------
for (x0, z0, x1, z1, y1) in [(31.9, 8.2, 33.2, 9.50, 0.6), (32.0, 8.3, 32.9, 9.0, 1.2)]:
    add('dressing', L.box('SM_Env_SeatCrate', (x0, y1 - 0.6, z0), (x1, y1, z1), m['crate'], bevel=0.03))
S.solid('seat-crates', (31.9, 0, 8.2), (33.2, 0.6, 9.50), name='Crates', look='none',
        account=[FISH('Crate status: sat on.')], hit=[THEM('*thok*')], noise='Knock')
S.solid('seat-crates-top', (32.0, 0.6, 8.3), (32.9, 1.2, 9.0))
K.block('seat crates', box(31.9, 8.2, 33.2, 9.50), 0.0, 1.2)
K.bucket('uhh', 28.2, 9.4)

# --- Each house's own clutter: washing, tubs, barrels, planters ------------------------------------------
K.clothesline(1.2, 2.2, 4.6, 2.4, ['cloth_white', 'cloth_pink'])
K.barrel('h1', 6.4, 8.9)
K.planter('h2', 6.9, 3.0, 8.8, 3.7)
K.crates('h3', 21.0, 2.4, 3)
K.barrel('h3', 17.9, 9.2)
K.clothesline(26.4, 2.6, 30.8, 2.9, ['cloth_pink', 'cloth_white', 'cloth_violet'])
add('dressing', L.cylinder('SM_Env_Tub', (31.8, 0, 23.3), 0.45, 0.5, m['crate'], verts=14))
add('dressing', L.cylinder('SM_Env_TubWater', (31.8, 0.44, 23.3), 0.4, 0.02, m['water'], verts=14))
S.solid('tub', (31.35, 0, 22.85), (32.25, 0.5, 23.75), name='Wash tub', look='none',
        account=[FISH('Tub status: full of washing. None of it mine.')], hit=[THEM('*splosh*')], noise='Push')
K.block('tub', box(31.35, 22.85, 32.25, 23.75), 0.0, 0.5)
K.clothesline(31.4, 19.4, 33.4, 19.6, ['cloth_white', 'cloth_pink'])
K.barrel('h4', 1.6, 18.8)
K.planter('h5', 7.0, 23.0, 7.9, 23.55)
K.crates('h7', 22.4, 22.9, 2)
K.barrel('h8', 27.9, 23.2)
K.bench('back', (19.6, 26.8), (21.6, 26.8))
for i, (x, z, side) in enumerate([(4.0, 12.43, 1), (12.0, 12.43, -1), (20.2, 12.43, 1), (26.6, 12.43, -1), (2.6, 15.17, -1), (11.6, 15.17, 1), (22.0, 15.17, -1), (30.6, 15.17, 1)]):
    K.lamp(x, z, side=side)
# Boats moored along the canal, their ropes round posts on the quay edge.
K.boat('a', 11.0, 13.4, -0.12, turn=4)
K.boat('b', 27.6, 14.1, -0.12, turn=-6)
K.boat('c', -6.0, 13.6, -0.12, turn=2, group='beyond')
for x, z, to in [(10.0, 12.43, (10.4, 13.2)), (28.6, 15.17, (28.4, 14.4))]:
    add('dressing', L.box('SM_Env_Mooring', (x - 0.13, 0.12, z - 0.13), (x + 0.13, 0.85, z + 0.13), m['timber'], bevel=0.03))
    add('dressing', L.beam('SM_Env_MoorRope', (x, 0.6, z), (to[0], -0.2, to[1]), 0.025, m['rope'], verts=5))
K.lamp(8.4, 26.9, side=1)
K.lamp(26.4, 26.9, side=-1)

# --- The quarter past the edges ---------------------------------------------------------------------------
for i, (x, z, mat, t) in enumerate([(-4.4, 6.8, 'blue', 8), (-10.4, 7.4, 'pink', -6), (-4.6, 21.4, 'blue', -10), (-10.6, 20.6, 'blue', 4),
                                    (38.4, 6.4, 'blue', -8), (44.0, 7.2, 'blue', 10), (38.4, 21.0, 'pink', 6), (44.2, 20.4, 'blue', -4),
                                    (5.0, 31.2, 'blue', 4), (14.0, 31.6, 'pink', -6), (23.0, 31.0, 'blue', 8), (31.6, 31.4, 'blue', -4)]):
    K.house(f'far-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, beyond=True, lamp=i % 3 != 2, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i))
for i, (x, z, mat, t) in enumerate([(3.0, -4.6, 'pink', 6), (11.0, -4.9, 'pink', -4), (18.6, -4.4, 'blue', 8), (31.4, -4.8, 'pink', -10), (-5.0, -4.6, 'blue', 0), (40.0, -4.4, 'blue', 6)]):
    K.house(f'hill-{i}', x, z, m[mat], 2.3, 1.8, 2.9, turn=t, y=HILL, beyond=True, lamp=True, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i + 1))
for i, (x, z, mat, t) in enumerate([(-1.0, -11.0, 'blue', 4), (8.0, -11.6, 'pink', -8), (16.4, -11.2, 'blue', 6), (27.0, -11.4, 'pink', -4), (36.0, -11.0, 'blue', 0)]):
    K.house(f'hill2-{i}', x, z, m[mat], 2.2, 1.8, 2.8, turn=t, y=HILL * 2, beyond=True, lamp=False, stitched=mat == 'pink', model=fbqkit.HOUSE, tint=fbqkit.shade(mat, i + 2))
for x, z, side in [(-6.0, 12.43, 1), (-6.0, 15.17, -1), (40.0, 12.43, -1), (40.0, 15.17, 1)]:
    K.lamp(x, z, side=side, solid=False, group='beyond')

# --- People ----------------------------------------------------------------------------------------------
# The four voices, standing where their lines fit. The resident and the soul keep their sprites.
S.npc('fishland2:19', (31.8, 0, 22.05), (0, 1), model='hummers')    # Washing at the tub (behind it, not in it), humming.
S.npc('fishland2:18', (32.45, 0.6, 9.35), (0, 1), model='waiting')  # Waiting on the crates by the pink house.
S.npc('fishland2:17', (6.4, 0.12, 13.0), (0, 1), model='fornow')    # On the west bridge with a towel.
S.npc('fishland2:16', (7.25, 0.12, 14.4), (1, 0), model='garden')   # Bent over the water.
S.npc('fishland2:12', (12.6, 0, 23.3), (-1, 0))                     # The resident, by the back street.
S.npc('fishland2:15', (20.6, 0, 9.4), (0, 1))                       # The soul, just off the quay.

L.sun('LGT_Moon', (0.45, -1.0, -0.55), '#b3c7e0', 1.03)
L.sun('LGT_Rim', (-0.8, -0.5, 0.6), '#cf957b', .7)

# The way through, for the tests: down the steps, along the branch, over the east bridge, along
# the quay, over the middle bridge and west along the south quay to the way out.
ROUTE = [(28.3, 2.6), (26.8, 5.0), (25.6, 7.8), (25.4, 11.1), (23.0, 11.13), (20.4, 11.1), (17.0, 11.1), (17.0, 13.8), (17.0, 16.4),
         (8.0, 16.45), (1.0, 16.45)]
ROOM = dict(key='fishland2', name='Fishland 2', size={'w': W, 'd': D, 'h': 3}, model='sets/fishland2.glb', bgm='Fishies', light='night',
            camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 17, 'past': 2.0}, fishStart={'x': 28.3, 'y': 0, 'z': 1.6},
            route=[{'x': x, 'z': z} for x, z in ROUTE] + [{'x': -0.3, 'z': 16.45}])

OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')
os.makedirs(OUT, exist_ok=True)
if PLAN:
    K.plan_svg(os.path.join(OUT, 'fishland2-plan.svg'), [(land, '#1a1a22'), (canals, '#0a2030'), (hill, '#2a2440'), (hill2, '#352a50')])
    K.check()
    sys.exit(0)
K.check()
if JSON_ONLY:
    pass
elif PREVIEW:
    for name, target in [('nw', (9, 0.6, 9)), ('ne', (25, 0.6, 9)), ('s', (17, 0.6, 21))]:
        L.preview(os.path.join(OUT, f'fishland2-preview-{name}.png'), target, distance=17)
else:
    sizes = {'ground': 1024, 'houses': 1536, 'dressing': 1024, 'beyond': 1024, 'water': 512}
    if FAST:
        sizes = {k: v // 4 for k, v in sizes.items()}
    baked = [L.bake(f'Fishland2_{g.title()}', objs, sizes[g], OUT, samples=8 if FAST else 24, finish=partial(ink.finish, wrap="REPEAT"), prepare=ink.unwrap) for g, objs in S.groups.items()]
    L.export_glb(os.path.join(L.ROOT, 'public', 'sets', 'fishland2.glb'), baked, surface_data=True)
    L.save_blend(os.path.join(OUT, 'fishland2.blend'))
S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', 'fishland2.json'), **ROOM)
