"""Rooms inside: Fish's home, the Uhh's house, the elevator room and the chamber inside the face.

python tools/blender/interiors.py [home|house6|elevator|faceroom] [--preview] [--fast] [--art-only]
  home       inside Fish's own pink house
  house6     the Uhh's house: modelled around the colliders in src/set/room.ts
  elevator   the Moon Tower's lift lobby
  faceroom   the chamber behind the big face in Fishland 3
  --preview  render a preview from the game camera instead of baking
  --fast     low bake samples and sizes, for checking layout
  --art-only regenerate visual assets without rewriting room data

The seven ordinary houses are in houses.py.
Writes public/sets/<set>.glb, and src/set/rooms/<set>.json for all but the Uhh's house.
"""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
import fbqlib as L  # noqa: E402
import interior_materials as ink  # noqa: E402

PREVIEW = '--preview' in sys.argv
JSON_ONLY = '--json' in sys.argv  # Rewrite the rooms' JSON without rendering or baking.
FAST = '--fast' in sys.argv
WHICH = [a for a in sys.argv[1:] if not a.startswith('--')] or ['house6', 'home', 'elevator', 'faceroom']
OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')


from domekit import Dome, facing_in, ribs, sconce, wall_normal, wall_point, wall_t, window  # noqa: E402,F401


