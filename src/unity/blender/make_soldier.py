# The Unity films' soldier: a MakeHuman body (MPFB add-on for Blender; its output is CC0) in a combat uniform,
# boots and gloves that bend with him, and rigid kit on his bones: helmet with night-vision mount and headset,
# plate carrier with pouches, belt, knee pads and a team-colour band. Rig: MPFB's "game_engine" skeleton, which
# Unity maps as Humanoid, so the CMU motion capture (make_assets.py) drives him.
#   Blender -b -P make_soldier.py -- <out.fbx> [preview.png]      (needs the MPFB extension installed and enabled)
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else '/tmp/soldier.fbx'
PREVIEW = args[1] if len(args) > 1 else None

# ---------------------------------------------------------------- body
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
macro = TargetService.get_default_macro_info_dict()
macro.update({'gender': 1.0, 'age': 0.5, 'muscle': 0.72, 'weight': 0.55, 'height': 0.62, 'proportions': 0.65})
body = HumanService.create_human(macro_detail_dict=macro, feet_on_ground=True, scale=0.1)
HumanService.add_builtin_rig(body, 'game_engine', import_weights=True)
rig = body.parent if body.parent and body.parent.type == 'ARMATURE' else [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
rig.name = 'Soldier'; rig.data.name = 'SoldierRig'; body.name = 'Body'
bpy.context.view_layer.objects.active = body
if body.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
for m in list(body.modifiers):
    if m.type == 'MASK': body.modifiers.remove(m)
# drop the helper geometry (eyes, teeth, hair and clothes helpers): keep what the "body" group covers
gi = body.vertex_groups['body'].index
bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[dl].get(gi, 0) < 0.5], context='VERTS'); bm.to_mesh(body.data); bm.free()
BONES = [b.name for b in rig.data.bones]
for g in list(body.vertex_groups):
    if g.name not in BONES: body.vertex_groups.remove(g)

W = body.matrix_world
def dom(v, ob=body):
    """the bone that moves a vertex most"""
    best, w = None, 0
    for e in v.groups:
        n = ob.vertex_groups[e.group].name
        if e.weight > w: best, w = n, e.weight
    return best or ''

def bone_head(n): return rig.matrix_world @ rig.data.bones[n].head_local
def bone_tail(n): return rig.matrix_world @ rig.data.bones[n].tail_local
# which way he faces: from the back of the head to the nose
head_c = (bone_head('head') + bone_tail('head')) / 2
hv = [W @ v.co for v in body.data.vertices if dom(v) == 'head']
nose = max(hv, key=lambda p: abs(p.y - head_c.y))
FWD = Vector((0, 1 if nose.y > head_c.y else -1, 0))
UP = Vector((0, 0, 1)); SIDE = FWD.cross(UP)  # his left or right, doesn't matter: kit is symmetric

def mat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m
M = {k: mat(k, *v) for k, v in {
    'Skin': ((0.52, 0.38, 0.29), 0.55), 'Camo': ((0.50, 0.45, 0.33), 0.9), 'Kit': ((0.38, 0.35, 0.25), 0.85),
    'Boot': ((0.16, 0.12, 0.09), 0.6), 'Glove': ((0.10, 0.10, 0.09), 0.7), 'Helmet': ((0.36, 0.34, 0.26), 0.75),
    'Black': ((0.03, 0.03, 0.03), 0.4, 0.5), 'TeamBand': ((0.35, 0.65, 0.9), 0.5), 'Lens': ((0.02, 0.02, 0.025), 0.1, 0.8)}.items()}

