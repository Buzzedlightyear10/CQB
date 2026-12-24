using UnityEngine;
using UnityEditor;
using UnityEditor.Animations;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

// The film soldiers: where each man is and which way his rifle points come from the lesson (motion.js, baked by
// src/unity/bake_csv.js); his legs come from CMU motion capture (walk, creep, run...), picked and timed by his speed;
// his upper body turns to keep the rifle on the lesson's line and his hands stay on it.
public static class CQBSoldiers {
  public const string ROOT = "Assets/CQB/Soldiers/";
  public static string Repo = "/Users/dhruvthakkar/CQB/.claude/worktrees/fluid-soldier-motion-9eb406";
  public static string Node = Environment.GetEnvironmentVariable("HOME") + "/.local/bin/node";
  static readonly CultureInfo IC = CultureInfo.InvariantCulture;

  // plan metres (motion.js frame) to Unity world. Plan scenes are measured from the plan's corner; the films are centred on (240, 150) plan units.
  public static Func<float, float, float, bool, Vector3> ToWorld = (x, z, y, m3) => CQBScene.MotionToWorld(m3, x, y, z);
  // motion.js yaw (radians, plan) to a Unity heading in degrees
  public static float Heading(float yaw) => 90f + yaw * Mathf.Rad2Deg;

  static readonly string[] ORDER = { "idle", "creep", "slow", "walk", "brisk", "run" };
  static Dictionary<string, float> speeds;
  static Dictionary<string, float> Speeds() {
    if (speeds != null) return speeds; speeds = new Dictionary<string, float>();
    var js = File.ReadAllText(ROOT + "Models/clips.json");
    foreach (var n in ORDER) { var m = Regex.Match(js, "\"" + n + "\"[^}]*\"speed\":\\s*([0-9.]+)"); speeds[n] = m.Success ? float.Parse(m.Groups[1].Value, IC) : 0; }
    return speeds;
  }
  public static float TopSpeed => Speeds()["run"];

  public static AnimatorController Controller(bool rebuild = false) {
    var path = ROOT + "Soldier.controller";
    var ac = AssetDatabase.LoadAssetAtPath<AnimatorController>(path);
    if (ac != null && !rebuild) return ac;
    if (ac != null) AssetDatabase.DeleteAsset(path);
    ac = AnimatorController.CreateAnimatorControllerAtPath(path);
    ac.AddParameter("Speed", AnimatorControllerParameterType.Float);
    var st = ac.CreateBlendTreeInController("Move", out BlendTree bt, 0);
    bt.blendType = BlendTreeType.Simple1D; bt.blendParameter = "Speed"; bt.useAutomaticThresholds = false;
    foreach (var n in ORDER) {
      var clip = AssetDatabase.LoadAllAssetsAtPath(ROOT + "Models/clip_" + n + ".fbx").OfType<AnimationClip>().First(c => !c.name.StartsWith("__"));
      bt.AddChild(clip, Speeds()[n]);
    }
    var layer = ac.layers; layer[0].iKPass = true; ac.layers = layer;
    AssetDatabase.SaveAssets(); return ac;
  }

  // ---------------------------------------------------------------- baked paths
  public class Man {
    public int i; public string k, n, col; public float[][] rows; public List<Vector2> hide = new(), down = new(), unseen = new(); public float from = -1;
    public GameObject go; public Animator an; public Transform rifle, muzzle;
    public float rootYaw = float.NaN, last = -1; public bool back;
    public bool? ghost; public Transform ph; public Vector3?[] lockAt = new Vector3?[2]; public float floor = float.NaN;
    public Transform B(HumanBodyBones b) => an.GetBoneTransform(b);
  }
  public class Baked { public string id; public bool m3; public float dt, L; public List<Man> men = new(); public List<Beast> beasts = new(); }
  public class Beast { public CQBActor a; public Transform ph, tail; public Transform[] legs = new Transform[0], rotors = new Transform[0]; public Vector3 lastPos; public float last = -1, dist, amp; }

