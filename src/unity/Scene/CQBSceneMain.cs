using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.SceneManagement;
#endif
using Debug = UnityEngine.Debug;

/// <summary>Build(sceneId), Pose(t, u) and Render(...): the Unity version of cqb_build.build_scene and its film render.</summary>
public static partial class CQBScene
{
    public const string SceneDir = GenDir + "/Scenes";
    public static string Ffmpeg = File.Exists("/Users/dhruvthakkar/.local/bin/ffmpeg") ? "/Users/dhruvthakkar/.local/bin/ffmpeg" : "ffmpeg";

    // ------------------------------------------------------------------ build
    /// <summary>Builds scene sceneId of scenes3d.json in a fresh Unity scene (saved to Assets/CQB/Scene/Generated/Scenes/&lt;id&gt;.unity),
    /// with placeholder capsules actor_&lt;i&gt; under "Actors". Returns a one-line summary.</summary>
    public static string Build(string sceneId)
    {
#if UNITY_EDITOR
        if (EditorApplication.isPlayingOrWillChangePlaymode) throw new InvalidOperationException("CQBScene.Build works in Edit mode");
        var sc = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
#endif
        _root = null; _keep.Clear(); _glow.Clear(); _mats.Clear();
        var rec = Record(sceneId); var S = CQBJson.O(rec.Get("S")); bool m3 = CQBJson.Truthy(rec.Get("m3"));
        bool nightGuess = CQBJson.Truthy(S.Get("night")) || CQBJson.L(S.Get("fills")).Any(f => CQBJson.S(CQBJson.O(f).Get("col")) == "#000");
        var M = Materials();

        var rootGo = new GameObject("CQB " + sceneId); var R = rootGo.AddComponent<CQBSceneRoot>(); _root = R;
        R.sceneId = sceneId; R.m3 = m3;
        var C = new Ctx { S = S, m3 = m3, nightGuess = nightGuess, root = R };
        C.geo = new GameObject("Geometry").transform; C.geo.SetParent(rootGo.transform, false);
        C.ovl = new GameObject("Overlays").transform; C.ovl.SetParent(rootGo.transform, false);
        C.lbl = new GameObject("Labels").transform; C.lbl.SetParent(rootGo.transform, false);
        R.actorsParent = new GameObject("Actors").transform; R.actorsParent.SetParent(rootGo.transform, false);
        var lights = new GameObject("Lights").transform; lights.SetParent(rootGo.transform, false);

        if (m3) BuildM3(C); else BuildPlan(C);
        R.floorH = C.fh;
        bool night = C.night || nightGuess; R.night = night;

        // ground
        {
            var mb = new CQBMesh(); float gy = m3 && CQBJson.Truthy(S.Get("basement")) ? -FLOOR_H - 0.01f : -0.02f;
            mb.Box(new Vector3(90, 0.02f, 90), new Vector3(0, gy, 0), M["ground"]); mb.ToObject("ground", C.geo);
            // beyond it the sky shows, as Blender's HDRI did (the procedural sky's lower half is a pale haze)
        }

        // actors: placeholders and the overlays that follow them
        var acts = Actors(sceneId);
        foreach (var a in acts) BuildActorOverlays(C, a, night);
        foreach (var a in acts) MakePlaceholder(R.actorsParent, a);
        if (!m3) BuildPods(C, acts);

        // shots: a tracer and a muzzle flash each
        foreach (var so in CQBJson.L(S.Get("shots")))
        {
            var s = CQBJson.L(so); float t1 = CQBJson.At(s, 0);
            Vector3 a, b;
            if (m3) { a = new Vector3(CQBJson.At(s, 1), CQBJson.At(s, 5) * FLOOR_H + 1.4f, -CQBJson.At(s, 2)); b = new Vector3(CQBJson.At(s, 3), CQBJson.At(s, 6) * FLOOR_H + 1.3f, -CQBJson.At(s, 4)); }
            else { var p = W(CQBJson.At(s, 1), CQBJson.At(s, 2)); var q = W(CQBJson.At(s, 3), CQBJson.At(s, 4)); a = new Vector3(p.x, 1.4f, p.y); b = new Vector3(q.x, 1.3f, q.y); }
            var mb = new CQBMesh(); mb.Beam(new Vector3(0, 0, -0.5f), new Vector3(0, 0, 0.5f), 0.024f, Glow(new Color(1f, 0.85f, 0.45f), 30, 1, null, false, 3.5f));
            var tr = mb.ToObject("tracer", C.ovl, false);
            var fl = new GameObject("flash").AddComponent<Light>(); fl.transform.SetParent(lights, false);
            fl.type = LightType.Point; fl.color = new Color(1, 0.8f, 0.45f); fl.range = 7; fl.intensity = 0; fl.shadows = LightShadows.None;
            R.shots.Add(new CQBSceneRoot.Shot { tracer = tr.transform, flash = fl, t = t1, a = a, b = b });
        }

        SetupLighting(lights, night);
        SetupCamera(C, R, acts);
        CutAwayWalls(C, R, night);
        SetupPost(rootGo.transform, night, out var profile);

        R.L = ClipLength(sceneId, out R.once); R.frames = FrameCount(sceneId);
        Pose(0, 0, 0);
#if UNITY_EDITOR
        SaveBuilt(sceneId, sc, profile);
#endif
        try { OnBuilt?.Invoke(sceneId); } catch (Exception e) { Debug.LogException(e); }
        return $"built {sceneId}: m3={m3} night={night} walls={C.walls.Count} actors={acts.Count} L={R.L}s frames={R.frames} cam az={R.az:0.###} el={R.el:0.###} r={R.r:0.##} target={R.target}";
    }

#if UNITY_EDITOR
    static void SaveBuilt(string sceneId, UnityEngine.SceneManagement.Scene sc, VolumeProfile profile)
    {
        EnsureDir(SceneDir);
        string data = $"{SceneDir}/{sceneId}_data.asset";
        if (AssetDatabase.LoadMainAssetAtPath(data) != null) AssetDatabase.DeleteAsset(data);
        profile.name = sceneId + " post";
        AssetDatabase.CreateAsset(profile, data);
        foreach (var c in profile.components) { c.hideFlags |= HideFlags.HideInHierarchy | HideFlags.HideInInspector; AssetDatabase.AddObjectToAsset(c, profile); }
        foreach (var o in _keep.Distinct()) if (o != null && !AssetDatabase.Contains(o)) AssetDatabase.AddObjectToAsset(o, profile);
        AssetDatabase.SaveAssets();
        EditorSceneManager.SaveScene(sc, $"{SceneDir}/{sceneId}.unity");
    }
#endif

