using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
#if UNITY_EDITOR
using UnityEditor;
#endif

/// <summary>Materials of the CQB scenes: procedural textures (plaster, worn concrete, gravel ground, wood) generated once
/// into Assets/CQB/Scene/Generated, URP Lit materials, and the flat glowing overlay material (CQB/Glow).</summary>
public static partial class CQBScene
{
    public const string GenDir = "Assets/CQB/Scene/Generated";
    const int TexVersion = 7;

    // ------------------------------------------------------------------ tileable noise
    static float Hash(int x, int y, int seed)
    {
        unchecked
        {
            uint h = (uint)(x * 374761393 + y * 668265263 + seed * 982451653);
            h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
            return (h & 0xFFFFFF) / (float)0xFFFFFF;
        }
    }
    static float Smooth(float t) => t * t * (3 - 2 * t);
    /// <summary>Value noise on a lattice that repeats every `period` cells.</summary>
    static float VNoise(float x, float y, int period, int seed)
    {
        int x0 = Mathf.FloorToInt(x), y0 = Mathf.FloorToInt(y); float fx = Smooth(x - x0), fy = Smooth(y - y0);
        int m(int a) => ((a % period) + period) % period;
        float a00 = Hash(m(x0), m(y0), seed), a10 = Hash(m(x0 + 1), m(y0), seed), a01 = Hash(m(x0), m(y0 + 1), seed), a11 = Hash(m(x0 + 1), m(y0 + 1), seed);
        return Mathf.Lerp(Mathf.Lerp(a00, a10, fx), Mathf.Lerp(a01, a11, fx), fy);
    }
    /// <summary>Fractal noise, u/v in 0..1 (tiles), base frequency f cells per tile.</summary>
    static float Fbm(float u, float v, int f, int oct, int seed, float gain = 0.5f)
    {
        float s = 0, a = 1, norm = 0;
        for (int o = 0; o < oct; o++) { s += a * VNoise(u * f, v * f, f, seed + o * 17); norm += a; a *= gain; f *= 2; }
        return s / norm;
    }
    /// <summary>Distance to the nearest jittered cell point (tileable Worley), u/v in 0..1, f cells per tile.</summary>
    static float Worley(float u, float v, int f, int seed, out float id)
    {
        float x = u * f, y = v * f; int cx = Mathf.FloorToInt(x), cy = Mathf.FloorToInt(y); float best = 9; id = 0;
        for (int j = -1; j <= 1; j++)
            for (int i = -1; i <= 1; i++)
            {
                int gx = cx + i, gy = cy + j; int mx = ((gx % f) + f) % f, my = ((gy % f) + f) % f;
                float px = gx + Hash(mx, my, seed), py = gy + Hash(mx, my, seed + 1);
                float d = (px - x) * (px - x) + (py - y) * (py - y);
                if (d < best) { best = d; id = Hash(mx, my, seed + 2); }
            }
        return Mathf.Sqrt(best);
    }

    delegate void TexFn(float u, float v, out Color albedo, out float height);