  public static Baked Bake(string sceneId) {
    var psi = new System.Diagnostics.ProcessStartInfo(Node, $"\"{Repo}/src/unity/bake_csv.js\" \"{Repo}/src/scenes3d.json\" {sceneId} 24") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
    using var p = System.Diagnostics.Process.Start(psi); var text = p.StandardOutput.ReadToEnd(); var err = p.StandardError.ReadToEnd(); p.WaitForExit();
    if (p.ExitCode != 0) throw new Exception("bake failed: " + err);
    var B = new Baked(); Man cur = null; var rows = new List<float[]>();
    List<Vector2> R(string s) => string.IsNullOrEmpty(s) ? new List<Vector2>() : s.Split(';').Select(q => { var ab = q.Split(':'); return new Vector2(float.Parse(ab[0], IC), float.Parse(ab[1], IC)); }).ToList();
    foreach (var line in text.Split('\n')) {
      if (line.Length == 0) continue; var f = line.Split(',');
      if (f[0] == "scene") { B.id = f[1]; B.m3 = f[2] == "1"; B.dt = float.Parse(f[3], IC); B.L = float.Parse(f[4], IC); }
      else if (f[0] == "actor") { if (cur != null) cur.rows = rows.ToArray(); rows = new List<float[]>(); cur = new Man { i = int.Parse(f[1]), k = f[2], n = f[3] }; B.men.Add(cur); }
      else if (f[0] == "meta") { cur.hide = R(f[2]); cur.from = f[3] == "" ? -1 : float.Parse(f[3], IC); cur.down = R(f[4]); cur.unseen = R(f[5]); cur.col = f[6]; }
      else rows.Add(f.Select(v => float.Parse(v, IC)).ToArray());
    }
    if (cur != null) cur.rows = rows.ToArray();
    return B;
  }

  // ---------------------------------------------------------------- men in the scene
  static readonly Dictionary<string, Color> HUE = new() { { "1", new Color(0.35f, 0.66f, 0.90f) }, { "2", new Color(0.27f, 0.82f, 0.72f) }, { "3", new Color(0.61f, 0.55f, 1f) }, { "4", new Color(0.95f, 0.65f, 0.35f) } };
  static readonly Dictionary<string, Color> COLS = new() { { "r", new Color(0.86f, 0.30f, 0.27f) }, { "b", new Color(0.35f, 0.66f, 0.90f) }, { "y", new Color(0.95f, 0.78f, 0.30f) }, { "g", new Color(0.40f, 0.78f, 0.45f) } };
  static Shader Lit => Shader.Find("Universal Render Pipeline/Lit");
  static Material M(Color c, float smooth = 0.25f, float metal = 0) { var m = new Material(Lit); m.SetColor("_BaseColor", c); m.SetFloat("_Smoothness", smooth); m.SetFloat("_Metallic", metal); return m; }

  public static Baked Current;
  public static Baked Setup(string sceneId, Transform parent = null) {
    var B = Bake(sceneId); var ctl = Controller(); var model = AssetDatabase.LoadAssetAtPath<GameObject>(ROOT + "Models/soldier.fbx");
    var holder = GameObject.Find("Soldiers"); if (holder) UnityEngine.Object.DestroyImmediate(holder);
    holder = new GameObject("Soldiers"); if (parent) holder.transform.SetParent(parent, false);
    foreach (var m in B.men) {
      var ph = GameObject.Find("actor_" + m.i); if (ph) { foreach (var r in ph.GetComponentsInChildren<Renderer>()) r.enabled = false; m.ph = ph.transform; } // the scene's cones, badges and markers follow the placeholder
      m.go = (GameObject)PrefabUtility.InstantiatePrefab(model); m.go.name = $"man_{m.i}_{m.k}{m.n}"; m.go.transform.SetParent(holder.transform, false);
      m.an = m.go.GetComponent<Animator>() ?? m.go.AddComponent<Animator>(); m.an.runtimeAnimatorController = ctl; m.an.applyRootMotion = false; m.an.cullingMode = AnimatorCullingMode.AlwaysAnimate;
      Dress(m);
      if (m.k != "c") Rifle(m);
    }
    Torches(B); Beasts(B, sceneId);
    Current = B; return B;
  }

