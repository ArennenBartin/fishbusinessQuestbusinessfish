"""The Moon Tower's shared kit.

- Drawn materials: MoonTower's printing plates (moquette, flagstones, joinery, enamel) inked in
  its palettes, so the tower is drawn the way the commute is (see interior_materials.py).
- Kit pieces: MoonTower's Blender kit (kit/tower/*.glb, built by its build_tower_rebuild_kit.py),
  imported, re-materialled with the drawn materials, and placed in game space.
- Round rooms: rings, curved walls, railings and flights of stairs that follow an arc, with the
  colliders to match.

Game space throughout: x east, y up, z south (fbqlib.B turns it into Blender's).
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix

import fbqlib as L
import interior_materials as ink

KIT = os.path.join(os.path.dirname(__file__), 'kit', 'tower')
MANIFEST = json.load(open(os.path.join(KIT, 'kit_manifest.json')))

# slot: (plate, 'ink pigment wear', repeat in metres, how strongly the plate shows)
PLATES = {
    'brass': ('enamel', '493122 b78a49 ebd296', 0.85, 0.75),
    'carpet': ('moquette', '331327 863448 aa7657', 1.65, 0.95),
    'carpet_scallop': ('moquette', '2b162a 813449 ca965d', 2.4, 0.95),
    'cobalt_enamel': ('enamel', '141633 374d92 8293ab', 1.2, 0.9),
    'crimson_panel': ('timber', '250e1b 703043 b45c47', 2.1, 0.92),
    'door_paint': ('timber', '162425 405b43 aa9162', 1.15, 0.9),
    'floor_gallery': ('flags', '211926 4f404b 7e6359', 2.3, 0.95),
    'iron_crimson': ('enamel', '220f1c 783347 ba7250', 1.5, 0.85),
    'jade_enamel': ('enamel', '0b2828 336c55 92aa75', 1.38, 0.9),
    'jade_top': ('enamel', '0b2629 3d7968 afb785', 0.82, 0.9),
    'patinated_bronze': ('enamel', '302022 72583b b98b54', 1.25, 0.8),
    'plaster_dark': ('enamel', '110e19 322334 564052', 2.9, 0.9),
    'steel': ('enamel', '292c3a 6c6972 bdb8ac', 0.8, 0.75),
    'tile_checker': ('flags', '211928 71505d ab8263', 2.4, 0.95),
    'tile_crimson': ('flags', '2d1824 993c48 bd7961', 2.1, 0.95),
    'tile_teal': ('flags', '0a232a 245e61 77a596', 1.6, 0.95),
    'umbrella_cloth': ('enamel', '261730 753251 af6574', 0.87, 0.85),
    'velvet_crimson': ('enamel', '2b122a 8a3249 be6a67', 0.6, 0.85),
    'velvet_rust': ('enamel', '38202b aa5038 ce8162', 0.68, 0.85),
    'wall_plaster': ('enamel', '2e1b26 775443 ab8764', 2.8, 0.9),
    'wallpaper_plum': ('timber', '271524 693545 966451', 1.4, 0.9),
    'wood_dark': ('timber', '241820 674236 a27348', 1.5, 0.9),
    'wood_red': ('timber', '351823 90503a c88a51', 1.6, 0.9),
    # Slots MoonTower paints flat, given plates here so they're drawn like everything else.
    'black': ('enamel', '07060a 1a1620 34303a', 1.0, 0.8),
    'paper': ('enamel', '3a3026 b8a684 e8dcc0', 0.6, 0.6),
    'linen': ('enamel', '3e3836 a89c8a e4dccb', 0.9, 0.7),
    'linen_stripe': ('timber', '3a2a2e a8949a e0d2c8', 0.5, 0.7),
    'leather': ('timber', '24140f 6a3a22 a8683c', 0.9, 0.85),
    'porcelain': ('enamel', '4a4a52 bdb8b2 f0ece4', 0.9, 0.6),
    'rubber': ('enamel', '060608 141418 2a2a30', 1.0, 0.7),
    'glass_dark': ('enamel', '050810 101a26 34506a', 1.0, 0.6),
    'picture': ('enamel', '2a1830 8a4a6a d8a0a0', 0.5, 0.6),
    'shade_inner': ('enamel', '8a6a30 e8c87a fff0c0', 0.5, 0.4),
    'oxblood': ('moquette', '1d0a12 5a1a28 8a3a3a', 1.65, 0.95),
    'carpet_yellow': ('moquette', '5a3a08 c89a1e f0d060', 1.65, 0.9),
    # The business floors (business.py), after the fbq-1 concepts.
    'desk_yellow': ('timber', '6a4214 d8a848 f4dc8c', 1.2, 0.9),
    'plastic_pink': ('enamel', '6a0a5a e83cc0 ffa8ec', 0.8, 0.85),
    'chair_red': ('enamel', '4a0810 c4303a f07a70', 0.8, 0.85),
    'monitor_beige': ('enamel', '48423a b4ac9c e8e2d4', 0.7, 0.8),
    'office_wall': ('timber', '060509 1a1220 3c2a3e', 1.1, 0.9),
    'whiteboard': ('enamel', '7a7a84 dcdcd8 fbfbf6', 0.6, 0.6),
    'carpet_red': ('moquette', '34040a 9c141c dc3c2a', 1.4, 0.95),
    'mat_cyan': ('moquette', '08404e 1cb8d0 a0f0f8', 1.0, 0.9),
    'folder': ('enamel', '6a3a10 e08a28 f8c870', 0.5, 0.7),
}
# Things that give light: (colour, strength).
GLOWS = {
    'bulb': ('#ffd28a', 6.0),
    'window_glow': ('#f7af63', 2.5),
    'tube_glow': ('#c8ffb0', 4.0),
    'screen': ('#7ab0c8', 1.6),
    'lamp_green': ('#b8f0a0', 3.0),
    'night_window': ('#2a3a6a', 1.2),
    'window_dim': ('#4a5a8a', 1.0),
    'daylight': ('#fff0c8', 3.5),
    'red_bulb': ('#ff3030', 5.0),
}
# Slots that are other slots by another name.
ALIAS = {'glass_clear': 'glass_dark', 'picture_landscape': 'picture'}
# MoonTower's painted guest-room surfaces (textures/tower/gr): slot -> (file, repeat in metres).
GR = {slot: tuple(v) for slot, v in json.load(open(os.path.join(os.path.dirname(__file__), 'textures', 'tower', 'gr', 'tiles.json'))).items()}
ink.TOWER.update(PLATES)
ink.TOWER.update({slot: (f'gr/{name}', 'albedo', tile, 1.0) for slot, (name, tile) in GR.items()})

_mats = {}


def tmat(slot):
    """The drawn material for one of the tower's slots."""
    slot = slot.split('.')[0]
    if slot in _mats:
        try:
            _mats[slot].name  # Still there? fbqlib.reset() clears the scene between rooms.
            return _mats[slot]
        except ReferenceError:
            pass
    slot = ALIAS.get(slot, slot)
    if slot in GLOWS:
        color, strength = GLOWS[slot]
        m = L.mat_emit(f'MAT_Emissive_T_{slot}', color, strength)
    elif slot in GR:
        m = L.mat_flat(f'MAT_T_{slot}', '#808080', 0.0)
    else:
        plate, colors, tile, _ = PLATES.get(slot, PLATES['wall_plaster'])
        pigment = '#' + colors.split()[1]
        m = L.mat_flat(f'MAT_T_{slot}', pigment, 0.12)
    _mats[slot] = m
    return m