# --- The Uhh's house -----------------------------------------------------------------------------
def uhh_house():
    """Modelled around the boxes in src/set/room.ts, which stay the colliders."""
    S = L.reset(seed=6)
    W, D, H = 14.0, 8.0, 4.5
    LOFT = 3.0

    plaster = L.mat_patch('MAT_Plaster_InPinkUhh', ['#7a2264', '#8e2a72', '#6a1a58', '#9a3478', '#7e2a5a'], 3.5)
    wainscot = L.mat_wood('MAT_Wood_Wainscot', '#3a1430', '#100410', planks=16.0)
    rail = L.mat_flat('MAT_Wood_Rail', '#6a3a24')
    crust = L.mat_flat('MAT_Shell_Crust', '#ffb0ff', 0.15)
    floor = L.mat_wood('MAT_Wood_Floor', '#9a5a34', '#301408', planks=12.0)
    bone = L.mat_flat('MAT_Bone_Rib', '#e8dcc8', 0.2)
    oak = L.mat_wood('MAT_Wood_Furniture', '#8a5228', '#2a1206', planks=4.0)
    dark = L.mat_wood('MAT_Wood_Dark', '#4a2614', '#120804', planks=4.0)
    metal = L.mat_flat('MAT_Metal_Cabinet', '#6f7486', 0.15)
    metal_dark = L.mat_flat('MAT_Metal_Dark', '#2a2d36', 0.1)
    beige = L.mat_flat('MAT_Plastic_Beige', '#c9c6bb', 0.1)
    screen = L.mat_emit('MAT_Emissive_Screen', '#3cff6a', 1.6)
    paper = L.mat_flat('MAT_Paper', '#e8e4d8', 0.1)
    moon = L.mat_emit('MAT_Emissive_Moonglass', '#6a9ae8', 1.4)
    flame = L.mat_emit('MAT_Emissive_Flame', '#ffc070', 4.0)
    brass = L.mat_flat('MAT_Brass', '#c89a4a', 0.2)
    sheet = L.mat_cloth('MAT_Cloth_Sheet', '#e0d4cc', '#b03a70')
    blanket = L.mat_cloth('MAT_Cloth_Blanket', '#b03a70', '#e0d4cc')
    rug = L.mat_cloth('MAT_Cloth_Rug', '#3a1a5a', '#8a4ad0')
    add = S.add

    # Walls: straight here (the colliders are), with ribs arching over the open top.
    for name, mn, mx, face in (('N', (0, 0, -0.1), (W, H, 0), 'south'), ('W', (-0.1, 0, 0), (0, H, D), 'east'), ('E', (W, 0, 0), (W + 0.1, H, D), 'west')):
        add('shell', L.box(f'SM_Wainscot{name}', mn, (mx[0], 0.9, mx[2]), wainscot, faces=[face]))
        add('shell', L.box(f'SM_Rail{name}', (mn[0], 0.9, mn[2]), (mx[0], 0.98, mx[2]), rail, faces=[face]))
        add('shell', L.box(f'SM_Plaster{name}', (mn[0], 0.98, mn[2]), mx, plaster, faces=[face]))
    add('shell', L.box('SM_RimN', (-0.3, H, -0.3), (W + 0.3, H + 0.06, 0), crust))
    add('shell', L.box('SM_RimW', (-0.3, H, 0), (0, H + 0.06, D), crust))
    add('shell', L.box('SM_RimE', (W, H, 0), (W + 0.3, H + 0.06, D), crust))
    for i, x in enumerate((1.2, 4.6, 9.4)):
        add('shell', L.beam(f'SM_Rib{i}', (x, 0.98, 0.04), (x, H - 0.05, 0.04), 0.05, bone))
    for i, z in enumerate((2.0, 5.6)):
        add('shell', L.beam(f'SM_RibW{i}', (0.04, 0.98, z), (0.04, H - 0.05, z), 0.05, bone))
        add('shell', L.beam(f'SM_RibE{i}', (W - 0.04, 0.98, z), (W - 0.04, H - 0.05, z), 0.05, bone))

    add('room', L.box('SM_Floor', (0, -0.06, 0), (W, 0, D + 0.5), floor))
    add('room', L.cylinder('SM_Rug', (5.6, 0, 4.4), 2.0, 0.02, rug, verts=32, rz=1.3))

    # The eye window and the moon in it, between the printer and the desk.
    add('room', L.disc('SM_Eye_Glass', (5.0, 2.4, 0.02), 0.8, moon, seg=24))
    add('room', L.torus('SM_Eye_Frame', (5.0, 2.4, 0.05), 0.8, 0.07, dark))
    add('room', L.beam('SM_Eye_MullV', (5.0, 1.6, 0.07), (5.0, 3.2, 0.07), 0.03, dark))
    add('room', L.beam('SM_Eye_MullH', (4.2, 2.4, 0.07), (5.8, 2.4, 0.07), 0.03, dark))
    L.lamp_light('LGT_Moonlight', (5.0, 2.3, 1.2), '#7aa8ff', 60.0, 0.6)

    # Printer (2.7-3.75 x 0.15-0.95, 0.9 high) on a low stand.
    add('room', L.box('SM_Printer', (2.7, 0, 0.15), (3.75, 0.8, 0.95), beige, bevel=0.03))
    add('room', L.box('SM_PrinterTop', (2.75, 0.8, 0.2), (3.7, 0.9, 0.9), paper, bevel=0.02))
    add('room', L.box('SM_PrinterSlot', (2.9, 0.55, 0.95), (3.55, 0.62, 0.97), metal_dark))
    add('room', L.blob('SM_PrinterLED', (3.55, 0.35, 0.96), (0.03, 0.03, 0.02), screen))

    # Desk and computer (the CRT sits on the desk).
    add('room', L.box('SM_DeskTop', (6.2, 0.72, 0.1), (8.2, 0.8, 1.2), oak, bevel=0.02))
    for i, (x, z) in enumerate(((6.3, 0.2), (8.1, 0.2), (6.3, 1.1), (8.1, 1.1))):
        add('room', L.cylinder(f'SM_DeskLeg{i}', (x, 0, z), 0.05, 0.72, dark, verts=8))
    add('room', L.box('SM_Crt', (6.35, 0.8, 0.2), (7.15, 1.45, 0.95), beige, bevel=0.05))
    add('room', L.box('SM_CrtScreen', (6.45, 0.9, 0.95), (7.05, 1.38, 0.97), screen))
    add('room', L.box('SM_Keyboard', (7.3, 0.8, 0.6), (8.0, 0.84, 0.9), beige, bevel=0.01))

    # Two filing cabinets side by side, every drawer labelled Uhh.
    for i, x in enumerate((10.4, 11.4)):
        add('room', L.box(f'SM_Cabinet{i}', (x + 0.02, 0, 1.75), (x + 0.98, 1.1, 2.75), metal, bevel=0.02))
        for j, y in enumerate((0.1, 0.55)):
            add('room', L.box(f'SM_Drawer{i}{j}', (x + 0.08, y, 2.75), (x + 0.92, y + 0.42, 2.77), metal, bevel=0.01))
            add('room', L.box(f'SM_Handle{i}{j}', (x + 0.4, y + 0.3, 2.77), (x + 0.6, y + 0.34, 2.8), paper))

    # The high shelf on brackets, with files on it.
    add('room', L.box('SM_Shelf', (10.4, LOFT - 0.22, 0), (W, LOFT, 1.6), oak, bevel=0.02))
    for i, x in enumerate((10.6, 13.8)):
        add('room', L.beam(f'SM_Bracket{i}', (x, LOFT - 0.22, 0.05), (x, LOFT - 0.9, 0.05), 0.04, dark))
        add('room', L.beam(f'SM_Strut{i}', (x, LOFT - 0.85, 0.05), (x, LOFT - 0.24, 1.3), 0.03, dark))
    for i in range(5):
        add('room', L.box(f'SM_File{i}', (10.6 + i * 0.22, LOFT, 0.15), (10.78 + i * 0.22, LOFT + 0.42 - (i % 2) * 0.08, 0.5), paper))

    # The bed (12.5-13.7 x 2.9-5.1, 0.55 high).
    add('room', L.box('SM_BedFrame', (12.5, 0, 2.9), (13.7, 0.32, 5.1), oak, bevel=0.03))
    add('room', L.box('SM_BedSheet', (12.55, 0.32, 2.95), (13.65, 0.5, 5.05), sheet, bevel=0.04))
    add('room', L.box('SM_BedBlanket', (12.53, 0.42, 3.8), (13.67, 0.56, 5.07), blanket, bevel=0.04))
    add('room', L.blob('SM_Pillow', (13.1, 0.58, 3.3), (0.42, 0.1, 0.24), sheet))

    # A sconce by the desk, the lamp over the bed.
    for name, x in (('W', 9.0), ('E', 12.4)):
        add('room', L.beam(f'SM_Sconce{name}', (x, 2.5, 0.0), (x, 2.45, 0.28), 0.03, brass))
        add('room', L.blob(f'SM_Flame{name}', (x, 2.6, 0.28), (0.08, 0.13, 0.08), flame))
        L.lamp_light(f'LGT_Sconce{name}', (x, 2.8, 0.5), '#ffb860', 55.0, 0.2)
    import random
    rnd = random.Random(66)
    for i in range(22):
        while True:
            x, z = rnd.uniform(0.4, 13.6), rnd.uniform(1.3, 7.6)
            if not (3.4 < x < 10.6 and 2.2 < z < 6.6) and not (12.4 < x < 13.8 and 2.8 < z < 5.2) and not (10.3 < x < 12.5 and 1.6 < z < 2.9):
                break
        a = rnd.uniform(0, math.pi)
        c, s_ = math.cos(a) * 0.16, math.sin(a) * 0.16
        d_, e_ = -math.sin(a) * 0.11, math.cos(a) * 0.11
        y = 0.004 + 0.001 * i
        # Wound so the sheet faces up (game x, z is mirrored in Blender's x, y).
        add('room', L.quad(f'SM_LooseForm{i}', [(x - c + d_, y, z - s_ + e_), (x + c + d_, y, z + s_ + e_), (x + c - d_, y, z + s_ - e_), (x - c - d_, y, z - s_ - e_)], paper))
    cork = L.mat_patch('MAT_Cork', ['#a87a4a', '#b8884e', '#986a3a'], 14.0, 0.3, reach=0.1)
    add('room', L.box('SM_NoticeBoard', (0.0, 1.15, 3.0), (0.06, 2.15, 4.7), cork))
    add('room', L.box('SM_NoticeFrame', (0.0, 1.1, 2.95), (0.08, 2.2, 3.0), dark))
    add('room', L.box('SM_NoticeFrame2', (0.0, 1.1, 4.7), (0.08, 2.2, 4.75), dark))
    for i in range(7):
        z0 = 3.1 + (i % 4) * 0.4
        y0 = 1.25 + (i // 4) * 0.45 + 0.05 * (i % 2)
        add('room', L.quad(f'SM_Pinned{i}', [(0.07, y0, z0 + 0.3), (0.07, y0, z0), (0.07, y0 + 0.38, z0), (0.07, y0 + 0.38, z0 + 0.3)], paper))
        add('room', L.blob(f'SM_Pin{i}', (0.085, y0 + 0.34, z0 + 0.15), (0.02, 0.02, 0.02), L.mat_flat('MAT_Pin_Red', '#d02a2a', 0.1)))
    for i in range(3):
        add('room', L.box(f'SM_DeskStack{i}', (7.35 + i * 0.25, 0.8, 0.95), (7.6 + i * 0.25, 0.84 + 0.05 * i, 1.15), paper))
    L.lamp_light('LGT_Glow', (6.8, 1.9, 1.6), '#ff3cff', 25.0, 0.5)  # The screen's spill, as before.
    L.lamp_light('LGT_Ceiling', (7.0, 5.0, 4.4), '#ffc890', 320.0, 1.4)
    L.lamp_light('LGT_Fill', (7.0, 3.6, 6.5), '#ff9ad0', 60.0, 1.2)
    L.sun('LGT_Sky', (0.2, -1.0, 0.6), '#5a4aa0', 0.25)

    finish('house6', S, None, {'shell': 1024, 'room': 2048}, target=(7.0, 0.9, 3.9), distance=19)


# --- Fish's home ---------------------------------------------------------------------------------
def fish_home():
    """Inside Fish's own pink house: a bed, the fridge, flowers on a stand, and the round window
    with a sill to lean on. The fixtures keep their original lines (src/commute/content.ts)."""
    S = L.reset(seed=2)
    W, D, H = 10.0, 7.0, 3.4
    dome = Dome(cx=W / 2, front=D, a=W / 2, b=6.5)
    FISH = lambda t: {'face': 'Actor1', 'text': t}  # noqa: E731

    plaster = L.mat_patch('MAT_Plaster_InPink', ['#7a2264', '#8e2a72', '#6a1a58', '#9a3478', '#7e2a5a'], 3.5)
    wainscot = L.mat_wood('MAT_Wood_Wainscot', '#3a1430', '#100410', planks=14.0)
    rail = L.mat_flat('MAT_Wood_Rail', '#6a3a24')
    crust = L.mat_flat('MAT_Shell_Crust', '#ffb0e8', 0.15)
    floor = L.mat_wood('MAT_Wood_Floor', '#a8643a', '#3a1a0c', planks=8.0)
    bone = L.mat_flat('MAT_Bone_Rib', '#e8dcc8', 0.2)
    fixtures = []

    def fixture(kind, at, facing=None):
        if JSON_ONLY:
            return
        ob = kit_mesh('home', kind, 'SM_Home_' + kind, at)
        if facing:
            ob.rotation_mode = 'QUATERNION'
            ob.rotation_quaternion = L.B(*facing).to_track_quat('-Y', 'Z')
        fixtures.append(ob)

    add = S.add

    add('shell', dome.shell('SM_Shell', [0, 0.9, 0.98, 2.0, H], [wainscot, rail, plaster, plaster]))
    add('shell', dome.rim('SM_Rim', H, 0.28, crust))
    for side, t in ((-1, 0.0), (1, 1.0)):
        x, _, z = dome.at(t, 0)
        x2 = x + side * 0.28
        add('shell', L.box(f'SM_CutEnd{side}', (min(x, x2), 0, D - 0.02), (max(x, x2), H, D), crust, faces=['south']))
    add('shell', *ribs('SM_Rib', dome, [0.16, 0.3, 0.7, 0.84], 0.98, H - 0.05, 0.05, bone))
    add('room', L.slab('SM_Floor', dome.outline() + [(W, D + 0.5), (0, D + 0.5)], 0.06, floor, -0.06))
    fixture('rug', (W / 2, 0.004, 4.2))

    # Fish's original moonlit porthole and the separate sill he leans on.
    dark = L.mat_wood('MAT_Wood_Dark', '#4a2614', '#120804', planks=4.0)
    pane_mat = bpy.data.materials.new('MAT_Home_PortholeView')
    pane_mat.use_nodes = True
    glass, *frame = window('SM_Eye', dome, W / 2, 1.95, 0.7, pane_mat, dark)
    # Clear the facets of the sloping shell across the full circular opening.
    for ob in [glass, *frame]:
        ob.location += L.B(0, 0, 0.11)
    add('room', *frame)
    if not JSON_ONLY:
        # Looking northeast from the back of Fish's house, across the upper lane.
        image_node = pane_mat.node_tree.nodes.new('ShaderNodeTexImage')
        image_node.image = bpy.data.images.load(os.path.join(os.path.dirname(__file__), 'textures', 'home', 'back-lane-through-porthole.jpg'))
        pane_mat.node_tree.links.new(image_node.outputs['Color'], pane_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        coords = [v.co for v in glass.data.vertices]
        left, right = min(p.x for p in coords), max(p.x for p in coords)
        low, high = min(p.z for p in coords), max(p.z for p in coords)
        uv = glass.data.uv_layers.new(name='Lane')
        for loop in glass.data.loops:
            p = coords[loop.vertex_index]
            uv.data[loop.index].uv = ((p.x - left) / (right - left), (p.z - low) / (high - low))
        fixtures.append(glass)
    L.lamp_light('LGT_Moonlight', (W / 2, 1.9, 1.8), '#7aa8ff', 55.0, 0.6)
    oak = L.mat_wood('MAT_Wood_Furniture', '#8a5228', '#2a1206', planks=4.0)
    sz = dome.wall_z(4.0) + 0.02
    add('room', L.box('SM_Sill', (4.0, 0, sz), (6.0, 0.85, sz + 0.55), oak, bevel=0.03))
    S.solid('home:window', (4.0, 0, sz), (6.0, 0.85, sz + 0.55))
    # The fridge, humming in the east curve (home:fridge).
    fz = dome.wall_z(8.4) + 0.06
    fixture('fridge', (7.75, 0, fz + 0.395))
    S.solid('home:fridge', (7.2, 0, fz), (8.3, 1.9, fz + 0.75))
    # The windowsill is the step up to the medicine on top of the fridge.
    S.pickup('home:med', 'MED-5', (7.75, 2.36, 1.31))
    # Red flowers on a stand by the west wall (home:flowers).
    fx, fzz = 2.4, dome.wall_z(2.4) + 0.4
    fixture('flowers', (fx, 0, fzz))
    S.solid('home:flowers', (fx - 0.35, 0, fzz - 0.3), (fx + 0.35, 1.5, fzz + 0.3))
    # Fish's bed, against the west curve.
    bed = ((0.9, 0, 3.2), (2.1, 0.55, 5.4))
    fixture('bed', (1.5, 0, 4.3))
    S.solid('bed', bed[0], bed[1], name='Bed', bounce=True, noise='Push', use='rest',
            account=[FISH('Bed status: mine. Made, mostly.')], hit=[{'face': '', 'text': '*boing*'}])
    c = wall_point(dome, 6.6, 2.1, 0.13)
    f = facing_in(dome, c)
    fixture('wall-lamp', (c[0], 1.80, c[2]), f)
    lamp = (c[0] + f[0] * 0.21, 2.07, c[2] + f[2] * 0.21)
    L.lamp_light('LGT_Sconce_E', (lamp[0], 2.32, lamp[2] + 0.15), '#ffb860', 55.0, 0.2)
    S.glow(lamp, '#ffb050', r=0.47, reflect=False)
    # The rest of a life: a table for one, a coat rack by the door, the briefcase ready to go,
    # a certificate on the wall, a calendar with the days crossed off.
    S.prop('home:table', 'table', (7.8, 0, 4.7), setMesh='SM_Home_table')
    S.prop('home:mug', 'mug', (7.49, 0.78, 4.89), setMesh='Prop_home-mug', account=[FISH('Coffee status: still yesterday.')])
    S.prop('chair', 'chair', (6.85, 0, 4.69), setMesh='Prop_chair', account=[FISH('Chair status: one. There is only ever one.')])
    fixture('coat-rack', (8.85, 0, 5.95))
    S.solid('coat-rack', (8.67, 0, 5.77), (9.03, 1.85, 6.13), name='Coat rack', look='none', noise='Knock',
            account=[FISH('Rack status: one spare tie. For emergencies.')], hit=[{'face': '', 'text': '*clonk*'}])
    S.prop('home:briefcase', 'briefcase', (3.26, 0, 5.54), setMesh='Prop_home-briefcase', known=False)
    for kind, x, bottom, height in [('certificate', 3.3, 1.48, 0.54), ('calendar', 7.0, 1.27, 0.66)]:
        t = wall_t(dome, x, bottom + height / 2)
        normal = wall_normal(dome, t, bottom + height / 2)
        fixture(kind, wall_point(dome, x, bottom, 0.095), normal)
    L.lamp_light('LGT_Ceiling', (W / 2, 4.0, 4.0), '#ffc890', 200.0, 1.2)
    L.lamp_light('LGT_Fill', (W / 2, 3.0, 6.0), '#ff9ad0', 45.0, 1.0)
    L.sun('LGT_Sky', (0.2, -1.0, 0.6), '#5a4aa0', 0.25)

    dome.colliders(S, 6.0)
    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))
    S.door((4.3, -0.5, D - 0.55), (5.7, 2, D + 0.5), 'fishland')
    room = dict(key='home', name='Home', size={'w': W, 'd': D, 'h': H}, model='sets/home.glb', bgm='', light='indoor',
                camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 15}, fishStart={'x': 3.2, 'y': 0, 'z': 4.4})
    finish('home', S, room, {'shell': 1024, 'room': 2048}, target=(W / 2, 0.6, 4.0), distance=15, prop_kit='home', fixtures=fixtures)