  // a woodland-desert camouflage: a tan ground with green, brown and pale patches, tiling
  static readonly Dictionary<string, Texture2D> camoCache = new();
  static Texture2D Camo(string kind) {
    if (camoCache.TryGetValue(kind, out var t) && t) return t;
    Color[] pal = kind == "h" ? new[] { new Color(0.22f, 0.21f, 0.19f), new Color(0.15f, 0.15f, 0.14f), new Color(0.28f, 0.26f, 0.22f), new Color(0.11f, 0.11f, 0.10f) }
                              : new[] { new Color(0.42f, 0.37f, 0.27f), new Color(0.30f, 0.31f, 0.21f), new Color(0.34f, 0.26f, 0.18f), new Color(0.52f, 0.47f, 0.36f) };
    const int N = 512; t = new Texture2D(N, N, TextureFormat.RGB24, true) { wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
    var px = new Color[N * N];
    float Tile(float x, float y, float f, float o) { // tileable noise: blend four offset samples
      float u = x / N, v = y / N; float a = Mathf.PerlinNoise(u * f + o, v * f + o), b = Mathf.PerlinNoise((u - 1) * f + o, v * f + o), c = Mathf.PerlinNoise(u * f + o, (v - 1) * f + o), d = Mathf.PerlinNoise((u - 1) * f + o, (v - 1) * f + o);
      return Mathf.Lerp(Mathf.Lerp(a, b, u), Mathf.Lerp(c, d, u), v); }
    for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
      float n1 = Tile(x, y, 9, 3.1f) + 0.35f * Tile(x, y, 23, 7.7f), n2 = Tile(x, y, 11, 13.3f) + 0.3f * Tile(x, y, 29, 1.9f), n3 = Tile(x, y, 7, 21.5f) + 0.3f * Tile(x, y, 19, 5.2f);
      var c = pal[0]; if (n1 > 0.78f) c = pal[1]; if (n2 > 0.80f) c = pal[2]; if (n3 > 0.86f) c = pal[3];
      float grain = (Mathf.PerlinNoise(x * 0.9f, y * 0.9f) - 0.5f) * 0.05f; px[y * N + x] = c * (1 + grain);
    }
    t.SetPixels(px); t.Apply(true); camoCache[kind] = t; return t;
  }
  static readonly string[] KIT = { "Plate", "Cummerbund", "MagPouch", "AdminPouch", "Radio", "Antenna", "Strap", "Belt", "BeltPouch", "KneePad", "Helmet", "Rail", "EarCup", "Shroud", "NVGMount", "NVGTube", "Band", "CargoPocket" };

  static void Dress(Man m) {
    Color band = m.k == "h" ? COLS["r"] : m.k == "c" ? COLS["g"] : (!string.IsNullOrEmpty(m.col) && COLS.ContainsKey(m.col) ? COLS[m.col] : HUE.TryGetValue(m.n, out var h) ? h : COLS["b"]);
    var camo = M(Color.white, 0.12f);
    if (m.k == "c") camo.SetColor("_BaseColor", new Color(0.33f, 0.40f, 0.52f)); else { camo.SetTexture("_BaseMap", Camo(m.k)); camo.SetTextureScale("_BaseMap", new Vector2(6, 6)); }
    var mats = new Dictionary<string, Material> {
      { "Camo", camo }, { "Kit", M(m.k == "h" ? new Color(0.13f, 0.13f, 0.12f) : new Color(0.40f, 0.36f, 0.26f), 0.18f) },
      { "Boot", M(m.k == "c" ? new Color(0.20f, 0.20f, 0.22f) : new Color(0.20f, 0.15f, 0.10f), 0.3f) }, { "Glove", M(new Color(0.09f, 0.09f, 0.08f), 0.25f) },
      { "Black", M(new Color(0.04f, 0.04f, 0.04f), 0.4f, 0.3f) }, { "Lens", M(new Color(0.02f, 0.02f, 0.025f), 0.9f, 0.6f) },
      { "Skin", M(new Color(0.55f, 0.40f, 0.30f), 0.35f) }, { "Helmet", M(m.k == "h" ? new Color(0.14f, 0.14f, 0.13f) : new Color(0.39f, 0.36f, 0.27f), 0.25f) }, { "TeamBand", M(band, 0.4f) } };
    if (m.k == "c") mats["Glove"] = mats["Skin"];
    foreach (var r in m.go.GetComponentsInChildren<Renderer>(true)) {
      var ms = r.sharedMaterials; for (int j = 0; j < ms.Length; j++) { var key = mats.Keys.FirstOrDefault(k => ms[j] && ms[j].name.StartsWith(k)); if (key != null) ms[j] = mats[key]; }
      r.sharedMaterials = ms; r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
      if (m.k == "c" && KIT.Any(k => r.name.StartsWith(k) && !(k == "Band"))) r.enabled = false;           // a civilian wears none of the kit
      if (m.k == "c" && r.name.StartsWith("Glasses")) r.enabled = false;
      if (m.k == "h" && (r.name.StartsWith("NVG") || r.name.StartsWith("Shroud") || r.name.StartsWith("Rail"))) r.enabled = false;
    }
  }

