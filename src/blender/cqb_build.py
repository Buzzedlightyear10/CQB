"""Builds cinematic Blender versions of the CQB course's 3D scenes.

Each scene comes from the same data the app's live 3D view uses (scenes3d.json), so the
films match the lessons and their narration timing exactly. Poses are set per frame by a
frame-change handler, the same way the app animates them.
"""
import bpy, bmesh, json, math, os, shutil, subprocess, time, urllib.request
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

BASE = os.path.expanduser('~/blender_mcp/cqb')
ASSETS = os.path.join(BASE, 'assets')
OUT = os.path.join(BASE, 'out')
STILLS = os.path.join(BASE, 'stills')
FPS = 24
PX = 1 / 32
WALL_H = 2.35
FLOOR_H = 3.2
HUES = {'1': (0.353, 0.663, 0.902), '2': (0.271, 0.816, 0.722), '3': (0.612, 0.549, 1.0), '4': (0.949, 0.651, 0.353)}
COLS = {'b': '5AA9E6', 'r': 'E5533D', 'g': '63B97A', 'y': 'E8C547', 'm': '8FA3A0', 'w': 'C9D3CC', 'i': 'EEF2EC'}


def hex2rgb(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def col(c):
    if c and c in COLS: return hex2rgb(COLS[c])
    if isinstance(c, str) and c.startswith('#'): return hex2rgb(c)
    return hex2rgb(COLS['b'])


def hue(n):
    h = HUES.get(str(n))
    return tuple(x ** 2.2 for x in h) if h else hex2rgb(COLS['b'])


# ---------------------------------------------------------------- assets
TEXTURES = {
    'wall': ['painted_plaster_wall', 'beige_wall_001', 'concrete_wall_003'],
    'floor': ['concrete_floor_worn_001', 'concrete_floor_02'],
    'ground': ['gravel_concrete_03', 'asphalt_02'],
    'wood': ['wood_cabinet_worn_long', 'weathered_brown_planks'],
}
HDRIS = {'day': 'kloofendal_48d_partly_cloudy_puresky', 'night': 'moonless_golf'}


def _get(url):
    r = urllib.request.Request(url, headers={'User-Agent': 'CQB-course-builder/1.0'})
    return urllib.request.urlopen(r, timeout=60).read()


def fetch_assets():
    """Download CC0 textures and skies from Poly Haven once."""
    os.makedirs(ASSETS, exist_ok=True)
    got = {}
    for key, ids in TEXTURES.items():
        for pid in ids:
            try:
                files = json.loads(_get(f'https://api.polyhaven.com/files/{pid}'))
            except Exception:
                continue
            maps = {}
            for mk, fk in (('diff', 'Diffuse'), ('rough', 'Rough'), ('nor', 'nor_gl')):
                try:
                    url = files[fk]['2k']['jpg']['url']
                except KeyError:
                    continue
                p = os.path.join(ASSETS, f'{pid}_{mk}.jpg')
                if not os.path.exists(p): open(p, 'wb').write(_get(url))
                maps[mk] = p
            if 'diff' in maps:
                got[key] = maps; break
    for key, pid in HDRIS.items():
        p = os.path.join(ASSETS, f'{pid}.hdr')
        if not os.path.exists(p):
            files = json.loads(_get(f'https://api.polyhaven.com/files/{pid}'))
            open(p, 'wb').write(_get(files['hdri']['2k']['hdr']['url']))
        got['hdri_' + key] = p
    json.dump(got, open(os.path.join(ASSETS, 'index.json'), 'w'))
    return got


def assets():
    p = os.path.join(ASSETS, 'index.json')
    return json.load(open(p)) if os.path.exists(p) else fetch_assets()


# ---------------------------------------------------------------- materials
MATS = {}


def _new_mat(name):
    m = bpy.data.materials.get(name)
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m


def _principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def _ghost_alpha(m, bsdf, extra=None):
    """Alpha follows object colour alpha, so actors can fade when not yet seen."""
    nt = m.node_tree
    oi = nt.nodes.new('ShaderNodeObjectInfo')
    if extra is None:
        nt.links.new(oi.outputs['Alpha'], bsdf.inputs['Alpha'])
    else:
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
        nt.links.new(oi.outputs['Alpha'], mul.inputs[0]); nt.links.new(extra, mul.inputs[1])
        nt.links.new(mul.outputs[0], bsdf.inputs['Alpha'])


def mat_basic(name, rgb, rough=0.8, metal=0.0, emit=None, emit_str=0.0, alpha=None, bump=0.0, bump_scale=60.0, ghost=True, sss=0.0):
    m = _new_mat(name); nt = m.node_tree; b = _principled(m)
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.9, 0.35, 0.2)
        b.inputs['Subsurface Scale'].default_value = 0.01
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_str
    if bump:
        tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = bump_scale; nz.inputs['Detail'].default_value = 8
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.002
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector']); nt.links.new(nz.outputs['Fac'], bp.inputs['Height'])
        nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    if alpha is not None:
        if ghost:
            v = nt.nodes.new('ShaderNodeValue'); v.outputs[0].default_value = alpha
            _ghost_alpha(m, b, v.outputs[0])
        else:
            b.inputs['Alpha'].default_value = alpha
    elif ghost:
        _ghost_alpha(m, b)
    MATS[name] = m
    return m


