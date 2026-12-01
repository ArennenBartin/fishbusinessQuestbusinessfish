"""Shared helpers for building Fish Business Quest's 3D sets in Blender, headlessly.

Run scripts with Blender's Python module (pip install bpy==5.3.0), for example:
    python tools/blender/fishland2.py

Everything here takes GAME coordinates: x east, y up, z south, 1 unit = 1 tile = 1 m.
Blender is z-up with -y south, so a game point (x, y, z) is Blender (x, -z, y). The glTF
exporter converts Blender back to y-up, which lands exactly on game coordinates.

A set is built from three things:
  visuals   meshes with procedural painterly materials, baked to one texture per group
  colliders boxes and cylinders, written to the room's JSON (not exported as meshes)
  markers   doors, entrances, characters, props and pickups, also written to the JSON
"""
import bpy  # Must come first: it makes bmesh and mathutils importable.
import bmesh
import json
import math
import os
import random
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def B(x, y, z):
    """Game coordinates to Blender coordinates."""
    return Vector((x, -z, y))


def hexc(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


# --- Scene ---------------------------------------------------------------------------
FADE = None  # (x0, z0, x1, z1, reach): past this rectangle, everything darkens into the night.


def reset(seed=7, fade=None):
    """A fresh scene. fade: the playable rectangle (x0, z0, x1, z1) and how far past it
    (reach, metres) the town is still seen before it is lost in the dark."""
    global FADE
    FADE = fade
    random.seed(seed)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()  # The old scene's materials are gone with it.
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.render.bake.margin = 6
    sc.render.bake.use_pass_direct = True
    sc.render.bake.use_pass_indirect = True
    sc.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('WLD_Night')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = hexc('#2a2048')
    bg.inputs['Strength'].default_value = 0.55
    sc.world = world
    for name in ('COL_Visual', 'COL_Lights', 'COL_Collision'):
        bpy.context.scene.collection.children.link(bpy.data.collections.new(name))
    return Set()


def collection(name):
    return bpy.data.collections[name]


def link(obj, coll='COL_Visual'):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    collection(coll).objects.link(obj)
    return obj


# --- Materials ---------------------------------------------------------------------------
_mats = {}


class Nodes:
    """A tiny wrapper to write shader graphs compactly."""

    def __init__(self, mat):
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.out = self.nt.nodes.new('ShaderNodeOutputMaterial')
        self.bsdf = self.nt.nodes.new('ShaderNodeBsdfPrincipled')
        self.bsdf.inputs['Roughness'].default_value = 0.9
        self.nt.links.new(self.bsdf.outputs['BSDF'], self.out.inputs['Surface'])
        self.pos = self.nt.nodes.new('ShaderNodeNewGeometry').outputs['Position']

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def wire(self, a, b):
        self.nt.links.new(a, b)

    def noise(self, scale, detail=3.0, rough=0.55, vec=None):
        n = self.node('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        self.wire(vec or self.pos, n.inputs['Vector'])
        return n.outputs['Fac']

    def voronoi(self, scale, feature='F1', vec=None, rand=1.0):
        n = self.node('ShaderNodeTexVoronoi', feature=feature)
        n.inputs['Scale'].default_value = scale
        n.inputs['Randomness'].default_value = rand
        self.wire(vec or self.pos, n.inputs['Vector'])
        return n

    def ramp(self, fac, stops, constant=False):
        """stops: [(position, color-or-hex), ...] -> color output."""
        n = self.node('ShaderNodeValToRGB')
        if constant:
            n.color_ramp.interpolation = 'CONSTANT'
        els = n.color_ramp.elements
        while len(els) > len(stops):
            els.remove(els[-1])
        while len(els) < len(stops):
            els.new(0.5)
        for el, (p, c) in zip(els, stops):
            el.position = p
            el.color = hexc(c) if isinstance(c, str) else c
        self.wire(fac, n.inputs['Fac'])
        return n.outputs['Color']

    def mix(self, fac, a, b, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        ins = {s.identifier: s for s in n.inputs}
        if isinstance(fac, (int, float)):
            ins['Factor_Float'].default_value = fac
        else:
            self.wire(fac, ins['Factor_Float'])
        for key, v in (('A_Color', a), ('B_Color', b)):
            if isinstance(v, str) or isinstance(v, tuple):
                ins[key].default_value = hexc(v) if isinstance(v, str) else v
            else:
                self.wire(v, ins[key])
        return {s.identifier: s for s in n.outputs}['Result_Color']

    def math(self, op, a, b=0.0, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.wire(v, n.inputs[i])
        return n.outputs[0]

    def stretch(self, sx, sy, vec=None, sz=1.0):
        """Position scaled per axis (Blender x, y, z): stretched patterns."""
        m = self.node('ShaderNodeMapping')
        m.inputs['Scale'].default_value = (sx, sy, sz)
        self.wire(vec or self.pos, m.inputs['Vector'])
        return m.outputs['Vector']

    def warp(self, scale, amount):
        """Position pushed about by noise: wobbly, hand-drawn edges for whatever reads it."""
        nz = self.node('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = 2.0
        self.wire(self.pos, nz.inputs['Vector'])
        sub = self.node('ShaderNodeVectorMath', operation='SUBTRACT')
        self.wire(nz.outputs['Color'], sub.inputs[0])
        sub.inputs[1].default_value = (0.5, 0.5, 0.5)
        sc = self.node('ShaderNodeVectorMath', operation='SCALE')
        self.wire(sub.outputs['Vector'], sc.inputs[0])
        sc.inputs['Scale'].default_value = amount
        add = self.node('ShaderNodeVectorMath', operation='ADD')
        self.wire(self.pos, add.inputs[0])
        self.wire(sc.outputs['Vector'], add.inputs[1])
        return add.outputs['Vector']

    def brush(self, palette, scale=5.0, bristle=0.35, along=(1.0, 0.18, 1.0)):
        """Thick painted dabs: wobbly patches, each one of a few close hues, with bristle streaks
        across them. This is the concept paintings' surface, baked into colour."""
        w = self.warp(scale * 0.7, 2.2 / scale)
        cells = self.voronoi(scale, vec=w)
        k = len(palette)
        col = self.ramp(cells.outputs['Color'], [(i / k, c) for i, c in enumerate(palette)], constant=True)
        streak = self.noise(scale * 5.0, 2.0, 0.6, vec=self.stretch(along[0], along[1], vec=w, sz=along[2]))
        shade = self.ramp(streak, [(0.25, (1 - bristle, 1 - bristle, 1 - bristle, 1)), (0.75, (1.0, 1.0, 1.0, 1))])
        return self.mix(1.0, col, shade, 'MULTIPLY')

    def height(self):
        sep = self.node('ShaderNodeSeparateXYZ')
        self.wire(self.pos, sep.inputs['Vector'])
        return sep.outputs['Z']  # Blender z = game height

    def fade(self):
        """0 inside the playable rectangle, rising to 1 at FADE's reach past it."""
        if not FADE:
            return None
        if getattr(self, '_fade', None) is None:
            x0, z0, x1, z1, reach = FADE
            sep = self.node('ShaderNodeSeparateXYZ')
            self.wire(self.pos, sep.inputs['Vector'])
            x, gz = sep.outputs['X'], self.math('MULTIPLY', sep.outputs['Y'], -1.0)
            dx = self.math('MAXIMUM', self.math('MAXIMUM', self.math('SUBTRACT', x0, x), self.math('SUBTRACT', x, x1)), 0.0)
            dz = self.math('MAXIMUM', self.math('MAXIMUM', self.math('SUBTRACT', z0, gz), self.math('SUBTRACT', gz, z1)), 0.0)
            d = self.math('SQRT', self.math('ADD', self.math('MULTIPLY', dx, dx), self.math('MULTIPLY', dz, dz)))
            f = self.math('DIVIDE', d, reach, clamp=True)
            # Wobbly, so the dark doesn't end in a straight line.
            f = self.math('ADD', f, self.math('MULTIPLY', self.math('SUBTRACT', self.noise(0.35, 2.0), 0.5), 0.3), clamp=True)
            self._fade = self.math('MULTIPLY', f, self.math('SUBTRACT', 3.0, self.math('MULTIPLY', f, 2.0)))  # smoothstep
        return self._fade

    def color(self, c):
        f = self.fade()
        if f is not None:
            c = self.mix(f, hexc(c) if isinstance(c, str) else c, '#07050e')
        if isinstance(c, str):
            self.bsdf.inputs['Base Color'].default_value = hexc(c)
        elif isinstance(c, tuple):
            self.bsdf.inputs['Base Color'].default_value = c
        else:
            self.wire(c, self.bsdf.inputs['Base Color'])

    def emit(self, c, strength):
        if isinstance(c, str):
            self.bsdf.inputs['Emission Color'].default_value = hexc(c)
        else:
            self.wire(c, self.bsdf.inputs['Emission Color'])
        f = self.fade()
        if f is not None:  # Lit windows far off still show, dimmer.
            strength = self.math('MULTIPLY', strength, self.math('SUBTRACT', 1.0, self.math('MULTIPLY', f, 0.5)))
        if isinstance(strength, (int, float)):
            self.bsdf.inputs['Emission Strength'].default_value = strength
        else:
            self.wire(strength, self.bsdf.inputs['Emission Strength'])


def material(name, build):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    build(Nodes(m))
    _mats[name] = m
    return m


def grime(n, color, depth='#05030a', reach=0.9, floor=0.0):
    """Darken towards the ground (at height `floor`): wet, grimy bases."""
    h = n.math('DIVIDE', n.math('SUBTRACT', n.height(), floor), reach)
    h = n.math('ADD', h, n.math('MULTIPLY', n.noise(3.0), 0.35))
    return n.mix(n.math('SUBTRACT', 1.0, h, clamp=True), color, depth)


def mat_cobble(name, base='#1a1424', high='#30243a', mortar='#040306', scale=2.6, puddles=True):
    """Wet cobblestones: cells of varied stone, dark mortar, puddles holding pink and cyan light."""

    def build(n):
        cells = n.voronoi(scale)
        tone = n.ramp(cells.outputs['Color'], [(0.0, base), (1.0, high)])
        edges = n.voronoi(scale, 'DISTANCE_TO_EDGE')
        joint = n.math('LESS_THAN', edges.outputs['Distance'], 0.07)
        stone = n.mix(n.math('MULTIPLY', n.noise(6.0), 0.35), tone, '#120c14')
        col = n.mix(joint, stone, mortar)
        if puddles:
            # Puddles: dark, with thin streaks of reflected light running toward the camera.
            wet = n.math('GREATER_THAN', n.noise(0.45, 2.0, 0.55), 0.56)
            streaks = n.math('GREATER_THAN', n.noise(5.0, 2.0, 0.6, vec=n.stretch(1.0, 0.12)), 0.57)
            glint = n.ramp(n.noise(0.11, 1.0), [(0.3, '#d0308f'), (0.5, '#4a2a70'), (0.7, '#30b0d0')])
            lit = n.math('MULTIPLY', wet, streaks)
            col = n.mix(wet, col, '#06040a')
            col = n.mix(lit, col, glint)
            n.emit(glint, n.math('MULTIPLY', lit, 0.6))
        n.color(col)

    return material(name, build)


def mat_stone(name, base='#3a2a3a', high='#6a4a5a', scale=1.6, dark='#0a060c'):
    """Rough cut stone blocks for walls, bridges and canal edges."""

    def build(n):
        cells = n.voronoi(scale)
        tone = n.ramp(cells.outputs['Color'], [(0.0, base), (1.0, high)])
        edges = n.voronoi(scale, 'DISTANCE_TO_EDGE')
        joint = n.math('LESS_THAN', edges.outputs['Distance'], 0.05)
        col = n.mix(n.math('MULTIPLY', n.noise(4.0), 0.5), tone, '#1a1018')
        col = n.mix(joint, col, dark)
        n.color(grime(n, col))

    return material(name, build)


def mat_paint(name, color, light, dark='#06050c'):
    """Painted plaster: brushy variation, lighter worn patches, grime at the base."""

    def build(n):
        streak = n.noise(1.6, 4.0, 0.65)
        col = n.ramp(streak, [(0.25, dark), (0.5, color), (0.75, light)])
        spots = n.math('GREATER_THAN', n.noise(5.0, 2.0), 0.62)
        col = n.mix(n.math('MULTIPLY', spots, 0.3), col, light)
        n.color(grime(n, col, reach=1.4))

    return material(name, build)


def mat_wood(name, color='#8a4a1a', dark='#2a1206', planks=5.0):
    """Planks: grain running up, dark seams between boards."""

    def build(n):
        grain = n.noise(1.0, 4.0, 0.6, vec=n.stretch(6.0, 6.0))
        col = n.ramp(grain, [(0.3, dark), (0.55, color), (0.8, color)])
        wave = n.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X')
        wave.inputs['Scale'].default_value = planks
        n.wire(n.pos, wave.inputs['Vector'])
        seams = n.math('GREATER_THAN', wave.outputs['Fac'], 0.93)
        n.color(grime(n, n.mix(seams, col, dark), reach=0.6))

    return material(name, build)


def mat_patch(name, palette, scale=5.0, bristle=0.35, reach=1.4, moss=None, floor=0.0):
    """A painterly surface: patchwork dabs of the palette, darker toward the ground (at height
    `floor`: the water, for things standing in a canal), with moss creeping up from the base."""

    def build(n):
        col = n.brush(palette, scale, bristle)
        if moss:
            low = n.math('LESS_THAN', n.math('ADD', n.math('SUBTRACT', n.height(), floor), n.math('MULTIPLY', n.noise(2.5), 0.6)), 0.55)
            col = n.mix(n.math('MULTIPLY', low, n.math('GREATER_THAN', n.noise(7.0), 0.45)), col, n.brush(moss, scale * 1.6, 0.4))
        n.color(grime(n, col, reach=reach, floor=floor))

    return material(name, build)


def mat_wet(name, palette=('#0a070e', '#150e1a', '#0e0a14', '#1c1322', '#110c18'), scale=2.6, smear=0.9):
    """Wet street at night: near-black stone with faint joints, and smears of pink and cyan
    neon lying flat across it, the way the concept paints reflections."""

    def build(n):
        col = n.brush(list(palette), scale * 2.0, 0.3)
        edges = n.voronoi(scale, 'DISTANCE_TO_EDGE', vec=n.warp(scale, 0.08))
        col = n.mix(n.math('MULTIPLY', n.math('LESS_THAN', edges.outputs['Distance'], 0.05), 0.6), col, '#020103')
        # Smears: long along the street (game x), short toward the camera, in blotchy clusters.
        where = n.math('GREATER_THAN', n.noise(0.42, 2.0, 0.55), 0.52)
        dabs = n.math('GREATER_THAN', n.noise(2.2, 2.0, 0.6, vec=n.stretch(0.16, 1.0, vec=n.warp(1.5, 0.4))), 0.6)
        hue = n.ramp(n.noise(0.09, 1.0), [(0.4, '#d8207f'), (0.55, '#9a2096'), (0.64, '#2a9ac8')])
        # Broken by the brush, like paint dragged across: never a clean cut-out.
        drag = n.math('GREATER_THAN', n.noise(9.0, 2.0, 0.7, vec=n.stretch(0.3, 2.0)), 0.42)
        lit = n.math('MULTIPLY', n.math('MULTIPLY', where, dabs), drag)
        col = n.mix(lit, col, hue)
        n.emit(hue, n.math('MULTIPLY', lit, smear))
        n.color(col)

    return material(name, build)


def mat_flat(name, color, noise=0.25):
    def build(n):
        n.color(n.mix(n.math('MULTIPLY', n.noise(4.0), noise), color, '#000000'))

    return material(name, build)


def mat_emit(name, color, strength):
    def build(n):
        n.color(color)
        n.emit(color, strength)

    return material(name, build)


def mat_cloth(name, color, stripe=None):
    def build(n):
        if stripe:
            wave = n.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X')
            wave.inputs['Scale'].default_value = 4.0
            n.wire(n.pos, wave.inputs['Vector'])
            col = n.mix(n.math('GREATER_THAN', wave.outputs['Fac'], 0.55), color, stripe)
        else:
            col = n.mix(n.math('MULTIPLY', n.noise(3.0), 0.4), color, '#1a0a14')
        n.color(col)

    return material(name, build)


def mat_water(name, deep='#031620', shallow='#0a3444', crest='#3aa0b0', glint='#d0f6ff', glow=0.6):
    """Canal water at night: a deep blue-green body with slow swells, thin bright ripple lines
    running along it and specks of light on them. Nothing like the wet street's painted smears:
    no pink, no stone. The game moves ripples and glints across it on top of this."""

    def build(n):
        swell = n.noise(0.3, 2.0, 0.5, vec=n.stretch(0.5, 1.2))
        body = n.ramp(swell, [(0.32, deep), (0.68, shallow)])
        # Ripple lines along the water, bent about by the swells and broken into short runs.
        wave = n.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y')
        wave.inputs['Scale'].default_value = 1.4
        wave.inputs['Distortion'].default_value = 5.0
        wave.inputs['Detail'].default_value = 1.5
        wave.inputs['Detail Scale'].default_value = 0.8
        n.wire(n.warp(0.7, 0.7), wave.inputs['Vector'])
        crests = n.math('GREATER_THAN', wave.outputs['Fac'], 0.84)
        runs = n.math('GREATER_THAN', n.noise(2.6, 2.0, 0.6, vec=n.stretch(0.35, 1.0)), 0.47)
        ripple = n.math('MULTIPLY', crests, runs)
        col = n.mix(n.math('MULTIPLY', ripple, 0.75), body, crest)
        # Specks of light caught on the ripples.
        specks = n.math('LESS_THAN', n.voronoi(26.0).outputs['Distance'], 0.06)
        col = n.mix(n.math('MULTIPLY', specks, ripple), col, glint)
        n.color(col)
        n.emit(col, glow)  # Faintly lit from within, so the water reads at night.

    return material(name, build)


# --- Geometry -------------------------------------------------------------------------------
def mesh_obj(name, bm, mat=None, coll='COL_Visual'):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    collection(coll).objects.link(ob)
    if mat:
        mats = mat if isinstance(mat, list) else [mat]
        for m in mats:
            me.materials.append(m)
    return ob


def quad(name, pts, mat):
    """A single face from game-space points (counter-clockwise seen from where it shows)."""
    bm = bmesh.new()
    vs = [bm.verts.new(B(*p)) for p in pts]
    bm.faces.new(vs)
    return mesh_obj(name, bm, mat)


def box(name, mn, mx, mat, faces=None, bevel=0.0):
    """An axis-aligned box from game min/max. faces: subset of 'top bottom north south east west'."""
    bm = bmesh.new()
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    v = {}
    for xi, x in enumerate((x0, x1)):
        for yi, y in enumerate((y0, y1)):
            for zi, z in enumerate((z0, z1)):
                v[xi, yi, zi] = bm.verts.new(B(x, y, z))
    sides = {
        'top': [(0, 1, 1), (1, 1, 1), (1, 1, 0), (0, 1, 0)],
        'bottom': [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)],
        'south': [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)],
        'north': [(1, 0, 0), (0, 0, 0), (0, 1, 0), (1, 1, 0)],
        'east': [(1, 0, 1), (1, 0, 0), (1, 1, 0), (1, 1, 1)],
        'west': [(0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0)],
    }
    for k, idx in sides.items():
        if faces and k not in faces:
            continue
        bm.faces.new([v[i] for i in idx])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm, mat)
    if bevel:
        mod = ob.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    return ob


def cylinder(name, base, r, h, mat, verts=12, rz=None, cap=True):
    """Upright cylinder (or ellipse if rz given) standing on a game-space point."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=verts, radius1=1, radius2=1, depth=1)
    bmesh.ops.scale(bm, vec=(r, rz or r, h), verts=bm.verts)
    bmesh.ops.translate(bm, vec=B(base[0], base[1] + h / 2, base[2]), verts=bm.verts)
    return mesh_obj(name, bm, mat)


def beam(name, a, b, thick, mat, verts=6):
    """A rod between two game-space points (posts, rails, rope)."""
    pa, pb = B(*a), B(*b)
    d = pb - pa
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=thick, radius2=thick, depth=d.length)
    rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((pa + pb) / 2) @ rot, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def dome(name, center, rx, rz, h, mat, seg=28, rings=12):
    """Half an ellipsoid standing on the ground: a fish body."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings * 2, radius=1)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context='VERTS')
    bmesh.ops.scale(bm, vec=(rx, rz, h), verts=bm.verts)
    bmesh.ops.translate(bm, vec=B(center[0], center[1], center[2]), verts=bm.verts)
    return mesh_obj(name, bm, mat)


def slab(name, outline, thick, mat, at_y):
    """A flat shape (game x/z outline) extruded vertically: fins, signs, cut-outs."""
    bm = bmesh.new()
    vs = [bm.verts.new(B(x, at_y, z)) for x, z in outline]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, thick), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, mat)