  static GameObject Part(PrimitiveType t, Transform p, Vector3 pos, Vector3 size, Material m, Vector3 rot = default) {
    var o = GameObject.CreatePrimitive(t); UnityEngine.Object.DestroyImmediate(o.GetComponent<Collider>());
    o.transform.SetParent(p, false); o.transform.localPosition = pos; o.transform.localScale = size; o.transform.localRotation = Quaternion.Euler(rot); o.GetComponent<Renderer>().sharedMaterial = m; return o;
  }
  // the carbine from src/unity/blender/make_rifle.py: local +z along the barrel, +y up, origin at the butt
  static void Rifle(Man m) {
    var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(ROOT + "Props/rifle.fbx");
    var g = new GameObject("rifle").transform; g.SetParent(m.go.transform, false);   // the holder we aim; the model keeps its import rotation inside it
    var model = ((GameObject)UnityEngine.Object.Instantiate(prefab, g)).transform; model.localPosition = Vector3.zero; model.localRotation = prefab.transform.localRotation;
    var furn = M(m.k == "h" ? new Color(0.06f, 0.06f, 0.06f) : new Color(0.42f, 0.37f, 0.27f), 0.2f); var metal = M(new Color(0.05f, 0.05f, 0.055f), 0.45f, 0.5f); var lens = M(new Color(0.05f, 0.08f, 0.1f), 0.95f, 0.8f);
    foreach (var r in g.GetComponentsInChildren<Renderer>()) { r.sharedMaterials = r.sharedMaterials.Select(x => x && x.name.StartsWith("RifleFurniture") ? furn : x && x.name.StartsWith("RifleLens") ? lens : metal).ToArray(); r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On; }
    m.rifle = g; m.muzzle = new GameObject("muzzle").transform; m.muzzle.SetParent(g, false); m.muzzle.localPosition = new Vector3(0, 0.035f, 0.91f);
  }

  // ---------------------------------------------------------------- posing
  static bool In(List<Vector2> rs, float t) => rs.Any(r => t >= r.x && t < r.y);
  static float[] Row(Baked B, Man m, float t) { int j = Mathf.Clamp(Mathf.RoundToInt(t / B.dt), 0, m.rows.Length - 1); return m.rows[j]; }

  public static void Pose(float t) { if (Current != null) Pose(Current, t); }
  public static void Pose(Baked B, float t) {
    foreach (var m in B.men) {
      if (!m.go) continue;
      bool hidden = In(m.hide, t) || (m.from >= 0 && t < m.from); m.go.SetActive(!hidden); if (hidden) continue;
      var r = Row(B, m, t); var pos = ToWorld(r[0], r[1], r[2], B.m3); float aim = Heading(r[3]), v = r[4];
      // which way he travels, from a little before to a little after
      var a = Row(B, m, t - 0.12f); var b = Row(B, m, t + 0.12f); var d = ToWorld(b[0], b[1], 0, B.m3) - ToWorld(a[0], a[1], 0, B.m3);
      float travel = d.sqrMagnitude > 1e-6f ? Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg : aim;
      // legs go the way he travels; the upper body keeps the rifle on its line. Backing away walks backwards.
      float want = aim; bool back = false;
      if (v > 0.3f) {
        float dd = Mathf.DeltaAngle(aim, travel);
        if (Mathf.Abs(dd) <= 70) want = travel; else if (Mathf.Abs(dd) >= 115) { want = travel + 180; back = true; } else want = aim + Mathf.Sign(dd) * 70;
      }
      float dt = m.last < 0 || t < m.last ? 0 : t - m.last;
      if (float.IsNaN(m.rootYaw) || dt == 0) m.rootYaw = want; else m.rootYaw += Mathf.DeltaAngle(m.rootYaw, want) * (1 - Mathf.Exp(-9 * dt));
      m.go.transform.SetPositionAndRotation(pos, Quaternion.Euler(0, m.rootYaw, 0));
      if (m.ph) m.ph.SetPositionAndRotation(pos, Quaternion.Euler(0, aim, 0));
      if (dt == 0) { m.an.Rebind(); m.an.Update(0); }
      m.an.SetFloat("Speed", v); m.an.speed = (back ? -1 : 1) * Mathf.Max(1, v / TopSpeed);
      m.an.Update(dt); m.last = t; m.back = back;
      Feet(m, dt); Upper(m, aim, In(m.down, t));
      bool g = In(m.unseen, t); if (m.ghost != g) { Fade(m, g); m.ghost = g; } // not yet seen: shown faint, as in the plans
    }
    foreach (var b in B.beasts) Animate(b, t);
  }

