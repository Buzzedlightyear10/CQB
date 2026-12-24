# Builds the Unity film soldier and his movement clips from the CMU motion capture in ../mocap.
#   Blender -b --factory-startup -P make_assets.py -- <out dir>
# Writes soldier.fbx (rigged figure, rest pose, no animation) and clip_<name>.fbx (skeleton + one looping action),
# plus clips.json: each clip's speed in metres a second, so the film can pick and time the right one.
import bpy, sys, os, json, math
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
MOCAP = os.path.join(HERE, '..', 'mocap')
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
FPS = 120
HIP_H = 0.95  # every clip is scaled so the standing hips are this high, as are the soldier's

# name, clip, window in seconds to take a clean loop from (steady speed, see CREDITS.md for what each clip is)
CLIPS = [('idle', '82_08', 1.0, 7.0), ('creep', '77_29', 3.5, 6.6), ('slow', '07_04', 0.5, 3.6),
         ('walk', '07_01', 0.15, 2.45), ('brisk', '07_12', 0.6, 2.1), ('run', '09_01', 0.05, 1.05)]


def load(clip, scale):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.fps = FPS
    bpy.ops.import_anim.bvh(filepath=os.path.join(MOCAP, clip + '.bvh'), global_scale=scale, update_scene_fps=False,
                            update_scene_duration=True, axis_forward='-Z', axis_up='Y')
    a = bpy.context.object; a.name = 'Soldier'; a.data.name = 'SoldierRig'
    return a, sc


def hips_height(clip):
    a, sc = load(clip, 1.0); P = a.pose.bones; hs = []
    for f in range(1, min(sc.frame_end, 600), 10):
        sc.frame_set(f); w = a.matrix_world; feet = min((w @ P['LeftFoot'].head).z, (w @ P['RightFoot'].head).z)
        hs.append((w @ P['Hips'].head).z - feet)
    hs.sort(); return hs[len(hs) // 2]


def track(a, sc, f0, f1):
    P = a.pose.bones; R = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f); w = a.matrix_world
        R.append(((w @ P['Hips'].head).copy(), (w @ P['LeftFoot'].head).z, [b.matrix_basis.to_quaternion() for b in P]))
    return R


def loop_points(R, idle):
    """Two left-foot strikes about a whole number of cycles apart whose poses match best."""
    n = len(R)
    if idle: return 0, n - 1
    lz = [r[1] for r in R]
    strikes = [i for i in range(3, n - 3) if lz[i] <= min(lz[i - 3:i + 4]) + 1e-6]
    best = None
    for i in strikes[:4]:
        for j in strikes:
            if j - i < n * 0.45: continue
            d = sum(1 - abs(qa.dot(qb)) for qa, qb in zip(R[i][2], R[j][2]))
            if best is None or d < best[0]: best = (d, i, j)
    return (best[1], best[2]) if best else (0, n - 1)


def export(path, objs, anim):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, apply_scale_options='FBX_SCALE_ALL', add_leaf_bones=False,
                             bake_anim=anim, bake_anim_use_all_actions=False, bake_anim_use_nla_strips=False,
                             bake_anim_force_startend_keying=True, bake_anim_simplify_factor=0.0, armature_nodetype='NULL',
                             axis_forward='-Z', axis_up='Y', object_types={'ARMATURE', 'MESH', 'EMPTY'})


# ---------------------------------------------------------------- the figure
def mat(name, rgb, rough=0.85):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    return m


def part(a, bone, kind, size, at=(0, 0, 0), m=None, along=None, rot=None, taper=1.0, bevel=0.0):
    """A solid piece riding on a bone. along: fraction (0..1) of the way from head to tail for its centre;
    sizes in metres in the bone's own frame (x side, y along the bone, z front/back). taper narrows a limb towards
    the bone's tail; bevel rounds a box's edges."""
    B = a.data.bones[bone]; M = a.matrix_world @ B.matrix_local; L = B.length
    if kind == 'box': bpy.ops.mesh.primitive_cube_add(size=1)
    elif kind == 'cyl': bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.5, radius2=0.5 * taper, depth=1)
    elif kind == 'cap':  # a rounded limb: a tapered tube with domed ends
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.5)
    else: bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=0.5)
    o = bpy.context.object; o.name = f'{bone}_{kind}'
    o.scale = (size[0], size[1] * (L if size[1] == 1.0 and kind == 'box' else 1), size[2] * (L if size[2] == 1.0 and kind == 'cyl' else 1)) if kind in ('box', 'cyl') else size
    if kind in ('cyl', 'cap'): o.rotation_euler = (-math.pi / 2, 0, 0)  # runs along the bone (its local y), narrow end at the tail
    if rot: o.rotation_euler = rot
    if bevel and kind == 'box':
        mo = o.modifiers.new('round', 'BEVEL'); mo.width = bevel; mo.segments = 3; mo.limit_method = 'NONE'
        bpy.ops.object.modifier_apply(modifier=mo.name)
    if kind == 'cap' and taper != 1.0:
        for v in o.data.vertices:  # local z runs along the limb before the rotation above
            k = 1 + (taper - 1) * (v.co.z + 0.5); v.co.x *= k; v.co.y *= k
    y = (along if along is not None else 0.5) * L
    bpy.context.view_layer.update()
    o.matrix_world = M @ Matrix.Translation(Vector((at[0], y + at[1], at[2]))) @ o.matrix_basis
    if m: o.data.materials.append(m)
    if kind != 'box' or bevel: bpy.ops.object.shade_smooth()
    o.parent = a; o.parent_type = 'BONE'; o.parent_bone = bone
    o.matrix_parent_inverse = (a.matrix_world @ B.matrix_local @ Matrix.Translation((0, L, 0))).inverted()
    return o