def mat_camo(name, colors, scale=9.0, rough=0.88, fabric=True):
    """Procedural camouflage: layered noise blobs over a base colour, with a fabric weave bump."""
    m = _new_mat(name); nt = m.node_tree; b = _principled(m)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    cur = None
    base = nt.nodes.new('ShaderNodeRGB'); base.outputs[0].default_value = (*colors[0], 1); cur = base.outputs[0]
    for i, c in enumerate(colors[1:]):
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale * (1 + 0.35 * i)
        nz.inputs['Detail'].default_value = 3; nz.inputs['Roughness'].default_value = 0.55
        try:
            nz.noise_dimensions = '4D'; nz.inputs['W'].default_value = i * 7.3
        except Exception: pass
        nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.interpolation = 'CONSTANT'
        ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
        ramp.color_ramp.elements[1].position = 0.56 + 0.03 * i; ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
        nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
        nt.links.new(ramp.outputs['Color'], mix.inputs['Factor'])
        nt.links.new(cur, mix.inputs['A']); mix.inputs['B'].default_value = (*c, 1)
        cur = mix.outputs['Result']
    nt.links.new(cur, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    if fabric:
        wv = nt.nodes.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 900; wv.inputs['Distortion'].default_value = 2
        nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.12; bp.inputs['Distance'].default_value = 0.0008
        nt.links.new(wv.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    _ghost_alpha(m, b)
    MATS[name] = m
    return m


def mat_pbr(name, maps, scale=0.5, tint=None, rough_mul=1.0):
    """Image-based material with world-scale box projection, so any wall size tiles correctly."""
    m = _new_mat(name); nt = m.node_tree; b = _principled(m)
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sc = nt.nodes.new('ShaderNodeVectorMath'); sc.operation = 'SCALE'; sc.inputs['Scale'].default_value = scale
    nt.links.new(geo.outputs['Position'], sc.inputs[0])

    def tex(path, non_color=False):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
        t.projection = 'BOX'; t.projection_blend = 0.25
        if non_color: t.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(sc.outputs['Vector'], t.inputs['Vector'])
        return t
    d = tex(maps['diff'])
    if tint:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        nt.links.new(d.outputs['Color'], mix.inputs['A']); mix.inputs['B'].default_value = (*tint, 1)
        nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    else:
        nt.links.new(d.outputs['Color'], b.inputs['Base Color'])
    if 'rough' in maps:
        r = tex(maps['rough'], True)
        mm = nt.nodes.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; mm.inputs[1].default_value = rough_mul
        nt.links.new(r.outputs['Color'], mm.inputs[0]); nt.links.new(mm.outputs[0], b.inputs['Roughness'])
    if 'nor' in maps:
        n = tex(maps['nor'], True); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.8
        nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    MATS[name] = m
    return m


UID = [0]


def uid(p):
    UID[0] += 1; return f'{p}{UID[0]}'


def mat_glow(name, rgb, strength=2.0, alpha=1.0):
    """Flat glowing overlay (sectors, rings, routes, labels): readable in any light."""
    if name in MATS and MATS[name].name == name: return MATS[name]
    m = _new_mat(name); nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*rgb, 1); em.inputs['Strength'].default_value = strength
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader'); mix.inputs['Fac'].default_value = alpha
    oi = nt.nodes.new('ShaderNodeObjectInfo')
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = alpha
    nt.links.new(oi.outputs['Alpha'], mul.inputs[0]); nt.links.new(mul.outputs[0], mix.inputs['Fac'])
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    try: m.surface_render_method = 'BLENDED'
    except Exception: pass
    m.use_backface_culling = False
    MATS[name] = m
    return m


def build_materials(night=False):
    A = assets()
    MATS.clear()
    mat_pbr('wall', A['wall'], scale=0.45, tint=(0.92, 0.9, 0.86))
    mat_pbr('floor', A['floor'], scale=0.35)
    mat_pbr('ground', A['ground'], scale=0.25, tint=(0.75, 0.72, 0.66))
    mat_pbr('wood', A['wood'], scale=0.6)
    mat_basic('walltop', hex2rgb('8C9D97'), 0.85, ghost=False)
    mat_basic('slab', hex2rgb('9AA8A3'), 0.9, ghost=False)
    mat_basic('step', hex2rgb('B4C0BB'), 0.85, ghost=False)
    mat_basic('box', hex2rgb('50616A'), 0.6, bump=0.15, ghost=False)
    mat_basic('vehicle', hex2rgb('3C463F'), 0.35, 0.4, ghost=False)
    gr = mat_basic('glassroof', hex2rgb('9AA8A3'), 0.3, alpha=0.16, ghost=False)
    try: gr.surface_render_method = 'BLENDED'; gr.use_backface_culling = True
    except Exception: pass
    mat_basic('mass', hex2rgb('3B4A4F'), 0.9, ghost=False)
    mat_basic('dark', hex2rgb('0E1416'), 0.9, ghost=False)
    # people
    mat_camo('multicam', [hex2rgb(h) for h in ('9C8A63', '6E6A4A', '4D5235', 'B8A77F', '3C2E22')], scale=7)
    mat_basic('gear', hex2rgb('8B7653'), 0.9, bump=0.25, bump_scale=300)
    mat_basic('helmet', hex2rgb('7A6E52'), 0.62, bump=0.35, bump_scale=120)
    mat_basic('glove', hex2rgb('7E6346'), 0.75, bump=0.2, bump_scale=200)
    mat_basic('boot', hex2rgb('6A5840'), 0.6, bump=0.2, bump_scale=150)
    mat_basic('sole', hex2rgb('1C1A18'), 0.8)
    mat_basic('pad', hex2rgb('5E5640'), 0.5)
    mat_basic('poly', hex2rgb('141618'), 0.45, 0.1)
    mat_basic('metal', hex2rgb('1B1D1F'), 0.35, 0.7)
    mat_basic('tanpoly', hex2rgb('8E7A57'), 0.55)
    mat_basic('lens', hex2rgb('05130A'), 0.05, 0.0, emit=hex2rgb('CFE6FF'), emit_str=0.6 if night else 0.0)
    mat_basic('akwood', hex2rgb('6B3D22'), 0.45, bump=0.2, bump_scale=40)
    for i, s in enumerate(('B98766', '9C6B4C', 'C99A79', '8A5A3E')): mat_basic(f'skin{i}', hex2rgb(s), 0.55, sss=0.12)
    mat_camo('threat_top0', [hex2rgb('3E3B33'), hex2rgb('2E2C27')], scale=4)
    mat_camo('threat_top1', [hex2rgb('4A4236'), hex2rgb('393328')], scale=4)
    mat_camo('threat_top2', [hex2rgb('2F3236'), hex2rgb('25282B')], scale=4)
    mat_basic('threat_pants', hex2rgb('2C2C2A'), 0.9, bump=0.2, bump_scale=300)
    mat_camo('threat_rig', [hex2rgb('3B3A30'), hex2rgb('2B2A22'), hex2rgb('4D4A3B')], scale=10)
    mat_camo('shemagh', [hex2rgb('C9C2B0'), hex2rgb('4A4A48')], scale=40)
    for i, s in enumerate(('D9D4C7', '7FA3C4', '8C3B3B', 'C7A66A', '5D7D5A')): mat_basic(f'civ_top{i}', hex2rgb(s), 0.9, bump=0.2, bump_scale=300)
    for i, s in enumerate(('3C4048', '5A4C3C', '2E3440', '6B6155')): mat_basic(f'civ_pants{i}', hex2rgb(s), 0.9, bump=0.2, bump_scale=300)
    mat_basic('hair', hex2rgb('1E1A17'), 0.7)
    mat_basic('fur', hex2rgb('8A6236'), 0.85, bump=0.4, bump_scale=400)
    mat_basic('fur_dark', hex2rgb('231A12'), 0.8)
    mat_basic('k9vest', hex2rgb('55603F'), 0.85, bump=0.25, bump_scale=300)
    mat_basic('drone', hex2rgb('2A3236'), 0.4, 0.3)
    mat_basic('rotor', hex2rgb('C9D3CC'), 0.3, alpha=0.25)
    mat_basic('threat_mark', hex2rgb('E5533D'), 0.4, emit=hex2rgb('E5533D'), emit_str=3)
    mat_basic('civ_mark', hex2rgb('63B97A'), 0.4, emit=hex2rgb('63B97A'), emit_str=3)
    for n in ('1', '2', '3', '4'): mat_basic(f'id{n}', hue(n), 0.4, emit=hue(n), emit_str=1.5)
    mat_basic('idb', hex2rgb('5AA9E6'), 0.4, emit=hex2rgb('5AA9E6'), emit_str=1.5)
    mat_glow('tracer', (1.0, 0.85, 0.45), 30)
    mat_glow('laser', (0.6, 1.0, 0.7), 25)
    mat_glow('badge_bg', (0.02, 0.03, 0.035), 0.0, 0.85)
    return MATS


# ---------------------------------------------------------------- mesh building
class MB:
    """Accumulates primitives into one mesh with several materials."""

    def __init__(self):
        self.bm = bmesh.new(); self.mats = []; self.done = self.bm.faces.layers.int.new('done')

    def _mi(self, mat):
        if mat not in self.mats: self.mats.append(mat)
        return self.mats.index(mat)

    def _tag(self, verts, mat):
        # every face not yet marked belongs to the primitive just made (robust to bevel/delete)
        mi = self._mi(mat); L = self.done
        for f in self.bm.faces:
            if not f[L]: f.material_index = mi; f[L] = 1

    def box(self, size, c, mat, rot=None, bev=0.008):
        M = Matrix.Translation(c) @ (rot.to_matrix().to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*size, 1))
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=M)
        vs = r['verts']
        if bev > 0:
            es = list({e for v in vs for e in v.link_edges})
            try:
                rb = bmesh.ops.bevel(self.bm, geom=es, offset=min(bev, min(size) * 0.45), segments=2, affect='EDGES', profile=0.5)
                vs = vs + list(rb.get('verts', []))
            except Exception:
                pass
        self._tag(vs, mat)

    def cyl(self, a, b, r1, r2, mat, segs=16, caps=True):
        a, b = Vector(a), Vector(b); d = b - a; L = d.length
        if L < 1e-5: return
        q = Vector((0, 0, 1)).rotation_difference(d)
        M = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
        r = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=L, matrix=M)
        self._tag(r['verts'], mat)

    def sphere(self, c, r, mat, scale=(1, 1, 1), segs=(20, 14), cut=None, rot=None):
        M = Matrix.Translation(c) @ (rot.to_matrix().to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*scale, 1))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs[0], v_segments=segs[1], radius=r, matrix=M)
        vs = res['verts']
        if cut is not None:  # keep only the part above a local height (a helmet shell)
            kill = [v for v in vs if (M.inverted() @ v.co).z < cut]
            bmesh.ops.delete(self.bm, geom=kill, context='VERTS')
            vs = [v for v in vs if v.is_valid]
        self._tag(vs, mat)

    def capsule(self, c, r, length, mat, scale=(1, 1, 1)):
        c = Vector(c); S = Matrix.Diagonal((*scale, 1))
        r0 = bmesh.ops.create_cone(self.bm, cap_ends=False, segments=20, radius1=r, radius2=r, depth=length, matrix=Matrix.Translation(c) @ S)
        r1 = bmesh.ops.create_uvsphere(self.bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation(c + Vector((0, 0, length / 2 * scale[2]))) @ S)
        r2 = bmesh.ops.create_uvsphere(self.bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation(c - Vector((0, 0, length / 2 * scale[2]))) @ S)
        self._tag(r0['verts'] + r1['verts'] + r2['verts'], mat)

    def fan(self, length, spread_deg, mat, segs=32, z=0.0):
        half = math.radians(spread_deg) / 2
        v0 = self.bm.verts.new((0, 0, z)); ring = []
        for i in range(segs + 1):
            a = -half + 2 * half * i / segs
            ring.append(self.bm.verts.new((length * math.cos(a), length * math.sin(a), z)))
        for i in range(segs): self.bm.faces.new((v0, ring[i], ring[i + 1]))
        self._tag(None, mat)

    def ring(self, r_in, r_out, mat, segs=48, z=0.0, c=(0, 0)):
        inner = [self.bm.verts.new((c[0] + r_in * math.cos(2 * math.pi * i / segs), c[1] + r_in * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
        outer = [self.bm.verts.new((c[0] + r_out * math.cos(2 * math.pi * i / segs), c[1] + r_out * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
        for i in range(segs):
            j = (i + 1) % segs
            self.bm.faces.new((inner[i], outer[i], outer[j], inner[j]))
        self._tag(None, mat)

    def disc(self, r, mat, segs=40, z=0.0, c=(0, 0)):
        vs = [self.bm.verts.new((c[0] + r * math.cos(2 * math.pi * i / segs), c[1] + r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)]
        self.bm.faces.new(vs); self._tag(None, mat)

    def poly(self, pts, mat, z=0.0):
        if len(pts) < 3: return
        vs = [self.bm.verts.new((x, y, z)) for x, y in pts]
        try: self.bm.faces.new(vs); self._tag(None, mat)
        except (ValueError, TypeError): pass

    def strip(self, a, b, w, mat, z=0.0):
        a, b = Vector((*a, z)), Vector((*b, z)); d = (b - a)
        if d.length < 1e-5: return
        n = Vector((-d.y, d.x, 0)).normalized() * w / 2
        vs = [self.bm.verts.new(p) for p in (a - n, b - n, b + n, a + n)]
        self.bm.faces.new(vs); self._tag(None, mat)

    def to_object(self, name, parent=None, smooth=True, coll=None, shadow=True):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me); self.bm.free()
        for m in self.mats: me.materials.append(m)
        if smooth:
            me.shade_smooth()
            try: me.set_sharp_from_angle(angle=math.radians(38))
            except Exception: pass
        ob = bpy.data.objects.new(name, me)
        (coll or bpy.context.scene.collection).objects.link(ob)
        if parent: ob.parent = parent
        if not shadow:
            try: ob.visible_shadow = False
            except Exception: pass
        return ob


def empty(name, parent=None, loc=(0, 0, 0), coll=None):
    e = bpy.data.objects.new(name, None); e.empty_display_size = 0.1
    (coll or bpy.context.scene.collection).objects.link(e)
    e.parent = parent; e.location = loc
    return e


# ---------------------------------------------------------------- people
def ik(S, H, L1, L2, pole):
    S, H, pole = Vector(S), Vector(H), Vector(pole)
    d0 = H - S; d = min(d0.length, L1 + L2 - 1e-3); dr = d0.normalized()
    a = (L1 * L1 - L2 * L2 + d * d) / (2 * d); h = math.sqrt(max(0.0, L1 * L1 - a * a))
    p = (pole - dr * pole.dot(dr)).normalized()
    return S + dr * a + p * h


def rifle(mb, M, style='m4', o=Vector((0, 0, 0))):
    """Rifle along +X. style 'm4' (operator) or 'ak' (threat)."""
    P = lambda x, y, z: o + Vector((x, y, z))
    blk, met = M['poly'], M['metal']
    if style == 'm4':
        mb.box((0.26, 0.046, 0.07), P(0.1, 0, 0), met, bev=0.006)               # receiver
        mb.box((0.25, 0.056, 0.064), P(0.345, 0, 0.004), blk, bev=0.01)          # handguard
        for i in range(11): mb.box((0.012, 0.03, 0.01), P(0.0 + i * 0.045, 0, 0.042), met, bev=0.002)  # top rail
        mb.cyl(P(0.47, 0, 0.004), P(0.56, 0, 0.004), 0.011, 0.011, met, 10)       # barrel
        mb.cyl(P(0.555, 0, 0.004), P(0.74, 0, 0.004), 0.021, 0.021, blk, 18)     # suppressor
        mb.cyl(P(0.735, 0, 0.004), P(0.742, 0, 0.004), 0.019, 0.012, met, 18)
        mb.box((0.045, 0.034, 0.14), P(0.13, 0, -0.095), blk, rot=Euler((0, 0.2, 0)), bev=0.005)  # magazine
        mb.box((0.035, 0.032, 0.09), P(0.0, 0, -0.07), blk, rot=Euler((0, -0.35, 0)), bev=0.006)  # grip
        mb.box((0.19, 0.04, 0.06), P(-0.16, 0, -0.012), blk, rot=Euler((0, -0.06, 0)), bev=0.012)  # stock
        mb.box((0.02, 0.046, 0.12), P(-0.255, 0, -0.025), M['sole'], bev=0.006)
        mb.cyl(P(-0.02, 0, -0.005), P(-0.08, 0, -0.008), 0.012, 0.012, met, 10)
        mb.cyl(P(0.08, 0, 0.074), P(0.165, 0, 0.074), 0.022, 0.022, blk, 18)     # red-dot optic
        mb.cyl(P(0.165, 0, 0.074), P(0.17, 0, 0.074), 0.02, 0.02, M['lens'], 18)
        mb.box((0.05, 0.03, 0.03), P(0.12, 0, 0.05), met, bev=0.004)
        mb.cyl(P(0.0, 0, 0.074), P(0.06, 0, 0.074), 0.017, 0.017, blk, 16)     # magnifier
        mb.box((0.075, 0.042, 0.036), P(0.33, 0, 0.066), M['tanpoly'], bev=0.006)  # IR aiming laser
        mb.cyl(P(0.3, -0.04, 0.0), P(0.38, -0.04, 0.0), 0.015, 0.015, blk, 14)  # weapon light
        mb.cyl(P(0.38, -0.04, 0.0), P(0.385, -0.04, 0.0), 0.014, 0.014, M['lens'], 14)
        mb.box((0.035, 0.03, 0.05), P(0.43, 0, -0.045), blk, bev=0.006)          # vertical grip
    else:
        mb.box((0.28, 0.044, 0.07), P(0.1, 0, 0), met, bev=0.006)
        mb.box((0.2, 0.05, 0.06), P(0.33, 0, -0.004), M['akwood'], bev=0.012)
        mb.cyl(P(0.43, 0, 0.012), P(0.62, 0, 0.012), 0.011, 0.011, met, 10)
        mb.cyl(P(0.25, 0, 0.042), P(0.42, 0, 0.042), 0.012, 0.012, met, 10)
        for k in range(5):
            mb.box((0.044, 0.032, 0.035), P(0.15 + 0.008 * k, 0, -0.06 - 0.032 * k), met, rot=Euler((0, 0.18 + 0.12 * k, 0)), bev=0.004)
        mb.box((0.035, 0.032, 0.09), P(0.0, 0, -0.07), M['akwood'], rot=Euler((0, -0.35, 0)), bev=0.006)
        mb.box((0.22, 0.04, 0.06), P(-0.16, 0, -0.03), M['akwood'], rot=Euler((0, -0.12, 0)), bev=0.012)


class Actor:
    pass


FIG_N = [0]
# person rig, in metres (facing +X, Z up): hip joints, thigh and shin, ankle above the sole, waist and neck pivots
HIP = (0.1, 0.93)
THIGH = Vector((0.012, 0, -0.44))
ANKLE = Vector((-0.008, 0, -0.43))   # from the knee; the sole is 0.076 below the ankle
SOLE = 0.076
UPPER_Z = 0.97
NECK = Vector((0.005, 0, 1.58))


def make_person(kind, n, coll, night=False, hcol=None):
    """Builds a person as a small rig of empties with rigid mesh parts. Facing +X."""
    M = MATS; idx = FIG_N[0]; FIG_N[0] += 1
    A = Actor(); A.kind = kind
    root = empty(f'{kind}{idx}', coll=coll); bob = empty('bob', root, coll=coll)
    skin = M[f'skin{idx % 4}']
    if kind == 'o':
        top, pants = M['multicam'], M['multicam']
    elif kind == 'h':
        top, pants = M[f'threat_top{idx % 3}'], M['threat_pants']
    else:
        top, pants = M[f'civ_top{idx % 5}'], M[f'civ_pants{idx % 4}']
    hand = M['glove'] if kind == 'o' else skin
    legs = []; A.ankles = []
    for side in (-1, 1):
        hip = empty('hip', bob, (0, side * 0.1, 0.93), coll)
        mb = MB()
        mb.cyl((0, 0, 0.04), (0.012, 0, -0.44), 0.092, 0.064, pants, 18)
        mb.sphere((0.012, 0, -0.44), 0.066, pants, segs=(16, 10))
        if kind == 'o':
            mb.box((0.05, 0.075, 0.17), (0.03, side * 0.075, -0.16), M['gear'], rot=Euler((side * 0.08, 0, 0)), bev=0.012)  # thigh pouch
        mb.to_object('thigh', hip, coll=coll)
        knee = empty('knee', hip, (0.012, 0, -0.44), coll)
        mb = MB()
        mb.cyl((0, 0, 0), (-0.012, 0, -0.38), 0.064, 0.05, pants, 18)
        if kind == 'o':
            mb.sphere((0.055, 0, -0.03), 0.07, M['pad'], scale=(0.6, 1.0, 1.2), segs=(16, 10))
        bc = M['boot'] if kind == 'o' else (M['sole'] if kind == 'h' else M['boot'])
        mb.cyl((-0.012, 0, -0.33), (-0.005, 0, -0.43), 0.056, 0.058, bc, 16)
        mb.to_object('shin', knee, coll=coll)
        # the foot is its own part, hinged at the ankle, so it can stay flat on the floor or roll over heel and toe
        ankle = empty('ankle', knee, ANKLE, coll); mb = MB(); o = -ANKLE
        mb.sphere(o + Vector((0.003, 0, 0.0)), 0.057, bc, segs=(14, 10))
        mb.box((0.25, 0.11, 0.09), o + Vector((0.05, 0, -0.45)), bc, bev=0.03)
        mb.sphere(o + Vector((0.155, 0, -0.455)), 0.055, bc, scale=(1, 1, 0.8), segs=(14, 8))
        mb.box((0.28, 0.118, 0.026), o + Vector((0.055, 0, -0.493)), M['sole'], bev=0.008)
        mb.to_object('foot', ankle, coll=coll)
        legs.append((hip, knee)); A.ankles.append(ankle)
    mb = MB()
    mb.sphere((0, 0, 0.97), 0.16, pants, scale=(0.85, 1.15, 0.75))
    mb.capsule((0, 0, 1.25), 0.16, 0.34, top, scale=(0.78, 1.2, 1.0))
    mb.cyl((0, 0, 1.5), (0.005, 0, 1.61), 0.06, 0.052, skin, 14)
    head = Vector((0.01, 0, 1.67)); hb = MB()  # the head and what is on it turn at the neck
    hb.sphere(head, 0.105, skin, scale=(1.05, 0.95, 1.15), segs=(24, 16))
    hb.cyl(head + Vector((0.1, 0, -0.005)), head + Vector((0.135, 0, -0.03)), 0.02, 0.008, skin, 8)
    for s in (-1, 1): hb.sphere(head + Vector((-0.005, s * 0.1, 0)), 0.024, skin, scale=(0.6, 0.5, 1.0), segs=(10, 8))
    for s in (-1, 1): mb.sphere((0, s * 0.21, 1.47), 0.078, top, segs=(16, 12))
    H = lambda x, y, z: head + Vector((x, y, z))
    if kind == 'o':
        mb.box((0.07, 0.3, 0.34), (0.135, 0, 1.28), M['gear'], bev=0.03)        # front plate bag
        mb.box((0.07, 0.31, 0.36), (-0.135, 0, 1.29), M['gear'], bev=0.03)      # back plate bag
        mb.box((0.29, 0.41, 0.16), (0, 0, 1.15), M['gear'], bev=0.07)            # cummerbund
        for s in (-1, 1): mb.box((0.28, 0.055, 0.03), (0, s * 0.11, 1.47), M['gear'], rot=Euler((s * 0.25, 0, 0)), bev=0.01)
        for y in (-0.08, 0, 0.08):
            mb.box((0.062, 0.074, 0.13), (0.19, y, 1.17), M['gear'], bev=0.012)
            mb.box((0.03, 0.062, 0.05), (0.19, y, 1.25), M['poly'], bev=0.006)
        mb.box((0.045, 0.19, 0.08), (0.18, 0, 1.36), M['gear'], bev=0.01)        # admin pouch
        mb.box((0.072, 0.08, 0.16), (-0.19, 0.09, 1.31), M['gear'], bev=0.012)  # radio
        mb.cyl((-0.2, 0.1, 1.39), (-0.235, 0.13, 1.86), 0.006, 0.003, M['poly'], 6)
        mb.box((0.05, 0.08, 0.13), (-0.19, -0.1, 1.2), M['gear'], bev=0.012)    # pouch
        mb.box((0.28, 0.39, 0.055), (0, 0, 1.0), M['gear'], bev=0.05)            # belt
        mb.box((0.06, 0.06, 0.1), (-0.06, 0.17, 1.0), M['gear'], bev=0.01)
        mb.box((0.06, 0.06, 0.1), (-0.06, -0.17, 1.0), M['gear'], bev=0.01)
        hb.sphere(H(-0.005, 0, 0.02), 0.13, M['helmet'], scale=(1.07, 1.03, 1.0), segs=(28, 18), cut=-0.005)
        for s in (-1, 1):
            hb.box((0.12, 0.014, 0.024), H(-0.005, s * 0.13, 0.0), M['poly'], bev=0.004)
            hb.cyl(H(-0.01, s * 0.105, -0.035), H(-0.01, s * 0.142, -0.035), 0.047, 0.047, M['poly'], 18)
            hb.box((0.06, 0.006, 0.035), H(-0.05, s * 0.134, 0.07), M[f'id{n}'] if str(n) in ('1', '2', '3', '4') else M['idb'], bev=0.002)
        hb.box((0.04, 0.05, 0.035), H(0.125, 0, 0.07), M['poly'], bev=0.005)    # shroud
        hb.box((0.055, 0.075, 0.055), H(-0.13, 0, 0.07), M['poly'], bev=0.01)  # battery pack
        hb.cyl(H(-0.04, 0, 0.13), H(-0.04, 0, 0.16), 0.014, 0.012, M['poly'], 12)  # IR strobe
        if night:  # quad-tube night vision down over the eyes
            hb.box((0.04, 0.12, 0.03), H(0.135, 0, 0.035), M['poly'], bev=0.006)
            for y in (-0.058, -0.022, 0.022, 0.058):
                hb.cyl(H(0.12, y, 0.01), H(0.2, y * 1.08, 0.01), 0.017, 0.017, M['poly'], 14)
                hb.cyl(H(0.2, y * 1.08, 0.01), H(0.205, y * 1.08, 0.01), 0.015, 0.015, M['lens'], 14)
        else:      # flipped up on the helmet, glasses on
            hb.box((0.04, 0.12, 0.03), H(0.12, 0, 0.12), M['poly'], bev=0.006)
            for y in (-0.058, -0.022, 0.022, 0.058):
                hb.cyl(H(0.1, y, 0.135), H(0.13, y, 0.2), 0.016, 0.016, M['poly'], 12)
            hb.box((0.022, 0.17, 0.034), H(0.105, 0, 0.012), M['metal'], bev=0.008)
    elif kind == 'h':
        mb.box((0.26, 0.34, 0.24), (0.03, 0, 1.22), M['threat_rig'], bev=0.03)
        for y in (-0.09, 0, 0.09): mb.box((0.06, 0.075, 0.12), (0.17, y, 1.17), M['threat_rig'], bev=0.012)
        hb.sphere(H(-0.005, 0, 0.02), 0.117, M['shemagh'], scale=(1.05, 1.0, 1.0), segs=(22, 12), cut=-0.02)
        hb.cyl(H(0.0, 0, -0.11), H(0.01, 0, -0.04), 0.1, 0.105, M['shemagh'], 20)
        hb.sphere(H(-0.06, 0, -0.06), 0.07, M['shemagh'], scale=(1, 1.3, 1.1), segs=(14, 10))
    else:
        hb.sphere(H(-0.012, 0, 0.022), 0.113, M['hair'], scale=(1.05, 1.0, 1.0), segs=(20, 12), cut=-0.03)
    # the upper body turns at the waist (against the hips), the head at the neck
    upper = empty('upper', bob, (0, 0, UPPER_Z), coll)
    body = mb.to_object('body', upper, coll=coll); body.location = (0, 0, -UPPER_Z)
    headE = empty('head', upper, NECK - Vector((0, 0, UPPER_Z)), coll)
    hb.to_object('head', headE, coll=coll).location = -NECK

    arms = empty('arms', upper, (0, 0, 1.47 - UPPER_Z), coll)
    A.arm_swing = []
    sleeve = top
    SH = [Vector((0, 0.21, 0)), Vector((0, -0.21, 0))]
    mb = MB()
    if kind == 'c':
        mb.to_object('none', arms, coll=coll)
        for i, sd in ((0, 1), (1, -1)):
            sw = empty('arm', arms, SH[i], coll); mb2 = MB()
            e = Vector((0.02, sd * 0.03, -0.29)); h = Vector((0.05, sd * 0.03, -0.55))
            mb2.cyl((0, 0, 0), e, 0.058, 0.048, sleeve, 14); mb2.sphere(e, 0.048, sleeve, segs=(12, 8))
            mb2.cyl(e, h, 0.046, 0.038, skin, 14)
            mb2.sphere(h + Vector((0, 0, -0.03)), 0.042, skin, scale=(1, 0.8, 1.2), segs=(12, 8))
            mb2.to_object('arm', sw, coll=coll); A.arm_swing.append(sw)
    else:
        ro = Vector((0.08, -0.06, -0.08))
        rifle(mb, M, 'm4' if kind == 'o' else 'ak', ro)
        grip = Vector((0.08, -0.06, -0.15)); fore = Vector((0.43, -0.04, -0.12)) if kind == 'o' else Vector((0.36, -0.05, -0.09))
        eR = ik(SH[1], grip, 0.29, 0.28, Vector((-0.4, -0.6, -1))); eL = ik(SH[0], fore, 0.29, 0.28, Vector((-0.2, 0.8, -1)))
        for s, e, h in ((SH[1], eR, grip), (SH[0], eL, fore)):
            mb.cyl(s, e, 0.064, 0.052, sleeve, 16); mb.sphere(e, 0.053, sleeve, segs=(14, 10))
            mb.cyl(e, h, 0.051, 0.041, sleeve if kind == 'o' else skin, 16)
            mb.sphere(h, 0.047, hand, scale=(1.2, 0.9, 1.0), segs=(14, 10))
            if kind == 'o':
                band = s.lerp(e, 0.45); d = (e - s).normalized() * 0.025
                mb.cyl(band - d, band + d, 0.067, 0.067, M[f'id{n}'] if str(n) in ('1', '2', '3', '4') else M['idb'], 16)
        mb.to_object('arms', arms, coll=coll)
    A.root, A.bob, A.legs, A.arms, A.upper, A.head = root, bob, legs, arms, upper, headE
    A.muzzle = empty('muzzle', arms, (0.08 + 0.75, -0.06, -0.08 + 0.004), coll) if kind != 'c' else None
    A.light_at = empty('light', arms, (0.08 + 0.39, -0.1, -0.08), coll) if kind == 'o' else None
    A.laser_at = empty('laser', arms, (0.08 + 0.37, -0.06, -0.08 + 0.066), coll) if kind == 'o' else None
    # markers above the head
    A.marker = None
    if kind == 'h':
        mb = MB(); mb.sphere((0, 0, 0), 0.1, M['threat_mark'], scale=(1, 1, 1.4), segs=(4, 2))
        A.marker = mb.to_object('mark', root, smooth=False, coll=coll, shadow=False); A.marker.location = (0, 0, 2.2)
    elif kind == 'c':
        mb = MB(); mb.box((0.15, 0.15, 0.15), (0, 0, 0), M['civ_mark'], bev=0.01)
        A.marker = mb.to_object('mark', root, smooth=False, coll=coll, shadow=False); A.marker.location = (0, 0, 2.1)
    A.objects = [o for o in coll.objects if _is_child(o, root)]
    return A


def _is_child(o, root):
    p = o
    while p:
        if p == root: return True
        p = p.parent
    return False


def make_dog(coll, hostile=False):
    M = MATS; A = Actor(); A.kind = 'dog'
    root = empty('dog', coll=coll); bob = empty('bob', root, coll=coll)
    fur = M['fur']; dark = M['fur_dark']
    mb = MB()
    mb.cyl((-0.26, 0, 0.57), (0.26, 0, 0.58), 0.13, 0.15, fur, 20)
    mb.sphere((-0.26, 0, 0.57), 0.13, fur, segs=(16, 10)); mb.sphere((0.26, 0, 0.58), 0.15, fur, segs=(16, 10))
    if not hostile:
        mb.cyl((-0.08, 0, 0.58), (0.2, 0, 0.59), 0.165, 0.175, M['k9vest'], 20)
        mb.box((0.12, 0.08, 0.05), (0.05, 0, 0.77), M['k9vest'], bev=0.01)
    mb.cyl((0.32, 0, 0.62), (0.44, 0, 0.82), 0.09, 0.07, fur, 14)
    hd = Vector((0.47, 0, 0.86))
    mb.sphere(hd, 0.1, fur, scale=(1.1, 0.9, 0.95), segs=(16, 12))
    mb.cyl(hd + Vector((0.06, 0, -0.03)), hd + Vector((0.2, 0, -0.05)), 0.055, 0.035, dark, 12)
    for s in (-1, 1): mb.cyl(hd + Vector((-0.02, s * 0.05, 0.06)), hd + Vector((-0.03, s * 0.07, 0.17)), 0.035, 0.005, dark, 8)
    mb.to_object('dogbody', bob, coll=coll)
    tail = empty('tail', bob, (-0.38, 0, 0.62), coll)
    mb = MB(); mb.cyl((0, 0, 0), (-0.25, 0, 0.12), 0.03, 0.015, fur, 8); mb.to_object('tail', tail, coll=coll)
    legs = []
    for x, y in ((0.22, 0.08), (0.22, -0.08), (-0.22, 0.08), (-0.22, -0.08)):
        h = empty('dleg', bob, (x, y, 0.52), coll); mb = MB()
        mb.cyl((0, 0, 0.04), (0.01, 0, -0.28), 0.045, 0.03, fur, 10)
        mb.cyl((0.01, 0, -0.28), (0.0, 0, -0.5), 0.028, 0.024, fur, 10)
        mb.sphere((0.02, 0, -0.51), 0.03, dark, scale=(1.4, 1, 0.6), segs=(10, 6))
        mb.to_object('dleg', h, coll=coll); legs.append(h)
    A.root, A.bob, A.dlegs, A.tail, A.marker, A.muzzle = root, bob, legs, tail, None, None
    A.objects = [o for o in coll.objects if _is_child(o, root)]
    return A


def make_drone(coll, hostile=False):
    M = MATS; A = Actor(); A.kind = 'drone'
    root = empty('drone', coll=coll)
    mb = MB()
    mb.box((0.3, 0.16, 0.08), (0, 0, 0), M['drone'], bev=0.02)
    mb.sphere((0.15, 0, -0.05), 0.045, M['poly'], segs=(14, 10)); mb.cyl((0.18, 0, -0.05), (0.195, 0, -0.05), 0.03, 0.03, M['lens'], 14)
    rot = []
    for x, y in ((0.28, 0.28), (0.28, -0.28), (-0.28, 0.28), (-0.28, -0.28)):
        mb.cyl((0, 0, 0), (x, y, 0.01), 0.018, 0.014, M['drone'], 10)
        mb.cyl((x, y, -0.01), (x, y, 0.05), 0.03, 0.03, M['metal'], 14)
    mb.box((0.02, 0.06, 0.03), (-0.15, 0, 0.04), M['threat_mark' if hostile else 'civ_mark'], bev=0.004)
    mb.to_object('dronebody', root, coll=coll)
    for x, y in ((0.28, 0.28), (0.28, -0.28), (-0.28, 0.28), (-0.28, -0.28)):
        e = empty('rotor', root, (x, y, 0.055), coll); mb = MB(); mb.disc(0.16, M['rotor'], segs=32)
        mb.box((0.3, 0.025, 0.004), (0, 0, 0.002), M['poly'], bev=0.0)
        mb.to_object('rotor', e, smooth=False, coll=coll, shadow=False); rot.append(e)
    A.root, A.rotors, A.marker, A.muzzle = root, rot, None, None
    A.objects = [o for o in coll.objects if _is_child(o, root)]
    return A


# ---------------------------------------------------------------- scene geometry
def ease(k): return 2 * k * k if k < 0.5 else 1 - (-2 * k + 2) ** 2 / 2


def kf(p, t):
    if not p: return (0, 0, 0, 0)
    g = lambda q, i: q[i] if len(q) > i and q[i] is not None else 0
    if t <= p[0][0]: return (p[0][1], p[0][2], p[0][3], g(p[0], 4))
    for a, b in zip(p, p[1:]):
        if t <= b[0]:
            k = ease(min(1, max(0, (t - a[0]) / max(1e-6, b[0] - a[0]))))
            d = ((b[3] - a[3]) % 360 + 540) % 360 - 180
            return (a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + d * k, g(a, 4) + (g(b, 4) - g(a, 4)) * k)
    l = p[-1]; return (l[1], l[2], l[3], g(l, 4))


def within(t, rs): return any(a <= t < b for a, b in (rs or []))


def W(x, y): return ((x - 240) * PX, -(y - 150) * PX)


class Ctx:
    pass


def wall(C, x1, y1, x2, y2, h, th, z0=0.0, mat=None):
    d = Vector((x2 - x1, y2 - y1, 0)); L = d.length
    if L < 0.01: return
    mb = MB(); ang = math.atan2(d.y, d.x)
    mb.box((L + th, th, h), ((x1 + x2) / 2, (y1 + y2) / 2, z0 + h / 2), mat or MATS['wall'], rot=Euler((0, 0, ang)), bev=0.006)
    ob = mb.to_object('wall', coll=C.coll, smooth=False)
    mb = MB(); mb.box((L + th, th, 0.02), ((x1 + x2) / 2, (y1 + y2) / 2, z0 + h + 0.01), MATS['walltop'], rot=Euler((0, 0, ang)), bev=0.0)
    cap = mb.to_object('walltop', coll=C.coll, smooth=False)
    C.walls.append({'ob': ob, 'cap': cap, 'c': Vector(((x1 + x2) / 2, (y1 + y2) / 2, z0 + h / 2)), 'n': Vector((-d.y / L, d.x / L, 0)), 'h': h})


def room_segs(r):
    x, y, w, h = r[:4]; ds = r[4] if len(r) > 4 else ''
    doors = []
    for d in (ds or '').split(','):
        if not d: continue
        side, rg = d.split(':'); a, b = map(float, rg.split('-'))
        doors.append((side, min(a, b), max(a, b)))
    out = []

    def side(k, fixed, lo, hi, horiz):
        cur = lo
        for _, a, b in sorted([d for d in doors if d[0] == k], key=lambda q: q[1]):
            out.append((cur, fixed, a, fixed) if horiz else (fixed, cur, fixed, a)); cur = b
        out.append((cur, fixed, hi, fixed) if horiz else (fixed, cur, fixed, hi))
    side('t', y, x, x + w, True); side('b', y + h, x, x + w, True); side('l', x, y, y + h, False); side('r', x + w, y, y + h, False)
    return out, doors


def text_mat(mat):
    """Opaque emissive copy of a glow colour (blended text can sort behind its own plate)."""
    if mat.name == 'badgetxt': return mat
    key = 'txt_' + mat.name
    if key in MATS: return MATS[key]
    em = next((n for n in mat.node_tree.nodes if n.type == 'EMISSION'), None)
    rgb = tuple(em.inputs['Color'].default_value[:3]) if em else (0.9, 0.92, 0.9)
    return mat_basic(key, rgb, 0.6, emit=rgb, emit_str=1.6, ghost=False)


def text_obj(C, s, loc, size, mat, plate=True):
    cu = bpy.data.curves.new('label', 'FONT'); cu.body = s; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    cu.extrude = size * 0.03; cu.offset = size * 0.035
    ob = bpy.data.objects.new('label', cu); C.coll.objects.link(ob); ob.location = loc
    ob.data.materials.append(text_mat(mat))
    try: ob.visible_shadow = False
    except Exception: pass
    con = ob.constraints.new('TRACK_TO'); con.target = C.cam; con.track_axis = 'TRACK_Z'; con.up_axis = 'UP_Y'
    if isinstance(plate, bpy.types.Material):
        mb = MB(); mb.disc(size * 0.78, plate, segs=40, z=-0.02); mb.to_object('disc', ob, smooth=False, coll=C.coll, shadow=False)
    elif plate:
        w = max(0.5, len(s) * size * 0.62 + size * 0.7); h = size * 1.6
        mb = MB(); mb.box((w, h, 0.002), (0, 0, -0.01), MATS['badge_bg'], bev=0.0)
        pl = mb.to_object('plate', ob, smooth=False, coll=C.coll, shadow=False)
    return ob


def build_plan(C, S):
    M = MATS
    for r in S.get('rooms', []):
        x, y, w, h = r[:4]; (cx, cy) = W(x + w / 2, y + h / 2)
        mb = MB(); mb.box((w * PX, h * PX, 0.02), (cx, cy, -0.004), M['floor'], bev=0.0); mb.to_object('floor', coll=C.coll, smooth=False)
        segs, doors = room_segs(r)
        for s in segs:
            a, b = W(s[0], s[1]); c, d = W(s[2], s[3]); wall(C, a, b, c, d, WALL_H, 0.2)
        for side, lo, hi in doors:  # door frames and lintels
            if side in 'tb':
                yy = y if side == 't' else y + h
                p1, p2 = W(lo, yy), W(hi, yy)
            else:
                xx = x if side == 'l' else x + w
                p1, p2 = W(xx, lo), W(xx, hi)
            mb = MB(); dvec = Vector((p2[0] - p1[0], p2[1] - p1[1], 0)); L = dvec.length; ang = math.atan2(dvec.y, dvec.x)
            if L > 1.6: continue  # wide openings have no frame
            for pp in (p1, p2): mb.box((0.06, 0.24, 2.05), (pp[0], pp[1], 1.025), M['wood'], rot=Euler((0, 0, ang)), bev=0.006)
            mb.box((L + 0.12, 0.24, 0.3), ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, 2.2), M['wall'], rot=Euler((0, 0, ang)), bev=0.004)
            mb.to_object('doorframe', coll=C.coll, smooth=False)
    for ri in S.get('roofs', []):
        x, y, w, h = S['rooms'][ri][:4]; cx, cy = W(x + w / 2, y + h / 2)
        mb = MB(); mb.box((w * PX + 0.2, h * PX + 0.2, 0.18), (cx, cy, WALL_H + 0.09), M['glassroof'], bev=0.01); mb.to_object('roof', coll=C.coll, smooth=False)
    for w_ in S.get('walls', []):
        a, b = W(w_[0], w_[1]); c, d = W(w_[2], w_[3]); thin = len(w_) > 4 and w_[4] and w_[4] <= 2
        wall(C, a, b, c, d, 0.12 if thin else WALL_H, 0.08 if thin else 0.2)
    for f in S.get('fills', []):
        if f.get('col') == '#000': C.night = True; continue
        pts = [W(x, y) for x, y in f['pts']]
        c = col(f.get('col', 'y')); op = min(0.5, (f.get('op') or 0.14) * (1.4 if f.get('col') == 'm' else 2.2))
        if C.night_guess: op *= 0.4
        mb = MB(); mb.poly(pts, mat_glow(uid('fill'), c, 0.8, op), z=0.012)
        ob = mb.to_object('fill', coll=C.coll, smooth=False, shadow=False)
        if f.get('t'): C.timed.append((ob, f['t']))
        if f.get('col') == 'm' and S.get('mass'):
            xs = [p[0] for p in f['pts']]; ys = [p[1] for p in f['pts']]
            x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
            if (x1 - x0) * (y1 - y0) > 3000 and len(f['pts']) == 4:
                cx, cy = W((x0 + x1) / 2, (y0 + y1) / 2); hgt = 3.2 + ((x0 * 7 + y0 * 3) % 3) * 3.2
                mb = MB(); mb.box(((x1 - x0) * PX - 0.3, (y1 - y0) * PX - 0.3, hgt), (cx, cy, hgt / 2), M['wall'], bev=0.02)
                for fl in range(1, int(hgt / 3.2)): mb.box(((x1 - x0) * PX - 0.26, (y1 - y0) * PX - 0.26, 0.08), (cx, cy, fl * 3.2), M['walltop'], bev=0)
                mb.to_object('mass', coll=C.coll, smooth=False)
    for l in S.get('thin', []):
        a, b = W(l[0], l[1]); c, d = W(l[2], l[3]); cc = col(l[4] if len(l) > 4 and l[4] else 'm')
        mb = MB(); m = mat_glow(uid('line'), cc, 1.2, 0.8)
        if len(l) > 6 and l[6]:
            v = Vector((c - a, d - b)); L = v.length; n = max(1, int(L / 0.3))
            for i in range(n):
                p0 = Vector((a, b)) + v * (i / n); p1 = Vector((a, b)) + v * ((i + 0.6) / n); mb.strip(p0, p1, 0.03, m, 0.03)
        else:
            mb.strip((a, b), (c, d), 0.03, m, 0.03)
        mb.to_object('line', coll=C.coll, smooth=False, shadow=False)
        if (len(l) > 5 and (l[5] or 0) >= 4) and (len(l) <= 4 or l[4] in ('w', None, '')): wall(C, a, b, c, d, 1.6, 0.1)
    for bx in S.get('boxes', []):
        cx, cy = W(bx[0] + bx[2] / 2, bx[1] + bx[3] / 2); lbl = (bx[4] if len(bx) > 4 and bx[4] else '').lower()
        hgt = 9 if 'tower' in lbl else 1.9 if 'vehicle' in lbl else 2.6 if 'aircraft' in lbl else 0.3 if 'stairs' in lbl else 1.0
        mat = M['vehicle'] if ('vehicle' in lbl or 'aircraft' in lbl) else M['wall'] if 'tower' in lbl else M['wood']
        mb = MB(); mb.box((bx[2] * PX, bx[3] * PX, hgt), (cx, cy, hgt / 2), mat, bev=0.04 if hgt < 3 else 0.02); mb.to_object('box', coll=C.coll, smooth=False)
        if len(bx) > 4 and bx[4]: text_obj(C, bx[4], (cx, cy, hgt + 0.5), 0.22, M['lbl'])
    for lb in S.get('labels', []):
        if lb[0] is not None: continue
        a, b = W(lb[2], lb[3]); text_obj(C, lb[4], (a, b, 2.75), 0.2, mat_glow(uid('lbl'), col(lb[5] if len(lb) > 5 and lb[5] else 'i'), 2.5))
    for mk in S.get('marks', []):
        a, b = W(mk[1], mk[2]); x = mk[3] == 'x'
        ob = text_obj(C, 'X' if x else 'CLEAR', (a, b, 2.9), 0.3, mat_glow('mark_' + ('x' if x else 'ok'), col('r' if x else 'g'), 3))
        C.timed.append((ob, [mk[0], 1e9]))


def build_m3(C, S):
    M = MATS; F = S.get('fh', FLOOR_H); w, d = S['w'], S['d']
    def slab(lv):
        z = lv * F; mb = MB(); mb.box((w, d, 0.22), (0, 0, z - 0.11), M['slab'], bev=0.0)
        ob = mb.to_object('slab', coll=C.coll, smooth=False)
        for h in [h for h in S.get('holes', []) if h[0] == lv]:
            mb = MB(); mb.box((h[3], h[4], 0.6), (h[1], -h[2], z - 0.11), M['slab'], bev=0.0)
            cut = mb.to_object('cut', coll=C.coll, smooth=False)
            mod = ob.modifiers.new('hole', 'BOOLEAN'); mod.object = cut; mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'
            cut.hide_render = True; cut.hide_viewport = True
    for lv in range(-1 if S.get('basement') else 0, S['levels']):
        z = lv * F
        if lv != 0 or S.get('basement'): slab(lv)
        else:
            mb = MB(); mb.box((w, d, 0.02), (0, 0, -0.004), M['floor'], bev=0.0); mb.to_object('floor', coll=C.coll, smooth=False)
        hW = F - 0.22
        if S.get('noOuter'): continue
        wall(C, -w / 2, d / 2, w / 2, d / 2, hW, 0.24, z)
        wall(C, -w / 2, d / 2, -w / 2, -d / 2, hW, 0.24, z)
        if S.get('open') != 'front': wall(C, -w / 2, -d / 2, w / 2, -d / 2, hW, 0.24, z)
        if not S.get('openRight'): wall(C, w / 2, d / 2, w / 2, -d / 2, hW, 0.24, z)
        else:
            mb = MB(); mb.box((0.24, d, 0.3), (w / 2, 0, z + 0.15), M['wall']); mb.to_object('kerb', coll=C.coll, smooth=False)
        if S.get('open') == 'front':
            mb = MB(); mb.box((w, 0.24, 0.3), (0, -d / 2, z + 0.15), M['wall']); mb.to_object('kerb', coll=C.coll, smooth=False)
    if not S.get('noRoof'): slab(S['levels'])
    for w_ in S.get('walls', []):
        lv, x1, z1, x2, z2 = w_[:5]; h = w_[5] if len(w_) > 5 and w_[5] else F - 0.22; y0 = w_[6] if len(w_) > 6 and w_[6] else 0
        th = w_[7] if len(w_) > 7 and w_[7] else 0.16
        wall(C, x1, -z1, x2, -z2, h, th, lv * F + y0)
    for st in S.get('stairs', []):
        lv, x, z, sw, ln, dr = st; n = 14; rise = F / n; run = ln / n; mb = MB()
        for i in range(n):
            off = -ln / 2 + run * (i + 0.5)
            size = (run, sw, rise * (i + 1)) if dr == 'x' else (sw, run, rise * (i + 1))
            mb.box(size, (x + off if dr == 'x' else x, -(z if dr == 'x' else z + off), lv * F + rise * (i + 1) / 2), M['step'], bev=0.01)
        mb.to_object('stairs', coll=C.coll, smooth=False)
    for e in S.get('extra', []):
        x, y, z, ew, eh, ed = e['box']
        if e.get('zone'):
            mb = MB(); mb.box((ew, ed, eh), (x, -z, y + eh / 2), mat_glow(uid('zone'), col(e['zone']), 0.6, e.get('op', 0.16)), bev=0)
            ob = mb.to_object('zone', coll=C.coll, smooth=False, shadow=False)
        else:
            mb = MB(); mb.box((ew, ed, eh), (x, -z, y + eh / 2), M['dark'] if e.get('dark') else M['wood'], bev=0.02)
            ob = mb.to_object('extra', coll=C.coll, smooth=False)
        if e.get('t'): C.timed.append((ob, e['t']))
        if e.get('label'): text_obj(C, e['label'], (x, -z, y + eh + 0.5), 0.22, M['lbl'])
    for lb in S.get('labels', []):
        text_obj(C, lb[3], (lb[0], -lb[2], lb[1]), 0.2, mat_glow(uid('lbl'), col(lb[4] if len(lb) > 4 and lb[4] else 'i'), 2.5))
    if S.get('ladder'):
        x1, z1, y1, x2, z2, y2 = S['ladder']; a = Vector((x1, -z1, y1)); b = Vector((x2, -z2, y2)); mb = MB()
        side = (b - a).cross(Vector((0, 0, 1))); side = side.normalized() * 0.22 if side.length > 1e-4 else Vector((0.22, 0, 0))
        for s in (-1, 1): mb.cyl(a + side * s, b + side * s, 0.025, 0.025, M['metal'], 8)
        n = int((b - a).length / 0.3)
        for i in range(1, n): p = a.lerp(b, i / n); mb.cyl(p - side, p + side, 0.015, 0.015, M['metal'], 8)
        mb.to_object('ladder', coll=C.coll)
    C.night = bool(S.get('night'))


# ---------------------------------------------------------------- the scene
def clear():
    for h in list(bpy.app.handlers.frame_change_pre):
        if getattr(h, '__name__', '') == 'cqb_pose': bpy.app.handlers.frame_change_pre.remove(h)
    sc = bpy.context.scene
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)
    for blk in (bpy.data.meshes, bpy.data.curves, bpy.data.lights, bpy.data.cameras):
        for x in list(blk):
            if x.users == 0: blk.remove(x)
    FIG_N[0] = 0
    return sc


def setup_world(sc, night):
    A = assets()
    w = sc.world or bpy.data.worlds.new('World'); sc.world = w; w.use_nodes = True; nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(A['hdri_night' if night else 'hdri_day'], check_existing=True)
    mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value[2] = math.radians(150)
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], env.inputs['Vector'])
    nt.links.new(env.outputs['Color'], bg.inputs['Color']); nt.links.new(bg.outputs[0], out.inputs['Surface'])
    bg.inputs['Strength'].default_value = 0.12 if night else 0.85


def render_settings(sc, res=(1280, 800), samples=8, night=False):
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try: sc.render.engine = eng; break
        except Exception: pass
    r = sc.render; r.resolution_x, r.resolution_y = res; r.resolution_percentage = 100; r.fps = FPS
    ee = sc.eevee
    for k, v in (('taa_render_samples', samples), ('use_raytracing', True), ('use_shadows', True), ('shadow_ray_count', 2), ('shadow_step_count', 8),
                 ('use_volumetric_shadows', True), ('volumetric_tile_size', '4'), ('volumetric_samples', 64), ('use_gtao', True),
                 ('fast_gi_method', 'GLOBAL_ILLUMINATION'), ('ray_tracing_method', 'SCREEN')):
        try: setattr(ee, k, v)
        except Exception: pass
    try: ee.ray_tracing_options.resolution_scale = '2'
    except Exception: pass
    for obj, k, v in ((r, 'use_motion_blur', True), (r, 'motion_blur_shutter', 0.3), (ee, 'use_motion_blur', True), (ee, 'motion_blur_shutter', 0.3)):
        try: setattr(obj, k, v)
        except Exception: pass
    vs = sc.view_settings
    try:
        vs.view_transform = 'AgX'; vs.look = 'AgX - Medium High Contrast'
    except Exception: pass
    vs.exposure = 0.0 if not night else 0.8
    try: r.use_lock_interface = True
    except Exception: pass
    r.film_transparent = False


def set_video_output(sc, path):
    r = sc.render; im = r.image_settings
    try: im.media_type = 'VIDEO'
    except Exception: pass
    im.file_format = 'FFMPEG'
    f = r.ffmpeg; f.format = 'MPEG4'; f.codec = 'H264'
    try: f.constant_rate_factor = 'HIGH'
    except Exception: pass
    try: f.ffmpeg_preset = 'GOOD'
    except Exception: pass
    f.audio_codec = 'NONE'
    r.filepath = path


def set_still_output(sc, path):
    im = sc.render.image_settings
    try: im.media_type = 'IMAGE'
    except Exception: pass
    im.file_format = 'JPEG'; im.quality = 92
    sc.render.filepath = path


def build_scene(rec, res=(1280, 800), samples=8):
    """rec: one entry of scenes3d.json. Returns a summary dict."""
    sc = clear()
    S = rec['S']; isM3 = rec['m3']
    night_guess = bool(S.get('night')) or any(f.get('col') == '#000' for f in S.get('fills', []))
    build_materials(night_guess)
    MATS['lbl'] = mat_glow('lbl', hex2rgb('EEF2EC'), 2.5)
    C = Ctx(); C.coll = bpy.data.collections.new('cqb'); sc.collection.children.link(C.coll)
    C.walls = []; C.timed = []; C.night = False; C.night_guess = night_guess
    cam_data = bpy.data.cameras.new('cam'); C.cam = bpy.data.objects.new('cam', cam_data); C.coll.objects.link(C.cam); sc.camera = C.cam
    (build_m3 if isM3 else build_plan)(C, S)
    night = C.night or night_guess
    # ground
    mb = MB(); gz = -FLOOR_H - 0.01 if (isM3 and S.get('basement')) else -0.02
    mb.box((90, 90, 0.02), (0, 0, gz), MATS['ground'], bev=0.0); mb.to_object('ground', coll=C.coll, smooth=False)
    # actors
    acts = []
    for a in S.get('actors', []):
        k = a.get('k', 'o')
        if a.get('drone'): A = make_drone(C.coll, k == 'h')
        elif a.get('dog'): A = make_dog(C.coll, k == 'h')
        else: A = make_person(k, a.get('n', ''), C.coll, night=night)
        A.a = a
        A.cone = None
        cl = (a.get('cone') or 0) * (1 if isM3 else PX)
        if cl:
            cc = hex2rgb('E8C547') if a.get('drone') else hex2rgb('E5533D') if k == 'h' else (col(a['ccol']) if a.get('ccol') else (hue(a.get('n')) if k == 'o' and not a.get('col') else col(a.get('col'))))
            mb = MB(); mb.fan(cl, a.get('spread') or (24 if k == 'h' else 30), mat_glow(f'cone{len(acts)}', cc, 1.5, 0.17), z=0.0)
            A.cone = mb.to_object('cone', A.root, smooth=False, coll=C.coll, shadow=False)
            A.cone.location = (0, 0, (-(a.get('alt') or 3.2) + 0.03) if a.get('drone') else 0.035)
        A.ring = None
        if a.get('seen'):
            mb = MB(); mb.ring(0.55, 0.68, mat_glow(f'seen{len(acts)}', hex2rgb('E5533D'), 3, 0.9), z=0.03)
            A.ring = mb.to_object('seen', A.root, smooth=False, coll=C.coll, shadow=False)
        A.badge = None
        if k == 'o' and a.get('n') and not a.get('drone') and not a.get('dog'):
            hc = hue(a['n']) if str(a['n']) in ('1', '2', '3', '4') else hex2rgb('5AA9E6')
            A.badge = text_obj(C, str(a['n']), (0, 0, 0), 0.25, (MATS.get('badgetxt') or mat_basic('badgetxt', (0.004, 0.005, 0.006), 1.0, ghost=False)), plate=mat_glow(f'badge{a["n"]}_{len(acts)}', hc, 2.2, 0.95))
            A.badge.parent = A.root; A.badge.location = (0, 0, 2.18)
        A.spot = None; A.laser = None
        if A.kind == 'o' and night and A.light_at is not None:
            ld = bpy.data.lights.new('torch', 'SPOT'); ld.energy = 0; sp = math.radians(a.get('spread') or 30)
            ld.spot_size = min(1.4, max(0.35, sp)); ld.spot_blend = 0.45; ld.shadow_soft_size = 0.02; ld.color = (1.0, 0.95, 0.86)
            try: ld.use_soft_falloff = False
            except Exception: pass
            lo = bpy.data.objects.new('torch', ld); C.coll.objects.link(lo); lo.parent = A.light_at
            lo.rotation_euler = (0, -math.pi / 2 + 0.07, 0)  # point along +X, slightly down
            A.spot = lo
        A.ghost = None
        acts.append(A)
    C.acts = acts
    if os.environ.get('CQB_MESHY'):   # our own team in the Meshy soldier, walked by this same rig (see meshy_soldier.py)
        import meshy_soldier; meshy_soldier.dress(C, acts)
    # floor routes and points of domination (plan scenes)
    if not isM3:
        for A in acts:
            a = A.a; p = a.get('p') or []
            if A.kind != 'o' or len(p) < 2 or str(a.get('n', '')) not in ('1', '2', '3', '4'): continue
            last, first = p[-1], p[0]
            if math.hypot(last[1] - first[1], last[2] - first[2]) < 20: continue
            if not any(last[1] > r[0] + 4 and last[1] < r[0] + r[2] - 4 and last[2] > r[1] + 4 and last[2] < r[1] + r[3] - 4 for r in S.get('rooms', [])): continue
            px, py = W(last[1], last[2]); hc = hue(a['n'])
            mb = MB(); gm = mat_glow(f'pod{a["n"]}', hc, 2.2, 0.85); fm = mat_glow(f'podf{a["n"]}', hc, 1.0, 0.16)
            mb.ring(0.42, 0.52, gm, z=0.03, c=(px, py)); mb.disc(0.42, fm, z=0.028, c=(px, py))
            pts = []
            for k2 in range(41):
                tt = p[0][0] + (last[0] - p[0][0]) * k2 / 40; q = kf(p, tt); pts.append(Vector(W(q[0], q[1])))
            for i in range(0, 40, 2): mb.strip(pts[i], pts[i + 1], 0.035, gm, 0.034)
            mb.to_object('pod', coll=C.coll, smooth=False, shadow=False)
            text_obj(C, f'POD {a["n"]}', (px + 0.55, py - 0.55, 0.35), 0.15, mat_glow(f'podl{a["n"]}', hc, 3), plate=False)
    # shots
    C.shots = []
    for s in S.get('shots', []):
        mb = MB(); mb.cyl((0, 0, 0), (1, 0, 0), 0.012, 0.012, MATS['tracer'], 8); tr = mb.to_object('tracer', coll=C.coll, smooth=False, shadow=False)
        ld = bpy.data.lights.new('flash', 'POINT'); ld.energy = 0; ld.color = (1, 0.8, 0.45); ld.shadow_soft_size = 0.05
        fl = bpy.data.objects.new('flash', ld); C.coll.objects.link(fl)
        C.shots.append((s, tr, fl))
    # breaching blasts: [x, y, z, t] in the 3D view's metres (y up), as three3d.js reads them
    C.blasts = []
    for b in S.get('blasts', []):
        at = Vector((b[0], -b[2], b[1])); parts = []
        mb = MB(); mb.sphere((0, 0, 0), 1.0, mat_glow('blastfire', (1.0, 0.42, 0.1), 3.5, 0.9)); fire = mb.to_object('blast', coll=C.coll, smooth=True, shadow=False)
        fire.location = at; fire.scale = (1e-4,) * 3
        rnd = __import__('random').Random(7)
        for k in range(9):   # smoke and dust thrown out of the doorway, thinning over two seconds
            mb = MB(); mb.sphere((0, 0, 0), 1.0, mat_glow('blastsmoke', (0.36, 0.34, 0.31), 1.0, 0.85))   # flat, see-through dust
            ob = mb.to_object('blastsmoke', coll=C.coll, smooth=True, shadow=False); ob.scale = (1e-4,) * 3
            d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.2, 0.9))).normalized()
            parts.append((ob, d, rnd.uniform(0.16, 0.3), rnd.uniform(0.5, 1.0)))
        ld = bpy.data.lights.new('blastlight', 'POINT'); ld.energy = 0; ld.color = (1, 0.62, 0.3); ld.shadow_soft_size = 0.3
        lo = bpy.data.objects.new('blastlight', ld); C.coll.objects.link(lo); lo.location = at
        C.blasts.append((b[3], at, fire, parts, lo))
    # wall BVH for lasers
    # lighting
    setup_world(sc, night)
    if not night:
        sd = bpy.data.lights.new('sun', 'SUN'); sd.energy = 3.2; sd.angle = math.radians(1.2); sd.color = (1.0, 0.96, 0.9)
        so = bpy.data.objects.new('sun', sd); C.coll.objects.link(so); so.rotation_euler = (math.radians(38), 0, math.radians(-35))
    else:
        mb = MB(); mb.box((40, 40, 4.0), (0, 0, 2.0), None if False else MATS['dark'], bev=0); vol = mb.to_object('haze', coll=C.coll, smooth=False, shadow=False)
        vm = bpy.data.materials.new('haze'); vm.use_nodes = True; nt = vm.node_tree; nt.nodes.clear()
        o = nt.nodes.new('ShaderNodeOutputMaterial'); pv = nt.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value = 0.05
        pv.inputs['Anisotropy'].default_value = 0.6; nt.links.new(pv.outputs[0], o.inputs['Volume'])
        vol.data.materials.clear(); vol.data.materials.append(vm)
        ad = bpy.data.lights.new('moon', 'SUN'); ad.energy = 0.25; ad.color = (0.6, 0.7, 1.0)
        ao = bpy.data.objects.new('moon', ad); C.coll.objects.link(ao); ao.rotation_euler = (math.radians(30), 0, math.radians(40))
    # camera
    bb_min = Vector((1e9, 1e9, 1e9)); bb_max = -bb_min
    for wi in C.walls:
        for v in wi['ob'].bound_box:
            p = wi['ob'].matrix_world @ Vector(v); bb_min = Vector(map(min, bb_min, p)); bb_max = Vector(map(max, bb_max, p))
    if not C.walls:
        bb_min, bb_max = Vector((-6, -4, 0)), Vector((6, 4, 2.4))
    if S.get('wide') and not isM3:  # frame the whole approach, not just the rooms
        pts = [k[1:3] for a in S.get('actors', []) for k in a.get('p', [])] + [b[0:2] for b in S.get('boxes', [])] + [t[0:2] for t in S.get('thin', [])] + [t[2:4] for t in S.get('thin', [])]
        for x, y in pts:
            q = W(x, y); bb_min = Vector((min(bb_min.x, q[0]), min(bb_min.y, q[1]), bb_min.z)); bb_max = Vector((max(bb_max.x, q[0]), max(bb_max.y, q[1]), bb_max.z))
    ctr = (bb_min + bb_max) / 2; size = bb_max - bb_min
    R0 = (max(size.x, size.y, size.z * 1.3) * 1.55 + 4) if isM3 else (max(size.x * 0.95, size.y * 1.25) + 3.5)
    C.view = {'az': S.get('az', -0.62), 'el': S.get('el', 0.42 if isM3 else 0.92), 'r': S.get('dist', R0), 'tx': ctr.x, 'ty': ctr.y, 'tz': ctr.z * 0.8 if isM3 else 0.0}
    cam_data.sensor_fit = 'VERTICAL'; cam_data.angle_y = math.radians(38); cam_data.clip_start = 0.1; cam_data.clip_end = 300
    L = S.get('loop', 8); C.L = L; C.once = bool(S.get('once')); C.isM3 = isM3; C.S = S; C.night = night
    for A in acts:
        A.gait = None; A.mo = None
        if A.kind in ('dog', 'o', 'h', 'c'): precompute_gait(C, A)
    # people walk the way they do in the app: motion.js, baked by Node (the old sine walk if Node is missing)
    baked = bake_motion(rec)
    if baked:
        for b in baked['actors']:
            A = acts[b['i']]
            if A.kind in ('o', 'h', 'c'): A.mo = (b['rows'], baked['dt'])
    # cut away the walls between the camera and the action, as the app does (they still cast shadows)
    v = C.view; cp = camera_pos(C, 0.5)
    cx, cy = cp.x - v['tx'], cp.y - v['ty']; cl = math.hypot(cx, cy) or 1
    for wi in C.walls:
        if wi['h'] <= 1: continue
        dx, dy = wi['c'].x - v['tx'], wi['c'].y - v['ty']
        along = (dx * cx + dy * cy) / cl; facing = abs(wi['n'].x * cx / cl + wi['n'].y * cy / cl)
        if along > (0.3 if night else 1.2) and facing > 0.35 and v['el'] < 1.25:
            for ob in (wi['ob'], wi['cap']):
                try:
                    ob.visible_camera = False
                    if not night: ob.visible_shadow = False  # no confusing shadows from walls you can't see
                except Exception: ob.hide_render = True
    # lasers need walls to stop at
    verts, polys = [], []
    for wi in C.walls:
        ob = wi['ob']; me = ob.data; base = len(verts)
        verts += [ob.matrix_world @ vv.co for vv in me.vertices]; polys += [[base + i for i in pg.vertices] for pg in me.polygons]
    C.bvh = BVHTree.FromPolygons(verts, polys) if polys else None
    render_settings(sc, res, samples, night)
    N = max(2, round(L * FPS)); sc.frame_start = 1; sc.frame_end = N
    global CUR
    CUR = C
    bpy.app.handlers.frame_change_pre.append(cqb_pose)
    sc.frame_set(1)
    return {'id': rec['id'], 'frames': N, 'night': night, 'actors': len(acts), 'walls': len(C.walls)}


