using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>Accumulates primitives into one mesh with several materials (cqb_build's MB). Positions are in the
/// object's space (world when the object sits at the origin). UVs are in metres so tiled textures stay square.</summary>
public class CQBMesh
{
    readonly List<Vector3> v = new List<Vector3>(), n = new List<Vector3>();
    readonly List<Vector2> uv = new List<Vector2>();
    readonly List<Color> c = new List<Color>();
    readonly List<Material> mats = new List<Material>();
    readonly List<List<int>> tris = new List<List<int>>();

    public bool Empty => v.Count == 0;

    List<int> T(Material m)
    {
        int i = mats.IndexOf(m);
        if (i < 0) { mats.Add(m); tris.Add(new List<int>()); i = mats.Count - 1; }
        return tris[i];
    }

    int V(Vector3 p, Vector3 nn, Vector2 u) { v.Add(p); n.Add(nn); uv.Add(u); c.Add(Color.white); return v.Count - 1; }

    /// <summary>Triangle facing nn (winding fixed to match).</summary>
    void Tri(List<int> t, int a, int b, int d, Vector3 nn)
    {
        if (Vector3.Dot(Vector3.Cross(v[b] - v[a], v[d] - v[a]), nn) < 0) { t.Add(a); t.Add(d); t.Add(b); }
        else { t.Add(a); t.Add(b); t.Add(d); }
    }

    public void Quad(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, Vector3 nn, Material m, Vector3 tu, Vector3 tv)
    {
        var t = T(m);
        int a = V(p0, nn, new Vector2(Vector3.Dot(p0, tu), Vector3.Dot(p0, tv)));
        int b = V(p1, nn, new Vector2(Vector3.Dot(p1, tu), Vector3.Dot(p1, tv)));
        int d = V(p2, nn, new Vector2(Vector3.Dot(p2, tu), Vector3.Dot(p2, tv)));
        int e = V(p3, nn, new Vector2(Vector3.Dot(p3, tu), Vector3.Dot(p3, tv)));
        Tri(t, a, b, d, nn); Tri(t, a, d, e, nn);
    }

    /// <summary>Box with size (sx along its own x, sy up, sz along its own z), turned yaw radians in the ground plane
    /// so its x axis points along (cos yaw, 0, sin yaw) in Unity (x, z) -- the same angle as cqb_build's atan2(dy, dx).</summary>
    public void Box(Vector3 size, Vector3 ctr, Material m, float yaw = 0f, bool bottom = true)
    {
        var ux = new Vector3(Mathf.Cos(yaw), 0, Mathf.Sin(yaw)); var uz = new Vector3(-Mathf.Sin(yaw), 0, Mathf.Cos(yaw)); var uy = Vector3.up;
        var ex = ux * size.x / 2; var ey = uy * size.y / 2; var ez = uz * size.z / 2;
        Vector3 P(int sx, int sy, int sz) => ctr + ex * sx + ey * sy + ez * sz;
        // +x, -x
        Quad(P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), ux, m, uz, uy);
        Quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), -ux, m, uz, uy);
        // +z, -z
        Quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), uz, m, ux, uy);
        Quad(P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), -uz, m, ux, uy);
        // top, bottom
        Quad(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), uy, m, Vector3.right, Vector3.forward);
        if (bottom) Quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), -uy, m, Vector3.right, Vector3.forward);
    }

    /// <summary>Box between two points (a thin beam), square cross-section w.</summary>
    public void Beam(Vector3 a, Vector3 b, float w, Material m)
    {
        var d = b - a; float L = d.magnitude; if (L < 1e-5f) return;
        var t = T(m); var f = d / L;
        var s = Vector3.Cross(f, Mathf.Abs(f.y) > 0.9f ? Vector3.right : Vector3.up).normalized * w / 2; var u = Vector3.Cross(s, f).normalized * w / 2;
        Vector3[] ring = { s + u, -s + u, -s - u, s - u };
        for (int i = 0; i < 4; i++)
        {
            var p0 = a + ring[i]; var p1 = a + ring[(i + 1) % 4]; var nn = (ring[i] + ring[(i + 1) % 4]).normalized;
            Quad(p0, p1, p1 + d, p0 + d, nn, m, f, Vector3.Cross(nn, f));
        }
    }

    /// <summary>A flat sector in the ground plane at height y, pointing +Z, spread degrees wide (cqb_build fan).</summary>
    public void Fan(float length, float spreadDeg, Material m, int segs = 32, float y = 0)
    {
        var t = T(m); float half = spreadDeg * Mathf.Deg2Rad / 2;
        int o = V(new Vector3(0, y, 0), Vector3.up, Vector2.zero);
        int prev = -1;
        for (int i = 0; i <= segs; i++)
        {
            float a = -half + 2 * half * i / segs;
            var p = new Vector3(Mathf.Sin(a) * length, y, Mathf.Cos(a) * length);
            int k = V(p, Vector3.up, new Vector2(p.x, p.z));
            if (prev >= 0) Tri(t, o, prev, k, Vector3.up);
            prev = k;
        }
    }

    public void Ring(float rIn, float rOut, Material m, int segs = 48, float y = 0, Vector2 ctr = default)
    {
        for (int i = 0; i < segs; i++)
        {
            float a0 = 2 * Mathf.PI * i / segs, a1 = 2 * Mathf.PI * (i + 1) / segs;
            Vector3 P(float r, float a) => new Vector3(ctr.x + r * Mathf.Cos(a), y, ctr.y + r * Mathf.Sin(a));
            Quad(P(rIn, a0), P(rOut, a0), P(rOut, a1), P(rIn, a1), Vector3.up, m, Vector3.right, Vector3.forward);
        }
    }

    public void Disc(float r, Material m, int segs = 40, float y = 0, Vector2 ctr = default, Vector3? normal = null)
    {
        var nn = normal ?? Vector3.up; var t = T(m);
        Vector3 ax1, ax2;
        if (nn == Vector3.up) { ax1 = Vector3.right; ax2 = Vector3.forward; } else { ax1 = Vector3.right; ax2 = Vector3.up; }
        var c0 = nn == Vector3.up ? new Vector3(ctr.x, y, ctr.y) : new Vector3(ctr.x, ctr.y, y);
        int o = V(c0, nn, new Vector2(0.5f, 0.5f)); int prev = -1, first = -1;
        for (int i = 0; i <= segs; i++)
        {
            float a = 2 * Mathf.PI * i / segs; var p = c0 + (ax1 * Mathf.Cos(a) + ax2 * Mathf.Sin(a)) * r;
            int k = V(p, nn, new Vector2(0.5f + 0.5f * Mathf.Cos(a), 0.5f + 0.5f * Mathf.Sin(a)));
            if (first < 0) first = k;
            if (prev >= 0) Tri(t, o, prev, k, nn);
            prev = k;
        }
    }

    /// <summary>A flat strip from a to b (ground-plane points, Unity x/z) w wide at height y.</summary>
    public void Strip(Vector2 a, Vector2 b, float w, Material m, float y = 0)
    {
        var d = b - a; if (d.magnitude < 1e-5f) return;
        var nn = new Vector2(-d.y, d.x).normalized * w / 2;
        Vector3 P(Vector2 q) => new Vector3(q.x, y, q.y);
        Quad(P(a - nn), P(b - nn), P(b + nn), P(a + nn), Vector3.up, m, Vector3.right, Vector3.forward);
    }

    /// <summary>A flat polygon (any simple outline, ear-clipped) at height y; points are Unity (x, z).</summary>
    public void Poly(IList<Vector2> pts, Material m, float y = 0)
    {
        if (pts.Count < 3) return;
        var t = T(m); var idx = new List<int>(); int b0 = v.Count;
        foreach (var p in pts) V(new Vector3(p.x, y, p.y), Vector3.up, p);
        for (int i = 0; i < pts.Count; i++) idx.Add(i);
        float area = 0; for (int i = 0; i < pts.Count; i++) { var p = pts[i]; var q = pts[(i + 1) % pts.Count]; area += p.x * q.y - q.x * p.y; }
        float sgn = Mathf.Sign(area);
        int guard = 0;
        while (idx.Count > 3 && guard++ < 10000)
        {
            bool cut = false;
            for (int i = 0; i < idx.Count; i++)
            {
                int ia = idx[(i + idx.Count - 1) % idx.Count], ib = idx[i], ic = idx[(i + 1) % idx.Count];
                Vector2 A = pts[ia], B = pts[ib], C = pts[ic];
                float cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
                if (cr * sgn <= 0) continue;
                bool inside = false;
                foreach (int j in idx) { if (j == ia || j == ib || j == ic) continue; if (InTri(pts[j], A, B, C)) { inside = true; break; } }
                if (inside) continue;
                Tri(t, b0 + ia, b0 + ib, b0 + ic, Vector3.up); idx.RemoveAt(i); cut = true; break;
            }
            if (!cut) break;
        }
        if (idx.Count >= 3) for (int i = 1; i + 1 < idx.Count; i++) Tri(t, b0 + idx[0], b0 + idx[i], b0 + idx[i + 1], Vector3.up);
    }

    static bool InTri(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
    {
        float d1 = (p.x - b.x) * (a.y - b.y) - (a.x - b.x) * (p.y - b.y), d2 = (p.x - c.x) * (b.y - c.y) - (b.x - c.x) * (p.y - c.y), d3 = (p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y);
        bool neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0; return !(neg && pos);
    }

    public Mesh ToMesh(string name)
    {
        var me = new Mesh { name = name };
        if (v.Count > 65000) me.indexFormat = IndexFormat.UInt32;
        me.SetVertices(v); me.SetNormals(n); me.SetUVs(0, uv); me.SetColors(c);
        me.subMeshCount = tris.Count;
        for (int i = 0; i < tris.Count; i++) me.SetTriangles(tris[i], i);
        me.RecalculateBounds(); me.RecalculateTangents();
        return me;
    }

    /// <summary>Makes a GameObject with this mesh (registered with CQBScene so it is saved with the scene).</summary>
    public GameObject ToObject(string name, Transform parent, bool shadows = true)
    {
        var go = new GameObject(name); go.transform.SetParent(parent, false);
        var me = ToMesh(name); CQBScene.Keep(me);
        go.AddComponent<MeshFilter>().sharedMesh = me;
        var mr = go.AddComponent<MeshRenderer>(); mr.sharedMaterials = mats.ToArray();
        mr.shadowCastingMode = shadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
        mr.receiveShadows = true;
        return go;
    }
}