  // ---------------------------------------------------------------- night: the weapon light rides on the rifle, ahead of the muzzle
  static void Torches(Baked B) {
    var R = CQBScene.Root; if (!R) return;
    foreach (var m in B.men) {
      if (!m.muzzle) continue;
      foreach (var o in R.overlays.Where(o => o.kind == CQBSceneRoot.Kind.Torch && o.actor == m.i && o.tr).ToList()) {
        o.tr.SetParent(m.muzzle, false); o.tr.localPosition = new Vector3(0, -0.02f, 0.04f); o.tr.localRotation = Quaternion.identity;
        var l = o.tr.GetComponent<Light>(); if (l) { l.enabled = true; l.intensity = 14; l.shadowNearPlane = 0.1f; }
        var glow = M(Color.black, 0.9f); glow.EnableKeyword("_EMISSION"); glow.SetColor("_EmissionColor", new Color(1f, 0.95f, 0.85f) * 6f); glow.globalIlluminationFlags = MaterialGlobalIlluminationFlags.None;
        var head = Ball(m.muzzle, new Vector3(0, -0.02f, 0.02f), 0.018f, glow); head.GetComponent<Renderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        R.overlays.Remove(o);
      }
    }
  }

  // ---------------------------------------------------------------- dogs and drones, as cqb_build modelled them (its x forward, y left, z up)
  static Vector3 U(float x, float y, float z) => new Vector3(-y, z, x);
  static Transform Seg(Transform p, Vector3 a, Vector3 b, float r, Material m) {
    var o = GameObject.CreatePrimitive(PrimitiveType.Cylinder); UnityEngine.Object.DestroyImmediate(o.GetComponent<Collider>());
    var t = o.transform; t.SetParent(p, false); var d = b - a; t.localPosition = (a + b) / 2; t.localRotation = Quaternion.FromToRotation(Vector3.up, d);
    t.localScale = new Vector3(2 * r, d.magnitude / 2, 2 * r); o.GetComponent<Renderer>().sharedMaterial = m; return t;
  }
  static Transform Ball(Transform p, Vector3 c, float r, Material m, Vector3? sc = null) {
    var o = GameObject.CreatePrimitive(PrimitiveType.Sphere); UnityEngine.Object.DestroyImmediate(o.GetComponent<Collider>());
    var t = o.transform; t.SetParent(p, false); t.localPosition = c; t.localScale = 2 * r * (sc ?? Vector3.one); o.GetComponent<Renderer>().sharedMaterial = m; return t;
  }
  static Transform Pivot(Transform p, string name, Vector3 at) { var t = new GameObject(name).transform; t.SetParent(p, false); t.localPosition = at; return t; }