# --- The elevator room --------------------------------------------------------------------------------
def elevator_room():
    """The Moon Tower's lift lobby: a wet checkerboard floor, riveted dark walls with pipes,
    topiary in pink pots, patchwork paintings, caged lamps, and the pink door back out.
    Concept: references/art/commute/elevator-lobby.png."""
    import fbqkit
    S = L.reset(seed=4)
    W, D, H = 17.0, 12.0, 4.0
    FISH = fbqkit.FISH
    wall = L.mat_patch('MAT_Wall_Riveted', ['#1e1420', '#261a28', '#1a121c', '#2c1e2a', '#22182a'], 2.5, moss=fbqkit.MOSS)
    metal = L.mat_patch('MAT_Pipe', ['#3a2a2a', '#4a3430', '#2e2222'], 6.0, 0.3)
    checker = fbqkit.mat_checker('MAT_Floor_Checker')
    frame_pink = L.mat_patch('MAT_Frame_Pink', ['#b02a6a', '#c8347a', '#9a2260'], 6.0, 0.25)
    door_metal = L.mat_patch('MAT_Elevator_Door', ['#5a5450', '#6a6460', '#4a4440', '#746a62'], 6.0, 0.3)
    canvas = L.mat_patch('MAT_Painting', ['#e85a9a', '#4a5ad0', '#f0c8d0', '#c83a7a', '#6a8ae0', '#f4e0e8'], 5.0, 0.2, reach=0.1)
    frame = L.mat_flat('MAT_Painting_Frame', '#6a5a4a', 0.2)
    iron = L.mat_flat('MAT_Iron_Dark', '#1a141c')
    bulb = L.mat_emit('MAT_Emissive_Bulb', '#ffc060', 6.0)
    add = S.add

    add('room', L.quad('SM_Floor', [(0, 0, D), (W, 0, D), (W, 0, 0), (0, 0, 0)], checker))
    for name, mn, mx, face in (('N', (-0.4, 0, -0.4), (W + 0.4, H, 0), 'south'), ('W', (-0.4, 0, 0), (0, H, D), 'east'), ('E', (W, 0, 0), (W + 0.4, H, D), 'west')):
        add('shell', L.box(f'SM_Wall{name}', mn, mx, wall, faces=[face, 'top']))
    # Rivets in rows, and pipes along the top of the back wall that drop down the corners.
    for row in (0.6, 2.0, 3.4):
        for i in range(34):
            add('shell', L.blob('SM_Rivet', (0.25 + i * 0.5, row, 0.02), (0.035, 0.035, 0.02), metal, seg=6, rings=4))
    for y in (3.55, 3.8):
        add('shell', L.beam('SM_Pipe', (0, y, 0.18), (W, y, 0.18), 0.08, metal))
    for x in (0.25, W - 0.25):
        add('shell', L.beam('SM_PipeDrop', (x, 3.8, 0.18), (x, 0.0, 0.18), 0.08, metal))
    add('shell', L.beam('SM_PipeDrop', (9.5, 3.55, 0.18), (9.5, 2.6, 0.18), 0.06, metal))
    # The pink door back out to Fishland (elevator:door).
    EX = 4.2
    add('room', L.box('SM_DoorFrame', (EX - 1.35, 0, 0), (EX + 1.35, 3.0, 0.35), frame_pink, bevel=0.04))
    add('room', L.box('SM_DoorL', (EX - 0.9, 0, 0.35), (EX - 0.01, 2.55, 0.39), door_metal))
    add('room', L.box('SM_DoorR', (EX + 0.01, 0, 0.35), (EX + 0.9, 2.55, 0.39), door_metal))
    add('room', L.box('SM_Buttons', (EX + 1.5, 1.0, 0), (EX + 1.8, 1.5, 0.08), metal))
    add('room', L.blob('SM_Button', (EX + 1.65, 1.25, 0.09), (0.05, 0.05, 0.03), bulb))
    S.solid('elevator:door', (EX - 1.35, 0, 0), (EX + 1.35, 3.0, 0.35))
    S.door((EX - 0.9, -0.5, 0.35), (EX + 0.9, 2, 0.8), 'fishland4')
    S.entrance('fishland4', (EX, 0, 1.6), (0, 1))
    # Caged lamps: over the door, along the wall, and on the two stubs either side of the way out.
    def cage(x, y, z, facing_z=True):
        add('room', L.box('SM_CageBack', (x - 0.16, y - 0.2, z - 0.02), (x + 0.16, y + 0.2, z + 0.02), iron))
        add('room', L.blob('SM_CageBulb', (x, y, z + 0.14), (0.13, 0.15, 0.12), bulb))
        for a in range(4):
            ang = a * math.pi / 4
            add('room', L.torus('SM_CageWire', (x, y, z + 0.14), 0.15, 0.012, iron, facing=(math.cos(ang), 0, math.sin(ang))))
        L.lamp_light('LGT_Cage', (x, y, z + 0.5), energy=55, radius=0.2)
        S.glow((x, y, z + 0.14), '#ffb050', r=0.8)
    cage(EX, 3.3, 0.36)
    cage(8.5, 3.15, 0.02)
    cage(12.5, 3.15, 0.02)
    # Paintings: patches of pink, blue and cream, in plain frames.
    for x, y, w, h in ((1.0, 2.4, 1.2, 0.8), (7.2, 2.3, 1.4, 0.75), (11.5, 2.3, 1.4, 0.75)):
        add('room', L.box('SM_PaintingFrame', (x, y, 0), (x + w, y + h, 0.05), frame))
        add('room', L.box('SM_Painting', (x + 0.06, y + 0.06, 0.05), (x + w - 0.06, y + h - 0.06, 0.06), canvas))
    add('room', L.box('SM_PaintingFrameE', (W - 0.05, 2.0, 3.0), (W, 2.9, 4.2), frame))
    add('room', L.box('SM_PaintingE', (W - 0.06, 2.06, 3.06), (W - 0.05, 2.84, 4.14), canvas))
    # A doorway down to the lobby: wall either side, steps going down beyond it.
    for name, x0, x1 in (('W', 0, 5.6), ('E', 11.4, W)):
        add('room', L.box(f'SM_Stub{name}', (x0, -1.6, D - 1.0), (x1, 1.5, D), wall, faces=['north', 'top', 'east' if name == 'W' else 'west']))
        S.solid(f'stub-{name}', (x0, 0, D - 1.0), (x1, 1.5, D))
        cage(x1 - 0.8 if name == 'W' else x0 + 0.8, 1.0, D - 1.02)
    for i in range(4):
        add('room', L.box(f'SM_StairDown{i}', (5.6, -1.6, D + i * 0.45), (11.4, -0.28 * (i + 1), D + (i + 1) * 0.45), checker, faces=['top', 'south']))
    S.door((6.0, -0.5, D - 0.5), (11.0, 2, D + 0.6), 'lobby')
    L.lamp_light('LGT_Ceiling', (W / 2, 5.0, 5.5), '#ffc890', 360.0, 1.5)
    L.lamp_light('LGT_Fill', (W / 2, 3.0, 9.0), '#ff7ac0', 80.0, 1.2)
    L.sun('LGT_Sky', (0.2, -1.0, 0.6), '#4a5aa0', 0.3)

    S.solid('floor', (-1, -1, -1), (W + 1, 0, D + 1))
    S.solid('wall-n', (-1, 0, -1), (W + 1, H, 0))
    S.solid('wall-w', (-1, 0, 0), (0, H, D))
    S.solid('wall-e', (W, 0, 0), (W + 1, H, D))
    S.solid('wall-s', (-1, 0, D), (W + 1, H + 3, D + 1))
    for i, x in enumerate((1.6, 7.6, 11.0, 15.4)):
        S.prop(f'elevator:tree:{i}', 'tree', (x, 0, 1.3))
    room = dict(key='elevator', name='The elevator room', size={'w': W, 'd': D, 'h': H}, model='sets/elevator.glb', bgm='moon tower', light='indoor',
                camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 18}, fishStart={'x': EX, 'y': 0, 'z': 1.6})
    finish('elevator', S, room, {'shell': 2048, 'room': 2048}, target=(W / 2, 0.6, 6.0), distance=18)