def fin(name, outline_xy, thick, mat, origin, yaw=0.0):
    """A vertical fin: outline in its own (u across, v up) plane, rotated about the vertical."""
    bm = bmesh.new()
    vs = [bm.verts.new((u, -thick / 2, v)) for u, v in outline_xy]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, thick, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = Matrix.Translation(B(*origin)) @ Matrix.Rotation(yaw, 4, 'Z')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    ob = mesh_obj(name, bm, mat)
    mod = ob.modifiers.new('Bevel', 'BEVEL')
    mod.width = thick * 0.3
    mod.segments = 2
    return ob


def _orient(facing):
    """A rotation turning local -y (the way discs and rings face) to a game direction."""
    if isinstance(facing, str):
        facing = {'south': (0, 0, 1), 'north': (0, 0, -1), 'east': (1, 0, 0), 'west': (-1, 0, 0)}[facing]
    target = B(*facing).normalized()
    return Vector((0, -1, 0)).rotation_difference(target).to_matrix().to_4x4()


def dome_normal(center, rx, rz, h, p):
    """The outward direction of a dome's surface at game point p."""
    return ((p[0] - center[0]) / rx ** 2, p[1] / h ** 2, (p[2] - center[2]) / rz ** 2)


def torus(name, center, major, minor, mat, facing='south'):
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new('tmp')
    bm.from_mesh(me_tmp)
    bpy.data.meshes.remove(me_tmp)
    seg, ring = 20, 8
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        row = []
        for j in range(ring):
            b = 2 * math.pi * j / ring
            r = major + minor * math.cos(b)
            row.append(bm.verts.new((r * math.cos(a), minor * math.sin(b), r * math.sin(a))))
        verts.append(row)
    for i in range(seg):
        for j in range(ring):
            bm.faces.new([verts[i][j], verts[(i + 1) % seg][j], verts[(i + 1) % seg][(j + 1) % ring], verts[i][(j + 1) % ring]])
    bmesh.ops.transform(bm, matrix=Matrix.Translation(B(*center)) @ _orient(facing), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, mat)


