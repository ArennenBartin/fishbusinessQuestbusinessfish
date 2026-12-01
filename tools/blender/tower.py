"""The Moon Tower: its round atrium (the tower lobby) and the rooms off its galleries.

python tools/blender/tower.py [lobby|bar|diner|lounge|pool|lostproperty|laundry|corridor ...] [--preview] [--fast] [--json]
  lobby      the atrium: fbq-1's tower lobby as the floor of a round shaft, galleries above it
  bar, diner, lounge, pool         hospitality, off the first gallery
  lostproperty, laundry            service, off the second
  corridor                         the guest corridor, off the third
  songwriter, nightclerk, porch, doublebooking, insomniac    guest rooms off the corridor
  --preview  render views from the game's turning camera instead of baking
  --fast     low bake samples and sizes, for checking layout
  --json     rewrite the room's JSON only

Writes public/sets/<room>.glb and src/set/rooms/<room>.json. Brief: docs/tower-brief.md.
Uses MoonTower's kit pieces (kit/tower) and printing plates (textures/tower) through towerkit.py.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqlib as L  # noqa: E402
import interior_materials as ink  # noqa: E402
import towerkit as T  # noqa: E402
import fbqkit  # noqa: E402

PREVIEW = '--preview' in sys.argv
JSON_ONLY = '--json' in sys.argv
FAST = '--fast' in sys.argv
WHICH = [a for a in sys.argv[1:] if not a.startswith('--')] or ['lobby']
OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')

LINE = lambda face, text: {'face': face, 'text': text}  # noqa: E731
FISH = lambda text: LINE('Actor1', text)  # noqa: E731
THEM = lambda text: LINE('', text)  # noqa: E731
deg = math.radians

# --- The atrium ------------------------------------------------------------------------------------
C = (20.0, 20.0)  # the middle of the shaft, game x and z
R_PIT, R_RAIL, R_STAIR, R_WALL = 4.5, 8.0, 10.4, 12.0
STOREY, SLAB = 3.6, 0.4
REACH = 4  # the lobby and three galleries Fish can walk; more go on above, out of reach
ABOVE = 2  # storeys drawn above the last one he can reach
# Flights of stairs up the outer wall: (from level, start angle, end angle), climbing clockwise.
FLIGHTS = [(0, 100, 132), (1, 52, 84), (2, 290, 322), (3, 150, 182)]
# Rooms off the galleries: level, angle, the room it opens onto, and how it's dressed.
DOORS = [
    (0, 270, 'elevator', 'lift'),
    (1, 180, 'bar', 'double'), (1, 225, 'diner', 'double'), (1, 315, 'lounge', 'double'), (1, 15, 'pool', 'double'),
    (2, 160, 'lostproperty', 'double'), (2, 240, 'laundry', 'double'),
    (3, 210, 'corridor', 'double'),
]
HALLWAY = 180  # the lobby's west door: the hallway to the offices (business.py)


def level_y(k):
    return k * STOREY


def busy(k, a, half):
    """Is the wall at angle a (degrees) on level k taken by a door, a flight or a stairwell?"""
    spans = [(d[1] - 14, d[1] + 14) for d in DOORS if d[0] == k]
    if k == 0:
        spans.append((HALLWAY - 14, HALLWAY + 14))
    spans += [(f[1] - 4, f[2] + 4) for f in FLIGHTS if f[0] in (k, k - 1)]
    for lo, hi in spans:
        d0 = (a - half - lo) % 360
        if d0 < (hi - lo) + 2 * half:
            return True
    return False


def movable(S, id, kind, at, objects, **extra):
    mesh = 'Prop_' + id.replace(':', '-').replace('.', '_')
    for ob in objects:
        ob.vertex_groups.new(name=mesh).add(range(len(ob.data.vertices)), 1.0, 'REPLACE')
    S.add('movable', *objects)
    S.prop(id, kind, at, setMesh=mesh, **extra)


# Kit pieces drawn instead by a Meshy prop (fbqkit.PROPS), fitted to the prop's own size.
MESHY = {'hat_box': 'hatbox', 'suitcase': 'suitcase', 'trunk_luggage': 'trunk'}


def loose(S, id, kind, kit, at, facing=(0, 1), scale=1):
    # The simulation rotates the collider and its mesh together.
    yaw = T.face_yaw(*facing) / 2
    objects = __import__('fbqkit').meshy_prop(MESHY[kit], at) if kit in MESHY else T.piece(S, None, kit, at, scale=scale)
    movable(S, id, kind, at, objects,
            rotation={'x': 0, 'y': math.sin(yaw), 'z': 0, 'w': math.cos(yaw)})


def lobby():
    """The tower lobby, reinterpreted as the floor of a round shaft (fbq-1's TowerLobby).
    Concepts: MoonTower's bell shaft and the fbq-1 lobby; plan in docs/tower-brief.md."""
    S = L.reset(seed=11)
    add = S.add
    m = T.tmat
    checker = __import__('fbqkit').mat_checker('MAT_Floor_Checker')
    pink = L.mat_patch('MAT_Frame_Pink', ['#b02a6a', '#c8347a', '#9a2260'], 6.0, 0.25)
    lift_metal = L.mat_patch('MAT_Elevator_Door', ['#5a5450', '#6a6460', '#4a4440', '#746a62'], 6.0, 0.3)
    void = L.mat_flat('MAT_Void', '#030205', 0.05)
    c = C

    def P(r, a, y=0.0):
        return T.polar(c, r, deg(a), y)

    def inward(a):
        return (-math.cos(deg(a)), -math.sin(deg(a)))

    # Floors: the lobby's checkerboard ring round the well, then a gallery on every storey.
    lobby_floor = T.ring(c, R_PIT, R_WALL + 0.6)
    add('floors', L.surface('SM_LobbyFloor', lobby_floor, checker, 0.0))
    add('floors', L.sides('SM_PitLip', T.ring(c, R_PIT - 0.25, R_PIT), -0.5, 0.0, m('brass'), outward=True))
    T.ring_solid(S, 'floor', c, R_PIT, R_WALL + 0.6, -1.0, 0.0)
    holes = {k + 1: T.sector(c, R_STAIR, R_WALL + 0.7, deg(a0), deg(a1)) for k, a0, a1 in FLIGHTS}
    for k in range(1, REACH + ABOVE):
        y = level_y(k)
        area = T.ring(c, R_RAIL, R_WALL + 0.6)
        if k in holes:
            area = area.difference(holes[k])
        grp = 'galleries' if k < REACH else 'beyond'
        add(grp, L.surface(f'SM_Gallery{k}', area, m('floor_gallery'), y))
        add(grp, L.surface(f'SM_GalleryUnder{k}', area, m('plaster_dark'), y - SLAB, up=False))
        add(grp, L.sides(f'SM_GalleryEdge{k}', area, y - SLAB, y, m('iron_crimson'), outward=True))
        # An oxblood runner round the middle of the walk.
        runner = T.ring(c, 9.3, 10.1)
        if k in holes:
            runner = runner.difference(holes[k])
        add(grp, L.surface(f'SM_Runner{k}', runner, m('oxblood'), y + 0.012))
        if k < REACH:
            stair = [(deg(f[1]), deg(f[2]), R_STAIR) for f in FLIGHTS if f[0] + 1 == k]
            T.ring_solid(S, f'gallery{k}', c, R_RAIL, R_WALL + 0.6, y - SLAB, y, holes=stair)
    # The well: railed round the lobby's middle, dropping past more galleries into the dark.
    add('rails', *T.rail_arc('SM_PitRail', c, R_PIT, 0, 2 * math.pi, 0.0, m('brass'), m('iron_crimson')))
    T.rail_solid(S, 'pit-rail', c, R_PIT, 0, 2 * math.pi, 0.0)
    for i in range(1, 5):
        y = -i * STOREY
        add('beyond', T.arc_wall(f'SM_Well{i}', c, R_PIT + 0.6, 0, 2 * math.pi, y - STOREY, y, m('crimson_panel')))
        add('beyond', L.surface(f'SM_WellLedge{i}', T.ring(c, R_PIT - 0.3, R_PIT + 0.6), m('floor_gallery'), y))
        add('beyond', *T.rail_arc(f'SM_WellRail{i}', c, R_PIT - 0.25, 0, 2 * math.pi, y, m('brass'), m('iron_crimson'), step=deg(8)))
        for j in range(6):  # Small dark doors round each ring below, a few lit.
            a = j * 60 + i * 23
            T.simple_door(S, 'beyond', P(R_PIT + 0.58, a, y), inward(a), scale=0.85, lit=(i + j) % 3 == 0)
    add('beyond', L.surface('SM_WellBottom', L.Point(c).buffer(R_PIT + 0.6), void, -5 * STOREY))
    L.lamp_light('LGT_Depths', (c[0], -10.0, c[1]), '#a0182a', 2500.0, 2.0)

    # Railings round every gallery.
    for k in range(1, REACH + ABOVE):
        grp = 'rails' if k < REACH else 'beyond'
        add(grp, *T.rail_arc(f'SM_Rail{k}', c, R_RAIL + 0.08, 0, 2 * math.pi, level_y(k), m('brass'), m('iron_crimson')))
        if k < REACH:
            T.rail_solid(S, f'rail{k}', c, R_RAIL + 0.08, 0, 2 * math.pi, level_y(k))

    # The round wall, storey by storey: a dark wainscot, crimson boards, a brass line.
    top = level_y(REACH + ABOVE)
    for k in range(REACH + ABOVE):
        y = level_y(k)
        grp = 'walls' if k < REACH else 'beyond'
        add(grp, T.arc_wall(f'SM_Wainscot{k}', c, R_WALL, 0, 2 * math.pi, y, y + 1.0, m('wood_dark')))
        add(grp, T.arc_wall(f'SM_Boards{k}', c, R_WALL, 0, 2 * math.pi, y + 1.0, y + STOREY - SLAB, m('crimson_panel')))
        add(grp, T.arc_wall(f'SM_Trim{k}', c, R_WALL - 0.03, 0, 2 * math.pi, y + 0.98, y + 1.06, m('brass')))
    add('beyond', T.arc_wall('SM_WallTop', c, R_WALL, 0, 2 * math.pi, top, top + 6.0, m('crimson_panel')))
    T.wall_solid(S, 'wall', c, R_WALL, 0, 2 * math.pi, -1.0, level_y(REACH) + 2.5)

    # Stairs round the wall from each gallery to the next.
    for k, a0, a1 in FLIGHTS:
        y0, y1 = level_y(k), level_y(k + 1)
        reach = k + 1 < REACH
        grp = 'rails' if reach else 'beyond'
        add(grp, *T.flight(f'SM_Flight{k}', S if reach else None, c, R_STAIR, R_WALL, deg(a0), deg(a1), y0, y1, m('oxblood'), m('crimson_panel'), id=f'flight{k}'))
        # Its open side gets a railing once it's off the ground; the stairwell above, a railing round it.
        steps = 8
        for i in range(2, steps):
            b0, b1 = a0 + (a1 - a0) * i / steps, a0 + (a1 - a0) * (i + 1) / steps
            h0, h1 = y0 + (y1 - y0) * i / steps, y0 + (y1 - y0) * (i + 1) / steps
            add(grp, L.beam('SM_FlightRail', P(R_STAIR + 0.05, b0, h0 + 1.0), P(R_STAIR + 0.05, b1, h1 + 1.0), 0.035, m('brass')))
            add(grp, L.beam('SM_FlightPost', P(R_STAIR + 0.05, b0, h0), P(R_STAIR + 0.05, b0, h0 + 1.0), 0.022, m('iron_crimson'), verts=4))
            if reach:
                a, b = P(R_STAIR, b0), P(R_STAIR, b1)
                S.wall(f'flight{k}-side-{i}', (a[0], a[2]), (b[0], b[2]), 0.12, y0, h1 + 1.0)
        if k + 1 < REACH + ABOVE:
            yy = y1
            add(grp, *T.rail_arc(f'SM_WellRailTop{k}', c, R_STAIR - 0.05, deg(a0), deg(a1 - 6), yy, m('brass'), m('iron_crimson')))
            p0, p1 = P(R_STAIR - 0.05, a0, yy), P(R_WALL, a0, yy)
            add(grp, L.beam('SM_HoleEndRail', (p0[0], yy + 1.0, p0[2]), (p1[0], yy + 1.0, p1[2]), 0.035, m('brass')))
            if reach:
                T.rail_solid(S, f'well-rail{k}', c, R_STAIR - 0.05, deg(a0), deg(a1 - 6), yy)
                S.wall(f'hole-end{k}', (p0[0], p0[2]), (p1[0], p1[2]), 0.12, yy - 0.2, yy + 1.05)
        if not reach:
            # The way on up is shut: a brass gate across the foot of the last flight.
            g0, g1 = P(R_STAIR, a0 + 1.5, y0), P(R_WALL, a0 + 1.5, y0)
            for i in range(7):
                t = i / 6
                x, z = g0[0] + (g1[0] - g0[0]) * t, g0[2] + (g1[2] - g0[2]) * t
                add('rails', L.beam('SM_GateBar', (x, y0, z), (x, y0 + 1.9, z), 0.03, m('brass')))
            add('rails', L.beam('SM_GateTop', (g0[0], y0 + 1.9, g0[2]), (g1[0], y0 + 1.9, g1[2]), 0.05, m('brass')))
            S.wall('gate', (g0[0], g0[2]), (g1[0], g1[2]), 0.2, y0, y0 + 2.4)

    # Doors: the rooms of this pass, the lift back to the elevator room, and many more, shut.
    for k, a, to, style in DOORS:
        y = level_y(k)
        at = P(R_WALL - 0.02, a, y)
        if style == 'lift':
            # The pink lift doors Fish came through, as in the elevator room (the north wall).
            T.piece(S, 'dressing', 'door_double_frame', at, inward(a), scale=1.05)
            fr = P(R_WALL - 0.25, a, y)
            add('dressing', L.box('SM_LiftDoorL', (fr[0] - 1.0, y, fr[2] - 0.05), (fr[0] - 0.01, y + 2.6, fr[2] + 0.05), lift_metal, faces=['south', 'top']))
            add('dressing', L.box('SM_LiftDoorR', (fr[0] + 0.01, y, fr[2] - 0.05), (fr[0] + 1.0, y + 2.6, fr[2] + 0.05), lift_metal, faces=['south', 'top']))
            add('dressing', L.box('SM_LiftFramePink', (fr[0] - 1.45, y + 2.75, fr[2] - 0.1), (fr[0] + 1.45, y + 3.05, fr[2] + 0.12), pink))
        else:
            T.double_door(S, 'dressing', at, inward(a))
        d = P(R_WALL - 0.45, a, y)
        S.door((d[0] - 0.65, y - 0.5, d[2] - 0.65), (d[0] + 0.65, y + 2.0, d[2] + 0.65), to)
        e = P(R_WALL - 1.7, a, y)
        S.entrance(to, (e[0], y, e[2]), inward(a))
    # The hallway to the offices (business.py).
    hy = level_y(0)
    T.double_door(S, 'dressing', P(R_WALL - 0.02, HALLWAY, hy), inward(HALLWAY))
    d = P(R_WALL - 0.45, HALLWAY, hy)
    S.door((d[0] - 0.65, hy - 0.5, d[2] - 0.65), (d[0] + 0.65, hy + 2.0, d[2] + 0.65), 'hallway')
    e = P(R_WALL - 1.7, HALLWAY, hy)
    S.entrance('hallway', (e[0], hy, e[2]), inward(HALLWAY))

    # Shut guest doors everywhere else, numbered, with lamps between.
    lamp_i = 0
    for k in range(REACH + ABOVE):
        y = level_y(k)
        grp = 'dressing' if k < REACH else 'beyond'
        for a in range(0, 360, 24):
            a = a + (k * 11) % 24
            if busy(k, a, 8):
                continue
            T.simple_door(S, grp, P(R_WALL - 0.02, a, y), inward(a), lit=k >= REACH and (a // 24 + k) % 4 == 0)
            if k < REACH:
                x, _, z = P(R_WALL - .15, a, y)
                S.spots.append({'id': f'lobby:guest-door:{k}:{a}', 'kind': 'fixture', 'name': 'Guest door',
                                'box': {'min': {'x': x-.45, 'y': y, 'z': z-.45},
                                        'max': {'x': x+.45, 'y': y+2, 'z': z+.45}},
                                'talk': [THEM('— *knock knock*')], 'account': [FISH('Guest status: do not disturb.')],
                                'hit': [[THEM('Someone knocks back.')]], 'noise': 'Knock'})
            # A lamp on the wall beside it.
            la = a + 9
            if not busy(k, la, 2):
                T.sconce(S, grp, P(R_WALL - 0.02, la, y + 2.15), inward(la))
                if k < REACH:
                    lp = P(R_WALL - 0.7, la, y + 2.0)
                    L.lamp_light(f'LGT_Wall{lamp_i}', lp, '#e0f0a8', 75.0, 0.15)
                    S.glow(P(R_WALL - 0.5, la, y + 2.05), '#c8f090', r=0.7, floor=y, reflect=False)
                    lamp_i += 1
                else:
                    L.lamp_light(f'LGT_WallHi{lamp_i}', P(R_WALL - 0.7, la, y + 2.0), '#d8f0a0', 18.0, 0.15)
                    lamp_i += 1
    # Lamps hanging under each gallery, out over the walk.
    for k in range(1, REACH + ABOVE):
        y = level_y(k) - SLAB
        grp = 'dressing' if k <= REACH else 'beyond'
        for j in range(8):
            a = j * 45 + 22.5
            hp = P(R_RAIL + 1.4, a, y - 1.0)
            if j % 4 == 1 and k <= REACH:
                # Now and then one of the shaft's brass bell cages instead.
                T.piece(S, grp, 'bell_cage', hp, inward(a), scale=0.7)
                add(grp, L.beam('SM_CageChain', (hp[0], y, hp[2]), (hp[0], hp[1] + 0.95, hp[2]), 0.012, m('brass'), verts=4))
            else:
                T.lantern(S, grp, hp, y)
            L.lamp_light(f'LGT_Cage{k}_{j}', (hp[0], hp[1] + 0.3, hp[2]), '#ffb860', 110.0 if k <= REACH else 40.0, 0.12)
            if k <= REACH:
                S.glow((hp[0], hp[1] + 0.35, hp[2]), '#ffc070', r=0.9, floor=level_y(k - 1), reflect=False)

    # --- The lobby floor: fbq-1's lobby, its seating, its desk, the way in ---------------------
    # The yellow carpet with its purple poufs, south-east of the middle.
    rug = T.sector(c, 8.4, 11.5, deg(28), deg(78))
    add('floors', L.surface('SM_YellowRug', rug, m('carpet_yellow'), 0.015))
    for i, (r, a) in enumerate(((9.2, 38), (10.6, 47), (9.4, 58), (10.7, 68))):
        S.prop(f'lobby:pouf:{i}', 'pouf', P(r, a))
    for a in (34, 72):
        loose(S, f'lobby:armchair:{a}', 'armchair', 'tub_chair', P(11.2, a), inward(a))
    loose(S, 'lobby:side-table', 'sideTable', 'table_side_brass', P(10.0, 52), inward(52))
    T.piece(S, 'dressing', 'lamp_floor_arc', P(11.4, 53), inward(53), solid='floor-lamp',
            name='Reading lamp', account=[FISH('The lamp is keeping this seat warm.')])
    L.lamp_light('LGT_SeatLamp', P(10.9, 53, 1.6), '#ffcf80', 60.0, 0.2)
    S.glow(P(10.8, 53, 1.65), '#ffd890', r=0.9, floor=0.0, reflect=False)
    # The front desk on the east side, with its bell and the key cubbies behind.
    for a in (-5.5, 5.5):
        T.piece(S, 'dressing', 'counter_enamel_2m', P(10.2, a), inward(a), solid=f'desk{int(a)}',
                name='Reception desk', account=[FISH('Reception status: the bell is on duty.')])
    T.piece(S, 'dressing', 'cubby_wall', P(R_WALL - 0.22, 0), inward(0))
    bx, _, bz = P(10.15, 1.5, 1.12)
    T.piece(S, 'dressing', 'bell_desk', (bx, 1.12, bz), inward(0))
    S.solid('lobby:bell', (bx - 0.15, 1.1, bz - 0.15), (bx + 0.15, 1.3, bz + 0.15), name='Bell', look='none',
            account=[FISH('Bell status: for ringing.'), FISH('Nobody at the desk.')],
            hit=[THEM('— *ding*'), THEM('— *ding.* It goes up the shaft and doesn\'t come back.')], noise='Bell1')
    L.lamp_light('LGT_Desk', P(10.6, 0, 2.6), '#c8f0a0', 70.0, 0.3)
    # A luggage cart and trunks by the lift: something to climb.
    loose(S, 'lobby:luggage-cart', 'luggageCart', 'luggage_cart', P(10.6, 290), inward(290))
    for i, (r, a) in enumerate(((10.2, 247), (10.9, 252))):
        S.prop(f'lobby:crate:{i}', 'crate', P(r, a))
    # Potted trees round the floor (they can be pushed about), and planters by the doors.
    for i, (r, a) in enumerate(((11.2, 160), (11.2, 200), (9.0, 225), (11.0, 315), (9.2, 345))):
        S.prop(f'lobby:tree:{i}', 'tree', P(r, a))
    T.piece(S, 'dressing', 'wall_clock', P(R_WALL - 0.03, 330, 2.4), inward(330))
    # Chandeliers that hang under the first gallery and drip: brass arms, lilac candles, strings of
    # crystal and a little moon (Meshy, tools/blender/meshy/prop-chandelier.glb), their ceiling cups
    # against the gallery's underside.
    hang = fbqkit.PROPS['chandelier']
    for j, a in enumerate((140, 210, 335)):
        hx, _, hz = P(10.0, a)
        add('dressing', *fbqkit.meshy_prop('chandelier', (hx, level_y(1) - SLAB - hang[1], hz), inward(a),
                                           name=f'SM_Chandelier{j}'))
        L.lamp_light(f'LGT_Chandelier{j}', (hx, 2.5, hz), '#f0d0ff', 90.0, 0.4)
        S.glow((hx, 2.55, hz), '#f4d8ff', r=1.0, floor=0.0, reflect=False)

    # Moonlight down the shaft, just enough to find the galleries above by, and the hotel's own
    # dim crimson in every shadow.
    L.sun('LGT_Moon', (0.15, -1.0, 0.1), '#5a6ab8', 0.35)
    import bpy
    bg = bpy.context.scene.world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = L.hexc('#3a1420')
    bg.inputs['Strength'].default_value = 0.55
    # Light along each walk, between the lamps.
    for k in range(REACH):
        for j in range(12):
            a = j * 30 + 15
            if k == 0 and j % 2 == 0:
                L.lamp_light(f'LGT_CheckerFill{j}', P(8.2, a, 3.0), '#ff7ac0', 80.0, 1.2)
            L.lamp_light(f'LGT_Walk{k}_{j}', P(9.6, a, level_y(k) + 2.6), '#ffc890', 55.0, 0.6)

    # People: CMT's residents. Sprites are filled in by maps.ts from docs/tower-brief.md.
    def npc(id, r, a, k, sprite, talk):
        S.npc(id, P(r, a, level_y(k)), inward(a), sprite=sprite, talk=talk)
    npc('lobby:chandeliers', 9.6, 330, 0, 'npc1', [THEM('The chandeliers... they weep sometimes.')])
    npc('lobby:updown', 10.9, 140, 1, 'girl', [THEM("Up or down? It's all the same, eventually.")])
    npc('lobby:lights', 10.8, 268, 1, 'mouth', [THEM("Don't trust the lights. They flicker when you're close to understanding something you shouldn't.")])

    start = P(R_WALL - 1.7, 270)
    room = dict(key='lobby', name='Crimson Moon Tower · Lobby', size={'w': 40.0, 'd': 40.0, 'h': top},
                model='sets/lobby.glb', bgm='moon tower', light='indoor',
                camera={'pitchDeg': 28, 'fovDeg': 40, 'distance': 11, 'centre': {'x': c[0], 'z': c[1]}},
                fishStart={'x': start[0], 'y': 0, 'z': start[2]})
    sizes = {'floors': 2048, 'galleries': 2048, 'walls': 2048, 'rails': 1024, 'dressing': 2048, 'beyond': 1024}
    finish('lobby', S, room, sizes, views=[(270, 0), (45, 0), (180, 1), (300, 2)])


# --- Rooms off the galleries ---------------------------------------------------------------------
# Each is its own set with the usual fixed camera looking north; its door back to the atrium is
# in the east or west wall.
def shell(S, W, D, H, floor, wall, back=None, wainscot='wood_dark', open_sides=()):
    """A room's floor and its north, west and east walls, with a dark wainscot. The south side
    is the camera's. open_sides: walls left out (a balcony onto the shaft)."""
    m = T.tmat
    if floor:
        S.add('room', L.quad('SM_Floor', [(0, 0, D), (W, 0, D), (W, 0, 0), (0, 0, 0)], m(floor)))
    walls = {'north': ((-0.4, 0, -0.4), (W + 0.4, H, 0), 'south', back or wall),
             'west': ((-0.4, 0, 0), (0, H, D), 'east', wall),
             'east': ((W, 0, 0), (W + 0.4, H, D), 'west', wall)}
    for name, (mn, mx, face, mat) in walls.items():
        if name in open_sides:
            continue
        S.add('shell', L.box(f'SM_Wall_{name}', mn, mx, m(mat), faces=[face, 'top']))
        if wainscot:
            if face == 'south':
                S.add('shell', L.box(f'SM_Wainscot_{name}', (0, 0, 0), (W, 1.0, 0.04), m(wainscot), faces=['south', 'top']))
            elif face == 'east':
                S.add('shell', L.box(f'SM_Wainscot_{name}', (0, 0, 0), (0.04, 1.0, D), m(wainscot), faces=['east', 'top']))
            else:
                S.add('shell', L.box(f'SM_Wainscot_{name}', (W - 0.04, 0, 0), (W, 1.0, D), m(wainscot), faces=['west', 'top']))
    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    if 'north' not in open_sides:
        S.solid('wall-n', (-1, 0, -1), (W + 1, H, 0))
    if 'west' not in open_sides:
        S.solid('wall-w', (-1, 0, 0), (0, H, D))
    if 'east' not in open_sides:
        S.solid('wall-e', (W, 0, 0), (W + 1, H, D))
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))


def way_out(S, side, W, along, to='lobby'):
    """The double door back to the atrium, in the east or west wall, with its marked way out."""
    x = W if side == 'east' else 0.0
    facing = (-1.0, 0.0) if side == 'east' else (1.0, 0.0)
    T.double_door(S, 'room', (x, 0, along), facing)
    inside = x + facing[0] * 0.55
    S.door((inside - 0.45, -0.5, along - 0.9), (inside + 0.45, 2.0, along + 0.9), to)
    S.entrance(to, (x + facing[0] * 1.6, 0, along), facing)
    return (x + facing[0] * 1.6, 0, along)


def voice_spot(S, id, mn, mx, **lines):
    """Somebody answering from a piece of furniture (CMT put its bartender's line on the bar)."""
    S.spots.append({'id': id, 'box': {'min': dict(zip('xyz', mn)), 'max': dict(zip('xyz', mx))}, **lines})


def bar():
    """The bar off the first gallery: a long counter carved with a woman's face, a jade back
    bar under green lamps, brass stools, small tables, and a balcony over the shaft.
    Concept: MoonTower's painting of the bar (Docs/Reference/Concept/TowerRebuild/06)."""
    S = L.reset(seed=21)
    m = T.tmat
    W, D, H = 14.0, 9.0, 4.2
    shell(S, W, D, H, 'tile_crimson', 'crimson_panel', back='jade_enamel', open_sides=('west',))
    # The back bar and its lamps, the counter in front of it with the carved face in the middle.
    for x in (5.0, 7.0, 9.0, 11.0):
        T.piece(S, 'room', 'back_bar_2m', (x, 0, 0.3), (0, 1))
    S.solid('back-bar', (4.0, 0, 0.07), (12.0, 1.95, 0.42), name='Back bar', look='shelf',
            account=[FISH('Bottle status: full. Drinks: not on record.')], hit=[THEM('— the bottles chime and settle.')], noise='Crash')
    S.solid('back-bar-ledge', (4.0, 0, 0.42), (12.0, 0.95, 0.58))
    for x in (5.0, 8.0, 11.0):
        T.piece(S, 'room', 'lamp_wall_green', (x, 2.75, 0.02), (0, 1))
        L.lamp_light(f'LGT_BackBar{x}', (x, 2.55, 0.6), '#c8f0a0', 70.0, 0.15)
        S.glow((x, 2.55, 0.45), '#c8f0a0', r=0.8, floor=0.0, reflect=False)
    for x in (5.0, 7.0, 9.0, 11.0):
        T.piece(S, 'room', 'bar_counter_2m', (x, 0, 2.6), (0, 1))
    S.solid('bar:counter-piece', (4.0, 0, 2.18), (12.0, 1.12, 3.02), name='Bar', look='desk',
            account=[FISH('Bar status: carved. Somebody is in the wood.')], hit=[THEM('— *thunk*'), THEM('— The face in the wood frowns. Did it always?')], noise='Knock')
    face = T.piece(S, 'room', 'carved_face', (8.0, 0.58, 3.16), (0, 1), scale=0.95)
    for ob in face:
        for slot in ob.material_slots:
            slot.material = m('wood_red')
    for x in (4.6, 5.9, 7.2, 8.8, 10.1, 11.4):
        loose(S, f'bar:counter-stool:{x}', 'barStool', 'stool_bar', (x, 0, 3.75), (0, -1))
    for x in (6.2, 9.4):
        loose(S, f'bar:mug:{x}', 'mug', 'mug', (x, 1.12, 2.55))
    loose(S, 'bar:towels', 'towels', 'towel_stack', (10.6, 1.12, 2.45))
    # Small tables with bentwood chairs between the bar and the balcony.
    for i, (tx, tz) in enumerate(((3.0, 6.4), (6.8, 7.2))):
        loose(S, f'bar:table:{i}', 'diningTable', 'table_round_diner', (tx, 0, tz))
        for a in (0, math.pi):
            loose(S, f'bar:chair:{i}-{int(a)}', 'chair', 'chair_bentwood', (tx + math.cos(a) * 0.95, 0, tz - math.sin(a) * 0.95), (-math.cos(a), math.sin(a)))
        T.lantern(S, 'room', (tx, 2.6, tz), H)
        L.lamp_light(f'LGT_Table{i}', (tx, 2.85, tz), '#ffc070', 60.0, 0.2)
        S.glow((tx, 2.9, tz), '#ffc070', r=0.8, floor=0.0, reflect=False)
    # Crates by the hatch at the end of the bar: a way up onto it, and over it.
    S.prop('bar:crate:0', 'crate', (12.9, 0, 2.2))
    S.prop('bar:crate:1', 'crate', (13.2, 0, 3.3))
    # The balcony over the shaft on the west side, brass bells hanging beyond it.
    for z0, z1 in ((0.0, 3.0), (3.0, 6.0), (6.0, 9.0)):
        S.add('room', L.beam('SM_BalconyRail', (0.05, 1.0, z0), (0.05, 1.0, z1), 0.04, m('brass')))
        S.add('room', L.beam('SM_BalconyLow', (0.05, 0.12, z0), (0.05, 0.12, z1), 0.02, m('iron_crimson'), verts=4))
    for i in range(19):
        z = i * 0.5
        S.add('room', L.beam('SM_BalconyPost', (0.05, 0, z), (0.05, 1.0, z), 0.018, m('iron_crimson'), verts=4))
    S.solid('balcony', (-1.0, 0, 0), (0.12, 1.05, D))
    for i, (bx, by, bz) in enumerate(((-3.0, -1.5, 2.0), (-5.5, 0.6, 5.5), (-2.6, 2.2, 7.6), (-7.0, -3.0, 3.6))):
        T.piece(S, 'beyond', 'bell_cage', (bx, by, bz), (1, 0), scale=0.9)
        S.add('beyond', L.beam('SM_BellCable', (bx, by + 1.15, bz), (bx, by + 14, bz), 0.012, m('brass'), verts=4))
        L.lamp_light(f'LGT_Bell{i}', (bx, by + 0.6, bz), '#ffb860', 40.0, 0.12)
    S.add('beyond', L.quad('SM_ShaftDark', [(-12, -8, D + 2), (-12, -8, -2), (-12, 12, -2), (-12, 12, D + 2)], L.mat_flat('MAT_Void', '#030205', 0.05)))
    start = way_out(S, 'east', W, 5.6)
    # People: the bartender behind his counter, and a regular.
    S.npc('bar:bartender', (8.0, 0, 1.35), (0, 1), sprite='bartender',
          talk=[THEM('Get your drink and then get the hell away from me.'), FISH('This guy gets it.')])
    voice_spot(S, 'bar:counter', (7.0, 0, 2.17), (9.0, 1.2, 3.13), of='bar:bartender', name='Bartender',
               talk=[THEM('Get your drink and then get the hell away from me.'), FISH('This guy gets it.')])
    S.npc('bar:spiders', (4.6, 0, 5.7), (0, 1), sprite='resident',
          talk=[THEM("I heard that the Crimson Moon Tower's walls have *SPIDERS* within!")])
    L.lamp_light('LGT_Fill', (W / 2, 4.5, 6.0), '#ff9a70', 160.0, 2.0)
    L.sun('LGT_Moon', (0.4, -1.0, 0.2), '#4a5aa0', 0.25)
    room = dict(key='bar', name='The bar', size={'w': W, 'd': D, 'h': H}, model='sets/bar.glb', bgm='moon tower', light='indoor',
                camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 16}, fishStart={'x': start[0], 'y': 0, 'z': start[2]})
    finish('bar', S, room, {'shell': 2048, 'room': 2048, 'beyond': 512}, target=(W / 2, 0.6, D / 2))


