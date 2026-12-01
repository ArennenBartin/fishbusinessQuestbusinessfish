"""Compare where Fish can stand with what is drawn, in every room.

  node tools/audit/solid.ts                                   (the physics side)
  python tools/audit/drawn.py [room ...]                      (needs bpy, like tools/blender)

For each room, casts rays down onto its baked set on the same 25 cm grid solid.ts used, keeping
every upward-facing surface, then lists the places where the two disagree, grouped into patches:

  SOLID-NOTHING-DRAWN  a solid top with no drawn surface near its height: standing on air
  DRAWN-NOT-SOLID      the highest drawn surface has nothing solid at its height: walking
                       through something, or sinking into it

Water is left out (Fish wades), and so are tops too high to reach, tops with less than a metre
over them (nobody stands there), the room's invisible edges, and floor he can't walk to from a
door (outside a room's walls). Some patches are fine on purpose: a canal's bed under its water,
the water in a bath, leaves and washing you brush through, rails over a pool's rim. The rest are
bugs.

What was drawn under each point is kept in tools/blender/out/audit-drawn.json, next to
audit-solid.json, for looking closer without casting again.
"""
import collections
import json
import os
import sys

import bpy  # noqa: F401  (makes bmesh and mathutils importable)
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools', 'blender', 'out')
S = 0.25
REACH = 3.4  # Higher than Fish can get to from anything in the commute.

solid = json.load(open(os.path.join(OUT, 'audit-solid.json')))
which = [a for a in sys.argv[1:] if not a.startswith('-')] or list(solid)


def drawn(model, cells, top=15.0):
    """Every upward-facing drawn surface under each grid point: [[height, mesh], ...]."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', model))
    bm = bmesh.new()
    names = []
    for ob in bpy.context.scene.objects:
        # Loose prop meshes ride on dynamic bodies, which solid.ts doesn't sample.
        if ob.type != 'MESH' or ob.name.startswith('Prop_'):
            continue
        me = ob.data.copy()
        me.transform(ob.matrix_world)
        part = bmesh.new()
        part.from_mesh(me)
        for f in part.faces:
            f.material_index = len(names)
        names.append(ob.name)
        tmp = bpy.data.meshes.new('part')
        part.to_mesh(tmp)
        part.free()
        bm.from_mesh(tmp)
    bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    out = []
    for x, z, *_ in cells:
        hits, o = [], Vector((x, -z, top))
        for _ in range(48):
            loc, n, i, _ = tree.ray_cast(o, Vector((0, 0, -1)), 40)
            if loc is None:
                break
            if n.z > 0.3:
                hits.append((round(loc.z, 3), names[bm.faces[i].material_index]))
            o = loc + Vector((0, 0, -0.002))
        out.append(hits)
    return out


def patches(points):
    left, out = set(points), []
    while left:
        stack, comp = [left.pop()], []
        while stack:
            c = stack.pop()
            comp.append(c)
            for dx, dz in ((S, 0), (-S, 0), (0, S), (0, -S)):
                n = (round(c[0] + dx, 3), round(c[1] + dz, 3))
                if n in left:
                    left.remove(n)
                    stack.append(n)
        out.append(comp)
    return out


try:
    dump = json.load(open(os.path.join(OUT, 'audit-drawn.json')))
except (OSError, ValueError):
    dump = {}
for key in which:
    r = solid[key]
    seen = drawn(r['model'], r['cells'], r.get('top', 15.0))
    dump[key] = seen
    with open(os.path.join(OUT, 'audit-drawn.json'), 'w') as f:
        json.dump(dump, f)
    reach = r.get('reach', REACH)
    air, through = collections.defaultdict(list), collections.defaultdict(list)
    for (x, z, tops, walk), hits in zip(r['cells'], seen):
        heights = [h for h, n in hits if 'Water' not in n]
        floor = min((y for y, pid, _ in tops if not pid.startswith(('edge', 'wall-s'))), default=None)
        for y, pid, room in tops:
            # Not the room's edges, nor tops too high to reach, too low under something to stand
            # on, or floor nobody can walk to (outside its walls).
            if pid.startswith(('edge', 'wall-s')) or y > reach or room < 1.0 or (not walk and y == floor):
                continue
            if not any(y - 0.25 <= h <= y + 0.3 for h in heights):
                air[pid.rstrip('0123456789-')].append((x, z))
        if heights and heights[0] <= reach:
            top = heights[0]
            ys = [y for y, pid, _ in tops if not pid.startswith(('edge', 'wall-s'))]
            outside = not ys and not walk  # past the room's walls, where nobody can get
            if not outside and not any(top - 0.3 <= y <= top + 0.25 for y in ys) and (not ys or max(ys) < top - 0.3):
                through[f'drawn at {round(top * 2) / 2:g}'].append((x, z))
    found = []
    for kind, groups, least in (('SOLID-NOTHING-DRAWN', air, 3), ('DRAWN-NOT-SOLID', through, 4)):
        for what, pts in groups.items():
            for comp in patches(pts):
                if len(comp) >= least:
                    xs, zs = [c[0] for c in comp], [c[1] for c in comp]
                    found.append((len(comp), kind, what, f'x {min(xs):.1f}-{max(xs):.1f}, z {min(zs):.1f}-{max(zs):.1f}'))
    print(f'== {key}: {len(found)} patches')
    for n, kind, what, where in sorted(found, reverse=True):
        print(f'  {kind:20} {what:28} {n:5} cells  {where}')