    static void BuildActorOverlays(Ctx C, CQBActor a, bool night)
    {
        var R = C.root;
        if (a.cone > 0)
        {
            var mb = new CQBMesh(); mb.Fan(a.cone, a.spread, Glow(a.coneColor, 1.5f, 0.27f), 32, 0);
            var go = mb.ToObject($"cone {a.index}", C.ovl, false);
            R.overlays.Add(new CQBSceneRoot.Overlay { tr = go.transform, actor = a.index, kind = CQBSceneRoot.Kind.Cone, y = a.drone ? -a.alt + 0.03f : 0.035f });
        }
        if (a.seen.Count > 0)
        {
            var mb = new CQBMesh(); mb.Ring(0.55f, 0.68f, Glow(Hex("E5533D"), 3, 0.9f), 48, 0);
            var go = mb.ToObject($"seen {a.index}", C.ovl, false);
            R.overlays.Add(new CQBSceneRoot.Overlay { tr = go.transform, actor = a.index, kind = CQBSceneRoot.Kind.Ring, y = 0.03f });
        }
        if (a.kind == "o" && !string.IsNullOrEmpty(a.n) && !a.drone && !a.dog)
        {
            var hc = "1234".Contains(a.n) && a.n.Length == 1 ? Hue(a.n) : Hex("5AA9E6");
            var go = Text(C, a.n, Vector3.zero, 0.25f, Color.black, 1, 2, hc, C.ovl, new Color(0.02f, 0.025f, 0.03f));
            go.name = $"badge {a.index}";
            R.overlays.Add(new CQBSceneRoot.Overlay { tr = go.transform, actor = a.index, kind = CQBSceneRoot.Kind.Badge, y = 2.18f });
        }
        if (!a.drone && !a.dog && (a.kind == "h" || a.kind == "c"))
        {
            var mb = new CQBMesh();
            if (a.kind == "h")
            {   // a small red diamond (cqb_build: a 4x2 sphere stretched 1.4 high)
                var m = Glow(Hex("E5533D"), 3, 1); var t = new Vector3(0, 0.14f, 0); var bt = -t;
                Vector3[] eq = { new Vector3(0.1f, 0, 0), new Vector3(0, 0, 0.1f), new Vector3(-0.1f, 0, 0), new Vector3(0, 0, -0.1f) };
                for (int i = 0; i < 4; i++)
                {
                    var p = eq[i]; var q = eq[(i + 1) % 4];
                    mb.Quad(t, p, q, t, Vector3.Cross(p - t, q - t).normalized, m, Vector3.right, Vector3.up);
                    mb.Quad(bt, q, p, bt, Vector3.Cross(q - bt, p - bt).normalized, m, Vector3.right, Vector3.up);
                }
            }
            else mb.Box(Vector3.one * 0.15f, Vector3.zero, Glow(Hex("63B97A"), 3, 1));
            var go = mb.ToObject($"marker {a.index}", C.ovl, false);
            R.overlays.Add(new CQBSceneRoot.Overlay { tr = go.transform, actor = a.index, kind = CQBSceneRoot.Kind.Marker, y = a.kind == "h" ? 2.2f : 2.1f });
        }
        if (night && a.kind == "o" && !a.drone && !a.dog)
        {
            var l = new GameObject($"torch {a.index}").AddComponent<Light>(); l.transform.SetParent(C.ovl, false);
            l.type = LightType.Spot; l.spotAngle = Mathf.Clamp(a.spread * 1.3f, 25, 80); l.innerSpotAngle = l.spotAngle * 0.55f;
            l.range = 22; l.intensity = 9; l.color = new Color(1f, 0.95f, 0.86f); l.shadows = LightShadows.Soft;
            R.overlays.Add(new CQBSceneRoot.Overlay { tr = l.transform, actor = a.index, kind = CQBSceneRoot.Kind.Torch, y = 1.45f });
        }
    }