  static void Beasts(Baked B, string sceneId) {
    foreach (var a in CQBScene.Actors(sceneId).Where(x => x.dog || x.drone)) {
      var ph = GameObject.Find("actor_" + a.index); if (!ph) continue;
      foreach (var r in ph.GetComponentsInChildren<Renderer>()) r.enabled = false;
      var root = new GameObject(a.dog ? "dog" : "drone").transform; root.SetParent(ph.transform, false);
      var bz = new Beast { a = a, ph = ph.transform };
      bool h = a.kind == "h";
      if (a.dog) {
        Material fur = M(new Color(0.42f, 0.30f, 0.18f), 0.15f), dark = M(new Color(0.10f, 0.08f, 0.06f), 0.2f), vest = M(new Color(0.12f, 0.13f, 0.10f), 0.2f);
        Seg(root, U(-0.26f, 0, 0.57f), U(0.26f, 0, 0.58f), 0.14f, fur); Ball(root, U(-0.26f, 0, 0.57f), 0.13f, fur); Ball(root, U(0.26f, 0, 0.58f), 0.15f, fur);
        if (!h) { Seg(root, U(-0.08f, 0, 0.58f), U(0.2f, 0, 0.59f), 0.17f, vest); Ball(root, U(0.05f, 0, 0.76f), 0.05f, vest, new Vector3(1.6f, 1, 2.4f)); }
        Seg(root, U(0.32f, 0, 0.62f), U(0.44f, 0, 0.82f), 0.08f, fur);
        var hd = U(0.47f, 0, 0.86f); Ball(root, hd, 0.1f, fur, new Vector3(0.9f, 0.95f, 1.1f));
        Seg(root, hd + U(0.06f, 0, -0.03f), hd + U(0.2f, 0, -0.05f), 0.045f, dark);
        foreach (var s in new[] { -1f, 1f }) Seg(root, hd + U(-0.02f, s * 0.05f, 0.06f), hd + U(-0.03f, s * 0.07f, 0.17f), 0.022f, dark);
        bz.tail = Pivot(root, "tail", U(-0.38f, 0, 0.62f)); Seg(bz.tail, Vector3.zero, U(-0.25f, 0, 0.12f), 0.022f, fur);
        bz.legs = new[] { (0.22f, 0.08f), (0.22f, -0.08f), (-0.22f, 0.08f), (-0.22f, -0.08f) }.Select(q => {
          var l = Pivot(root, "leg", U(q.Item1, q.Item2, 0.52f));
          Seg(l, U(0, 0, 0.04f), U(0.01f, 0, -0.28f), 0.038f, fur); Seg(l, U(0.01f, 0, -0.28f), U(0, 0, -0.5f), 0.026f, fur); Ball(l, U(0.02f, 0, -0.51f), 0.03f, dark, new Vector3(1, 0.6f, 1.4f));
          return l; }).ToArray();
      } else {
        Material body = M(new Color(0.16f, 0.17f, 0.18f), 0.35f), metal = M(new Color(0.3f, 0.3f, 0.32f), 0.5f, 0.6f), lens = M(new Color(0.02f, 0.03f, 0.04f), 0.95f, 0.7f);
        Material mark = M(h ? new Color(0.8f, 0.2f, 0.15f) : new Color(0.3f, 0.75f, 0.4f), 0.4f), rotor = M(new Color(0.1f, 0.1f, 0.1f), 0.3f);
        var box = GameObject.CreatePrimitive(PrimitiveType.Cube); UnityEngine.Object.DestroyImmediate(box.GetComponent<Collider>()); box.transform.SetParent(root, false); box.transform.localScale = new Vector3(0.16f, 0.08f, 0.3f); box.GetComponent<Renderer>().sharedMaterial = body;
        Ball(root, U(0.15f, 0, -0.05f), 0.045f, body); Seg(root, U(0.18f, 0, -0.05f), U(0.2f, 0, -0.05f), 0.03f, lens);
        var mk = GameObject.CreatePrimitive(PrimitiveType.Cube); UnityEngine.Object.DestroyImmediate(mk.GetComponent<Collider>()); mk.transform.SetParent(root, false); mk.transform.localPosition = U(-0.15f, 0, 0.04f); mk.transform.localScale = new Vector3(0.06f, 0.03f, 0.02f); mk.GetComponent<Renderer>().sharedMaterial = mark;
        var qs = new[] { (0.28f, 0.28f), (0.28f, -0.28f), (-0.28f, 0.28f), (-0.28f, -0.28f) };
        foreach (var q in qs) { Seg(root, Vector3.zero, U(q.Item1, q.Item2, 0.01f), 0.016f, body); Seg(root, U(q.Item1, q.Item2, -0.01f), U(q.Item1, q.Item2, 0.05f), 0.03f, metal); }
        bz.rotors = qs.Select(q => { var r = Pivot(root, "rotor", U(q.Item1, q.Item2, 0.055f));
          foreach (var ang in new[] { 0f, 90f }) { var bl = GameObject.CreatePrimitive(PrimitiveType.Cube); UnityEngine.Object.DestroyImmediate(bl.GetComponent<Collider>()); bl.transform.SetParent(r, false); bl.transform.localScale = new Vector3(0.3f, 0.004f, 0.025f); bl.transform.localRotation = Quaternion.Euler(0, ang, 0); bl.GetComponent<Renderer>().sharedMaterial = rotor; }
          return r; }).ToArray();
      }
      foreach (var r in root.GetComponentsInChildren<Renderer>()) r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
      B.beasts.Add(bz);
    }
  }