# ---------------------------------------------------------------- layers that bend with him
def layer(name, keep, push, material, smooth=2):
    """a copy of the body's skin where keep(vertex, world position) is true, pushed out along its normals"""
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.duplicate(); o = bpy.context.object; o.name = name
    bm = bmesh.new(); bm.from_mesh(o.data); dl = bm.verts.layers.deform.active
    names = {g.index: g.name for g in o.vertex_groups}
    def d(v):
        g = v[dl]; return names[max(g.keys(), key=lambda k: g[k])] if len(g) else ''
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(d(v), W @ v.co)], context='VERTS')
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * push
    bm.to_mesh(o.data); bm.free()
    o.data.materials.clear(); o.data.materials.append(material)
    if smooth:
        sm = o.modifiers.new('smooth', 'SMOOTH'); sm.iterations = smooth; sm.factor = 0.5
        o.modifiers.move(len(o.modifiers) - 1, 0); bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sm.name)
    bpy.ops.object.shade_smooth()
    return o

def baggy(o, region, iterations=30, extra=0.0):
    """loosen cloth where region(bone) holds: smooth away the body's shape there (crotch, seat, chest), puff it out a little"""
    names = {g.index: g.name for g in o.vertex_groups}; vg = o.vertex_groups.new(name='baggy')
    for v in o.data.vertices:
        if v.groups:
            b = names[max(v.groups, key=lambda e: e.weight).group]
            if region(b): vg.add([v.index], 1.0, 'REPLACE')
    sm = o.modifiers.new('bag', 'SMOOTH'); sm.factor = 1.0; sm.iterations = iterations; sm.vertex_group = 'baggy'
    o.modifiers.move(len(o.modifiers) - 1, 0); bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sm.name)
    if extra:
        dp = o.modifiers.new('puff', 'DISPLACE'); dp.strength = extra; dp.mid_level = 0; dp.vertex_group = 'baggy'
        o.modifiers.move(len(o.modifiers) - 1, 0); bpy.ops.object.modifier_apply(modifier=dp.name)
    g = o.vertex_groups.get('baggy')
    if g: o.vertex_groups.remove(g)

ANKLE = min(bone_head('foot_l').z, bone_head('foot_r').z)
HANDS = lambda b: b.startswith(('hand_', 'index_', 'middle_', 'ring_', 'pinky_', 'thumb_'))
FEET = lambda b: b.startswith(('foot_', 'ball_'))
uniform = layer('Uniform', lambda b, p: b not in ('head',) and not HANDS(b) and not FEET(b) and p.z > ANKLE + 0.09
                and not (b == 'neck_01' and p.z > bone_head('neck_01').z + 0.03), 0.02, M['Camo'], smooth=4)
baggy(uniform, lambda b: b in ('pelvis', 'spine_01', 'thigh_l', 'thigh_r'), 25, 0.012)
baggy(uniform, lambda b: b in ('spine_02', 'spine_03', 'calf_l', 'calf_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'), 8, 0.006)
boots = layer('Boots', lambda b, p: not FEET(b) and ANKLE - 0.01 < p.z < ANKLE + 0.14, 0.02, M['Boot'], smooth=3)
gloves = layer('Gloves', lambda b, p: HANDS(b), 0.004, M['Glove'], smooth=1)
# the bare skin left showing: the head and the top of the neck
bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active; names = {g.index: g.name for g in body.vertex_groups}
def dd(v):
    g = v[dl]; return names[max(g.keys(), key=lambda k: g[k])] if len(g) else ''
bmesh.ops.delete(bm, geom=[v for v in bm.verts if dd(v) not in ('head', 'neck_01')], context='VERTS'); bm.to_mesh(body.data); bm.free()
body.data.materials.clear(); body.data.materials.append(M['Skin'])
bpy.context.view_layer.objects.active = body; bpy.ops.object.shade_smooth()

# ---------------------------------------------------------------- rigid kit
parts = []
def rigid(o, bone, material):
    o.data.materials.clear(); o.data.materials.append(material)
    g = o.vertex_groups.new(name=bone); g.add(range(len(o.data.vertices)), 1.0, 'REPLACE')
    md = o.modifiers.new('rig', 'ARMATURE'); md.object = rig
    o.parent = rig; parts.append(o); return o

