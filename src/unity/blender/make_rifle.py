# A generic 5.56 carbine for the Unity films: origin at the butt, barrel towards -Y (the way the soldier faces),
# up +Z, metres. Furniture in "RifleFurniture" (tan for the team, black for a threat), metal in "RifleMetal".
#   Blender -b --factory-startup -P make_rifle.py -- <out.fbx>
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/rifle.fbx'
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, rgb, rough, metal):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; return m
METAL, FURN, GLASS = mat('RifleMetal', (0.05, 0.05, 0.05), 0.45, 0.6), mat('RifleFurniture', (0.42, 0.37, 0.27), 0.7, 0.0), mat('RifleLens', (0.05, 0.08, 0.1), 0.05, 0.9)
parts = []

def fin(o, m, bev=0.0, smooth=False):
    if bev:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 2; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=b.name)
    o.data.materials.append(m)
    if smooth: bpy.ops.object.shade_smooth()
    parts.append(o); return o

def box(y0, y1, w, z0, z1, m, bev=0.003, tilt=0.0, x=0.0):
    """a box from y0 to y1 along the barrel (distances from the butt, forward), z0..z1 up"""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object
    o.scale = (w, abs(y1 - y0), z1 - z0); o.location = (x, -(y0 + y1) / 2, (z0 + z1) / 2); o.rotation_euler = (math.radians(tilt), 0, 0)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return fin(o, m, bev)

def tube(y0, y1, r, z, m, verts=16, r2=None, x=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=abs(y1 - y0)); o = bpy.context.object
    o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, -(y0 + y1) / 2, z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return fin(o, m, 0, smooth=verts > 8)

# stock on its buffer tube
box(0.0, 0.17, 0.042, -0.035, 0.045, FURN, 0.008)
box(0.0, 0.03, 0.044, -0.045, 0.05, METAL, 0.006)                        # butt pad
tube(0.12, 0.27, 0.016, 0.03, METAL)
# receivers
box(0.26, 0.42, 0.032, -0.03, 0.025, METAL, 0.004)                       # lower
box(0.26, 0.45, 0.034, 0.025, 0.062, METAL, 0.004)                       # upper
box(0.29, 0.34, 0.006, 0.03, 0.05, METAL, 0.001, x=0.018)                # ejection port cover
box(0.25, 0.28, 0.05, 0.05, 0.06, METAL, 0.002)                          # charging handle
for i in range(14): box(0.27 + i * 0.013, 0.277 + i * 0.013, 0.024, 0.062, 0.072, METAL, 0.0)  # top rail teeth
box(0.27, 0.45, 0.018, 0.062, 0.067, METAL, 0.0)
# grip, trigger guard, curved magazine
box(0.27, 0.305, 0.03, -0.12, -0.02, FURN, 0.008, tilt=-18)
box(0.31, 0.37, 0.006, -0.05, -0.044, METAL, 0.001)
# magazine: one piece, bent forward along its length as a real 30-round magazine is
bpy.ops.mesh.primitive_cube_add(size=1); mg = bpy.context.object; mg.scale = (0.024, 0.066, 0.17)
bpy.ops.object.transform_apply(scale=True)
sub = mg.modifiers.new('cuts', 'SUBSURF'); sub.levels = 0; sub.subdivision_type = 'SIMPLE'
bm = bmesh.new(); bm.from_mesh(mg.data); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.1], cuts=8); bm.to_mesh(mg.data); bm.free()
for v in mg.data.vertices:  # bend: the lower it is, the further forward and the more tilted
    k = (0.085 - v.co.z) / 0.17; v.co.y -= 0.05 * k * k
mg.location = (0, -0.385, -0.11); mg.rotation_euler = (math.radians(-6), 0, 0); bpy.ops.object.transform_apply(location=True, rotation=True)
mg.modifiers.remove(sub); fin(mg, FURN, 0.003)
# handguard: octagonal tube with rails, then barrel, gas block and flash hider
tube(0.45, 0.73, 0.03, 0.035, FURN, verts=8)
for a in (0, 90, 270):
    bpy.ops.mesh.primitive_cube_add(size=1); r = bpy.context.object; r.scale = (0.016, 0.27, 0.007)
    r.location = (0, -0.59, 0.035); r.rotation_euler = (0, math.radians(a), 0)
    r.location += Vector((math.sin(math.radians(a)), 0, math.cos(math.radians(a)))) * 0.031
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); fin(r, METAL)
tube(0.73, 0.86, 0.0085, 0.035, METAL)
box(0.74, 0.765, 0.022, 0.02, 0.05, METAL, 0.003)
tube(0.86, 0.91, 0.012, 0.035, METAL, verts=10)
# sight: red dot on a riser, lens towards the shooter
box(0.31, 0.36, 0.026, 0.072, 0.09, METAL, 0.003)
tube(0.30, 0.38, 0.021, 0.112, METAL)
tube(0.297, 0.30, 0.017, 0.112, GLASS)
# foregrip and light
bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.014, depth=0.085, location=(0, -0.6, -0.035)); fin(bpy.context.object, FURN, smooth=True)  # vertical foregrip
tube(0.62, 0.71, 0.013, 0.035, METAL, x=0.042)
tube(0.708, 0.712, 0.011, 0.035, GLASS, x=0.042)

bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); r = bpy.context.object; r.name = 'Rifle'
bpy.ops.export_scene.fbx(filepath=OUT, use_selection=True, apply_scale_options='FBX_SCALE_ALL', axis_forward='-Z', axis_up='Y', object_types={'MESH'}, mesh_smooth_type='FACE')
print('RIFLE', OUT, len(r.data.polygons))
