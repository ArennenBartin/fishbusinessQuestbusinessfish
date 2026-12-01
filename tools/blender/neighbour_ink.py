"""Fit the Crossing's pencil marks to the six street people still using the baked model kit.

The Blender source identifies the skin, fabric and small desk objects. Sample their drawings
in object coordinates, then print them into the existing lighting atlas. Eye and mouth
materials receive no print. The original UVs, geometry and the other six atlases are reused.
Called by neighbours.py --street-people (requires Pillow alongside bpy).
"""
import io
import json
import struct
from functools import lru_cache
from pathlib import Path

import bpy
import numpy as np
from mathutils.kdtree import KDTree
from PIL import Image


PEOPLE = ("laundry", "hum_violet", "hum_pink", "clerk", "morning", "receiver")
ART = Path(__file__).parent / "textures" / "crossing"


def drawing(name, material):
    if material.startswith("MAT_Skin"):
        if "Belly" in material:
            return "pink-shell", 0.18
        if name.startswith("hum_"):
            return ("blue-shell" if "violet" in name else "pink-shell"), 0.35
        return ("blue-shell" if name == "morning" else "pink-shell"), 0.29
    if material.startswith("MAT_Cloth"):
        return "weave", 0.39
    if material == "MAT_Ribbon":
        return "reed", 0.23
    if material == "MAT_Wood_Board":
        return "planks", 0.32
    if material == "MAT_Paper":
        return "awning", 0.12
    return None


@lru_cache(maxsize=None)
def pigment(name):
    rgb = np.asarray(Image.open(ART / (name + ".jpg")).convert("L"), dtype=float)
    lo, mid, hi = np.percentile(rgb, [3, 53, 98])
    return np.interp(rgb, [lo, mid, hi], [-1.0, 0.0, 1.0])


def source_parts(name, objects, origin):
    """Match the split GLB UV vertices to their actual named Blender components."""
    dg = bpy.context.evaluated_depsgraph_get()
    parts, points = [], []
    for i, ob in enumerate(objects):
        mesh = ob.evaluated_get(dg).data
        xyz = np.array([(p.x - origin, p.z, -p.y) for p in (ob.matrix_world @ v.co for v in mesh.vertices)])
        parts.append((ob.name, drawing(name, mesh.materials[0].name), xyz.min(0), xyz.max(0)))
        points.extend((v, i) for v in xyz)
    tree = KDTree(len(points))
    for v, i in points:
        tree.insert(v, i)
    tree.balance()
    return parts, tree


def fit_uv(name, xyz, low, high):
    center = (low + high) / 2
    span = np.maximum(high - low, 1e-5)
    local = (xyz - low) / span
    if any(tag in name for tag in ("washing", "_gift", "_board", "_paper")):
        normal = np.abs(np.cross(xyz[1] - xyz[0], xyz[2] - xyz[0]))
        # The washcloth fills one print between its hems. Each box face gets its own plane.
        axes = ([0, 1], [0, 2], [2, 1])[int(np.argmax(normal[[2, 1, 0]]))]
        return local[:, axes]
    # The pencil lines follow each ellipsoid or limb all the way round its back.
    angle = np.arctan2((xyz[:, 0] - center[0]) / span[0], (xyz[:, 2] - center[2]) / span[2]) / (2 * np.pi)
    angle += 0.5
    if angle.max() - angle.min() > 0.5:
        angle[angle < 0.5] += 1
    return np.column_stack((2 * angle, local[:, 1]))