CUR = None
TORCH_W = 600.0


GDT = 1 / 96


def actor_xy(C, a, t):
    x, y, ang, lv = kf(a.get('p'), t)
    return (x, -y) if C.isM3 else W(x, y)


def _find_node():
    for p in (shutil.which('node'), os.path.expanduser('~/.local/bin/node'), '/opt/homebrew/bin/node', '/usr/local/bin/node'):
        if p and os.path.exists(p): return p
    return None


def _find_bake():
    here = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else BASE
    for p in (os.environ.get('CQB_BAKE'), os.path.join(here, 'motion_bake.js'), os.path.join(BASE, 'motion_bake.js')):
        if p and os.path.exists(p): return p
    return None


def bake_motion(rec):
    """Runs blender/motion_bake.js (the app's motion.js) on this scene: every person's state FPS * sub times a second."""
    node, js = _find_node(), _find_bake()
    if not node or not js:
        print(f'cqb_build: WARNING no {"Node" if not node else "motion_bake.js"} found, people use the old walk'); return None
    try:
        r = subprocess.run([node, js, '-', '--fps', str(FPS), '--sub', '4'], input=json.dumps(rec).encode(), capture_output=True, timeout=120)
        if r.returncode: raise RuntimeError(r.stderr.decode()[:400])
        out = json.loads(r.stdout); assert out['cols'] == MO_COLS, out['cols']
        return out
    except Exception as e:
        print(f'cqb_build: WARNING motion bake failed ({e!r}), people use the old walk'); return None


