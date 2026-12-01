"""The commute's modelled neighbours and its physical props.

python tools/blender/neighbours.py [--preview] [--fast]

The four painted voices of Fishland 2 become people you can walk up to. Each is built
facing south (+z) with its feet at the origin, lit with a soft studio rig and baked.
The engine turns them to face the way their marker says.
  hummers  teal blob washing clothes (the Hummers)
  waiting  blue spiral-eyed figure sitting and waiting (the Waiting figure)
  fornow   white long-necked figure with pink goggles and a towel (For now)
  garden   the same kind of figure, bent over the water (Garden figure)
Run again with --street-people [unpainted.glb] to print the six street characters' fitted
drawings into the baked model package (this quick pass uses Pillow). Props: crate, bucket, potted tree.
Use --crossing-props to rebuild the shared image-mapped
props used throughout the commute; the default export includes the original baked prop pack.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import fbqlib as L  # noqa: E402
import fbqkit  # noqa: E402

CROSSING_PROPS = '--crossing-props' in sys.argv
FAST = '--fast' in sys.argv
S = L.reset(seed=11)
OUT = os.path.join(L.ROOT, 'tools', 'blender', 'out')

# Painted skins, in thick dabs like the concept paintings (see L.brush).
teal = L.mat_patch('MAT_Skin_Teal', ['#2a8a8e', '#36a4a2', '#287886', '#40b0a4', '#2e9292'], 7.0, 0.3, reach=0.5)
teal_belly = L.mat_flat('MAT_Skin_TealBelly', '#7ad0c8', 0.2)
navy = L.mat_patch('MAT_Skin_Navy', ['#2c2c96', '#3838b0', '#26268c', '#3e2ea4', '#3040b0'], 7.0, 0.3, reach=0.5)
pale = L.mat_patch('MAT_Skin_Pale', ['#ece4e0', '#dcd4d0', '#f6f0ec', '#d0c8cc'], 9.0, 0.2, reach=0.3)
white = L.mat_flat('MAT_Eye_White', '#f4f0f0', 0.1)
black = L.mat_flat('MAT_Eye_Black', '#08060a', 0.05)
spiral_light = L.mat_emit('MAT_Eye_Spiral', '#aab0ff', 0.6)
spiral_dark = L.mat_flat('MAT_Eye_SpiralInk', '#1a1a5a', 0.05)
goggle = L.mat_emit('MAT_Goggle_Pink', '#e05a9a', 0.4)
goggle_glass = L.mat_flat('MAT_Goggle_Glass', '#1a0a14', 0.05)
mouth = L.mat_flat('MAT_Mouth', '#0a0408', 0.05)
towel = L.mat_cloth('MAT_Cloth_Towel', '#d8ccc4', '#c0407e')
cloth = L.mat_cloth('MAT_Cloth_Wash', '#b03a70')
crate_wood = L.mat_wood('MAT_Wood_Crate', '#7a5230', '#1e1006', planks=6.0)
iron = L.mat_flat('MAT_Iron_Band', '#2a2228')
bucket_wood = L.mat_wood('MAT_Wood_Bucket', '#8a5a30', '#24120a', planks=14.0)
pink_skin = L.mat_patch('MAT_Skin_Pink', ['#c02a88', '#d23a96', '#b02478', '#de4aa0'], 9.0, 0.2, reach=0.3)
teal_skin = L.mat_patch('MAT_Skin_TealPale', ['#5ac0b8', '#6ad0c4', '#4ab0aa', '#7ad8cc'], 9.0, 0.2, reach=0.3)
violet = L.mat_patch('MAT_Skin_Violet', ['#6a3aa8', '#7a46b8', '#5a2e98', '#8a50c0'], 7.0, 0.3, reach=0.5)
violet_belly = L.mat_flat('MAT_Skin_VioletBelly', '#b090e0', 0.2)
pinkblob = L.mat_patch('MAT_Skin_PinkBlob', ['#d05a8a', '#e06a9a', '#c04a7a', '#e87aa6'], 7.0, 0.3, reach=0.5)
pinkblob_belly = L.mat_flat('MAT_Skin_PinkBelly', '#f4b0c8', 0.2)
board = L.mat_wood('MAT_Wood_Board', '#9a6a3a', '#3a2010', planks=3.0)
paper = L.mat_flat('MAT_Paper', '#ece8dc', 0.1)
ribbon = L.mat_flat('MAT_Ribbon', '#c8a040', 0.15)


if CROSSING_PROPS:
    import crossing_materials as ink
    crate_wood = ink.lighting_material('crate')
    bucket_wood = ink.lighting_material('timber')
    iron = ink.lighting_material('iron')


def build(group, x0, parts):
    for p in parts:
        S.add(group, p)


# --- The teal blob, washing (x = 0) ----------------------------------------------------------------
X = 0.0
parts = [
    L.blob('hum_body', (X, 0.55, 0), (0.58, 0.55, 0.5), teal),
    L.blob('hum_belly', (X, 0.45, 0.22), (0.38, 0.36, 0.3), teal_belly),
    L.blob('hum_eyeL', (X - 0.2, 0.9, 0.36), (0.14, 0.15, 0.08), white),
    L.blob('hum_eyeR', (X + 0.2, 0.9, 0.36), (0.14, 0.15, 0.08), white),
    L.blob('hum_pupilL', (X - 0.18, 0.88, 0.43), (0.06, 0.07, 0.03), black),
    L.blob('hum_pupilR', (X + 0.18, 0.88, 0.43), (0.06, 0.07, 0.03), black),
    L.blob('hum_mouth', (X, 0.7, 0.44), (0.12, 0.03, 0.03), mouth),
    L.beam('hum_armL', (X - 0.45, 0.6, 0.2), (X - 0.22, 0.42, 0.62), 0.09, teal),
    L.beam('hum_armR', (X + 0.45, 0.6, 0.2), (X + 0.18, 0.42, 0.62), 0.09, teal),
    L.blob('hum_handL', (X - 0.2, 0.42, 0.64), (0.1, 0.08, 0.1), teal),
    L.blob('hum_handR', (X + 0.16, 0.42, 0.64), (0.1, 0.08, 0.1), teal),
    L.quad('hum_cloth', [(X - 0.22, 0.25, 0.72), (X + 0.16, 0.25, 0.72), (X + 0.16, 0.45, 0.66), (X - 0.22, 0.45, 0.66)], cloth),
]
build('hummers', X, parts)

# --- The blue spiral-eyed figure, sitting and waiting (x = 5) -------------------------------------------
X = 5.0


def spiral(cx, cy, cz, r, turns=2.6, n=26):
    """A dark spiral drawn on an eye, as a chain of thin rods."""
    pts = []
    for i in range(n + 1):
        t = i / n
        a = t * turns * 2 * math.pi
        rr = r * t
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a), cz))
    return [L.beam('wait_spiral', pts[i], pts[i + 1], 0.011, spiral_dark, verts=4) for i in range(n)]


parts = [
    L.blob('wait_body', (X, 0.55, -0.05), (0.42, 0.55, 0.32), navy, pitch=18),
    L.blob('wait_head', (X, 1.28, 0.12), (0.4, 0.36, 0.34), navy),
    L.blob('wait_eyeL', (X - 0.17, 1.36, 0.4), (0.15, 0.15, 0.05), spiral_light),
    L.blob('wait_eyeR', (X + 0.17, 1.36, 0.4), (0.15, 0.15, 0.05), spiral_light),
    L.blob('wait_mouth', (X, 1.1, 0.4), (0.26, 0.07, 0.06), mouth),
    # Thighs forward along the seat, shins down to the ground (the seat is 0.6 below the origin's floor).
    L.beam('wait_thighL', (X - 0.2, 0.1, 0.0), (X - 0.24, 0.12, 0.5), 0.13, navy),
    L.beam('wait_thighR', (X + 0.2, 0.1, 0.0), (X + 0.24, 0.12, 0.5), 0.13, navy),
    L.beam('wait_shinL', (X - 0.24, 0.12, 0.5), (X - 0.26, -0.55, 0.56), 0.11, navy),
    L.beam('wait_shinR', (X + 0.24, 0.12, 0.5), (X + 0.26, -0.55, 0.56), 0.11, navy),
    L.blob('wait_footL', (X - 0.26, -0.56, 0.66), (0.12, 0.05, 0.16), navy),
    L.blob('wait_footR', (X + 0.26, -0.56, 0.66), (0.12, 0.05, 0.16), navy),
    # Long arms resting on the knees.
    L.beam('wait_armL', (X - 0.4, 0.85, 0.0), (X - 0.3, 0.3, 0.45), 0.08, navy),
    L.beam('wait_armR', (X + 0.4, 0.85, 0.0), (X + 0.3, 0.3, 0.45), 0.08, navy),
    L.blob('wait_handL', (X - 0.28, 0.24, 0.52), (0.09, 0.06, 0.11), navy),
    L.blob('wait_handR', (X + 0.28, 0.24, 0.52), (0.09, 0.06, 0.11), navy),
]
# A wide grin of jagged teeth.
for i in range(9):
    u = -0.22 + i * 0.055
    top = i % 2 == 0
    parts.append(L.cone('wait_tooth', (X + u, 1.12 if top else 1.08, 0.44), (X + u, 1.08 if top else 1.12, 0.45), 0.024, white, verts=4))
parts += spiral(X - 0.17, 1.36, 0.46, 0.13) + spiral(X + 0.17, 1.36, 0.46, 0.13)
build('waiting', X, parts)


# --- The white goggle-eyed figures (x = 10 standing, x = 15 bent) ---------------------------------------
def goggle_figure(group, X, bend, skin=None, pose=None):
    """A tall thin figure with goggles. bend: degrees the body tips forward from the hips.
    pose: None (a towel over one arm, or reaching down if bent), 'laundry' (both arms up
    pegging washing), 'clipboard', 'wave', 'gift' (holding out a box with both hands)."""
    body = skin or pale
    hip = (X, 0.95, 0)
    b = math.radians(bend)

    def along(length, extra=0.0):
        a = b + math.radians(extra)
        return (hip[0], hip[1] + length * math.cos(a), hip[2] + length * math.sin(a))

    chest = along(0.55)
    neck_top = along(1.05, 10 if bend else 0)
    head = (neck_top[0], neck_top[1] + (0.02 if bend else 0.1), neck_top[2] + (0.1 if bend else 0.02))
    fwd = 0.13
    ps = [
        L.beam(f'{group}_legL', (X - 0.1, 0.0, 0.02), (X - 0.08, 0.98, 0), 0.05, body),
        L.beam(f'{group}_legR', (X + 0.1, 0.0, 0.02), (X + 0.08, 0.98, 0), 0.05, body),
        L.blob(f'{group}_footL', (X - 0.1, 0.03, 0.1), (0.06, 0.03, 0.13), body),
        L.blob(f'{group}_footR', (X + 0.1, 0.03, 0.1), (0.06, 0.03, 0.13), body),
        L.blob(f'{group}_hips', (X, 0.98, 0), (0.15, 0.1, 0.1), body),
        L.blob(f'{group}_torso', ((hip[0] + chest[0]) / 2, (hip[1] + chest[1]) / 2, (hip[2] + chest[2]) / 2), (0.16, 0.34, 0.12), body, pitch=bend),
        L.beam(f'{group}_neck', chest, neck_top, 0.045, body),
        L.blob(f'{group}_head', head, (0.15, 0.13, 0.15), body),
    ]
    for sx in (-1, 1):
        g = (head[0] + sx * 0.085, head[1] + 0.01, head[2] + fwd)
        ps.append(L.torus(f'{group}_goggle', g, 0.075, 0.025, goggle, facing=(0, -0.3 if bend else 0, 1)))
        ps.append(L.disc(f'{group}_goggleGlass', (g[0], g[1], g[2] - 0.01), 0.07, goggle_glass, facing=(0, -0.3 if bend else 0, 1)))
    shoulder = along(0.62)
    if pose == 'laundry':
        for sx in (-1, 1):
            hand = (X + sx * 0.22, shoulder[1] + 0.62, 0.22)
            ps.append(L.beam(f'{group}_arm{sx}', (X + sx * 0.17, shoulder[1], 0), hand, 0.035, body))
        ps.append(L.quad(f'{group}_washing', [(X - 0.3, shoulder[1] + 0.05, 0.25), (X + 0.3, shoulder[1] + 0.05, 0.25), (X + 0.28, shoulder[1] + 0.62, 0.24), (X - 0.28, shoulder[1] + 0.62, 0.24)], towel))
    elif pose == 'clipboard':
        elbow = (X + 0.24, 1.0, 0.12)
        ps.append(L.beam(f'{group}_armR', (X + 0.17, shoulder[1], 0), elbow, 0.035, body))
        ps.append(L.beam(f'{group}_foreR', elbow, (X + 0.08, 1.12, 0.32), 0.035, body))
        ps.append(L.beam(f'{group}_armL', (X - 0.17, shoulder[1], 0), (X - 0.05, 1.05, 0.3), 0.035, body))
        ps.append(L.box(f'{group}_board', (X - 0.12, 1.0, 0.3), (X + 0.14, 1.36, 0.33), board))
        ps.append(L.box(f'{group}_paper', (X - 0.1, 1.02, 0.33), (X + 0.12, 1.32, 0.34), paper))
    elif pose == 'wave':
        ps.append(L.beam(f'{group}_armR', (X + 0.17, shoulder[1], 0), (X + 0.38, shoulder[1] + 0.3, 0.05), 0.035, body))
        ps.append(L.beam(f'{group}_foreR', (X + 0.38, shoulder[1] + 0.3, 0.05), (X + 0.34, shoulder[1] + 0.72, 0.1), 0.035, body))
        ps.append(L.beam(f'{group}_armL', (X - 0.17, shoulder[1], 0), (X - 0.24, 0.85, 0.05), 0.035, body))
    elif pose == 'gift':
        for sx in (-1, 1):
            ps.append(L.beam(f'{group}_arm{sx}', (X + sx * 0.17, shoulder[1], 0), (X + sx * 0.16, 1.08, 0.38), 0.035, body))
        gift(group, X, 1.08, 0.48)
        ps.extend(S.groups.pop(f'{group}_gift'))
    elif bend:
        # One arm reaching down toward the water, one hanging.
        ps.append(L.beam(f'{group}_armR', (shoulder[0] + 0.16, shoulder[1], shoulder[2]), (X + 0.22, shoulder[1] - 0.75, shoulder[2] + 0.25), 0.035, body))
        ps.append(L.beam(f'{group}_armL', (shoulder[0] - 0.16, shoulder[1], shoulder[2]), (X - 0.2, shoulder[1] - 0.6, shoulder[2] + 0.05), 0.035, body))
    else:
        # Holding a towel over one forearm.
        elbow = (X + 0.24, 1.05, 0.12)
        ps.append(L.beam(f'{group}_armR', (X + 0.17, shoulder[1], 0), elbow, 0.035, body))
        ps.append(L.beam(f'{group}_foreR', elbow, (X + 0.2, 1.1, 0.4), 0.035, body))
        ps.append(L.beam(f'{group}_armL', (X - 0.17, shoulder[1], 0), (X - 0.24, 0.85, 0.05), 0.035, body))
        ps.append(L.box(f'{group}_towel', (X + 0.12, 0.65, 0.2), (X + 0.3, 1.12, 0.36), towel))
    build(group, X, ps)


goggle_figure('fornow', 10.0, 0)
goggle_figure('garden', 15.0, 62)


def gift(group, X, y, z):
    """A wrapped present: a pale box with a ribbon and a bow."""
    g = f'{group}_gift'
    S.add(g, L.box(f'{g}_box', (X - 0.2, y - 0.16, z - 0.16), (X + 0.2, y + 0.16, z + 0.16), towel, bevel=0.02))
    S.add(g, L.box(f'{g}_ribbonA', (X - 0.035, y - 0.17, z - 0.17), (X + 0.035, y + 0.17, z + 0.17), ribbon))
    S.add(g, L.box(f'{g}_ribbonB', (X - 0.21, y + 0.12, z - 0.035), (X + 0.21, y + 0.17, z + 0.035), ribbon))
    for sx in (-1, 1):
        S.add(g, L.blob(f'{g}_bow', (X + sx * 0.08, y + 0.21, z), (0.08, 0.05, 0.04), ribbon, yaw=sx * 20))


def blob_neighbour(group, X, skin, belly):
    """A round soft neighbour like the Hummers, in another colour, humming with eyes shut."""
    ps = [
        L.blob(f'{group}_body', (X, 0.55, 0), (0.56, 0.55, 0.5), skin),
        L.blob(f'{group}_belly', (X, 0.45, 0.22), (0.36, 0.34, 0.3), belly),
        L.blob(f'{group}_lidL', (X - 0.2, 0.9, 0.38), (0.13, 0.04, 0.06), black),
        L.blob(f'{group}_lidR', (X + 0.2, 0.9, 0.38), (0.13, 0.04, 0.06), black),
        L.blob(f'{group}_mouth', (X, 0.72, 0.45), (0.07, 0.06, 0.03), mouth),
        L.blob(f'{group}_handL', (X - 0.42, 0.5, 0.3), (0.13, 0.1, 0.12), skin),
        L.blob(f'{group}_handR', (X + 0.42, 0.5, 0.3), (0.13, 0.1, 0.12), skin),
    ]
    build(group, X, ps)


def spiral_standing(group, X, holding=False):
    """The blue spiral-eyed kind, standing: hunched, long arms, a grin of jagged teeth."""
    ps = [
        L.blob(f'{group}_body', (X, 1.05, 0), (0.42, 0.55, 0.34), navy, pitch=12),
        L.blob(f'{group}_head', (X, 1.68, 0.14), (0.42, 0.38, 0.36), navy),
        L.blob(f'{group}_eyeL', (X - 0.18, 1.76, 0.43), (0.15, 0.15, 0.05), spiral_light),
        L.blob(f'{group}_eyeR', (X + 0.18, 1.76, 0.43), (0.15, 0.15, 0.05), spiral_light),
        L.blob(f'{group}_mouth', (X, 1.5, 0.43), (0.27, 0.07, 0.06), mouth),
    ]
    for sx in (-1, 1):
        ps.append(L.beam(f'{group}_leg{sx}', (X + sx * 0.2, 0.7, 0), (X + sx * 0.22, 0.05, 0.05), 0.13, navy))
        ps.append(L.blob(f'{group}_foot{sx}', (X + sx * 0.23, 0.05, 0.16), (0.13, 0.06, 0.18), navy))
        if holding:
            ps.append(L.beam(f'{group}_arm{sx}', (X + sx * 0.4, 1.3, 0.05), (X + sx * 0.2, 1.1, 0.5), 0.09, navy))
        else:
            ps.append(L.beam(f'{group}_arm{sx}', (X + sx * 0.42, 1.3, 0.0), (X + sx * 0.5, 0.55, 0.12), 0.09, navy))
            ps.append(L.blob(f'{group}_hand{sx}', (X + sx * 0.5, 0.5, 0.14), (0.1, 0.12, 0.1), navy))
    for i in range(9):
        u = -0.22 + i * 0.055
        top = i % 2 == 0
        ps.append(L.cone(f'{group}_tooth', (X + u, 1.52 if top else 1.48, 0.47), (X + u, 1.48 if top else 1.52, 0.48), 0.024, white, verts=4))
    ps += [p for p in spiral(X - 0.18, 1.76, 0.49, 0.13) + spiral(X + 0.18, 1.76, 0.49, 0.13)]
    if holding:
        gift(group, X, 1.1, 0.6)
        ps.extend(S.groups.pop(f'{group}_gift'))
    build(group, X, ps)


# --- Neighbours for the rest of the commute (x = 30 onward) --------------------------------------------
goggle_figure('laundry', 30.0, 0, skin=pink_skin, pose='laundry')    # Fishland: hanging washing.
blob_neighbour('hum_violet', 35.0, violet, violet_belly)              # Fishland: humming.
blob_neighbour('hum_pink', 40.0, pinkblob, pinkblob_belly)            # Fishland: humming too.
goggle_figure('clerk', 45.0, 0, pose='clipboard')                     # Fishland: "Fish accounted for."
spiral_standing('doorman', 50.0)                                      # Fishland: "The doors lead anywhere."
goggle_figure('morning', 55.0, 0, skin=teal_skin, pose='wave')        # Fishland: "Morning."
spiral_standing('giver', 60.0, holding=True)                          # Fishland 4: a present...
goggle_figure('receiver', 65.0, 0, pose='gift')                       # ...for this one.

# --- Props (x = 20, 23) -----------------------------------------------------------------------------
X = 20.0
c = 0.375
S.add('crate', L.box('crate_body', (X - c, 0, -c), (X + c, 2 * c, c), crate_wood, bevel=0.03))
for y in (0.06, 2 * c - 0.06):
    S.add('crate', L.box('crate_band', (X - c - 0.01, y - 0.035, -c - 0.01), (X + c + 0.01, y + 0.035, c + 0.01), iron, faces=['south', 'north', 'east', 'west']))
X = 23.0
S.add('bucket', L.cylinder('bucket_body', (X, 0, 0), 0.25, 0.5, bucket_wood, verts=14))
for y in (0.08, 0.38):
    S.add('bucket', L.cylinder('bucket_band', (X, y, 0), 0.26, 0.05, iron, verts=14, cap=False))
S.add('bucket', L.beam('bucket_handle', (X - 0.24, 0.5, 0), (X + 0.24, 0.5, 0), 0.015, iron, verts=4))

# Props made with Meshy from the concept (fbqkit.PROPS, tools/blender/meshy/prop-*.glb), each at
# its own x: the potted topiary from the lobbies, and the houses' and offices' printer, pouf,
# stool and waste bin.
MESHY_PROPS = {'pottree': ('tree', 70.0), 'printer': ('printer', 75.0), 'pouf': ('pouf', 78.0),
               'stool': ('stool', 81.0), 'bin': ('bin', 84.0)}
for group, (kind, X) in MESHY_PROPS.items():
    S.add(group, *fbqkit.meshy_prop(kind, (X, 0, 0)))

# A soft studio rig: warm key from the front, cool rim from behind, so they sit in the night.
L.sun('LGT_Key', (-0.3, -0.8, -0.6), '#fff0e4', 1.6)
L.sun('LGT_Rim', (0.2, -0.5, 1.0), '#6ab0e0', 1.4)

if '--preview' in sys.argv:
    os.makedirs(OUT, exist_ok=True)
    L.preview(os.path.join(OUT, 'neighbours-preview.png'), (11.5, 0.9, 0), distance=15, size=(1200, 520))
    L.preview(os.path.join(OUT, 'neighbours-preview2.png'), (41.0, 0.9, 0), distance=17, size=(1200, 520))
    L.preview(os.path.join(OUT, 'neighbours-preview3.png'), (62.5, 0.9, 0), distance=14, size=(1200, 520))
    sys.exit(0)

origins = {'hummers': 0.0, 'waiting': 5.0, 'fornow': 10.0, 'garden': 15.0, 'crate': 20.0, 'bucket': 23.0,
           'laundry': 30.0, 'hum_violet': 35.0, 'hum_pink': 40.0, 'clerk': 45.0, 'doorman': 50.0, 'morning': 55.0,
           'giver': 60.0, 'receiver': 65.0, **{group: X for group, (_, X) in MESHY_PROPS.items()}}
PROPS = ('crate', 'bucket', *MESHY_PROPS)
if '--street-people' in sys.argv:
    from pathlib import Path
    from neighbour_ink import print_people
    base = next((Path(arg) for arg in sys.argv[1:] if arg.endswith('.glb')), None)
    print_people(Path(L.ROOT) / 'public' / 'sets' / 'neighbours.glb', S.groups, origins, base)
    sys.exit(0)
size = 256 if FAST else 1024
if CROSSING_PROPS:
    props = []
    for name in PROPS:
        ob = L.bake(name, S.groups[name], 256, OUT, samples=16, finish=ink.finish, prepare=ink.unwrap)
        L.recenter(ob, origins[name], 0)
        ob.name = name
        props.append(ob)
    L.export_glb(os.path.join(L.ROOT, 'public', 'sets', 'crossing', 'props.glb'), props, surface_data=True)
    sys.exit(0)

people, props = [], []
for group, objs in S.groups.items():
    ob = L.bake(group, objs, 512 if group in PROPS else size, OUT, samples=16 if FAST else 64)
    L.recenter(ob, origins[group], 0)
    ob.name = group
    (props if group in PROPS else people).append(ob)
L.export_glb(os.path.join(L.ROOT, 'public', 'sets', 'neighbours.glb'), people)
L.export_glb(os.path.join(L.ROOT, 'public', 'sets', 'props.glb'), props)
L.save_blend(os.path.join(OUT, 'neighbours.blend'))