def disc(name, center, r, mat, facing='south', seg=16):
    bm = bmesh.new()
    vs = [bm.verts.new((r * math.cos(2 * math.pi * i / seg), 0, r * math.sin(2 * math.pi * i / seg))) for i in range(seg)]
    bm.faces.new(vs)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(B(*center)) @ _orient(facing), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, mat)


def lamp_light(name, at, color='#ffd98a', energy=60.0, radius=0.15):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.color = hexc(color)[:3]
    ld.energy = energy
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    ob.location = B(*at)
    collection('COL_Lights').objects.link(ob)
    return ob


def sun(name, direction, color, strength):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.color = hexc(color)[:3]
    ld.energy = strength
    ld.angle = 0.2
    ob = bpy.data.objects.new(name, ld)
    d = B(*direction).normalized()
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    collection('COL_Lights').objects.link(ob)
    return ob


# --- The room's data --------------------------------------------------------------------------
class Set:
    """Colliders and markers collected while building, written to the room's JSON."""

    def __init__(self):
        self.pieces = []
        self.doors = []
        self.entrances = {}
        self.props = []
        self.npcs = []
        self.pickups = []
        self.hints = []
        self.glows = []  # lights the game draws a halo and a wet reflection for
        self.spots = []  # painted voices and fixtures that stay part of the set: {id, box}
        self.water = []  # open water in the playable area: {y, rings} (for the tests: nothing solid on it)
        self.groups = {}  # bake group -> objects

    def solid(self, id, mn, mx, yaw=0.0, **extra):
        """A collider box in game space. Extra keys (name, account, bounce...) make it a target.
        yaw: degrees about its centre (walls only), positive turning its south face east."""
        p = {'id': id, 'min': dict(zip('xyz', mn)), 'max': dict(zip('xyz', mx))}
        if not extra.get('name'):
            p.update(name='Wall', look='none', structural=True)
        p.setdefault('look', 'none')
        p.update(extra)
        if yaw:
            assert p.get('structural'), f'{id}: only walls and floors turn; things Fish uses stay square'
            p['yaw'] = round(yaw, 3)
        self.pieces.append(p)
        return p

    def wall(self, id, a, b, thick, y0, y1, **extra):
        """A solid wall along the line a -> b (game x, z), thick across it."""
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        cx, cz = (ax + bx) / 2, (az + bz) / 2
        yaw = math.degrees(math.atan2(-(bz - az), bx - ax))  # Turns the box's x axis onto a -> b.
        return self.solid(id, (cx - ln / 2, y0, cz - thick / 2), (cx + ln / 2, y1, cz + thick / 2), yaw=yaw, **extra)

    def hull(self, id, pts, **extra):
        """A convex solid from game-space points: ramps, and terraces of any outline."""
        xs, ys, zs = zip(*pts)
        p = self.solid(id, (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs)), **extra)
        p['hull'] = [round(v, 4) for q in pts for v in q]
        return p

    def prism(self, id, area, y0, y1):
        """Solid ground over a shapely area of any shape, from y0 up to y1: cut into convex
        pieces the physics can use."""
        for i, part in enumerate(convex_parts(area)):
            pts = [(x, y, z) for x, z in part for y in (y0, y1)]
            self.hull(f'{id}-{i}', pts)

    def ramp(self, id, a, b, w, ya, yb, base=-0.4):
        """A straight ramp from a (at height ya) to b (yb), w wide."""
        (ax, az), (bx, bz) = a, b
        ln = math.hypot(bx - ax, bz - az)
        nx, nz = -(bz - az) / ln * w / 2, (bx - ax) / ln * w / 2
        pts = []
        for (x, z), y in (((ax, az), ya), ((bx, bz), yb)):
            for s in (1, -1):
                pts += [(x + nx * s, base, z + nz * s), (x + nx * s, y, z + nz * s)]
        return self.hull(id, pts)

    def door(self, mn, mx, to):
        self.doors.append({'box': {'min': dict(zip('xyz', mn)), 'max': dict(zip('xyz', mx))}, 'to': to, 'at': None})

    def entrance(self, frm, at, facing):
        self.entrances[frm] = {'at': dict(zip('xyz', at)), 'facing': dict(zip('xz', facing))}

    def prop(self, id, kind, at, **extra):
        self.props.append({'id': id, 'kind': kind, 'at': dict(zip('xyz', at)), **extra})

    def npc(self, id, at, facing, **extra):
        self.npcs.append({'id': id, 'at': dict(zip('xyz', at)), 'facing': dict(zip('xz', facing)), **extra})

    def pickup(self, id, form, at):
        self.pickups.append({'id': id, 'form': form, 'at': dict(zip('xyz', at))})

    def glow(self, at, color, r=1.0, floor=0.0, reflect=True):
        """A lit thing: the game draws a soft halo here and, on wet ground, its reflection."""
        self.glows.append({'at': dict(zip('xyz', at)), 'color': color, 'r': r, 'floor': floor, 'reflect': reflect})

    def add(self, group, *objs):
        self.groups.setdefault(group, []).extend(objs)
        return objs[0] if len(objs) == 1 else objs

    def write(self, path, **room):
        data = {**room, 'pieces': self.pieces, 'doors': self.doors, 'entrances': self.entrances, 'props': self.props,
                'npcs': self.npcs, 'pickups': self.pickups, 'hints': self.hints, 'glows': self.glows, 'spots': self.spots}
        if self.water:
            data['water'] = self.water
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            json.dump(data, f, indent=1)
        print('wrote', os.path.relpath(path, ROOT), len(self.pieces), 'colliders')