def face_yaw(fx, fz):
    """Blender z rotation that turns a kit piece (front to game south) to face (fx, fz)."""
    return math.atan2(fx, fz)


FITS = {}


def fit(name, meshes, cell=0.1, tol=0.12):
    """Boxes that follow a kit piece's drawn shape, in kit space (x right, y up, z to its front):
    its top on a 10 cm grid, each box standing from the floor to the top of what's over it, cells
    of about the same height merged into strips and the strips into blocks. Cached by piece."""
    if name in FITS:
        return FITS[name]
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    for o in meshes:
        me = o.data.copy()
        me.transform(o.matrix_world)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    lo, hi = MANIFEST[name]['aabb_min'], MANIFEST[name]['aabb_max']
    nx, nz = max(1, round((hi[0] - lo[0]) / cell)), max(1, round((hi[2] - lo[2]) / cell))
    sx, sz = (hi[0] - lo[0]) / nx, (hi[2] - lo[2]) / nz
    top = [[None] * nx for _ in range(nz)]
    for j in range(nz):
        for i in range(nx):
            x, z = lo[0] + (i + 0.5) * sx, lo[2] + (j + 0.5) * sz
            loc = tree.ray_cast(Vector((x, -z, hi[1] + 1.0)), Vector((0, 0, -1)), hi[1] - lo[1] + 2.0)[0]
            if loc is not None and loc.z - lo[1] > 0.1:  # Lower than that (a lamp's foot) he steps over.
                top[j][i] = round(loc.z / 0.05) * 0.05
    strips = []  # (j, i0, i1, height)
    for j in range(nz):
        i = 0
        while i < nx:
            if top[j][i] is None:
                i += 1
                continue
            i0, h0, h = i, top[j][i], top[j][i]
            while i + 1 < nx and top[j][i + 1] is not None and abs(top[j][i + 1] - h0) <= tol:
                i += 1
                h = max(h, top[j][i])
            strips.append([j, j, i0, i, h])
            i += 1
    blocks = []
    for s in strips:
        b = next((b for b in blocks if b[1] == s[0] - 1 and b[2] == s[2] and b[3] == s[3] and abs(b[4] - s[4]) <= tol), None)
        if b:
            b[1], b[4] = s[0], max(b[4], s[4])
        else:
            blocks.append(s)
    blocks.sort(key=lambda b: -(b[1] - b[0] + 1) * (b[3] - b[2] + 1))  # the biggest first: it carries the name
    FITS[name] = [((lo[0] + b[2] * sx, lo[1], lo[2] + b[0] * sz), (lo[0] + (b[3] + 1) * sx, b[4], lo[2] + (b[1] + 1) * sz)) for b in blocks]
    return FITS[name]


