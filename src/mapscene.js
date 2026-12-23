// Looks at a photo of the area round a building and says what that side is like: road, alley, buildings or open
// ground, with the colours and the part of the picture that shows the fronts. Simple picture analysis, on the device.
(function (root) {
  const med = v => { if (!v.length) return 128; v.sort((a, b) => a - b); return v[v.length >> 1]; };
  function look(img) {
    const { data, width: W, height: H } = img, w = 96, h = Math.max(24, Math.min(160, Math.round(96 * H / W))), P = []; // small averaged copy
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, n = 0; const x0 = Math.floor(x * W / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / w)), y0 = Math.floor(y * H / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / h)), sx = Math.max(1, (x1 - x0) >> 2), sy = Math.max(1, (y1 - y0) >> 2); for (let j = y0; j < y1; j += sy) for (let i = x0; i < x1; i += sx) { const k = (j * W + i) * 4; r += data[k]; g += data[k + 1]; b += data[k + 2]; n++; } P.push([r / n, g / n, b / n]); }
    const at = (x, y) => P[y * w + x], L = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), sat = c => Math.max(...c) - Math.min(...c);
    const skyish = c => (c[2] > c[0] + 10 && c[2] >= c[1] - 4 && L(c) > 85) || (L(c) > 178 && sat(c) < 26), green = c => c[1] > c[0] * 1.05 && c[1] > c[2] * 1.12 && L(c) > 22;
    // sky: down each column from the top for as long as the colour changes only slowly
    const line = []; for (let x = 0; x < w; x++) { let y = 0; while (y < h && skyish(at(x, y)) && (!y || d(at(x, y), at(x, y - 1)) < 20) && d(at(x, y), at(x, 0)) < 75) y++; line.push(y); }
    let sky = line.reduce((a, b) => a + b, 0) / (w * h); if (sky > 0.85) { sky = 0; line.fill(0); }
    // ground: up each column from the bottom while it stays the colour of the bottom edge
    const base = [0, 1, 2].map(c => med([...Array(w * 3)].map((_, i) => at(i % w, h - 1 - ((i / w) | 0))[c]))), up = []; for (let x = 0; x < w; x++) { let y = h - 1, miss = 0, top = h; while (y > line[x] && miss < 3) { if (d(at(x, y), base) < 34) { top = y; miss = 0; } else miss++; y--; } up.push(top); }
    const third = (v, a, b) => med(v.slice(Math.floor(w * a), Math.ceil(w * b))), ground = (h - third(up, 0, 1)) / h, below = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y >= line[x]) below.push(at(x, y)); const gr = below.filter(green).length / Math.max(1, below.length);
    const cs = third(line, 0.4, 0.6) / h, es = (third(line, 0, 0.18) + third(line, 0.82, 1)) / 2 / h, open = line.filter(v => v > h * 0.08).length / w;
    const kind = gr > 0.42 ? 'open' : cs > 0.12 && es < cs * 0.35 && open < 0.62 ? 'alley' : ground > 0.26 && !green(base) && sky + ground < 0.97 ? 'road' : ground > 0.5 && sky > 0.2 ? 'open' : 'buildings';
    let y0 = third(line, 0, 1) / h, y1 = 1 - ground, x0 = 0, x1 = 1; if (kind === 'alley') { x1 = Math.max(0.2, line.findIndex(v => v > h * 0.08) / w || 0.3); y0 = 0.05; y1 = Math.min(0.95, third(up, 0, 0.2) / h); }
    if (y1 - y0 < 0.2) { const m = Math.max(0.1, Math.min(0.9, (y0 + y1) / 2)); y0 = m - 0.1; y1 = m + 0.1; } if (y1 - y0 > 0.97 || ground > 0.97) { y0 = 0.05; y1 = 0.9; }
    const C = []; for (let y = Math.floor(y0 * h); y < y1 * h; y++) for (let x = Math.floor(x0 * w); x < x1 * w; x++) if (y < h && !green(at(x, y))) C.push(at(x, y)); const wall = [0, 1, 2].map(c => Math.round(med(C.map(p => p[c])))), tall = 13 * (y1 - y0) * H / ((x1 - x0) * W);
    return { kind, sky, green: gr, crop: { x0, y0, x1, y1 }, wall, ground: base.map(Math.round), floors: kind === 'open' ? 1 : Math.max(1, Math.min(5, Math.round(tall / 3))) };
  }
  root.MapScene = { look }; if (typeof module !== 'undefined') module.exports = root.MapScene;
})(typeof window !== 'undefined' ? window : globalThis);
