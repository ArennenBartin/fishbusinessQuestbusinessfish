"""The commute's shared set pieces: houses, lamps, fences, terraces, walls and materials.

Every area script builds from these, so Fishland, its canals and its lobby read as one place.
All positions are game coordinates (x east, y up, z south toward the camera).
"""
import math
import os

import fbqlib as L

LINE = lambda face, text: {'face': face, 'text': text}  # noqa: E731
FISH = lambda text: LINE('Actor1', text)  # noqa: E731
THEM = lambda text: LINE('', text)  # noqa: E731

MOSS = ['#34440f', '#4a5a18', '#2a360c']
SWIRL = ['#d01c74', '#a8c820', '#3a2ab8', '#e8408a', '#c0d838']


def mat_swirl(name, palette=SWIRL, scale=0.2, glow=0.45, moss_below=0.35):
    """The painted swirl walls: broad bands of magenta, lime, cream, violet and blue flowing
    across the wall in S-curves, laid on in thick strokes, in panels with dark joints between."""

    def build(n):
        # Flowing diagonal bands, bent about by a big lazy warp into S-curves.
        w = n.warp(0.32, 1.7)
        wave = n.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL')
        wave.inputs['Scale'].default_value = 0.15
        wave.inputs['Distortion'].default_value = 5.0
        wave.inputs['Detail'].default_value = 2.0
        wave.inputs['Detail Scale'].default_value = 0.55
        n.wire(w, wave.inputs['Vector'])
        k = len(palette)
        col = n.ramp(wave.outputs['Fac'], [(i / k, c) for i, c in enumerate(palette)], constant=True)
        # Thick strokes along the bands.
        streak = n.noise(16.0, 2.0, 0.6, vec=n.stretch(1.0, 1.0, vec=n.warp(3.0, 0.12), sz=0.25))
        shade = n.ramp(streak, [(0.25, (0.6, 0.6, 0.6, 1)), (0.75, (1.0, 1.0, 1.0, 1))])
        col = n.mix(1.0, col, shade, 'MULTIPLY')
        # The wall is cast in panels about three metres long: dark joints between them.
        sep = n.node('ShaderNodeSeparateXYZ')
        n.wire(n.pos, sep.inputs['Vector'])
        along = n.math('ADD', sep.outputs['X'], sep.outputs['Y'])
        joint = n.math('LESS_THAN', n.math('FRACT', n.math('DIVIDE', along, 3.1)), 0.012)
        col = n.mix(joint, col, '#08040a')
        low = n.math('LESS_THAN', n.math('ADD', n.height(), n.math('MULTIPLY', n.noise(3.0), 0.5)), moss_below)
        col = n.mix(n.math('MULTIPLY', low, 0.85), col, n.brush(MOSS, 9.0, 0.4))
        n.color(col)
        n.emit(col, n.math('MULTIPLY', n.math('SUBTRACT', 1.0, joint), glow))  # The paint glows, the way it does in the concepts.

    return L.material(name, build)


def mat_moss_path(name):
    """The commute's green path: worn stone grown over with moss, wet, a little lit from within
    so it reads at night the way it does in the concepts."""

    def build(n):
        col = n.brush(['#5e7018', '#6e8022', '#526414', '#7e8e2a', '#4a5a12'], 4.0, 0.35)
        edge = n.voronoi(2.4, 'DISTANCE_TO_EDGE', vec=n.warp(2.0, 0.08))
        col = n.mix(n.math('MULTIPLY', n.math('LESS_THAN', edge.outputs['Distance'], 0.05), 0.7), col, '#1a2008')
        wet = n.math('GREATER_THAN', n.noise(0.7, 2.0, 0.6), 0.58)
        col = n.mix(n.math('MULTIPLY', wet, 0.35), col, '#12160a')
        n.color(col)
        n.emit(col, 0.12)

    return L.material(name, build)


def mat_checker(name, a='#d8601a', b='#2a2aa8', scale=1.0):
    """The lobby floor: orange and blue tiles a metre square, painted, wet and shining."""

    def build(n):
        ck = n.node('ShaderNodeTexChecker')
        ck.inputs['Scale'].default_value = scale
        ck.inputs['Color1'].default_value = L.hexc(a)
        ck.inputs['Color2'].default_value = L.hexc(b)
        n.wire(n.stretch(0.7, 0.7), ck.inputs['Vector'])
        streak = n.noise(10.0, 2.0, 0.6, vec=n.stretch(1.0, 0.25, vec=n.warp(2.0, 0.1)))
        shade = n.ramp(streak, [(0.25, (0.7, 0.7, 0.7, 1)), (0.75, (1.0, 1.0, 1.0, 1))])
        col = n.mix(1.0, ck.outputs['Color'], shade, 'MULTIPLY')
        joint = n.voronoi(1.0, 'DISTANCE_TO_EDGE')
        n.color(col)
        n.emit(col, 0.18)

    return L.material(name, build)


def _segmented(area, a, b, step):
    """The same area, cut across every `step` metres along a -> b, so a slope laid over it bends
    smoothly (each piece gets its own corners)."""
    (ax, az), (bx, bz) = a, b
    ln = math.hypot(bx - ax, bz - az)
    ux, uz = (bx - ax) / ln, (bz - az) / ln
    cuts = []
    t = step
    while t < ln - 1e-6:
        x, z = ax + ux * t, az + uz * t
        cuts.append(L.LineString([(x - uz * 50, z + ux * 50), (x + uz * 50, z - ux * 50)]))
        t += step
    if not cuts:
        return area
    from shapely.ops import split
    pieces = [area]
    for c in cuts:
        nxt = []
        for p in pieces:
            nxt += list(split(p, c).geoms)
        pieces = nxt
    return L.MultiPolygon([p for p in pieces if p.geom_type == 'Polygon'])


