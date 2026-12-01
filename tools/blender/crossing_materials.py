"""Crossing artwork. Tile sizes are in metres; illumination has its own non-repeating UVs."""

from pathlib import Path
from functools import lru_cache
from math import asin, atan2, pi

import bpy
import numpy as np
from mathutils import Matrix, Vector

import fbqlib as L

ART = Path(__file__).parent / "textures" / "crossing"
# Material in the kit, drawing, tile width and height, pigment tint, self illumination.
PAPER = {
    "blue": ("blue-shell", 2.6, 2.5, "#c4fffa", 0),
    "pink": ("pink-shell", 2.6, 2.5, "#ffcfab", 0),
    "wet": ("quay", 2.6, 2.4, "#c8fff0", 0),
    "stone_light": ("coping", 1.65, 1.28, "#e6ffcc", 0),
    "flags": ("shale", 2.6, 2.0, "#c4cdbb", 0),
    "stone": ("brick", 1.8, 1.6, "#e0cdb7", 0),
    "yard": ("setts", 3.1, 3.1, "#759e93", 0),
    "blocks": ("frieze", 8, 1.6, "#dbf1d9", 0),
    "canal_wall": ("brick", 2.1, 1.15, "#bceada", 0),
    "bridge": ("coping", 2.1, 1.35, "#ece0dc", 0),
    "rail_stone": ("coping", 1.3, 1.05, "#dddfda", 0),
    "wood": ("heartwood", 1.35, 1.75, "#ffd3a2", 0),
    "timber": ("bogwood", 1.3, 1.7, "#b1e7ce", 0),
    "crate": ("planks", 1.25, 1.1, "#eece9f", 0),
    "iron": ("patina", 0.65, 0.75, "#95cfc4", 0),
    "brass": ("patina", 0.42, 0.48, "#ffcf72", 0),
    "eye": ("whorls", 0.72, 0.72, "#b2ffe0", 0),
    "glass": ("whorls", 0.8, 0.8, "#a5d7bc", 0.22),
    "window": ("amber", 0.63, 0.63, "#fff2bc", 1.6),
    "bulb": ("amber", 0.32, 0.38, "#ffe18b", 2.2),
    "canvas": ("awning", 3.25, 2.75, "#f8d8ab", 0),
    "cloth_pink": ("weave", 0.95, 0.9, "#ff9756", 0),
    "cloth_white": ("reed", 1.35, 0.85, "#ffffcf", 0),
    "cloth_violet": ("weave", 0.72, 0.76, "#82eaca", 0),
    "rope": ("reed", 0.25, 0.31, "#dbbc83", 0),
    "stitch": ("reed", 0.25, 0.25, "#ffecae", 0),
    "water": ("current", 5.7, 3.9, "#a9ecd7", 0.1),
    "grass": ("fern", 2.4, 2.4, "#bed68c", 0),
    "kerb": ("shale", 1.1, 0.75, "#dbf49f", 0),
    "soil": ("fern", 0.85, 0.85, "#a19d71", 0),
    "swirl": ("frieze", 6.2, 1.6, "#ebf7da", 0),
}
for variant, tile in [("wine_shell", "pink-shell"), ("slate_shell", "blue-shell"), ("sage_shell", "scales")]:
    PAPER[variant] = (tile, 2.6, 2.5, "#ede6e6", 0)


@lru_cache(maxsize=None)
def repeat_drawing(tile):
    """Overlap the margins without reversing the strokes at the texture boundary."""
    from PIL import Image
    with Image.open(ART / (tile + ".jpg")) as image:
        pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    for axis in (0, 1):
        strip = np.moveaxis(pixels, axis, 0)
        overlap = len(strip) // 8
        cut = len(strip) - overlap
        weight = np.linspace(0, 1, overlap)[:, None, None]
        weight = weight * weight * (3 - 2 * weight)
        strip[:overlap] = strip[cut:] * (1 - weight) + strip[:overlap] * weight
        pixels = np.moveaxis(strip[:cut], 0, axis)
    # Separate bake processes can build the same swatch concurrently.
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as folder:
        path = Path(folder) / (tile + "-repeat.png")
        Image.fromarray(pixels.astype(np.uint8)).save(path)
        drawing = bpy.data.images.load(str(path))
        drawing.pack()
    return drawing