def fixture(S, id, mn, mx, name, account, hit=None, look='none', noise=None):
    """Something solid Fish can put on record and bang on."""
    extra = {'name': name, 'look': look, 'account': account, 'hit': hit or [THEM('— *thunk*')]}
    if noise:
        extra['noise'] = noise
    return S.solid(id, mn, mx, **extra)


def fixture_piece(S, group, kit, at, facing, id, name, account, hit=None, look='none', noise=None, scale=1.0):
    """A kit piece Fish can put on record and bang on, solid where it's drawn (see towerkit.fit)."""
    extra = {'name': name, 'look': look, 'account': account, 'hit': hit or [THEM('— *thunk*')]}
    if noise:
        extra['noise'] = noise
    return T.piece(S, group, kit, at, facing, scale=scale, solid=id, **extra)


def fill(S, W, D, color='#ff9a70', energy=160.0, y=4.5):
    """A warm fill over the room and a little moonlight, so nothing is lost in the dark."""
    L.lamp_light('LGT_Fill', (W / 2, y, D * 0.6), color, energy, 2.0)
    L.sun('LGT_Moon', (0.4, -1.0, 0.2), '#4a5aa0', 0.25)


def room_data(key, name, W, D, H, start, distance=16):
    return dict(key=key, name=name, size={'w': W, 'd': D, 'h': H}, model=f'sets/{key}.glb', bgm='moon tower', light='indoor',
                camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': distance}, fishStart={'x': start[0], 'y': 0, 'z': start[2]})


def diner():
    """The diner off the first gallery: booths at shuttered windows over the bell shaft, an
    enamel counter with stools, coat hooks and a flip clock. Concept: MoonTower's bell-shaft diner."""
    S = L.reset(seed=22)
    m = T.tmat
    W, D, H = 12.0, 8.0, 3.8
    shell(S, W, D, H, 'tile_checker', 'crimson_panel', back='jade_enamel')
    for i, wx in enumerate((3.2, 8.2)):
        T.piece(S, 'room', 'window_tall', (wx, 0, 0.02), (0, 1))
        L.lamp_light(f'LGT_Window{i}', (wx, 2.0, 0.6), '#f7af63', 45.0, 0.5)
        S.glow((wx, 2.0, 0.25), '#f7af63', r=1.1, floor=0.0, reflect=False)
        loose(S, f'diner:table:{i}', 'diningTable', 'table_round_diner', (wx, 0, 1.55))
        for side in (-1, 1):
            T.piece(S, 'room', 'booth_bench', (wx + side * 1.15, 0, 1.55), (-side, 0), solid=f'booth-{i}-{side}')
        loose(S, f'diner:mug:{i}', 'mug', 'mug', (wx + 0.2, 0.77, 1.6))
        T.lantern(S, 'room', (wx, 2.3, 1.55), H)
        L.lamp_light(f'LGT_Booth{i}', (wx, 2.55, 1.55), '#ffc070', 55.0, 0.2)
        S.glow((wx, 2.6, 1.55), '#ffc070', r=0.8, floor=0.0, reflect=False)
    # The counter down the west side, its stools, the clock that flips.
    for z in (4.0, 6.0):
        T.piece(S, 'room', 'counter_enamel_2m', (0.75, 0, z), (1, 0))
    fixture(S, 'diner:counter', (0.40, 0, 2.98), (1.16, 1.08, 7.02), 'Counter', [FISH('Counter status: wiped. Recently.')], look='desk')
    T.piece(S, 'room', 'flip_clock', (0.75, 1.08, 4.6), (1, 0))
    # One half to eat here, one to take upstairs. Kept together on the serving counter.
    S.add('room', L.cylinder('SM_LunchPlate', (0.88, 1.08, 5.16), 0.24, 0.025, m('porcelain'), verts=20))
    bread = [(0.71, 5.09), (1.03, 5.09), (0.77, 5.30)]
    for name, outline, y, thickness, slot in [
        ('Bread', bread, 1.105, 0.035, 'paper'),
        ('Cheese', [(0.70, 5.10), (1.04, 5.08), (0.75, 5.32)], 1.140, 0.018, 'folder'),
        ('TopSlice', bread, 1.158, 0.036, 'shade_inner'),
    ]:
        S.add('room', L.slab('SM_Lunch' + name, outline, thickness, m(slot), y))
    parcel = [(0.71, 5.48), (0.98, 5.34), (1.04, 5.56), (0.77, 5.60)]
    S.add('room', L.slab('SM_WrappedHalf', parcel, 0.09, m('linen'), 1.08))
    S.add('room', L.quad('SM_WaxPaperFold', [(0.71, 1.171, 5.48), (0.98, 1.171, 5.34),
                                              (0.92, 1.19, 5.49), (0.83, 1.19, 5.52)], m('paper')))
    voice_spot(S, 'diner:lunch', (0.66, 1.06, 4.98), (1.29, 1.30, 5.60), kind='fixture', name='Lunch plate',
               talk=[FISH('One half for here. One to go.')], account=[FISH('Sandwich status: spoken for.')],
               hit=[[THEM('*The plate rattles.*')]])
    for z in (3.6, 4.7, 5.8, 6.8):
        loose(S, f'diner:counter-stool:{z}', 'barStool', 'stool_bar', (1.8, 0, z), (-1, 0))
    T.piece(S, 'room', 'coat_hooks', (W, 0, 2.3), (-1, 0))
    S.prop('diner:stool:0', 'stool', (5.6, 0, 5.2))
    S.prop('diner:bin:0', 'bin', (11.2, 0, 7.2))
    start = way_out(S, 'east', W, 5.4)
    S.npc('diner:cook', (0.8, 0, 2.46), (1, 0), sprite='cook',
          talk=[THEM('You can sit anywhere. Except where somebody is sitting.')])
    S.npc('diner:maddness', (5.0, 0, 2.6), (0, 1), sprite='girlAmber', talk=[THEM('How do you make sense of all of this! It\'s maddness!')])
    S.npc('diner:peace', (2.6, 0, 6.3), (-1, 0), sprite='residentSensing', talk=[THEM("They say some souls find peace here. I haven't")])
    fill(S, W, D)
    finish('diner', S, room_data('diner', 'The diner', W, D, H, start, 15), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, D / 2))


