using System;
using UnityEditor;
using UnityEngine;

/// <summary>Batch mode and menu entry points for CQBScene.
/// Unity -batchmode -projectPath ~/CQB-Unity -executeMethod CQBSceneBatch.Run -cqbScene 2.2_1 -cqbOut /path/frames
///   [-cqbMp4 /path/film.mp4] [-cqbW 1280] [-cqbH 800] [-cqbFps 24] [-cqbFrom 0] [-cqbTo -1] [-cqbSS 2]
/// (several scenes: -cqbScene 2.2_1,2.3_1 with -cqbOut a folder: one sub-folder and MP4 per scene)</summary>
public static class CQBSceneBatch
{
    static string Arg(string name, string def)
    {
        var a = Environment.GetCommandLineArgs();
        for (int i = 0; i + 1 < a.Length; i++) if (a[i] == name) return a[i + 1];
        return def;
    }
    static float F(string n, float d) => float.Parse(Arg(n, d.ToString(System.Globalization.CultureInfo.InvariantCulture)), System.Globalization.CultureInfo.InvariantCulture);

    public static void Run()
    {
        int code = 0;
        try
        {
            var ids = Arg("-cqbScene", "2.2_1").Split(',');
            string outDir = Arg("-cqbOut", "/tmp/cqb_frames"), mp4 = Arg("-cqbMp4", null);
            int w = (int)F("-cqbW", 1280), h = (int)F("-cqbH", 800), ss = (int)F("-cqbSS", 2);
            float fps = F("-cqbFps", 24), from = F("-cqbFrom", 0), to = F("-cqbTo", -1);
            foreach (var id in ids)
            {
                string dir = ids.Length > 1 ? System.IO.Path.Combine(outDir, id) : outDir;
                Debug.Log(CQBScene.Build(id));
                Debug.Log(CQBScene.Render(id, dir, w, h, fps, from, to, ss));
                string m = ids.Length > 1 ? System.IO.Path.Combine(outDir, id + ".mp4") : mp4;
                if (!string.IsNullOrEmpty(m)) Debug.Log("encoded " + CQBScene.EncodeMp4(dir, m, fps));
            }
        }
        catch (Exception e) { Debug.LogException(e); code = 1; }
        if (Application.isBatchMode) EditorApplication.Exit(code);
    }

    [MenuItem("CQB/Build scene 2.2_1")]
    static void Build221() => Debug.Log(CQBScene.Build("2.2_1"));

    [MenuItem("CQB/Pose at 40% of the clip")]
    static void Pose40() { var R = CQBScene.Root; if (R) CQBScene.PoseFrame(Mathf.RoundToInt(R.frames * 0.4f)); SceneView.RepaintAll(); }
}
