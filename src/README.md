# CQB Training Package: source

Everything needed to rebuild the course at https://buzzedlightyear10.github.io/CQB/. The repository root holds the **built** site, which GitHub Pages serves. This `src/` folder holds what it is built from. Don't edit the root `index.html` by hand: the next build replaces it.

## What's where

| Files | What they are |
|---|---|
| `content.py` | Phases, their gates and the annex list |
| `p0.py`, `p2.py` … `p11.py` | Lessons, one file per phase (phase 1 is in `content.py`). Phase 0 is weapon fundamentals with the entry standards |
| `additions.py` | Lessons added into the middle of a phase (`ADD = [(after_id, lesson)]`) and their test questions (`TEST_ADD`) |
| `videos.py` | Reference videos on YouTube, by phase and by lesson. Check each link with YouTube's oEmbed before adding it |
| `grade.py` | Annex H: the intelligence grading tool (NATO source and information grades plus currency, completeness and relevance) |
| `cases.py` | Case studies |
| `kit.py` | Mission checklist builder (choices and items with conditions) |
| `refs.py` | Annex reference material |
| `hi1.py` … `hi13.py` | Hindi narration text, keyed `"<lesson>_<scene>"` |
| `tts_text.py` | Welcome narration |
| `app.js`, `template.html` | The app: pages, player, narration sync, Film view, offline saving |
| `theme.css` | The look: black, white and one full-screen picture at a time. White fill means chosen, green means passed or done. One layout for computers, one for a phone held upright and one for a phone held sideways. Loaded after the base styles in `template.html` |
| `scroll.js` | The home page's scroll scenes (the live 3D night drill and the floor plan that rises), and keeping your place when the phone is turned |
| `guide.js` | The guide a first-time user gets: steps, wording and the card that sits beside what is lit up. `app.js` decides who sees it (no saved progress and not seen before); "Show the guide" at the bottom of the home page replays it. When a page changes, check that its step still points at something |
| `pic/` | The pictures: `<phase>.webp` fills the screen, `t<phase>.webp` is its tile on the phase strip, `e` is the case studies, `cover` the opening screen. Copied to `p/` in the site |
| `diagrams.js` | 2D animated diagrams (plans, flows, cards, matrices, timing charts) |
| `three3d.js`, `vendor/` | Live 3D view (three.js). The night view is white phosphor (`WP`). `opts.stage` turns it into the full-screen scroll scene |
| `mapread.js` | Build a map: reads a drawing. Paper and lighting, walls, doors, windows, stairs, furniture, measurements and scale; splits a sheet into its drawings; spots side views. Plain JavaScript with no browser parts, so it is tested in Node |
| `motion.js` | How the 3D figures move: a flowing path, steps that stay planted, weight and hips. No 3D code in it, tested on its own |
| `mapgeo.js` | Build a map: turns floors into something to walk in. Stacking, collision, stairs, doors |
| `mapscene.js` | Build a map: what a photo of the surroundings shows (road, alley, buildings, open ground) and its colours |
| `mapkit.js`, `vendor/mapkit/` | Build a map: opens pictures and PDFs and reads lettering. pdf.js and Tesseract.js (both Apache 2.0, licences alongside) are copied to `mk/` in the site and only loaded when needed |
| `mapplay.js`, `mapui.js`, `map.css` | Build a map: the first-person view, and the upload and correction screens |
| `m3.py` | Multi-storey 3D scenes |
| `doctrine.py`, `fixes.py`, `wallcheck*.py` | Automatic entry choreography (pie, corners, L) and path fixes |
| `beats.py`, `callouts.py`, `timing.py` | Keep each animation in step with its narration |
| `font-archivo.woff2`, `font-LICENSE.txt` | The app's typeface (Archivo, SIL Open Font License). Plans keep IBM Plex Sans and Saira Condensed. Bebas Neue and Barlow are from the earlier look and are not built in |
| `art-*.webp`, `cover.jpg` | Emblem artwork and opening photo from the earlier look, not built in |
| `sw_template.js`, `icon-*.png`, `hero.jpg` | Offline app (service worker), icons, and the original of picture 10 |
| `audio_d/`, `audio_hi/` | Original narration, English (`bm_daniel`) and Hindi (`hm_psi`) |
| `ttsd.py`, `ttsh.py`, `gen_new.py` | Narration generators (Kokoro TTS). `gen_new.py` makes only the clips that are missing |
| `blender/cqb_build.py`, `scenes3d.json` | Blender builder for the films |
| `desktop/` | Windows desktop app (Electron) |