def mat_blocks(name, palette, scale=1.5, mortar='#060409', moss=MOSS, paint=0.0, glow=0.0, floor=0.0):
    """Cut stone in courses: each block its own colour from the palette (some painted pink or
    magenta, as in the concepts), dark mortar, moss creeping up from the foot. The courses run
    along whichever way a wall faces."""

    def build(n):
        geo = n.node('ShaderNodeNewGeometry')
        nrm = n.node('ShaderNodeSeparateXYZ')
        n.wire(geo.outputs['Normal'], nrm.inputs['Vector'])
        pos = n.node('ShaderNodeSeparateXYZ')
        n.wire(n.pos, pos.inputs['Vector'])
        along_x = n.math('GREATER_THAN', n.math('ABSOLUTE', nrm.outputs['Y']), n.math('ABSOLUTE', nrm.outputs['X']))
        u = n.math('ADD', pos.outputs['Y'], n.math('MULTIPLY', along_x, n.math('SUBTRACT', pos.outputs['X'], pos.outputs['Y'])))
        uv = n.node('ShaderNodeCombineXYZ')
        n.wire(u, uv.inputs['X'])
        n.wire(pos.outputs['Z'], uv.inputs['Y'])
        wob = n.node('ShaderNodeVectorMath', operation='ADD')
        n.wire(uv.outputs['Vector'], wob.inputs[0])
        nz = n.node('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 3.0
        n.wire(uv.outputs['Vector'], nz.inputs['Vector'])
        sc = n.node('ShaderNodeVectorMath', operation='SCALE')
        n.wire(nz.outputs['Color'], sc.inputs[0])
        sc.inputs['Scale'].default_value = 0.035
        n.wire(sc.outputs['Vector'], wob.inputs[1])
        br = n.node('ShaderNodeTexBrick')
        br.offset = 0.5
        br.inputs['Color1'].default_value = (0, 0, 0, 1)
        br.inputs['Color2'].default_value = (1, 1, 1, 1)
        br.inputs['Mortar'].default_value = (0, 0, 0, 1)
        br.inputs['Scale'].default_value = scale
        br.inputs['Mortar Size'].default_value = 0.022
        br.inputs['Brick Width'].default_value = 0.62
        br.inputs['Row Height'].default_value = 0.27
        n.wire(wob.outputs['Vector'], br.inputs['Vector'])
        tone = n.node('ShaderNodeSeparateColor')
        n.wire(br.outputs['Color'], tone.inputs['Color'])
        k = len(palette)
        col = n.ramp(tone.outputs['Red'], [(i / k, c) for i, c in enumerate(palette)], constant=True)
        # Brushy within each block, darker at its edges.
        col = n.mix(1.0, col, n.brush(['#ffffff', '#d8d0d8', '#c0b8c4'], 6.0, 0.3), 'MULTIPLY')
        col = n.mix(br.outputs['Fac'], col, mortar)
        low = n.math('LESS_THAN', n.math('ADD', n.math('SUBTRACT', n.height(), floor), n.math('MULTIPLY', n.noise(2.5), 0.6)), 0.5)
        col = n.mix(n.math('MULTIPLY', low, n.math('GREATER_THAN', n.noise(7.0), 0.4)), col, n.brush(list(moss), 9.0, 0.4))
        n.color(L.grime(n, col, reach=0.5, floor=floor))
        if glow:
            n.emit(col, glow)

    return L.material(name, build)


def mat_setts(name, palette=('#1c1422', '#241a2a', '#2c2032', '#1a1420', '#30222e'), scale=3.2, moss=MOSS):
    """Yards and verges: worn stone setts, moss in some of the joints, dark wet patches."""

    def build(n):
        w = n.warp(1.5, 0.06)
        cells = n.voronoi(scale, vec=w)
        k = len(palette)
        col = n.ramp(cells.outputs['Color'], [(i / k, c) for i, c in enumerate(palette)], constant=True)
        col = n.mix(1.0, col, n.brush(['#ffffff', '#d0c8d0', '#b8b0bc'], 5.0, 0.35), 'MULTIPLY')
        edge = n.voronoi(scale, 'DISTANCE_TO_EDGE', vec=w)
        joint = n.math('LESS_THAN', edge.outputs['Distance'], 0.06)
        mossy = n.math('GREATER_THAN', n.noise(1.3, 2.0), 0.55)
        col = n.mix(joint, col, n.mix(mossy, '#050307', n.brush(list(moss), 8.0, 0.4)))
        wet = n.math('GREATER_THAN', n.noise(0.6, 2.0, 0.6), 0.6)
        col = n.mix(n.math('MULTIPLY', wet, 0.55), col, '#06040a')
        n.color(col)

    return L.material(name, build)


# The fish house made with Meshy from the concept (tools/blender/meshy/): every Fishland house is
# this one model, each in its own shade of its plaster (tinted()): Kit.house(..., model=HOUSE,
# tint=shade('blue', i)).
HOUSE = os.path.join(os.path.dirname(__file__), 'meshy', 'fish-house-pink.glb')
SHADES = {
    'pink': [(0, 1.0, 1.0), (-14, 1.1, 1.05), (12, 0.9, 0.92)],
    'blue': [(-112, 0.85, 0.62), (-130, 0.75, 0.58), (-98, 0.9, 0.66)],  # Dark, as the concept's are.
    'wine': [(18, 0.85, 0.62), (8, 0.95, 0.55), (26, 0.8, 0.6)],
    'slate': [(-125, 0.32, 0.62), (-140, 0.25, 0.56), (-110, 0.38, 0.66)],
    'sage': [(140, 0.42, 0.66), (128, 0.5, 0.6), (152, 0.36, 0.7)],
}


def shade(kind, i=0):
    """The i'th shade of a house colour (pink, blue, wine, slate, sage)."""
    return SHADES[kind][i % len(SHADES[kind])]


# Loose props made with Meshy from the concept (tools/blender/meshy/prop-*.glb), each fitted to
# its prop's size in src/set/room.ts (x across, y up, z deep; for round ones x is the diameter),
# standing on the floor, its front to the south. One model, every room it's in.
PROPS = {
    'printer': (0.9, 0.8, 0.7), 'pouf': (0.72, 0.42, 0.72), 'stool': (0.6, 0.55, 0.6), 'bin': (0.5, 0.62, 0.5),
    'tree': (0.7, 2.4, 0.7), 'monitor': (0.44, 0.42, 0.54), 'swivel': (0.52, 0.96, 0.54), 'chair': (0.46, 0.92, 0.46),
    'hatbox': (0.36, 0.22, 0.36), 'suitcase': (0.52, 0.45, 0.19), 'trunk': (0.8, 0.48, 0.46),
    'chandelier': (1.25, 1.2, 1.25),  # The Moon Tower's: ceiling cup to crescent moon.
}
# Props that are lights: their paint glows this much in an interior bake (interior_materials.install).
PROP_GLOW = {'chandelier': 0.55}
PROP_FILES = {'face': 'landmark-face-shale.glb'}  # Models that aren't props: the big stone face in Fishland 3.
_prop_models = {}


# Quarter turns (anticlockwise from above) for the models Meshy built facing another way.
PROP_TURNS = {'printer': 1, 'monitor': 1, 'swivel': 1, 'chair': 1, 'trunk': 1, 'face': 1}


def _prop_model(kind, tint=None):
    """A prop's Meshy model, read once: its mesh in a unit box (x and z -0.5..0.5, y 0..1), front
    to +z, with a grey material for the bake that carries its paint (see Kit.meshy)."""
    import bpy
    key = (kind, tint)
    if key in _prop_models:
        return _prop_models[key]
    path = os.path.join(os.path.dirname(__file__), 'meshy', PROP_FILES.get(kind, f'prop-{kind}.glb'))
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    parts = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']:
        bpy.data.objects.remove(o)
    for o in parts:
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = L.Matrix.Identity(4)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    me = ob.data
    # Meshy mostly builds the subject facing +x: turn it a quarter so it faces +z (game south),
    # and on by PROP_TURNS where it faced elsewhere.
    g = [(-z, y, x) for x, y, z in [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]]
    for _ in range(PROP_TURNS.get(kind, 0) % 4):
        g = [(z, y, -x) for x, y, z in g]
    lo = [min(p[k] for p in g) for k in range(3)]
    hi = [max(p[k] for p in g) for k in range(3)]
    span = [max(hi[k] - lo[k], 1e-6) for k in range(3)]
    for v, p in zip(me.vertices, g):
        v.co = ((p[0] - lo[0]) / span[0] - 0.5, (p[1] - lo[1]) / span[1], (p[2] - lo[2]) / span[2] - 0.5)  # Unit, game axes.
    image = None
    for slot in ob.material_slots:
        for n in slot.material.node_tree.nodes if slot.material and slot.material.use_nodes else []:
            if n.type == 'TEX_IMAGE' and n.image and image is None:
                image = n.image
    if image is not None:
        cap = 1024 if kind in PROP_FILES else 512  # Small things: a quarter of a house's paint is plenty.
        if image.size[0] > cap:
            image.scale(cap, cap)
        image.name = f'Meshy_prop-{kind}'
        if tint:
            image = tinted(image, f'Meshy_prop-{kind}_{len(_prop_models)}', *tint)
    if me.uv_layers:
        me.uv_layers[0].name = 'Pigment'
    grey = bpy.data.materials.new(f'MeshyLight_prop-{kind}')
    grey.use_nodes = True
    grey.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = L.hexc('#c4c4c4')
    grey.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.85
    grey['ink'] = 'meshy'
    grey['meshy_image'] = image.name if image else ''
    if kind in PROP_GLOW:
        grey['meshy_glow'] = PROP_GLOW[kind]
    me.materials.clear()
    me.materials.append(grey)
    for poly in me.polygons:
        poly.use_smooth = True
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    _prop_models[key] = me
    return me


def meshy_prop(kind, at, facing=(0.0, 1.0), size=None, name=None, tint=None):
    """One of the Meshy props, standing at `at` (game space) facing (fx, fz), fitted to `size`
    (default: its prop's). Returns [object], in COL_Visual, its transform applied."""
    import bpy
    sx, sy, sz = size or PROPS[kind]
    me = _prop_model(kind, tint).copy()
    yaw = math.atan2(facing[0], facing[1])  # As towerkit.face_yaw: turn the south-facing front to (fx, fz).
    c, s = math.cos(yaw), math.sin(yaw)
    for v in me.vertices:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        v.co = L.B(at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c)
    me.update()
    ob = bpy.data.objects.new(name or f'SM_Prop_{kind}', me)
    L.collection('COL_Visual').objects.link(ob)
    ob['meshy'] = True
    return [ob]


def tinted(image, name, hue, sat=1.0, val=1.0):
    """A copy of a painting with its pinks and reds turned round the colour wheel by hue degrees
    (saturation and value scaled), leaving browns, greens, greys and whites as they were."""
    import bpy
    import numpy as np
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    rgb = px[:, :3]
    mx, mn = rgb.max(1), rgb.min(1)
    d = mx - mn + 1e-6
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    H = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    S = d / (mx + 1e-6)
    V = mx
    # The plaster: magentas through reds, saturated. Softly, so patch edges don't band.
    span = np.minimum(np.abs(((H - 335) + 180) % 360 - 180) / 45, 1)
    m = np.clip((1 - span) * 1.6, 0, 1) * np.clip((S - 0.25) / 0.2, 0, 1)
    H2 = (H + hue * m) % 360
    S2 = np.clip(S * (1 + (sat - 1) * m), 0, 1)
    V2 = np.clip(V * (1 + (val - 1) * m), 0, 1)
    c = V2 * S2
    x = c * (1 - np.abs((H2 / 60) % 2 - 1))
    k = (H2 // 60).astype(int) % 6
    z = np.zeros_like(c)
    out = np.zeros_like(rgb)
    for i, (a, bb, cc) in enumerate([(c, x, z), (x, c, z), (z, c, x), (z, x, c), (x, z, c), (c, z, x)]):
        sel = k == i
        out[sel] = np.stack([a[sel], bb[sel], cc[sel]], 1)
    out += (V2 - c)[:, None]
    px[:, :3] = out
    img = bpy.data.images.new(name, w, h)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


class Kit:
    """Builders bound to one set (S) and its standard materials.

    W, D: the playable area. Ground and walls carry on past it (into the 'beyond' bake group,
    darkening into the night), so the place looks like it continues. Everything built through
    the Kit is also drawn on a plan, which check() reads to refuse a set where a terrace, a
    house or a crate stands on a road, or where the roads and paths don't all join up."""

    def __init__(self, S, swirl_glow=0.45, swirl_moss=0.35, W=None, D=None):
        self.S = S
        self.add = S.add
        self.W, self.D = W, D
        self.rect = L.Polygon([(0, 0), (W, 0), (W, D), (0, D)]) if W else None
        self.paved = []   # (name, area, y0, y1): ways Fish walks, at heights y0..y1
        self.blocks = []  # (name, footprint, y0, y1): things standing that a way must go round
        m = self.m = {}
        m['wet'] = L.mat_wet('MAT_Ground_Wet')
        m['stone'] = L.mat_patch('MAT_Stone_Painted', ['#2a1e2e', '#3a2838', '#46303e', '#2e2834', '#3c2a2a'], 3.0, moss=MOSS)
        m['stone_light'] = L.mat_patch('MAT_Stone_Coping', ['#4a3444', '#5a3e4e', '#3e3040', '#64404c'], 3.5, moss=MOSS)
        m['blue'] = L.mat_patch('MAT_Plaster_Blue', ['#1e2c74', '#2a3e96', '#243686', '#38389a', '#2e56a8', '#20428a'], 4.5)
        m['pink'] = L.mat_patch('MAT_Plaster_Pink', ['#6e1648', '#922260', '#5e1440', '#a82858', '#7e2470', '#9a2a44'], 4.5)
        m['eye'] = L.mat_patch('MAT_Eye_Ring', ['#2a8ab0', '#3aa8c8', '#2478a0', '#40b8d0'], 7.0, 0.25)
        m['wood'] = L.mat_wood('MAT_Wood_Door', '#8a4a1a')
        m['timber'] = L.mat_wood('MAT_Wood_Timber', '#4a2a1a', '#120804')
        m['crate'] = L.mat_wood('MAT_Wood_Crate', '#6a4a2a', '#1a0e06')
        m['iron'] = L.mat_flat('MAT_Iron_Dark', '#1a141c')
        m['brass'] = L.mat_flat('MAT_Brass', '#c89a4a', 0.2)
        m['glass'] = L.mat_flat('MAT_Glass_Dark', '#05070c', 0.1)
        m['window'] = L.mat_emit('MAT_Emissive_Window', '#ff9a40', 1.6)
        m['bulb'] = L.mat_emit('MAT_Emissive_Bulb', '#ffc060', 6.0)
        m['canvas'] = L.mat_cloth('MAT_Cloth_Awning', '#9a2a6a', '#c8487e')
        m['cloth_pink'] = L.mat_cloth('MAT_Cloth_Pink', '#b03a70')
        m['cloth_white'] = L.mat_cloth('MAT_Cloth_White', '#d8ccc4', '#b03a70')
        m['cloth_violet'] = L.mat_cloth('MAT_Cloth_Violet', '#7a3a9a')
        m['rope'] = L.mat_flat('MAT_Rope', '#5a4a3a')
        m['water'] = L.mat_water('MAT_Water_Canal')
        m['stitch'] = L.mat_flat('MAT_Stitch', '#e8dccc', 0.1)
        m['grass'] = L.mat_patch('MAT_Ground_Hill', ['#4a1a2e', '#5a2238', '#3e1628', '#682a3c', '#4a2224'], 2.5, 0.35, reach=0.3)
        m['kerb'] = L.mat_patch('MAT_Kerb_Moss', ['#6a7a20', '#7a8a2a', '#5a6a18', '#8a9a30'], 6.0, 0.3, reach=0.1)
        m['swirl'] = mat_swirl('MAT_Swirl_Wall', glow=swirl_glow, moss_below=swirl_moss)
        m['yard'] = mat_setts('MAT_Yard_Setts')
        self.block_palette = ['#3a2c42', '#4a3648', '#40324c', '#b0307a', '#3a2e44', '#56404e', '#d04a8a', '#4a3a46', '#6a2a5a']
        m['blocks'] = mat_blocks('MAT_Wall_Blocks', self.block_palette, glow=0.1)
        m['flags'] = L.mat_patch('MAT_Path_Flags', ['#3a2c3c', '#46343e', '#322636', '#4e3a44'], 2.2, 0.3, reach=0.15)
        m['soil'] = L.mat_patch('MAT_Soil_Bed', ['#1e1218', '#2a1820', '#24141a'], 3.0, 0.3, reach=0.2)

    # --- The plan: areas, splitting at the edge, and the checks ------------------------------------
    def split(self, geom):
        """(the part inside the playable area, the part past its edges)"""
        if not self.rect:
            return geom, None
        return geom.intersection(self.rect), geom.difference(self.rect)

    def area(self, name, geom, mat, y=0.0, group='ground', height=None):
        """A surface over an area; what lies past the edge goes in the 'beyond' bake."""
        inside, outside = self.split(geom)
        if inside is not None and not inside.is_empty:
            self.add(group, L.surface(name, inside, mat, y, height))
        if outside is not None and not outside.is_empty and outside.area > 1e-3:
            self.add('beyond', L.surface(name + '_Beyond', outside, mat, y, height))

    def faces(self, name, geom, y0, y1, mat, group='ground', outward=True):
        """Upright faces round an area (walls of a terrace; or, not outward, a canal's walls
        facing into it), split at the edge like area()."""
        inside, outside = self.split(geom)
        if inside is not None and not inside.is_empty:
            ob = L.sides(name, geom, y0, y1, mat, outward=outward)
            # Keep only the faces inside the playable area in this group, the rest beyond.
            self._split_faces(ob, group)
        elif outside is not None and not outside.is_empty:
            self.add('beyond', L.sides(name + '_Beyond', geom, y0, y1, mat, outward=outward))

    def _split_faces(self, ob, group):
        if not self.rect:
            self.add(group, ob)
            return
        me = ob.data
        out_faces = [p.index for p in me.polygons if not self.rect.buffer(0.01).contains(L.Point(p.center.x, -p.center.y))]
        if not out_faces:
            self.add(group, ob)
            return
        bm = L.bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        far = [bm.faces[i] for i in out_faces]
        bm2 = L.bmesh.new()
        vmap = {}
        for f in far:
            vs = []
            for v in f.verts:
                if v.index not in vmap:
                    vmap[v.index] = bm2.verts.new(v.co)
                vs.append(vmap[v.index])
            bm2.faces.new(vs)
        L.bmesh.ops.delete(bm, geom=far, context='FACES')
        bm.to_mesh(me)
        bm.free()
        self.add(group, ob)
        self.add('beyond', L.mesh_obj(ob.name + '_Beyond', bm2, list(me.materials)))

    def pave(self, name, geom, y0=0.0, y1=None, place=False):
        """Mark an area as a way Fish walks (roads, paths, steps, ramps), for check(). A place
        (a square, a yard) joins the ways up but may have things standing on it."""
        self.paved.append((name, geom, y0, y0 if y1 is None else y1, place))

    def block(self, name, footprint, y0, y1, stop=False):
        """Mark a footprint as something standing (a house, a terrace, a crate), for check().
        stop: it stands across a way on purpose, where the way runs on past the edge."""
        self.blocks.append((name, footprint, y0, y1, stop))

    def check(self, joined=True):
        """Refuse a set that doesn't make sense as a place: something standing on a way, ways
        that don't join up, or a door that no way leads to."""
        bad = []
        edge = self.rect.exterior.buffer(1.2) if self.rect else None
        for pn, pa, py0, py1, place in self.paved:
            for bn, bf, by0, by1, stop in self.blocks:
                # Standing on this way: it rises from below its surface to above its feet.
                if place or by1 <= min(py0, py1) + 0.3 or by0 >= max(py0, py1) + 0.3:
                    continue
                o = pa.intersection(bf).area
                if o > 0.02 and not (stop and edge is not None and edge.contains(bf)):
                    bad.append(f'{bn} stands on {pn} ({o:.2f} m2)')
        ways = L.unary_union([g for _, g, _, _, _ in self.paved]).buffer(0.06)
        inside = ways.intersection(self.rect) if self.rect else ways
        if joined and len(L.polys(inside)) > 1:
            bits = sorted(L.polys(inside), key=lambda p: -p.area)
            bad.append(f'the ways are in {len(bits)} unjoined pieces: ' + ', '.join(f'{p.representative_point().x:.1f},{p.representative_point().y:.1f} ({p.area:.1f} m2)' for p in bits))
        for d in self.S.doors:
            b = d['box']
            door = L.Polygon([(b['min']['x'], b['min']['z']), (b['max']['x'], b['min']['z']), (b['max']['x'], b['max']['z']), (b['min']['x'], b['max']['z'])])
            if not door.intersects(ways):
                bad.append(f"no way leads to the door to {d['to']}")
        for k, e in self.S.entrances.items():
            if ways.distance(L.Point(e['at']['x'], e['at']['z'])) > 0.3:
                bad.append(f'the way in from {k} lands off the ways')
        if bad:
            raise SystemExit('The set does not hold together:\n  ' + '\n  '.join(bad))
        print('plan checked:', len(self.paved), 'ways,', len(self.blocks), 'standing things')

    def plan_svg(self, path, areas=(), scale=24):
        """Draw the plan from above (north up) as an SVG, to check a layout before baking:
        areas are (geom, fill) pairs drawn first, then ways, standing things, people and doors."""
        x0, z0, x1, z1 = -6, -6, (self.W or 30) + 6, (self.D or 20) + 6
        out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{(x1 - x0) * scale}" height="{(z1 - z0) * scale}" viewBox="{x0} {z0} {x1 - x0} {z1 - z0}">',
               f'<rect x="{x0}" y="{z0}" width="{x1 - x0}" height="{z1 - z0}" fill="#111"/>']

        def draw(g, fill, stroke='none', op=1.0, sw=0.03):
            for p in L.polys(g):
                d = 'M' + ' L'.join(f'{x:.3f},{z:.3f}' for x, z in p.exterior.coords) + ' Z'
                for r in p.interiors:
                    d += ' M' + ' L'.join(f'{x:.3f},{z:.3f}' for x, z in r.coords) + ' Z'
                out.append(f'<path d="{d}" fill="{fill}" fill-opacity="{op}" stroke="{stroke}" stroke-width="{sw}" fill-rule="evenodd"/>')

        for g, fill in areas:
            draw(g, fill)
        for _, g, y0, y1, place in self.paved:
            draw(g, '#2a5a6a' if place else '#3a7a3a' if y0 == y1 else '#7a7a2a', '#9f9', 0.55)
        for name, g, y0, y1, _ in self.blocks:
            if name.startswith('terrace'):
                draw(g, 'none', '#d080ff', 1, 0.06)
            else:
                draw(g, '#c03050', '#fff', 0.7, 0.02)
        for n in self.S.npcs:
            out.append(f'<circle cx="{n["at"]["x"]}" cy="{n["at"]["z"]}" r="0.3" fill="#3cf"/>')
        for d in self.S.doors:
            b = d['box']
            out.append(f'<rect x="{b["min"]["x"]}" y="{b["min"]["z"]}" width="{b["max"]["x"] - b["min"]["x"]}" height="{b["max"]["z"] - b["min"]["z"]}" fill="#fa0" fill-opacity="0.8"/>')
        for k, e in self.S.entrances.items():
            out.append(f'<circle cx="{e["at"]["x"]}" cy="{e["at"]["z"]}" r="0.2" fill="#ff0"/>')
        for p in self.S.props:
            out.append(f'<rect x="{p["at"]["x"] - 0.25}" y="{p["at"]["z"] - 0.25}" width="0.5" height="0.5" fill="#fc8"/>')
        if self.rect:
            out.append(f'<rect x="0" y="0" width="{self.W}" height="{self.D}" fill="none" stroke="#fff" stroke-width="0.06" stroke-dasharray="0.3 0.2"/>')
        for i in range(int(x0), int(x1) + 1, 2):
            out.append(f'<text x="{i}" y="{z0 + 0.8}" font-size="0.6" fill="#888">{i}</text>')
        for i in range(int(z0), int(z1) + 1, 2):
            out.append(f'<text x="{x0 + 0.1}" y="{i}" font-size="0.6" fill="#888">{i}</text>')
        out.append('</svg>')
        with open(path, 'w') as f:
            f.write('\n'.join(out))
        print('plan:', path)

    # --- Roads ---------------------------------------------------------------------------------
    @staticmethod
    def way(lines, w):
        """A road's area from centre lines ([(x, z), ...] each), w wide, joined with round bends."""
        return L.unary_union([L.LineString(pts).buffer(w / 2, cap_style='flat', join_style='round') for pts in lines])

    def road(self, id, area, y=0.0, mat=None, kerb=0.26, kerb_h=0.08, open_to=None, group='ground'):
        """Lay a road over an area: wet stone, with a mossy kerb along its edges except where it
        opens onto another way (open_to, an area), and mark it on the plan."""
        m = self.m
        edge = area.boundary
        if open_to is not None and not open_to.is_empty:
            edge = edge.difference(open_to.buffer(0.02))
        # Stop the source line at each junction before giving it thickness.
        band = edge.buffer(kerb, cap_style='flat').intersection(area)
        band = L.unary_union([p for p in L.polys(band) if p.area > 0.04])
        self.area(f'SM_Env_Road_{id}', area.difference(band) if not band.is_empty else area, mat or m['wet'], y, group=group)
        if not band.is_empty:
            self.area(f'SM_Env_Kerb_{id}', band, m['kerb'], y + kerb_h, group=group)
            self.faces(f'SM_Env_KerbSide_{id}', band, y, y + kerb_h, m['kerb'], group=group)
        self.pave(f'road {id}', area, y)
        return area

    # --- Ground of any shape --------------------------------------------------------------------
    def terrace_area(self, id, geom, h, top=None, face=None, base=-0.6, coping=True, solid=True, cut=None):
        """Raised ground of any outline: stone retaining walls round it, its top paved, a row of
        capstones along its edge. Solid (as convex pieces) where it lies in the playable area.
        cut: what's laid on its top separately (a lane, a doorstep), left out of its paving."""
        m = self.m
        top_area = geom.difference(cut) if cut is not None else geom
        if coping:
            top_area = top_area.difference(geom.difference(geom.buffer(-0.22, join_style='mitre')))
        self.area(f'SM_Env_TerraceTop_{id}', top_area, top or m['yard'], h)
        self.faces(f'SM_Env_TerraceWall_{id}', geom, base, h - (0.14 if coping else 0), face or m['blocks'])
        if face in (None, m['blocks']):  # Built stone, not rock: the stone pieces, if the script wants them.
            self.__dict__.setdefault('_terraces', []).append((geom, h))
            self._stone_job(lambda: self._terrace_stones(id, geom, h, base, coping))
        if coping:
            self.faces(f'SM_Env_TerraceCoping_{id}', geom.buffer(0.04, join_style='mitre'), h - 0.16, h + 0.012, m['stone_light'])
            ring = geom.buffer(0.04, join_style='mitre').difference(geom.buffer(-0.22, join_style='mitre'))
            self.area(f'SM_Env_TerraceCap_{id}', ring, m['stone_light'], h + 0.012)
        if solid:
            inside = geom.intersection(self.rect.buffer(1.0)) if self.rect else geom
            if not inside.is_empty:
                self.S.prism(f'terrace-{id}', inside, 0.0, h)
        self.block(f'terrace {id}', geom, base, h)

    def flight(self, id, a, b, w, ya, yb, mat=None, group='ground', solid=True):
        """A flight of steps from a (at height ya) up to b (yb), w wide: risers no higher than
        Fish walks up without jumping."""
        m = self.m
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        n = max(2, math.ceil(abs(yb - ya) / 0.2))
        run = ln / n
        yaw = math.degrees(math.atan2(-uz, ux))
        for i in range(n):
            t0, t1 = i * run, (i + 1) * run
            y = ya + (yb - ya) * (i + 1) / n
            c0 = (ax + ux * t0, az + uz * t0)
            c1 = (ax + ux * (t1 if i < n - 1 else ln), az + uz * (t1 if i < n - 1 else ln))
            tread = L.LineString([c0, c1]).buffer(w / 2, cap_style='flat')
            self.add(group, L.surface(f'SM_Env_Step_{id}{i}', tread, mat or m['stone_light'], y))
            self.add(group, L.sides(f'SM_Env_StepRise_{id}{i}', tread, min(ya, yb) - 0.3, y, mat or m['stone_light']))
            if solid:
                self.S.wall(f'step-{id}{i}', c0, c1, w, min(ya, yb) - 0.3, y)
        area = L.LineString([a, b]).buffer(w / 2, cap_style='flat')
        if solid:
            self.pave(f'steps {id}', area, min(ya, yb), max(ya, yb))
        if mat is None:
            self._stone_job(lambda: self._step_stones(id, a, b, w, ya, yb, n, group))
        return area

    def _step_stones(self, id, a, b, w, ya, yb, n, group):
        """A stone slab on each tread of a flight, its front the riser."""
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        px, pz = -uz * w / 2, ux * w / 2
        rise = abs(yb - ya) / n
        boxes = []
        for i in range(n):
            t0, t1 = ln * i / n, ln * (i + 1) / n
            y = ya + (yb - ya) * (i + 1) / n
            cx, cz = ax + ux * t0, az + uz * t0
            boxes.append(((cx - px, cz - pz), (cx + px, cz + pz), (ux, uz), y - rise - 0.04, y + 0.025, -0.05, t1 - t0 + 0.03))
        where, keep = self._where(a, b)
        if where is None and keep < 1.0:
            return
        self._lay(f'SM_Stone_Steps_{id}', 'step', boxes, group if where is None else where, keep)

    def _wall_stones(self, id, pts, y, top, thick, coping):
        """Dry stone through a free-standing wall, and capstones along its top."""
        for k, (a, b) in enumerate(zip(pts, pts[1:])):
            ln = math.hypot(b[0] - a[0], b[1] - a[1])
            if ln < 0.2:
                continue
            n = ((b[1] - a[1]) / ln, -(b[0] - a[0]) / ln)
            h = (top - (0.1 if coping else 0)) - (y - 0.3)
            rows = max(1, round(h / 1.2))
            row_h = h / rows
            walls, caps = {}, {}
            for p, q in self._tiles(a, b, row_h * 3.3):
                where, keep = self._where(p, q)
                if where is None and keep < 1.0:
                    continue
                for r in range(rows):
                    y0 = y - 0.3 + r * row_h
                    walls.setdefault((where or 'dressing', keep), []).append((p, q, n, y0, y0 + row_h + 0.02, -thick / 2 - 0.04, thick / 2 + 0.04))
            for p, q in self._tiles(a, b, 1.05) if coping else []:
                where, keep = self._where(p, q)
                if where is None and keep < 1.0:
                    continue
                caps.setdefault((where or 'dressing', keep), []).append((p, q, n, top - 0.13, top + 0.03, -thick / 2 - 0.08, thick / 2 + 0.08))
            for (grp, keep), boxes in walls.items():
                self._lay(f'SM_Stone_Wall_{id}{k}', 'wall', boxes, grp, keep)
            for (grp, keep), boxes in caps.items():
                self._lay(f'SM_Stone_Coping_{id}{k}', 'coping', boxes, grp, keep)

    # --- Where the place stops Fish: walls, parapets, gates -----------------------------------------
    def garden_wall(self, id, pts, y, h, thick=0.36, mat=None, coping=True):
        """A free-standing stone wall along a line of points: solid where Fish could reach it."""
        m = self.m
        area = L.LineString(pts).buffer(thick / 2, cap_style='flat', join_style='mitre')
        top = y + h
        self.faces(f'SM_Env_GardenWall_{id}', area, y - 0.3, top - (0.1 if coping else 0), mat or m['blocks'], group='dressing')
        if coping:
            cap = area.buffer(0.05, join_style='mitre')
            self.faces(f'SM_Env_GardenWallCap_{id}', cap, top - 0.1, top, m['stone_light'], group='dressing')
            self.area(f'SM_Env_GardenWallTop_{id}', cap, m['stone_light'], top, group='dressing')
        else:
            self.area(f'SM_Env_GardenWallTop_{id}', area, mat or m['stone'], top, group='dressing')
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            seg = L.LineString([a, b])
            if self.rect is None or seg.distance(self.rect) < 1.0:
                self.S.wall(f'wall-{id}{i}', a, b, thick, y - 0.3, top)
        if mat is None:
            self._stone_job(lambda: self._wall_stones(id, pts, y, top, thick, coping))
        self.block(f'wall {id}', area, y, top)

    def parapet(self, id, pts, y, h=0.5, thick=0.5, post=1.9, rope_h=0.72, cloths=()):
        """A low stone parapet with timber posts and sagging ropes along its top, washing hung
        over the rope here and there: cloths are (x from, x to, [materials])."""
        m = self.m
        self.garden_wall(id, pts, y, h, thick)
        line = L.LineString(pts)
        n = max(1, round(line.length / post))
        tops = []
        for i in range(n + 1):
            p = line.interpolate(i / n, normalized=True)
            seen = self.rect is None or self.rect.buffer(12).contains(p)
            if not seen:
                tops.append(None)
                continue
            self.add('dressing', L.box('SM_Env_ParapetPost', (p.x - 0.1, y + h, p.y - 0.1), (p.x + 0.1, y + h + rope_h + 0.2, p.y + 0.1), m['timber'], bevel=0.02))
            self.add('dressing', L.cylinder('SM_Env_PostCap', (p.x, y + h + rope_h + 0.2, p.y), 0.13, 0.05, m['timber'], verts=8))
            tops.append((p.x, p.y))
        for a, b in zip(tops, tops[1:]):
            if not a or not b:
                continue
            for k, dy in enumerate((rope_h, rope_h - 0.3)):
                prev = None
                for j in range(9):
                    t = j / 8
                    sag = 0.16 * 4 * t * (1 - t)
                    q = (a[0] + (b[0] - a[0]) * t, y + h + dy - sag, a[1] + (b[1] - a[1]) * t + 0.11)
                    if prev:
                        self.add('dressing', L.beam('SM_Env_ParapetRope', prev, q, 0.028, m['rope'], verts=5))
                    prev = q
        # Washing pegged over the top rope, hanging down the street side.
        for x0, x1, mats in cloths:
            k = len(mats)
            for i, mat in enumerate(mats):
                u0 = x0 + (x1 - x0) * (i + 0.12) / k
                u1 = x0 + (x1 - x0) * (i + 0.88) / k
                pa, pb = line.interpolate(line.project(L.Point(u0, pts[0][1]))), line.interpolate(line.project(L.Point(u1, pts[0][1])))
                z = (pa.y + pb.y) / 2 - 0.14
                top_y = y + h + rope_h - 0.1
                drop = 0.55 + 0.25 * ((i * 7) % 3) / 2
                self.add('dressing', L.quad('SM_Env_Washing', [(pa.x, top_y - drop, z), (pb.x, top_y - drop + 0.05, z), (pb.x, top_y + 0.02, z), (pa.x, top_y + 0.02, z)], m[mat]))

    def gate(self, id, a, b, y, h=1.9):
        """A shut iron gate between stone posts at a and b, across a way that carries on past
        the edge."""
        m = self.m
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        for px, pz in ((ax - ux * 0.2, az - uz * 0.2), (bx + ux * 0.2, bz + uz * 0.2)):
            self.add('dressing', L.box('SM_Env_GatePost', (px - 0.2, y, pz - 0.2), (px + 0.2, y + h + 0.3, pz + 0.2), m['stone'], bevel=0.03))
            self.add('dressing', L.box('SM_Env_GatePostCap', (px - 0.25, y + h + 0.3, pz - 0.25), (px + 0.25, y + h + 0.42, pz + 0.25), m['stone_light']))
        n = max(4, int(ln / 0.22))
        for i in range(n):
            t = (i + 0.5) / n
            gx, gz = ax + (bx - ax) * t, az + (bz - az) * t
            top = y + h - 0.15 + 0.2 * (1 - (2 * t - 1) ** 2)
            self.add('dressing', L.beam('SM_Env_GateBar', (gx, y + 0.05, gz), (gx, top, gz), 0.025, m['iron'], verts=6))
        for yy in (0.35, 1.2):
            self.add('dressing', L.beam('SM_Env_GateRail', (ax, y + yy, az), (bx, y + yy, bz), 0.03, m['iron'], verts=6))
        pa, pb = (ax - ux * 0.4, az - uz * 0.4), (bx + ux * 0.4, bz + uz * 0.4)
        foot = L.LineString([pa, pb]).buffer(0.2, cap_style='flat')
        xs, zs = [p[0] for p in foot.exterior.coords], [p[1] for p in foot.exterior.coords]
        self.S.solid(f'gate-{id}', (min(xs), y, min(zs)), (max(xs), y + h + 0.4, max(zs)), name='Gate', look='none',
                     account=[FISH('Gate status: shut. Locked from the other side.')], hit=[THEM('*clang*')], noise='Knock')
        self.block(f'gate {id}', foot, y, y + h, stop=True)

    def barrel(self, id, x, z, y=0.0, solid=True, group='dressing'):
        """A water barrel: staves, two iron hoops, a dark lid."""
        m = self.m
        self.S.add(group, L.cylinder(f'SM_Env_Barrel_{id}', (x, y, z), 0.32, 0.82, m['crate'], verts=14))
        for yy in (0.16, 0.62):
            self.S.add(group, L.cylinder(f'SM_Env_BarrelHoop_{id}', (x, y + yy, z), 0.335, 0.05, m['iron'], verts=14, cap=False))
        self.S.add(group, L.cylinder(f'SM_Env_BarrelLid_{id}', (x, y + 0.8, z), 0.29, 0.03, m['timber'], verts=14))
        if solid:
            self.S.solid(f'barrel-{id}', (x - 0.3, y, z - 0.3), (x + 0.3, y + 0.82, z + 0.3), name='Barrel', look='none',
                         account=[FISH('Barrel status: full of rain. Nobody has measured it.')], hit=[THEM('*bomm*')], noise='Knock')
            self.block(f'barrel {id}', L.Point(x, z).buffer(0.33), y, y + 0.82)

    def planter(self, id, x0, z0, x1, z1, y=0.0, solid=True, group='dressing'):
        """A timber planter box of soil with tufts of grass and a few leafy stalks."""
        m = self.m
        self.S.add(group, L.box(f'SM_Env_Planter_{id}', (x0, y, z0), (x1, y + 0.45, z1), m['timber'], bevel=0.02))
        self.S.add(group, L.box(f'SM_Env_PlanterSoil_{id}', (x0 + 0.06, y + 0.38, z0 + 0.06), (x1 - 0.06, y + 0.43, z1 - 0.06), m['soil'], faces=['top']))
        self.tufts(id, x0 + 0.15, z0 + 0.12, x1 - 0.15, z1 - 0.12, y + 0.43, max(2, int((x1 - x0) * (z1 - z0) * 5)), m['kerb'])
        if solid:
            self.S.solid(f'planter-{id}', (x0, y, z0), (x1, y + 0.45, z1), name='Planter', look='none',
                         account=[FISH('Planter status: growing. Unaccounted.')], hit=[THEM('*thud*')], noise='Knock')
            self.block(f'planter {id}', L.Polygon([(x0, z0), (x1, z0), (x1, z1), (x0, z1)]), y, y + 0.45)

    def canal(self, id, geom, water=-0.55, bed=-1.0, coping=0.12, decks=None):
        """A canal sunk into the street over an area: stone walls down to a shallow bed (Fish can
        wade it and climb out), dark water, and a lip of capstones along its edges. The street's
        own ground must leave this area out."""
        m = self.m
        self.water(id, geom, water)
        # The walls' grime and moss gather at the waterline, not at the street.
        wall = m.get('canal_wall') or mat_blocks(f'MAT_Wall_Blocks_Canal{water:g}', self.block_palette, glow=0.1, floor=water)
        self.faces(f'SM_Env_CanalWall_{id}', geom, bed - 0.2, 0.0, wall, outward=False)
        self.faces(f'SM_Env_CanalLipIn_{id}', geom, 0.0, coping, m['stone_light'], outward=False)
        lip = geom.buffer(0.34, join_style='mitre').difference(geom)
        # At bridge entries the deck occupies the same plane as the capstones.
        self.area(f'SM_Env_CanalLip_{id}', lip.difference(decks) if decks is not None else lip, m['stone_light'], coping)
        self.faces(f'SM_Env_CanalLipSide_{id}', geom.buffer(0.34, join_style='mitre'), -0.02, coping, m['stone_light'])
        inside = geom.intersection(self.rect.buffer(1.0)) if self.rect else geom
        if not inside.is_empty:
            self.S.prism(f'bed-{id}', inside, bed - 1.0, bed)
        return lip

    def bridge(self, id, a, b, w, y=0.12, rail=0.42, mat=None):
        """A stone slab bridge from a to b (across a canal), w wide, a low parapet down each side."""
        m = self.m
        deck = L.LineString([a, b]).buffer(w / 2, cap_style='flat')
        self.add('ground', L.surface(f'SM_Env_Bridge_{id}', deck, mat or m['stone_light'], y))
        self.add('ground', L.sides(f'SM_Env_BridgeSide_{id}', deck, -0.6, y, mat or m['stone_light']))
        self.S.wall(f'bridge-{id}', a, b, w, -0.6, y)
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / ln, (bx - ax) / ln
        for k, sgn in enumerate((1, -1)):
            off = (w / 2 - 0.12) * sgn
            pa, pb = (ax + nx * off, az + nz * off), (bx + nx * off, bz + nz * off)
            par = L.LineString([pa, pb]).buffer(0.12, cap_style='flat')
            self.add('ground', L.surface(f'SM_Env_BridgeRail_{id}{k}', par, mat or m['stone_light'], y + rail))
            self.add('ground', L.sides(f'SM_Env_BridgeRailSide_{id}{k}', par, y, y + rail, m.get('rail_stone', m['blocks'])))
            self.S.wall(f'bridge-rail-{id}{k}', pa, pb, 0.24, y, y + rail, )
        walk = L.LineString([a, b]).buffer(w / 2 - 0.24, cap_style='flat')
        self.pave(f'bridge {id}', walk, y)
        return deck

    def water(self, id, geom, y, group='water'):
        """A sheet of canal water over an area, past the edges too: water is its own bake group
        (and its own mesh in the set), so the game can set ripples moving across it."""
        self.add(group, L.surface(f'SM_Env_Water_{id}', geom, self.m['water'], y))
        inside = geom.intersection(self.rect) if self.rect else geom
        for p in L.polys(inside):
            if p.area > 0.05:
                rings = [p.exterior, *p.interiors]
                self.S.water.append({'y': y, 'rings': [[[round(x, 3), round(z, 3)] for x, z in r.coords] for r in rings]})

    def boat(self, id, x, z, y, turn=0.0, l=2.6, w=1.0, group='dressing'):
        """A little rowing boat moored in a canal: an open timber hull, two thwarts, an oar."""
        m = self.m
        S = self.S
        first = len(S.groups.get(group, []))
        hull = L.dome(f'SM_Env_Boat_{id}', (0, 0, 0), l / 2, w / 2, 0.42, m['crate'])
        hull.data.transform(L.Matrix.Scale(-1, 4, (0, 0, 1)))  # Upside down: an open hull, seen from above.
        S.add(group, hull)
        S.add(group, L.cylinder(f'SM_Env_BoatRim_{id}', (0, -0.02, 0), l / 2 + 0.02, 0.06, m['timber'], verts=24, rz=w / 2 + 0.02, cap=False))
        for u in (-0.45, 0.35):
            S.add(group, L.box(f'SM_Env_Thwart_{id}', (u - 0.1, -0.14, -w / 2 + 0.08), (u + 0.1, -0.08, w / 2 - 0.08), m['timber']))
        S.add(group, L.beam(f'SM_Env_Oar_{id}', (-0.9, -0.05, 0.1), (0.9, -0.02, -0.25), 0.03, m['timber']))
        M = L.Matrix.Translation(L.B(x, y, z)) @ L.Matrix.Rotation(L.math.radians(turn), 4, 'Z')
        for ob in S.groups[group][first:]:
            ob.data.transform(M)
            if 'ink' in m['crate']:
                ob['ink_yaw'] = math.radians(turn)
        if group != 'beyond':  # Solid, so Fish wading in the canal bumps into it.
            t = L.math.radians(turn)
            ux, uz = L.math.cos(t), -L.math.sin(t)
            S.wall(f'boat-{id}', (x - ux * l / 2, z - uz * l / 2), (x + ux * l / 2, z + uz * l / 2), w * 0.8, y - 0.42, y - 0.3)  # Its floor.

    def grates(self, id, a, b, y0=-1.0, y1=0.9):
        """An iron grate standing in a canal where it runs on past the edge: bars Fish can't
        squeeze through."""
        m = self.m
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        n = max(2, int(ln / 0.18))
        for i in range(n + 1):
            t = i / n
            x, z = ax + (bx - ax) * t, az + (bz - az) * t
            self.add('dressing', L.beam('SM_Env_GrateBar', (x, y0, z), (x, y1, z), 0.03, m['iron'], verts=6))
        for yy in (y0 + 0.2, 0.2, y1 - 0.06):
            self.add('dressing', L.beam('SM_Env_GrateRail', (ax, yy, az), (bx, yy, bz), 0.04, m['iron'], verts=6))
        self.S.wall(f'grate-{id}', a, b, 0.12, y0 - 0.5, y1 + 1.5)

    def bench(self, id, a, b, y=0.0):
        """A timber bench from a to b (along x)."""
        m = self.m
        (x0, z), (x1, _) = a, b
        self.add('dressing', L.box(f'SM_Env_Bench_{id}', (x0, y + 0.38, z - 0.22), (x1, y + 0.46, z + 0.22), m['timber'], bevel=0.015))
        self.add('dressing', L.box(f'SM_Env_BenchBack_{id}', (x0, y + 0.46, z - 0.24), (x1, y + 0.86, z - 0.17), m['timber'], bevel=0.015))
        for x in (x0 + 0.12, x1 - 0.12):
            self.add('dressing', L.box(f'SM_Env_BenchLeg_{id}', (x - 0.05, y, z - 0.2), (x + 0.05, y + 0.38, z + 0.2), m['timber']))
        self.S.solid(f'bench-{id}', (x0, y, z - 0.24), (x1, y + 0.46, z + 0.22), name='Bench', look='none',
                     account=[FISH('Bench status: empty. For waiting.')], hit=[THEM('*clack*')], noise='Knock')
        self.block(f'bench {id}', L.Polygon([(x0, z - 0.24), (x1, z - 0.24), (x1, z + 0.22), (x0, z + 0.22)]), y, y + 0.86)

    def ramp_way(self, id, a, b, w, ya, yb, mat=None, group='ground', wall_mat=None):
        """A sloping way from a (height ya) to b (yb): its surface, its sides, its solid."""
        m = self.m
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        hgt = lambda x, z: ya + (yb - ya) * max(0.0, min(1.0, ((x - ax) * ux + (z - az) * uz) / ln))  # noqa: E731
        area = L.LineString([a, b]).buffer(w / 2, cap_style='flat')
        self.area(f'SM_Env_Ramp_{id}', _segmented(area, a, b, 0.5), mat or m['wet'], height=hgt, group=group)
        self.add(group, L.sides(f'SM_Env_RampSide_{id}', area, -0.4, hgt, wall_mat or m['stone']))
        self.S.ramp(f'ramp-{id}', a, b, w, ya, yb)
        self.pave(f'ramp {id}', area, min(ya, yb), max(ya, yb))
        return area

    # --- Ground -------------------------------------------------------------------------------
    def ground(self, x0, z0, x1, z1, y=0.0, mat=None, group='ground', depth=1.2):
        self.add(group, L.quad('SM_Env_Street', [(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)], mat or self.m['wet']))
        self.S.solid(f'ground-{x0:g}-{z0:g}', (x0, y - depth, z0), (x1, y, z1))

    def strip(self, name, pts, w, mat, y=0.01, group='ground', kerbs=True):
        """A winding road: one mesh along a polyline, mitred at the bends so nothing overlaps."""
        left, right = [], []
        for i, (x, z) in enumerate(pts):
            a = pts[max(0, i - 1)]
            b = pts[min(len(pts) - 1, i + 1)]
            dx, dz = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(dx, dz) or 1
            nx, nz = -dz / ln, dx / ln
            left.append((x + nx * w / 2, z + nz * w / 2))
            right.append((x - nx * w / 2, z - nz * w / 2))
        bm = L.bmesh.new()
        vl = [bm.verts.new(L.B(px, y, pz)) for px, pz in left]
        vr = [bm.verts.new(L.B(px, y, pz)) for px, pz in right]
        for i in range(len(pts) - 1):
            f = bm.faces.new([vl[i], vr[i], vr[i + 1], vl[i + 1]])
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        self.add(group, L.mesh_obj(name, bm, mat))
        if kerbs:
            self.kerb(left, y)
            self.kerb(right, y)

    def edges(self, W, D):
        """The map's edge: tall invisible walls all round."""
        S = self.S
        S.solid('edge-n', (-2, -3, -2), (W + 2, 6, 0))
        S.solid('edge-s', (-2, -3, D), (W + 2, 6, D + 2))
        S.solid('edge-w', (-2, -3, 0), (0, 6, D))
        S.solid('edge-e', (W, -3, 0), (W + 2, 6, D))

    def kerb(self, pts, y=0.0, w=0.22, h=0.08):
        """A low mossy kerb line along a path (the green edging in the concepts)."""
        for (ax, az), (bx, bz) in zip(pts, pts[1:]):
            self.add('ground', L.beam('SM_Env_Kerb', (ax, y + h / 2, az), (bx, y + h / 2, bz), w / 2, self.m['kerb'], verts=4))

    def terrace(self, id, x0, z0, x1, z1, h, steps=None, group='ground', top=None, face=None, base=-0.3):
        """A raised platform. steps: (x, width) of a flight up its south face. top/face: materials."""
        S, m = self.S, self.m
        self.add(group, L.box(f'SM_Env_Terrace_{id}', (x0, base, z0), (x1, h, z1), face or m['stone'], faces=['south', 'east', 'west', 'north'], bevel=0.04))
        self.add(group, L.quad(f'SM_Env_TerraceTop_{id}', [(x0, h, z1), (x1, h, z1), (x1, h, z0), (x0, h, z0)], top or m['wet']))
        S.solid(f'terrace-{id}', (x0, 0, z0), (x1, h, z1))
        if steps:
            sx, sw = steps
            n = max(2, math.ceil(h / 0.22))  # Low enough steps (Fish walks up 0.25 or less without jumping)
            for i in range(n):
                y1 = h * (i + 1) / n
                z_front = z1 + (n - i) * 0.35
                self.add(group, L.box(f'SM_Env_Step_{id}{i}', (sx - sw / 2, 0, z_front - 0.35), (sx + sw / 2, y1, z_front), m['stone_light'], faces=['top', 'south', 'east', 'west']))
                S.solid(f'step-{id}{i}', (sx - sw / 2, 0, z_front - 0.35), (sx + sw / 2, y1, z_front))

    def mesa(self, id, outline, h, top, face, base=-0.3, group='ground'):
        """Raised ground with an irregular outline (game x/z points, anticlockwise from above):
        rock sides from base up to h, and its own top. Colliders are added separately."""
        self.add(group, L.slab(f'SM_Env_Mesa_{id}', outline, h - base - 0.012, face, base))
        bm = L.bmesh.new()
        f = bm.faces.new([bm.verts.new(L.B(x, h, z)) for x, z in outline])
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        self.add(group, L.mesh_obj(f'SM_Env_MesaTop_{id}', bm, top))

    def tufts(self, id, x0, z0, x1, z1, y, n, mat):
        """Clumps of grass blades scattered over a top: dressing only."""
        import random
        import zlib
        rnd = random.Random(zlib.crc32(str(id).encode()))
        for i in range(n):
            x, z = rnd.uniform(x0, x1), rnd.uniform(z0, z1)
            for k in range(3):
                a = rnd.uniform(0, math.tau)
                self.add('dressing', L.cone(f'SM_Env_Tuft_{id}{i}{k}', (x + math.cos(a) * 0.06, y, z + math.sin(a) * 0.06),
                                            (x + math.cos(a) * 0.18, y + rnd.uniform(0.25, 0.45), z + math.sin(a) * 0.18), 0.045, mat, verts=4))

    def rock(self, id, x, z, r, y=0.0, h=None, solid=True):
        self.add('dressing', L.blob(f'SM_Env_Rock_{id}', (x, y + (h or r) * 0.35, z), (r, h or r * 0.7, r * 0.85), self.m['stone'], yaw=(x * 37) % 90))
        if solid:
            self.S.solid(f'rock-{id}', (x - r * 0.8, y, z - r * 0.7), (x + r * 0.8, y + (h or r * 0.7) * 0.9, z + r * 0.7))

    # --- Lights -------------------------------------------------------------------------------
    def lamp(self, x, z, side=1, h=2.4, y=0.0, solid=True, group='dressing'):
        """A gallows post: a timber upright, an arm, and a caged lantern hanging off it."""
        m = self.m
        add = lambda g, *o: self.S.add(group, *o)  # noqa: E731
        if group != 'beyond':
            self.block('lamp post', L.Point(x, z).buffer(0.14), y, y + h)
        add('dressing', L.box('SM_Env_LampPost', (x - 0.09, y, z - 0.09), (x + 0.09, y + h, z + 0.09), m['timber'], bevel=0.02))
        lx = x - 0.55 * side
        add('dressing', L.box('SM_Env_LampArm', (min(x, lx) - 0.06, y + h - 0.18, z - 0.06), (max(x, lx) + 0.06, y + h - 0.06, z + 0.06), m['timber']))
        add('dressing', L.beam('SM_Env_LampBrace', (x, y + h - 0.6, z), (x - 0.3 * side, y + h - 0.12, z), 0.035, m['timber']))
        self._lantern(lx, z, y + h - 0.12, y, group)
        if solid:
            self._post_solid(x, z, h, y)

    def curled_lamp(self, x, z, side=1, h=2.9, y=0.0):
        """Fishland 4's iron lamp: a post curling over at the top like a fern, a globe hanging."""
        add, m = self.add, self.m
        add('dressing', L.cylinder('SM_Env_CurlBase', (x, y, z), 0.16, 0.3, m['iron'], verts=10))
        add('dressing', L.beam('SM_Env_CurlPost', (x, y, z), (x, y + h - 0.4, z), 0.06, m['iron'], verts=8))
        pts = []
        for i in range(15):
            t = i / 14
            a = math.pi * 1.7 * t
            r = 0.42 * (1 - 0.6 * t)
            pts.append((x - side * (0.42 - r * math.cos(a)), y + h - 0.4 + r * math.sin(a) + 0.1 * t, z))
        for a, b in zip(pts, pts[1:]):
            add('dressing', L.beam('SM_Env_Curl', a, b, 0.045, m['iron'], verts=6))
        gx = x - side * 0.62
        add('dressing', L.beam('SM_Env_CurlHang', (gx, y + h - 0.05, z), (gx, y + h - 0.3, z), 0.012, m['iron'], verts=4))
        add('dressing', L.blob('SM_Env_Globe', (gx, y + h - 0.5, z), (0.18, 0.2, 0.18), m['bulb']))
        add('dressing', L.cone('SM_Env_GlobeCap', (gx, y + h - 0.34, z), (gx, y + h - 0.24, z), 0.12, m['brass'], verts=8))
        L.lamp_light('LGT_Globe', (gx, y + h - 0.5, z), energy=75, radius=0.25)
        self.S.glow((gx, y + h - 0.5, z), '#ffb050', r=1.0, floor=y)
        self._post_solid(x, z, h, y)

    def _lantern(self, lx, z, hang, floor, group='dressing'):
        m = self.m
        add = lambda g, *o: self.S.add(group, *o)  # noqa: E731
        top, bot = hang - 0.2, hang - 0.7
        add('dressing', L.beam('SM_Env_LampChain', (lx, hang, z), (lx, top, z), 0.015, m['iron'], verts=4))
        add('dressing', L.cone('SM_Env_LampHood', (lx, top - 0.06, z), (lx, top + 0.1, z), 0.19, m['iron'], verts=8))
        for dx, dz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            add('dressing', L.beam('SM_Env_LampCage', (lx + dx * 0.12, bot, z + dz * 0.12), (lx + dx * 0.12, top - 0.06, z + dz * 0.12), 0.014, m['iron'], verts=4))
        add('dressing', L.cylinder('SM_Env_LampBase', (lx, bot - 0.04, z), 0.15, 0.05, m['iron'], verts=8))
        add('dressing', L.blob('SM_Env_LampBulb', (lx, (top + bot) / 2 - 0.02, z), (0.1, 0.13, 0.1), m['bulb']))
        L.lamp_light('LGT_Lantern', (lx, (top + bot) / 2, z), energy=75, radius=0.25)
        if group != 'beyond':
            self.S.glow((lx, (top + bot) / 2, z), '#ffb050', r=1.0, floor=floor)

    def _post_solid(self, x, z, h, y):
        self.S.solid('lamp', (x - 0.12, y, z - 0.12), (x + 0.12, y + h, z + 0.12), name='Lamp post', look='none',
                     account=[FISH('Lamp status: lit. It lights the walk to work.')], hit=[THEM('*bong*')], noise='Knock')

    # --- Fences, lines, clutter -------------------------------------------------------------------
    def fence(self, x0, z0, x1, z1, y=0.0, solid=False):
        add, m = self.add, self.m
        self.block('fence', L.LineString([(x0, z0), (x1, z1)]).buffer(0.1), y, y + 1.25)
        n = max(1, round(math.hypot(x1 - x0, z1 - z0) / 1.6))
        for i in range(n + 1):
            t = i / n
            x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
            add('dressing', L.box('SM_Env_FencePost', (x - 0.09, y, z - 0.09), (x + 0.09, y + 1.25, z + 0.09), m['timber']))
        for yy in (0.45, 1.0):
            add('dressing', L.beam('SM_Env_FenceRail', (x0, y + yy, z0), (x1, y + yy, z1), 0.05, m['timber']))
        if solid:
            self.S.solid(f'fence-{x0:g}-{z0:g}', (min(x0, x1) - 0.1, y, min(z0, z1) - 0.1), (max(x0, x1) + 0.1, y + 1.25, max(z0, z1) + 0.1))

    def clothesline(self, x0, z0, x1, z1, cloths, y=0.0):
        add, m = self.add, self.m
        for x, z in ((x0, z0), (x1, z1)):
            self.block('washing line post', L.Point(x, z).buffer(0.08), y, y + 2.0)
            add('dressing', L.box('SM_Env_LinePost', (x - 0.07, y, z - 0.07), (x + 0.07, y + 2.0, z + 0.07), m['timber']))
            self.S.solid('line-post', (x - 0.08, y, z - 0.08), (x + 0.08, y + 2.0, z + 0.08))
        add('dressing', L.beam('SM_Env_Rope', (x0, y + 1.9, z0), (x1, y + 1.9, z1), 0.015, m['rope'], verts=4))
        n = len(cloths)
        for i, c in enumerate(cloths):
            t0, t1 = (i + 0.2) / n, (i + 0.8) / n
            a = (x0 + (x1 - x0) * t0, z0 + (z1 - z0) * t0)
            b = (x0 + (x1 - x0) * t1, z0 + (z1 - z0) * t1)
            add('dressing', L.quad('SM_Env_Cloth', [(a[0], y + 1.05, a[1] + 0.01), (b[0], y + 1.15, b[1] + 0.01), (b[0], y + 1.9, b[1] + 0.01), (a[0], y + 1.9, a[1] + 0.01)], m[c]))

    def crates(self, id, x, z, n=2, y=0.0, solid=True):
        """A little stack of crates: set dressing, solid, sat on and climbed."""
        add, m = self.add, self.m
        boxes = [(x - 0.45, z - 0.35, x + 0.25, z + 0.35, 0.7)]
        if n > 1:
            boxes.append((x + 0.25, z - 0.3, x + 0.85, z + 0.3, 0.6))
        if n > 2:
            boxes.append((x - 0.35, z - 0.3, x + 0.2, z + 0.25, 1.25))
        self.block(f'crates {id}', L.Polygon([(x - 0.45, z - 0.35), (x + 0.85, z - 0.35), (x + 0.85, z + 0.35), (x - 0.45, z + 0.35)]), y, y + 1.2)
        for i, (a, b, c, d, top) in enumerate(boxes):
            base = top - (0.55 if i == 2 else top)
            add('dressing', L.box(f'SM_Env_Crate_{id}{i}', (a, y + base, b), (c, y + top, d), m['crate'], bevel=0.03))
            if solid:
                self.S.solid(f'crates-{id}{i}', (a, y + base, b), (c, y + top, d), name='Crates', look='none',
                             account=[FISH('Crate status: stacked. Nobody has filed what is in them.')], hit=[THEM('*thok*')], noise='Knock')

    def bucket(self, id, x, z, y=0.0):
        add, m = self.add, self.m
        self.block(f'bucket {id}', L.Point(x, z).buffer(0.25), y, y + 0.42)
        self.S.solid(f'bucket-{id}', (x - 0.24, y, z - 0.24), (x + 0.24, y + 0.42, z + 0.24))
        add('dressing', L.cylinder(f'SM_Env_Bucket_{id}', (x, y, z), 0.24, 0.42, m['crate'], verts=12))
        add('dressing', L.cylinder(f'SM_Env_BucketBand_{id}', (x, y + 0.3, z), 0.25, 0.04, m['iron'], verts=12, cap=False))

    def mooring(self, x, z, y=0.0, rope_to=None):
        add, m = self.add, self.m
        add('dressing', L.box('SM_Env_Mooring', (x - 0.16, y - 0.8, z - 0.16), (x + 0.16, y + 1.0, z + 0.16), m['timber'], bevel=0.04))
        if rope_to:
            add('dressing', L.beam('SM_Env_MoorRope', (x, y + 0.7, z), (rope_to[0], y + 0.7, rope_to[1]), 0.03, m['rope'], verts=5))
        self.S.solid('mooring', (x - 0.17, y - 0.8, z - 0.17), (x + 0.17, y + 1.0, z + 0.17))

    # --- Houses --------------------------------------------------------------------------------
    def meshy(self, path, name, front, squash=0.85, source_bounds=None, tint=None, keep=1.0):
        """A model made with Meshy (tools/blender/meshy/), in place of a hand-built one. Meshy
        builds the subject side-on, facing +x: it is turned to face south as the kit's things do,
        set on the ground, and scaled so its front is `front` out from the middle (squash keeps
        its length near the kit's). Its own paint becomes its pigment; the bake lights it.
        tint: (hue turn in degrees, saturation, value) for its painted plaster only (not the
        door's wood, the stitches or the moss), so one model makes a street of different houses.
        keep: the share of its faces kept (a house far off needs fewer).
        Returns the object, in game-local space (not yet moved into place), and its points."""
        import bpy
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        parts = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
        for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']:
            bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action='DESELECT')
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1:
            bpy.ops.object.join()
        ob = bpy.context.active_object
        ob.parent = None
        ob.data.transform(ob.matrix_world)
        ob.matrix_world = L.Matrix.Identity(4)
        ob.name = ob.data.name = name
        me = ob.data
        # Game space is glTF space (see L.B): turn a quarter about y, so +x (its front) faces +z.
        g = [(-z, y, x) for x, y, z in [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]]
        lo = [min(p[k] for p in g) for k in range(3)]
        hi = [max(p[k] for p in g) for k in range(3)]
        s = front / max(hi[2], 1e-6)
        pts = [(x * s * squash, (y - lo[1]) * s, z * s) for x, y, z in g]
        if source_bounds:
            # Retexture keeps the uploaded shape but returns it centred and normalized.
            lower, upper = source_bounds
            raw = [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]
            low = list(map(min, zip(*raw)))
            high = list(map(max, zip(*raw)))
            pts = [tuple(lower[k] + (q[k] - low[k]) * (upper[k] - lower[k]) /
                         (high[k] - low[k]) for k in range(3)) for q in raw]
        for v, (x, y, z) in zip(me.vertices, pts):
            v.co = L.B(x, y, z)
        me.update()
        # Its paint, kept on its own UVs ('Pigment'); a plain grey for the bake, so the bake is light.
        image = None
        for slot in ob.material_slots:
            for n in slot.material.node_tree.nodes if slot.material and slot.material.use_nodes else []:
                if n.type == 'TEX_IMAGE' and n.image and image is None:
                    image = n.image
        # One copy of each paint however many times it's used, at a size the camera can tell.
        shared = getattr(self, '_meshy_paint', {})
        self._meshy_paint = shared
        if path in shared:
            if image is not None and image is not shared[path]:
                bpy.data.images.remove(image)
            image = shared[path]
        elif image is not None:
            if image.size[0] > 1024:
                image.scale(1024, 1024)
            image.name = 'Meshy_' + os.path.splitext(os.path.basename(path))[0]
            shared[path] = image
        if image is not None and tint:
            key = (path, tuple(round(t, 3) for t in tint))
            if key not in shared:
                shared[key] = tinted(image, f'{image.name}_{len(shared)}', *tint)
            image = shared[key]
        if keep < 1.0:
            dec = ob.modifiers.new('fewer', 'DECIMATE')
            dec.ratio = keep
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.modifier_apply(modifier=dec.name)
        if me.uv_layers:
            me.uv_layers[0].name = 'Pigment'
        grey = bpy.data.materials.new(f'MeshyLight_{name}')
        grey.use_nodes = True
        grey.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = L.hexc('#c4c4c4')
        grey.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.85
        grey['ink'] = 'meshy'
        grey['meshy_image'] = image.name if image else ''
        me.materials.clear()
        me.materials.append(grey)
        for poly in me.polygons:
            poly.use_smooth = True
        ob['meshy'] = True
        return ob, pts

    # --- Stone pieces: the shell's walls, copings and steps, laid from Meshy modules ---------------
    # A script turns them on with K.stones = True, builds as usual, then calls K.lay_stones() once
    # everything is placed: retaining walls (terrace_area with its usual blocks face), free-standing
    # walls and parapets (garden_wall) and flights of steps (flight) get the painted dry-stone
    # pieces in tools/blender/meshy/stone-*.glb laid over the kit's plain faces, which stay behind
    # them as a backing. Colliders and the plan don't change.
    stones = False
    stone_tint = None  # (hue, saturation, value), as tinted(): the same pieces in another stone.
    STONE_REACH = 7.0  # Past the edge, how far off stones are still laid (the fade hides the rest).
    STONE_SHADE = {'wall': (0.8, 0.68, 0.78), 'coping': (0.56, 0.44, 0.52), 'step': (0.56, 0.44, 0.52)}  # Paint x this.
    STONE_KEEP = {'wall': (0.18, 0.08), 'coping': (0.25, 0.12), 'step': (0.5, 0.25)}  # Share of faces kept: near, far.

    def _stone_job(self, fn):
        if self.stones:
            self.__dict__.setdefault('_stone_jobs', []).append(fn)

    def _piece(self, kind, keep):
        """A stone piece, read once per detail level: its points in a unit frame (u along it
        0..1, v up 0..1, w across it -0.5..0.5), its faces, its paint's UVs, its material."""
        cache = self.__dict__.setdefault('_pieces', {})
        if (kind, keep) not in cache:
            path = os.path.join(os.path.dirname(__file__), 'meshy', f'stone-{kind}.glb')
            ob, _ = self.meshy(path, f'SM_Piece_{kind}', 1.0, squash=1.0, tint=self.stone_tint, keep=keep)
            me = ob.data
            # meshy() turned it to face south: its length runs along z, its depth along x.
            g = [(v.co.x, v.co.z, -v.co.y) for v in me.vertices]
            lo = [min(p[k] for p in g) for k in range(3)]
            hi = [max(p[k] for p in g) for k in range(3)]
            span = [max(hi[k] - lo[k], 1e-6) for k in range(3)]
            unit = [((z - lo[2]) / span[2], (y - lo[1]) / span[1], (x - lo[0]) / span[0] - 0.5) for x, y, z in g]
            uv = me.uv_layers['Pigment'].data
            faces = [(tuple(p.vertices), [tuple(uv[i].uv) for i in p.loop_indices]) for p in me.polygons]
            mat = me.materials[0]
            # Meshy painted them pale; the street's stone is a dark mauve: shade the paint down.
            shades = self.__dict__.setdefault('_stone_shades', {})
            if kind not in shades:
                import bpy
                import numpy as np
                src = bpy.data.images[mat['meshy_image']]
                img = bpy.data.images.new(f'{src.name}_shade', *src.size, alpha=True)
                px = np.empty(src.size[0] * src.size[1] * 4, dtype=np.float32)
                src.pixels.foreach_get(px)
                px = px.reshape(-1, 4)
                px[:, :3] *= np.array(self.STONE_SHADE[kind], dtype=np.float32)
                img.pixels.foreach_set(px.ravel())
                img.pack()
                shaded = mat.copy()
                shaded.name = f'MeshyLight_Stone_{kind}'
                shaded['meshy_image'] = img.name
                shades[kind] = shaded
            cache[(kind, keep)] = (unit, faces, shades[kind])
            for c in list(ob.users_collection):
                c.objects.unlink(ob)
        return cache[(kind, keep)]

    def _lay(self, name, kind, boxes, group, keep=1.0):
        """Copies of a piece, each stretched into a box (a, b, n, y0, y1, w0, w1): along a to b,
        y0 to y1 up, w0 to w1 out along n (a unit (x, z)); joined into one object."""
        if not boxes:
            return
        near, far = self.STONE_KEEP[kind]
        unit, faces, mat = self._piece(kind, near if keep >= 1.0 else far)
        verts, polys, uvs = [], [], []
        for (ax, az), (bx, bz), (nx, nz), y0, y1, w0, w1 in boxes:
            base = len(verts)
            for u, v, w in unit:
                d = w0 + (w + 0.5) * (w1 - w0)
                verts.append(L.B(ax + (bx - ax) * u + nx * d, y0 + v * (y1 - y0), az + (bz - az) * u + nz * d))
            # A box turned the other way round mirrors the piece: turn its faces back out.
            flip = nx * (bz - az) - nz * (bx - ax) < 0
            for vs, us in faces:
                polys.append(tuple(base + i for i in (vs[::-1] if flip else vs)))
                uvs.extend(us[::-1] if flip else us)
        import bpy
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], polys)
        layer = me.uv_layers.new(name='Pigment')
        layer.data.foreach_set('uv', [c for q in uvs for c in q])
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(mat)
        me.update()
        ob = bpy.data.objects.new(name, me)
        L.collection('COL_Visual').objects.link(ob)
        ob['meshy'] = True
        self.add(group, ob)

    def _tiles(self, a, b, size):
        """Split a to b into equal lengths near `size`, each run on a touch past its ends so the
        joins overlap."""
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        n = max(1, round(ln / size))
        for i in range(n):
            t0, t1 = ln * i / n - 0.06, ln * (i + 1) / n + 0.06
            yield (ax + ux * t0, az + uz * t0), (ax + ux * t1, az + uz * t1)

    def _where(self, a, b):
        """Which bake a piece from a to b goes in, and how much of it to keep; None: too far off."""
        if self.rect is None:
            return 'ground', 1.0
        mid = L.Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if self.rect.buffer(0.3).contains(mid):
            return None, 1.0
        d = self.rect.distance(mid)
        return (None if d > self.STONE_REACH else 'beyond'), 0.35

    def _stone_face(self, id, a, b, n, y0, y1, group, coping_top=None, depth=0.42, proud=0.05):
        """Dry-stone wall in front of one upright face (a to b, facing n), and its coping."""
        rows = max(1, round((y1 - y0) / 1.2))
        row_h = (y1 - y0) / rows
        walls = {}
        for p, q in self._tiles(a, b, row_h * 3.3):
            where, keep = self._where(p, q)
            if where is None and keep < 1.0:
                continue
            for r in range(rows):
                walls.setdefault((where or group, keep), []).append((p, q, n, y0 + r * row_h, y0 + (r + 1) * row_h + 0.02, -(depth - proud), proud))
        for (grp, keep), boxes in walls.items():
            self._lay(f'SM_Stone_Wall_{id}', 'wall', boxes, grp, keep)
        if coping_top is None:
            return
        caps = {}
        for p, q in self._tiles(a, b, 1.05):
            where, keep = self._where(p, q)
            if where is None and keep < 1.0:
                continue
            caps.setdefault((where or group, keep), []).append((p, q, n, coping_top - 0.17, coping_top + 0.03, -0.26, 0.09))
        for (grp, keep), boxes in caps.items():
            self._lay(f'SM_Stone_Coping_{id}', 'coping', boxes, grp, keep)

    def lay_stones(self):
        """Lay the stone pieces everything built so far asked for (see `stones`)."""
        for job in self.__dict__.pop('_stone_jobs', []):
            job()

    def _terrace_stones(self, id, geom, h, base, coping):
        """Stone round a terrace's edge, except where a higher terrace stands against it (its
        wall is hidden in that one's)."""
        higher = [g for g, gh in self.__dict__.get('_terraces', []) if gh > h + 0.05]
        for p in L.polys(geom.simplify(0.12)):
            for ring in [p.exterior, *p.interiors]:
                pts = list(ring.coords)[:-1]
                for k, (a, b) in enumerate(zip(pts, pts[1:] + pts[:1])):
                    ln = math.hypot(b[0] - a[0], b[1] - a[1])
                    if ln < 0.2:
                        continue
                    nx, nz = (b[1] - a[1]) / ln, -(b[0] - a[0]) / ln
                    mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                    if p.contains(L.Point(mx + nx * 0.02, mz + nz * 0.02)):
                        nx, nz = -nx, -nz
                    out = L.Point(mx + nx * 0.3, mz + nz * 0.3)
                    if any(g.contains(out) for g in higher):
                        continue
                    self._stone_face(f'{id}{k}', a, b, (nx, nz), base, h - (0.14 if coping else 0), 'ground', h if coping else None)

    def house(self, key, cx, cz, mat, rx=2.3, rz=1.9, h=2.9, turn=0.0, y=0.0, door_to=None, stitched=False,
              eye=True, plant=False, locked=None, beyond=False, lamp=True, window_light=True, model=None, source_bounds=None, tint=None):
        """A fish-dome house, built facing south at the origin, then turned and moved into place.
        turn: degrees, positive turns the door toward the east. door_to: the room its door leads
        to (None for a house whose door stays shut). locked: lines for knocking on a shut door.
        beyond: one of the houses past the edge of the playable area, seen but never reached."""
        S, m = self.S, self.m
        group = 'beyond' if beyond else 'houses'
        add = lambda g, *o: S.add(group if g == 'houses' else g, *o)  # noqa: E731
        yaw = math.radians(turn)
        c, s = math.cos(yaw), math.sin(yaw)
        P = lambda lx, lz: (cx + lx * c + lz * s, cz + lz * c - lx * s)  # noqa: E731
        first = len(S.groups.get(group, []))
        front = rz
        made = None
        if model:
            # A Meshy house (the whole of it: dome, fins, door, windows) instead of the kit's.
            ob, made = self.meshy(model, f'SM_House_{key}_Meshy', front, source_bounds=source_bounds, tint=tint, keep=0.3 if beyond else 1.0)
            add('houses', ob)
            eye = stitched = plant = False
        else:
            add('houses', L.dome(f'SM_House_{key}_Body', (0, 0, 0), rx, rz, h, mat))
        tail = [(0, 0.55), (0.6, 1.05), (1.35, 1.95), (1.15, 1.15), (1.5, 0.25), (0.6, 0.55), (0, 0.25)]
        if not model:
            add('houses', L.cylinder(f'SM_House_{key}_Footing', (0, 0, 0), rx + 0.06, 0.28, m['stone'], verts=28, rz=rz + 0.06))
            add('houses', L.fin(f'SM_House_{key}_Tail', [(u - 0.15, v + 0.2) for u, v in tail], 0.28, mat, (rx - 0.25, 0, 0)))
            dorsal = [(-0.9, 0), (-0.2, 0.55), (0.6, 1.05), (0.4, 0.35), (0.9, 0)]
            add('houses', L.fin(f'SM_House_{key}_Dorsal', dorsal, 0.24, mat, (0.2, h - 0.25, 0)))
            if eye:
                ex, ey = -1.25 * rx / 2.3, 1.65 * h / 2.9
                ez = rz * math.sqrt(max(0.05, 1 - (ex / rx) ** 2 - (ey / h) ** 2))
                en = L.dome_normal((0, 0, 0), rx, rz, h, (ex, ey, ez))
                add('houses', L.torus(f'SM_House_{key}_Eye', (ex, ey, ez + 0.03), 0.42, 0.09, m['eye'], facing=en))
                add('houses', L.disc(f'SM_House_{key}_EyeGlass', (ex, ey, ez + 0.02), 0.4, m['glass'], facing=en))
        wx, wy = 1.25 * rx / 2.3, 1.75 * h / 2.9
        wz = rz * math.sqrt(max(0.05, 1 - (wx / rx) ** 2 - (wy / h) ** 2))
        wn = L.dome_normal((0, 0, 0), rx, rz, h, (wx, wy, wz))
        if not model:
            add('houses', L.torus(f'SM_House_{key}_Window', (wx, wy, wz + 0.03), 0.33, 0.07, m['timber'], facing=wn))
            add('houses', L.disc(f'SM_House_{key}_WindowGlow', (wx, wy, wz + 0.02), 0.32, m['window'], facing=wn))
        if stitched:
            # A seam sewn over the top from back to front with big white crosses.
            sx0 = -0.3 * rx
            for i in range(10):
                lz = rz * (-0.55 + i * 0.12)
                ly = h * math.sqrt(max(0.0, 1 - (sx0 / rx) ** 2 - (lz / rz) ** 2))
                nrm = L.dome_normal((0, 0, 0), rx, rz, h, (sx0, ly, lz))
                nl = math.sqrt(sum(k * k for k in nrm)) or 1
                o = [k / nl * 0.03 for k in nrm]
                for d in (-1, 1):
                    add('houses', L.beam(f'SM_House_{key}_Stitch', (sx0 - 0.13 + o[0], ly + o[1] - 0.02 * d, lz - 0.1 * d + o[2]),
                                         (sx0 + 0.13 + o[0], ly + o[1] + 0.02 * d, lz + 0.1 * d + o[2]), 0.025, m['stitch'], verts=4))
        if not model:
            for sx in (-1, 1):
                x = sx * 0.68
                add('houses', L.box(f'SM_House_{key}_Jamb', (x - 0.16, 0, front - 0.55), (x + 0.16, 1.5, front + 0.2), m['stone_light'], bevel=0.04))
            add('houses', L.torus(f'SM_House_{key}_ArchStones', (0, 1.5, front + 0.05), 0.68, 0.17, m['stone_light']))
            arch = [(-0.52, 0), (-0.52, 1.5)] + [(0.52 * math.cos(math.pi * (1 - i / 10)), 1.5 + 0.52 * math.sin(math.pi * (1 - i / 10))) for i in range(1, 10)] + [(0.52, 1.5), (0.52, 0)]
            add('houses', L.fin(f'SM_House_{key}_Door', arch, 0.1, m['wood'], (0, 0, front + 0.12)))
            add('houses', L.box(f'SM_House_{key}_Knob', (0.3, 0.72, front + 0.17), (0.38, 0.8, front + 0.24), m['brass']))
        if plant:
            add('houses', L.cylinder(f'SM_House_{key}_Pot', (-1.15, 0, front + 0.25), 0.2, 0.36, m['iron'], verts=10))
            for i in range(5):
                a = i * 1.26
                add('houses', L.blob(f'SM_House_{key}_Leaf', (-1.15 + math.cos(a) * 0.12, 0.55, front + 0.25 + math.sin(a) * 0.12), (0.06, 0.2, 0.12), m['kerb'], pitch=30, yaw=math.degrees(a)))
        M = L.Matrix.Translation(L.B(cx, y, cz)) @ L.Matrix.Rotation(yaw, 4, 'Z')
        for ob in S.groups[group][first:]:
            ob.data.transform(M)
            if 'ink' in mat:
                ob['ink_yaw'] = yaw
        gx, gz = P(wx, wz + 0.4)
        if window_light:
            L.lamp_light('LGT_Window', (gx, y + wy, gz), color='#ffb060', energy=12)
        if not beyond:
            S.glow((gx, y + wy, gz - 0.3), '#ffa040', r=0.75, floor=y)
        from shapely import affinity
        if made and not source_bounds:
            # Where the Meshy house stands: the outline of its lower part (not the tail up in the air).
            foot = L.MultiPoint([(px, pz) for px, py, pz in made if py < 1.2]).convex_hull
            foot = affinity.rotate(foot, -turn, origin=(0, 0))
        else:
            foot = L.Point(0, 0).buffer(1.0, quad_segs=12)
            foot = affinity.rotate(affinity.scale(foot, rx, rz), -turn, origin=(0, 0))
        foot = affinity.translate(foot, cx, cz)
        if beyond:
            if lamp:
                lx, lz = P(1.25, front + 0.5)
                self.lamp(lx, lz, side=1, y=y, solid=False, group='beyond')
            return P
        self.block(f'house {key}', foot, y, y + h)
        lx, lz = P(1.25, front + 0.5)
        if lamp:
            self.lamp(lx, lz, side=1, y=y)
        # The dome's solid is the dome itself (it is convex), so its roof is only where it is drawn.
        if made and not source_bounds:
            # Its solid is its own shape, as a hull: the body, and the tail and fin above it.
            body = [q for q in made if q[1] < 1.2 or abs(q[0]) < 1.6]
            step = max(1, len(body) // 240)
            S.hull(f'{key}-dome', [(P(px, pz)[0], y + py, P(px, pz)[1]) for px, py, pz in body[::step]])
        else:
            dome_pts = [(cx, y + h, cz)]
            for v in (0.0, 0.3, 0.55, 0.75, 0.9):
                k = math.sqrt(1 - v * v)
                for i in range(20):
                    a = math.tau * i / 20
                    px, pz = P(rx * k * math.cos(a), rz * k * math.sin(a))
                    dome_pts.append((px, y + h * v, pz))
            S.hull(f'{key}-dome', dome_pts)
        # The door's stone frame: jambs and the arch over them, the shape it is drawn.
        frame = [(-0.84, 0.0), (0.84, 0.0)] + [(0.85 * math.cos(math.pi * i / 10), 1.5 + 0.85 * math.sin(math.pi * i / 10)) for i in range(11)]
        porch = [(*P(u, pz)[:1], v, P(u, pz)[1]) for u, v in frame for pz in (front - 0.5, front + 0.2)]
        S.hull(f'{key}-porch', [(px, y + py, pz) for px, py, pz in porch],
               **({'name': 'Door', 'look': 'none', 'account': locked, 'hit': [THEM('*knock knock*'), THEM('...')], 'noise': 'Knock'} if locked else {}))
        # The tail fin: thin, the outline of the fin itself (as drawn, rx - 0.4 out from the middle).
        fin = [(u - 0.15 + rx - 0.25, v + 0.2) for u, v in tail]
        if not made:
            S.hull(f'{key}-tail', [(*P(u, t)[:1], y + v, P(u, t)[1]) for u, v in fin for t in (-0.14, 0.14)])
        if door_to:
            dx, dz = P(0, front + 0.45)
            S.door((dx - 0.6, y - 0.5, dz - 0.6), (dx + 0.6, y + 2, dz + 0.6), door_to)
            ex2, ez2 = P(0, front + 1.15)
            S.entrance(door_to, (ex2, y, ez2), (s, c))
        return P

    def doorstep(self, P, w=1.5, depth=1.3, y=0.0, front=1.9, mat=None, group='ground', to=None):
        """Flagstones from a house's door out to its way: where Fish steps out. to: the way it
        runs out to (it is made just long enough to reach it)."""
        if to is not None:
            for k in range(8, 60):
                depth = k * 0.1
                if L.Polygon([P(-w / 2, front + depth - 0.15), P(w / 2, front + depth - 0.15), P(w / 2, front + depth), P(-w / 2, front + depth)]).intersection(to).area > 0.1 * w:
                    break
        pts = [P(-w / 2, front + 0.02), P(w / 2, front + 0.02), P(w / 2, front + depth), P(-w / 2, front + depth)]
        area = L.Polygon(pts)
        if to is not None:
            area = area.difference(to)
        self.add(group, L.surface('SM_Env_Doorstep', area, mat or self.m['flags'], y + 0.015))
        self.pave('doorstep', area, y)
        return area