    /// <summary>Points of domination and the dashed routes to them (plan scenes, operators 1-4 who end inside a room).</summary>
    static void BuildPods(Ctx C, List<CQBActor> acts)
    {
        var rooms = CQBJson.L(C.S.Get("rooms")).Select(o => CQBJson.L(o)).ToList();
        foreach (var a in acts)
        {
            var p = a.p;
            if (a.kind != "o" || p.Count < 2 || a.n == null || a.n.Length != 1 || !"1234".Contains(a.n)) continue;
            var last = p[p.Count - 1]; var first = p[0];
            if (Mathf.Sqrt((last[1] - first[1]) * (last[1] - first[1]) + (last[2] - first[2]) * (last[2] - first[2])) < 20) continue;
            if (!rooms.Any(r => last[1] > CQBJson.At(r, 0) + 4 && last[1] < CQBJson.At(r, 0) + CQBJson.At(r, 2) - 4 && last[2] > CQBJson.At(r, 1) + 4 && last[2] < CQBJson.At(r, 1) + CQBJson.At(r, 3) - 4)) continue;
            var pp = W(last[1], last[2]); var hc = Hue(a.n);
            var mb = new CQBMesh(); var gm = Glow(hc, 2.2f, 0.85f); var fm = Glow(hc, 1.0f, 0.16f);
            mb.Ring(0.42f, 0.52f, gm, 48, 0.03f, pp); mb.Disc(0.42f, fm, 40, 0.028f, pp);
            var pts = new List<Vector2>();
            for (int k = 0; k <= 40; k++) { float tt = p[0][0] + (last[0] - p[0][0]) * k / 40f; var q = KF(p, tt); pts.Add(W(q.x, q.y)); }
            for (int i = 0; i < 40; i += 2) mb.Strip(pts[i], pts[i + 1], 0.035f, gm, 0.034f);
            mb.ToObject($"pod {a.n}", C.ovl, false);
            Text(C, "POD " + a.n, new Vector3(pp.x + 0.55f, 0.35f, pp.y - 0.55f), 0.15f, hc, 3, 0);
        }
    }

    static Material _phMat(Color c, string name)
    {
        var m = Lit(name, c, 0.3f); Keep(m); return m;
    }