def lounge():
    """The television lounge off the first gallery: two storeys of crimson carpet, rust tub
    chairs facing sets that each show their own channel, green lamps, bean bags, and a gallery of
    doors above. Concept: MoonTower's television lounge."""
    S = L.reset(seed=23)
    m = T.tmat
    W, D, H = 16.0, 11.0, 7.0
    shell(S, W, D, H, 'carpet_scallop', 'crimson_panel', back='wallpaper_plum')
    for i, x in enumerate((2.6, 6.2, 9.8, 13.4)):
        T.piece(S, 'room', 'cabinet_tv', (x, 0, 0.45), (0, 1))
        channel = ('eye', 'corridor', 'wave', 'bellhop')[i]
        at = (x, 0.82, 0.45)
        movable(S, f'lounge:tv:{i}', 'channelTV', at,
                T.piece(S, None, 'crt_tv', at, remap={'screen': 'channel_' + channel}))
        S.solid(f'lounge:cabinet:{i}', (x - 0.53, 0, 0.18), (x + 0.53, 0.82, 0.73))
        glow = ('#7ab0c8', '#c070c8', '#70c890', '#c8a070')[i]
        L.lamp_light(f'LGT_Screen{i}', (x, 1.25, 1.1), glow, 35.0, 0.3)
    for i, (x, z) in enumerate(((2.6, 3.2), (6.2, 3.4), (9.8, 3.4), (13.4, 3.2), (4.4, 5.6), (11.6, 5.6))):
        loose(S, f'lounge:chair:{i}', 'armchair', 'tub_chair', (x, 0, z), (0, -1))
    for i, x in enumerate((4.4, 11.6)):
        loose(S, f'lounge:table:{i}', 'sideTable', 'table_side_brass', (x, 0, 3.4))
    for i, (x, z) in enumerate(((0.9, 2.0), (8.0, 1.6), (15.1, 2.0))):
        T.piece(S, 'room', 'lamp_floor_arc', (x, 0, z), (0, 1), solid=f'lamp-{i}')
        L.lamp_light(f'LGT_Lamp{i}', (x, 1.6, z + 0.6), '#d8f0a0', 55.0, 0.2)
        S.glow((x, 1.65, z + 0.6), '#d8f0a0', r=0.8, floor=0.0, reflect=False)
    # Bean bags: soft, and they move.
    for i, (x, z) in enumerate(((2.0, 7.6), (3.4, 8.6), (13.2, 8.0), (14.4, 7.0))):
        S.prop(f'lounge:pouf:{i}', 'pouf', (x, 0, z))
    # The gallery above: a walk of shut doors on the north wall, out of reach.
    S.add('room', L.box('SM_UpperWalk', (0, 3.6, 0), (W, 3.8, 1.8), m('floor_gallery'), faces=['top', 'south', 'bottom']))
    for x0 in range(0, 16, 2):
        S.add('room', L.beam('SM_UpperRail', (x0, 4.8, 1.75), (x0 + 2, 4.8, 1.75), 0.035, m('brass')))
        S.add('room', L.beam('SM_UpperPost', (x0, 3.8, 1.75), (x0, 4.8, 1.75), 0.02, m('iron_crimson'), verts=4))
    for x in (1.6, 4.8, 8.0, 11.2, 14.4):
        T.simple_door(S, 'room', (x, 3.8, 0.02), (0, 1), lit=x == 8.0)
    start = way_out(S, 'west', W, 8.0)
    S.npc('lounge:showing', (5.4, 0, 3.0), (0, -1), sprite='girlRose', talk=[THEM("Do you ever wonder what it's supposed to be showing?")])
    S.npc('lounge:static', (10.6, 0, 1.5), (0, -1), sprite='girlDusk', talk=[THEM("It's always static. But sometimes... I see faces in it.")])
    S.npc('lounge:furniture', (12.5, 0, 5.4), (0, 1), sprite='girlPlum', talk=[THEM("Do you ever feel like you're part of the furniture?")])
    S.npc('lounge:beanbags', (2.8, 0, 8.0), (0, 1), sprite='girlSea', talk=[THEM('The bean bags are softer than they look. Too soft, perhaps.')])
    S.npc('lounge:lookup', (8.0, 0, 6.0), (0, -1), sprite='npc2', talk=[THEM("You don't look up very much...")])
    S.npc('lounge:singer', (14.6, 0, 9.4), (0, 1), sprite='singer', talk=[THEM('la la lalala la la singing a happy tune')])
    fill(S, W, D, energy=200.0, y=5.5)
    finish('lounge', S, room_data('lounge', 'The television lounge', W, D, H, start, 18), {'shell': 2048, 'room': 2048, 'movable': 1536}, target=(W / 2, 0.6, D / 2))


