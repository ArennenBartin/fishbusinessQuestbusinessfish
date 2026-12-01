"""Map the Crossing's pencil drawings onto Fishland's interior sets and bake the original lights."""
from math import atan2, pi
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector

import fbqlib as L
import hotel_pencil

ART = Path(__file__).parent / 'textures' / 'crossing'
# The Moon Tower's own surfaces: MoonTower's printing plates (moquette, flagstones, joinery,
# enamel), each slot inked in its palette. towerkit.py fills this in: slot -> (plate, colours,
# repeat in metres, strength).
TOWER = {}

# Wall covering, floorboards, and the resident's rug, in shadow / midtone / pencil highlight.
ROOMS = {
    'home':   (('pink-shell', '271725 85405b cd8b8a'), ('planks', '493830 815f49 ab8569'), ('awning', '163039 366775 74958d')),
    'house1': (('umber-scales', '1c2031 495e80 b59c80'), ('planks', '46372d 785d47 a18767'), ('weave', '311c26 8c4650 d5a574')),
    'house2': (('scales', '132c34 457b7c a1b9a0'), ('planks', '36413f 64746e 9c9c82'), ('reed', '20353d 578783 c9c6a4')),
    'house3': (('bogwood', '292632 747182 b7a5a0'), ('planks', '443d3c 776d65 9d9081'), ('weave', '37313c 827889 b3a8a4')),
    'house4': (('weave', '302430 8b5169 d4a273'), ('planks', '413139 795e55 a18776'), ('awning', '223134 688a82 d4ab70')),
    'house5': (('whorls', '172332 3c516e 9293ab'), ('heartwood', '302e3b 625969 948773'), ('scales', '20273e 5b667e c6a168')),
    'house6': (('pink-shell', '231b29 6c425d ac8294'), ('planks', '413436 745952 9a7b68'), ('whorls', '272139 6b537b a28ba8')),
    'house7': (('reed', '2c261b 7e704f c3ab78'), ('planks', '44362a 755a40 9e805e'), ('weave', '33211e 805141 c29a67')),
    'house8': (('awning', '182b26 4b7459 a5a766'), ('planks', '36362b 67654f 979074'), ('fern', '2a351d 607846 bcaa62')),
}
# Width and height in game metres. Wood's long axis follows the beam; rugs use their entire face.
SURFACES = {
    'screen': (1, 1), 'wall': (3.2, 2.7), 'floor': (2.35, 1.62), 'rug': (1, 1), 'panel': (1.5, 1.2),
    'wood': (0.72, 1.32), 'cloth': (0.83, 0.87), 'trim': (0.6, 0.74), 'metal': (0.85, 0.94),
    'paper': (0.68, 0.68), 'plant': (0.6, 0.68), 'stone': (1.9, 1.65),
    'tile': (1.85, 1.6), 'mural': (7.6, 2.8), 'water': (4.9, 2.6), 'glow': (0.48, 0.56),
}

LANDMARKS = {
    'floor_checker': ('tile', 'quay', None, 0.78),
    'swirl_wall': ('mural', 'frieze', None, 0.75),
    'ground_wet': ('tile', 'slate', '171a24 423b48 8d756f', 0.76),
    'wall_riveted': ('wall', 'patina', '1b1721 38303b 74504b', 0.92),
    'elevator_door': ('metal', 'patina', '25222a 645856 b19479', 0.93),
    'cave_rock': ('stone', 'shale', '221c28 5c4052 967475', 0.87),
}