# --- Areas: shapely outlines in game x, z -------------------------------------------------------
import shapely  # noqa: E402
from shapely.geometry import LineString, MultiPoint, MultiPolygon, Point, Polygon  # noqa: E402,F401
from shapely.ops import unary_union  # noqa: E402,F401


def polys(geom):
    """The polygons in any shapely geometry."""
    if geom is None or geom.is_empty:
        return []
    if geom.geom_type == 'Polygon':
        return [geom]
    if hasattr(geom, 'geoms'):
        return [p for g in geom.geoms for p in polys(g)]
    return []


def triangles(geom):
    out = []
    for p in polys(geom):
        if p.area < 1e-5:
            continue
        for t in shapely.constrained_delaunay_triangles(p.buffer(0)).geoms:
            if t.area > 1e-7:
                out.append(list(t.exterior.coords)[:-1])
    return out


def convex_parts(geom):
    """Cut an area into few convex pieces: triangulate, then merge neighbours while the
    union stays convex."""
    parts = []
    for p in polys(geom):
        pieces = [Polygon(t) for t in triangles(p)]
        merged = True
        while merged:
            merged = False
            for i in range(len(pieces)):
                for j in range(i + 1, len(pieces)):
                    if pieces[i].distance(pieces[j]) > 1e-6:
                        continue
                    u = unary_union([pieces[i], pieces[j]])
                    if u.geom_type != 'Polygon' or u.convex_hull.area - u.area > 1e-4:
                        continue
                    pieces[i] = u.convex_hull
                    del pieces[j]
                    merged = True
                    break
                if merged:
                    break
        parts += [list(q.exterior.coords)[:-1] for q in pieces]
    return parts