# --- Inside the face ----------------------------------------------------------------------------------
def face_room():
    """Behind the big face in Fishland 3, once it is on record: an optional chamber in the hill.
    Swirl-painted walls hum with light, a glowing pool crosses the middle on stepping stones, and
    a Form waits on a ledge at the back, too high to jump to: a crate gets Fish up."""
    import fbqkit
    S = L.reset(seed=13)
    K = fbqkit.Kit(S, swirl_glow=0.9, swirl_moss=0.2)
    m = K.m
    FISH, THEM = fbqkit.FISH, fbqkit.THEM
    W, D, H = 14.0, 11.0, 4.2
    POOL = (4.2, 6.6)  # the pool's north and south edges
    LEDGE = 2.0  # Jump and pull-up reach 1.75: a crate (0.75) is needed.
    add = S.add
    rock = L.mat_patch('MAT_Cave_Rock', ['#2e1424', '#3a1a2a', '#26101c', '#44202e', '#30182a'], 3.0, moss=fbqkit.MOSS)
    floor = m['wet']

    # Walls: swirl paint over rough rock, the face's inside.
    for name, mn, mx, face in (('N', (-0.4, 0, -0.4), (W + 0.4, H, 0), 'south'), ('W', (-0.4, 0, 0), (0, H, D), 'east'), ('E', (W, 0, 0), (W + 0.4, H, D), 'west')):
        add('shell', L.box(f'SM_Wall{name}', mn, mx, m['swirl'], faces=[face, 'top']))
    for name, mn, mx in (('N', (-0.4, H, -0.4), (W + 0.4, H + 0.25, 0.25)), ('W', (-0.4, H, 0), (0.25, H + 0.25, D)), ('E', (W - 0.25, H, 0), (W + 0.4, H + 0.25, D))):
        add('shell', L.box(f'SM_Rim{name}', mn, mx, rock, bevel=0.06))
    # The eyes, from inside: two round windows glowing in the back wall above the ledge.
    for i, x in enumerate((4.6, 9.4)):
        add('room', L.torus(f'SM_EyeRing{i}', (x, 3.1, 0.06), 0.62, 0.12, rock))
        add('room', L.disc(f'SM_Eye{i}', (x, 3.1, 0.03), 0.6, L.mat_emit(f'MAT_Emissive_EyeIn{i}', '#ffd070', 2.4)))
        S.glow((x, 3.1, 0.3), '#ffc060', r=1.3, reflect=False)
        L.lamp_light(f'LGT_Eye{i}', (x, 3.0, 1.0), '#ffc070', 120.0, 0.6)

    # Floor either side of the pool, the pool itself, and stepping stones across it.
    K.ground(0, 0, W, POOL[0], mat=floor, group='room')
    K.ground(0, POOL[1], W, D + 0.5, mat=floor, group='room')
    S.solid('pool-bed', (0, -2, POOL[0]), (W, -1.0, POOL[1]))
    pool = L.mat_emit('MAT_Emissive_Pool', '#2ab8c8', 1.4)
    add('water', L.quad('SM_Pool', [(0, -0.45, POOL[1]), (W, -0.45, POOL[1]), (W, -0.45, POOL[0]), (0, -0.45, POOL[0])], pool))
    for z, face in ((POOL[0], 'south'), (POOL[1], 'north')):
        add('room', L.box('SM_PoolEdge', (0, -1.0, z - 0.01), (W, 0, z + 0.01), rock, faces=[face]))
    L.lamp_light('LGT_Pool', (W / 2, 0.2, (POOL[0] + POOL[1]) / 2), '#3ad0e0', 160.0, 2.0)
    for i, (x, z) in enumerate(((7.0, 4.95), (7.4, 5.85))):  # Two hops across, from the near bank to the far.
        add('room', L.cylinder(f'SM_Stone{i}', (x, -1.0, z), 0.4, 1.02, rock, verts=10))
        S.solid(f'stone-{i}', (x - 0.3, -1.0, z - 0.3), (x + 0.3, 0.02, z + 0.3))
    # Steps up out of the pool at both ends, for whoever falls in.
    for side, x0 in (('w', 0.3), ('e', W - 1.4)):
        for i in range(4):
            top = -1.0 + (i + 1) * 0.25
            add('room', L.box(f'SM_PoolStep{side}{i}', (x0, -1.0, POOL[0] + 0.3 * i), (x0 + 1.1, top, POOL[1]), rock, faces=['top', 'north', 'east', 'west']))
            S.solid(f'pool-step-{side}{i}', (x0, -1.0, POOL[0] + 0.3 * i), (x0 + 1.1, top, POOL[1]))

    # The ledge at the back, with the Form on it.
    add('room', L.box('SM_Ledge', (2.6, -0.2, 0.0), (11.4, LEDGE, 2.4), rock, faces=['top', 'south', 'east', 'west'], bevel=0.05))
    S.solid('ledge', (2.6, 0, 0.0), (11.4, LEDGE, 2.4), name='Ledge', look='none',
            account=[FISH('Ledge status: high. Higher than a jump.')], hit=[THEM('*tok*')], noise='Knock')
    S.pickup('face-form', 'ART-f', (7.0, LEDGE + 0.45, 1.2))
    # It is a cave inside the hill as much as a room: boulders at the ledge's foot and a ragged
    # lip along its top (clear of the middle, where the crate goes), roots hanging in from the
    # rim, rocks round the pool, and clusters of crystal glowing violet by the walls.
    for i, (x, r) in enumerate([(2.9, 0.42), (3.9, 0.3), (10.1, 0.36), (11.1, 0.44)]):
        K.rock(f'foot{i}', x, 2.55, r)
    for i in range(18):
        x = 2.7 + i * (8.6 / 17)
        if 5.6 < x < 8.4:
            continue
        add('room', L.blob(f'SM_LedgeLip{i}', (x, LEDGE + 0.02, 2.3), (0.3, 0.08 + 0.04 * (i % 3), 0.16), rock, yaw=i * 23))
    root = L.mat_wood('MAT_Root', '#3a2414', '#120804', planks=30.0)
    import random
    rnd = random.Random(31)
    for i in range(14):
        x = rnd.uniform(0.6, W - 0.6)
        z0 = 0.15 if rnd.random() < 0.6 else rnd.uniform(1.0, D - 2.0)
        x0 = x if z0 > 0.2 else x
        if z0 > 0.2:
            x0 = 0.15 if rnd.random() < 0.5 else W - 0.15
        y = H
        prev = (x0, y, z0)
        for k in range(4):
            nxt = (prev[0] + rnd.uniform(-0.08, 0.08), prev[1] - rnd.uniform(0.25, 0.4), prev[2] + (0.05 if z0 < 0.2 else 0) + rnd.uniform(-0.04, 0.04))
            add('room', L.beam(f'SM_Root{i}_{k}', prev, nxt, 0.035 - 0.006 * k, root, verts=5))
            prev = nxt
    for i, (x, z) in enumerate([(1.6, POOL[0] - 0.2), (4.4, POOL[0] - 0.15), (10.2, POOL[1] + 0.2), (12.6, POOL[1] + 0.15), (3.0, POOL[1] + 0.2)]):
        K.rock(f'pool{i}', x, z, 0.3, solid=False)
    crystal = L.mat_emit('MAT_Emissive_Crystal', '#c070ff', 1.8)
    for i, (cx, cz) in enumerate([(0.55, 8.2), (13.45, 7.6), (0.6, 3.2), (13.4, 3.0)]):
        for k in range(5):
            a = k * 1.3 + i
            tip = (cx + math.cos(a) * 0.25 + (0.35 if cx < 1 else -0.35), 0.5 + 0.18 * (k % 3), cz + math.sin(a) * 0.3)
            add('room', L.cone(f'SM_Crystal{i}{k}', (cx + math.cos(a) * 0.08, 0.0, cz + math.sin(a) * 0.08), tip, 0.07 + 0.02 * (k % 2), crystal, verts=5))
        L.lamp_light(f'LGT_Crystal{i}', (cx + (0.6 if cx < 1 else -0.6), 0.6, cz), '#b060ff', 40.0, 0.4)
        S.glow((cx + (0.3 if cx < 1 else -0.3), 0.5, cz), '#c070ff', r=0.6, reflect=False)
    S.prop('faceroom:crate:0', 'crate', (11.6, 0, 3.4))  # On the far bank, to push up against the ledge.
    S.prop('faceroom:crate:1', 'crate', (1.6, 0, 9.2))
    S.prop('faceroom:bucket:0', 'bucket', (12.4, 0, 8.6))
    for i, (x, z) in enumerate([(1.2, 1.6), (12.8, 1.4), (1.0, 3.4)]):
        K.rock(f'r{i}', x, z, 0.45)

    L.lamp_light('LGT_Fill', (W / 2, 4.6, 7.0), '#ff7ac0', 90.0, 1.4)
    L.sun('LGT_Sky', (0.2, -1.0, 0.6), '#4a3aa0', 0.25)
    K.edges(W, D)
    S.solid('wall-s', (-1, -3, D), (W + 1, H + 3, D + 1))
    S.door((5.6, -0.5, D - 0.55), (8.4, 2, D + 0.5), 'fishland3')
    S.entrance('fishland3', (7.0, 0, D - 1.6), (0, -1))
    room = dict(key='faceroom', name='Inside the face', size={'w': W, 'd': D, 'h': H}, model='sets/faceroom.glb', bgm='', light='indoor',
                camera={'pitchDeg': 34, 'fovDeg': 30, 'distance': 16}, fishStart={'x': 7.0, 'y': 0, 'z': D - 1.6})
    finish('faceroom', S, room, {'shell': 2048, 'room': 2048, 'dressing': 512, 'water': 512}, target=(W / 2, 0.6, 5.0), distance=16)