BUSINESS_ROOMS = {'hallway', 'officelobby', 'office', 'records', 'accounts', 'supply'}
# Surface projection and painted stock. Keep signs, paintings and whiteboard marks in their
# authored colours. The phosphor screen uses a small world-scale repeat even on turned CRTs.
BUSINESS = {
    'swirl_dark': ('wall', 'flame'),
    'floor_brick': ('tile', 'brick'), 't_office_wall': ('wall', 'panel'),
    't_carpet_red': ('tower:carpet_red', 'carpet'), 't_carpet_yellow': ('tower:carpet_yellow', 'herringbone'),
    't_desk_yellow': ('tower:desk_yellow', 'laminate'), 't_wood_dark': ('wood', 'walnut'),
    't_wood_red': ('wood', 'walnut'), 't_plastic_pink': ('tower:plastic_pink', 'plastic'),
    't_chair_red': ('tower:chair_red', 'vinyl'), 't_jade_enamel': ('tower:jade_enamel', 'enamel'),
    't_door_paint': ('panel', 'enamel'), 't_porcelain': ('tower:porcelain', 'putty'),
    't_monitor_beige': ('tower:monitor_beige', 'putty'), 't_mat_cyan': ('tower:mat_cyan', 'mat'),
    't_steel': ('metal', 'steel'), 't_paper': ('paper', 'paper'), 'emissive_t_screen': ('trim', 'phosphor'),
}


# Drawn values for materials which carry a room's architecture. Small objects retain the painted
# colour of the individual prop (especially books, garments, labels and the coloured lights).
def treatment(room, material):
    name = material.name.lower().removeprefix('mat_')
    if room in BUSINESS_ROOMS:
        stock = BUSINESS.get(name.split('.')[0])
        if stock:
            kind, plate = stock
            return kind, 'tower/business/' + plate, 'albedo', 1.0
    hotel = hotel_pencil.treatment(room, name)
    if hotel:
        return hotel
    if name.startswith('t_') and name.split('.')[0][2:] in TOWER:
        slot = name.split('.')[0][2:]
        plate, colors, _, strength = TOWER[slot]
        return (f'tower:{slot}', f'tower/{plate}', colors, strength)
    if name.startswith('plaster_') and name != 'plaster_pale':
        return ('wall', *ROOMS[room][0], 0.85)
    if name.startswith('wood_floor'):
        return ('floor', *ROOMS[room][1], 0.93)
    if name.startswith('cloth_rug'):
        return ('rug', *ROOMS[room][2], 0.98)
    if name.startswith('wood_wainscot'):
        return ('panel', 'bogwood', None, 0.9)
    if name in LANDMARKS:
        return LANDMARKS[name]
    if 'water' in name or 'pool' in name:
        return ('water', 'current', None, 0.95)
    if any(token in name for token in ('emissive', 'salt', 'mirror', 'glass')):
        return ('glow', 'whorls' if any(s in name for s in ('moon', 'eye', 'mirror', 'screen')) else 'amber', None, 0.7)
    if name == 'painting':
        return ('rug', 'frieze', None, 0.72)
    if any(s in name for s in ('paper', 'cardboard', 'file_', 'book', 'sketch', 'tape', 'ink', 'cork')):
        return ('paper', 'reed' if name == 'cork' else 'weave', None, 0.38)
    if any(s in name for s in ('cloth', 'doormat', 'hat', 'wicker', 'rope', 'stitch', 'briefcase')):
        return ('cloth', 'reed' if any(s in name for s in ('rope', 'wicker', 'doormat', 'dust', 'sheet', 'towel')) else 'weave', None, 0.8)
    if 'wood' in name or 'root' in name or name == 'painting_frame':
        return ('wood', 'bogwood' if any(s in name for s in ('dark', 'root')) else 'heartwood', None, 0.88)
    if any(s in name for s in ('metal', 'iron', 'brass', 'chrome', 'copper', 'pipe', 'tin', 'frame', 'fridge', 'plastic')):
        return ('metal', 'patina', None, 0.78)
    if any(s in name for s in ('leaf', 'flower', 'soil', 'kerb')):
        return ('plant', 'fern', None, 0.83)
    if any(s in name for s in ('rock', 'stone', 'tower', 'plaster')):
        return ('stone', 'shale', None, 0.72)
    return ('trim', 'umber-scales', None, 0.65)