def frame_at(c, f=None):
    """a matrix at c with local y = forward, z = up, x = side"""
    f = f or FWD; s = f.cross(UP); return Matrix(((s.x, f.x, UP.x, c.x), (s.y, f.y, UP.y, c.y), (s.z, f.z, UP.z, c.z), (0, 0, 0, 1)))

def box(name, c, size, bone, material, bev=0.01, f=None):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name
    o.matrix_world = frame_at(c, f) @ Matrix.Diagonal((*size, 1))
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bev:
        b = o.modifiers.new('bev', 'BEVEL'); b.width = bev; b.segments = 3; bpy.ops.object.modifier_apply(modifier=b.name)
        bpy.ops.object.shade_smooth(); o.data.shade_auto_smooth() if hasattr(o.data, 'shade_auto_smooth') else None
    return rigid(o, bone, material)

def ring(name, z0, z1, push, bone, material, region):
    """a band round the body between two heights, pushed out (belt, cummerbund)"""
    o = layer(name, lambda b, p: z0 <= p.z <= z1 and region(b), push, material, smooth=2)
    for g in list(o.vertex_groups): o.vertex_groups.remove(g)
    for m in list(o.modifiers): o.modifiers.remove(m)
    o.parent = None; return rigid(o, bone, material)

def extent(pred, axis):
    """the body's furthest point along an axis among vertices matching pred"""
    ps = [W @ v.co for v in bpy.data.objects['Uniform'].data.vertices if pred(W @ v.co)]
    return max(ps, key=lambda p: p.dot(axis)) if ps else None

chest_z = (bone_head('spine_03').z + bone_tail('spine_03').z) / 2
waist_z = bone_head('spine_01').z
pelvis_z = bone_head('pelvis').z
cx = Vector((bone_head('spine_03').x, bone_head('spine_03').y, 0))
near = lambda z0, z1: (lambda p: z0 <= p.z <= z1 and abs((p - cx).dot(SIDE)) < 0.12)
front = extent(near(chest_z - 0.05, chest_z + 0.05), FWD); back = extent(near(chest_z - 0.05, chest_z + 0.05), -FWD)
pc = Vector((cx.x, cx.y, chest_z - 0.02))
fy = (front - pc).dot(FWD) + 0.02; by = (back - pc).dot(-FWD) + 0.02
box('PlateFront', pc + FWD * fy, (0.31, 0.035, 0.33), 'spine_03', M['Kit'], 0.012)
box('PlateBack', pc - FWD * by, (0.31, 0.035, 0.35), 'spine_03', M['Kit'], 0.012)
ring('Cummerbund', chest_z - 0.17, chest_z - 0.03, 0.022, 'spine_02', M['Kit'], lambda b: b.startswith(('spine_02', 'spine_03', 'spine_01')))
for x in (-0.085, 0.0, 0.085):  # three rifle magazine pouches on the front
    box('MagPouch', pc + FWD * (fy + 0.035) + SIDE * x + UP * -0.09, (0.075, 0.05, 0.12), 'spine_03', M['Kit'], 0.008)
box('AdminPouch', pc + FWD * (fy + 0.03) + UP * 0.07, (0.2, 0.03, 0.08), 'spine_03', M['Kit'], 0.008)
box('Radio', pc - FWD * (by + 0.04) + SIDE * 0.08 + UP * 0.02, (0.07, 0.05, 0.17), 'spine_03', M['Kit'], 0.01)
bpy.ops.mesh.primitive_cylinder_add(radius=0.006, depth=0.28); ant = bpy.context.object; ant.name = 'Antenna'
ant.location = pc - FWD * (by + 0.04) + SIDE * 0.08 + UP * 0.24; rigid(ant, 'spine_03', M['Black'])
for s in (-1, 1):  # shoulder straps
    sh = (bone_head('clavicle_l') if s < 0 else bone_head('clavicle_r'))
    box('Strap', Vector((sh.x * 0.55 + cx.x * 0.45, pc.y, bone_tail('spine_03').z + 0.03)) + SIDE * 0, (0.06, fy + by, 0.02), 'spine_03', M['Kit'], 0.006)