    /// <summary>A stand-in for actor a: an empty actor_i at the feet (forward +Z = facing) with a capsule and a nose.</summary>
    static void MakePlaceholder(Transform parent, CQBActor a)
    {
        var go = new GameObject("actor_" + a.index); go.transform.SetParent(parent, false);
        go.AddComponent<CQBPlaceholderActor>().actor = a.index;
        var col = a.kind == "h" ? Hex("8C3B3B") : a.kind == "c" ? Hex("D9D4C7") : a.hue;
        var mat = _phMat(col, $"placeholder {a.index}");
        GameObject Part(PrimitiveType t, Vector3 pos, Vector3 scale)
        {
            var g = GameObject.CreatePrimitive(t); UnityEngine.Object.DestroyImmediate(g.GetComponent<Collider>());
            g.transform.SetParent(go.transform, false); g.transform.localPosition = pos; g.transform.localScale = scale;
            g.GetComponent<MeshRenderer>().sharedMaterial = mat; return g;
        }
        if (a.drone) Part(PrimitiveType.Cube, Vector3.zero, new Vector3(0.5f, 0.12f, 0.5f));
        else if (a.dog) { Part(PrimitiveType.Capsule, new Vector3(0, 0.45f, 0), new Vector3(0.3f, 0.45f, 0.3f)).transform.localRotation = Quaternion.Euler(90, 0, 0); }
        else
        {
            Part(PrimitiveType.Capsule, new Vector3(0, 0.875f, 0), new Vector3(0.5f, 0.875f, 0.4f)).name = "body";
            Part(PrimitiveType.Cube, new Vector3(0, 1.45f, 0.25f), new Vector3(0.12f, 0.12f, 0.3f)).name = "nose";
        }
    }

    // ------------------------------------------------------------------ light, camera, post
    static Material _sky;
    static void SetupLighting(Transform parent, bool night)
    {
        var sun = new GameObject(night ? "moon" : "sun").AddComponent<Light>(); sun.transform.SetParent(parent, false);
        sun.type = LightType.Directional; sun.shadows = LightShadows.Soft; sun.shadowStrength = night ? 0.8f : 0.92f;
        sun.shadowBias = 0.03f; sun.shadowNormalBias = 0.3f;
        if (!night)
        {   // cqb_build: rotation_euler (38, 0, -35) deg, energy 3.2, colour (1, .96, .9)
            sun.transform.rotation = Quaternion.LookRotation(new Vector3(0.353f, -0.788f, 0.505f), Vector3.up);
            sun.intensity = 2.9f; sun.color = new Color(1f, 0.96f, 0.9f);
        }
        else
        {
            sun.transform.rotation = Quaternion.LookRotation(new Vector3(-0.321f, -0.866f, 0.383f), Vector3.up);
            sun.intensity = 0.25f; sun.color = new Color(0.6f, 0.7f, 1f);
        }
        RenderSettings.sun = sun;
        if (_sky == null)
        {
            _sky = new Material(Shader.Find("Skybox/Procedural")) { name = "cqb_sky" };
        }
        _sky.SetFloat("_SunSize", 0.03f); _sky.SetFloat("_AtmosphereThickness", night ? 0.4f : 0.9f);
        _sky.SetColor("_SkyTint", night ? new Color(0.1f, 0.12f, 0.2f) : new Color(0.5f, 0.58f, 0.7f));
        _sky.SetColor("_GroundColor", night ? new Color(0.02f, 0.02f, 0.03f) : new Color(0.62f, 0.68f, 0.76f)); _sky.SetFloat("_Exposure", night ? 0.15f : 1.3f);
        Keep(_sky);
        RenderSettings.skybox = _sky;
        RenderSettings.ambientMode = AmbientMode.Trilight;
        if (!night)
        {
            RenderSettings.ambientSkyColor = new Color(0.54f, 0.62f, 0.76f) * 0.92f;
            RenderSettings.ambientEquatorColor = new Color(0.44f, 0.45f, 0.45f);
            RenderSettings.ambientGroundColor = new Color(0.30f, 0.28f, 0.25f);
            RenderSettings.fog = false;
        }
        else
        {
            RenderSettings.ambientSkyColor = new Color(0.05f, 0.055f, 0.07f);
            RenderSettings.ambientEquatorColor = new Color(0.035f, 0.037f, 0.045f);
            RenderSettings.ambientGroundColor = new Color(0.02f, 0.02f, 0.025f);
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Exponential; RenderSettings.fogDensity = 0.025f;
            RenderSettings.fogColor = new Color(0.03f, 0.035f, 0.05f);
        }
        RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
        RenderSettings.reflectionIntensity = night ? 0.2f : 0.7f;
        DynamicGI.UpdateEnvironment();
    }