def kit_mesh(kit, kind, name, at):
    path = os.path.join(os.path.dirname(__file__), 'kit', kit, kind + '.glb')
    bpy.ops.import_scene.gltf(filepath=path)
    ob, = bpy.context.selected_objects
    ob.name = name
    ob.location = L.B(*at)
    return ob


def finish(key, S, room, sizes, target, distance, prop_kit=None, fixtures=()):
    if not JSON_ONLY:
        os.makedirs(OUT, exist_ok=True)
        origins = {p['setMesh']: tuple(p['at'][axis] for axis in 'xyz') for p in S.props if 'setMesh' in p}
        painted = []
        if prop_kit:
            for prop in S.props:
                if 'setMesh' not in prop:
                    continue
                name = prop['setMesh']
                painted.append(kit_mesh(prop_kit, prop['kind'], name, origins[name]))
        ink.render_set(key, S.groups, {**sizes, 'movable': 512}, OUT, target, distance, PREVIEW, FAST,
                       origins, painted_props=painted, fixtures=fixtures)
    if room and '--art-only' not in sys.argv:
        S.write(os.path.join(L.ROOT, 'src', 'set', 'rooms', f'{key}.json'), **room)


if 'house6' in WHICH:
    uhh_house()
if 'home' in WHICH:
    fish_home()
if 'elevator' in WHICH:
    elevator_room()
if 'faceroom' in WHICH:
    face_room()