MO_COLS = ['x', 'z', 'y', 'yaw', 'hips', 'lean', 'roll', 'head', 'bob', 'lat', 'swing', 'w', 'v',
           'f0x', 'f0z', 'f0y', 'f0yaw', 'f0pitch', 'f0air', 'f1x', 'f1z', 'f1y', 'f1yaw', 'f1pitch', 'f1air']
MO = {k: i for i, k in enumerate(MO_COLS)}


def mo_at(A, t):
    """Baked state at time t (between samples: straight line, which motion.js itself does between its own)."""
    rows, dt = A.mo; x = max(0.0, t / dt); i = min(int(x), len(rows) - 2); f = min(1.0, x - i)
    a, b = rows[i], rows[i + 1]
    s = [p + (q - p) * f for p, q in zip(a, b)]
    for k in ('f0air', 'f1air'): s[MO[k]] = a[MO[k]] if f < 0.5 else b[MO[k]]
    return s


def mo_xy(C, x, z):
    """motion.js metres (x right, z = plan y down) -> Blender ground position."""
    return (x, -z) if C.isM3 else (x - 240 * PX, -(z - 150 * PX))


_L1, _L2 = THIGH.length, ANKLE.length
_B0 = None


def _basis(a, f):
    """Rotation whose columns are f (forward, made square to a), a x f, a."""
    f = (f - a * f.dot(a)).normalized()
    return Matrix((f, a.cross(f), a)).transposed()


