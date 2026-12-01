"""Fit the six street neighbors to their individual Meshy rest meshes."""
import math
from pathlib import Path

import bmesh
import numpy as np

import bpy
from mathutils import Matrix, Quaternion, Vector

# Standing height, shoulder and hip elevation, shoulder and hip half-width as fractions of span.
FIGURES = {
    'laundry': (2.25, .70, .405, .037, .042),
    'clerk': (2.25, .585, .34, .061, .042),
    'morning': (2.25, .58, .30, .048, .047),
    'hum_violet': (1.1, .575, .24, .211, .093),
    'hum_pink': (1.1, .606, .22, .255, .14),
    'receiver': (2.25, .64, .38, .052, .055),
}
IDLE_FRAMES = {'laundry': 84, 'clerk': 100, 'morning': 90, 'hum_pink': 80, 'hum_violet': 108, 'receiver': 86}


def fit_goggle_body(coord, height):
    """Draw the broad Meshy torso in toward the bone shaft, leaving the arms free."""
    x, y, z = coord / height
    # Keep the arm ends in their original bind positions and ease into the clavicles.
    shoulder = min(1., max(0., (abs(x) - .135) / .08))
    trunk = 1 - shoulder * shoulder * (3 - 2 * shoulder)
    waist = math.exp(-((z - .47) / .115) ** 2)
    return (x * (1 - trunk * (.40 + .25 * waist)) * height,
            y * (1 - trunk * (.28 + .25 * waist)) * height, z * height)