def place_boxes(S, id, boxes, at, yaw, scale=1.0, **extra):
    """Kit-space boxes into the game as solids (or hulls, when turned off the grid). The first
    carries id and extra (a name makes it something Fish can use); the rest are id~1, id~2..."""
    c, s_ = math.cos(yaw), math.sin(yaw)
    square = abs(s_) < 1e-3 or abs(c) < 1e-3
    for k, (lo, hi) in enumerate(boxes):
        pts = []
        for x in (lo[0], hi[0]):
            for z in (lo[2], hi[2]):
                gx, gz = at[0] + (x * c + z * s_) * scale, at[2] + (-x * s_ + z * c) * scale
                for y in (lo[1], hi[1]):
                    pts.append((gx, at[1] + y * scale, gz))
        pid = id if k == 0 else f'{id}~{k}'
        more = extra if k == 0 else {}
        if square:
            S.solid(pid, tuple(min(p[i] for p in pts) for i in range(3)), tuple(max(p[i] for p in pts) for i in range(3)), **more)
        else:
            S.hull(pid, pts, **more)


def piece(S, group, kit, at, facing=(0.0, 1.0), scale=1.0, solid=None, remap=None, **extra):
    """Place one of MoonTower's kit pieces. Returns its objects (already in the bake group).
    solid: a collider id, for solids that follow the piece's drawn shape (see fit). Extra keys
    (name, account, hit...) go on the first, making the piece something Fish can use.
    remap: {slot: other slot}, to draw some of its parts in another material."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'{kit}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    if solid:
        bpy.context.view_layer.update()
        boxes = fit(kit, [o for o in new if o.type == 'MESH'])
    yaw = face_yaw(*facing)
    m = Matrix.Translation(L.B(*at)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(scale, 4)
    meshes = []
    for o in new:
        if o.parent is None:
            o.matrix_world = m @ o.matrix_world
        for c in o.users_collection:
            c.objects.unlink(o)
        L.collection('COL_Visual').objects.link(o)
        if o.type == 'MESH':
            for slot in o.material_slots:
                if slot.material:
                    name = slot.material.name.split('.')[0]
                    slot.material = tmat((remap or {}).get(name, name))
            # MoonTower box-projects its UVs in metres: the drawings follow them.
            if o.data.uv_layers:
                o.data.uv_layers[0].name = 'ShellMetres'
            meshes.append(o)
    bpy.context.view_layer.update()
    # Bake groups want plain meshes with their transforms applied.
    world = {o: o.matrix_world.copy() for o in meshes}
    for o in meshes:
        o.data = o.data.copy()
        o.data.transform(world[o])
    for o in meshes:
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    if group:
        S.add(group, *meshes)
    if solid:
        place_boxes(S, solid, boxes, at, yaw, scale, **extra)
    return meshes


# --- Round rooms -----------------------------------------------------------------------------------
def polar(c, r, a, y=0.0):
    """Game point at radius r and angle a (radians: 0 east, pi/2 south) round centre c."""
    return (c[0] + r * math.cos(a), y, c[1] + r * math.sin(a))


def ring(c, r0, r1, res=96):
    """The flat ring between two radii, as a shapely area."""
    outer = L.Point(c).buffer(r1, resolution=res)
    return outer.difference(L.Point(c).buffer(r0, resolution=res)) if r0 > 0 else outer


def sector(c, r0, r1, a0, a1, step=math.radians(3)):
    """A piece of ring from angle a0 to a1 (radians), as a shapely area."""
    n = max(2, int(abs(a1 - a0) / step) + 1)
    angs = [a0 + (a1 - a0) * i / (n - 1) for i in range(n)]
    pts = [(c[0] + r1 * math.cos(a), c[1] + r1 * math.sin(a)) for a in angs]
    pts += [(c[0] + r0 * math.cos(a), c[1] + r0 * math.sin(a)) for a in reversed(angs)]
    return L.Polygon(pts)


def _arc_angles(a0, a1, step):
    n = max(1, int(math.ceil(abs(a1 - a0) / step)))
    return [a0 + (a1 - a0) * i / n for i in range(n + 1)]


def arc_wall(name, c, r, a0, a1, y0, y1, mat, inward=True, step=math.radians(3)):
    """A curved wall on radius r from angle a0 to a1, facing the middle (or away from it).
    Carries a ShellMetres UV (along the arc and up) so drawings don't smear round it."""
    angs = _arc_angles(a0, a1, step)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('ShellMetres')
    lo = [bm.verts.new(L.B(*polar(c, r, a, y0))) for a in angs]
    hi = [bm.verts.new(L.B(*polar(c, r, a, y1))) for a in angs]
    for i in range(len(angs) - 1):
        quad = [lo[i], lo[i + 1], hi[i + 1], hi[i]]
        f = bm.faces.new(quad)
        s0, s1 = r * (angs[i] - a0), r * (angs[i + 1] - a0)
        for loop, (u, v) in zip(f.loops, ((s0, y0), (s1, y0), (s1, y1), (s0, y1))):
            loop[uv].uv = (u, v)
    bm.normal_update()
    # Facing the middle means the normal points toward the centre (judged at the first face).
    mid = polar(c, r, (angs[0] + angs[1]) / 2)
    bm.faces.ensure_lookup_table()
    f0 = bm.faces[0]
    want = L.B(c[0] - mid[0], 0, c[1] - mid[2]) if inward else L.B(mid[0] - c[0], 0, mid[2] - c[1])
    if f0.normal.dot(want) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return L.mesh_obj(name, bm, mat)