    static void MakeTex(string name, int size, TexFn fn, float bump, out Texture2D alb, out Texture2D nrm)
    {
        var col = new Color[size * size]; var h = new float[size * size];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++) { fn((x + 0.5f) / size, (y + 0.5f) / size, out var c, out var hh); col[y * size + x] = c; h[y * size + x] = hh; }
        var nc = new Color[size * size];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                float hl = h[y * size + (x + size - 1) % size], hr = h[y * size + (x + 1) % size];
                float hd = h[((y + size - 1) % size) * size + x], hu = h[((y + 1) % size) * size + x];
                var nn = new Vector3((hl - hr) * bump, (hd - hu) * bump, 1).normalized;
                nc[y * size + x] = new Color(nn.x * 0.5f + 0.5f, nn.y * 0.5f + 0.5f, nn.z * 0.5f + 0.5f, 1);
            }
        alb = new Texture2D(size, size, TextureFormat.RGBA32, true, false); alb.SetPixels(col); alb.Apply();
        nrm = new Texture2D(size, size, TextureFormat.RGBA32, true, true); nrm.SetPixels(nc); nrm.Apply();
        alb.name = name; nrm.name = name + "_n";
    }

    static Color Lin(float r, float g, float b) => new Color(r, g, b, 1);

    static void PlasterFn(float u, float v, out Color c, out float h)
    {
        float blot = Fbm(u, v, 3, 5, 11), grain = Fbm(u, v, 48, 3, 12), fine = Hash((int)(u * 1024), (int)(v * 1024), 13);
        float stain = Mathf.SmoothStep(0.62f, 0.8f, Fbm(u, v, 5, 4, 14));
        float k = 0.93f + (blot - 0.5f) * 0.08f + (grain - 0.5f) * 0.03f + (fine - 0.5f) * 0.012f - stain * 0.04f;
        c = Lin(0.80f * k, 0.78f * k, 0.785f * k);
        h = grain * 0.25f + fine * 0.05f + blot * 0.6f;
    }

    static void ConcreteFn(float u, float v, out Color c, out float h)
    {
        float blot = Fbm(u, v, 4, 6, 21), mid = Fbm(u, v, 16, 4, 22), fine = Hash((int)(u * 1024), (int)(v * 1024), 23);
        float stain = Mathf.SmoothStep(0.58f, 0.78f, Fbm(u, v, 6, 5, 24));
        float crack = Mathf.SmoothStep(0.035f, 0.0f, Mathf.Abs(Fbm(u, v, 6, 5, 25) - 0.5f)) * Mathf.SmoothStep(0.45f, 0.6f, Fbm(u, v, 3, 3, 26));
        float pores = Mathf.SmoothStep(0.06f, 0.02f, Worley(u, v, 90, 27, out _)) * 0.5f;
        float k = 0.86f + (blot - 0.5f) * 0.16f + (mid - 0.5f) * 0.09f + (fine - 0.5f) * 0.05f - stain * 0.12f - crack * 0.35f - pores * 0.12f;
        c = Lin(0.50f * k, 0.50f * k, 0.495f * k);
        h = mid * 0.5f + fine * 0.15f - crack * 0.8f - pores * 0.4f;
    }

    static void GroundFn(float u, float v, out Color c, out float h)
    {
        float blot = Fbm(u, v, 3, 6, 31), mid = Fbm(u, v, 24, 4, 32), speck = Fbm(u, v, 256, 2, 37);
        float d = Worley(u, v, 200, 33, out float id); float peb = Mathf.SmoothStep(0.42f, 0.18f, d) * (id > 0.55f ? 1 : 0);
        float streak = Fbm(u, v * 0.25f + Fbm(u, v, 4, 2, 36) * 0.2f, 16, 3, 35);
        float k = 0.84f + (blot - 0.5f) * 0.28f + (mid - 0.5f) * 0.14f + (speck - 0.5f) * 0.3f + (streak - 0.5f) * 0.1f + peb * (id - 0.75f) * 0.5f;
        c = Lin(0.43f * k, 0.425f * k, 0.41f * k);
        h = speck * 0.5f + peb * 0.4f + mid * 0.3f;
    }

    static void WoodFn(float u, float v, out Color c, out float h)
    {
        float warp = Fbm(u, v, 4, 4, 41) * 6f;
        float ring = Mathf.Sin((u * 40 + warp) * Mathf.PI) * 0.5f + 0.5f;
        float plank = Mathf.Floor(u * 4); float pv = Hash((int)plank, 0, 42);
        float seam = Mathf.SmoothStep(0.012f, 0.0f, Mathf.Abs(u * 4 - Mathf.Round(u * 4)) / 4f);
        float fine = Fbm(u, v * 0.2f, 64, 2, 43);
        float k = 0.8f + ring * 0.18f + (pv - 0.5f) * 0.2f + (fine - 0.5f) * 0.1f - seam * 0.5f;
        c = Lin(0.42f * k, 0.27f * k, 0.15f * k);
        h = ring * 0.3f + fine * 0.3f - seam;
    }

    static readonly Dictionary<string, Material> _mats = new Dictionary<string, Material>();