def surface(name, geom, mat, y=0.0, height=None, up=True):
    """A flat surface over a shapely area (or shaped: height(x, z) gives each point's height)."""
    bm = bmesh.new()
    seen = {}

    def v(x, z):
        k = (round(x, 4), round(z, 4))
        if k not in seen:
            seen[k] = bm.verts.new(B(x, height(x, z) if height else y, z))
        return seen[k]

    for tri in triangles(geom):
        vs = [v(x, z) for x, z in tri]
        if len(set(vs)) < 3:
            continue
        try:
            f = bm.faces.new(vs)
        except ValueError:
            continue
        f.normal_update()
        if (f.normal.z < 0) == up:
            f.normal_flip()
    return mesh_obj(name, bm, mat)


def sides(name, geom, y0, y1, mat, outward=True):
    """Upright faces round an area's edges (its outline and any holes), from y0 to y1 (numbers,
    or functions of x, z), facing out of it."""
    bm = bmesh.new()
    ya = y0 if callable(y0) else (lambda x, z: y0)
    yb = y1 if callable(y1) else (lambda x, z: y1)
    for p in polys(geom):
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.coords)[:-1]
            for (ax, az), (bx, bz) in zip(pts, pts[1:] + pts[:1]):
                if math.hypot(bx - ax, bz - az) < 1e-4:
                    continue
                # Which way is out: step off the edge's middle and see if that's still inside.
                mx, mz = (ax + bx) / 2, (az + bz) / 2
                nx, nz = -(bz - az), (bx - ax)
                ln = math.hypot(nx, nz)
                nx, nz = nx / ln, nz / ln
                if p.contains(Point(mx + nx * 0.01, mz + nz * 0.01)) == outward:
                    nx, nz = -nx, -nz
                quad_pts = [(ax, ya(ax, az), az), (bx, ya(bx, bz), bz), (bx, yb(bx, bz), bz), (ax, yb(ax, az), az)]
                if quad_pts[3][1] - quad_pts[0][1] < 1e-4 and quad_pts[2][1] - quad_pts[1][1] < 1e-4:
                    continue
                f = bm.faces.new([bm.verts.new(B(*q)) for q in quad_pts])
                f.normal_update()
                want = Vector((nx, -nz, 0))
                if f.normal.dot(want) < 0:
                    f.normal_flip()
    return mesh_obj(name, bm, mat)


