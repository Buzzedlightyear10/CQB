"""Dresses our own team in the Meshy soldier (camo, plate carrier, helmet with NVG, Meshy rifle).

The walking stays cqb_build's own: its rig of empties is posed every frame by pose_walker, each foot on its
footprint. This module puts the Meshy soldier's skeleton on that rig: every mapped bone copies a hidden helper
fixed to the matching rig part (hips to bob, spine to upper, head to head, thigh to hip, shin to knee, foot to
ankle), so his feet land exactly where the old figure's did. His arms keep Meshy's aimed-rifle pose against the
rig's rifle arms, and the Meshy rifle replaces the built one; the muzzle, weapon light and laser move onto it.

Turned on by the environment variable CQB_MESHY=1 (cqb_build.build_scene calls dress()). The Meshy files are the
user's own downloads and are not in the repository: MESHY_DIR (default ~/Downloads/meshy_soldier) holds the
character and animation FBX files, MESHY_RIFLE the prepared rifle.
"""
import bpy, glob, math, os
from mathutils import Matrix, Vector

D = os.path.expanduser(os.environ.get('MESHY_DIR', '~/Downloads/meshy_soldier'))
RIFLE = os.path.expanduser(os.environ.get('MESHY_RIFLE', '~/CQB-Unity/Assets/CQB/Soldiers/Meshy/rifle_meshy.fbx'))
AIM_ACTION = 'Walk_Forward_While_Shooting'   # its upper body holds the rifle shouldered and level

LEGS = {'UpLeg': 'hip', 'Leg': 'knee', 'Foot': 'ankle'}
ARM_BONES = [s + b for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]

_T = {}


def _first(pattern):
    hits = sorted(glob.glob(os.path.join(D, pattern), recursive=True))
    if not hits: raise FileNotFoundError(f'Meshy file not found: {os.path.join(D, pattern)}')
    return hits[0]