#if UNITY_EDITOR
    static void EnsureDir(string d) { if (!AssetDatabase.IsValidFolder(d)) { var p = Path.GetDirectoryName(d).Replace('\\', '/'); EnsureDir(p); AssetDatabase.CreateFolder(p, Path.GetFileName(d)); } }

    static Texture2D SaveTex(Texture2D t, bool normal)
    {
        string path = $"{GenDir}/Textures/{t.name}.png";
        File.WriteAllBytes(path, t.EncodeToPNG());
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceUpdate);
        var ti = (TextureImporter)AssetImporter.GetAtPath(path);
        ti.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
        ti.sRGBTexture = !normal; ti.wrapMode = TextureWrapMode.Repeat; ti.anisoLevel = 8; ti.mipmapEnabled = true;
        ti.filterMode = FilterMode.Trilinear; ti.textureCompression = TextureImporterCompression.Uncompressed;
        ti.SaveAndReimport();
        return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    static void GetTex(string name, int size, TexFn fn, float bump, out Texture2D alb, out Texture2D nrm)
    {
        string pa = $"{GenDir}/Textures/{name}.png", pn = $"{GenDir}/Textures/{name}_n.png", stamp = $"{GenDir}/Textures/{name}.v{TexVersion}";
        alb = AssetDatabase.LoadAssetAtPath<Texture2D>(pa); nrm = AssetDatabase.LoadAssetAtPath<Texture2D>(pn);
        if (alb != null && nrm != null && File.Exists(stamp)) return;
        EnsureDir(GenDir + "/Textures");
        MakeTex(name, size, fn, bump, out var a, out var n);
        alb = SaveTex(a, false); nrm = SaveTex(n, true);
        foreach (var f in Directory.GetFiles(GenDir + "/Textures", name + ".v*")) File.Delete(f);
        File.WriteAllText(stamp, "");
        UnityEngine.Object.DestroyImmediate(a); UnityEngine.Object.DestroyImmediate(n);
    }

    static Material SaveMat(Material m)
    {
        EnsureDir(GenDir + "/Materials");
        string path = $"{GenDir}/Materials/{m.name}.mat";
        var old = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (old != null) { old.shader = m.shader; old.CopyPropertiesFromMaterial(m); old.shaderKeywords = m.shaderKeywords; old.renderQueue = m.renderQueue; EditorUtility.SetDirty(old); UnityEngine.Object.DestroyImmediate(m); return old; }
        AssetDatabase.CreateAsset(m, path); return m;
    }
