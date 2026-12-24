using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

/// <summary>Anything in the built scene that wants to be posed at clip time t (seconds) before each rendered frame.
/// Components implementing this are found in the open scene each frame, so they survive script reloads.</summary>
public interface ICQBTimed
{
    /// <summary>Lower runs first. Placeholder actors use 0, scene overlays run after everything (they follow actors).</summary>
    int CQBOrder { get; }
    void CQBTime(float t);
}

/// <summary>One actor of a scene (an entry of S.actors), with everything needed to place and pose it.</summary>
[Serializable]
public class CQBActor
{
    public int index;            // index in S.actors; its GameObject is named actor_<index>
    public string kind;          // "o" operator, "h" hostile, "c" civilian (S.actors[i].k)
    public string n;             // operator number ("1".."4", or other text), may be null
    public bool drone, dog;
    public Color hue;            // team colour (sRGB): HUES[n] for 1-4, else blue 5AA9E6
    public Color coneColor;      // colour of the sector cone (sRGB), same rule as cqb_build
    public List<float[]> p = new List<float[]>(); // keyframes [t, x, y, angDeg, lv]: plan units (1/32 m) or metres for m3
    public List<Vector2> hide = new List<Vector2>(), unseen = new List<Vector2>(), seen = new List<Vector2>(),
                         down = new List<Vector2>(), nocone = new List<Vector2>();
    public float from = float.NaN; // hidden before this time (NaN: never)
    public float cone;           // sector length in metres (already converted from plan units), 0 = none
    public float spread;         // sector spread in degrees (default 24 hostile / 30 others)
    public float alt;            // drone altitude (m)
    public int lv;               // storey for plan scenes
    [NonSerialized] public Dictionary<string, object> raw; // the JSON object as read

    /// <summary>Plan keyframe at t (eased exactly like cqb_build.kf): x, y, angle (deg), level.</summary>
    public Vector4 KeyAt(float t) => CQBScene.KF(p, t);
    /// <summary>World position (feet on the floor, drones at altitude) and Unity yaw (deg, for a model facing +Z) at t.</summary>
    public void PoseAt(float t, out Vector3 pos, out float yawDeg) => CQBScene.ActorPose(this, t, out pos, out yawDeg);
    public bool Hidden(float t) => CQBScene.Within(hide, t) || (!float.IsNaN(from) && t < from);
    public bool Unseen(float t) => CQBScene.Within(unseen, t);
    public bool Down(float t) => CQBScene.Within(down, t);
    public bool Seen(float t) => CQBScene.Within(seen, t);
    public bool ConeOff(float t) => CQBScene.Within(nocone, t) || Down(t) || Unseen(t);
}

/// <summary>Builds the CQB course's 3D lesson scenes in Unity and renders them as films.
/// Coordinates: plan units are 1/32 m with the origin at plan (240, 150); Unity = (x - 240) / 32, level * 3.2, -(y - 150) / 32.
/// (Blender (x, y, z) maps to Unity (x, z, y).) Multi-storey (m3) scenes are in metres: app (x, y up, z) -> Unity (x, y, -z).</summary>
public static partial class CQBScene
{
    public const string ScenesJson = "/Users/dhruvthakkar/CQB/.claude/worktrees/fluid-soldier-motion-9eb406/src/scenes3d.json";
    public const float FPS = 24f, PX = 1f / 32f, WALL_H = 2.35f, FLOOR_H = 3.2f;

    // ------------------------------------------------------------------ clock
    /// <summary>Clip time (s) of the frame being rendered (looped like cqb_build: t = frameTime % L, or clamped if once).</summary>
    public static float Time;
    /// <summary>Frame index being rendered (0-based) and the camera-path parameter u (0..1 over the clip).</summary>
    public static int Frame;
    public static float U;
    /// <summary>Invoked with the clip time before each frame is rendered (after placeholders, before overlays/camera).
    /// Static subscriptions are lost on script reload; components implementing ICQBTimed are not.</summary>
    public static event Action<float> OnTime;
    /// <summary>Invoked at the end of Build(sceneId) with the scene id (actors can be spawned here).</summary>
    public static event Action<string> OnBuilt;

