"""Slim a Meshy download for the repo: keep its mesh and its colour only (the bake does the
light, so the normal, roughness and metal maps go), the colour as a JPEG at the size the game
uses it (fbqkit scales it down again anyway).

    Blender -b --python tools/blender/meshy_slim.py -- in.glb out.glb [size]
"""
import sys

import bpy

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
size = int(args[2]) if len(args) > 2 else 1024

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for mat in bpy.data.materials:
    nt = mat.node_tree
    if nt is None:
        continue
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        continue
    base = bsdf.inputs['Base Color']
    keep = base.links[0].from_node.name if base.is_linked else None
    image = nt.nodes[keep].image if keep and nt.nodes[keep].type == 'TEX_IMAGE' else None
    # Names first: removing nodes while holding others' handles crashes Blender.
    drop = [n.name for n in nt.nodes if n.type == 'TEX_IMAGE' and n.name != keep]
    for socket in bsdf.inputs:
        if socket.name != 'Base Color':
            for link in list(socket.links):
                nt.links.remove(link)
    for name in drop:
        nt.nodes.remove(nt.nodes[name])
    if image is not None and image.size[0] > size:
        image.scale(size, size)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=88,
                          export_normals=True, export_texcoords=True, export_materials='EXPORT')