# --- Baking and export --------------------------------------------------------------------------
def join(name, objs, prepare=None):
    """Apply modifiers and merge objects into one mesh, keeping material slots."""
    for ob in objs:
        if ob.modifiers:
            bpy.context.view_layer.objects.active = ob
            for m in list(ob.modifiers):
                bpy.ops.object.modifier_apply(modifier=m.name)
        if prepare:
            prepare(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    return ob


def bake(name, objs, size, out_dir, samples=64, margin=0.004, finish=None, prepare=None):
    """Merge a group, give it its own UVs, bake light and colour into one image, and swap in
    a single material that shows it. Returns the merged object."""
    ob = join(f'SM_{name}', objs, prepare)
    me = ob.data
    if prepare is None:
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap')
    me.uv_layers.active = me.uv_layers['UVMap']
    me.uv_layers.active.active_render = True
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=1.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    img = bpy.data.images.new(f'T_{name}_BC', size, size)
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        for n in [n for n in nt.nodes if n.name == 'BAKE_TARGET']:
            nt.nodes.remove(n)
        t = nt.nodes.new('ShaderNodeTexImage')
        t.name = 'BAKE_TARGET'
        t.image = img
        nt.nodes.active = t
    bpy.context.scene.cycles.samples = samples
    bpy.ops.object.bake(type='COMBINED', margin=6, use_clear=True)
    os.makedirs(out_dir, exist_ok=True)
    img.filepath_raw = os.path.join(out_dir, f'T_{name}_BC.png')
    img.file_format = 'PNG'
    img.save()

    if finish:
        return finish(ob, img)

    baked = bpy.data.materials.new(f'MAT_Baked_{name}')
    baked.use_nodes = True
    nt = baked.node_tree
    bsdf = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    me.materials.clear()
    me.materials.append(baked)
    for poly in me.polygons:
        poly.material_index = 0
    print(f'baked {name}: {len(me.polygons)} faces, {size}px')
    return ob


def export_shell(objs, path):
    """A group joined into one plain mesh and written out as it stands in game space, for Meshy to
    paint. Its bounds are printed so the painted copy can be put back exactly where it was."""
    objs = [o for o in objs if o.data.polygons]
    ob = join('Shell', objs)
    ob.data.materials.clear()
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=True, export_materials='NONE')
    print('shell', path, len(ob.data.polygons), 'faces')