def pool():
    """The pool off the first gallery: a tiled tank hung in the air on chains, steps up to its
    rim, a diving tower, dark teal tile and amber rails. Concept: MoonTower's suspended pool."""
    S = L.reset(seed=24)
    m = T.tmat
    W, D, H = 14.0, 10.0, 6.0
    shell(S, W, D, H, 'tile_checker', 'iron_crimson', back='plaster_dark', wainscot='tile_teal')
    x0, x1, z0, z1 = 3.0, 11.0, 1.6, 6.0
    bottom, rim, water = 0.9, 2.0, 1.7
    teal = m('tile_teal')
    # The tank: a floor, four walls, hung from the ceiling on chains.
    S.add('room', L.box('SM_TankFloor', (x0, bottom - 0.25, z0), (x1, bottom, z1), teal, faces=['top', 'bottom', 'south', 'east', 'west', 'north']))
    for name, mn, mx in (('N', (x0, bottom, z0), (x1, rim, z0 + 0.25)), ('S', (x0, bottom, z1 - 0.25), (x1, rim, z1)),
                         ('W', (x0, bottom, z0), (x0 + 0.25, rim, z1)), ('E', (x1 - 0.25, bottom, z0), (x1, rim, z1))):
        S.add('room', L.box(f'SM_TankWall{name}', mn, mx, teal))
        S.solid(f'tank-{name}', mn, mx)
    S.solid('tank-floor', (x0, bottom - 0.25, z0), (x1, bottom, z1))
    S.add('water', L.quad('SM_PoolWater', [(x0 + 0.25, water, z1 - 0.25), (x1 - 0.25, water, z1 - 0.25), (x1 - 0.25, water, z0 + 0.25), (x0 + 0.25, water, z0 + 0.25)],
                          L.mat_water('MAT_Water_Pool', deep='#09272c', shallow='#347944', crest='#c3ed30', glow=0.9)))
    S.water.append({'y': water, 'bottom': bottom, 'rings': [[[x0 + 0.25, z0 + 0.25], [x1 - 0.25, z0 + 0.25], [x1 - 0.25, z1 - 0.25], [x0 + 0.25, z1 - 0.25]]]})
    for x, z in ((x0 + 0.2, z0 + 0.2), (x1 - 0.2, z0 + 0.2), (x0 + 0.2, z1 - 0.2), (x1 - 0.2, z1 - 0.2)):
        S.add('room', L.beam('SM_TankChain', (x, rim, z), (x, H, z), 0.03, m('brass'), verts=4))
    for zz in (z0, z1):
        S.add('room', L.beam('SM_TankRail', (x0, rim + 0.9, zz), (x1, rim + 0.9, zz), 0.03, m('brass')))
    # Steps up to the rim at the east end, and the diving tower at the west.
    for i, h in enumerate((0.5, 1.0, 1.5)):
        mn, mx = (x1 + 0.1 + (2 - i) * 0.7, 0, 3.0), (x1 + 0.1 + (3 - i) * 0.7, h, 4.6)
        S.add('room', L.box(f'SM_Step{i}', mn, mx, teal, faces=['top', 'south', 'east', 'west', 'north']))
        S.solid(f'step-{i}', mn, mx)
    T.piece(S, 'room', 'diving_board', (1.6, 0, 3.8), (1, 0))
    S.solid('diving-tower', (1.0, 0, 3.15), (2.3, 6.4, 4.45))
    T.piece(S, 'room', 'number_plate_wall', (7.0, 3.2, 0.02), (0, 1), scale=2.0)
    for i, x in enumerate((4.0, 7.0, 10.0)):
        L.lamp_light(f'LGT_Pool{i}', (x, water - 0.3, 3.8), '#cbe72b', 65.0, 0.6)
        T.lantern(S, 'room', (x, 4.4, 7.6), H)
        L.lamp_light(f'LGT_Amber{i}', (x, 4.6, 7.6), '#ffb860', 70.0, 0.2)
        S.glow((x, 4.7, 7.6), '#ffb860', r=0.8, floor=0.0, reflect=False)
    # The plant from Room 702, poolside, and the bucket it's watered from (src/set/cases.ts).
    S.prop('pool:bucket:0', 'bucket', (10.35, 0, 6.7))
    S.prop('pool:plant', 'poolPlant', (9.4, 0, 6.5), always=True)
    start = way_out(S, 'west', W, 7.6)
    S.npc('pool:sun', (6.0, 0, 7.4), (0, -1), sprite='girlMoss', talk=[THEM('Do you remember the sun?')])
    fill(S, W, D, color='#70b0c0', energy=150.0, y=5.0)
    finish('pool', S, room_data('pool', 'The pool', W, D, H, start, 16), {'shell': 2048, 'room': 2048, 'water': 512}, target=(W / 2, 0.8, D / 2))