    // ------------------------------------------------------------------ data
    static Dictionary<string, Dictionary<string, object>> _recs;
    static DateTime _recsTime;

    public static Dictionary<string, Dictionary<string, object>> Records()
    {
        var mt = File.GetLastWriteTimeUtc(ScenesJson);
        if (_recs == null || mt != _recsTime)
        {
            _recs = new Dictionary<string, Dictionary<string, object>>();
            foreach (var o in CQBJson.L(CQBJson.Parse(File.ReadAllText(ScenesJson))))
            {
                var d = CQBJson.O(o); if (d != null) _recs[CQBJson.S(d.Get("id"))] = d;
            }
            _recsTime = mt;
        }
        return _recs;
    }

    /// <summary>The scenes3d.json record {id, title, m3, S, ...} for a scene.</summary>
    public static Dictionary<string, object> Record(string sceneId)
    {
        if (!Records().TryGetValue(sceneId, out var r)) throw new ArgumentException("no scene " + sceneId + " in " + ScenesJson);
        return r;
    }
    public static string RecordJson(string sceneId) => CQBJson.Write(Record(sceneId));
    public static IEnumerable<string> SceneIds() => Records().Keys;
    public static bool IsM3(string sceneId) => CQBJson.Truthy(Record(sceneId).Get("m3"));

    /// <summary>Clip length L in seconds (S.loop, default 8) and whether it plays once (S.once) instead of looping.</summary>
    public static float ClipLength(string sceneId, out bool once)
    {
        var S = CQBJson.O(Record(sceneId).Get("S"));
        once = CQBJson.Truthy(S.Get("once"));
        return S.Get("loop") != null ? CQBJson.F(S.Get("loop")) : 8f;
    }
    /// <summary>Number of frames of the film: max(2, round(L * fps)) (cqb_build renders frames 1..N, i.e. t = 0 .. (N-1)/fps).</summary>
    public static int FrameCount(string sceneId, float fps = FPS) => Mathf.Max(2, Mathf.RoundToInt(ClipLength(sceneId, out _) * fps));

    /// <summary>The actors of a scene (S.actors in order).</summary>
    public static List<CQBActor> Actors(string sceneId)
    {
        var rec = Record(sceneId); bool m3 = CQBJson.Truthy(rec.Get("m3"));
        var S = CQBJson.O(rec.Get("S")); var list = new List<CQBActor>(); int i = 0;
        foreach (var o in CQBJson.L(S.Get("actors")))
        {
            var a = CQBJson.O(o); var A = new CQBActor { index = i++, raw = a };
            A.kind = CQBJson.S(a.Get("k")) ?? "o";
            A.n = CQBJson.S(a.Get("n"));
            A.drone = CQBJson.Truthy(a.Get("drone")); A.dog = CQBJson.Truthy(a.Get("dog"));
            foreach (var k in CQBJson.L(a.Get("p")))
            {
                var q = CQBJson.L(k); var f = new float[5];
                for (int j = 0; j < 5; j++) f[j] = CQBJson.At(q, j);
                A.p.Add(f);
            }
            A.hide = Ranges(a.Get("hide")); A.unseen = Ranges(a.Get("unseen")); A.seen = Ranges(a.Get("seen"));
            A.down = Ranges(a.Get("down")); A.nocone = Ranges(a.Get("nocone"));
            if (a.Get("from") != null) A.from = CQBJson.F(a.Get("from"));
            A.cone = CQBJson.F(a.Get("cone")) * (m3 ? 1f : PX);
            A.spread = a.Get("spread") != null && CQBJson.F(a.Get("spread")) != 0 ? CQBJson.F(a.Get("spread")) : (A.kind == "h" ? 24f : 30f);
            A.alt = a.Get("alt") != null && CQBJson.F(a.Get("alt")) != 0 ? CQBJson.F(a.Get("alt")) : 3.2f;
            A.lv = (int)CQBJson.F(a.Get("lv"));
            A.hue = Hue(A.n);
            string ccol = CQBJson.S(a.Get("ccol")), acol = CQBJson.S(a.Get("col"));
            A.coneColor = A.drone ? Hex("E8C547") : A.kind == "h" ? Hex("E5533D") : ccol != null ? Col(ccol) : (A.kind == "o" && acol == null ? A.hue : Col(acol));
            list.Add(A);
        }
        return list;
    }