def _import(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def _template():
    """Imports the Meshy character, his aimed arm pose and the rifle once, kept out of the render."""
    if _T: return _T
    hide = bpy.data.collections.new('meshy_template'); bpy.context.scene.collection.children.link(hide)
    hide.hide_render = True; hide.hide_viewport = True
    objs = _import(_first('**/*character_mixamo.fbx'))
    for o in objs:
        for c in o.users_collection: c.objects.unlink(o)
        hide.objects.link(o)
    arm = next(o for o in objs if o.type == 'ARMATURE')
    meshes = [o for o in objs if o.type == 'MESH']
    # the aimed arm pose, read from Meshy's armed animation pack
    pose = {}
    anim_objs = _import(_first('**/*All_animation.fbx'))
    aarm = next((o for o in anim_objs if o.type == 'ARMATURE'), None)
    act = next((a for a in bpy.data.actions if AIM_ACTION in a.name), None)
    if aarm and act:
        aarm.animation_data_create(); aarm.animation_data.action = act
        bpy.context.scene.frame_set(int(act.frame_range[0])); bpy.context.view_layer.update()
        for b in ARM_BONES:
            pb = aarm.pose.bones.get('mixamorig:' + b)
            if pb: pose[b] = pb.matrix_basis.copy()
    for o in anim_objs: bpy.data.objects.remove(o, do_unlink=True)
    rifle = [o for o in _import(RIFLE) if o.type == 'MESH']
    for o in rifle:
        for c in o.users_collection: c.objects.unlink(o)
        hide.objects.link(o)
    _T.update(arm=arm, meshes=meshes, pose=pose, rifle=rifle[0] if rifle else None, coll=hide)
    return _T


def _helper(name, parent, world, coll):
    e = bpy.data.objects.new(name, None); coll.objects.link(e); e.empty_display_size = 0.02
    e.parent = parent; e.matrix_parent_inverse = Matrix.Identity(4); e.matrix_world = world
    e.hide_render = True
    return e


def dress_one(A, coll):
    T = _template(); bpy.context.view_layer.update()
    # the rig is at rest here (root at the origin facing +X); the Meshy soldier faces -Y, so a quarter turn lines him up
    arm = T['arm'].copy(); arm.data = T['arm'].data.copy(); coll.objects.link(arm)
    arm.matrix_world = Matrix.Rotation(math.pi / 2, 4, 'Z') @ T['arm'].matrix_world
    world = arm.matrix_world.copy(); arm.parent = A.root; arm.matrix_parent_inverse = A.root.matrix_world.inverted(); arm.matrix_world = world
    for m in T['meshes']:
        mc = m.copy(); coll.objects.link(mc); mc.parent = arm; mc.matrix_parent_inverse = Matrix.Identity(4)
        mc.matrix_world = Matrix.Rotation(math.pi / 2, 4, 'Z') @ m.matrix_world
        mc.matrix_parent_inverse = arm.matrix_world.inverted() @ mc.matrix_world @ mc.matrix_basis.inverted()
        for md in mc.modifiers:
            if md.type == 'ARMATURE': md.object = arm
    for b, mtx in T['pose'].items():
        pb = arm.pose.bones.get('mixamorig:' + b)
        if pb: pb.matrix_basis = mtx
    bpy.context.view_layer.update()
    P = lambda n: arm.pose.bones.get('mixamorig:' + n)
    W = lambda pb: arm.matrix_world @ pb.matrix   # the bone's world matrix as it stands now (rest legs, aimed arms)
    targets = {'Hips': A.bob, 'Spine': A.upper, 'Spine1': A.upper, 'Spine2': A.upper, 'Neck': A.upper, 'Head': A.head}
    for b in ARM_BONES: targets[b] = A.arms
    for i, side in ((0, 'Right'), (1, 'Left')):          # legs[0] is the figure's right leg (-Y)
        hip, knee = A.legs[i]
        targets[side + 'UpLeg'] = hip; targets[side + 'Leg'] = knee; targets[side + 'Foot'] = A.ankles[i]
    helpers = {}
    for b, tgt in targets.items():
        pb = P(b)
        if not pb or tgt is None: continue
        helpers[b] = _helper('mh_' + b, tgt, W(pb), coll)
    # Meshy's aimed arms come from a clip whose hips are turned and chest twisted back, so on their own they aim 40-60
    # degrees to the side. Turn the arms (and so the rifle) about the chest until the barrel points along his facing (+X).
    turn = Matrix.Identity(4)
    if P('RightHand') and P('LeftHand') and P('RightArm'):
        bar = W(P('LeftHand')).translation - W(P('RightArm')).translation; off = math.atan2(bar.y, bar.x)
        piv = W(P('Spine2')).translation if P('Spine2') else W(P('RightArm')).translation
        turn = Matrix.Translation(piv) @ Matrix.Rotation(-off, 4, 'Z') @ Matrix.Translation(-piv)
        for b in ARM_BONES:
            if b in helpers: helpers[b].matrix_world = turn @ helpers[b].matrix_world
    for b, h in helpers.items():
        c = P(b).constraints.new('COPY_TRANSFORMS'); c.target = h
    # the Meshy rifle: pistol grip in the right hand, barrel from the right shoulder through the left hand
    if T['rifle'] is not None and P('RightHand') and P('LeftHand') and P('RightArm'):
        rh = turn @ W(P('RightHand')).translation; lh = turn @ W(P('LeftHand')).translation; sh = turn @ W(P('RightArm')).translation
        fwd = (lh - sh).normalized(); up = Vector((0, 0, 1)); side = fwd.cross(up).normalized(); up = side.cross(fwd).normalized()
        # rifle model: butt at its origin, muzzle along -Y, bore 0.035 up; grip 0.29 from the butt and 0.075 below the bore
        R = Matrix((side, -fwd, up)).transposed().to_4x4()
        grip_local = Vector((0, -0.29, 0.035 - 0.075))
        Mr = Matrix.Translation(rh - (R.to_3x3() @ grip_local)) @ R
        rf = T['rifle'].copy(); coll.objects.link(rf); rf.parent = A.arms; rf.matrix_parent_inverse = Matrix.Identity(4); rf.matrix_world = Mr
        # the light sits just ahead of the muzzle (inside the handguard the rifle itself blocked it); the built figure's light, muzzle and laser points look along their own +X (the torch is turned from that axis), so
        # they keep an +X-forward frame along the barrel, placed at the matching point on the Meshy rifle
        Rx = Matrix((fwd, up.cross(fwd), up)).transposed().to_4x4()
        for e, local in ((getattr(A, 'muzzle', None), (0, -0.91, 0.035)), (getattr(A, 'light_at', None), (0.0, -0.96, 0.02)), (getattr(A, 'laser_at', None), (0, -0.55, 0.075))):
            if e is None: continue
            at = Mr @ Vector(local); e.parent = A.arms; e.matrix_parent_inverse = Matrix.Identity(4); e.matrix_world = Matrix.Translation(at) @ Rx   # on the arms, like the rifle: the rifle object carries the FBX's 1/100 scale, which would shrink a light hung on it
    # hide the built figure's own meshes (body, limbs, head, rifle arms); its empties keep driving the pose
    for o in getattr(A, 'objects', []):
        if o.type == 'MESH' and o.name.split('.')[0] in ('thigh', 'shin', 'foot', 'body', 'head', 'arms'):
            o.hide_render = True; o.hide_viewport = True
    A.meshy = arm
    return arm


def dress(C, acts):
    n = 0
    for A in acts:
        if getattr(A, 'kind', None) == 'o' and hasattr(A, 'legs'):
            dress_one(A, C.coll); n += 1
    return n