def rail_arc(name, c, r, a0, a1, y, top_mat, post_mat, h=1.0, spacing=0.45, step=math.radians(6)):
    """A low, open railing along an arc: a top rail on posts. Returns its objects."""
    angs = _arc_angles(a0, a1, step)
    objs = []
    for i in range(len(angs) - 1):
        objs.append(L.beam(f'{name}_Top', polar(c, r, angs[i], y + h), polar(c, r, angs[i + 1], y + h), 0.035, top_mat))
        objs.append(L.beam(f'{name}_Low', polar(c, r, angs[i], y + 0.12), polar(c, r, angs[i + 1], y + 0.12), 0.02, post_mat, verts=4))
    n = max(1, int(abs(a1 - a0) * r / spacing))
    bm = bmesh.new()
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        x, _, z = polar(c, r, a)
        big = i % 6 == 0
        w = 0.045 if big else 0.018
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(L.B(x, y + h / 2, z)) @ Matrix.Rotation(-a, 4, 'Z') @ Matrix.Diagonal((w, w, h, 1)))
    objs.append(L.mesh_obj(f'{name}_Posts', bm, post_mat))
    return objs


def rail_solid(S, id, c, r, a0, a1, y, h=1.05, step=math.radians(12), thick=0.12):
    """The railing's collider: straight lengths of wall along the arc."""
    angs = _arc_angles(a0, a1, step)
    for i in range(len(angs) - 1):
        S.wall(f'{id}-{i}', polar(c, r, angs[i])[::2], polar(c, r, angs[i + 1])[::2], thick, y - 0.2, y + h)