def pose_walker(C, A, s, base):
    """Puts a person where motion.js says: root on the path, weight, hips, lean and head on the body, and each leg bent
    (two-bone IK) so its foot sits exactly on the baked footprint, flat or rolling over heel and toe."""
    global _B0
    if _B0 is None: _B0 = _basis(THIGH.normalized(), Vector((1, 0, 0)))
    g = lambda k: s[MO[k]]
    px, py = mo_xy(C, g('x'), g('z')); yaw = g('yaw'); lat = g('lat'); hips = g('hips'); lean = g('lean'); roll = g('roll')
    A.root.location = (px, py, g('y') + base); A.root.rotation_euler = (0, 0, -yaw)
    # motion.js lat and roll are to the figure's right; in Blender that is -Y. Its hips and head turn the way yaw does,
    # which is -Z here (the root uses -yaw too). Lean is forward, +Y rotation here.
    A.bob.location = (0, -lat, g('bob')); A.bob.rotation_euler = (roll, lean, -hips)
    A.upper.location = (0, 0.45 * lat, UPPER_Z); A.upper.rotation_euler = (-0.6 * roll, 0, hips)
    A.head.rotation_euler = (0, -0.8 * lean, -0.75 * g('head'))
    if A.kind in ('o', 'h'): A.arms.rotation_euler = (0, -lean + (0.55 if within(C.t, A.a.get('down')) else 0.0), 0)
    if A.arm_swing:  # free arms swing against the legs: left arm forward as the right foot lands
        sw = g('swing') * 0.42
        A.arm_swing[0].rotation_euler = (0, -sw, 0); A.arm_swing[1].rotation_euler = (0, sw, 0)
    Rr = Matrix.Rotation(-yaw, 3, 'Z'); Re = A.bob.rotation_euler.to_matrix(); Rb = Rr @ Re
    feet = []
    for i in (0, 1):
        side = (-1, 1)[i]; f = 'f1' if side < 0 else 'f0'   # legs[0] is the right leg (-Y), motion.js foot 1
        fx, fy = mo_xy(C, g(f + 'x'), g(f + 'z')); h = -g(f + 'yaw')
        feet.append((side, Vector((fx, fy, g(f + 'y') + base)), h, g(f + 'pitch'), g(f + 'y') - g('y')))
    hipw = lambda side, bz: Vector(A.root.location) + Rr @ (Vector((0, -lat, bz)) + Re @ Vector((0, side * HIP[0], HIP[1])))
    # a long stride at a run is more than a straight leg can reach: sink the hips for the foot on the ground (smoothly,
    # weighted by how close the foot is to the floor), up to a running crouch
    reach = (_L1 + _L2) * 0.985; drop = 0.0
    for side, F, h, pit, lift in feet:
        hp = hipw(side, g('bob')); v = F + Vector((0, 0, SOLE)) - hp; dh = Vector((v.x, v.y)).length
        need = -v.z - math.sqrt(max(0.0, reach * reach - min(dh, reach) ** 2))
        drop = max(drop, max(0.0, min(need, 0.16)) * max(0.0, min(1.0, 1 - lift / 0.04)))
    A.bob.location = (0, -lat, g('bob') - drop)
    Mb = (Matrix.Translation(A.root.location) @ Rr.to_4x4()) @ (Matrix.Translation(A.bob.location) @ Re.to_4x4())
    Mi = Mb.inverted(); Ri = Rb.transposed()

    def ankle_at(F, d, Rz, pit):
        pv = 0.19 if pit < 0 else -0.07   # roll over the toe (heel up) or the heel (toes up); that edge stays on the floor
        Rf = Rz @ Matrix.Rotation(-pit, 3, 'Y')
        return F + d * pv + Rf @ Vector((-pv, 0, SOLE)), Rf

    for i, (hip, knee) in enumerate(A.legs):
        side, F, h, pit, lift = feet[i]
        d = Vector((math.cos(h), math.sin(h), 0)); Rz = Matrix.Rotation(h, 3, 'Z'); hp = Vector((0, side * HIP[0], HIP[1]))
        ank, Rf = ankle_at(F, d, Rz, pit)
        if (Mi @ ank - hp).length > reach:  # still too far: come up on the toes behind, or the heel in front, as far as it takes
            back = (Mi @ ank - hp).x < 0; lo, hi = 0.0, 0.9 if back else 0.5
            for _ in range(14):
                mid = (lo + hi) / 2; q = ankle_at(F, d, Rz, pit + (-mid if back else mid))[0]
                lo, hi = (mid, hi) if (Mi @ q - hp).length > reach else (lo, mid)
            ank, Rf = ankle_at(F, d, Rz, pit + (-hi if back else hi))
        a_b = Mi @ ank
        pole = Ri @ d + Vector((0.8, 0, 0))   # the knee points where the foot points
        kn = ik(hp, a_b, _L1, _L2, pole)
        Rh = _basis((kn - hp).normalized(), pole) @ _B0.transposed()
        sh = Rh.transposed() @ (a_b - kn)
        th = math.atan2(sh.x, sh.z) - math.atan2(ANKLE.x, ANKLE.z)
        hip.rotation_euler = Rh.to_euler('XYZ', hip.rotation_euler); knee.rotation_euler = (0, th, 0)
        Rl = Rb @ Rh @ Matrix.Rotation(th, 3, 'Y')
        A.ankles[i].rotation_euler = (Rl.transposed() @ Rf).to_euler('XYZ', A.ankles[i].rotation_euler)


