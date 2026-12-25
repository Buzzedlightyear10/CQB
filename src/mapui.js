// "Build a map": saved maps, uploading drawings, and the check-and-fix screen before playing. Maps live in this
// browser's own storage. Nothing here sends a drawing or a photo anywhere.
(function () {
  const G = window.MapGeo, R = window.MapRead, KIT = window.MapKit;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let host = null, job = 0, urls = [], leaveView = null; // job: a late result from a view that has closed is dropped
  const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; }, paint = () => new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 0)));

  // ---------- storage ----------
  let dbp = null; const mem = new Map(); // mem: used when the browser refuses storage, so a map still lasts until the page closes
  const db = () => dbp || (dbp = new Promise((ok, no) => { const q = indexedDB.open('cqb-maps', 1); q.onupgradeneeded = () => q.result.createObjectStore('maps', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }).catch(e => { dbp = null; throw e; }));
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('maps', mode), q = f(t.objectStore('maps')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  const all = async () => { let L = []; try { L = await tx('readonly', s => s.getAll()); } catch (e) { } const ids = new Set(L.map(m => m.id)); return [...L, ...[...mem.values()].filter(m => !ids.has(m.id))].sort((a, b) => b.made - a.made); };
  const get = async id => mem.get(id) || tx('readonly', s => s.get(id)).catch(() => undefined);
  let full = false; const put = async m => { try { await tx('readwrite', s => s.put(m)); mem.delete(m.id); full = false; } catch (e) { mem.set(m.id, m); full = true; } };
  const del = async id => { mem.delete(id); try { await tx('readwrite', s => s.delete(id)); } catch (e) { } };

  // ---------- from a file to a floor ----------
  const blobOf = (c, q = 0.86) => new Promise(ok => c.toBlob(ok, 'image/jpeg', q)), shrink = (c, max) => { const k = Math.min(1, max / Math.max(c.width, c.height)); if (k === 1) return c; const o = KIT.canvas(c.width * k, c.height * k), g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };
  // a small picture is enlarged first, so thin walls and lettering are wide enough to measure
  const enlarge = c => { const k = Math.min(3, R.DIM / Math.max(c.width, c.height)); if (k < 1.25) return c; const o = KIT.canvas(c.width * k, c.height * k), g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };
  // a sheet with several drawings: ask which are the floors, with the ones titled as floor plans already picked
  async function split(src, box, tell, stopped) {
    tell('Looking over the sheet', 0.03); await paint(); const flat = R.flatten(KIT.pixels(src.canvas)); let c = src.canvas; if (flat.changed) { c = KIT.canvas(flat.img.width, flat.img.height); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(flat.img.data, flat.img.width, flat.img.height), 0, 0); }
    const small = shrink(enlarge(c), R.DIM), k = small.width / c.width, ink = R.inkOf(KIT.pixels(small)), D = R.drawings(ink, small.width, small.height); if (D.length < 2 || stopped()) return [src];
    tell('Reading the titles', 0.1); let words = flat.changed ? [] : (src.words || []).map(w => ({ ...w, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k })); if (!words.length) try { words = await KIT.words(enlarge(c), { ink, w: small.width, h: small.height }, { stopped, onStep: v => tell('Reading the titles', 0.1 + v * 0.8) }); } catch (e) { } if (stopped()) return [];
    const T = R.titles(D, words, Math.max(small.width, small.height)), cut = D.map(q => { const o = KIT.canvas((q.x1 - q.x0) / k, (q.y1 - q.y0) / k); o.getContext('2d', { willReadFrequently: true }).drawImage(c, -q.x0 / k, -q.y0 / k); return o; }), pre = T.map((t, i) => [t, i]).filter(([t]) => t.plan).sort((a, b) => a[0].level - b[0].level).map(q => q[1] + 1);
    const pick = await choose({ pages: D.length, name: 'Drawing', page: async i => ({ canvas: cut[i - 1] }), pre, whole: true, title: 'Which drawings are floor plans?', sub: 'This sheet has several drawings on it. Pick one for each floor, lowest floor first. Leave out front, side and section views.' }, box, stopped); if (pick === 'whole') return [src];
    const sheet = Math.random().toString(36).slice(2, 8); return pick.map(i => ({ sheet, canvas: cut[i - 1], words: flat.changed ? [] : (src.words || []).map(w => ({ ...w, x0: w.x0 - D[i - 1].x0 / k, x1: w.x1 - D[i - 1].x0 / k, y0: w.y0 - D[i - 1].y0 / k, y1: w.y1 - D[i - 1].y0 / k })).filter(w => w.x1 > 0 && w.y1 > 0 && w.x0 < cut[i - 1].width && w.y0 < cut[i - 1].height), pagePxPerM: flat.changed ? 0 : src.pagePxPerM }));
  }
  async function readFloor(src, tell, stopped, useModel) {
    tell('Straightening the picture', 0.05); await paint(); let sharp = src.canvas; const flat = R.flatten(KIT.pixels(sharp)); if (flat.changed) { const c = KIT.canvas(flat.img.width, flat.img.height); c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(flat.img.data, flat.img.width, flat.img.height), 0, 0); sharp = c; } if (stopped()) return null;
    tell('Finding walls, doors and windows', 0.2); await paint(); sharp = enlarge(sharp); const small = shrink(sharp, R.DIM), k = small.width / sharp.width, px = KIT.pixels(small);
    let seg, modelNote = '';
    if (!useModel) {
      modelNote = 'Data Saver is on. Used the basic reader.';
    } else {
      try { seg = await KIT.segment(small, tell); }
      catch { modelNote = 'Model unavailable. Used the basic reader.'; }
    }
    if (stopped()) return null;
    let got = R.read(px, { seg }); if (stopped()) return null;
    let words = (src.words || []).map(w => ({ ...w, x0: w.x0 * k, x1: w.x1 * k, y0: w.y0 * k, y1: w.y1 * k })), blind = false;
    if (got.walls.length && !words.some(w => R.parseMeasure(w.text))) { tell('Reading the measurements', 0.4); try { words = await KIT.words(sharp, { ink: got.ink, w: small.width, h: small.height }, { stopped, onStep: v => tell('Reading the measurements', 0.4 + v * 0.55) }); } catch (e) { blind = true; } } if (stopped()) return null;
    if (R.sideView(words)) throw new Error('side view');
    if (got.style === 'solid' && words.length) { tell('Checking the walls against the lettering', 0.96); await paint(); const g2 = R.read(px, { words, seg }); if (g2.walls.length) got = g2; }
    const sc = R.findScale({ ...got, width: small.width, height: small.height, words, pagePxPerM: src.pagePxPerM && !flat.changed ? src.pagePxPerM * k : 0 });
    const all = { ...got, ppm: sc.ppm, width: small.width, height: small.height, words }, steps = R.stairs(all), fit = R.furnish({ ...all, stairs: steps });
    return { ...(src.sheet && !flat.changed ? { sheet: { id: src.sheet, k: small.width / src.canvas.width } } : {}), img: await blobOf(small), w: small.width, h: small.height, ppm: sc.ppm, scaleFrom: sc.from, reads: sc.reads, blind, modelNote, words: words.slice(0, 400).map(({ text, x0, y0, x1, y1 }) => ({ text: String(text).slice(0, 60), x0, y0, x1, y1 })), th: got.th, walls: fit.walls.map(w => ({ a: w.a.map(Math.round), b: w.b.map(Math.round), ops: w.ops })), stairs: steps.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, up: s.up, ...(s.dn ? { dn: true } : {}) })), items: fit.items };
  }
  const isPdf = f => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name || '');
  // opens the chosen files; a PDF with several pages asks which of them are floors
  async function sources(files, box, stopped) {
    const out = []; for (const f of files) {
      if (!isPdf(f)) { out.push({ canvas: await KIT.picture(f) }); continue; }
      const d = await KIT.pdf(f); let pick = [1]; if (stopped()) { d.close(); return []; } if (d.pages > 1) pick = await choose(d, box, stopped); for (const n of pick) { if (stopped()) break; out.push(await d.page(n)); } d.close();
    } return out;
  }
  async function choose(d, box, stopped) {
    const n = Math.min(d.pages, 12), more = d.pages > n ? ` Only the first ${n} of ${d.pages} pages are shown. For a later page, upload a picture of it.` : ''; box.innerHTML = `<div class="mb-card"><h2>${d.title || 'Which pages are floor plans?'}</h2><p class="sub">${d.sub || 'Pick one page for each floor, lowest floor first.'}${more}</p><div class="mb-pages"></div><div class="row"><button class="btn primary" type="button" data-ok disabled>${d.name ? 'Use these drawings' : 'Use these pages'}</button>${d.whole ? '<button class="btn" type="button" data-all>Use the whole picture</button>' : ''}</div></div>`; const g = box.querySelector('.mb-pages'), picked = (d.pre || []).slice(), ok = box.querySelector('[data-ok]'), noun = d.name || 'Page', all = box.querySelector('[data-all]'), mark = () => { [...g.children].forEach((q, j) => { const o = picked.indexOf(j + 1); q.setAttribute('aria-pressed', o >= 0); q.querySelector('span').textContent = `${noun} ${j + 1}` + (o >= 0 ? `: ${floorName(o)}` : ''); }); ok.disabled = !picked.length; };
    return new Promise(async done => {
      ok.onclick = () => done(picked.slice()); if (all) all.onclick = () => done('whole'); for (let i = 1; i <= n; i++) { const b = document.createElement('button'); b.type = 'button'; b.className = 'mb-page'; b.setAttribute('aria-pressed', 'false'); b.innerHTML = `<span>${noun} ${i}</span>`; g.appendChild(b); b.onclick = () => { const k = picked.indexOf(i); if (k < 0) picked.push(i); else picked.splice(k, 1); mark(); }; } mark();
      for (let i = 1; i <= n; i++) { if (stopped()) return done([]); try { const p = await d.page(i); g.children[i - 1].prepend(shrink(p.canvas, 260)); } catch (e) { } }
    });
  }
  const floorName = i => i ? `Floor ${i}` : 'Ground floor';
  const why = e => e && e.message === 'side view' ? 'This is a side view of the building (a section or elevation), so it shows heights and not rooms. A map needs a floor plan: the building seen from above. Upload the floor plan of the same building.' : /type/.test(e && e.message) ? 'That file could not be opened as a picture. Use a photo, a PNG or JPG image, or a PDF.' : e && e.message === 'offline' ? 'The PDF reader has not been saved on this device yet. Connect to the internet once, or upload a picture of the page instead.' : /password/i.test((e && e.name) || '') ? 'That PDF is locked with a password. Save an unlocked copy and try again.' : 'That file could not be read. Try a photo or a screenshot of the drawing.';
  // runs the whole upload in "box" and hands back the floors
  async function upload(files, box) {
    const me = ++job, stopped = () => me !== job, tell = (t, v) => { if (stopped()) return; const p = box.querySelector('.mb-prog'); if (!p) box.innerHTML = `<div class="mb-card mb-prog"><p role="status"></p><div class="kprog"><div style="width:0%"></div></div></div>`; box.querySelector('.mb-prog p').textContent = t; box.querySelector('.mb-prog .kprog div').style.width = Math.round(v * 100) + '%'; };
    tell('Opening the drawing', 0.02); const S = [], F = []; for (const s of await sources(files, box, stopped)) { if (stopped()) return null; box.innerHTML = ''; S.push(...await split(s, box, tell, stopped)); } if (stopped()) return null;
    const useModel = !S.length || !navigator.connection?.saveData || confirm('Use the floor plan model? The first download is about 50 MB.');
    for (const [i, s] of S.entries()) { box.innerHTML = ''; const f = await readFloor(s, (t, v) => tell(S.length > 1 ? `Drawing ${i + 1} of ${S.length}: ${t.toLowerCase()}` : t, (i + v) / S.length), stopped, useModel); if (!f) return null; F.push(f); } return stopped() ? null : F;
  }

  // ---------- list of maps ----------
  const TOUCH = () => window.matchMedia('(pointer: coarse)').matches;
  const picker = (id, multi = true) => `<label class="btn primary mb-file"><input type="file" id="${id}" accept="image/*,application/pdf,.pdf"${multi ? ' multiple' : ''}>Choose a drawing</label>${TOUCH() ? `<label class="btn mb-file"><input type="file" id="${id}-cam" accept="image/*" capture="environment">Take a photo</label>` : ''}`;
  const onFiles = (box, id, f) => { for (const i of [id, id + '-cam']) { const el = box.querySelector('#' + i); if (el) el.onchange = () => { const L = [...el.files]; el.value = ''; if (L.length) f(L); }; } };
  async function listView() {
    job++; host.innerHTML = `<div class="mb"><div class="ptop"><h1 class="ptitle">Build a map</h1></div>
      <p class="sub">Upload a blueprint or a hand sketch of any building and walk around it in 3D. Measurements written on the drawing set the size by themselves.</p>
      <div class="mb-drop mb-card"><div class="row">${picker('mbf')}</div><p class="fine">Photo, image or PDF. For several floors, choose one drawing for each, lowest floor first. Drawings stay on this device and are never sent anywhere.</p></div>
      <div class="mb-work" aria-live="polite"></div><h2 class="mb-h" hidden>My maps</h2><ul class="mb-list"></ul></div>`;
    const work = host.querySelector('.mb-work'), drop = host.querySelector('.mb-drop'); KIT.keep();
    const go = async files => { drop.hidden = true; try { const F = await upload(files, work); if (!F) return; if (!F.length) { drop.hidden = false; work.innerHTML = ''; return; } const m = { v: 1, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: (files[0].name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 60).trim() || 'My map', made: Date.now(), wallH: 2.4, floors: F, around: {} }; G.shareScale(m); m.floors.forEach((f, i) => G.unseal(f, i > 0)); await put(m); KIT.closeReader(); location.hash = '#/map/' + m.id; } catch (e) { console.warn(e); drop.hidden = false; work.innerHTML = `<p class="mb-err" role="alert">${esc(why(e))}</p>`; } };
    onFiles(host, 'mbf', go); for (const t of ['dragover', 'dragleave', 'drop']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.toggle('over', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files.length) go([...e.dataTransfer.files]); });
    const L = await all(), ul = host && host.querySelector('.mb-list'); if (!ul || !host.contains(drop)) return; for (const m of L) for (const s in m.around || {}) ready(m.around[s].photo); host.querySelector('.mb-h').hidden = !L.length;
    ul.innerHTML = L.map(m => `<li class="mb-card" data-id="${m.id}"><img alt="" src="${url(m.floors[0].img)}"><div><b>${esc(m.name)}</b><span>${m.floors.length > 1 ? m.floors.length + ' floors' : '1 floor'}, ${size(m.floors[0])}</span><div class="row"><button class="btn small primary" type="button" data-play>Play</button><a class="btn small" href="#/map/${m.id}">Edit</a><button class="btn small" type="button" data-del>Delete</button></div></div></li>`).join('');
    ul.querySelectorAll('li').forEach(li => { const m = L.find(q => q.id === li.dataset.id); li.querySelector('[data-play]').onclick = e => play(m, e.currentTarget); const d = li.querySelector('[data-del]'); d.onclick = async () => { if (d.dataset.arm) { await del(m.id); li.remove(); host.querySelector('.mb-h').hidden = !ul.children.length; } else { d.dataset.arm = '1'; d.textContent = 'Tap again to delete'; setTimeout(() => { delete d.dataset.arm; d.textContent = 'Delete'; }, 3500); } }; });
  }
  const ext = f => { if (!f.walls.length) return null; const X = f.walls.flatMap(w => [w.a[0], w.b[0]]), Y = f.walls.flatMap(w => [w.a[1], w.b[1]]); return [(Math.max(...X) - Math.min(...X)) / f.ppm, (Math.max(...Y) - Math.min(...Y)) / f.ppm]; };
  const size = f => { const e = ext(f); return e ? `${e[0].toFixed(1)} × ${e[1].toFixed(1)} m` : 'no walls yet'; };

  // ---------- play ----------
  const pics = new WeakMap(); // photo blob -> decoded picture, ready before Play is pressed
  const ready = async b => { if (b && !pics.has(b)) try { pics.set(b, await KIT.picture(b)); } catch (e) { } };
  function play(m, btn) {
    if (!m.floors.some(f => f.walls.length)) return false; if (!window.CQB3D || !window.CQB3D.supported()) { alert('This browser cannot show 3D. Try Chrome, Edge, Safari or Firefox.'); return false; }
    const photos = {}; for (const s in m.around || {}) if (m.around[s] && m.around[s].photo && pics.has(m.around[s].photo)) photos[s] = pics.get(m.around[s].photo); window.MapPlay.start(m, { photos, onExit: () => { if (btn && btn.isConnected) btn.focus(); } }); return true;
  }

  // ---------- check and fix ----------
  const TOOLS = [['move', 'Select', 'V'], ['wall', 'Wall', 'W'], ['d', 'Door', 'D'], ['w', 'Window', 'N'], ['g', 'Opening', 'O'], ['stairs', 'Stairs', 'S'], ['item', 'Furniture', 'F']], KN = { d: 'Door', w: 'Window', g: 'Opening' }, FN = { bed: 'Bed', sofa: 'Sofa', table: 'Table', cupboard: 'Cupboard', worktop: 'Worktop', bath: 'Bath', toilet: 'Toilet', basin: 'Basin', box: 'Plain box' }, NEXT = { n: 'e', e: 's', s: 'w', w: 'n' }, SIDES = [['n', 'Top side'], ['e', 'Right side'], ['s', 'Bottom side'], ['w', 'Left side']], KINDS = [['', 'Nothing'], ['road', 'Road'], ['alley', 'Alley'], ['buildings', 'Buildings'], ['open', 'Open ground']];
  const HINT = { move: 'Tap a wall, door, window, staircase or piece of furniture to change it. Drag an empty spot to move the page.', wall: 'Drag to draw a wall.', d: 'Tap a wall to add a door.', w: 'Tap a wall to add a window.', g: 'Tap a wall to cut an open gap.', stairs: 'Drag a box where the stairs are, then set which way is up.', item: 'Drag a box where the furniture is, then choose what it is.', len: 'Drag along something you know the length of.' };
  async function editView(id) {
    const me = ++job, m = await get(id); if (me !== job) return; if (!m) { location.hash = '#/map'; return; } for (const s in m.around || {}) ready(m.around[s].photo); m.around = m.around || {}; for (const f of m.floors) f.items = f.items || [];
    const shots = new Map(), shot = f => { if (!shots.has(f)) shots.set(f, url(f.img)); return shots.get(f); };
    let fi = 0, tool = 'move', sel = null, undo = [], box = null, drag = null, cv; const F = () => m.floors[fi];
    host.innerHTML = `<div class="mb"><div class="ptop"><a class="back" href="#/map">My maps</a><h1 class="ptitle">Check the map</h1><button class="btn primary mb-play" type="button">Play</button></div>
      <div class="mb-ed"><div class="mb-main"><div class="mb-tabs"></div><div class="mb-tools" role="toolbar" aria-label="Tools">${TOOLS.map(([t, n, k]) => `<button class="vtb" type="button" data-t="${t}" title="${n} (${k})">${n}</button>`).join('')}<button class="vtb" type="button" data-undo title="Undo (Ctrl+Z)">Undo</button><button class="vtb" type="button" data-review aria-keyshortcuts="Q" title="Next doubtful item on this floor (Q)">Check doubtful (0)</button></div>
      <div class="mb-page-v"><svg class="mb-svg" role="group" aria-label="Drawing with the walls found on it"></svg><div class="mb-zoom"><button type="button" class="mp-b" data-z="1.35" aria-label="Zoom in">+</button><button type="button" class="mp-b" data-z="0.74" aria-label="Zoom out">−</button><button type="button" class="mp-b" data-z="0">Fit</button></div></div><p class="mb-hint" role="status"></p><div class="mb-sel"></div></div>
      <div class="mb-side"><section class="mb-card"><h2>Size</h2><p class="mb-scale"></p><div class="row"><button class="btn small" type="button" data-len>Correct the size</button></div><form class="mb-len" hidden><label>Length of that line <input name="v" autocomplete="off" placeholder="3.5 m or 11'6&quot;"></label><button class="btn small primary">Set</button></form></section>
      <section class="mb-card"><label class="mb-row">Name <input class="mb-name" maxlength="60" value="${esc(m.name)}"></label><label class="mb-row">Wall height <span><input class="mb-wh" type="number" inputmode="decimal" min="2.1" max="8" step="0.1" value="${m.wallH}"> m</span></label></section>
      <section class="mb-card"><h2>Read wrong?</h2><p class="sub">Correct the map here, then save a copy to send in. The file holds your drawing and your corrections. Nothing is sent by itself.</p><label class="mb-note">What was wrong?<textarea rows="2" maxlength="500">${esc(m.note || '')}</textarea></label><button class="btn small" type="button" data-copy>Save a copy to send</button></section>
      <section class="mb-card"><h2>Surroundings</h2><p class="sub">Add photos of the area for scenery outside: roads, alleys and nearby buildings to look at. Sides are as on the drawing.</p><div class="mb-around"></div></section></div></div></div>`;
    const $ = s => host.querySelector(s), svg = $('.mb-svg'), hint = t => { $('.mb-hint').textContent = t; };
    let st = 0; const save = () => { clearTimeout(st); st = setTimeout(async () => { await put(m); if (full && $('.mb-hint')) hint('This device is out of storage. The map will be lost when you close the app; delete a map to make room.'); }, 300); };
    const snap = () => { const f = F(); undo.push(JSON.stringify({ fi, walls: f.walls, stairs: f.stairs, items: f.items, scales: m.floors.map(q => [q.ppm, q.scaleFrom]) })); if (undo.length > 60) undo.shift(); };
    const back = () => { const u = undo.pop(); if (!u) return; const q = JSON.parse(u); if (!m.floors[q.fi]) return; fi = q.fi; Object.assign(F(), { walls: q.walls, stairs: q.stairs, items: q.items }); q.scales.forEach(([ppm, scaleFrom], i) => Object.assign(m.floors[i], { ppm, scaleFrom })); sel = null; draw(); save(); };
    const dir = w => { const L = hyp(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1; return [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L, L]; }, along = (w, p) => { const [x, y] = dir(w); return (p[0] - w.a[0]) * x + (p[1] - w.a[1]) * y; }, away = (w, p) => { const [x, y, L] = dir(w), t = clamp(along(w, p), 0, L); return hyp(p[0] - w.a[0] - x * t, p[1] - w.a[1] - y * t); };
    const px = () => (cv ? cv.w : 1) / (svg.clientWidth || 600); // drawing pixels per screen pixel
    // The drawing as the reader saw it, with the map as corrected: what is needed to teach it. Surroundings photos stay here.
    const inText = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
    async function sendCopy() {
      const floors = [];
      for (const f of m.floors) floors.push({ img: await inText(f.img), w: f.w, h: f.h, ppm: f.ppm, th: f.th, walls: f.walls.map(w => ({ a: w.a, b: w.b, ops: (w.ops || []).map(({ k, s, e, side, hinge, pair }) => ({ k, s, e, side, hinge, pair })) })), stairs: (f.stairs || []).map(({ x, y, w, h, up, dn }) => ({ x, y, w, h, up, dn })), items: (f.items || []).map(({ kind, x, y, w, h, face }) => ({ kind, x, y, w, h, face })), words: f.words || [] });
      const file = new File([JSON.stringify({ app: 'cqb-map', v: 1, name: m.name, note: m.note || '', saved: Date.now(), wallH: m.wallH, floors })], (m.name.replace(/[^\w -]+/g, '').trim() || 'map') + '.cqbmap.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    $('.mb-note textarea').oninput = e => { m.note = e.target.value; save(); };
    $('[data-copy]').onclick = () => sendCopy().catch(() => hint('The copy could not be made on this device.'));
    const thick = f => f.th || 0.13 * f.ppm;
    function view() { svg.setAttribute('viewBox', `${cv.x} ${cv.y} ${cv.w} ${cv.h}`); }
    function fit() { const f = F(), W = svg.clientWidth || 600, H = svg.clientHeight || 420, k = Math.max(f.w / W, f.h / H) * 1.03; cv = { w: W * k, h: H * k, x: (f.w - W * k) / 2, y: (f.h - H * k) / 2 }; view(); draw(); }
    function zoom(k, cx, cy) { const f = F(), w = clamp(cv.w / k, f.w * 0.06, f.w * 2.5), q = w / cv.w; cv.x = cx - (cx - cv.x) * q; cv.y = cy - (cy - cv.y) * q; cv.w = w; cv.h *= q; view(); draw(); }
    const boxes = k => k === 'stair' ? F().stairs : F().items, boxy = k => k === 'stair' || k === 'item';
    const same = (s, k, i, j) => s && s.k === k && s.i === i && s.j === j;
    const selected = () => sel?.k === 'op' ? F().walls[sel.i].ops[sel.j] : sel?.k === 'item' ? F().items[sel.i] : null;
    function confirmSelection() {
      const q = selected();
      if (q) delete q.doubt;
    }
    function doubtful() {
      const list = [];
      F().walls.forEach((w, i) => w.ops.forEach((o, j) => {
        if (o.doubt) list.push({ k: 'op', i, j });
      }));
      F().items.forEach((o, i) => { if (o.doubt) list.push({ k: 'item', i }); });
      return list;
    }
    function nextDoubt() {
      const list = doubtful();
      if (!list.length || drag) return;
      const at = list.findIndex(q => same(sel, q.k, q.i, q.j));
      sel = list[(at + 1) % list.length];
      const q = selected();
      if (sel.k === 'op') {
        const w = F().walls[sel.i], [x, y] = dir(w), mid = (q.s + q.e) / 2;
        cv.x = w.a[0] + mid * x - cv.w / 2;
        cv.y = w.a[1] + mid * y - cv.h / 2;
      } else {
        cv.x = q.x + (q.w - cv.w) / 2;
        cv.y = q.y + (q.h - cv.h) / 2;
      }
      view();
      pick('move');
      svg.querySelector('g.on').focus({ preventScroll: true });
      svg.scrollIntoView({ block: 'nearest' });
    }
    $('[data-review]').onclick = nextDoubt;
    const outline = (x, y, w, h, pad, transform = '') =>
      `<rect class="mb-doubt" x="${x - pad}" y="${y - pad}" width="${w + pad * 2}" height="${h + pad * 2}" rx="${pad}" transform="${transform}"/>`;
    function draw() {
      const f = F(), u = px(), T = thick(f), pt = (w, d) => { const [x, y] = dir(w); return [w.a[0] + x * d, w.a[1] + y * d]; }, L = (a, b, c, x = '') => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" class="${c}" ${x}/>`; let o = `<image href="${shot(f)}" width="${f.w}" height="${f.h}"/>`;
      f.items.forEach((s, i) => { const on = same(sel, 'item', i), c = [s.x + s.w / 2, s.y + s.h / 2], d = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[s.face] || [0, 1], g = [c[0] + d[0] * s.w / 2, c[1] + d[1] * s.h / 2], k = Math.min(s.w, s.h) * 0.22; if (s.doubt) o += outline(s.x, s.y, s.w, s.h, 5 * u); o += `<g class="fu${on ? ' on' : ''}" tabindex="0" role="button" aria-pressed="${on}" data-k="item" data-i="${i}" aria-label="${FN[s.kind] || 'Furniture'}"><rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" stroke-width="${2 * u}"/><path d="M${g[0] - d[0] * k - d[1] * k} ${g[1] - d[1] * k - d[0] * k}L${g}L${g[0] - d[0] * k + d[1] * k} ${g[1] - d[1] * k + d[0] * k}" stroke-width="${2 * u}"/></g>`; });
      f.walls.forEach((w, i) => { const on = same(sel, 'wall', i), [, , len] = dir(w), m1 = len / f.ppm; o += `<g class="wl${on ? ' on' : ''}" tabindex="0" role="button" aria-pressed="${on}" data-k="wall" data-i="${i}" aria-label="Wall, ${m1.toFixed(1)} metres">${L(w.a, w.b, 'hit', `stroke-width="${Math.max(T, 22 * u)}"`)}${L(w.a, w.b, 'w', `stroke-width="${Math.max(T * 0.75, 3 * u)}"`)}</g>`; });
      f.walls.forEach((w, i) => w.ops.forEach((q, j) => { const on = same(sel, 'op', i, j), a = pt(w, q.s), b = pt(w, q.e), [x, y] = dir(w), g = q.e - q.s; let leaf = ''; if (q.k === 'd') { const s = q.side < 0 ? -1 : 1, one = (h, r) => { const c = h ? b : a, t = [c[0] - y * s * r, c[1] + x * s * r], z = h ? pt(w, q.e - r) : pt(w, q.s + r), sw = (h ? 1 : 0) ^ (s > 0 ? 1 : 0); return `<path class="lf" stroke-width="${2 * u}" d="M${c} L${t} A${r} ${r} 0 0 ${sw ? 0 : 1} ${z}"/>`; }; leaf = q.pair || g / f.ppm > 1.35 ? one(0, g / 2) + one(1, g / 2) : one(q.hinge ? 1 : 0, g); }
        if (q.doubt) {
          const h = Math.max(T, 6 * u);
          o += outline(0, -h / 2, g, h, 5 * u, `translate(${a}) rotate(${Math.atan2(y, x) * 180 / Math.PI})`);
        }
        o += `<g class="op ${q.k}${on ? ' on' : ''}" tabindex="0" role="button" aria-pressed="${on}" data-k="op" data-i="${i}" data-j="${j}" aria-label="${KN[q.k]}, ${(g / f.ppm).toFixed(2)} metres wide">${L(a, b, 'hit', `stroke-width="${Math.max(T, 26 * u)}"`)}${L(a, b, 'o', `stroke-width="${Math.max(T * 0.9, 5 * u)}"`)}${leaf}</g>`; }));
      f.stairs.forEach((s, i) => { const on = same(sel, 'stair', i), v = s.up === 'n' || s.up === 's', n = Math.max(3, Math.round((v ? s.h : s.w) / f.ppm / 0.28)); let q = ''; for (let k = 1; k < n; k++) q += v ? `M${s.x} ${s.y + s.h * k / n}h${s.w}` : `M${s.x + s.w * k / n} ${s.y}v${s.h}`; const c = [s.x + s.w / 2, s.y + s.h / 2], d = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[s.up], l = (v ? s.h : s.w) * 0.34, e = [c[0] + d[0] * l, c[1] + d[1] * l], hd = 9 * u; o += `<g class="st${on ? ' on' : ''}" tabindex="0" role="button" aria-pressed="${on}" data-k="stair" data-i="${i}" aria-label="Stairs"><rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" stroke-width="${2 * u}"/><path d="${q}" stroke-width="${1.4 * u}"/><path class="ar" stroke-width="${3 * u}" d="M${c[0] - d[0] * l} ${c[1] - d[1] * l}L${e} m${-d[0] * hd - d[1] * hd} ${-d[1] * hd - d[0] * hd}L${e} L${e[0] - d[0] * hd + d[1] * hd} ${e[1] - d[1] * hd + d[0] * hd}"/></g>`; });
      const H = (p, h) => `<circle class="hd" data-h="${h}" cx="${p[0]}" cy="${p[1]}" r="${8 * u}" stroke-width="${2.5 * u}"/><circle class="hh" data-h="${h}" cx="${p[0]}" cy="${p[1]}" r="${20 * u}"/>`; if (sel && tool === 'move') { if (sel.k === 'wall') { const w = f.walls[sel.i]; o += H(w.a, 'a') + H(w.b, 'b'); } if (sel.k === 'op') { const w = f.walls[sel.i], q = w.ops[sel.j]; o += H(pt(w, q.s), 's') + H(pt(w, q.e), 'e'); } if (boxy(sel.k)) { const s = boxes(sel.k)[sel.i]; o += H([s.x, s.y], 'tl') + H([s.x + s.w, s.y + s.h], 'br'); } }
      if (box) o += box.rect ? `<rect class="new" x="${Math.min(box.a[0], box.b[0])}" y="${Math.min(box.a[1], box.b[1])}" width="${Math.abs(box.a[0] - box.b[0])}" height="${Math.abs(box.a[1] - box.b[1])}" stroke-width="${2 * u}"/>` : L(box.a, box.b, box.len ? 'ln' : 'new', `stroke-width="${3 * u}"`);
      const ae = document.activeElement, had = ae && svg.contains(ae) ? [ae.dataset.k, ae.dataset.i, ae.dataset.j] : null; svg.innerHTML = o; if (had) { const q = [...svg.querySelectorAll('[data-k]')].find(n => n.dataset.k === had[0] && n.dataset.i === had[1] && n.dataset.j === had[2]); if (q) q.focus({ preventScroll: true }); }
      panel();
    }
    function panel() {
      const count = doubtful().length, button = $('[data-review]');
      button.textContent = `Check doubtful (${count})`;
      button.disabled = !count;
      const f = F(), e = ext(f), from = { read: `Read from ${f.reads > 1 ? f.reads + ' measurements' : 'the measurement'} on the drawing.`, doors: f.blind ? 'Estimated from the doors: the text reader has not been saved on this device yet. Connect to the internet once so it can read measurements.' : 'No measurements could be read, so this is an estimate from the doors.', user: 'Set by you.', floor: 'Matched to the other floor.', guess: 'A guess: there is nothing on the drawing to measure by.' }[f.scaleFrom];
      $('.mb-scale').innerHTML = e ? `<b>${e[0].toFixed(1)} × ${e[1].toFixed(1)} m</b> ${esc(from)}` : 'No walls yet.'; if (f.modelNote) $('.mb-scale').append(' ' + f.modelNote); $('.mb-tools').querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tool)); $('[data-undo]').disabled = !undo.length; $('.mb-play').disabled = !m.floors.some(q => q.walls.length); svg.dataset.tool = tool;
      const tabs = m.floors.map((_, i) => `<button class="vtb" type="button" data-f="${i}" aria-pressed="${i === fi}">${floorName(i)}</button>`).join('') + `<label class="vtb mb-file"><input type="file" id="mba" accept="image/*,application/pdf,.pdf">+ Add a floor</label>${m.floors.length > 1 ? `<button class="vtb" type="button" data-rmf>Remove this floor</button>` : ''}`, tb = $('.mb-tabs'); if (tb.dataset.v !== tabs) { tb.dataset.v = tabs; tb.innerHTML = tabs; tb.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { fi = +b.dataset.f; sel = null; fit(); }; }); const rm = tb.querySelector('[data-rmf]'); if (rm) rm.onclick = () => { if (!rm.dataset.arm) { rm.dataset.arm = 1; rm.textContent = 'Tap again to remove'; return; } m.floors.splice(fi, 1); fi = Math.min(fi, m.floors.length - 1); undo = []; sel = null; tb.dataset.v = ''; fit(); save(); }; tb.querySelector('#mba').onchange = ev => { const L = [...ev.target.files]; ev.target.value = ''; if (L.length) more(L); }; }
      const q = sel, B = (a, t) => `<button class="btn small" type="button" data-a="${a}">${t}</button>`; let o = ''; if (q) { if (q.k === 'op') { const p = f.walls[q.i].ops[q.j]; o = `<b>${KN[p.k]}</b>` + ['d', 'w', 'g'].filter(k => k !== p.k).map(k => B('k' + k, `Make it ${k === 'g' ? 'an opening' : 'a ' + KN[k].toLowerCase()}`)).join('') + (p.k === 'd' ? B('hinge', 'Swap hinge') + B('side', 'Swing other way') : ''); } if (q.k === 'wall') o = '<b>Wall</b>'; if (q.k === 'stair') { o = `<b>${f.stairs[q.i].dn ? 'Stairs down' : 'Stairs'}</b>` + B('turn', 'Turn: which way is up'); if (fi === m.floors.length - 1) o += '<span>Add the floor above to use these stairs.</span>'; } if (q.k === 'item') { const p = f.items[q.i]; o = `<b>${FN[p.kind] || 'Furniture'}</b>` + Object.keys(FN).filter(k => k !== p.kind).map(k => B('=' + k, FN[k])).join('') + B('turn', 'Turn'); } if (selected()?.doubt) o = B('confirm', 'Looks right') + o; o += B('del', 'Delete'); if (q.k === 'item' && f.items.length > 1) o += B('clear', `Delete all furniture (${f.items.length})`); } const s = $('.mb-sel'); if (s.dataset.v !== o) { s.dataset.v = o; s.innerHTML = o; s.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => act(b.dataset.a); }); }
    }
    function act(a) {
      if (!sel) return; const f = F(); snap(); confirmSelection(); if (sel.k === 'op') { const w = f.walls[sel.i], q = w.ops[sel.j]; if (a[0] === 'k') { q.k = a[1]; if (q.k === 'd' && q.side === undefined) { q.hinge = 0; q.side = 1; } } if (a === 'hinge') q.hinge = q.hinge ? 0 : 1; if (a === 'side') q.side = q.side < 0 ? 1 : -1; if (a === 'del') { w.ops.splice(sel.j, 1); sel = null; } } else if (sel.k === 'wall' && a === 'del') { f.walls.splice(sel.i, 1); sel = null; } else if (sel.k === 'stair') { const s = f.stairs[sel.i]; if (a === 'turn') { s.up = NEXT[s.up]; delete s.dn; } if (a === 'del') { f.stairs.splice(sel.i, 1); sel = null; } } else if (sel.k === 'item') { const s = f.items[sel.i]; if (a === 'turn') s.face = NEXT[s.face] || 's'; if (a[0] === '=') s.kind = a.slice(1); if (a === 'del') { f.items.splice(sel.i, 1); sel = null; } if (a === 'clear') { f.items = []; sel = null; hint('Furniture deleted. Undo brings it back.'); } } draw(); save();
    }
    async function more(files) { const w = document.createElement('div'); w.className = 'mb-work'; $('.mb-tabs').after(w); try { const L = await upload(files, w); if (!L || !host.contains(w)) return; for (const f of L) m.floors.push(f); G.shareScale(m); m.floors.slice(-L.length).forEach(f => G.unseal(f, m.floors.indexOf(f) > 0)); fi = m.floors.length - 1; sel = null; undo = []; fit(); hint(m.floors.some(f => f.stairs.length) ? HINT.move : 'Floor added. Go to the floor below and mark where the stairs are, so you can walk up.'); save(); KIT.closeReader(); } catch (e) { hint(why(e)); } w.remove(); }

    // pointer work on the drawing
    const at = e => { const r = svg.getBoundingClientRect(); return [cv.x + (e.clientX - r.left) / r.width * cv.w, cv.y + (e.clientY - r.top) / r.height * cv.h]; }, ptr = new Map(); let pinch = 0;
    const catchPt = (p, skip, from) => { const f = F(), r = 13 * px(); let b = null, d = r; for (const w of f.walls) if (w !== skip) for (const e of [w.a, w.b]) { const q = hyp(e[0] - p[0], e[1] - p[1]); if (q < d) { d = q; b = e.slice(); } } if (b) return b; const o = p.slice(); if (from) { if (Math.abs(p[0] - from[0]) < Math.abs(p[1] - from[1]) * 0.12) o[0] = from[0]; else if (Math.abs(p[1] - from[1]) < Math.abs(p[0] - from[0]) * 0.12) o[1] = from[1]; } d = r; for (const w of f.walls) if (w !== skip && away(w, o) < d) { const [x, y] = dir(w), t = along(w, o); if (from && Math.abs(x * (o[1] - from[1]) - y * (o[0] - from[0])) < 1e-6) continue; d = away(w, o); b = [w.a[0] + x * t, w.a[1] + y * t]; } if (b && from && (o[0] === from[0] || o[1] === from[1])) { if (o[0] === from[0]) b[0] = o[0]; else b[1] = o[1]; } return b || o; };
    const wallAt = (p, r) => { let b = -1, d = r; F().walls.forEach((w, i) => { const q = away(w, p); if (q < d) { d = q; b = i; } }); return b; };
    svg.addEventListener('pointerdown', e => {
      if (e.button) return; e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch (er) { } const p = at(e); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 2) { if (drag && drag.undo) back(); drag = null; box = null; const [a, b] = [...ptr.values()]; pinch = hyp(a[0] - b[0], a[1] - b[1]); draw(); return; } if (ptr.size > 2) return;
      const f = F(), h = e.target.dataset && e.target.dataset.h, g = e.target.closest('[data-k]'); if (tool === 'move') {
        if (h && sel) { snap(); drag = { t: 'h', h, p, undo: true, base: JSON.parse(JSON.stringify(boxy(sel.k) ? boxes(sel.k)[sel.i] : f.walls[sel.i])) }; return; }
        if (g) { const k = g.dataset.k, s = { k, i: +g.dataset.i, j: g.dataset.j === undefined ? undefined : +g.dataset.j }, was = same(sel, s.k, s.i, s.j); sel = s; drag = { t: 'item', p, from: [e.clientX, e.clientY], was, base: JSON.parse(JSON.stringify(f.walls)), sb: boxy(k) ? { ...boxes(k)[s.i] } : null }; draw(); return; } drag = { t: 'pan', from: [e.clientX, e.clientY], v: { ...cv } }; return; }
      if (tool === 'wall') { const a = catchPt(p); box = { a, b: a }; drag = { t: 'new' }; } else if (tool === 'stairs' || tool === 'item') { box = { a: p, b: p, rect: true }; drag = { t: 'new' }; } else if (tool === 'len') { box = { a: p, b: p, len: true }; drag = { t: 'new' }; } else { drag = { t: 'tap', p }; }
    });
    svg.addEventListener('pointermove', e => {
      if (!ptr.has(e.pointerId)) return; const old = ptr.get(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); const f = F(); if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = hyp(a[0] - b[0], a[1] - b[1]), r = svg.getBoundingClientRect(), k = cv.w / r.width; cv.x -= (e.clientX - old[0]) * k / 2; cv.y -= (e.clientY - old[1]) * k / 2; const cx = cv.x + ((a[0] + b[0]) / 2 - r.left) * k, cy = cv.y + ((a[1] + b[1]) / 2 - r.top) * k; if (pinch) zoom(d / pinch, cx, cy); pinch = d; return; } if (!drag) return; const p = at(e);
      if (drag.t === 'pan') { const k = drag.v.w / svg.clientWidth; cv.x = drag.v.x - (e.clientX - drag.from[0]) * k; cv.y = drag.v.y - (e.clientY - drag.from[1]) * k; drag.moved = drag.moved || hyp(e.clientX - drag.from[0], e.clientY - drag.from[1]) > 5; view(); return; }
      if (drag.t === 'new') { if (box.rect) box.b = p; else if (box.len) { box.b = p.slice(); if (Math.abs(p[0] - box.a[0]) < Math.abs(p[1] - box.a[1]) * 0.08) box.b[0] = box.a[0]; else if (Math.abs(p[1] - box.a[1]) < Math.abs(p[0] - box.a[0]) * 0.08) box.b[1] = box.a[1]; } else box.b = catchPt(p, null, box.a); draw(); return; }
      if (drag.t === 'h') { if (sel.k === 'op') { const w = f.walls[sel.i], q = w.ops[sel.j], b = drag.base.ops[sel.j], L = dir(w)[2], t = along(w, p), mn = f.ppm * 0.3, o = w.ops.filter(z => z !== q), lo = Math.max(0, ...o.filter(z => z.e <= b.s + 1).map(z => z.e)), hi = Math.min(L, ...o.filter(z => z.s >= b.e - 1).map(z => z.s)); if (drag.h === 's') q.s = clamp(t, lo, q.e - mn); else q.e = clamp(t, q.s + mn, hi); } else if (sel.k === 'wall') { const w = f.walls[sel.i], o = drag.h === 'a' ? 'b' : 'a', keep = drag.base.ops.map(z => ({ ...z })), [x, y] = dir(drag.base); w[drag.h] = catchPt(p, w, w[o]); const [, , L] = dir(w), sh = drag.h === 'a' ? (drag.base.a[0] - w.a[0]) * x + (drag.base.a[1] - w.a[1]) * y : 0; w.ops = keep.map(z => ({ ...z, s: Math.max(0, z.s + sh), e: Math.min(L, z.e + sh) })).filter(z => z.e - z.s > f.ppm * 0.25); } else { const s = boxes(sel.k)[sel.i], b = drag.base, mn = f.ppm * (sel.k === 'stair' ? 0.6 : 0.25); if (drag.h === 'tl') { const X = Math.min(p[0], b.x + b.w - mn), Y = Math.min(p[1], b.y + b.h - mn); Object.assign(s, { x: X, y: Y, w: b.x + b.w - X, h: b.y + b.h - Y }); } else Object.assign(s, { w: Math.max(mn, p[0] - b.x), h: Math.max(mn, p[1] - b.y) }); } draw(); return; }
      if (drag.t === 'item') { if (!drag.go) { if (hyp(e.clientX - drag.from[0], e.clientY - drag.from[1]) < 6) return; if (!drag.was && e.pointerType !== 'mouse' && sel.k === 'wall') { /* first touch on a wall only selects it; the page moves */ drag = { t: 'pan', from: drag.from, v: { ...cv }, moved: true }; return; } snap(); drag.go = drag.undo = true; }
        const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (boxy(sel.k)) Object.assign(boxes(sel.k)[sel.i], { x: drag.sb.x + dx, y: drag.sb.y + dy }); else if (sel.k === 'op') { const w = f.walls[sel.i], b = drag.base[sel.i].ops[sel.j], q = w.ops[sel.j], [x, y, L] = dir(w), g = b.e - b.s, o = w.ops.filter(z => z !== q), lo = Math.max(0, ...o.filter(z => z.e <= b.s + 1).map(z => z.e)), hi = Math.min(L, ...o.filter(z => z.s >= b.e - 1).map(z => z.s)); q.s = clamp(b.s + dx * x + dy * y, lo, Math.max(lo, hi - g)); q.e = q.s + g; }
        else { const b = drag.base[sel.i], [x, y] = dir(b), k = -dx * y + dy * x, mv = [-y * k, x * k], tol = Math.max(thick(f), f.ppm * 0.12); f.walls.forEach((w, i) => { const o = drag.base[i]; for (const z of ['a', 'b']) w[z] = i === sel.i || (Math.abs(dir(o)[0] * x + dir(o)[1] * y) < 0.9 && away(b, o[z]) < tol) ? [o[z][0] + mv[0], o[z][1] + mv[1]] : o[z].slice(); if (i !== sel.i) { const [ox, oy] = dir(o), sh = (o.a[0] - w.a[0]) * ox + (o.a[1] - w.a[1]) * oy, L = dir(w)[2]; w.ops = o.ops.map(z => ({ ...z, s: Math.max(0, z.s + sh), e: Math.min(L, z.e + sh) })).filter(z => z.e > z.s); } }); } draw(); }
    });
    const end = e => {
      if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size) { drag = null; return; } pinch = 0; const d = drag, f = F(); drag = null; if (!d) return; if (e.type === 'pointercancel') { if (d.undo) back(); box = null; draw(); return; }
      if (d.t === 'pan' && !d.moved && sel) { sel = null; draw(); } if (d.undo) {
        const q = selected();
        if (q?.doubt) {
          const before = sel.k === 'item' ? (d.sb || d.base) : (d.t === 'h' ? d.base : d.base[sel.i]).ops[sel.j];
          const fields = sel.k === 'item' ? ['x', 'y', 'w', 'h'] : ['s', 'e'];
          if (fields.some(k => before[k] !== q[k])) { confirmSelection(); draw(); }
        }
        save();
      }
      if (d.t === 'new') { const b = box, L = hyp(b.a[0] - b.b[0], b.a[1] - b.b[1]); box = null; if (b.len) { if (L > 10 * px()) { box = b; const q = $('.mb-len'); q.hidden = false; q.v.value = ''; q.v.focus(); hint('Now type its real length.'); } draw(); return; } if (b.rect && tool === 'item') { const w = Math.abs(b.a[0] - b.b[0]), h = Math.abs(b.a[1] - b.b[1]), lo = Math.min(w, h) / f.ppm, hi = Math.max(w, h) / f.ppm; if (lo > 0.2) { snap(); f.items.push({ x: Math.min(b.a[0], b.b[0]), y: Math.min(b.a[1], b.b[1]), w, h, kind: hi > 1.7 && lo > 0.8 ? 'bed' : hi < 0.8 ? 'box' : 'table', face: w > h ? 'e' : 's' }); sel = { k: 'item', i: f.items.length - 1 }; pick('move'); save(); } else hint('Drag a bigger box for the furniture.'); } else if (b.rect) { const w = Math.abs(b.a[0] - b.b[0]), h = Math.abs(b.a[1] - b.b[1]); if (w > f.ppm * 0.5 && h > f.ppm * 0.5) { snap(); f.stairs.push({ x: Math.min(b.a[0], b.b[0]), y: Math.min(b.a[1], b.b[1]), w, h, up: w > h ? 'e' : 'n' }); sel = { k: 'stair', i: f.stairs.length - 1 }; pick('move'); save(); } else hint('Drag a bigger box for the stairs.'); } else if (L > f.ppm * 0.2) { snap(); f.walls.push({ a: b.a, b: b.b, ops: [] }); save(); } draw(); }
      if (d.t === 'tap') { const p = at(e), i = wallAt(p, Math.max(thick(f), 24 * px())); if (i < 0) { hint('That is not on a wall. ' + HINT[tool]); return; } const w = f.walls[i], L = dir(w)[2], t = along(w, p), j = w.ops.findIndex(o => t > o.s && t < o.e); snap(); if (j >= 0) { if (w.ops[j].k !== tool) delete w.ops[j].doubt; w.ops[j].k = tool; if (tool === 'd' && w.ops[j].side === undefined) { w.ops[j].hinge = 0; w.ops[j].side = 1; } sel = { k: 'op', i, j }; } else { const g = Math.min(L, { d: 0.9, w: 1.2, g: 1.1 }[tool] * f.ppm), lo = Math.max(0, ...w.ops.filter(o => o.e <= t).map(o => o.e)), hi = Math.min(L, ...w.ops.filter(o => o.s >= t).map(o => o.s)), s = clamp(t - g / 2, lo, Math.max(lo, hi - g)), n = { s, e: Math.min(hi, s + g), k: tool, hinge: 0, side: 1 }; if (n.e - n.s < f.ppm * 0.3) { undo.pop(); hint('There is no room on the wall here.'); return; } w.ops.push(n); w.ops.sort((a, b) => a.s - b.s); sel = { k: 'op', i, j: w.ops.indexOf(n) }; } draw(); save(); }
    }; svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoom(e.deltaY < 0 ? 1.15 : 0.87, p[0], p[1]); }, { passive: false });
    svg.addEventListener('keydown', e => { const g = e.target.closest('[data-k]'); if (!g) return; const s = { k: g.dataset.k, i: +g.dataset.i, j: g.dataset.j === undefined ? undefined : +g.dataset.j }, f = F(); if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = same(sel, s.k, s.i, s.j) ? null : s; draw(); } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); sel = s; act('del'); } const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); snap(); sel = s; const k = f.ppm * (e.shiftKey ? 0.5 : 0.1); if (s.k === 'op') { const w = f.walls[s.i], q = w.ops[s.j], [x, y, L] = dir(w), t = clamp((d[0] * x + d[1] * y) * k, -q.s, L - q.e); if (t) confirmSelection(); q.s += t; q.e += t; } else if (boxy(s.k)) { const q = boxes(s.k)[s.i]; confirmSelection(); q.x += d[0] * k; q.y += d[1] * k; } else for (const z of ['a', 'b']) { f.walls[s.i][z][0] += d[0] * k; f.walls[s.i][z][1] += d[1] * k; } draw(); save(); } });
    function pick(t) { tool = t; box = null; if (t !== 'move') sel = null; if (t !== 'len') $('.mb-len').hidden = true; hint(HINT[t]); draw(); }
    $('.mb-tools').querySelectorAll('[data-t]').forEach(b => { b.onclick = () => pick(b.dataset.t); }); $('[data-undo]').onclick = back; $('[data-len]').onclick = () => { pick('len'); svg.scrollIntoView({ block: 'nearest' }); };
    $('.mb-len').onsubmit = e => { e.preventDefault(); const t = e.target.v.value.trim(), q = R.parseMeasure(t) || (/^\d+([.,]\d+)?$/.test(t) ? { m: [parseFloat(t.replace(',', '.'))] } : null), v = q && (q.m ? q.m[0] : q.n && (q.n[0] >= 300 ? q.n[0] / 1000 : q.n[0])); if (!v || !box) { hint(`That length was not understood. Try 3.5 m, 350 cm or 11'6".`); return; } snap(); const f = F(), was = f.ppm; f.ppm = hyp(box.a[0] - box.b[0], box.a[1] - box.b[1]) / v; f.scaleFrom = 'user'; G.shareScale(m, { floor: f, was }); pick('move'); hint('Size corrected.'); save(); };
    host.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => +b.dataset.z ? zoom(+b.dataset.z, cv.x + cv.w / 2, cv.y + cv.h / 2) : fit(); });
    $('.mb-name').oninput = e => { m.name = e.target.value.trim() || 'My map'; save(); }; $('.mb-wh').onchange = e => { m.wallH = clamp(parseFloat(e.target.value) || 2.4, 2.1, 8); e.target.value = m.wallH; save(); }; $('.mb-play').onclick = e => play(m, e.currentTarget);
    const kd = e => { if (document.body.classList.contains('playing') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key.toLowerCase() === 'q') { nextDoubt(); return; } const t = TOOLS.find(q => q[2] === e.key.toUpperCase()); if (t) pick(t[0]); if (e.key === 'Escape') pick('move'); if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !e.defaultPrevented) act('del'); }; window.addEventListener('keydown', kd);
    // surroundings
    function around() {
      const g = $('.mb-around'); g.innerHTML = SIDES.map(([s, n]) => { const A = m.around[s] || {}; return `<div class="mb-as" data-s="${s}"><b>${n}</b>${A.photo ? `<img alt="Photo for the ${n.toLowerCase()}" src="${url(A.photo)}">` : ''}<label class="btn small mb-file"><input type="file" accept="image/*">${A.photo ? 'Change photo' : 'Add a photo'}</label><select aria-label="What is on the ${n.toLowerCase()}">${KINDS.map(([v, t]) => `<option value="${v}"${(A.kind || '') === v ? ' selected' : ''}>${t}</option>`).join('')}</select>${A.photo ? '<button class="btn small" type="button">Remove photo</button>' : ''}</div>`; }).join('');
      g.querySelectorAll('.mb-as').forEach(d => { const s = d.dataset.s; d.querySelector('input').onchange = async e => { const file = e.target.files[0]; if (!file) return; try { const c = shrink(await KIT.picture(file), 1100), q = window.MapScene.look(KIT.pixels(c)), b = await blobOf(c); if (!host.contains(d)) return; m.around[s] = { kind: q.kind, photo: b, look: q }; pics.set(b, c); around(); save(); hint(`That looks like ${{ road: 'a road', alley: 'an alley', buildings: 'buildings', open: 'open ground' }[q.kind]}. You can change it in the list.`); } catch (er) { hint(why(er)); } }; d.querySelector('select').onchange = e => { const v = e.target.value; m.around[s] = { ...(m.around[s] || {}), kind: v }; if (!v && !m.around[s].photo) delete m.around[s]; save(); }; const rm = d.querySelector('button'); if (rm) rm.onclick = () => { const k = m.around[s].kind; m.around[s] = { kind: k }; around(); save(); }; });
    }
    const ro = new ResizeObserver(() => { if (cv && svg.clientWidth && Math.abs(cv.w / cv.h - svg.clientWidth / svg.clientHeight) > 0.01) fit(); }); ro.observe(svg); leaveView = () => { ro.disconnect(); window.removeEventListener('keydown', kd); if (st) { clearTimeout(st); put(m); } };
    around(); fit(); hint(F().walls.length ? 'Red lines are walls, green are doors, blue are windows and brown is furniture. Fix anything that is wrong, then press Play.' : 'No walls were found in this picture. Draw them with the Wall tool, or go back and try a bigger, sharper picture. Very small or crowded drawings cannot be read.');
  }

  function view(el, id) { host = el; return id ? editView(id) : listView(); }
  function close() { job++; if (leaveView) { leaveView(); leaveView = null; } if (window.MapPlay) window.MapPlay.stop(); if (KIT) KIT.closeReader(); for (const u of urls) URL.revokeObjectURL(u); urls = []; host = null; }
  window.MapUI = { view, close };
})();
