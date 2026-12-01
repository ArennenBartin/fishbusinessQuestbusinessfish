"""Object-fitted drawings for Fishland's back lane, canal path, and tower approach."""
from functools import partial
from pathlib import Path

import crossing_materials as ink
import fbqlib as L

# The mural, floor checks and path markings keep their original painted designs in
# the bake. The image UVs add a second, finer scale of pencil and stone wear.
PAPER = {
    **ink.PAPER,
    'blocks': ('brick', 2.0, 1.3, '#e0d6de', 0),
    'stone': ('shale', 1.8, 1.6, '#e0cdb7', 0),
    'mural': ('brick', 2.9, 1.55, '#f6efe0', 0),
    'painting': ('frieze', 0.76, 0.66, '#ffe6c4', 0),
    'checks': ('slate', 1.35, 1.25, '#eee3df', 0),
    'path': ('slate', 2.8, 2.15, '#dfce99', 0),
    'dash': ('shale', 0.82, 0.24, '#c4dfae', 0.5),
    'rockface': ('shale', 2.4, 1.05, '#e8c2c1', 0),
    'heath': ('umber-scales', 4.2, 2.65, '#c4b9b5', 0),
    'rushes': ('fern', 0.92, 1.12, '#ebe2c0', 0),
    'pale_stone': ('coping', 1.55, 1.3, '#ded3be', 0),
    'carving': ('shale', 1.1, 0.92, '#ead8cd', 0),
    'face_pool': ('whorls', 0.82, 0.74, '#b5c9c6', 0),
    'lobby_wall': ('pink-shell', 2.8, 3.4, '#dfb6ae', 0),
    'lobby_in': ('bogwood', 1.95, 2.95, '#c6bcb5', 0),
    'lift': ('patina', 0.78, 2.25, '#ded5c3', 0),
    'frame': ('pink-shell', 1.2, 2.15, '#eec8b3', 0),
    'tower': ('brick', 4.8, 2.6, '#bebbbf', 0),
}

# sRGB shadow, midtone and pencil highlight. Near-white washes let the existing
# polychrome mural and checkered floor show through their paper tooth.
COMMON = {
    'stone': (0x25222c, 0x504650, 0x88756f),
    'mural': (0x423e47, 0x998a88, 0xc8b39c),
    'painting': (0x7d8294, 0xd4b6c8, 0xffeba4),
    'checks': (0x958b93, 0xc1b3ab, 0xe8d8bf),
    'dash': (0x333627, 0x505a3c, 0x818964),
    'rockface': (0x211922, 0x51333c, 0x8b6664),
    'heath': (0x15131b, 0x39212c, 0x66464b),
    'rushes': (0x21211d, 0x4c4f38, 0x877858),
    'pale_stone': (0x3f3942, 0x766d73, 0xb4a59c),
    'carving': (0x342932, 0x67545d, 0x9d887f),
    'face_pool': (0x06070d, 0x111822, 0x263640),
    'lobby_wall': (0x22121f, 0x5b2944, 0x9b4b65),
    'lobby_in': (0x111018, 0x2d2531, 0x514353),
    'lift': (0x22222d, 0x56535d, 0x98928d),
    'frame': (0x341829, 0x853759, 0xc76a75),
    'tower': (0x110e1a, 0x2b2332, 0x544053),
}
STREETS = {
    'fishland': {
        'blue': (0x0b101e, 0x20344e, 0x4c6b81),
        'pink': (0x271323, 0x74354d, 0xb8686d),
        'wet': (0x232334, 0x4e4854, 0x847270),
        'yard': (0x14121d, 0x2c2938, 0x504453),
        'kerb': (0x2c3024, 0x515743, 0x878863),
        'blocks': (0x251e2b, 0x4b4050, 0x84696a),
        'cloth_pink': (0x3c1927, 0x99415e, 0xd78b91),
        'cloth_violet': (0x271d30, 0x604457, 0x9e7d92),
    },
    'fishland3': {
        'heath': (0x1b1918, 0x3a322b, 0x645342),
        'rockface': (0x201b1b, 0x4b3d36, 0x827063),
        'path': (0x393a29, 0x706d4e, 0xb0a675),
        'mural': (0x35343b, 0x766d69, 0xa29789),
        'kerb': (0x2a2c26, 0x575647, 0x867e66),
        'blocks': (0x1e1b26, 0x433746, 0x75616b),
        'water': (0x050914, 0x142236, 0x3c536a),
        'blue': (0x0c1722, 0x224356, 0x608290),
    },
    'fishland4': {
        'wet': (0x14131c, 0x312d3a, 0x64525c),
        'path': (0x403a2a, 0x75704c, 0xad9f6f),
        'blocks': (0x201a29, 0x443746, 0x7f6168),
        'water': (0x090914, 0x201b30, 0x4c4a60),
        'stone_light': (0x332b32, 0x605255, 0x9b8077),
    },
}
FINISH = {'path': 'wet', 'checks': 'wet', 'lift': 'metal', 'face_pool': 'dry'}