def lie_amount(a, t, fall=0.45):
    """How far a person has gone down onto his back (0 standing, 1 lying), from the same pose key the 3D view reads:
    "lie" for the whole clip, or [[from, to, "lie"], ...]."""
    ps = a.get('pose')
    if ps == 'lie': return 1.0
    if not isinstance(ps, list): return 0.0
    for q in ps:
        if len(q) > 2 and q[2] == 'lie' and q[0] <= t < q[1]:
            u = min(1.0, (t - q[0]) / fall); return u * u * (3 - 2 * u)
    return 0.0


def pose_lying(A, at, yaw, k):
    """On his back, head where his back was facing, legs straight, as the 3D view's "lie" pose: a casualty being dragged
    head first. k eases him down from standing (falling backwards about his feet)."""
    R = Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(-math.pi / 2 * k, 3, 'Y')
    shift = Matrix.Rotation(yaw, 3, 'Z') @ Vector((0.9 * k, 0, 0.15 * k))   # body centred on his mark, back on the floor
    A.root.location = Vector(at) + shift; A.root.rotation_euler = R.to_euler('XYZ')
    A.bob.location = (0, 0, 0); A.bob.rotation_euler = (0, 0, 0)
    A.upper.location = (0, 0, UPPER_Z); A.upper.rotation_euler = (0, 0, 0)
    A.head.rotation_euler = (0, -0.25 * k, 0)
    if hasattr(A, 'arms') and A.kind in ('o', 'h'): A.arms.rotation_euler = (0, 0.9 * k, 0)
    for (hip, knee), ank in zip(A.legs, A.ankles):
        hip.rotation_euler = (0, 0, 0); knee.rotation_euler = (0, 0, 0); ank.rotation_euler = (0, 0, 0)
    if A.arm_swing:
        for s in A.arm_swing: s.rotation_euler = (0, 0, 0)