# Read pencil pressure in the source drawing's encoded values. A metal etching and a dark
# water tile have very different midpoints; use each one's own ink and bare-paper values.
_levels = {}


def install(room, groups):
    mats = {slot.material for objects in groups.values() for ob in objects for slot in ob.material_slots}
    for mat in mats:
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        if mat.get('ink') == 'meshy':
            # A Meshy model (fbqkit.meshy_prop): its own paint, on its own UVs, into the bake.
            mat['drawing_surface'] = 'meshy'
            uv = nt.nodes.new('ShaderNodeUVMap')
            uv.uv_map = 'Pigment'
            tex = nt.nodes.new('ShaderNodeTexImage')
            tex.image = bpy.data.images[mat['meshy_image']]
            nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
            nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
            # As the business floors' own plates, the paint glows a little in the dim, red light;
            # a light (a chandelier) glows by its own amount wherever it hangs.
            glow = mat.get('meshy_glow') or (.21 if room in BUSINESS_ROOMS else 0)
            if glow:
                nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
                bsdf.inputs['Emission Strength'].default_value = glow
            continue
        kind, tile, colors, strength = treatment(room, mat)
        mat['drawing_surface'] = kind
        albedo = colors == 'albedo'  # A painted texture (MoonTower's guest rooms): its own colours.
        path = ART.parent / (tile + ('.jpg' if albedo else '.png')) if tile.startswith('tower/') else ART / (tile + '.jpg')
        image = bpy.data.images.load(str(path), check_existing=True)
        image.colorspace_settings.name = 'sRGB' if albedo else 'Non-Color'
        if not albedo and tile not in _levels:
            pixels = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
            image.pixels.foreach_get(pixels)
            value = pixels.reshape(-1, 4)[:, :3] @ np.array([.2126, .7152, .0722], dtype=np.float32)
            _levels[tile] = np.quantile(value, [.04, .56, .995])
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'Drawing'
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        repeat = kind == 'floor' or kind.startswith('tower:')
        tex.extension = 'REPEAT' if repeat else 'MIRROR'
        coordinates = uv.outputs['UV']
        if kind == 'floor':
            # Offset each run of boards. Paired mirror knots read as large staring eyes.
            components = nt.nodes.new('ShaderNodeSeparateXYZ')
            nt.links.new(coordinates, components.inputs[0])
            row = nt.nodes.new('ShaderNodeMath')
            row.operation = 'FLOOR'
            nt.links.new(components.outputs['Y'], row.inputs[0])
            stagger = nt.nodes.new('ShaderNodeVectorMath')
            stagger.operation = 'MULTIPLY_ADD'
            nt.links.new(row.outputs[0], stagger.inputs[0])
            stagger.inputs[1].default_value = (.381, 0, 0)
            nt.links.new(coordinates, stagger.inputs[2])
            coordinates = stagger.outputs[0]
        nt.links.new(coordinates, tex.inputs['Vector'])
        if albedo:
            mix = nt.nodes.new('ShaderNodeMixRGB')
            mix.blend_type = 'MIX'
            mix.inputs[0].default_value = strength
            mix.inputs[1].default_value = bsdf.inputs['Base Color'].default_value
            pigment = tex.outputs['Color']
            if tile == 'tower/business/plastic':
                pink = nt.nodes.new('ShaderNodeHueSaturation')
                pink.inputs['Hue'].default_value = .44
                pink.inputs['Saturation'].default_value = 1.35
                nt.links.new(pigment, pink.inputs['Color'])
                pigment = pink.outputs[0]
            nt.links.new(pigment, mix.inputs[2])
            nt.links.new(mix.outputs[0], bsdf.inputs['Base Color'])
            if tile.startswith(('tower/blacklight/', 'tower/business/')):
                # Let the coloured inks fluoresce slightly in the baked shadows.
                nt.links.new(mix.outputs[0], bsdf.inputs['Emission Color'])
                bsdf.inputs['Emission Strength'].default_value = 1.15 if kind == 'screen' or tile.endswith('/phosphor') else .21
            continue
        value = nt.nodes.new('ShaderNodeRGBToBW')
        nt.links.new(tex.outputs['Color'], value.inputs[0])
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        nt.links.new(value.outputs[0], ramp.inputs[0])
        stops = ramp.color_ramp.elements
        low, mid, high = _levels[tile]
        stops[0].position, stops[1].position = low, high
        stops.new(mid)
        if colors:
            shades = [L.hexc(c) for c in colors.split()]
        else:
            shades = [(v, v, v, 1) for v in (0.19, 0.72, 1.75)]
        for stop, shade in zip(stops, shades):
            stop.color = shade

        def overlay(socket, amount, blend):
            mix = nt.nodes.new('ShaderNodeMixRGB')
            mix.blend_type = blend
            mix.inputs[0].default_value = amount
            if socket.is_linked:
                nt.links.new(socket.links[0].from_socket, mix.inputs[1])
            else:
                mix.inputs[1].default_value = socket.default_value
            nt.links.new(ramp.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], socket)

        overlay(bsdf.inputs['Base Color'], strength, 'MIX' if colors else 'MULTIPLY')
        emission = bsdf.inputs['Emission Strength']
        if emission.is_linked or emission.default_value > 0:
            overlay(bsdf.inputs['Emission Color'], strength * 0.83, 'MULTIPLY')