def wall_solid(S, id, c, r, a0, a1, y0, y1, thick=0.8, step=math.radians(10)):
    """A round wall's collider, just behind its face at radius r."""
    angs = _arc_angles(a0, a1, step)
    rr = r + thick / 2
    for i in range(len(angs) - 1):
        # Long enough that neighbouring lengths overlap, so there's no gap at the joins.
        a, b = polar(c, rr, angs[i] - 0.01), polar(c, rr, angs[i + 1] + 0.01)
        S.wall(f'{id}-{i}', (a[0], a[2]), (b[0], b[2]), thick, y0, y1)


def flight(name, S, c, r0, r1, a0, a1, y0, y1, tread_mat, riser_mat, rise=0.18, id=None):
    """Stairs climbing along an arc from (a0, y0) to (a1, y1), between radii r0 and r1.
    Drawn as steps; walked as a smooth ramp (the physics goes up the nosings)."""
    n = max(2, int(round((y1 - y0) / rise)))
    objs = []
    bm = bmesh.new()
    treads = []
    for i in range(n):
        s0, s1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        top = y0 + (y1 - y0) * (i + 1) / n
        sec = sector(c, r0, r1, min(s0, s1), max(s0, s1), step=math.radians(1.5))
        pts = list(sec.exterior.coords)[:-1]
        vs_top = [bm.verts.new(L.B(x, top, z)) for x, z in pts]
        vs_bot = [bm.verts.new(L.B(x, y0 - 0.25, z)) for x, z in pts]
        treads.append(bm.faces.new(vs_top))
        bm.faces.new(list(reversed(vs_bot)))
        for k in range(len(pts)):
            a, b = k, (k + 1) % len(pts)
            bm.faces.new([vs_bot[a], vs_bot[b], vs_top[b], vs_top[a]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.material_index = 0 if f in treads else 1
    objs.append(L.mesh_obj(f'{name}_Steps', bm, [tread_mat, riser_mat]))
    if S is not None:
        segs = max(3, int(abs(a1 - a0) / math.radians(4)))
        for i in range(segs):
            t0, t1 = i / segs, (i + 1) / segs
            b0, b1 = a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1
            h0, h1 = y0 + (y1 - y0) * t0, y0 + (y1 - y0) * t1
            pts = []
            for a, h in ((b0, h0), (b1, h1)):
                for r in (r0, r1):
                    x, _, z = polar(c, r, a)
                    pts += [(x, h, z), (x, y0 - 0.3, z)]
            S.hull(f'{id or name}-{i}', pts)
    return objs


def local(at, facing, dx=0.0, dy=0.0, dz=0.0):
    """The game point dx to the right, dy up and dz in front of a piece at `at` facing `facing`
    (right as the piece's own x axis: east for a piece facing south)."""
    yaw = face_yaw(*facing)
    c, s = math.cos(yaw), math.sin(yaw)
    return (at[0] + dx * c + dz * s, at[1] + dy, at[2] - dx * s + dz * c)


def double_door(S, group, at, facing, scale=1.0):
    """MoonTower's double door: its frame and two shut leaves."""
    piece(S, group, 'door_double_frame', at, facing, scale)
    for dx in (-0.95, 0.0):
        piece(S, group, 'door_double_leaf', local(at, facing, dx * scale, 0, 0.0), facing, scale)


def guest_door(S, group, at, facing, scale=1.0):
    """A numbered guest door, shut."""
    piece(S, group, 'door_guest_frame', at, facing, scale)
    piece(S, group, 'door_guest_leaf', local(at, facing, -0.5 * scale, 0, 0.0), facing, scale)


def ring_solid(S, id, c, r0, r1, y0, y1, holes=(), n=48):
    """A round floor's collider as n quad sectors (exactly convex, unlike a cut-up polygon).
    holes: (a0, a1, r) spans in radians where the floor stops at radius r (a stairwell)."""
    cuts = sorted({2 * math.pi * i / n for i in range(n + 1)} | {a % (2 * math.pi) for h in holes for a in h[:2]})
    k = 0
    for b0, b1 in zip(cuts, cuts[1:]):
        if b1 - b0 < 1e-4:
            continue
        mid = (b0 + b1) / 2
        outer = r1
        for a0, a1, r in holes:
            if (mid - a0) % (2 * math.pi) < (a1 - a0) % (2 * math.pi):
                outer = r
        if outer <= r0:
            continue
        pts = []
        for a in (b0, b1):
            for r in (r0, outer):
                x, _, z = polar(c, r, a)
                pts += [(x, y0, z), (x, y1, z)]
        S.hull(f'{id}-{k}', pts)
        k += 1


def _oriented_box(bm, at, facing, dx0, dx1, y0, y1, dz0, dz1):
    """A box in a piece's own frame (x right, z out of the wall), added to bm."""
    pts = [local(at, facing, x, y, z) for x in (dx0, dx1) for y in (y0, y1) for z in (dz0, dz1)]
    vs = [bm.verts.new(L.B(*p)) for p in pts]
    idx = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    for f in idx:
        bm.faces.new([vs[i] for i in f])


def simple_door(S, group, at, facing, scale=1.0, lit=False):
    """A shut guest door for the far galleries: a frame, a leaf and a brass number plate,
    a few dozen faces where MoonTower's carved one has over a thousand."""
    w, h = 1.0 * scale, 2.25 * scale
    frame, leaf, plate = bmesh.new(), bmesh.new(), bmesh.new()
    for s in (-1, 1):
        _oriented_box(frame, at, facing, s * w / 2 - 0.08 * scale, s * w / 2 + 0.08 * scale, 0, h + 0.1 * scale, -0.05, 0.12)
    _oriented_box(frame, at, facing, -w / 2 - 0.14 * scale, w / 2 + 0.14 * scale, h, h + 0.22 * scale, -0.05, 0.16)
    _oriented_box(leaf, at, facing, -w / 2, w / 2, 0, h, -0.05, 0.04)
    _oriented_box(plate, at, facing, -0.12 * scale, 0.12 * scale, h + 0.32 * scale, h + 0.46 * scale, 0.0, 0.03)
    for bm in (frame, leaf, plate):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    objs = [L.mesh_obj('SM_DoorFrame', frame, tmat('wood_dark')),
            L.mesh_obj('SM_DoorLeaf', leaf, tmat('window_glow' if lit else 'door_paint')),
            L.mesh_obj('SM_DoorPlate', plate, tmat('brass'))]
    S.add(group, *objs)
    return objs


def lantern(S, group, at, hang_from, scale=1.0):
    """A brass hanging lantern on a chain: four corner posts, a cap and a glowing bulb."""
    x, y, z = at
    s = 0.22 * scale
    bm = bmesh.new()
    for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(L.B(x + dx * s, y + 0.3 * scale, z + dz * s)) @ Matrix.Diagonal((0.03, 0.03, 0.62 * scale, 1)))
    for yy in (y, y + 0.62 * scale):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(L.B(x, yy, z)) @ Matrix.Diagonal((2 * s + 0.05, 2 * s + 0.05, 0.05, 1)))
    objs = [L.mesh_obj('SM_Lantern', bm, tmat('brass')),
            L.blob('SM_LanternBulb', (x, y + 0.3 * scale, z), (0.12 * scale, 0.16 * scale, 0.12 * scale), tmat('bulb'), seg=8, rings=6),
            L.beam('SM_LanternChain', (x, y + 0.64 * scale, z), (x, hang_from, z), 0.012, tmat('brass'), verts=4)]
    S.add(group, *objs)
    return objs


def sconce(S, group, at, facing):
    """A small green-shaded wall lamp: an arm, a cone shade and its bulb."""
    arm_end = local(at, facing, 0, 0.1, 0.32)
    objs = [L.beam('SM_SconceArm', local(at, facing, 0, 0, 0.02), arm_end, 0.018, tmat('brass'), verts=4),
            L.cone('SM_SconceShade', (arm_end[0], arm_end[1] - 0.12, arm_end[2]), (arm_end[0], arm_end[1] + 0.06, arm_end[2]), 0.17, tmat('jade_enamel'), verts=10),
            L.blob('SM_SconceBulb', (arm_end[0], arm_end[1] - 0.12, arm_end[2]), (0.05, 0.05, 0.05), tmat('bulb'), seg=6, rings=4)]
    S.add(group, *objs)
    return objs