def cover_triangle(field, uv, coord, drawing, amount):
    height, width = field.shape
    xy = uv * [width, height] - 0.5
    left, top = np.maximum(np.ceil(xy.min(0)).astype(int), 0)
    right, bottom = np.minimum(np.floor(xy.max(0)).astype(int), [width - 1, height - 1])
    if right < left or bottom < top:
        return
    ax, ay = xy[1] - xy[0]
    bx, by = xy[2] - xy[0]
    determinant = ax * by - ay * bx
    if abs(determinant) < 1e-8:
        return
    ys, xs = np.mgrid[top:bottom + 1, left:right + 1]
    dx, dy = xs - xy[0, 0], ys - xy[0, 1]
    a = (dx * by - dy * bx) / determinant
    b = (ax * dy - ay * dx) / determinant
    inside = (a >= -1e-5) & (b >= -1e-5) & (a + b <= 1.00001)
    if not inside.any():
        return
    sample = coord[0] + a[inside, None] * (coord[1] - coord[0]) + b[inside, None] * (coord[2] - coord[0])
    sample = 1 - np.abs(np.mod(sample, 2) - 1)
    x, y = (sample * [drawing.shape[1] - 1, drawing.shape[0] - 1]).astype(int).T
    field[ys[inside], xs[inside]] = drawing[-1 - y, x] * amount


def fit_atlas(original, positions, triangles, uv, parts, tree):
    pixels = np.asarray(Image.open(io.BytesIO(original)).convert("RGB"), dtype=np.float32)
    field = np.zeros(pixels.shape[:2], dtype=np.float32)
    nearest = [tree.find(v) for v in positions]
    if max(distance for _, _, distance in nearest) > 0.001:
        raise ValueError("Street geometry differs from its source; rebuild the base kit first")
    ids = np.array([index for _, index, _ in nearest])
    for tri in triangles:
        part = int(np.bincount(ids[tri]).argmax())
        name, settings, low, high = parts[part]
        if settings is None:
            continue
        tile, strength = settings
        coord = fit_uv(name, positions[tri], low, high)
        cover_triangle(field, uv[tri], coord, pigment(tile), strength)
    shaded = pixels * (1 + field[..., None]) + np.maximum(0, field[..., None]) * [4, 3, 3]
    result = Image.fromarray(np.uint8(np.clip(shaded, 0, 255)))
    # loadModel caps character textures at 512 even on desktop.
    result.thumbnail((512, 512), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    result.save(out, format="JPEG", quality=91, subsampling=0, optimize=True)
    return out.getvalue()


def print_people(path, groups, origins, base=None):
    raw = (base or path).read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    if doc["asset"].get("extras", {}).get("streetPrint"):
        return
    data = raw[28 + length:]
    views = doc["bufferViews"]
    chunks = [data[v["byteOffset"]:v["byteOffset"] + v["byteLength"]] for v in views]

    def attribute(i):
        a = doc["accessors"][i]
        dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]]
        size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        return np.frombuffer(chunks[a["bufferView"]], dtype=dtype, offset=a.get("byteOffset", 0),
                             count=a["count"] * size).reshape(-1, size)

    for name in PEOPLE:
        primitive = next(m for m in doc["meshes"] if m["name"] == "SM_" + name)["primitives"][0]
        surface = doc["materials"][primitive["material"]]["pbrMetallicRoughness"]["baseColorTexture"]
        view = doc["images"][doc["textures"][surface["index"]]["source"]]["bufferView"]
        positions = attribute(primitive["attributes"]["POSITION"])
        uv = attribute(primitive["attributes"]["TEXCOORD_0"])
        triangles = attribute(primitive["indices"]).reshape(-1, 3)
        parts, tree = source_parts(name, groups[name], origins[name])
        chunks[view] = fit_atlas(chunks[view], positions, triangles, uv, parts, tree)
        print("Printed", name)
    packed = bytearray()
    for view, chunk in zip(views, chunks):
        view.update(byteOffset=len(packed), byteLength=len(chunk))
        packed.extend(chunk)
        packed.extend(bytes(-len(packed) % 4))
    doc["buffers"][0]["byteLength"] = len(packed)
    doc["asset"].setdefault("extras", {})["streetPrint"] = 1
    meta = json.dumps(doc, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 28 + len(meta) + len(packed), len(meta), b"JSON")
    result = header + meta + struct.pack("<I4s", len(packed), b"BIN\x00") + packed
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(result)
    temporary.replace(path)