ring('Belt', pelvis_z + 0.02, pelvis_z + 0.075, 0.018, 'pelvis', M['Kit'], lambda b: b in ('pelvis', 'spine_01', 'thigh_l', 'thigh_r'))
hip_front = extent(near(pelvis_z, pelvis_z + 0.08), FWD)
for s in (-1, 1): box('BeltPouch', Vector((cx.x, cx.y, pelvis_z + 0.04)) + SIDE * (0.15 * s) + FWD * ((hip_front - pc).dot(FWD) * 0.4), (0.06, 0.06, 0.09), 'pelvis', M['Kit'], 0.008)
# knee pads, on the front of each knee
for side in ('l', 'r'):
    k = bone_head('calf_' + side); kf = extent(lambda p: abs(p.z - k.z) < 0.03 and abs(p.x - k.x) < 0.09 and abs(p.y - k.y) < 0.12, FWD)
    box('KneePad', Vector((k.x, kf.y if kf else k.y, k.z - 0.01)) + FWD * 0.012, (0.10, 0.03, 0.13), 'calf_' + side, M['Black'], 0.02)
    # team colour band round the upper arm
    a, b = bone_head('upperarm_' + side), bone_tail('upperarm_' + side); mid = a.lerp(b, 0.45); ax = (b - a).normalized()
    U = bpy.data.objects['Uniform']; arm_vs = [W @ v.co for v in U.data.vertices if dom(v, U) == 'upperarm_' + side and abs(((W @ v.co) - mid).dot(ax)) < 0.02]
    r = (sorted(((p - mid).cross(ax).length for p in arm_vs))[len(arm_vs) // 2] if arm_vs else 0.05) + 0.004
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=r, depth=0.05); band = bpy.context.object; band.name = 'Band'
    band.matrix_world = Matrix.Translation(mid) @ ax.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bpy.ops.object.shade_smooth(); rigid(band, 'upperarm_' + side, M['TeamBand'])

# boots: a sole and an upper shaped to each foot, the toe on the toe bone
for side in ('l', 'r'):
    f0, f1, t1 = bone_head('foot_' + side), bone_head('ball_' + side), bone_tail('ball_' + side)
    heel = f0 - (f1 - f0).normalized() * 0.07; heel.z = 0; toe = Vector((t1.x, t1.y, 0)) + (t1 - f1).normalized() * 0.03
    d = (toe - heel); d.z = 0; L = d.length; d.normalize(); c = heel + d * (L * 0.5)
    box('BootUpper', Vector((c.x, c.y, 0.06)) - d * 0.02, (0.105, L * 0.78, 0.12), 'foot_' + side, M['Boot'], 0.035, f=d)
    box('BootToe', Vector((toe.x, toe.y, 0.045)) - d * 0.055, (0.10, 0.11, 0.08), 'ball_' + side, M['Boot'], 0.035, f=d)
    box('Sole', Vector((c.x, c.y, 0.012)) + d * 0.01, (0.11, L * 0.92, 0.026), 'foot_' + side, M['Black'], 0.01, f=d)
    # a cargo pocket on the side of each thigh
    a, b = bone_head('thigh_' + side), bone_tail('thigh_' + side); mid = a.lerp(b, 0.55)
    U = bpy.data.objects['Uniform']; outv = [W @ v.co for v in U.data.vertices if dom(v, U) == 'thigh_' + side and abs((W @ v.co).z - mid.z) < 0.03]
    out = max(outv, key=lambda p: abs(p.x)) if outv else mid
    box('CargoPocket', Vector((out.x, mid.y, mid.z)), (0.028, 0.13, 0.15), 'thigh_' + side, M['Camo'], 0.015)

# helmet: a high-cut shell over the skull, rails, NVG shroud and mount, headset cups, glasses
top = max(hv, key=lambda p: p.z); hc = Vector((head_c.x, head_c.y, top.z - 0.095))
hr = max(((p - hc) * Vector((1, 1, 0))).length for p in hv if abs(p.z - hc.z) < 0.02) + 0.03
bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=1); hel = bpy.context.object; hel.name = 'Helmet'
hel.matrix_world = frame_at(hc) @ Matrix.Diagonal((hr * 1.0, hr * 1.12, hr * 1.05, 1)); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new(); bm.from_mesh(hel.data)
cut = [v for v in bm.verts if (v.co - hc).dot(UP) < (0.0 if (v.co - hc).dot(FWD) > 0 else -0.03) or (abs((v.co - hc).dot(SIDE)) > hr * 0.75 and (v.co - hc).dot(UP) < 0.035)]
bmesh.ops.delete(bm, geom=cut, context='VERTS'); bm.to_mesh(hel.data); bm.free()
so = hel.modifiers.new('shell', 'SOLIDIFY'); so.thickness = 0.012; bpy.context.view_layer.objects.active = hel; bpy.ops.object.modifier_apply(modifier=so.name)
bpy.ops.object.shade_smooth(); rigid(hel, 'head', M['Helmet'])
for s in (-1, 1):
    box('Rail', hc + SIDE * (hr * 0.97 * s) + UP * 0.03, (0.012, 0.11, 0.025), 'head', M['Black'], 0.003)
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.042, depth=0.03); cup = bpy.context.object; cup.name = 'EarCup'
    cup.matrix_world = Matrix.Translation(hc + SIDE * (hr * 0.92 * s) + UP * -0.045) @ SIDE.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bpy.ops.object.shade_smooth(); rigid(cup, 'head', M['Black'])