def soldier(a):
    camo, dark, skin, kit = mat('Camo', (0.46, 0.42, 0.30)), mat('Boot', (0.08, 0.075, 0.07), 0.6), mat('Skin', (0.55, 0.40, 0.30), 0.6), mat('Kit', (0.33, 0.33, 0.25))
    helm, band = mat('Helmet', (0.38, 0.36, 0.27), 0.7), mat('TeamBand', (0.35, 0.65, 0.9), 0.5)
    ps = []
    P = lambda *q, **k: ps.append(part(a, *q, **k))
    # trunk: pelvis, belly and chest, rounded, the vest over them
    P('Hips', 'box', (0.35, 0.20, 0.24), m=camo, along=0.0, bevel=0.07)
    P('LowerBack', 'box', (0.32, 1.0, 0.21), m=camo, bevel=0.07)
    P('Spine', 'box', (0.34, 1.0, 0.22), m=camo, bevel=0.07)
    P('Spine1', 'box', (0.36, 0.24, 0.23), m=camo, along=0.35, bevel=0.06)
    P('Spine1', 'box', (0.34, 0.27, 0.07), m=kit, at=(0, 0, 0.115), along=0.33, bevel=0.025)    # front plate
    P('Spine1', 'box', (0.34, 0.27, 0.06), m=kit, at=(0, 0, -0.115), along=0.35, bevel=0.025)   # back plate
    for x in (-0.1, 0, 0.1): P('Spine1', 'box', (0.08, 0.11, 0.05), m=kit, at=(x, -0.06, 0.165), along=0.33, bevel=0.012)  # magazine pouches
    P('Spine1', 'box', (0.27, 0.27, 0.12), m=kit, at=(0, 0.01, -0.2), along=0.38, bevel=0.03)   # assault pack
    P('Spine', 'box', (0.37, 0.07, 0.25), m=kit, along=0.1, bevel=0.02)                          # belt
    for s in ('Left', 'Right'):
        P(s + 'Arm', 'sph', (0.13, 0.13, 0.13), m=camo, along=0.0)                                 # shoulder
        P(s + 'UpLeg', 'cyl', (0.19, 0.19, 1.0), m=camo, taper=0.78)
        P(s + 'Leg', 'sph', (0.15, 0.15, 0.15), m=camo, along=0.0)                                  # knee
        P(s + 'Leg', 'cyl', (0.15, 0.15, 1.0), m=camo, taper=0.74)
        P(s + 'Leg', 'box', (0.11, 0.12, 0.08), m=kit, at=(0, 0, 0.045), along=0.02, bevel=0.03)  # knee pad
        P(s + 'Foot', 'box', (0.11, 0.25, 0.11), m=dark, along=0.42, bevel=0.035)
        P(s + 'Leg', 'cyl', (0.115, 0.115, 0.12), m=dark, along=0.9, taper=1.0)                  # boot top
        P(s + 'Arm', 'cyl', (0.13, 0.13, 1.0), m=camo, taper=0.85)
        P(s + 'ForeArm', 'sph', (0.11, 0.11, 0.11), m=camo, along=0.0)                              # elbow
        P(s + 'Arm', 'cyl', (0.133, 0.133, 0.06), m=band, along=0.3, taper=0.97)                 # team colour band
        P(s + 'ForeArm', 'cyl', (0.115, 0.115, 1.0), m=camo, taper=0.8)
        P(s + 'Hand', 'sph', (0.085, 0.10, 0.055), m=dark)
    P('Neck1', 'cyl', (0.10, 0.10, 0.10), m=skin)
    P('Head', 'sph', (0.18, 0.22, 0.20), m=skin, along=0.3)
    P('Head', 'sph', (0.25, 0.19, 0.27), m=helm, along=0.64)
    P('Head', 'box', (0.05, 0.06, 0.05), m=dark, along=0.62, at=(0, 0, 0.135), bevel=0.01)       # NVG mount
    return ps


# ---------------------------------------------------------------- run
info = {}
base = None
for name, clip, t0, t1 in CLIPS:
    k = HIP_H / hips_height(clip)
    a, sc = load(clip, k)
    f0, f1 = max(1, int(t0 * FPS)), min(sc.frame_end, int(t1 * FPS))
    R = track(a, sc, f0, f1); i, j = loop_points(R, name == 'idle')
    a0, a1 = f0 + i, f0 + j
    d = (R[j][0] - R[i][0]); dist = math.hypot(d.x, d.y); secs = (a1 - a0) / FPS
    info[name] = {'clip': clip, 'from': a0, 'to': a1, 'seconds': round(secs, 3), 'speed': round(dist / secs, 3) if name != 'idle' else 0,
                  'scale': round(k, 5)}
    sc.frame_start, sc.frame_end = a0, a1
    act = a.animation_data.action; act.name = name
    export(os.path.join(OUT, f'clip_{name}.fbx'), [a], True)
    print('CLIP', name, info[name])
    if name == 'walk': base = clip

# the figure on the walk clip's skeleton, in its rest pose
a, sc = load(base, info['walk']['scale'])
a.animation_data_clear()
for b in a.pose.bones: b.matrix_basis = Matrix()
bpy.context.view_layer.update()
ps = soldier(a)
export(os.path.join(OUT, 'soldier.fbx'), [a] + ps, False)
json.dump(info, open(os.path.join(OUT, 'clips.json'), 'w'), indent=1)
print('DONE', OUT)