    static void SetupCamera(Ctx C, CQBSceneRoot R, List<CQBActor> acts)
    {
        var S = C.S;
        Bounds? bb = null;
        foreach (var w in C.walls) { var b = w.ob.GetComponent<MeshRenderer>().bounds; if (bb == null) bb = b; else { var x = bb.Value; x.Encapsulate(b); bb = x; } }
        var B = bb ?? new Bounds(new Vector3(0, 1.2f, 0), new Vector3(12, 2.4f, 8));
        if (CQBJson.Truthy(S.Get("wide")) && !C.m3)
        {
            var pts = new List<Vector2>();
            foreach (var a in acts) foreach (var k in a.p) pts.Add(W(k[1], k[2]));
            foreach (var bo in CQBJson.L(S.Get("boxes"))) { var bx = CQBJson.L(bo); pts.Add(W(CQBJson.At(bx, 0), CQBJson.At(bx, 1))); }
            foreach (var lo in CQBJson.L(S.Get("thin"))) { var l = CQBJson.L(lo); pts.Add(W(CQBJson.At(l, 0), CQBJson.At(l, 1))); pts.Add(W(CQBJson.At(l, 2), CQBJson.At(l, 3))); }
            foreach (var q in pts) B.Encapsulate(new Vector3(q.x, B.center.y, q.y));
        }
        var ctr = B.center; var size = B.size; // Blender size.x = x, size.y = Unity z, size.z = Unity y
        float R0 = C.m3 ? Mathf.Max(size.x, size.z, size.y * 1.3f) * 1.55f + 4 : Mathf.Max(size.x * 0.95f, size.z * 1.25f) + 3.5f;
        R.az = S.Get("az") != null ? CQBJson.F(S.Get("az")) : -0.62f;
        R.el = S.Get("el") != null ? CQBJson.F(S.Get("el")) : (C.m3 ? 0.42f : 0.92f);
        R.r = S.Get("dist") != null ? CQBJson.F(S.Get("dist")) : R0;
        R.target = new Vector3(ctr.x, C.m3 ? ctr.y * 0.8f : 0f, ctr.z);
        var cam = new GameObject("cam").AddComponent<Camera>(); cam.transform.SetParent(R.transform, false);
        cam.fieldOfView = 38; cam.nearClipPlane = 0.1f; cam.farClipPlane = 1500; cam.allowHDR = true; cam.allowMSAA = true;
        cam.clearFlags = CameraClearFlags.Skybox; cam.tag = "MainCamera";
        var ad = cam.gameObject.AddComponent<UniversalAdditionalCameraData>();
        ad.renderPostProcessing = true; ad.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing; ad.antialiasingQuality = AntialiasingQuality.High;
        ad.renderShadows = true; ad.stopNaN = true; ad.dithering = true;
        R.cam = cam; R.PoseCamera(0);
    }

    /// <summary>cqb_build: walls between the camera and the action are hidden (and, by day, cast no shadow).</summary>
    static void CutAwayWalls(Ctx C, CQBSceneRoot R, bool night)
    {
        var cp = R.CameraPos(0.5f); var c = new Vector2(cp.x - R.target.x, cp.z - R.target.z); float cl = c.magnitude; if (cl < 1e-6f) cl = 1; c /= cl;
        foreach (var w in C.walls)
        {
            if (w.h <= 1) continue;
            var d = new Vector2(w.c.x - R.target.x, w.c.z - R.target.z);
            float along = Vector2.Dot(d, c), facing = Mathf.Abs(Vector2.Dot(w.n, c));
            if (along > (night ? 0.3f : 1.2f) && facing > 0.35f && R.el < 1.25f)
                foreach (var ob in new[] { w.ob, w.cap })
                {
                    var mr = ob.GetComponent<MeshRenderer>();
                    if (night) mr.shadowCastingMode = ShadowCastingMode.ShadowsOnly; else mr.enabled = false;
                    ob.name += " (cut away)";
                }
        }
    }