def lostproperty():
    """Lost property off the second gallery: pipe shelving of luggage, hats and hat boxes, coats on
    racks, umbrellas full of keys hanging upside down, and the claims counter by the door.
    Concept: MoonTower's lost property."""
    S = L.reset(seed=25)
    m = T.tmat
    W, D, H = 14.0, 10.0, 4.5
    shell(S, W, D, H, 'floor_gallery', 'wallpaper_plum')
    # Shelving against the back wall and two free-standing rows, aisles between.
    rows = [(x, 0.45, (0, 1)) for x in (1.4, 3.5, 5.6, 7.7, 9.8)] + [(x, 4.2, (0, 1)) for x in (2.2, 4.3)] + [(x, 4.2, (0, 1)) for x in (8.0, 10.1)]
    for i, (x, z, f) in enumerate(rows):
        T.piece(S, 'room', 'shelf_pipe_2m', (x, 0, z), f)
        for tier, top in enumerate((0.42, 1.15, 1.88)):
            S.solid(f'shelf-{i}-{tier}', (x - 1, top - .08, z - .32), (x + 1, top, z + .32),
                    name='Shelf', look='shelf', account=[FISH("Shelf status: full of somebody's things."), FISH('Owners: unaccounted for.')],
                    hit=[THEM('— The shelf rattles.')], noise='Crash')
        for j, (dx, h, what) in enumerate(((-0.55, 0.42, 'trunk_luggage'), (0.45, 0.42, 'suitcase'), (-0.4, 1.15, 'hat_box'),
                                           (0.3, 1.15, 'hat_brim'), (0.6, 1.88, 'hat_box'), (-0.3, 1.88, 'suitcase'))):
            if (i + j) % 5 != 3:
                kind = {'trunk_luggage': 'hotelTrunk', 'suitcase': 'suitcase', 'hat_box': 'hatbox', 'hat_brim': 'brimHat'}[what]
                loose(S, f'lostproperty:shelf:{i}:item:{j}', kind, what, (x + dx, h, z), f, scale=.85)
    for i, x in enumerate((6.4, 10.2)):
        loose(S, f'lostproperty:coat-rack:{i}', 'coatRack', 'coat_rack', (x, 0, 7.4 if i else 2.6))
    # Umbrellas hanging upside down from the ceiling, full of keys.
    for i, (x, z) in enumerate(((2.0, 2.4), (5.0, 6.6), (7.2, 2.6), (9.6, 6.4), (11.8, 3.0), (3.6, 8.2), (8.4, 8.6))):
        T.piece(S, 'room', 'umbrella_hanging', (x, H, z), (0, 1), scale=0.85)
        for k in range(3):
            T.piece(S, 'room', 'key_hanging', (x + 0.35 * math.cos(k * 2.1), H - 1.2, z + 0.35 * math.sin(k * 2.1)), (0, 1), scale=0.6)
    # The claims counter by the door, its bell and the cubbies behind it.
    for z in (6.4, 8.4):
        T.piece(S, 'room', 'counter_enamel_2m', (12.2, 0, z), (-1, 0))
    fixture(S, 'lostproperty:counter', (11.79, 0, 5.38), (12.55, 1.08, 9.42), 'Claims counter',
            [FISH('Counter status: claims.'), FISH('Nobody behind it.')], look='desk')
    T.piece(S, 'room', 'bell_desk', (12.2, 1.08, 7.4), (-1, 0))
    fixture(S, 'lostproperty:bell', (11.78, 1.08, 7.25), (12.35, 1.32, 7.55), 'Claims bell',
            [FISH('The bell is still waiting to be claimed.')], hit=[THEM('— *ding*')], noise='Bell1')
    T.piece(S, 'room', 'cubby_wall', (W - 0.22, 0, 7.4), (-1, 0), solid='cubbies')
    for i in range(3):
        L.lamp_light(f'LGT_Aisle{i}', (2.5 + i * 4.5, 3.6, 5.6), '#ffc890', 80.0, 0.6)
    T.piece(S, 'room', 'lamp_wall_green', (W, 2.6, 6.0), (-1, 0))
    L.lamp_light('LGT_Claims', (W - 0.9, 2.4, 6.0), '#c8f0a0', 60.0, 0.2)
    S.glow((W - 0.6, 2.45, 6.0), '#c8f0a0', r=0.8, floor=0.0, reflect=False)
    for i, (x, z) in enumerate(((6.6, 8.6), (7.4, 8.9))):
        S.prop(f'lostproperty:crate:{i}', 'crate', (x, 0, z))
    start = way_out(S, 'west', W, 7.6)
    S.npc('lostproperty:lost', (6.3, 0, 5.6), (0, 1), sprite='girlFrost', talk=[THEM("I lost something here. Can't remember what.")])
    fill(S, W, D)
    finish('lostproperty', S, room_data('lostproperty', 'Lost property', W, D, H, start, 16), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, D / 2))


