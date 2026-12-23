# Build a map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn an uploaded blueprint or sketch into a 3D map the user can walk around.

**Architecture:** Four plain browser scripts with one job each, inlined by `build.py` like the existing ones. The two that hold the logic (reading a drawing, map geometry) don't touch the page, so Node can test them. PDF and text readers are separate files loaded on demand.

**Tech Stack:** Vanilla JS, the vendored three.js, pdf.js 3.11.174 (legacy build), Tesseract.js, `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-build-a-map-design.md`

## Global Constraints
- Drawings never leave the device. No network request except to the site's own files.
- Wall height starts at 2.4 m.
- A blueprint with measurements needs no manual scaling.
- Existing lessons and the lesson 3D view behave as before.
- Explore only: no targets, timer, score or enemies.

## Review Focus
1. Phone photo of a sketch with uneven light: still finds the outer walls.
2. One misread measurement among several: the scale doesn't move.
3. A file that isn't a drawing, or has no walls: a clear message and an empty editor, no crash.
4. Leaving the page mid-read or mid-play: nothing keeps running, pointer lock is released.
5. Huge images: scaled down before reading, no out-of-memory.

## Files
| File | Job |
|---|---|
| `src/mapread.js` | Pixels to walls and openings; measurement text to scale. `window.MapRead` |
| `src/mapgeo.js` | Map model, floor alignment, room fill, collision, heights. `window.MapGeo` |
| `src/mapscene.js` | A photo of the area to a side of scenery. `window.MapScene` |
| `src/mapplay.js` | First-person 3D view. `window.MapPlay` |
| `src/mapui.js`, `src/mapui.css` | Map list, upload, check-and-fix editor, storage. `window.MapUI` |
| `src/vendor/mapkit/` | PDF and text readers, copied to `mk/` in the site |
| `src/test/` | Node tests and the browser test |

## Data model
```
map   = { v:1, id, name, made, wallH:2.4, floors:[floor],
          around:{ n|e|s|w: { kind:'road'|'alley'|'buildings'|'open', photo:Blob, look } } }
floor = { name, img:Blob, w, h, ppm, scaleFrom:'read'|'doors'|'user'|'floor', reads:n, th, walls:[wall], stairs:[stair] }
wall  = { a:[x,y], b:[x,y], ops:[{ s, e, k:'d'|'w'|'g' }] }   // drawing pixels; s and e are distances from a
stair = { x, y, w, h, up:'n'|'e'|'s'|'w' }                     // drawing pixels
```

### Task 1: Read walls and openings (`mapread.js`, `test/mapread.test.js`)
**Produces:** `MapRead.read({data,width,height}) -> { walls, th, style:'solid'|'double'|'line', textMask, lines }`
- [ ] Tests, on drawings made in the test: solid walls, double-line walls, white on blue, wobbly sketch under uneven light, diagonal wall. Assert every true wall is matched within 1.5% of the drawing's size and no more than 2 extra walls; doors and windows are found with the right kind; a blank page gives no walls.
- [ ] Watch them fail, implement, pass, commit.

### Task 2: Read the scale (`mapread.js`, `test/mapscale.test.js`)
**Produces:** `parseMeasure(text) -> [{m:[metres...], unit}]`, `findScale({walls, lines, words, pagePxPerM}) -> { ppm, from, reads }`
- [ ] Tests: `12'-6"` is 3.81 m; `3.50 m`, `3500`, `350 cm`, `12' x 10'`, `1:100`; five measurements with one wrong still give the true scale within 2%; no measurements gives a door-width estimate.
- [ ] Watch them fail, implement, pass, commit.

### Task 3: Map geometry (`mapgeo.js`, `test/mapgeo.test.js`)
**Produces:** `world(map) -> { floors, blocks, doors, stairs, rooms, start }` in metres; `move(world, player, dx, dz)`; `groundAt(world, x, z, y)`
- [ ] Tests: a closed wall stops the player; a doorway lets them through only when open; a window doesn't; stairs lead to the next floor; floors drawn at different offsets line up; no walking through at high speed.
- [ ] Watch them fail, implement, pass, commit.

### Task 4: Play (`mapplay.js`, small export added to `three3d.js`)
**Produces:** `MapPlay.start(host, map, {onExit})`, `MapPlay.stop()`
- [ ] Keyboard and mouse; on a phone landscape, stick on the right, drag anywhere to look; doors, small map, floor buttons, exit. Checked in the browser test.

### Task 4b: Surroundings (`mapscene.js`, `test/mapscene.test.js`)
**Produces:** `MapScene.look({data,width,height}) -> { kind, sky, green, crop:{x0,y0,x1,y1}, wall, ground, floors }` (colours as [r,g,b], crop as shares of the picture)
- [ ] Tests on drawn street pictures: a wide road, a narrow alley, a front with sky above, a green field. A picture with none of these still gives a usable result.
- [ ] Scenery is solid from outside and can't be entered.

### Task 5: Screens and build (`mapui.js`, `mapui.css`, `app.js`, `template.html`, `build.py`, `sw_template.js`)
- [ ] Home page button, `#/map` route, upload (image, PDF, camera), editor with undo, saving in IndexedDB, `mk/` files and offline caching, README.
- [ ] Browser test: upload each kind of drawing, check the scale, walk, open a door, climb stairs, reload, go offline.

### Task 6: Publish the built site to the branch
- [ ] Full build, existing pages unchanged, commit source and built site separately, push.