  static void Animate(Beast b, float t) {
    if (!b.ph) return; var p = b.ph.position; p.y = 0;
    float dt = b.last < 0 || t < b.last ? 0 : t - b.last;
    if (dt > 0) { float d = (p - b.lastPos).magnitude; if (d < 2) { b.dist += d; b.amp = Mathf.Lerp(b.amp, Mathf.Clamp01(d / dt / 1.2f), 1 - Mathf.Exp(-8 * dt)); } } else b.amp = 0;
    b.lastPos = p; b.last = t;
    float ph0 = b.dist * 9;
    for (int k = 0; k < b.legs.Length; k++) b.legs[k].localRotation = Quaternion.Euler(Mathf.Sin(ph0 + (k == 0 || k == 3 ? 0 : Mathf.PI)) * 0.55f * b.amp * Mathf.Rad2Deg, 0, 0);
    if (b.tail) b.tail.localRotation = Quaternion.Euler(0, 0, Mathf.Sin(t * 9) * 0.35f * Mathf.Rad2Deg);
    for (int k = 0; k < b.rotors.Length; k++) b.rotors[k].localRotation = Quaternion.Euler(0, (t * 1700 + k * 37) % 360 * (k % 2 == 0 ? 1 : -1), 0);
  }

  // twist the spine so the chest faces the rifle's line, then hold the rifle and put the hands on it
  static void Upper(Man m, float aim, bool down) {
    float twist = Mathf.Clamp(Mathf.DeltaAngle(m.rootYaw, aim), -95, 95);
    var chain = new[] { HumanBodyBones.Spine, HumanBodyBones.Chest, HumanBodyBones.UpperChest, HumanBodyBones.Neck }.Select(m.B).Where(x => x).ToArray();
    var share = chain.Length == 4 ? new[] { 0.25f, 0.35f, 0.3f, 0.1f } : Enumerable.Repeat(1f / chain.Length, chain.Length).ToArray();
    for (int j = 0; j < chain.Length; j++) chain[j].Rotate(Vector3.up, twist * share[j], Space.World);
    // the head looks along the rifle
    var head = m.B(HumanBodyBones.Head); if (head) { var hf = Vector3.ProjectOnPlane(head.forward, Vector3.up); if (hf.sqrMagnitude > 1e-4f) head.Rotate(Vector3.up, Mathf.DeltaAngle(Mathf.Atan2(hf.x, hf.z) * Mathf.Rad2Deg, aim) * 0.6f, Space.World); }
    if (!m.rifle) return;
    Vector3 f = Quaternion.Euler(0, aim, 0) * Vector3.forward, right = Vector3.Cross(Vector3.up, f);
    var sh = m.B(HumanBodyBones.RightUpperArm).position; var chest = (m.B(HumanBodyBones.UpperChest) ?? m.B(HumanBodyBones.Chest)).position;
    // butt in the right shoulder pocket, a little in towards the chest; muzzle level, or low when told to lower it
    var butt = sh + right * -0.06f + Vector3.up * -0.06f + f * 0.07f;
    float pitch = down ? 35 : 4; m.rifle.SetPositionAndRotation(butt, Quaternion.LookRotation(Quaternion.AngleAxis(pitch, right) * f, Vector3.up));
    var grip = m.rifle.TransformPoint(new Vector3(0.0f, -0.075f, 0.29f)); var guard = m.rifle.TransformPoint(new Vector3(0.0f, -0.045f, 0.6f));
    Arm(m, false, grip, butt + right * 0.35f + Vector3.up * -0.35f);
    Arm(m, true, guard, chest + right * -0.45f + Vector3.up * -0.45f + f * 0.1f);
  }