def precompute_gait(C, A):
    """Cumulative distance and smoothed speed on a fine time grid."""
    n = int(C.L / GDT) + 2; cum = [0.0]; spd = [0.0]; prev = actor_xy(C, A.a, 0); sp = 0.0; tau = 0.084
    for i in range(1, n):
        p = actor_xy(C, A.a, i * GDT); d = math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p
        k = 1 - math.exp(-GDT / tau); sp += (min(d / GDT, 6.0) - sp) * k
        cum.append(cum[-1] + d); spd.append(sp)
    A.gait = (cum, spd)


def gait_at(A, t):
    cum, spd = A.gait; x = max(0.0, t / GDT); i = min(int(x), len(cum) - 2); f = x - i
    return min(1.0, 0.9 * (spd[i] + (spd[i + 1] - spd[i]) * f)), cum[i] + (cum[i + 1] - cum[i]) * f


def camera_pos(C, u):
    """Slow cinematic orbit and push-in across the clip (u from 0 to 1)."""
    v = C.view; az = v['az'] + (u - 0.5) * 0.22; r = v['r'] * (1.05 - 0.08 * u); el = v['el']
    # app coordinates (x, y-up, z) -> Blender (x, -z, y)
    x = v['tx'] + r * math.cos(el) * math.sin(az); zz_up = v['tz'] + r * math.sin(el); z3 = -v['ty'] + r * math.cos(el) * math.cos(az)
    return Vector((x, -z3, zz_up))


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def cqb_pose(scene, depsgraph=None):
    C = CUR
    if C is None: return
    f = scene.frame_current + scene.frame_subframe
    tt = (f - 1) / FPS; t = min(tt, C.L) if C.once else tt % C.L
    u = (f - 1) / max(1, scene.frame_end - 1)
    C.cam.location = camera_pos(C, u); look_at(C.cam, (C.view['tx'], C.view['ty'], C.view['tz']))
    C.t = t
    for A in C.acts:
        a = A.a; x, y, ang, lv = kf(a.get('p'), t)
        if C.isM3: px, py, pz = x, -y, (lv or 0) * C.S.get('fh', FLOOR_H)
        else: (px, py), pz = W(x, y), ((lv or a.get('lv') or 0) * FLOOR_H)
        if A.kind == 'drone':
            pz += (a.get('alt') or 3.2) + 0.08 * math.sin(t * 4)
            for i, r in enumerate(A.rotors): r.rotation_euler = (0, 0, t * 40 + i)
        hidden = within(t, a.get('hide')) or (a.get('from') is not None and t < a['from'])
        A.root.location = (px, py, pz); A.root.rotation_euler = (0, 0, -math.radians(ang))
        A.root.scale = (1e-4,) * 3 if hidden else (1, 1, 1)
        ghost = within(t, a.get('unseen'))
        if ghost != A.ghost:
            for ob in A.objects: ob.color[3] = 0.2 if ghost else 1.0
            A.ghost = ghost
        if A.cone: A.cone.scale = (1e-4,) * 3 if (within(t, a.get('nocone')) or within(t, a.get('down')) or ghost) else (1, 1, 1)
        if A.ring:
            on = within(t, a.get('seen')); s = 1 + 0.12 * math.sin(t * 6)
            A.ring.scale = (s, s, 1) if on else (1e-4,) * 3
        if A.marker: A.marker.rotation_euler = (0, 0, t * 1.8); A.marker.location.z = (2.2 if A.kind == 'h' else 2.1) + 0.05 * math.sin(t * 3)
        if hasattr(A, 'arms') and A.kind in ('o', 'h'): A.arms.rotation_euler = (0, 0.55 if within(t, a.get('down')) else 0.0, 0)
        lie = lie_amount(a, t)
        if lie and A.kind in ('o', 'h', 'c'):
            pose_lying(A, (px, py, pz), -math.radians(ang), lie)
        elif getattr(A, 'mo', None):
            ms = mo_at(A, t)
            pose_walker(C, A, ms, 0.0 if C.isM3 or ms[MO['y']] else (a.get('lv') or 0) * FLOOR_H)
        # old walk: gait from distance travelled, precomputed so subframes are consistent (dogs, or people without Node)
        elif A.kind in ('dog', 'o', 'h', 'c') and A.gait:
            amp, dist = gait_at(A, t)
            if A.kind == 'dog':
                ph0 = dist * 9
                for k2, h in enumerate(A.dlegs): h.rotation_euler = (0, -math.sin(ph0 + (0 if k2 in (0, 3) else math.pi)) * 0.55 * amp, 0)
                A.tail.rotation_euler = (math.sin(t * 9) * 0.35, 0, 0)
            else:
                ph0 = dist * 5.2
                for k2, (hip, knee) in enumerate(A.legs):
                    ph = ph0 + k2 * math.pi
                    hip.rotation_euler = (0, -math.sin(ph) * 0.42 * amp, 0); knee.rotation_euler = (0, max(0, math.cos(ph)) * 0.75 * amp, 0)
                    if A.arm_swing: A.arm_swing[k2].rotation_euler = (0, math.sin(ph) * 0.42 * amp * 0.8, 0)
                A.bob.location.z = abs(math.sin(ph0)) * 0.035 * amp
        if A.spot is not None:
            A.spot.data.energy = 0 if hidden else TORCH_W
    for s, tr, fl in C.shots:
        t1, x1, y1, x2, y2 = s[:5]; on = t1 <= t < t1 + 0.3
        if not on:
            tr.scale = (1e-4,) * 3; fl.data.energy = 0; continue
        if C.isM3:
            a = Vector((x1, -y1, (s[5] if len(s) > 5 else 0) * FLOOR_H + 1.4)); b = Vector((x2, -y2, (s[6] if len(s) > 6 else 0) * FLOOR_H + 1.3))
        else:
            a = Vector((*W(x1, y1), 1.4)); b = Vector((*W(x2, y2), 1.3))
        k = min(1, (t - t1) / 0.12); e = a.lerp(b, k); d = e - a
        tr.location = a; tr.rotation_euler = d.to_track_quat('X', 'Z').to_euler(); tr.scale = (max(1e-4, d.length), 1, 1)
        fl.location = a; fl.data.energy = 600 * (1 - (t - t1) / 0.3)
    for t0, at, fire, parts, lo in getattr(C, 'blasts', []):
        u = t - t0
        if u < 0 or u > 2.4:
            fire.scale = (1e-4,) * 3; lo.data.energy = 0
            for ob, *_ in parts: ob.scale = (1e-4,) * 3
            continue
        f = min(1.0, u / 0.35)   # fireball: a fast flash that swells and burns out in a third of a second
        r = 0.15 + 0.7 * (1 - (1 - f) ** 3); fire.scale = (r,) * 3 if u < 0.35 else (1e-4,) * 3
        fire.color[3] = 1 - f; lo.data.energy = 2500 * max(0.0, 1 - u / 0.25)
        for ob, d, sz, sp in parts:
            g = min(1.0, u / 2.4); e = 1 - (1 - g) ** 2
            ob.location = at + d * sp * e + Vector((0, 0, 0.35 * e)); ob.scale = (sz * (0.5 + 1.0 * e),) * 3
            ob.color[3] = max(0.0, 1 - g) * min(1.0, u / 0.1)
    for ob, rng in C.timed:
        vis = rng[0] <= t < rng[1]; ob.scale = (1, 1, 1) if vis else (1e-4,) * 3


