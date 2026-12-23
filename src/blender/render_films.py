"""Render the lesson films without a window or a graphics card (Cycles on the processor).

  CQB_BLENDER=<base folder> python src/blender/render_films.py <output folder> [part] [parts] [threads]
  CQB_BLENDER=<base folder> python src/blender/render_films.py --still <output folder> <scene id>:<0 to 1> ...

Needs Blender as a Python module (pip install bpy), ffmpeg, and in the base folder: assets/index.json, scenes3d.json and
move/ (from move.js). A film that is already in the output folder is skipped, so a stopped run carries on.
"""
import bpy, os, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cqb_build as c

SIZE = (1440, 900)   # rendered a little large and shrunk to 1280 x 800, which smooths the edges


def setup(rec, threads=0):
    info = c.build_scene(rec, SIZE, 1); sc = bpy.context.scene; r = sc.render; r.engine = 'CYCLES'; cy = sc.cycles
    night = info['night']
    cy.device = 'CPU'; cy.samples = 2 if night else 1; cy.use_adaptive_sampling = False
    cy.use_denoising = True; cy.denoising_prefilter = 'FAST'; cy.denoising_quality = 'FAST'
    cy.use_fast_gi = rec['m3'] or not night; cy.fast_gi_method = 'REPLACE'; cy.ao_bounces_render = 1; sc.world.light_settings.distance = 1.0
    cy.max_bounces = cy.diffuse_bounces = cy.glossy_bounces = cy.transmission_bounces = 0; cy.volume_bounces = 0
    cy.transparent_max_bounces = 10; cy.caustics_reflective = cy.caustics_refractive = False; cy.use_light_tree = False
    r.use_persistent_data = True; r.use_motion_blur = False
    if threads: r.threads_mode = 'FIXED'; r.threads = threads
    for m in bpy.data.materials: m.cycles.emission_sampling = 'NONE'  # glowing marks are drawn, they light nothing
    return info, sc


def frame(sc, n, path):
    sc.frame_set(n); im = sc.render.image_settings
    im.file_format = 'BMP'; im.color_mode = 'RGB'; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def film(rec, out, threads):
    dst = os.path.join(out, rec['id'] + '.mp4')
    if os.path.exists(dst): return
    t0 = time.time(); info, sc = setup(rec, threads); part = dst + '.part'
    enc = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'bmp', '-framerate', str(c.FPS), '-i', '-',
                            '-vf', 'scale=1280:800:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p',
                            '-movflags', '+faststart', '-an', '-threads', '2', '-f', 'mp4', part], stdin=subprocess.PIPE)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        p = os.path.join(tmp, 'f.bmp')
        for n in range(1, info['frames'] + 1):
            frame(sc, n, p); enc.stdin.write(open(p, 'rb').read()); os.remove(p)
    enc.stdin.close()
    if enc.wait(): raise SystemExit('ffmpeg failed on ' + rec['id'])
    os.replace(part, dst)
    with open(os.path.join(out, 'log.txt'), 'a') as f: f.write(f"{rec['id']} {info['frames']} frames {time.time() - t0:.0f} s\n")


def dark(rec):
    """Night films take the longest: leave them for last."""
    return bool(rec['S'].get('night')) or any(f.get('col') == '#000' for f in rec['S'].get('fills', []))


if __name__ == '__main__':
    a = sys.argv[1:]; scenes = c.load_scenes()
    if a[0] == '--still':
        for q in a[2:]:
            sid, at = q.split(':'); info, sc = setup(next(r for r in scenes if r['id'] == sid)); t = time.time()
            frame(sc, 1 + round(float(at) * (info['frames'] - 1)), os.path.join(a[1], f'{sid}-{at}.bmp'))
            open(os.path.join(a[1], 'log.txt'), 'a').write(f'{q} night {info["night"]} {time.time() - t:.2f} s\n')
    else:
        out = a[0]; part, parts, threads = (int(x) for x in (a[1:] + ['0', '1', '0'][len(a) - 1:])[:3])
        os.makedirs(out, exist_ok=True)
        for rec in sorted(scenes, key=dark)[part::parts]: film(rec, out, threads)