    static List<Vector2> Ranges(object v)
    {
        var r = new List<Vector2>();
        foreach (var o in CQBJson.L(v)) { var q = CQBJson.L(o); r.Add(new Vector2(CQBJson.At(q, 0), CQBJson.At(q, 1))); }
        return r;
    }

    // ------------------------------------------------------------------ motion helpers (same maths as cqb_build)
    public static float Ease(float k) => k < 0.5f ? 2 * k * k : 1 - Mathf.Pow(-2 * k + 2, 2) / 2;

    /// <summary>cqb_build.kf: eased keyframe interpolation, angle the short way round. Returns (x, y, angDeg, lv).</summary>
    public static Vector4 KF(List<float[]> p, float t)
    {
        if (p == null || p.Count == 0) return Vector4.zero;
        var f0 = p[0];
        if (t <= f0[0]) return new Vector4(f0[1], f0[2], f0[3], f0[4]);
        for (int i = 0; i + 1 < p.Count; i++)
        {
            var a = p[i]; var b = p[i + 1];
            if (t <= b[0])
            {
                float k = Ease(Mathf.Clamp01((t - a[0]) / Mathf.Max(1e-6f, b[0] - a[0])));
                float d = (((b[3] - a[3]) % 360 + 540) % 360) - 180;
                return new Vector4(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + d * k, a[4] + (b[4] - a[4]) * k);
            }
        }
        var l = p[p.Count - 1]; return new Vector4(l[1], l[2], l[3], l[4]);
    }

    public static bool Within(List<Vector2> rs, float t)
    {
        if (rs == null) return false;
        foreach (var r in rs) if (r.x <= t && t < r.y) return true;
        return false;
    }

    // ------------------------------------------------------------------ coordinates
    /// <summary>Plan units (1/32 m, x right, y down the page) to Unity world: ((x-240)/32, lv*3.2, -(y-150)/32).</summary>
    public static Vector3 PlanToWorld(float x, float y, float lv = 0) => new Vector3((x - 240) * PX, lv * FLOOR_H, -(y - 150) * PX);
    /// <summary>m3 scene metres (app x right, y up, z toward the viewer) to Unity world: (x, y, -z).</summary>
    public static Vector3 M3ToWorld(float x, float y, float z) => new Vector3(x, y, -z);
    /// <summary>A keyframe position (x, y, lv) of the current scene to world: plan or m3 depending on the scene.</summary>
    public static Vector3 ToWorld(bool m3, float x, float y, float lv, float floorH = FLOOR_H) =>
        m3 ? new Vector3(x, lv * floorH, -y) : PlanToWorld(x, y, lv);
    /// <summary>motion.js metres (x right, y up, z = plan y down; plan scenes offset by plan (240,150)/32) to Unity world.</summary>
    public static Vector3 MotionToWorld(bool m3, float x, float y, float z) => m3 ? new Vector3(x, y, -z) : new Vector3(x - 240 * PX, y, -(z - 150 * PX));
    /// <summary>Plan heading (deg, 0 = +x, 90 = +y down the page) to Unity yaw (deg about +Y) for a model whose forward is +Z.</summary>
    public static float PlanAngleToYaw(float angDeg) => 90f + angDeg;
    /// <summary>motion.js yaw (radians, same sense as the plan angle) to Unity yaw (deg) for a model facing +Z.</summary>
    public static float MotionYawToYaw(float yawRad) => 90f + yawRad * Mathf.Rad2Deg;
    /// <summary>Unity (x, z) of a plan point: Blender's ground plane (Blender y == Unity z).</summary>
    public static Vector2 W(float x, float y) => new Vector2((x - 240) * PX, -(y - 150) * PX);