def laundry():
    """The laundry off the second gallery: a tall room of iron walkways, cobalt washers, linen
    strung across, a green-lit counter and a giant pink draped face under a spotlight.
    Concept: MoonTower's laundry gallery."""
    S = L.reset(seed=26)
    m = T.tmat
    W, D, H = 14.0, 10.0, 7.0
    shell(S, W, D, H, 'floor_gallery', 'crimson_panel', back='plaster_dark')
    for i, x in enumerate((2.0, 3.1, 4.2, 5.3, 6.4, 7.5)):
        fixture_piece(S, 'room', 'washer', (x, 0, 0.5), (0, 1), f'laundry:washer:{i}', 'Washer',
                      [FISH('Washer status: spinning.'), FISH('It always is.')], look='cabinet', hit=[THEM('— *clang*. The drum keeps going.')], noise='Knock')
    for i, (x, z, what) in enumerate(((9.3, 2.2, 'bin_laundry'), (10.8, 2.0, 'cart_linen'), (3.0, 6.8, 'cart_linen'))):
        loose(S, f'laundry:{what}:{i}', 'linenCart' if what == 'cart_linen' else 'laundryBin', what, (x, 0, z))
    # Iron walkways up the back wall: out of reach, linen strung below them.
    for y in (3.6, 6.0):
        S.add('room', L.box('SM_Walkway', (0, y - 0.15, 0), (W, y, 1.6), m('iron_crimson'), faces=['top', 'south', 'bottom']))
        for x0 in range(0, 14, 2):
            S.add('room', L.beam('SM_WalkRail', (x0, y + 1.0, 1.55), (x0 + 2, y + 1.0, 1.55), 0.03, m('brass')))
            S.add('room', L.beam('SM_WalkPost', (x0, y, 1.55), (x0, y + 1.0, 1.55), 0.02, m('iron_crimson'), verts=4))
    for j, z in enumerate((2.6, 5.2)):
        S.add('room', L.beam('SM_Line', (0, 4.2, z), (W, 4.2, z), 0.01, m('linen'), verts=4))
        for i in range(9):
            T.piece(S, 'room', 'towel_hanging', (1.0 + i * 1.5 + j * 0.6, 4.2, z), (0, 1), scale=1.2)
    # The counter, lit green.
    T.piece(S, 'room', 'counter_enamel_2m', (2.0, 0, 8.6), (0, -1))
    fixture(S, 'laundry:counter', (1.0, 0, 8.2), (3.0, 1.08, 9.0), 'Counter', [FISH('Counter status: a bell, a ticket.'), FISH('The ticket says COLLECT AFTER.')], look='desk')
    loose(S, 'laundry:towels', 'towels', 'towel_stack', (1.6, 1.08, 8.6))
    T.piece(S, 'room', 'lamp_wall_green', (0, 2.5, 8.6), (1, 0))
    L.lamp_light('LGT_Counter', (0.8, 2.3, 8.6), '#a0f080', 90.0, 0.2)
    S.glow((0.5, 2.35, 8.6), '#a0f080', r=0.9, floor=0.0, reflect=False)
    # A giant face under pink sheets, in the corner, under a spotlight.
    pink = L.mat_cloth('MAT_Cloth_PinkSheet', '#c8407a')
    S.add('room', L.blob('SM_DrapedHead', (11.6, 1.4, 6.6), (1.5, 1.6, 1.2), pink, seg=24, rings=16))
    S.add('room', L.blob('SM_DrapedNose', (11.4, 1.5, 7.7), (0.3, 0.45, 0.35), pink, seg=10, rings=8))
    for dx in (-0.55, 0.45):
        S.add('room', L.blob('SM_DrapedBrow', (11.5 + dx, 2.1, 7.55), (0.4, 0.14, 0.2), pink, seg=10, rings=6))
    S.add('room', L.blob('SM_DrapedHem', (11.6, 0.15, 6.8), (1.9, 0.3, 1.5), pink, seg=24, rings=8))
    # Solid as drawn: a dome round the head, from the floor.
    dome = [(11.6 + 1.5 * math.cos(la) * math.cos(lo), max(0.0, 1.4 + 1.6 * math.sin(la)), 6.6 + 1.2 * math.cos(la) * math.sin(lo))
            for la in (math.radians(d) for d in (-61, -40, -20, 0, 20, 40, 60, 80)) for lo in (math.radians(d) for d in range(0, 360, 30))]
    S.hull('laundry:hem', [(11.6 + 1.9 * math.cos(a) * k, y, 6.8 + 1.5 * math.sin(a) * k) for a in (math.radians(d) for d in range(0, 360, 30))
                           for y, k in ((0.0, 1.0), (0.3, 0.9), (0.45, 0.6))])
    S.hull('laundry:face', dome + [(11.6, 3.0, 6.6)], name='Sheet', look='none',
           account=[FISH('Sheet status: over something.'), FISH('Something: a face. Accounted.')], hit=[THEM('— Under the sheet, something breathes in.')])
    L.lamp_light('LGT_Spot', (11.4, 6.0, 8.6), '#ff70b0', 260.0, 0.3)
    start = way_out(S, 'west', W, 4.8)
    S.npc('laundry:wheel', (7.6, 0, 6.6), (0, 1), sprite='sheet', talk=[THEM('The wheel spins. And spins. And spins. Forever.')])
    fill(S, W, D, energy=170.0, y=5.5)
    finish('laundry', S, room_data('laundry', 'The laundry', W, D, H, start, 17), {'shell': 2048, 'room': 2048}, target=(W / 2, 0.8, D / 2))