def neck_cut(obj, z, keep_top):
    """Cut on the slender neck and return the center and radii of the cut ring."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    cut = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                                 plane_co=(0, 0, z), plane_no=(0, 0, 1),
                                 clear_inner=keep_top, clear_outer=not keep_top)
    rim = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge) and e.is_valid]
    ring = np.array([v.co[:] for e in rim for v in e.verts])
    bmesh.ops.holes_fill(bm, edges=rim)
    bm.to_mesh(obj.data)
    bm.free()
    lo, hi = ring.min(axis=0), ring.max(axis=0)
    return (lo + hi)[:2] / 2, (hi - lo)[:2] / 2


def fit_goggle_head(name, torso, height):
    """Use the painted paired eye lobes of the family’s approved heads for the two street variants."""
    clerk = name == 'clerk'
    sets = Path(__file__).resolve().parents[2] / 'public' / 'sets'
    donor = sets / ('crossing/fornow.glb' if clerk else 'commute/receiver.glb')
    old_objects = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(donor))
    imported = set(bpy.context.scene.objects) - old_objects
    head = next(o for o in imported if o.type == 'MESH' and o.vertex_groups)
    head.parent = None
    head.matrix_world = Matrix.Identity(4)
    head.modifiers.clear()
    head.vertex_groups.clear()
    head.name = name + '_eye_lobes'
    for o in imported - {head}:
        bpy.data.objects.remove(o, do_unlink=True)

    join = height * .708
    base_center, base_r = neck_cut(torso, join, keep_top=False)
    donor_cut = 2.25 * (.84 if clerk else .785)
    donor_center, donor_r = neck_cut(head, donor_cut, keep_top=True)
    neck_color = head.data.color_attributes.new(name='Neck paint', type='FLOAT_COLOR', domain='POINT')
    head.data.color_attributes.active_color = neck_color
    seam_tint = np.array((.28, .32, .54) if clerk else (.69, .69, .77))
    neck_length = (height - join) - (2.25 - donor_cut) * 1.02
    # Gradually widen the bridge between the eyes. The eye caps themselves
    # translate as a unit, keeping the painted iris and lid circular.
    for v in head.data.vertices:
        x, y, z = v.co
        t = min(1., max(0., (z - donor_cut) / (2.25 - donor_cut)))
        blend = min(1., t * 6)
        blend = blend * blend * (3 - 2 * blend)
        u = min(1., abs(x) / .085)
        spread = math.copysign((.060 if clerk else .078) * u * u * (3 - 2 * u), x)
        shaft_x = (x - donor_center[0]) * base_r[0] / donor_r[0]
        shaft_y = (y - donor_center[1]) * base_r[1] / donor_r[1]
        bulb_x = (x - donor_center[0]) * (1.06 if clerk else .99) + spread
        bulb_y = (y - donor_center[1]) * (.94 if clerk else 1.05)
        # Stretch the thin neck below the face, keeping the rounded ends in proportion.
        z = join - .004 + (z - donor_cut) * 1.02 + min(t / .27, 1) * neck_length
        if clerk and t > .47:
            knob = min(1., abs(x) / .14)
            z += .24 * knob * (v.co.z - 2.25 * .949)
        v.co = (base_center[0] + (1 - blend) * shaft_x + blend * bulb_x,
                base_center[1] + (1 - blend) * shaft_y + blend * bulb_y, z)
        fade = min(1., max(0., (z - join) / (.085 * height)))
        neck_color.data[v.index].color = (*((1 - fade) * seam_tint + fade), 1)

    # Keep the painted pupils and pink lids. Stain the light bone around them
    # to match the clerk's old parchment or the greeter's green skin.
    mat = head.data.materials[0]
    mat.name = name + '_painted_head'
    if clerk:
        return head
    tex = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
    image = tex.image.copy()
    image.name = name + '_eye_paint'
    image.scale(1024, 1024)
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(-1, 4)[:, :3]
    r, g = rgb[:, 0], rgb[:, 1]
    neutral = np.clip((g / np.maximum(r, .001) - .25) / .36, 0, 1)
    wash = np.array((.24, .79, .60))
    rgb *= 1 + neutral[:, None] * (wash - 1)
    image.pixels.foreach_set(pixels)
    image.pack()
    tex.image = image
    return head


def pose(actor, name, clip, frame, duration):
    phase = math.sin(math.tau * frame / duration)
    walk = clip == 'Walk'

    def turn(label, rotation):
        b = actor.pose.bones[label]
        rest = b.bone.matrix_local.to_quaternion()
        b.rotation_quaternion = rest.inverted() @ rotation @ rest
        b.keyframe_insert(data_path='rotation_quaternion', frame=frame)

    def tilt(axis, angle):
        return Quaternion(axis, math.radians(angle))

    forward_lean = {'clerk': 6, 'receiver': 4, 'hum_violet': 3, 'hum_pink': 2}
    turn('spine', tilt((1, 0, 0), (0 if walk else forward_lean.get(name, 0)) + phase * 1.6))
    # The clerk reads down the page. The laundry worker glances past the line.
    look = {'clerk': 16, 'laundry': -54, 'morning': -12, 'receiver': 40}.get(name, 0)
    turn('head', tilt((0, 0, 1), (0 if walk else look) + phase * 2.6))
    for side, sign in [('L', 1), ('R', -1)]:
        step = phase * sign if walk else 0
        # Unit directions in the body's frame; -Y looks out of the face.
        upper = (.20, .38 * step - .06, -1)
        fore = (.09, .42 * step - .3, -.96)
        if not walk:
            if name == 'morning' and side == 'L':
                upper, fore = (.7, -.16, .58), (.14 + .20 * phase, -.18, 1)
            elif name == 'laundry':
                upper = (.44, -.82, .25 + sign * .10 * phase)
                fore = (-.16, -.40, .92 + sign * .15 * phase)
            elif name == 'clerk':
                upper = (.28, -.21, -.92)
                fore = (-.63, -.6, .32 if side == 'R' else .44 + .08 * phase)
            elif name == 'receiver':
                upper, fore = (.26, -.70, -.65), (-.42, -.90, .22 + .04 * phase)
            elif name in {'hum_pink', 'hum_violet'}:
                upper = (.41, -.37, -.78)
                fore = (-.28, -.86, .15 + .14 * phase) if name == 'hum_pink' else (.1, -.72, -.44 + .10 * phase)
        lateral = Vector((sign, 0, 0))
        def direction(v):
            return lateral.rotation_difference(Vector((sign * v[0], v[1], v[2])).normalized())
        arm = direction(upper)
        turn(side + '_arm', arm)
        turn(side + '_forearm', arm.inverted() @ direction(fore))
        turn(side + '_thigh', tilt((1, 0, 0), -25 * step))
        turn(side + '_shin', tilt((1, 0, 0), 32 * max(step, 0)))


def attach_clipboard(actor):
    """Pose the separate board in the clerk's palm, with the clip above the page."""
    tracks = actor.animation_data.nla_tracks
    tracks['Walk'].mute = True
    bpy.context.scene.frame_set(0)
    hand = actor.pose.bones['R_forearm']
    grip = hand.tail.copy() + Vector((.06, -.025, .07))
    slope = math.radians(-16)
    board_rotation = Quaternion((1, 0, 0), slope)
    details = [
        ('Board', (.33, .038, .42), (0, 0, 0), (.18, .08, .04)),
        ('Page', (.285, .007, .37), (0, -.023, -.005), (.57, .50, .36)),
        ('Clip', (.12, .018, .045), (0, -.029, .173), (.12, .11, .12)),
    ]
    for i, w in enumerate([.16, .21, .13]):
        details.append((f'Ruling_{i}', (w, .005, .008), (-.118 + w/2, -.03, .09 - .042*i), (.24, .15, .13)))
    for label, dims, offset, pigment in details:
        bpy.ops.mesh.primitive_cube_add(size=1, location=grip + board_rotation @ Vector(offset))
        obj = bpy.context.object
        obj.name = 'Clipboard_' + label
        obj.dimensions = dims
        obj.rotation_euler.x = slope
        bpy.context.view_layer.update()
        matrix = obj.matrix_world.copy()
        obj.parent, obj.parent_type, obj.parent_bone = actor, 'BONE', hand.name
        obj.matrix_world = matrix
        mat = bpy.data.materials.new(obj.name)
        mat.use_nodes = True
        mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*pigment, 1)
        obj.data.materials.append(mat)
    tracks['Walk'].mute = False