def lighting_material(key, preview=False, paper=PAPER):
    def build(n):
        # The bake captures light, occlusion and the distance fade. Pigment is
        # sampled independently at full resolution even on the largest quays.
        tile, width, height, tint, glow = paper[key]
        pigment = "#c4c4c4"
        if preview:
            coords = n.node("ShaderNodeVectorMath", operation="DIVIDE")
            n.wire(n.pos, coords.inputs[0])
            coords.inputs[1].default_value = (width, width, height)
            tex = n.node(
                "ShaderNodeTexImage",
                image=repeat_drawing(tile),
                projection="BOX",
                extension="REPEAT",
            )
            n.wire(coords.outputs[0], tex.inputs["Vector"])
            pigment = n.mix(1, tex.outputs["Color"], tint, "MULTIPLY")
        n.color(pigment)
        if glow:
            n.emit(pigment if preview else "#fff2d4", glow)
        n.bsdf.inputs["Roughness"].default_value = 0.32 if key in ("wet", "water", "glass") else 0.85

    mat = L.material("CrossingLight_" + key, build)
    mat["ink"] = key
    return mat


def unwrap(ob, paper=PAPER):
    # Work before joining the bake groups so every door, piece of cloth and curved
    # shell has a coordinate system of its own. UVMap is reserved for the bake.
    mesh = ob.data
    if ob.get("meshy"):
        # A Meshy model keeps its own UVs for its own paint ('Pigment'); the bake gets fresh ones.
        if "UVMap" not in mesh.uv_layers:
            mesh.uv_layers.new(name="UVMap")
        return
    for layer in list(mesh.uv_layers):
        mesh.uv_layers.remove(layer)
    mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers.new(name="Pigment")
    frame = Matrix.Rotation(-ob.get("ink_yaw", 0), 4, "Z") @ ob.matrix_world
    points = [frame @ vertex.co for vertex in mesh.vertices]
    lo = Vector(min(p[k] for p in points) for k in range(3))
    hi = Vector(max(p[k] for p in points) for k in range(3))
    size = Vector(max(0.001, hi[k] - lo[k]) for k in range(3))
    center = (lo + hi) * 0.5
    name = ob.name.lower()
    key = mesh.materials[0]["ink"]
    _, width, height, _, _ = paper[key]
    dome = name.startswith("sm_house_") and name.endswith("_body")
    if dome:
        for face in mesh.polygons:
            face.use_smooth = True
    cylinder = (
        any(t in name for t in ("footing", "barrel", "bucket", "tub", "boat", "pot_")) and "handle" not in name
    )
    cloth = (key == "canvas" or key.startswith("cloth_")) and len(mesh.polygons) == 1
    board = key in ("timber", "rope", "stitch") and not cylinder
    if board:
        # Align angled lamp arms, fence rails and ropes with their actual long axis.
        _, axes = np.linalg.eigh(np.cov(np.array(points).T))
        grain = Vector(axes[:, -1])
    for face in mesh.polygons:
        normal = (frame.to_3x3() @ face.normal).normalized()
        top = abs(normal.z) > max(abs(normal.x), abs(normal.y))
        loops = list(face.loop_indices)
        pts = [points[mesh.loops[loop].vertex_index] for loop in loops]
        if cloth:
            # Anchor the whole print between the hems, including sloped awnings.
            a, b = pts[:2]
            if top:
                coords = [((p.x - lo.x) / size.x, (p.y - lo.y) / size.y) for p in pts]
            else:
                across = Vector((b.x - a.x, b.y - a.y, 0)).normalized()
                along = [p.dot(across) for p in pts]
                start = min(along)
                span = max(0.001, max(along) - start)
                coords = [((u - start) / span, (p.z - lo.z) / size.z) for u, p in zip(along, pts)]
        elif dome or (cylinder and not top):
            # Each face owns its seam corner. Collapse only the polar vertex, not the entire last ring.
            radial = [(2 * (p.x - center.x) / size.x, 2 * (p.y - center.y) / size.y) for p in pts]
            turns = [(atan2(-x, y) / (2 * pi)) % 1 for x, y in radial]
            valid = [t for t, (x, y) in zip(turns, radial) if x * x + y * y > 1e-8]
            seam = valid and max(valid) - min(valid) > 0.5
            turns = [t + 1 if seam and t < 0.5 else t for t in turns]
            mean = sum(t for t, (x, y) in zip(turns, radial) if x * x + y * y > 1e-8) / max(1, len(valid))
            repeats = 4 if dome else max(1, round(pi * (size.x + size.y) * 0.5 / width))
            coords = []
            for p, t, (x, y) in zip(pts, turns, radial):
                z = max(0, min(1, (p.z - lo.z) / size.z))
                v = asin(z) * size.z / height if dome else (p.z - lo.z) / height
                u = (mean if x * x + y * y < 1e-8 else t) * repeats
                # The plank image runs horizontally. On a tub or barrel its staves stand upright.
                coords.append((v, u) if key == "crate" and "boat" not in name else (u, v))
        elif top and key in ("wet", "yard", "path", "flags"):
            # Anchor connected paving to the street grid. A shallow skew staggers
            # the repeat across parallel lanes without bending individual stones.
            coords = [((p.x + 0.19 * p.y) / (width * 1.45),
                       (p.y - 0.10 * p.x) / (height * 1.25)) for p in pts]
        elif board and abs(grain.dot(normal)) < 0.9:
            across = normal.cross(grain).normalized()
            coords = [((p - center).dot(across) / width, (p - center).dot(grain) / height) for p in pts]
        else:
            local = [p - center for p in pts]
            if top:
                rotate = key in ("wet", "stone_light", "flags") and size.y > 1.4 * size.x
                if key == "bridge":
                    rotate = size.x > size.y
                coords = [((p.y if rotate else p.x) / width, (p.x if rotate else p.y) / height) for p in local]
            else:
                coords = [((p.x if abs(normal.y) >= abs(normal.x) else -p.y) / width, p.z / height) for p in local]
        for loop, value in zip(loops, coords):
            uv.data[loop].uv = value
    mesh.uv_layers.active = mesh.uv_layers["UVMap"]
    mesh.uv_layers.active.active_render = True