    /// <summary>Where cqb_build puts an actor at t (root: feet on the floor; drones at altitude with a slow bob) and its yaw.</summary>
    public static void ActorPose(CQBActor a, float t, out Vector3 pos, out float yawDeg)
    {
        bool m3 = CurrentM3; var k = KF(a.p, t);
        float lv = k.w != 0 ? k.w : (m3 ? 0 : a.lv);
        pos = ToWorld(m3, k.x, k.y, lv, CurrentFloorH);
        if (a.drone) pos.y += a.alt + 0.08f * Mathf.Sin(t * 4);
        yawDeg = PlanAngleToYaw(k.z);
    }

    /// <summary>The GameObject for actor i in the open scene (named actor_i), or null.</summary>
    public static GameObject ActorObject(int index)
    {
        var root = Root; if (root == null) return GameObject.Find("actor_" + index);
        var t = root.actorsParent != null ? root.actorsParent.Find("actor_" + index) : null;
        return t != null ? t.gameObject : GameObject.Find("actor_" + index);
    }
    /// <summary>Parent transform for actors in the built scene ("Actors").</summary>
    public static Transform ActorsParent => Root != null ? Root.actorsParent : null;

    // ------------------------------------------------------------------ current scene
    static CQBSceneRoot _root;
    public static CQBSceneRoot Root
    {
        get { if (_root == null) _root = UnityEngine.Object.FindAnyObjectByType<CQBSceneRoot>(); return _root; }
    }
    public static string CurrentSceneId => Root != null ? Root.sceneId : null;
    public static bool CurrentM3 => Root != null && Root.m3;
    public static float CurrentFloorH => Root != null && Root.floorH > 0 ? Root.floorH : FLOOR_H;
    /// <summary>The actors of the scene that is built now.</summary>
    public static List<CQBActor> CurrentActors => Root != null ? Root.Actors : null;

    // ------------------------------------------------------------------ colours
    static readonly Dictionary<string, string> COLS = new Dictionary<string, string>
        { {"b","5AA9E6"}, {"r","E5533D"}, {"g","63B97A"}, {"y","E8C547"}, {"m","8FA3A0"}, {"w","C9D3CC"}, {"i","EEF2EC"} };
    static readonly Dictionary<string, Color> HUES = new Dictionary<string, Color>
        { {"1", new Color(0.353f,0.663f,0.902f)}, {"2", new Color(0.271f,0.816f,0.722f)}, {"3", new Color(0.612f,0.549f,1.0f)}, {"4", new Color(0.949f,0.651f,0.353f)} };

    /// <summary>sRGB colour from hex (RRGGBB or RGB).</summary>
    public static Color Hex(string h)
    {
        h = h.TrimStart('#'); if (h.Length == 3) h = "" + h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        ColorUtility.TryParseHtmlString("#" + h, out var c); return c;
    }
    /// <summary>cqb_build.col: a colour letter (b r g y m w i) or #hex, default blue.</summary>
    public static Color Col(string c)
    {
        if (c != null && COLS.TryGetValue(c, out var h)) return Hex(h);
        if (c != null && c.StartsWith("#")) return Hex(c);
        return Hex(COLS["b"]);
    }
    /// <summary>Team colour of operator n (sRGB): 1 blue, 2 teal, 3 violet, 4 orange; others blue.</summary>
    public static Color Hue(string n) => n != null && HUES.TryGetValue(n, out var c) ? c : Hex(COLS["b"]);
}
