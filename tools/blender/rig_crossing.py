"""Rig Fishland's T-pose GLBs. Pass the Meshy download directory, then the character names."""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
import commute_rigs

DEST = Path(__file__).resolve().parents[2] / 'public' / 'sets' / 'crossing'
# Standing height, shoulder elevation, hip elevation, shoulder and hip half widths
# (width values are fractions of the full arm span).
FIGURES = {
    'waiting': (2.05, .66, .35, .17, .085),
    'doorman': (2.1, .67, .37, .16, .075),
    'giver': (2.1, .68, .36, .16, .075),
    'hummers': (1.2, .61, .27, .19, .085),
    'hummer-classic': (1.1, .63, .32, .21, .08),
    'fornow': (2.25, .71, .44, .070, .04),
    'garden': (1.95, .68, .41, .075, .04),
}


def rig(name, source):
    street = name in commute_rigs.FIGURES
    height, shoulder, hip, arm_width, hip_width = (commute_rigs.FIGURES if street else FIGURES)[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    points = np.array([list(o.matrix_world @ v.co) for o in meshes for v in o.data.vertices])
    low, high = points.min(axis=0), points.max(axis=0)
    origin = (high + low) / 2
    origin[2] = low[2]
    scale = height / (high[2] - low[2])
    span = (high[0] - low[0]) * scale
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
        for v in o.data.vertices:
            coord = (np.array(world @ v.co) - origin) * scale
            if name == 'laundry':
                # The front reference yields a very shallow mesh. Round the side silhouette
                # so the hands and face read against the washing line in profile.
                coord[1] *= 2.6
            elif name in {'clerk', 'morning'}:
                coord = commute_rigs.fit_goggle_body(coord, height)
            v.co = coord

    if name in {'clerk', 'morning'}:
        meshes.append(commute_rigs.fit_goggle_head(name, meshes[0], height))

    arm = bpy.data.armatures.new('Bones_' + name)
    actor = bpy.data.objects.new('ARM_' + name, arm)
    bpy.context.collection.objects.link(actor)
    bpy.context.view_layer.objects.active = actor
    bpy.ops.object.mode_set(mode='EDIT')
    segments = {}

    def bone(label, start, end, parent=None):
        b = arm.edit_bones.new(label)
        b.head, b.tail = start, end
        if parent:
            b.parent = arm.edit_bones[parent]
        segments[label] = np.array(start), np.array(end)

    hips = (0, 0, hip * height)
    chest = (0, 0, shoulder * height)
    bone('spine', hips, chest)
    bone('head', chest, (0, 0, height), 'spine')
    for side, sign in [('L', 1), ('R', -1)]:
        shoulder_p = (sign * arm_width * span, 0, chest[2])
        elbow = (sign * (.5 + arm_width) / 2 * span, 0, chest[2])
        pelvis = (sign * hip_width * span, 0, hips[2])
        knee = (pelvis[0], -.016 * height, hips[2] * .52)
        bone(side + '_arm', shoulder_p, elbow, 'spine')
        bone(side + '_forearm', elbow, (sign * span * .5, 0, chest[2]), side + '_arm')
        bone(side + '_thigh', pelvis, knee, 'spine')
        bone(side + '_shin', knee, (pelvis[0], 0, .04 * height), side + '_thigh')
    bpy.ops.object.mode_set(mode='OBJECT')

    for o in meshes:
        o.parent = actor
        mod = o.modifiers.new('Skin', 'ARMATURE')
        mod.object = actor
        xyz = np.array([list(v.co) for v in o.data.vertices])
        scores = []
        groups = []
        for label, (a, b) in segments.items():
            delta = b - a
            along = np.clip(((xyz - a) @ delta) / (delta @ delta), .08, .92)
            distance = np.linalg.norm(xyz - a - along[:, None] * delta, axis=1)
            influence = 1 / (distance + .022 * height) ** 5
            # The wide face and belly sit between the arms. Keep them intact when
            # lowering the T-pose arms, with a soft transition at the shoulder.
            if label.endswith(('arm', 'forearm')):
                outside = np.abs(xyz[:, 0]) / span
                influence *= np.clip((outside - arm_width + .025) / .065, 0, 1) ** 2
                if street:
                    # Head, hips and feet can all be wider than the shoulders.
                    dz = np.abs(xyz[:, 2] / height - shoulder)
                    influence *= np.clip((.16 - dz) / .065, 0, 1)
            if label.endswith(('thigh', 'shin')):
                influence *= np.clip((hip + .09 - xyz[:, 2] / height) / .10, 0, 1)
            scores.append(influence)
            groups.append(o.vertex_groups.new(name=label))
        for i, row in enumerate(np.stack(scores, axis=1)):
            indices = row.argsort()[-4:]
            total = row[indices].sum()
            for j in indices:
                groups[j].add([i], float(row[j] / total), 'REPLACE')

    def rotate(bone_name, axis, degrees, frame):
        b = actor.pose.bones[bone_name]
        rest = b.bone.matrix_local.to_quaternion()
        b.rotation_quaternion = rest.inverted() @ Quaternion(axis, math.radians(degrees)) @ rest
        b.keyframe_insert(data_path='rotation_quaternion', frame=frame)

    bpy.context.scene.render.fps = 24
    actor.animation_data_create()
    clips = [('Idle', commute_rigs.IDLE_FRAMES.get(name, 72)), ('Walk', 24)]
    if name == 'hummer-classic':
        clips.append(('Hum', 60))
    for clip, duration in clips:
        action = bpy.data.actions.new(clip)
        actor.animation_data.action = action
        for frame in np.linspace(0, duration, 9).round().astype(int).tolist():
            if street:
                commute_rigs.pose(actor, name, clip, frame, duration)
                continue
            phase = math.sin(2 * math.pi * frame / duration)
            seated = name == 'waiting' and clip == 'Idle'
            washing = name in {'hummers', 'hummer-classic'} and clip == 'Idle'
            bending = name == 'garden' and clip == 'Idle'
            lean = {'waiting': 13, 'giver': 7, 'doorman': 9, 'hummer-classic': -6}.get(name, 0)
            if bending:
                lean = 25
            elif washing and name == 'hummers':
                lean = 6
            rotate('spine', (1, 0, 0), lean + phase * 2, frame)
            # The two standing spiral-eyed neighbors address someone beside them.
            # Open their gaze a little toward the street as their bodies face across it.
            glance = -20 if name in {'giver', 'doorman'} and clip == 'Idle' else 0
            if seated:
                # Keep the spiral eyes visible above his knees from the elevated camera.
                rotate('head', (1, 0, 0), -10 + phase, frame)
            else:
                rotate('head', (0, 0, 1), glance + phase * (7 if name == 'fornow' else 4), frame)
            for side, sign in [('L', 1), ('R', -1)]:
                step = sign * phase if clip == 'Walk' else 0
                holding = name == 'giver' and clip == 'Idle'
                arm_axis = (0, .40, -1) if holding else (.25 * step, 1, -.55 if seated or washing else 0)
                rotate(side + '_arm', arm_axis, sign * (53 if holding else 61 if washing else 72) + phase * 2, frame)
                rotate(side + '_forearm', (0, 0, 1), -sign * (68 if holding else 52 if seated else 36 + phase * 10 if washing else 15), frame)
                rotate(side + '_thigh', (1, 0, 0), -73 if seated else step * 24, frame)
                rotate(side + '_shin', (1, 0, 0), 75 if seated else max(0, -step) * 32, frame)
            # Lower the seated pelvis to compensate for the horizontal thighs.
            b = actor.pose.bones['spine']
            b.location = b.bone.matrix_local.to_quaternion().inverted() @ Vector((0, .22 if seated else 0, -height * hip * .54 if seated else 0))
            b.keyframe_insert(data_path='location', frame=frame)
        track = actor.animation_data.nla_tracks.new()
        track.name = clip
        track.strips.new(clip, 0, action)
        actor.animation_data.action = None

    if name == 'giver':
        # Place the parcel between the posed palms, then bind it to the left hand.
        actor.animation_data.nla_tracks['Walk'].mute = True
        bpy.context.scene.frame_set(0)
        left = actor.pose.bones['L_forearm']
        right = actor.pose.bones['R_forearm']
        middle = (left.tail + right.tail) / 2 + Vector((0, 0, .15))
        for label, dims, color in [('Paper', (.40, .32, .32), (.64, .44, .46)),
                                   ('Ribbon', (.055, .33, .33), (.50, .14, .09)),
                                   ('CrossRibbon', (.41, .045, .33), (.50, .14, .09))]:
            bpy.ops.mesh.primitive_cube_add(size=1, location=middle)
            box = bpy.context.object
            box.name = 'Gift_' + label
            box.dimensions = dims
            bpy.context.view_layer.update()
            transform = box.matrix_world.copy()
            box.parent, box.parent_type, box.parent_bone = actor, 'BONE', left.name
            box.matrix_world = transform
            mat = bpy.data.materials.new(label)
            mat.use_nodes = True
            mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*color, 1)
            box.data.materials.append(mat)
        actor.animation_data.nla_tracks['Walk'].mute = False

    if name == 'clerk':
        commute_rigs.attach_clipboard(actor)
    dest = DEST.with_name('commute') if street else DEST
    dest.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(dest / (name + '.glb')), export_animation_mode='NLA_TRACKS',
                              export_vertex_color='ACTIVE' if name in {'clerk', 'morning'} else 'MATERIAL',
                              export_image_format='JPEG', export_jpeg_quality=88, export_extras=False)


if __name__ == '__main__':
    for key in sys.argv[2:] or FIGURES:
        rig(key, Path(sys.argv[1]) / (key + '.glb'))