@lru_cache(maxsize=None)
def pencil_levels(image):
    # Preserve faint pencil scratches on dark drawings when the shader changes hue.
    rgba = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(rgba)
    rgb = rgba.reshape(-1, 4)[:, :3]
    # Blender exposes byte images here as sRGB. WebGL samples their linear-light values.
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    value = np.sqrt(linear @ np.array([0.26, 0.64, 0.10]))
    return np.quantile(value, [0.06, 0.52, 0.985]).tolist()


def finish(ob, light, paper=PAPER, wrap="MIRROR"):
    mesh = ob.data
    keys = [mat["ink"] for mat in mesh.materials]
    for i, key in enumerate(keys):
        meshy = key == "meshy"
        tile, _, _, tint, _ = ("", 1, 1, "#ffffff", 0) if meshy else paper[key]
        mat = bpy.data.materials.new("Ink_" + key + "_" + ob.name)
        for prop in ("ink_wash", "ink_finish"):
            if prop in mesh.materials[i]:
                mat[prop] = mesh.materials[i][prop]
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]

        def mapped(image, channel):
            coords = nt.nodes.new("ShaderNodeUVMap")
            coords.uv_map = channel
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = image
            tex.extension = wrap if channel == "Pigment" else "EXTEND"
            nt.links.new(coords.outputs["UV"], tex.inputs["Vector"])
            return tex.outputs["Color"]

        if meshy:
            # Its own paint is its pigment, on its own UVs: no paper, no wash.
            drawing = bpy.data.images[mesh.materials[i]["meshy_image"]]
        else:
            drawing = repeat_drawing(tile) if wrap == "REPEAT" else bpy.data.images.load(str(ART / (tile + ".jpg")), check_existing=True)
        mat["ink_levels"] = pencil_levels(drawing)
        pigment = mapped(drawing, "Pigment")
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        nt.links.new(pigment, mix.inputs[6])
        mix.inputs[7].default_value = L.hexc(tint)
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        # glTF has no RGB light-map slot. Carry it in emissiveTexture; the room
        # renderer multiplies it into the pigment using the exported UV index.
        nt.links.new(mapped(light, "UVMap"), bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 0.12
        bsdf.inputs["Roughness"].default_value = 0.9
        mesh.materials[i] = mat
    return ob