    static void SetupPost(Transform parent, bool night, out VolumeProfile profile)
    {
        profile = ScriptableObject.CreateInstance<VolumeProfile>();
        var tm = profile.Add<Tonemapping>(true); tm.mode.Override(TonemappingMode.ACES);
        var bl = profile.Add<Bloom>(true); bl.threshold.Override(1.05f); bl.intensity.Override(0.35f); bl.scatter.Override(0.55f); bl.highQualityFiltering.Override(true);
        var ca = profile.Add<ColorAdjustments>(true); ca.postExposure.Override(night ? 0.9f : -0.05f); ca.contrast.Override(10f); ca.saturation.Override(-2f);
        var vg = profile.Add<Vignette>(true); vg.intensity.Override(0.16f); vg.smoothness.Override(0.45f);
        var wb = profile.Add<WhiteBalance>(true); wb.temperature.Override(night ? -4f : 0f);
        var go = new GameObject("PostFX"); go.transform.SetParent(parent, false);
        var v = go.AddComponent<Volume>(); v.isGlobal = true; v.priority = 10; v.sharedProfile = profile;
    }

    // ------------------------------------------------------------------ time
    static List<ICQBTimed> _timedCache;

    /// <summary>Poses the open scene for clip time t and camera-path parameter u (0..1): sets CQBScene.Time, poses
    /// ICQBTimed components with order &lt; 100 (placeholders), raises OnTime, poses ICQBTimed with order &gt;= 100, then the
    /// overlays (they follow the actor_i objects), the camera and the camera-facing labels.</summary>
    public static void Pose(float t, float u, int frame = -1)
    {
        Time = t; U = u; Frame = frame;
        var timed = _timedCache ?? FindTimed();
        foreach (var c in timed) if (c is UnityEngine.Object o && o != null && c.CQBOrder < 100) c.CQBTime(t);
        try { OnTime?.Invoke(t); } catch (Exception e) { Debug.LogException(e); }
        foreach (var c in timed) if (c is UnityEngine.Object o && o != null && c.CQBOrder >= 100) c.CQBTime(t);
        var R = Root; if (R == null) return;
        R.PoseOverlays(t); R.PoseCamera(u); R.FaceCamera();
    }

    /// <summary>Poses the scene at frame i of the film (t = i / fps, looped or clamped; u = i / (frames - 1)).</summary>
    public static void PoseFrame(int i, float fps = FPS)
    {
        var R = Root; int N = Mathf.Max(2, Mathf.RoundToInt(R.L * fps)); float tt = i / fps;
        Pose(R.once ? Mathf.Min(tt, R.L) : tt % R.L, i / (float)(N - 1), i);
    }

    static List<ICQBTimed> FindTimed() =>
        UnityEngine.Object.FindObjectsByType<MonoBehaviour>(FindObjectsInactive.Exclude).OfType<ICQBTimed>().OrderBy(c => c.CQBOrder).ToList();

