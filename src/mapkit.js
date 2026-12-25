// Opens drawings (pictures and PDFs) and reads the lettering on them. The PDF and text readers are large, so they are
// separate files in mk/, fetched from this site the first time they are needed and then kept for offline use.
(function () {
  const BASE = new URL('mk/', location.href).href, FILES = ['pdf.min.js', 'pdf.worker.min.js', 'tesseract.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'eng.traineddata.gz'];
  const loaded = {}; // file -> promise
  function script(f) { return loaded[f] || (loaded[f] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + f; s.onload = ok; s.onerror = () => { delete loaded[f]; s.remove(); no(new Error('offline')); }; document.head.appendChild(s); })); }
  // makes sure a reader file is really there before anything waits on it: a worker that can't fetch its parts never answers
  async function have(f, bytes = false) {
    let c = null; try { if ('caches' in window) c = await caches.open('cqb-mapkit-v1'); const hit = c && await c.match(BASE + f); if (hit) return bytes ? await hit.blob() : undefined; } catch (e) { c = null; }
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000); try { const r = await fetch(BASE + f, { signal: stop.signal }); if (!r.ok) throw 0; const b = await r.blob(); if (c) await c.put(BASE + f, new Response(b)).catch(() => { }); if (bytes) return b; } catch (e) { throw new Error('offline'); } finally { clearTimeout(t); }
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);

  // A short-lived worker releases the WASM heap before OCR starts. Load from
  // cached bytes even on the first visit, before a service worker controls us.
  function infer() {
    self.onmessage = async ({ data }) => {
      try {
        const { js, mjs, wasm, model, rgba, w, h, width, height } = data;
        importScripts(js);
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmPaths = { mjs, wasm };
        const session = await ort.InferenceSession.create(new Uint8Array(await model.arrayBuffer()), { executionProviders: ['wasm'] });
        const W = Math.ceil(w / 64) * 64, H = Math.ceil(h / 64) * 64, plane = W * H;
        const input = new Float32Array(3 * plane).fill(1);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) input[c * plane + y * W + x] = 2 * (rgba[i+c] / 255) - 1;
        }
        const result = await session.run({ image: new ort.Tensor('float32', input, [1,3,H,W]) });
        const scores = result.seg.data;
        function classes(start, end) {
          // A single channel is an independent binary logit.
          const small = new Uint8Array(w * h), full = new Uint8Array(width * height);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = y * W + x;
            if (end === start + 1) {
              small[y * w + x] = scores[start * plane + i] > 0;
              continue;
            }
            let best = start;
            for (let c = start + 1; c < end; c++) if (scores[c * plane + i] > scores[best * plane + i]) best = c;
            small[y * w + x] = best - start;
          }
          for (let y = 0; y < height; y++) {
            const row = Math.floor((y + 0.5) * h / height) * w;
            for (let x = 0; x < width; x++) full[y * width + x] = small[row + Math.floor((x + 0.5) * w / width)];
          }
          return full;
        }
        const room = classes(0,12), icon = classes(12,23);
        const seg = { room, icon }, buffers = [room.buffer, icon.buffer];
        if (result.seg.dims[1] === 24) {
          seg.stairs = classes(23,24);
          buffers.push(seg.stairs.buffer);
        }
        self.postMessage(seg, buffers);
      } catch (error) { self.postMessage({ error: String(error) }); }
    };
  }

  async function segment(source, tell) {
    tell('Loading the floor plan model', 0.22);
    // cubicasa_seg2 is the same model with a stairs output added. A phone that saved the earlier one and is offline
    // goes on using it (no stairs from it) until the new one has been fetched; then the old copy is dropped.
    const files = ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'];
    const [runtime, module, binary, model] = await Promise.all([...files.map(f => have(f, true)),
      have('cubicasa_seg2.onnx', true).then(m => { if ('caches' in window) caches.open('cqb-mapkit-v1').then(c => c.delete(BASE + 'cubicasa_seg.onnx')).catch(() => { }); return m; },
        async e => { const old = 'caches' in window && await (await caches.open('cqb-mapkit-v1')).match(BASE + 'cubicasa_seg.onnx'); if (!old) throw e; return old.blob(); })]);
    tell('Recognising rooms and openings', 0.3);
    const { width, height } = source, k = Math.min(1, 1024 / Math.max(width, height));
    const c = canvas(width * k, height * k);
    // Normalize reverse prints before downsampling so narrow white strokes
    // survive. Keep the original canvas for ink geometry, OCR and display.
    const image = pixels(source), d = image.data, hist = new Uint32Array(256);
    const luminance = i => Math.round(0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2]);
    for (let i = 0; i < d.length; i += 4) hist[luminance(i)]++;
    let paper = 0, remaining = width * height / 2;
    while (remaining > hist[paper]) remaining -= hist[paper++];
    if (paper < 128) {
      for (let i = 0; i < d.length; i += 4) {
        d[i] = d[i+1] = d[i+2] = Math.floor((255-luminance(i)) * 255 / (255-paper));
      }
      source = canvas(width, height);
      source.getContext('2d').putImageData(image, 0, 0);
    }
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    const rgba = pixels(c).data, urls = [];
    function url(blob, type = 'text/javascript') {
      const u = URL.createObjectURL(blob.slice(0, blob.size, type));
      urls.push(u);
      return u;
    }
    let worker, timer;
    try {
      worker = new Worker(url(new Blob(['(', infer.toString(), ')()'])));
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('model timeout')), 90000);
        worker.onerror = reject;
        worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
        worker.postMessage({ js: url(runtime), mjs: url(module), wasm: url(binary, 'application/wasm'),
          model, rgba, width, height, w: c.width, h: c.height }, [rgba.buffer]);
      });
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      urls.forEach(u => URL.revokeObjectURL(u));
    }
  }

  const MAXPX = 2800; // the sharpest copy kept while reading; bigger pictures are scaled down as they are opened
  async function picture(file) {
    let im; const url = URL.createObjectURL(file);
    try { im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('type')); i.src = url; }); const w = im.naturalWidth || 1200, h = im.naturalHeight || 900, k = Math.min(1, MAXPX / Math.max(w, h)), c = canvas(w * k, h * k), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return c; }
    finally { URL.revokeObjectURL(url); }
  }
  // one page of a PDF, with the words the file itself carries
  async function pdf(file) {
    await Promise.all(FILES.slice(0, 2).map(f => have(f))); await script('pdf.min.js'); const L = window.pdfjsLib; L.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js';
    const doc = await L.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    return { pages: doc.numPages, close: () => doc.destroy(), async page(n) {
      const p = await doc.getPage(n), v1 = p.getViewport({ scale: 1 }), k = Math.min(8, MAXPX / Math.max(v1.width, v1.height)), v = p.getViewport({ scale: k }), c = canvas(v.width, v.height), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: g, viewport: v }).promise;
      const words = []; for (const t of (await p.getTextContent()).items) { if (!t.str || !t.str.trim()) continue; const m = L.Util.transform(v.transform, t.transform), h = Math.hypot(m[2], m[3]) || 8, w = t.width * k, a = Math.atan2(m[1], m[0]), ux = Math.cos(a), uy = Math.sin(a), P = [[0, 0], [w, 0], [0, -h * 0.75], [w, -h * 0.75]].map(([x, y]) => [m[4] + ux * x - uy * y, m[5] + uy * x + ux * y]), X = P.map(q => q[0]), Y = P.map(q => q[1]); words.push({ text: t.str, x0: Math.min(...X), y0: Math.min(...Y), x1: Math.max(...X), y1: Math.max(...Y), vert: Math.abs(uy) > 0.7 }); }
      return { canvas: c, words: glue(words), pagePxPerM: k * 72 / 0.0254 };
    } };
  }
  // some PDFs store a number as separate pieces: put neighbours on one line back together
  function glue(W) {
    const o = []; for (const w of W) { const p = o[o.length - 1]; if (p && p.vert === w.vert) { const h = w.vert ? w.x1 - w.x0 : w.y1 - w.y0, same = w.vert ? Math.abs(p.x0 - w.x0) < h * 0.3 : Math.abs(p.y0 - w.y0) < h * 0.3, gap = w.vert ? Math.min(Math.abs(p.y0 - w.y1), Math.abs(w.y0 - p.y1)) : w.x0 - p.x1; if (same && gap > -h * 0.3 && gap < h * 0.55) { p.text += (gap > h * 0.18 ? ' ' : '') + w.text; p.x0 = Math.min(p.x0, w.x0); p.x1 = Math.max(p.x1, w.x1); p.y0 = Math.min(p.y0, w.y0); p.y1 = Math.max(p.y1, w.y1); continue; } } o.push({ ...w }); } return o;
  }

  // ---------- lettering in pictures ----------
  let reader = null;
  function getReader() {
    return reader || (reader = (async () => { await Promise.all(FILES.slice(2).map(f => have(f))); await script('tesseract.min.js'); const w = await window.Tesseract.createWorker('eng', 1, { workerPath: BASE + 'worker.min.js', corePath: BASE + 'tesseract-core-simd-lstm.wasm.js', langPath: BASE.replace(/\/$/, ''), cacheMethod: 'none', workerBlobURL: false }); await w.setParameters({ tessedit_pageseg_mode: '7', load_system_dawg: '0', load_freq_dawg: '0' }); return w; })().catch(e => { reader = null; throw e; }));
  }
  async function closeReader() { const r = reader; reader = null; if (r) try { (await r).terminate(); } catch (e) { } }
  // src: the sharp copy. small: its size when the walls were read, with the ink found there. Coordinates come back in the small size.
  async function words(src, small, { onStep, stopped } = {}) {
    const { ink, w: W, h: H } = small, { rows, lab } = window.MapRead.textLines(ink, W, H), k = src.width / W, out = []; if (!rows.length) return out;
    // rows most like measurements first: outside the plan's middle or with several marks; a crowded sheet is capped
    const list = rows.sort((a, b) => b.ids.size - a.ids.size).slice(0, 140), R = await getReader(), g0 = src.getContext('2d', { willReadFrequently: true });
    for (const [n, r] of list.entries()) {
      if (stopped && stopped()) break; if (onStep) onStep(n / list.length);
      const h = (r.vert ? r.x1 - r.x0 : r.y1 - r.y0) + 1, pad = Math.max(2, Math.round(h * 0.25)), x0 = Math.max(0, r.x0 - pad), y0 = Math.max(0, r.y0 - pad), x1 = Math.min(W - 1, r.x1 + pad), y1 = Math.min(H - 1, r.y1 + pad), sw = Math.max(1, Math.round((x1 - x0 + 1) * k)), sh = Math.max(1, Math.round((y1 - y0 + 1) * k)), im = g0.getImageData(Math.round(x0 * k), Math.round(y0 * k), sw, sh), d = im.data;
      // dark lettering on white, with every other line on the drawing left out
      let lo = 255, hi = 0; const L = new Float32Array(sw * sh); for (let i = 0; i < L.length; i++) { let v = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; if (ink.dark) v = 255 - v; L[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const cx = Math.round(x0 + x / k), cy = Math.round(y0 + y / k); let mine = false, other = false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = cx + a, Y = cy + b, l = X >= 0 && Y >= 0 && X < W && Y < H ? lab[Y * W + X] : 0; if (l) { if (r.ids.has(l)) mine = true; else other = true; } } const on = mine || !other; const i = y * sw + x, v = on ? Math.max(0, Math.min(255, (L[i] - lo) / Math.max(30, (hi - lo) * 0.86) * 255)) : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
      const c = canvas(sw, sh); c.getContext('2d').putImageData(im, 0, 0); const z = 36 / (h * k), M = 16, tw = (r.vert ? sh : sw) * z, t = canvas(tw + M * 2, (r.vert ? sw : sh) * z + M * 2), g = t.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, t.width, t.height); g.imageSmoothingQuality = 'high'; g.translate(M, M); if (r.vert) { g.translate(sh * z, 0); g.rotate(Math.PI / 2); } g.drawImage(c, 0, 0, sw * z, sh * z);
      const q = (await R.recognize(t)).data; out.push({ text: q.text.trim(), conf: q.confidence, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, vert: r.vert });
    }
    return out;
  }

  // Keep the readers for offline use. They sit in their own store, so updating the course doesn't fetch them again.
  async function keep() { if (!('caches' in window) || !/^https?:/.test(location.protocol)) return; try { const c = await caches.open('cqb-mapkit-v1'); for (const f of FILES) if (!(await c.match(BASE + f))) { const r = await fetch(BASE + f); if (r.ok) await c.put(BASE + f, r); } } catch (e) { } }
  window.MapKit = { segment, picture, pdf, words, keep, closeReader, canvas, pixels };
})();