box('Shroud', hc + FWD * (hr * 1.08) + UP * 0.045, (0.06, 0.02, 0.05), 'head', M['Black'], 0.005)
box('NVGMount', hc + FWD * (hr * 1.08 + 0.03) + UP * 0.03, (0.05, 0.05, 0.035), 'head', M['Black'], 0.006)
for s in (-1, 1):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.017, depth=0.07); t = bpy.context.object; t.name = 'NVGTube'
    t.matrix_world = Matrix.Translation(hc + FWD * (hr * 1.08 + 0.06) + UP * 0.025 + SIDE * 0.022 * s) @ FWD.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bpy.ops.object.shade_smooth(); rigid(t, 'head', M['Black'])
eye_z = top.z - 0.118; face = max((p for p in hv if abs(p.z - eye_z) < 0.015), key=lambda p: p.dot(FWD))
box('Glasses', Vector((head_c.x, face.y, eye_z)) + FWD * 0.012, (0.15, 0.012, 0.035), 'head', M['Lens'], 0.008)

# ---------------------------------------------------------------- out
for o in (body, uniform, boots, gloves): o.parent = rig
bpy.ops.object.select_all(action='DESELECT')
keep = [rig, body, uniform, boots, gloves] + parts
for o in list(bpy.data.objects):
    if o not in keep: bpy.data.objects.remove(o)
for o in keep: o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.fbx(filepath=OUT, use_selection=True, apply_scale_options='FBX_SCALE_ALL', add_leaf_bones=False, bake_anim=False,
                         armature_nodetype='NULL', axis_forward='-Z', axis_up='Y', object_types={'ARMATURE', 'MESH'}, mesh_smooth_type='FACE')
print('SOLDIER', OUT, 'faces', sum(len(o.data.polygons) for o in keep if o.type == 'MESH'), 'forward', tuple(FWD))

if PREVIEW:
    sc = bpy.context.scene; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    c = Vector((0, 0, 1.0)); cam.location = c + FWD * 3.3 + SIDE * 1.6 + UP * 0.35; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 50
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.rotation_euler = (0.7, 0.3, 0.8); sun.data.energy = 3
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_WORKBENCH'
    sc.render.resolution_x, sc.render.resolution_y = 700, 900; sc.render.film_transparent = True; sc.render.filepath = PREVIEW
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    bpy.ops.render.render(write_still=True)