  static void Fade(Man m, bool on) {
    foreach (var r in m.go.GetComponentsInChildren<Renderer>(true)) foreach (var mt in r.sharedMaterials) {
      if (!mt) continue; var c = mt.GetColor("_BaseColor"); c.a = on ? 0.22f : 1; mt.SetColor("_BaseColor", c);
      mt.SetFloat("_Surface", on ? 1 : 0); mt.SetFloat("_ZWrite", on ? 0 : 1);
      mt.SetFloat("_SrcBlend", on ? (float)UnityEngine.Rendering.BlendMode.SrcAlpha : (float)UnityEngine.Rendering.BlendMode.One);
      mt.SetFloat("_DstBlend", on ? (float)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha : (float)UnityEngine.Rendering.BlendMode.Zero);
      if (on) mt.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); else mt.DisableKeyword("_SURFACE_TYPE_TRANSPARENT");
      mt.renderQueue = on ? 3000 : -1; r.shadowCastingMode = on ? UnityEngine.Rendering.ShadowCastingMode.Off : UnityEngine.Rendering.ShadowCastingMode.On;
    }
  }

  // a foot on the ground stays where it landed: the leg bends to reach it, and lets go when the clip lifts it
  static void Feet(Man m, float dt) {
    for (int s = 0; s < 2; s++) {
      var up = m.B(s == 0 ? HumanBodyBones.LeftUpperLeg : HumanBodyBones.RightUpperLeg); var lo = m.B(s == 0 ? HumanBodyBones.LeftLowerLeg : HumanBodyBones.RightLowerLeg); var ft = m.B(s == 0 ? HumanBodyBones.LeftFoot : HumanBodyBones.RightFoot);
      if (!up || !lo || !ft) return;
      float ground = m.go.transform.position.y; if (float.IsNaN(m.floor)) m.floor = ft.position.y - ground; // ankle height when standing
      bool down = ft.position.y - ground < m.floor + 0.035f;
      if (dt == 0 || !down) { m.lockAt[s] = null; continue; }
      if (m.lockAt[s] == null) { m.lockAt[s] = ft.position; continue; }
      var want = m.lockAt[s].Value; var off = want - ft.position; off.y = 0;
      if (off.magnitude > 0.08f) { var here = new Vector3(ft.position.x, want.y, ft.position.z); want = Vector3.MoveTowards(want, here, off.magnitude - 0.08f); m.lockAt[s] = want; } // too far: drag it along rather than stretch the leg or snap
      var rot = ft.rotation; var pole = lo.position + m.go.transform.forward * 0.4f;
      Limb(up, lo, ft, new Vector3(want.x, ft.position.y, want.z), pole); ft.rotation = rot;
    }
  }

  static void Arm(Man m, bool left, Vector3 target, Vector3 pole) {
    var a = m.B(left ? HumanBodyBones.LeftUpperArm : HumanBodyBones.RightUpperArm); var b = m.B(left ? HumanBodyBones.LeftLowerArm : HumanBodyBones.RightLowerArm); var c = m.B(left ? HumanBodyBones.LeftHand : HumanBodyBones.RightHand);
    if (!a || !b || !c) return; Limb(a, b, c, target, pole);
  }
  static void Limb(Transform a, Transform b, Transform c, Vector3 target, Vector3 pole) {
    float la = (b.position - a.position).magnitude, lb = (c.position - b.position).magnitude; var to = target - a.position; float dl = Mathf.Clamp(to.magnitude, 0.05f, la + lb - 0.002f);
    var dir = to.normalized; var side = Vector3.ProjectOnPlane(pole - a.position, dir).normalized;
    float cosA = Mathf.Clamp((la * la + dl * dl - lb * lb) / (2 * la * dl), -1, 1), sinA = Mathf.Sqrt(1 - cosA * cosA);
    var elbow = a.position + dir * (cosA * la) + side * (sinA * la);
    a.rotation = Quaternion.FromToRotation(b.position - a.position, elbow - a.position) * a.rotation;
    b.rotation = Quaternion.FromToRotation(c.position - b.position, target - b.position) * b.rotation;
  }

  // the film: the scene builder's scene with these men in it
  public static string Film(string sceneId, string outMp4, int w = 1280, int h = 800) {
    CQBScene.Build(sceneId); var B = Setup(sceneId);
    CQBScene.OnTime -= Pose; CQBScene.OnTime += Pose;
    try { return CQBScene.RenderFilm(sceneId, outMp4, w, h); } finally { CQBScene.OnTime -= Pose; }
  }
}
