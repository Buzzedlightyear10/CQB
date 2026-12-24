using UnityEditor; using UnityEngine; using System.Linq;
// The soldier and his CMU movement clips come in as Humanoid, so every clip drives every man.
public class SoldierImport : AssetPostprocessor {
  bool Ours => assetPath.StartsWith("Assets/CQB/Soldiers/Models/") && assetPath.EndsWith(".fbx");
  void OnPreprocessModel() {
    if (!Ours) return; var m = (ModelImporter)assetImporter;
    m.animationType = ModelImporterAnimationType.Human; m.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
    m.globalScale = 1; m.useFileScale = true; m.importCameras = false; m.importLights = false;
    m.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
    bool clip = assetPath.Contains("/clip_"); m.importAnimation = clip;
  }
  void OnPreprocessAnimation() {
    if (!Ours || !assetPath.Contains("/clip_")) return; var m = (ModelImporter)assetImporter;
    var cs = m.defaultClipAnimations; if (cs.Length == 0) return;
    foreach (var c in cs) {
      c.name = System.IO.Path.GetFileNameWithoutExtension(assetPath).Substring(5);
      c.loopTime = true; c.loopPose = true;
      c.lockRootRotation = true; c.keepOriginalOrientation = false;   // facing comes from the lesson, not the clip
      c.lockRootHeightY = true; c.keepOriginalPositionY = false; c.heightFromFeet = true;
      c.lockRootPositionXZ = false;                                  // travel stays in the clip as root motion (unused: the lesson moves him)
    }
    m.clipAnimations = cs;
  }
}