def garden():
    """Spirits Garden. Pale bells hang over copper-edged herb beds, along a single carpeted aisle."""
    import random
    import bmesh
    S = L.reset(seed=73)
    rng = random.Random(73)
    m = T.tmat
    W, D, H = 14, 8, 4.8
    shell(S, W, D, H, None, 'jade_enamel', back='plaster_dark')
    # Give the aisle its own floor faces so light bakes onto the carpet pile.
    lines = [(0, 3.29, 'floor_gallery'), (3.29, 3.35, 'brass'), (3.35, 5.65, 'oxblood'),
             (5.65, 5.71, 'brass'), (5.71, D, 'floor_gallery')]
    for a, b, slot in lines:
        S.add('room', L.quad('SM_Aisle_' + slot, [(0, 0, b), (W, 0, b), (W, 0, a), (0, 0, a)], m(slot)))
    for x in (2.6, 6.8, 10.4, 13.1):
        L.lamp_light('LGT_Aisle', (x, 3.2, 4.0), '#ffdbbb', 175, 0.9)
    leaf = L.mat_patch('MAT_Leaf', ['#264932', '#1d3826', '#45613a', '#789250'], 9.0, 0.32)
    petal = L.mat_patch('MAT_CreamPetal', ['#c6a777', '#f0deb4', '#ffe8bc'], 8.0, 0.22)
    pollen = L.mat_patch('MAT_Pollen', ['#d7a13c', '#b68421', '#f5d56c'], 10, 0.20)
    bm = bmesh.new()

    def blade(start, end, width, mat, lift=0.0):
        # A folded lanceolate leaf or petal with a raised midrib.
        sx, sy, sz = start
        ex, ey, ez = end
        dx, dz = ex - sx, ez - sz
        ln = max(0.001, math.hypot(dx, dz))
        mx, my, mz = sx + 0.56 * dx, sy + 0.56 * (ey - sy), sz + 0.56 * dz
        vs = [bm.verts.new(L.B(*pt)) for pt in (start, (mx-dz/ln*width, my, mz+dx/ln*width),
                                                    (mx, my+lift, mz), end, (mx+dz/ln*width, my, mz-dx/ln*width))]
        for tri in [(0, 1, 2), (1, 3, 2), (3, 4, 2), (4, 0, 2)]:
            bm.faces.new([vs[i] for i in tri]).material_index = mat

    def rosette(x, y, z, size, bloom=False):
        for j in range(6 if bloom else 7):
            a = j * (math.tau/6 if bloom else 2.4) + rng.uniform(-0.13, 0.13)
            r = size * rng.uniform(0.7, 1.04)
            blade((x, y, z), (x+r*math.cos(a), y+r*(0.25 if bloom else rng.uniform(0.25, 1.0)),
                               z+r*math.sin(a)), r*(0.42 if bloom else 0.23), 2 if bloom else 0, r*0.21)

    for i, (x0, z0, x1, z1) in enumerate([(0.1, 0.02, 13.9, 1.75), (0.6, 6.42, 5.2, 7.94), (8, 6.42, 13.8, 7.94)]):
        S.add('room', L.box('SM_RaisedBed', (x0, 0, z0), (x1, 0.62, z1), m('jade_enamel'), bevel=0.06))
        S.add('room', L.box('SM_BedRim', (x0, 0.56, z0), (x1, 0.62, z1), m('brass')))
        S.add('room', L.box('SM_Earth', (x0+0.06, 0.62, z0+0.05), (x1-0.06, 0.65, z1-0.05), m('wood_dark')))
        S.solid('bed-' + str(i), (x0, 0, z0), (x1, 0.65, z1))
        x = x0 + 0.43
        while x < x1-0.25:
            z = (z0+z1)*0.5+rng.uniform(-0.24, 0.24)
            rosette(x, 0.64, z, rng.uniform(0.55, 0.90))
            if rng.random() < 0.78:
                rosette(x, rng.uniform(0.82, 1.01), z, rng.uniform(0.16, 0.32), True)
            x += rng.uniform(0.43, 0.62)

    # Each bell grows off a climbing stalk; its far petals fold down about the stamens.
    for i, (x, z, high, radius) in enumerate([(1.7, 0.8, 3.3, 0.65), (4.0, 1.0, 4.1, 0.85),
                                                (6.1, 0.95, 3.4, 0.64), (9.6, 1.25, 3.7, 0.94),
                                                (12.0, 0.7, 4.15, 0.74)]):
        crown = (x+0.35, high, z+0.28)
        S.add('flowers', L.beam('SM_Stalk', (x, 0.63, z), crown, 0.043, leaf))
        for j in range(5):
            a = j*2.4
            y = 0.95+j*0.41
            blade((x, y, z), (x+0.68*math.cos(a), y+0.59, z+0.55*math.sin(a)), 0.22, 0, 0.13)
        for j in range(7):
            a = j*math.tau/7+0.23*i
            blade(crown, (crown[0]+radius*math.cos(a), high-0.78, crown[2]+radius*math.sin(a)), radius*0.41, 1, 0.22)
        for j in range(5):
            a = j*math.tau/5
            S.add('flowers', L.beam('SM_Stamen', crown, (crown[0]+0.12*math.cos(a), high-0.88, crown[2]+0.12*math.sin(a)), 0.035, pollen))

    S.add('flowers', L.mesh_obj('SM_FoldedFoliage', bm, [leaf, petal, pollen]))
    for i, x in enumerate([2.9, 7.7, 12.8]):
        T.piece(S, 'room', 'lamp_wall_green', (x, 2.72, 0.02), (0, 1))
        L.lamp_light('LGT_Grow' + str(i), (x, 2.6, 0.82), '#ffda85', 145, 0.45)
    start = way_out(S, 'west', W, 4.45, 'corridor')
    S.npc('garden:stir', (10.0, 0, 4.45), (-1, 0), sprite='stir', talk=[THEM('Hey, dawg.')])
    fill(S, W, D, '#e6ca91', 220)
    finish('garden', S, room_data('garden', 'Spirits Garden', W, D, H, start, 14.5),
           {'room': 1536, 'shell': 1024, 'flowers': 1536}, target=(8, 0.6, 4.1))


def corridor():
    """The guest corridor off the third gallery: numbered doors, an ice machine in an alcove, lamps,
    running on past the light both ways. Concept: CMT's guest corridor, MoonTower's seventh floor."""
    S = L.reset(seed=27)
    m = T.tmat
    W, D, H = 26.0, 6.4, 3.4
    # The corridor runs on past both ends; only the near end has its door back to the atrium.
    S.add('room', L.quad('SM_Floor', [(-8, 0, D), (W + 8, 0, D), (W + 8, 0, 0), (-8, 0, 0)], m('floor_gallery')))
    S.add('room', L.quad('SM_Runner', [(-8, 0.01, 4.0), (W + 8, 0.01, 4.0), (W + 8, 0.01, 2.0), (-8, 0.01, 2.0)], m('oxblood')))
    S.add('shell', L.box('SM_WallN', (-8, 0, -0.4), (W + 8, H, 0), m('wallpaper_plum'), faces=['south', 'top']))
    S.add('shell', L.box('SM_WainscotN', (-8, 0, 0), (W + 8, 1.0, 0.04), m('wood_dark'), faces=['south', 'top']))
    S.add('shell', L.box('SM_WallW', (-0.4, 0, 0), (0, H, D), m('wallpaper_plum'), faces=['east', 'top']))
    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    S.solid('wall-n', (-1, 0, -1), (W + 1, H, 0))
    S.solid('wall-w', (-1, 0, 0), (0, H, D))
    S.solid('wall-e', (W, 0, 0), (W + 1, H, D))  # Past here it's dark; the dark is a wall.
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))
    shut = [FISH('Door status: locked.'), FISH('Somebody is breathing against it.')]
    behind = {door: key for key, (_, door, _) in GUEST_ROOMS.items()}
    for i, x in enumerate(range(3, 33, 3)):
        if i == 3:
            T.guest_door(S, 'room', (x, 0, 0.02), (0, 1))
            S.door((x - 0.55, -0.5, -0.2), (x + 0.55, 2.0, 0.35), 'garden')
            S.entrance('garden', (x, 0, 1.3), (0, 1))
            continue
        if i in behind:
            # Open: a guest room is through here.
            T.piece(S, 'room', 'door_guest_frame', (x, 0, 0.02), (0, 1))
            S.add('room', L.box('SM_Doorway', (x - 0.5, 0, -0.3), (x + 0.5, 2.24, -0.05), L.mat_flat('MAT_Void', '#030205', 0.05), faces=['south']))
            S.door((x - 0.55, -0.5, -0.2), (x + 0.55, 2.0, 0.35), behind[i])
            S.entrance(behind[i], (x, 0, 1.3), (0, 1))
            continue
        T.guest_door(S, 'room', (x, 0, 0.02), (0, 1)) if x < W else T.simple_door(S, 'beyond', (x, 0, 0.02), (0, 1))
        if x < W:
            fixture(S, f'corridor:door:{i}', (x - 0.55, 0, 0.0), (x + 0.55, 2.3, 0.25), f'Room {700 + i}', shut, look='none',
                    hit=[THEM('— *knock knock*'), THEM('— Nobody answers. The breathing stops.')], noise='Knock')
        lx = x + 1.5
        T.sconce(S, 'room' if lx < W else 'beyond', (lx, 2.1, 0.02), (0, 1))
        L.lamp_light(f'LGT_Hall{i}', (lx, 2.0, 0.6), '#e8d0a0', 70.0 if lx < W else 20.0, 0.15)
    fixture_piece(S, 'room', 'ice_machine', (16.5, 0, 0.45), (0, 1), 'ice-machine', 'Ice machine',
                  [FISH('Ice status: still waiting for the next cube.')])
    S.prop('corridor:bin:0', 'bin', (17.4, 0, 0.6))
    start = way_out(S, 'west', W, 3.0)
    S.npc('corridor:walls', (11.2, 0, 1.0), (0, -1), sprite='npc2dusk', talk=[THEM('They say the walls have ears. And mouths. And eyes.')])
    fill(S, W, D, energy=220.0, y=4.0)
    finish('corridor', S, room_data('corridor', 'The guest corridor', W, D, H, start, 15), {'shell': 2048, 'room': 2048, 'beyond': 512}, target=(8.0, 0.6, D / 2))


# --- Guest rooms --------------------------------------------------------------------------------
# MoonTower's guest rooms (built by its build_guest_rooms.py from the creator's paintings), brought
# in whole: re-materialled with the drawn plates and their own painted surfaces, cut open on the
# camera's side, baked like every other set. Their door is in the north wall, onto the corridor.
GUEST_ROOMS = {
    # key: (MoonTower room, the corridor door it is behind, how high to cut it open)
    'songwriter': ('songwriter', 0, None),
    'nightclerk': ('ledger', 1, None),
    'porch': ('porch', 2, 3.1),  # Under the porch's own roof, or the camera sees only the roof.
    'doublebooking': ('split', 4, None),
    'insomniac': ('pit', 5, None),
}
GUEST_MANIFEST = None


