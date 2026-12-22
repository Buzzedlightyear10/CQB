# CQB Training Package: source

Everything needed to rebuild the course at https://buzzedlightyear10.github.io/CQB/. The repository root holds the **built** site, which GitHub Pages serves. This `src/` folder holds what it is built from. Don't edit the root `index.html` by hand: the next build replaces it.

## What's where

| Files | What they are |
|---|---|
| `content.py` | Phases, their gates and the annex list |
| `p2.py` … `p11.py` | Lessons, one file per phase (phase 1 is in `content.py`) |
| `cases.py` | Case studies |
| `kit.py` | Mission checklist builder (choices and items with conditions) |
| `refs.py` | Annex reference material |
| `hi1.py` … `hi12.py` | Hindi narration text, keyed `"<lesson>_<scene>"` |
| `tts_text.py` | Welcome narration |
| `app.js`, `template.html` | The app: pages, player, narration sync, Film view, offline saving |
| `diagrams.js` | 2D animated diagrams (plans, flows, cards, matrices, timing charts) |
| `three3d.js`, `vendor/` | Live 3D view (three.js) |
| `m3.py` | Multi-storey 3D scenes |
| `doctrine.py`, `fixes.py`, `wallcheck*.py` | Automatic entry choreography (pie, corners, L) and path fixes |
| `beats.py`, `callouts.py`, `timing.py` | Keep each animation in step with its narration |
| `sw_template.js`, `icon-*.png`, `cover.jpg` | Offline app (service worker), icons, cover photo |
| `audio_d/`, `audio_hi/` | Original narration, English (`bm_daniel`) and Hindi (`hm_psi`) |
| `ttsd.py`, `ttsh.py` | Narration generators (Kokoro TTS) |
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
cp -r /tmp/site/a /tmp/site/f ..
```

The build prints a summary. Check that it says `missing en 0` and `missing hi audio 0`. GitHub Pages republishes within a minute or two, and installed copies of the app update the next time they open with a connection.

Test in a browser before publishing, at phone size too. For a local preview, run `python3 -m http.server -d /tmp/site 8000` and open http://localhost:8000.

## Films

Films are rendered in Blender (5.x) from `scenes3d.json` by `blender/cqb_build.py`, one MP4 per 3D scene (`<lesson>_<scene>.mp4`, 1280×800). Inside Blender: `cqb_build.start_queue([...scene ids...])`. Encode for the web with `process_films.sh` (adjust its paths), then put the results in `../f/`. If a lesson's 3D scene changes, its film has to be rendered again.

## Desktop app

In `desktop/`: build the course with `DESKTOP=1` into `desktop/course/`, then run `npm install` and `node pack.js win32 x64`.

## Rules for this project

- Content stays at open-source doctrine level. Breaching and demolition are awareness only, with no charge construction. Unit SOPs take priority.
- No unit-specific material: the repository and site are public.
- Only one person or tool publishes at a time, and always pull before you push, so changes aren't overwritten.