    // ------------------------------------------------------------------ render
    /// <summary>Renders frames of the built scene (builds it first if another scene is open) to outDir/frame_00000.png ...,
    /// stepping time deterministically: frame i is t = i / fps (looped like cqb_build), for from &lt;= t &lt; to (to &lt; 0: the
    /// whole clip, frames 0 .. N-1 with N = max(2, round(L * fps))). supersample renders at k x the size and averages down
    /// (on top of SMAA). Returns a summary with the seconds per frame.</summary>
    public static string Render(string sceneId, string outDir, int width = 1280, int height = 800, float fps = 24, float from = 0, float to = -1, int supersample = 2)
    {
        if (Root == null || Root.sceneId != sceneId) Build(sceneId);
        var R = Root; var cam = R.cam;
        Directory.CreateDirectory(outDir);
        foreach (var f in Directory.GetFiles(outDir, "frame_*.png")) File.Delete(f);
        int N = Mathf.Max(2, Mathf.RoundToInt(R.L * fps));
        int i0 = Mathf.Max(0, Mathf.CeilToInt(from * fps - 1e-3f)), i1 = to < 0 ? N - 1 : Mathf.Min(N - 1, Mathf.CeilToInt(to * fps - 1e-3f) - 1);
        int ss = Mathf.Max(1, supersample);

        var urp = GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
        float oldShadow = urp ? urp.shadowDistance : 0; int oldMsaa = urp ? urp.msaaSampleCount : 1;
        if (urp) { urp.shadowDistance = Mathf.Max(oldShadow, R.r * 2.2f + 15); }
        var big = new RenderTexture(width * ss, height * ss, 24, GraphicsFormat.R8G8B8A8_SRGB) { name = "cqb big", antiAliasing = 1 };
        var small = ss > 1 ? new RenderTexture(width, height, 0, GraphicsFormat.R8G8B8A8_SRGB) { name = "cqb out" } : big;
        big.Create(); small.Create();
        var tex = new Texture2D(width, height, TextureFormat.RGB24, false, false);
        var oldTarget = cam.targetTexture; cam.targetTexture = big;
        _timedCache = FindTimed();
        var tasks = new Queue<Task>(); var sw = Stopwatch.StartNew(); int n = 0; double renderSec = 0;
        try
        {
            for (int i = i0; i <= i1; i++)
            {
                var fsw = Stopwatch.StartNew();
                PoseFrame(i, fps);
                RenderCamera(cam, big);
                if (ss > 1) Graphics.Blit(big, small);
                var prev = RenderTexture.active; RenderTexture.active = small;
                tex.ReadPixels(new Rect(0, 0, width, height), 0, 0, false);
                RenderTexture.active = prev;
                var raw = tex.GetRawTextureData<byte>().ToArray();
                renderSec += fsw.Elapsed.TotalSeconds;
                string path = Path.Combine(outDir, $"frame_{n:D5}.png"); n++;
                tasks.Enqueue(Task.Run(() => File.WriteAllBytes(path, ImageConversion.EncodeArrayToPNG(raw, GraphicsFormat.R8G8B8_SRGB, (uint)width, (uint)height))));
                while (tasks.Count > 12) tasks.Dequeue().Wait();
            }
            while (tasks.Count > 0) tasks.Dequeue().Wait();
        }
        finally
        {
            _timedCache = null; cam.targetTexture = oldTarget; RenderTexture.active = null;
            if (urp) { urp.shadowDistance = oldShadow; urp.msaaSampleCount = oldMsaa; }
            UnityEngine.Object.DestroyImmediate(tex); if (small != big) { small.Release(); UnityEngine.Object.DestroyImmediate(small); }
            big.Release(); UnityEngine.Object.DestroyImmediate(big);
        }
        double tot = sw.Elapsed.TotalSeconds;
        return $"rendered {sceneId}: {n} frames {width}x{height} ss{ss} t={i0 / fps:0.###}..{i1 / fps:0.###}s to {outDir}; {tot / Math.Max(1, n):0.###} s/frame wall ({renderSec / Math.Max(1, n):0.###} render+readback)";
    }

    static void RenderCamera(Camera cam, RenderTexture rt)
    {
        var req = new RenderPipeline.StandardRequest { destination = rt };
        if (RenderPipeline.SupportsRenderRequest(cam, req)) RenderPipeline.SubmitRenderRequest(cam, req);
        else { cam.targetTexture = rt; cam.Render(); }
    }

    /// <summary>Encodes outDir/frame_%05d.png to an H.264 MP4 (yuv420p, CRF, faststart) with ffmpeg. Returns the file path.</summary>
    public static string EncodeMp4(string framesDir, string outMp4, float fps = 24, int crf = 20)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outMp4)));
        var psi = new ProcessStartInfo(Ffmpeg, $"-y -v error -framerate {fps.ToString(System.Globalization.CultureInfo.InvariantCulture)} -i \"{Path.Combine(framesDir, "frame_%05d.png")}\" -c:v libx264 -preset slow -crf {crf} -pix_fmt yuv420p -movflags +faststart \"{outMp4}\"")
        { UseShellExecute = false, RedirectStandardError = true, RedirectStandardOutput = true, CreateNoWindow = true };
        using var p = Process.Start(psi);
        string err = p.StandardError.ReadToEnd(); p.WaitForExit();
        if (p.ExitCode != 0) throw new Exception("ffmpeg failed: " + err);
        return outMp4;
    }

    /// <summary>Render + encode: the whole clip of sceneId to outMp4 (frames kept in framesDir, default next to the MP4).</summary>
    public static string RenderFilm(string sceneId, string outMp4, int width = 1280, int height = 800, float fps = 24, string framesDir = null, int supersample = 2)
    {
        framesDir ??= Path.Combine(Path.GetDirectoryName(Path.GetFullPath(outMp4)), Path.GetFileNameWithoutExtension(outMp4) + "_frames");
        var s = Render(sceneId, framesDir, width, height, fps, 0, -1, supersample);
        EncodeMp4(framesDir, outMp4, fps);
        return s + "; encoded " + outMp4;
    }
}