def mapping(ob):
    mesh = ob.data
    if ob.get('meshy'):
        # Keeps its paint's UVs ('Pigment'); the bake gets fresh ones, and Drawing is unused.
        for name in ('UVMap', 'Drawing'):
            if name not in mesh.uv_layers:
                mesh.uv_layers.new(name=name)
        mesh.uv_layers.active = mesh.uv_layers['UVMap']
        return
    shell = mesh.uv_layers.get('ShellMetres')
    shell_uv = [corner.uv.copy() for corner in shell.data] if shell else None
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    atlas = mesh.uv_layers.new(name='UVMap')
    drawing = mesh.uv_layers.new(name='Drawing')
    points = [ob.matrix_world @ v.co for v in mesh.vertices]
    lo = Vector(min(p[k] for p in points) for k in range(3))
    hi = Vector(max(p[k] for p in points) for k in range(3))
    size = hi - lo
    center = (hi + lo) * 0.5
    normal_matrix = ob.matrix_world.to_3x3()
    # The woodcuts have vertical grain. Follow the actual slant of chair legs, telescope
    # tripods, rails and roots instead of painting the same projected stripes on all of them.
    grain = None
    if any(m['drawing_surface'] == 'wood' for m in mesh.materials):
        _, axes = np.linalg.eigh(np.cov(np.array(points).T))
        grain = Vector(axes[:, -1])
    curved = any(k in ob.name.lower() for k in ('bath', 'tub', 'pot', 'basket', 'saltjar', 'bucket'))
    if any(m['drawing_surface'] == 'screen' for m in mesh.materials):
        screen = [points[v] for f in mesh.polygons if mesh.materials[f.material_index]['drawing_surface'] == 'screen'
                  for v in f.vertices]
        if screen:
            x0, x1 = min(p.x for p in screen), max(p.x for p in screen)
            z0, z1 = min(p.z for p in screen), max(p.z for p in screen)
    for face in mesh.polygons:
        kind = mesh.materials[face.material_index]['drawing_surface']
        w, h = SURFACES[kind] if kind in SURFACES else (TOWER[kind[6:]][2],) * 2
        normal = (normal_matrix @ face.normal).normalized()
        top = abs(normal.z) >= max(abs(normal.x), abs(normal.y))
        pts = [points[mesh.loops[i].vertex_index] for i in face.loop_indices]
        if kind == 'screen':
            coords = [((p.x - x0) / (x1 - x0), (p.z - z0) / (z1 - z0)) for p in pts]
        elif shell_uv:
            coords = [(shell_uv[i].x / w, shell_uv[i].y / h) for i in face.loop_indices]
        elif curved and not top:
            turns = [
                atan2((p.y - center.y) / max(size.y, .001), (p.x - center.x) / max(size.x, .001)) / (2 * pi) % 1
                for p in pts
            ]
            seam = max(turns) - min(turns) > .5
            repeats = max(1, round(pi * (size.x + size.y) / (2 * w)))
            coords = [((t + (seam and t < .5)) * repeats, (p.z - lo.z) / h) for p, t in zip(pts, turns)]
        elif kind == 'wood' and abs(grain.dot(normal)) < .92:
            across = normal.cross(grain).normalized()
            coords = [((p - center).dot(across) / w, (p - center).dot(grain) / h) for p in pts]
        else:
            a, b = (0, 1) if top else ((0, 2) if abs(normal.y) > abs(normal.x) else (1, 2))
            if kind == 'rug':
                coords = [((p[a] - lo[a]) / max(size[a], .001), (p[b] - lo[b]) / max(size[b], .001)) for p in pts]
            else:
                coords = [(p[a] / w, p[b] / h) for p in pts]
        for i, coords_i in zip(face.loop_indices, coords):
            drawing.data[i].uv = coords_i
    # Joining keeps only the UV layers the group's first object has: give everything a (blank)
    # Pigment layer, so a Meshy model's paint (see above) survives the join.
    mesh.uv_layers.new(name='Pigment')
    mesh.uv_layers.active = atlas
    atlas.active_render = True