# ---------------------------------------------------------------- running
def load_scenes():
    return json.load(open(os.path.join(BASE, 'scenes3d.json')))


def render_still(sid, t_frac=0.6, res=(1280, 800), samples=8, tag=''):
    rec = next(r for r in load_scenes() if r['id'] == sid)
    info = build_scene(rec, res, samples)
    sc = bpy.context.scene
    f = 1 + round((sc.frame_end - 1) * t_frac); sc.frame_set(f)
    path = os.path.join(STILLS, f'{sid}{tag}_{int(t_frac * 100)}.jpg'); set_still_output(sc, path)
    t0 = time.time(); bpy.ops.render.render(write_still=True)
    info['still'] = path; info['seconds'] = round(time.time() - t0, 2)
    return info


QUEUE = {'todo': [], 'busy': False, 'done': [], 'log': [], 'frame': 0}


def _status():
    json.dump({'todo': QUEUE['todo'], 'done': QUEUE['done'], 'busy': QUEUE['busy'], 'frame': QUEUE.get('frame', 0),
               'frames': bpy.context.scene.frame_end, 'log': QUEUE['log'][-40:], 'time': time.time()},
              open(os.path.join(OUT, 'status.json'), 'w'))


def _on_post(scene, *a):
    QUEUE['frame'] = scene.frame_current
    if scene.frame_current % 12 == 0: _status()


def _tick():
    if QUEUE.get('stop'): QUEUE['todo'] = []; _status(); return None
    if not QUEUE['todo']: QUEUE['busy'] = False; _status(); return None
    sid = QUEUE['todo'].pop(0)
    try:
        rec = next(r for r in load_scenes() if r['id'] == sid)
        build_scene(rec, QUEUE.get('res', (1280, 800)), QUEUE.get('samples', 8))
        tmp = os.path.join(OUT, f'{sid}.part.mp4'); set_video_output(bpy.context.scene, tmp)
        QUEUE['busy'] = sid; QUEUE['frame'] = 0; t0 = time.time()
        QUEUE['log'].append(f"{time.strftime('%H:%M:%S')} start {sid}"); _status()
        win = bpy.context.window_manager.windows[0]
        with bpy.context.temp_override(window=win):
            bpy.ops.render.render(animation=True)
        os.replace(tmp, os.path.join(OUT, f'{sid}.mp4'))
        QUEUE['done'].append(sid)
        QUEUE['log'].append(f"{time.strftime('%H:%M:%S')} done {sid} in {round(time.time() - t0)}s")
    except Exception as e:
        QUEUE['log'].append(f'error {sid}: {e!r}'[:300])
    QUEUE['busy'] = False; _status()
    return 1.0


def start_queue(ids, res=(1280, 800), samples=8, skip_done=True):
    lst = bpy.app.handlers.render_post
    for h in list(lst):
        if getattr(h, '__name__', '') == '_on_post': lst.remove(h)
    lst.append(_on_post)
    if skip_done: ids = [i for i in ids if not os.path.exists(os.path.join(OUT, f'{i}.mp4'))]
    QUEUE.update({'todo': list(ids), 'busy': False, 'res': res, 'samples': samples, 'stop': False}); _status()
    if not bpy.app.timers.is_registered(_tick): bpy.app.timers.register(_tick, first_interval=1.0)
    return len(ids)


def keep_awake():
    """Keep the Mac from sleeping while Blender runs (ends automatically when Blender quits)."""
    import subprocess
    try:
        subprocess.Popen(['caffeinate', '-ims', '-w', str(os.getpid())]); return True
    except Exception:
        return False