def export_glb(path, objs, quality=82, surface_data=False):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format='JPEG',
        export_jpeg_quality=quality,
        export_materials='EXPORT',
        export_normals=surface_data,
        export_extras=surface_data,
        export_tangents=False,
    )
    print('exported', os.path.relpath(path, ROOT), f'{os.path.getsize(path) / 1e6:.1f} MB')


def save_blend(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


def preview(path, target, distance=19.0, pitch_deg=34.0, fov_deg=30.0, size=(816, 624), samples=24):
    """Render from the game's camera, for comparing against the concepts."""
    sc = bpy.context.scene
    cam_data = bpy.data.cameras.new('CAM_Game')
    cam_data.angle_y = math.radians(fov_deg)
    cam_data.sensor_fit = 'VERTICAL'
    cam = bpy.data.objects.new('CAM_Game', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    p = math.radians(pitch_deg)
    eye = (target[0], target[1] + math.sin(p) * distance, target[2] + math.cos(p) * distance)
    cam.location = B(*eye)
    cam.rotation_euler = (B(*target) - B(*eye)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def blob(name, center, radii, mat, pitch=0.0, yaw=0.0, seg=16, rings=10):
    """An ellipsoid: bodies, heads, eyes. pitch tips it forward (toward +z) in degrees."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1)
    bmesh.ops.scale(bm, vec=(radii[0], radii[2], radii[1]), verts=bm.verts)
    m = Matrix.Translation(B(*center)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Rotation(math.radians(pitch), 4, 'X')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def cone(name, base, tip, r, mat, verts=6):
    """A small cone from base point to tip: teeth, spikes."""
    pa, pb = B(*base), B(*tip)
    d = pb - pa
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=0.0, depth=d.length)
    rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((pa + pb) / 2) @ rot, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def recenter(ob, x, z):
    """Move a finished mesh so the game point (x, 0, z) becomes its origin."""
    ob.data.transform(Matrix.Translation(-B(x, 0, z)))