def guest_room(key):
    import json
    import bmesh
    import bpy
    global GUEST_MANIFEST
    if GUEST_MANIFEST is None:
        GUEST_MANIFEST = json.load(open(os.path.join(T.KIT, 'rooms', 'rooms_manifest.json')))
    src, _, cut_at = GUEST_ROOMS[key]
    info = GUEST_MANIFEST[src]
    S = L.reset(seed=30 + len(key))
    lo, hi = info['footprint']['min'], info['footprint']['max']
    ox, oz = 1.0 - lo[0], 0.4 - lo[2]
    W, D, H = hi[0] - lo[0] + 2.0, hi[2] - lo[2] + 0.8, info['height']
    meshes = T.piece(S, None, f'rooms/{src}', (ox, 0, oz), (0, 1))
    # Open the room like a dollhouse: no ceiling, and every wall face that looks out into nothing
    # goes. A wall's inside face stays, so the far walls show and the near ones, facing away from
    # the camera, aren't drawn.
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    whole = bmesh.new()
    for ob in meshes:
        whole.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(whole)
    for ob in meshes:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.faces.ensure_lookup_table()
        cut = []
        for f in bm.faces:
            c = f.calc_center_median()
            if c.z > (cut_at or H - 0.5):  # Blender z is game height
                cut.append(f)
                continue
            n = f.normal
            if abs(n.z) < 0.5 and f.calc_area() > 0.02:
                hit = tree.ray_cast(c + n * 0.02, Vector(n), 30.0)
                if hit[0] is None:
                    cut.append(f)
        bmesh.ops.delete(bm, geom=cut, context='FACES')
        bm.to_mesh(ob.data)
        bm.free()
    S.add('room', *meshes)
    # Its colliders: boxes, some turned and some tipped (ramps). MoonTower is walked, not jumped
    # about, so its furniture is often solid higher than it's drawn: bring those tops down to it.
    def drawn_top(cx, cz, sx, sz, yaw, y0, y1):
        # Only where most of it is drawn over: a railing's bars, mostly missed, keep their height.
        hits, n_all = [], 0
        nx, nz = max(2, round(sx / 0.1)), max(2, round(sz / 0.1))
        for a in range(nx):
            for b in range(nz):
                lx, lz = (a + 0.5) / nx * sx - sx / 2, (b + 0.5) / nz * sz - sz / 2
                gx, gz = cx + lx * math.cos(yaw) + lz * math.sin(yaw), cz - lx * math.sin(yaw) + lz * math.cos(yaw)
                loc, n, _, _ = tree.ray_cast(Vector((gx, -gz, y1 + 0.05)), Vector((0, 0, -1)), y1 - y0 + 0.05)
                n_all += 1
                if loc is not None and n.z > 0.3 and loc.z > y0 + 0.15:
                    hits.append(loc.z)
        return max(hits) if len(hits) >= 0.6 * n_all else None

    boxes = []
    for i, (cx, cy, cz, sx, sy, sz, yaw, pitch) in enumerate(info['colliders']):
        cx, cz = cx + ox, cz + oz
        y0, y1 = cy - sy / 2, cy + sy / 2
        if y1 > 0.15 and y1 < H - 0.6 and abs(pitch) < 1e-4:
            top = drawn_top(cx, cz, sx, sz, yaw, y0, y1)
            if top is not None and top < y1 - 0.25:
                y1 = max(y0 + 0.1, top)
                cy, sy = (y0 + y1) / 2, y1 - y0
        if abs(yaw) < 1e-4 and abs(pitch) < 1e-4:
            mn, mx = (cx - sx / 2, cy - sy / 2, cz - sz / 2), (cx + sx / 2, cy + sy / 2, cz + sz / 2)
            S.solid(f'{key}-{i}', mn, mx)
            boxes.append((mn, mx))
            continue
        pts = []
        for dx in (-sx / 2, sx / 2):
            for dy in (-sy / 2, sy / 2):
                for dz in (-sz / 2, sz / 2):
                    y1, z1 = dy * math.cos(pitch) - dz * math.sin(pitch), dy * math.sin(pitch) + dz * math.cos(pitch)
                    x2, z2 = dx * math.cos(yaw) + z1 * math.sin(yaw), -dx * math.sin(yaw) + z1 * math.cos(yaw)
                    pts.append((cx + x2, cy + y1, cz + z2))
        S.hull(f'{key}-{i}', pts)
    # What MoonTower leaves to the rest of its tower, the room needs itself. The wall with the door
    # in it belongs to MoonTower's corridor: put it back either side of the door.
    inner = min(mn[2] for mn, mx in boxes if mx[1] <= 0.05 and mn[1] < 0)  # the floor's north edge
    S.solid('edge-door-w', (-1, -0.5, inner - 0.4), (ox - 0.55, H + 3, inner))
    S.solid('edge-door-e', (ox + 0.55, -0.5, inner - 0.4), (W + 1, H + 3, inner))
    # A window is a hole between a sill and a lintel, and Fish can hop onto a sill: glaze it.
    for i, (a0, a1) in enumerate(boxes):
        for b0, b1 in boxes:
            same = all(abs(a0[k] - b0[k]) < 0.03 and abs(a1[k] - b1[k]) < 0.03 for k in (0, 2))
            if same and a0[1] < 0.05 and a1[1] + 0.05 < b0[1]:
                S.solid(f'edge-glass-{i}', (a0[0], a1[1], a0[2]), (a1[0], b0[1], a1[2]))
    # And the ceiling, cut away so the camera sees in, is still there: nobody climbs over a wall.
    S.solid('edge-ceiling', (-1, H, -1), (W + 1, H + 0.3, D + 1))
    S.solid('edge-under', (-1, -40, -1), (W + 1, -39, D + 1))  # Far below the pit: a floor to land back from.
    whole.free()
    for i, l in enumerate(info['lights']):
        x, y, z = l['pos']
        r, g, b = l['color']
        L.lamp_light(f'LGT_Guest{i}', (x + ox, y, z + oz), '#%02x%02x%02x' % (int(r * 255), int(g * 255), int(b * 255)), 45.0 * l['energy'], 0.2)
        S.glow((x + ox, y, z + oz), '#%02x%02x%02x' % (int(r * 255), int(g * 255), int(b * 255)), r=0.7, floor=0.0, reflect=False)
    # What MoonTower's guest left behind, each with what MoonTower has it say: things to examine,
    # not solid (the room's own colliders already hold the furniture they sit on).
    for i, it in enumerate(info['interactables']):
        x, y, z = it['pos']
        if any(ln['speaker'] in ('STEVE', 'STIR') for ln in it['lines']):
            continue
        lines = [THEM(ln['text']) for ln in it['lines']]
        box = {'min': dict(zip('xyz', (x + ox - 0.3, max(0.0, y - 0.6), z + oz - 0.3))), 'max': dict(zip('xyz', (x + ox + 0.3, y + 0.3, z + oz + 0.3)))}
        S.spots.append({'id': f'{key}:{it["id"]}', 'kind': 'fixture', 'name': it['prompt'], 'box': box,
                        'talk': lines[:1], 'account': lines, 'hit': [[THEM('— *thunk*')]]})
    # What the hotel adds to a guest room: the Porch's listing, on the wall by its door, still
    # lists the plant that has gone down to the pool (src/set/cases.ts).
    if key == 'porch':
        S.prop('porch:listing', 'listing', (ox + 1.25, 1.15, inner + 0.05), bolted=True, always=True)
        # Loose things about the room for the fight with Room 702's Inventory (src/set/inventory.ts):
        # something to throw, write off and put in a glare's way. Game coordinates, on the floor.
        for pid, kind, x, z in [('porch:stool:0', 'stool', 2.2, 1.4), ('porch:stool:1', 'stool', 8.6, 1.2), ('porch:pouf:0', 'pouf', 5.6, 2.6), ('porch:pouf:1', 'pouf', 10.2, 3.0), ('porch:crate:0', 'crate', 2.0, 3.0), ('porch:crate:1', 'crate', 9.8, 6.0), ('porch:bucket:0', 'bucket', 7.0, 1.4), ('porch:bucket:1', 'bucket', 2.6, 8.6), ('porch:bin:0', 'bin', 6.2, 8.8)]:
            S.prop(pid, kind, (x, 0.0, z), always=True)
    door_at = (ox, 0, oz + 0.05)
    S.door((door_at[0] - 0.55, -0.5, door_at[2] - 0.6), (door_at[0] + 0.55, 2.0, door_at[2] + 0.45), 'corridor')
    S.entrance('corridor', (door_at[0], 0, door_at[2] + 1.4), (0, 1))
    L.lamp_light('LGT_Fill', (W / 2, H + 1.5, D * 0.6), '#ff9a70', 90.0, 2.0)
    L.sun('LGT_Moon', (0.4, -1.0, 0.2), '#4a5aa0', 0.2)
    room = room_data(key, info['title'], W, D, H, (door_at[0], 0, door_at[2] + 1.4), 15)
    finish(key, S, room, {'room': 2048}, target=(W / 2, 0.6, D / 2))


def finish(key, S, room, sizes, views=(), target=None):
    if not JSON_ONLY:
        os.makedirs(OUT, exist_ok=True)
        if PREVIEW:
            ink.install(key, S.groups)
            for objects in S.groups.values():
                for ob in objects:
                    ink.mapping(ob)
            cam = room['camera']
            for a, k in views:
                p = T.polar(C, R_WALL - 2.2, deg(a), level_y(k))
                turned_preview(os.path.join(OUT, f'{key}-preview-{a}-{k}.png'), (p[0], p[1] + 0.7, p[2]), a, cam)
            if target:
                L.preview(os.path.join(OUT, f'{key}-preview.png'), target, cam['distance'], cam['pitchDeg'], cam['fovDeg'], size=(960, 600))
        else:
            prop_origins = {p['setMesh']: tuple(p['at'][axis] for axis in 'xyz') for p in S.props if 'setMesh' in p}
            if prop_origins:
                sizes = {'movable': 1024, **sizes}
                # Bake the room first, with every movable object hidden from its light bake.
                S.groups['movable'] = S.groups.pop('movable')
            ink.render_set(key, S.groups, sizes, OUT, None, None, False, FAST, prop_origins)
    if room:
        S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', f'{key}.json'), **room)


def turned_preview(path, target, a_deg, cam, size=(960, 540), samples=24):
    """Render what the turning camera sees with Fish standing at target, at angle a round C."""
    import bpy
    sc = bpy.context.scene
    data = bpy.data.cameras.new('CAM_Turning')
    data.angle_y = math.radians(cam['fovDeg'])
    data.sensor_fit = 'VERTICAL'
    data.clip_start = 2.5
    ob = bpy.data.objects.new('CAM_Turning', data)
    sc.collection.objects.link(ob)
    p = math.radians(cam['pitchDeg'])
    reach = math.cos(p) * cam['distance']
    a = math.radians(a_deg)
    eye = (target[0] - math.cos(a) * reach, target[1] + math.sin(p) * cam['distance'], target[2] - math.sin(a) * reach)
    ob.location = L.B(*eye)
    ob.rotation_euler = (L.B(*target) - L.B(*eye)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ob)
    print('preview', os.path.relpath(path, L.ROOT))


if __name__ == '__main__':  # business.py borrows the room helpers above
    if 'lobby' in WHICH:
        lobby()
    for key, build in (('bar', bar), ('diner', diner), ('lounge', lounge), ('pool', pool), ('lostproperty', lostproperty),
                       ('laundry', laundry), ('corridor', corridor), ('garden', garden)):
        if key in WHICH:
            build()
    for key in GUEST_ROOMS:
        if key in WHICH:
            guest_room(key)