# The low, weathered bedding on the terraces continues into their exposed edges.
STRETCH_PAPER = {**PAPER, 'heath': ('shale', *PAPER['heath'][1:])}


def unwrap_last_stretch(ob):
    ink.unwrap(ob, paper=STRETCH_PAPER)
    mesh = ob.data
    role = mesh.materials[0]['ink']
    if role == 'meshy':
        return  # The eyes and mouth are painted onto authored UV islands.
    pigment = mesh.uv_layers['Pigment']
    points = [ob.matrix_world @ v.co for v in mesh.vertices]
    origin = points[0]
    # Steady offsets across each prop keep the grain attached to its fitted UVs.
    phase = ((origin.x * 0.237 + origin.y * 0.113) % 1,
             (origin.y * 0.317 - origin.z * 0.193) % 1)
    for poly in mesh.polygons:
        for index in poly.loop_indices:
            x, y, h = points[mesh.loops[index].vertex_index]
            u, v = pigment.data[index].uv
            if role == 'heath':
                uv = ((x + 0.27*y) / 7.2 + 0.23*h, (y - 0.18*x) / 3.8)
            elif role in ('rockface', 'mural', 'blocks'):
                # Front-to-back returns on the jagged banks share the same strata.
                uv = ((x - 0.62*y) / (5.6 if role == 'rockface' else 3.2), h / 1.45 + 0.11)
            elif role in ('path', 'water', 'yard'):
                width, depth = {'path': (4.6, 2.7), 'water': (9.4, 3.8), 'yard': (4.1, 3.7)}[role]
                uv = ((x + 0.14*y) / width, (y - 0.08*x) / depth)
            elif ob.name.startswith('SM_Env_Bridge_'):
                uv = ((y + 0.2) / 1.8, x / 2.7)
            elif role == 'carving':
                # A single frontal rubbing over the face, curving around its cheeks.
                uv = ((x - 15.6 + 0.18*(y + 10.6)) / 4.2 + 0.5, h / 3.25 + 0.08)
            elif role.startswith('cloth_'):
                uv = (u * 0.84 + 0.08, v * 0.88 + 0.06)
            else:
                uv = (u + phase[0], v + phase[1])
            pigment.data[index].uv = uv


class StreetMaterials:
    def __init__(self, kit, scene, preview):
        self.scene = scene
        self.preview = preview
        self.paper = STRETCH_PAPER if scene == 'fishland3' else PAPER
        self.washes = {**COMMON, **STREETS[scene]}
        kit.m.update({role: self.material(role) for role in ink.PAPER if role != 'swirl'})
        kit.m['swirl'] = self.material('mural', kit.m['swirl'])
        world = L.bpy.context.scene.world.node_tree.nodes['Background']
        world.inputs['Color'].default_value = L.hexc('#716879' if scene == 'fishland' else '#646477')

    def material(self, role, painted=None):
        mat = painted or ink.lighting_material(role, preview=self.preview, paper=self.paper)
        mat['ink'] = role
        if role in self.washes:
            mat['ink_wash'] = list(self.washes[role])
        if role in FINISH:
            mat['ink_finish'] = FINISH[role]
        return mat

    def export(self, groups, out, fast=False):
        sizes = {'houses': 1536, 'dressing': 1536, 'ground': 1024, 'beyond': 1024, 'water': 512}
        prepare = unwrap_last_stretch if self.scene == 'fishland3' else partial(ink.unwrap, paper=PAPER)
        meshes = []
        for name, objects in groups.items():
            # Clipping a river bank to the playable rectangle can leave an empty boundary.
            objects = [obj for obj in objects if obj.data.polygons]
            size = sizes[name] // 4 if fast else sizes[name]
            meshes.append(L.bake(self.scene.title() + '_' + name.title(), objects, size, out,
                                 samples=8 if fast else 24, prepare=prepare,
                                 finish=partial(ink.finish, paper=self.paper, wrap="REPEAT")))
        L.export_glb(str(Path(L.ROOT) / 'public' / 'sets' / (self.scene + '.glb')), meshes, surface_data=True)
        L.save_blend(str(Path(out) / (self.scene + '.blend')))