## Editing a lesson

A lesson in `pN.py` looks like this:

```python
{"id": "9.1", "title": "...", "aim": "...",
 "drill": {"do": "...", "std": "..."},
 "scenes": [
   {"d": "cards", "h": "Heading", "p": ["Bullet", "Bullet"],
    "s": {...diagram data...},
    "n": "Narration, spoken and shown as captions."}],
 "checks": [{"after": 1, "q": "Question", "o": ["A", "B", "C"], "a": 1, "e": "Explanation"}]}
```

- Diagram types (`d`): `plan` (animated floor plan with people, sectors, shots and captions), `flow`, `cards`, `matrix`, `sync` and others. Copy a scene of the same type as a starting point.
- **Don't renumber existing lessons.** Narration audio, Hindi text, films and sync data are keyed by lesson id and scene number. Add new lessons with new ids.
- To put a new lesson in the middle of a phase, give it an unused id (for example `9.14`) and add it to `ADD` in `additions.py` after the lesson it should follow. The app shows display numbers by position (`9.14` placed after `9.8` shows as 9.12), while ids stay fixed underneath.
- Every scene needs Hindi narration in the matching `hiN.py` file: very simple Hindi, using English words where the Hindi term would be advanced.

## Narration

New or changed narration needs new audio. The file name includes a hash of the text, so changed text means a new file.

1. Install Kokoro: `pip install kokoro-onnx soundfile` and download `kokoro-v1.0.int8.onnx` and `voices-v1.0.bin` from the kokoro-onnx releases. Fix the model paths at the top of `ttsd.py` and `ttsh.py`.
2. Run `python3 ttsd.py` (English) and `python3 ttsh.py` (Hindi). They make any missing clips. Create a file named `STOP` (or `STOPH`) to make them exit when idle.

## Building

Needs Python 3 and ffmpeg. From this folder:

```bash
AUDIO_FILES=/tmp/site FILMS_DIR=../f KBPS=32 python3 build.py /tmp/site/index.html
```

Then copy the output into the repository root and push:

```bash
cp /tmp/site/index.html /tmp/site/sw.js ..
cp -r /tmp/site/a /tmp/site/f /tmp/site/mk /tmp/site/p ..
```

The build prints a summary. Check that it says `missing en 0` and `missing hi audio 0`. GitHub Pages republishes within a minute or two, and installed copies of the app update the next time they open with a connection.

Test in a browser before publishing, at phone size too. For a local preview, run `python3 -m http.server -d /tmp/site 8000` and open http://localhost:8000.

## Build a map

`#/map` in the app. Drawings and maps stay on the device (IndexedDB); nothing is uploaded. Tests, from the repository root:

```bash
node --test src/test/*.test.js
node src/test/map.browser.js /tmp/site
```

The second drives a built site in Chromium and needs Playwright. All sample drawings are drawn by the tests themselves. Don't add other people's plans or plans of real sites to this repository.

## Films

Films are rendered in Blender (5.x) from `scenes3d.json` by `blender/cqb_build.py`, one MP4 per 3D scene (`<lesson>_<scene>.mp4`, 1280×800). Inside Blender: `cqb_build.start_queue([...scene ids...])`. Encode for the web with `process_films.sh` (adjust its paths), then put the results in `../f/`. If a lesson's 3D scene changes, its film has to be rendered again.

The films now in `../f/` were rendered in Unity 6 (URP) instead, from the same `scenes3d.json`, with a modelled soldier and motion-captured movement. `unity/` holds what that needs:

- `Scene/` builds a lesson scene, and `Soldiers/Editor/` places the soldiers, dogs and drones in it and renders the film (`CQBSoldiers.Film("<scene id>", "<out.mp4>")`). Copy both into `Assets/CQB/` of a Unity project.
- `blender/` makes the soldier and rifle models. `bake_csv.js` exports the walk paths from `motion.js`.
- `mocap/` holds the motion-capture clips. Their source and terms are in `mocap/CREDITS.md`.

Encode each film for the web with libx264 (`-preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart`), scaled to 1280×800 with no sound.

## Desktop app

In `desktop/`: build the course with `DESKTOP=1` into `desktop/course/`, then run `npm install` and `node pack.js win32 x64`.

## Rules for this project

- Content stays at open-source doctrine level. Breaching and demolition are awareness only, with no charge construction. Unit SOPs take priority.
- No unit-specific material: the repository and site are public.
- Only one person or tool publishes at a time, and always pull before you push, so changes aren't overwritten.