#endif

    static Material Lit(string name, Color baseCol, float smooth, float metal = 0, Texture2D alb = null, Texture2D nrm = null, float tile = 1f, float bump = 1f)
    {
        var m = new Material(Shader.Find("Universal Render Pipeline/Lit")) { name = name };
        m.SetColor("_BaseColor", baseCol); m.SetFloat("_Smoothness", smooth); m.SetFloat("_Metallic", metal);
        if (alb) { m.SetTexture("_BaseMap", alb); m.SetTextureScale("_BaseMap", Vector2.one * tile); }
        if (nrm) { m.SetTexture("_BumpMap", nrm); m.SetFloat("_BumpScale", bump); m.EnableKeyword("_NORMALMAP"); }
        m.enableInstancing = true;
        return m;
    }

    static void MakeTransparent(Material m, float alpha)
    {
        var c = m.GetColor("_BaseColor"); c.a = alpha; m.SetColor("_BaseColor", c);
        m.SetFloat("_Surface", 1); m.SetFloat("_Blend", 0); m.SetFloat("_ZWrite", 0); m.SetFloat("_Cull", 2);
        m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha); m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
        m.SetFloat("_SrcBlendAlpha", (float)BlendMode.One); m.SetFloat("_DstBlendAlpha", (float)BlendMode.OneMinusSrcAlpha);
        m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); m.SetOverrideTag("RenderType", "Transparent");
        m.renderQueue = (int)RenderQueue.Transparent;
        m.SetShaderPassEnabled("DepthOnly", false); m.SetShaderPassEnabled("ShadowCaster", false);
    }

    /// <summary>The scene's shared lit materials: wall, floor, ground, wood, walltop, slab, step, box, vehicle, glassroof, mass, dark, metal.</summary>
    public static Dictionary<string, Material> Materials()
    {
        if (_mats.Count > 0 && _mats["wall"] != null) return _mats;
        _mats.Clear();
#if UNITY_EDITOR
        GetTex("plaster", 512, PlasterFn, 2.5f, out var pa, out var pn);
        GetTex("concrete", 1024, ConcreteFn, 5f, out var ca, out var cn);
        GetTex("ground", 1024, GroundFn, 5f, out var ga, out var gn);
        GetTex("wood", 512, WoodFn, 4f, out var wa, out var wn);
        Material S(Material m) => SaveMat(m);
#else
        Texture2D pa = null, pn = null, ca = null, cn = null, ga = null, gn = null, wa = null, wn = null;
        Material S(Material m) => m;
#endif
        _mats["wall"] = S(Lit("cqb_wall", Color.white, 0.12f, 0, pa, pn, 1f / 2.2f, 0.35f));
        _mats["floor"] = S(Lit("cqb_floor", Color.white, 0.22f, 0, ca, cn, 1f / 3.5f, 0.7f));
        _mats["ground"] = S(Lit("cqb_ground", new Color(0.93f, 0.93f, 0.92f), 0.08f, 0, ga, gn, 1f / 5f, 0.8f));
        _mats["wood"] = S(Lit("cqb_wood", Color.white, 0.3f, 0, wa, wn, 1f / 1.2f, 0.5f));
        _mats["walltop"] = S(Lit("cqb_walltop", Hex("8C9D97"), 0.15f));
        _mats["slab"] = S(Lit("cqb_slab", Hex("9AA8A3"), 0.1f));
        _mats["step"] = S(Lit("cqb_step", Hex("B4C0BB"), 0.15f));
        _mats["box"] = S(Lit("cqb_box", Hex("50616A"), 0.4f));
        _mats["vehicle"] = S(Lit("cqb_vehicle", Hex("3C463F"), 0.65f, 0.4f));
        var gr = Lit("cqb_glassroof", Hex("8FA6AE"), 0.85f); MakeTransparent(gr, 0.3f); _mats["glassroof"] = S(gr);
        _mats["mass"] = S(Lit("cqb_mass", Hex("3B4A4F"), 0.1f));
        _mats["dark"] = S(Lit("cqb_dark", Hex("0E1416"), 0.1f));
        _mats["metal"] = S(Lit("cqb_metal", Hex("1B1D1F"), 0.65f, 0.7f));
        return _mats;
    }

    // ------------------------------------------------------------------ glow (per scene, kept in the scene's data asset)
    static Dictionary<string, Material> _glow = new Dictionary<string, Material>();
    static Shader _glowShader;

    /// <summary>Emission strength (Blender) to a linear multiplier that reads the same under ACES as AgX did.</summary>
    public static float GlowK(float strength) => Mathf.Lerp(0.75f, 1.45f, Mathf.Clamp01(strength / 3f));

    /// <summary>Flat glowing overlay: sRGB colour, cqb_build emission strength, alpha.</summary>
    public static Material Glow(Color srgb, float strength, float alpha, Texture tex = null, bool overlay = false, float k = -1)
    {
        string key = $"{ColorUtility.ToHtmlStringRGB(srgb)}_{strength:0.##}_{alpha:0.##}_{(tex ? tex.name + tex.GetHashCode() : "-")}_{overlay}_{k:0.##}";
        if (_glow.TryGetValue(key, out var m) && m != null) return m;
        if (_glowShader == null) _glowShader = Shader.Find("CQB/Glow");
        m = new Material(_glowShader) { name = "glow_" + key };
        var lin = srgb.linear * (k > 0 ? k : GlowK(strength)); lin.a = alpha;
        m.SetColor("_Color", lin.gamma.WithA(alpha));
        if (tex) m.SetTexture("_MainTex", tex);
        if (overlay) { m.SetFloat("_ZTest", (float)CompareFunction.Always); m.renderQueue = 3100; }
        else m.renderQueue = 3000;
        _glow[key] = m; Keep(m);
        return m;
    }

    static Color WithA(this Color c, float a) { c.a = a; return c; }
}