def split_props(ob, origins):
    """Split the shared prop atlas back into individual game meshes, with floor-centred origins."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    props = []
    for name, at in origins.items():
        copy = bm.copy()
        group = ob.vertex_groups[name].index
        weights = copy.verts.layers.deform.active
        bmesh.ops.delete(copy, geom=[v for v in copy.verts if group not in v[weights]], context='VERTS')
        bmesh.ops.translate(copy, vec=-L.B(*at), verts=copy.verts)
        prop = L.mesh_obj(name, copy, ob.data.materials[0])
        prop.location = L.B(*at)
        props.append(prop)
    bm.free()
    bpy.data.objects.remove(ob, do_unlink=True)
    return props


def render_set(key, groups, sizes, out, target, distance, preview=False, fast=False, prop_origins=None, painted_props=(), fixtures=()):
    install(key, groups)
    if preview:
        for objects in groups.values():
            for ob in objects:
                mapping(ob)
        L.preview(str(Path(out) / f'{key}-preview.png'), target, distance=distance)
        return
    baked = []
    movable = groups.get('movable', [])
    for ob in (*movable, *painted_props):
        ob.hide_render = True  # Loose props shouldn't leave painted shadows behind.
    for group, objects in groups.items():
        if group == 'movable':
            for ob in objects:
                ob.hide_render = False
        size = sizes[group] // 4 if fast else min(sizes[group], 1536)
        ob = L.bake(f'{key.title()}_{group.title()}', objects, size, out, samples=3 if fast else 12, prepare=mapping)
        ob.data.uv_layers.remove(ob.data.uv_layers['Drawing'])
        if 'Pigment' in ob.data.uv_layers:  # Only the bake's own UVs go into the set.
            ob.data.uv_layers.remove(ob.data.uv_layers['Pigment'])
        if group == 'movable':
            baked.extend(split_props(ob, prop_origins))
        else:
            baked.append(ob)
    # These loose models carry their own painted UVs and vertex normals.
    for ob in painted_props:
        ob.hide_render = False
    L.export_glb(str(Path(L.ROOT) / 'public' / 'sets' / (key + '.glb')), [*baked, *fixtures, *painted_props],
                 quality=87, surface_data=bool(painted_props or fixtures))
    L.save_blend(str(Path(out) / (key + '.blend')))
