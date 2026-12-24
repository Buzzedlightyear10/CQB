using System;
using System.Collections.Generic;
using UnityEngine;

/// <summary>Lives on the root of a built CQB scene: remembers the scene, the camera path and the time-driven overlays
/// (sector cones, badges, rings, markers, tracers, timed fills/marks), and poses them for a clip time.</summary>
[ExecuteAlways]
public class CQBSceneRoot : MonoBehaviour
{
    public string sceneId;
    public bool m3, once, night;
    public float floorH = CQBScene.FLOOR_H;
    public float L = 8;               // clip length (s)
    public int frames = 2;            // frames in the film: max(2, round(L * 24))
    // camera view, cqb_build C.view: azimuth, elevation (rad), distance, target (Unity coords)
    public float az, el, r;
    public Vector3 target;
    public Camera cam;
    public Transform actorsParent;

    public enum Kind { Cone, Ring, Badge, Marker, Torch }
    [Serializable] public class Overlay { public Transform tr; public int actor; public Kind kind; public float y; }
    [Serializable] public class Timed { public GameObject go; public float a, b; }
    [Serializable] public class Shot { public Transform tracer; public Light flash; public float t; public Vector3 a, b; }

    public List<Overlay> overlays = new List<Overlay>();
    public List<Timed> timed = new List<Timed>();
    public List<Shot> shots = new List<Shot>();
    public List<Transform> billboards = new List<Transform>();

    List<CQBActor> _actors;
    public List<CQBActor> Actors => _actors ??= CQBScene.Actors(sceneId);

    /// <summary>cqb_build.camera_pos: slow orbit (+-0.11 rad) and push-in (r * 1.05 -> 0.97) over the clip, u = 0..1.</summary>
    public Vector3 CameraPos(float u)
    {
        float a = az + (u - 0.5f) * 0.22f, rr = r * (1.05f - 0.08f * u);
        return new Vector3(target.x + rr * Mathf.Cos(el) * Mathf.Sin(a), target.y + rr * Mathf.Sin(el), target.z - rr * Mathf.Cos(el) * Mathf.Cos(a));
    }

    public void PoseCamera(float u)
    {
        if (cam == null) return;
        cam.transform.position = CameraPos(u);
        cam.transform.rotation = Quaternion.LookRotation(target - cam.transform.position, Vector3.up);
    }

    static readonly Vector3 Tiny = Vector3.one * 1e-4f;

    /// <summary>Poses everything this scene owns for clip time t; actors are read from their actor_i objects
    /// (whoever made them) or, without one, from the plan keyframes.</summary>
    public void PoseOverlays(float t)
    {
        var acts = Actors;
        var actorTr = new Dictionary<int, Transform>();
        Transform At(int i)
        {
            if (!actorTr.TryGetValue(i, out var tr))
            {
                var go = CQBScene.ActorObject(i); tr = go != null ? go.transform : null; actorTr[i] = tr;
            }
            return tr;
        }
        foreach (var o in overlays)
        {
            if (o.tr == null || o.actor < 0 || o.actor >= acts.Count) continue;
            var a = acts[o.actor];
            a.PoseAt(t, out var pos, out var yaw);
            var atr = At(o.actor);
            if (atr != null)
            {
                var ap = atr.position; pos.x = ap.x; pos.z = ap.z;
                if (!a.drone) pos.y = ap.y; // keep the floor height of the actor's root
                var f = atr.forward; f.y = 0;
                if (f.sqrMagnitude > 1e-6f) yaw = Mathf.Atan2(f.x, f.z) * Mathf.Rad2Deg;
            }
            bool hidden = a.Hidden(t);
            switch (o.kind)
            {
                case Kind.Cone:
                    o.tr.position = pos + Vector3.up * o.y; o.tr.rotation = Quaternion.Euler(0, yaw, 0);
                    o.tr.localScale = hidden || a.ConeOff(t) ? Tiny : Vector3.one; break;
                case Kind.Ring:
                    o.tr.position = pos + Vector3.up * o.y;
                    float s = 1 + 0.12f * Mathf.Sin(t * 6);
                    o.tr.localScale = a.Seen(t) && !hidden ? new Vector3(s, 1, s) : Tiny; break;
                case Kind.Badge:
                    o.tr.position = pos + Vector3.up * o.y;
                    o.tr.localScale = hidden ? Tiny : Vector3.one; break;
                case Kind.Marker:
                    o.tr.position = pos + Vector3.up * (o.y + 0.05f * Mathf.Sin(t * 3));
                    o.tr.rotation = Quaternion.Euler(0, -t * 1.8f * Mathf.Rad2Deg, 0);
                    o.tr.localScale = hidden ? Tiny : Vector3.one; break;
                case Kind.Torch:
                    o.tr.position = pos + Vector3.up * o.y + Quaternion.Euler(0, yaw, 0) * new Vector3(0.1f, 0, 0.45f);
                    o.tr.rotation = Quaternion.Euler(4, yaw, 0);
                    var l = o.tr.GetComponent<Light>(); if (l) l.enabled = !hidden; break;
            }
        }
        foreach (var s in shots)
        {
            bool on = s.t <= t && t < s.t + 0.3f;
            if (!on) { if (s.tracer) s.tracer.localScale = Tiny; if (s.flash) s.flash.intensity = 0; continue; }
            float k = Mathf.Min(1, (t - s.t) / 0.12f); var e = Vector3.Lerp(s.a, s.b, k); var d = e - s.a;
            if (s.tracer)
            {
                s.tracer.position = s.a + d / 2;
                s.tracer.rotation = d.sqrMagnitude > 1e-8f ? Quaternion.LookRotation(d) : Quaternion.identity;
                s.tracer.localScale = new Vector3(1, 1, Mathf.Max(1e-4f, d.magnitude));
            }
            if (s.flash) { s.flash.transform.position = s.a; s.flash.intensity = 3.5f * (1 - (t - s.t) / 0.3f); }
        }
        foreach (var o in timed) if (o.go) o.go.transform.localScale = o.a <= t && t < o.b ? Vector3.one : Tiny;
    }

    /// <summary>Labels and badges turn to face the camera (cqb_build: TRACK_TO the camera).</summary>
    public void FaceCamera()
    {
        if (cam == null) return; var cp = cam.transform.position;
        foreach (var b in billboards)
        {
            if (b == null) continue; var d = b.position - cp;
            if (d.sqrMagnitude > 1e-8f) b.rotation = Quaternion.LookRotation(d, Vector3.up);
        }
        foreach (var o in overlays) if (o.kind == Kind.Badge && o.tr) { var d = o.tr.position - cp; o.tr.rotation = Quaternion.LookRotation(d, Vector3.up); }
    }
}

/// <summary>A stand-in capsule for an actor: follows the plan keyframes. The soldier code replaces these.</summary>
[ExecuteAlways]
public class CQBPlaceholderActor : MonoBehaviour, ICQBTimed
{
    public int actor;
    public int CQBOrder => 0;
    public void CQBTime(float t)
    {
        var acts = CQBScene.CurrentActors; if (acts == null || actor >= acts.Count) return;
        var a = acts[actor]; a.PoseAt(t, out var pos, out var yaw);
        transform.SetPositionAndRotation(pos, Quaternion.Euler(0, yaw, 0));
        transform.localScale = a.Hidden(t) ? Vector3.one * 1e-4f : Vector3.one;
    }
}
