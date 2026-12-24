using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
#endif

/// <summary>Scene building: a port of cqb_build.build_scene / build_plan / build_m3 (src/blender/cqb_build.py).</summary>
public static partial class CQBScene
{
    // objects made during a build that must be saved with the scene (meshes, per-scene materials)
    static List<UnityEngine.Object> _keep = new List<UnityEngine.Object>();
    internal static void Keep(UnityEngine.Object o) { if (o != null) _keep.Add(o); }

    class WallInfo { public GameObject ob, cap; public Vector3 c; public Vector2 n; public float h; }

    class Ctx
    {
        public Dictionary<string, object> S; public bool m3, night, nightGuess; public float fh = FLOOR_H;
        public Transform geo, ovl, lbl; public List<WallInfo> walls = new List<WallInfo>();
        public CQBSceneRoot root; public Material lblMat;
    }

    static Font _font;
    static Font LabelFont => _font != null ? _font : (_font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"));

    // ------------------------------------------------------------------ pieces
    static void Wall(Ctx C, Vector2 a, Vector2 b, float h, float th, float y0 = 0, Material mat = null)
    {
        var d = b - a; float L = d.magnitude; if (L < 0.01f) return;
        float ang = Mathf.Atan2(d.y, d.x); var M = Materials();
        var ctr = new Vector3((a.x + b.x) / 2, y0 + h / 2, (a.y + b.y) / 2);
        var mb = new CQBMesh(); mb.Box(new Vector3(L + th, h, th), ctr, mat ?? M["wall"], ang);
        var ob = mb.ToObject("wall", C.geo);
        mb = new CQBMesh(); mb.Box(new Vector3(L + th, 0.02f, th), new Vector3(ctr.x, y0 + h + 0.01f, ctr.z), M["walltop"], ang, false);
        var cap = mb.ToObject("walltop", C.geo);
        C.walls.Add(new WallInfo { ob = ob, cap = cap, c = ctr, n = new Vector2(-d.y / L, d.x / L), h = h });
    }

    static List<(char side, float a, float b)> Doors(List<object> r)
    {
        var doors = new List<(char, float, float)>();
        string ds = r.Count > 4 ? CQBJson.S(r[4]) : "";
        foreach (var d in (ds ?? "").Split(','))
        {
            if (string.IsNullOrEmpty(d)) continue; var sp = d.Split(':'); var rg = sp[1].Split('-');
            float a = float.Parse(rg[0], System.Globalization.CultureInfo.InvariantCulture), b = float.Parse(rg[1], System.Globalization.CultureInfo.InvariantCulture);
            doors.Add((sp[0][0], Mathf.Min(a, b), Mathf.Max(a, b)));
        }
        return doors;
    }

    /// <summary>cqb_build.room_segs: the wall segments of a room [x, y, w, h, "side:lo-hi,..."] around its door gaps (plan units).</summary>
    static List<Vector4> RoomSegs(List<object> r, List<(char side, float a, float b)> doors)
    {
        float x = CQBJson.At(r, 0), y = CQBJson.At(r, 1), w = CQBJson.At(r, 2), h = CQBJson.At(r, 3);
        var o = new List<Vector4>();
        void Side(char k, float fix, float lo, float hi, bool horiz)
        {
            float cur = lo;
            foreach (var d in doors.Where(d => d.side == k).OrderBy(d => d.a))
            {
                o.Add(horiz ? new Vector4(cur, fix, d.a, fix) : new Vector4(fix, cur, fix, d.a)); cur = d.b;
            }
            o.Add(horiz ? new Vector4(cur, fix, hi, fix) : new Vector4(fix, cur, fix, hi));
        }
        Side('t', y, x, x + w, true); Side('b', y + h, x, x + w, true); Side('l', x, y, y + h, false); Side('r', x + w, y, y + h, false);
        return o;
    }

    /// <summary>A label that faces the camera: glowing text on a dark plate (or a coloured disc for badges, or none).</summary>
    static GameObject Text(Ctx C, string s, Vector3 pos, float size, Color srgb, float strength, int plate = 1, Color plateCol = default, Transform parent = null, Color? textCol = null)
    {
        var go = new GameObject("label " + s); go.transform.SetParent(parent ?? C.lbl, false); go.transform.position = pos;
        var tgo = new GameObject("text"); tgo.transform.SetParent(go.transform, false);
        var tm = tgo.AddComponent<TextMesh>(); tm.font = LabelFont; tm.text = s; tm.fontSize = 96; tm.anchor = TextAnchor.MiddleCenter;
        tm.alignment = TextAlignment.Center; tm.characterSize = 1; tm.color = Color.white; tm.fontStyle = FontStyle.Bold;
        var mr = tgo.GetComponent<MeshRenderer>();
        mr.sharedMaterial = textCol.HasValue ? Glow(textCol.Value, 1.0f, 1, LabelFont.material.mainTexture) : Glow(srgb, strength, 1, LabelFont.material.mainTexture);
        mr.sharedMaterial.renderQueue = 3050;
        mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
        // scale so a capital is ~0.72 * size tall (Blender text size is the em size)
        float hgt = mr.bounds.size.y; tm.text = "H"; float capH = mr.bounds.size.y; tm.text = s;
        if (capH > 1e-5f) tgo.transform.localScale = Vector3.one * (0.9f * size / (capH * 0.78f));
        if (plate == 1)
        {
            float w = Mathf.Max(0.5f, s.Length * size * 0.62f + size * 0.7f), h = size * 1.6f;
            var mb = new CQBMesh(); var m = Glow(Color.black, 0, 0.85f);
            mb.Quad(new Vector3(-w / 2, -h / 2, 0.01f), new Vector3(w / 2, -h / 2, 0.01f), new Vector3(w / 2, h / 2, 0.01f), new Vector3(-w / 2, h / 2, 0.01f), Vector3.back, m, Vector3.right, Vector3.up);
            mb.ToObject("plate", go.transform, false);
        }
        else if (plate == 2)
        {
            var mb = new CQBMesh(); mb.Disc(size * 0.78f, Glow(plateCol, 2.2f, 0.95f), 40, 0.02f, Vector2.zero, Vector3.back);
            mb.ToObject("disc", go.transform, false);
        }
        if (parent == null) C.root.billboards.Add(go.transform);
        return go;
    }

    // ------------------------------------------------------------------ plan scenes (cqb_build.build_plan)
    static void BuildPlan(Ctx C)
    {
        var S = C.S; var M = Materials();
        foreach (var ro in CQBJson.L(S.Get("rooms")))
        {
            var r = CQBJson.L(ro); float x = CQBJson.At(r, 0), y = CQBJson.At(r, 1), w = CQBJson.At(r, 2), h = CQBJson.At(r, 3);
            var c = W(x + w / 2, y + h / 2);
            var mb = new CQBMesh(); mb.Box(new Vector3(w * PX, 0.02f, h * PX), new Vector3(c.x, -0.004f, c.y), M["floor"]); mb.ToObject("floor", C.geo);
            var doors = Doors(r);
            foreach (var s in RoomSegs(r, doors)) Wall(C, W(s.x, s.y), W(s.z, s.w), WALL_H, 0.2f);
            foreach (var (side, lo, hi) in doors)
            {
                Vector2 p1, p2;
                if (side == 't' || side == 'b') { float yy = side == 't' ? y : y + h; p1 = W(lo, yy); p2 = W(hi, yy); }
                else { float xx = side == 'l' ? x : x + w; p1 = W(xx, lo); p2 = W(xx, hi); }
                var dv = p2 - p1; float L = dv.magnitude, ang = Mathf.Atan2(dv.y, dv.x);
                if (L > 1.6f) continue; // wide openings have no frame
                mb = new CQBMesh();
                foreach (var pp in new[] { p1, p2 }) mb.Box(new Vector3(0.06f, 2.05f, 0.24f), new Vector3(pp.x, 1.025f, pp.y), M["wood"], ang);
                var mid = (p1 + p2) / 2; mb.Box(new Vector3(L + 0.12f, 0.3f, 0.24f), new Vector3(mid.x, 2.2f, mid.y), M["wall"], ang);
                mb.ToObject("doorframe", C.geo);
            }
        }
        var rooms = CQBJson.L(S.Get("rooms"));
        foreach (var ri in CQBJson.L(S.Get("roofs")))
        {
            var r = CQBJson.L(rooms[(int)CQBJson.F(ri)]); float x = CQBJson.At(r, 0), y = CQBJson.At(r, 1), w = CQBJson.At(r, 2), h = CQBJson.At(r, 3);
            var c = W(x + w / 2, y + h / 2);
            var mb = new CQBMesh(); mb.Box(new Vector3(w * PX + 0.2f, 0.18f, h * PX + 0.2f), new Vector3(c.x, WALL_H + 0.09f, c.y), M["glassroof"]);
            mb.ToObject("roof", C.geo, false);
        }
        foreach (var wo in CQBJson.L(S.Get("walls")))
        {
            var w_ = CQBJson.L(wo); bool thin = w_.Count > 4 && CQBJson.Truthy(w_[4]) && CQBJson.F(w_[4]) <= 2;
            Wall(C, W(CQBJson.At(w_, 0), CQBJson.At(w_, 1)), W(CQBJson.At(w_, 2), CQBJson.At(w_, 3)), thin ? 0.12f : WALL_H, thin ? 0.08f : 0.2f);
        }
        foreach (var fo in CQBJson.L(S.Get("fills")))
        {
            var f = CQBJson.O(fo); string fc = CQBJson.S(f.Get("col"));
            if (fc == "#000") { C.night = true; continue; }
            var pts = CQBJson.L(f.Get("pts")).Select(q => { var l = CQBJson.L(q); return W(CQBJson.At(l, 0), CQBJson.At(l, 1)); }).ToList();
            var col = Col(fc ?? "y"); float op = Mathf.Min(0.5f, (f.Get("op") != null && CQBJson.F(f.Get("op")) != 0 ? CQBJson.F(f.Get("op")) : 0.14f) * (fc == "m" ? 1.4f : 2.2f));
            if (C.nightGuess) op *= 0.4f;
            var mb = new CQBMesh(); mb.Poly(pts, Glow(col, 0.8f, op), 0.012f);
            var ob = mb.ToObject("fill", C.ovl, false);
            var ft = CQBJson.L(f.Get("t"));
            if (ft.Count >= 2) C.root.timed.Add(new CQBSceneRoot.Timed { go = ob, a = CQBJson.At(ft, 0), b = CQBJson.At(ft, 1) });
            if (fc == "m" && CQBJson.Truthy(S.Get("mass")))
            {
                var raw = CQBJson.L(f.Get("pts")).Select(q => CQBJson.L(q)).ToList();
                float x0 = raw.Min(q => CQBJson.At(q, 0)), x1 = raw.Max(q => CQBJson.At(q, 0)), y0 = raw.Min(q => CQBJson.At(q, 1)), y1 = raw.Max(q => CQBJson.At(q, 1));
                if ((x1 - x0) * (y1 - y0) > 3000 && raw.Count == 4)
                {
                    var c = W((x0 + x1) / 2, (y0 + y1) / 2); float hgt = 3.2f + (((x0 * 7 + y0 * 3) % 3 + 3) % 3) * 3.2f; // Python float modulo
                    var mm = new CQBMesh(); mm.Box(new Vector3((x1 - x0) * PX - 0.3f, hgt, (y1 - y0) * PX - 0.3f), new Vector3(c.x, hgt / 2, c.y), M["wall"]);
                    for (int fl = 1; fl < (int)(hgt / 3.2f); fl++) mm.Box(new Vector3((x1 - x0) * PX - 0.26f, 0.08f, (y1 - y0) * PX - 0.26f), new Vector3(c.x, fl * 3.2f, c.y), M["walltop"]);
                    mm.ToObject("mass", C.geo);
                }
            }
        }
        foreach (var lo in CQBJson.L(S.Get("thin")))
        {
            var l = CQBJson.L(lo); var a = W(CQBJson.At(l, 0), CQBJson.At(l, 1)); var b = W(CQBJson.At(l, 2), CQBJson.At(l, 3));
            string lc = l.Count > 4 ? CQBJson.S(l[4]) : null; var cc = Col(string.IsNullOrEmpty(lc) ? "m" : lc);
            var mb = new CQBMesh(); var m = Glow(cc, 1.2f, 0.8f);
            if (l.Count > 6 && CQBJson.Truthy(l[6]))
            {
                var v = b - a; float L = v.magnitude; int n = Mathf.Max(1, (int)(L / 0.3f));
                for (int i = 0; i < n; i++) mb.Strip(a + v * ((float)i / n), a + v * ((i + 0.6f) / n), 0.03f, m, 0.03f);
            }
            else mb.Strip(a, b, 0.03f, m, 0.03f);
            mb.ToObject("line", C.ovl, false);
            if (l.Count > 5 && CQBJson.At(l, 5) >= 4 && (l.Count <= 4 || string.IsNullOrEmpty(lc) || lc == "w")) Wall(C, a, b, 1.6f, 0.1f);
        }
        foreach (var bo in CQBJson.L(S.Get("boxes")))
        {
            var bx = CQBJson.L(bo); var c = W(CQBJson.At(bx, 0) + CQBJson.At(bx, 2) / 2, CQBJson.At(bx, 1) + CQBJson.At(bx, 3) / 2);
            string label = bx.Count > 4 ? CQBJson.S(bx[4]) : null; string lb = (label ?? "").ToLowerInvariant();
            float hgt = lb.Contains("tower") ? 9 : lb.Contains("vehicle") ? 1.9f : lb.Contains("aircraft") ? 2.6f : lb.Contains("stairs") ? 0.3f : 1.0f;
            var mat = lb.Contains("vehicle") || lb.Contains("aircraft") ? M["vehicle"] : lb.Contains("tower") ? M["wall"] : M["wood"];
            var mb = new CQBMesh(); mb.Box(new Vector3(CQBJson.At(bx, 2) * PX, hgt, CQBJson.At(bx, 3) * PX), new Vector3(c.x, hgt / 2, c.y), mat); mb.ToObject("box", C.geo);
            if (!string.IsNullOrEmpty(label)) Text(C, label, new Vector3(c.x, hgt + 0.5f, c.y), 0.22f, Hex("EEF2EC"), 2.5f);
        }
        foreach (var lo in CQBJson.L(S.Get("labels")))
        {
            var l = CQBJson.L(lo); if (l.Count == 0 || l[0] != null) continue;
            var a = W(CQBJson.At(l, 2), CQBJson.At(l, 3)); string lc = l.Count > 5 ? CQBJson.S(l[5]) : null;
            Text(C, CQBJson.S(l[4]), new Vector3(a.x, 2.75f, a.y), 0.2f, Col(string.IsNullOrEmpty(lc) ? "i" : lc), 2.5f);
        }
        foreach (var mo in CQBJson.L(S.Get("marks")))
        {
            var mk = CQBJson.L(mo); var a = W(CQBJson.At(mk, 1), CQBJson.At(mk, 2)); bool x = CQBJson.S(mk[3]) == "x";
            var ob = Text(C, x ? "X" : "CLEAR", new Vector3(a.x, 2.9f, a.y), 0.3f, Col(x ? "r" : "g"), 3f);
            C.root.timed.Add(new CQBSceneRoot.Timed { go = ob, a = CQBJson.At(mk, 0), b = 1e9f });
        }
    }

    // ------------------------------------------------------------------ multi-storey scenes (cqb_build.build_m3), metres
    static void BuildM3(Ctx C)
    {
        var S = C.S; var M = Materials(); float F = S.Get("fh") != null ? CQBJson.F(S.Get("fh")) : FLOOR_H; C.fh = F;
        float w = CQBJson.F(S.Get("w")), d = CQBJson.F(S.Get("d")); int levels = (int)CQBJson.F(S.Get("levels"));
        var holes = CQBJson.L(S.Get("holes")).Select(o => CQBJson.L(o)).ToList();
        void Slab(int lv)
        {
            float z = lv * F;
            // the slab minus its holes, as a grid of rectangles (cqb_build uses a boolean modifier)
            var hs = holes.Where(h => (int)CQBJson.At(h, 0) == lv).Select(h => new Rect(CQBJson.At(h, 1) - CQBJson.At(h, 3) / 2, -CQBJson.At(h, 2) - CQBJson.At(h, 4) / 2, CQBJson.At(h, 3), CQBJson.At(h, 4))).ToList();
            var xs = new List<float> { -w / 2, w / 2 }; var zs = new List<float> { -d / 2, d / 2 };
            foreach (var h in hs) { xs.Add(Mathf.Clamp(h.xMin, -w / 2, w / 2)); xs.Add(Mathf.Clamp(h.xMax, -w / 2, w / 2)); zs.Add(Mathf.Clamp(h.yMin, -d / 2, d / 2)); zs.Add(Mathf.Clamp(h.yMax, -d / 2, d / 2)); }
            xs = xs.Distinct().OrderBy(v => v).ToList(); zs = zs.Distinct().OrderBy(v => v).ToList();
            var mb = new CQBMesh();
            for (int j = 0; j + 1 < zs.Count; j++)
                for (int i = 0; i + 1 < xs.Count; i++)
                {
                    var cc = new Vector2((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
                    if (hs.Any(h => h.Contains(cc))) continue;
                    float sx = xs[i + 1] - xs[i], sz = zs[j + 1] - zs[j]; if (sx < 1e-4f || sz < 1e-4f) continue;
                    mb.Box(new Vector3(sx, 0.22f, sz), new Vector3(cc.x, z - 0.11f, cc.y), M["slab"]);
                }
            if (!mb.Empty) mb.ToObject("slab", C.geo);
        }
        bool basement = CQBJson.Truthy(S.Get("basement")); string open = CQBJson.S(S.Get("open"));
        for (int lv = basement ? -1 : 0; lv < levels; lv++)
        {
            float z = lv * F;
            if (lv != 0 || basement) Slab(lv);
            else { var mb = new CQBMesh(); mb.Box(new Vector3(w, 0.02f, d), new Vector3(0, -0.004f, 0), M["floor"]); mb.ToObject("floor", C.geo); }
            float hW = F - 0.22f;
            if (CQBJson.Truthy(S.Get("noOuter"))) continue;
            Wall(C, new Vector2(-w / 2, d / 2), new Vector2(w / 2, d / 2), hW, 0.24f, z);
            Wall(C, new Vector2(-w / 2, d / 2), new Vector2(-w / 2, -d / 2), hW, 0.24f, z);
            if (open != "front") Wall(C, new Vector2(-w / 2, -d / 2), new Vector2(w / 2, -d / 2), hW, 0.24f, z);
            if (!CQBJson.Truthy(S.Get("openRight"))) Wall(C, new Vector2(w / 2, d / 2), new Vector2(w / 2, -d / 2), hW, 0.24f, z);
            else { var mb = new CQBMesh(); mb.Box(new Vector3(0.24f, 0.3f, d), new Vector3(w / 2, z + 0.15f, 0), M["wall"]); mb.ToObject("kerb", C.geo); }
            if (open == "front") { var mb = new CQBMesh(); mb.Box(new Vector3(w, 0.3f, 0.24f), new Vector3(0, z + 0.15f, -d / 2), M["wall"]); mb.ToObject("kerb", C.geo); }
        }
        if (!CQBJson.Truthy(S.Get("noRoof"))) Slab(levels);
        foreach (var wo in CQBJson.L(S.Get("walls")))
        {
            var w_ = CQBJson.L(wo); int lv = (int)CQBJson.At(w_, 0);
            float h = w_.Count > 5 && CQBJson.Truthy(w_[5]) ? CQBJson.At(w_, 5) : F - 0.22f, y0 = w_.Count > 6 && CQBJson.Truthy(w_[6]) ? CQBJson.At(w_, 6) : 0;
            float th = w_.Count > 7 && CQBJson.Truthy(w_[7]) ? CQBJson.At(w_, 7) : 0.16f;
            Wall(C, new Vector2(CQBJson.At(w_, 1), -CQBJson.At(w_, 2)), new Vector2(CQBJson.At(w_, 3), -CQBJson.At(w_, 4)), h, th, lv * F + y0);
        }
        foreach (var so in CQBJson.L(S.Get("stairs")))
        {
            var st = CQBJson.L(so); int lv = (int)CQBJson.At(st, 0); float x = CQBJson.At(st, 1), z = CQBJson.At(st, 2), sw = CQBJson.At(st, 3), ln = CQBJson.At(st, 4);
            string dr = CQBJson.S(st[5]); int n = 14; float rise = F / n, run = ln / n; var mb = new CQBMesh();
            for (int i = 0; i < n; i++)
            {
                float off = -ln / 2 + run * (i + 0.5f), hh = rise * (i + 1);
                var size = dr == "x" ? new Vector3(run, hh, sw) : new Vector3(sw, hh, run);
                var ctr = dr == "x" ? new Vector3(x + off, lv * F + hh / 2, -z) : new Vector3(x, lv * F + hh / 2, -(z + off));
                mb.Box(size, ctr, M["step"]);
            }
            mb.ToObject("stairs", C.geo);
        }
        foreach (var eo in CQBJson.L(S.Get("extra")))
        {
            var e = CQBJson.O(eo); var bx = CQBJson.L(e.Get("box"));
            float x = CQBJson.At(bx, 0), y = CQBJson.At(bx, 1), z = CQBJson.At(bx, 2), ew = CQBJson.At(bx, 3), eh = CQBJson.At(bx, 4), ed = CQBJson.At(bx, 5);
            GameObject ob; var mb = new CQBMesh();
            if (e.Get("zone") != null)
            {
                mb.Box(new Vector3(ew, eh, ed), new Vector3(x, y + eh / 2, -z), Glow(Col(CQBJson.S(e.Get("zone"))), 0.6f, e.Get("op") != null ? CQBJson.F(e.Get("op")) : 0.16f));
                ob = mb.ToObject("zone", C.ovl, false);
            }
            else { mb.Box(new Vector3(ew, eh, ed), new Vector3(x, y + eh / 2, -z), CQBJson.Truthy(e.Get("dark")) ? M["dark"] : M["wood"]); ob = mb.ToObject("extra", C.geo); }
            var et = CQBJson.L(e.Get("t")); if (et.Count >= 2) C.root.timed.Add(new CQBSceneRoot.Timed { go = ob, a = CQBJson.At(et, 0), b = CQBJson.At(et, 1) });
            if (e.Get("label") != null) Text(C, CQBJson.S(e.Get("label")), new Vector3(x, y + eh + 0.5f, -z), 0.22f, Hex("EEF2EC"), 2.5f);
        }
        foreach (var lo in CQBJson.L(S.Get("labels")))
        {
            var l = CQBJson.L(lo); string lc = l.Count > 4 ? CQBJson.S(l[4]) : null;
            Text(C, CQBJson.S(l[3]), new Vector3(CQBJson.At(l, 0), CQBJson.At(l, 1), -CQBJson.At(l, 2)), 0.2f, Col(string.IsNullOrEmpty(lc) ? "i" : lc), 2.5f);
        }
        var ld = CQBJson.L(S.Get("ladder"));
        if (ld.Count >= 6)
        {
            var a = new Vector3(CQBJson.At(ld, 0), CQBJson.At(ld, 2), -CQBJson.At(ld, 1)); var b = new Vector3(CQBJson.At(ld, 3), CQBJson.At(ld, 5), -CQBJson.At(ld, 4));
            var side = Vector3.Cross(b - a, Vector3.up); side = side.magnitude > 1e-4f ? side.normalized * 0.22f : new Vector3(0.22f, 0, 0);
            var mb = new CQBMesh();
            foreach (var s in new[] { -1, 1 }) mb.Beam(a + side * s, b + side * s, 0.05f, M["metal"]);
            int n = (int)((b - a).magnitude / 0.3f);
            for (int i = 1; i < n; i++) { var p = Vector3.Lerp(a, b, (float)i / n); mb.Beam(p - side, p + side, 0.03f, M["metal"]); }
            mb.ToObject("ladder", C.geo);
        }
        C.night = CQBJson.Truthy(S.Get("night"));
    }
}
