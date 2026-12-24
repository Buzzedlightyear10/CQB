// 3D view for CQB scenes, built with three.js (embedded, offline).
// Plan scenes are extruded automatically from their 2D spec. Multi-level scenes use a hand-built "m3" spec.
(function () {
  const T = window.THREE;
  if (!T) return;
  const PX = 1 / 32, WALL_H = 2.35, FLOOR_H = 3.2;
  // keep the same look between scenes
  
  const COLS = { b: 0x5AA9E6, r: 0xE5533D, g: 0x63B97A, y: 0xE8C547, m: 0x8FA3A0, w: 0xC9D3CC, i: 0xEEF2EC };
  const colOf = c => (c && COLS[c] !== undefined) ? COLS[c] : (typeof c === 'string' && c[0] === '#' ? parseInt(c.slice(1), 16) : 0x5AA9E6);
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const within = (t, rs) => (rs || []).some(([a, b]) => t >= a && t < b);
  // keyframes [t, x, y, ang, lv?] -> [x, y, ang, lv]
  function kf(p, t) {
    if (!p || !p.length) return [0, 0, 0, 0];
    const g = (q, i) => q[i] === undefined ? 0 : q[i];
    if (t <= p[0][0]) return [p[0][1], p[0][2], p[0][3], g(p[0], 4)];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (t <= b[0]) {
        const k = ease(clamp((t - a[0]) / Math.max(1e-6, b[0] - a[0])));
        let d = ((b[3] - a[3]) % 360 + 540) % 360 - 180;
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + d * k, g(a, 4) + (g(b, 4) - g(a, 4)) * k];
      }
    }
    const l = p[p.length - 1]; return [l[1], l[2], l[3], g(l, 4)];
  }

  // ---------- shared materials and geometry ----------
const HUES = { '1': 0x5AA9E6, '2': 0x45D0B8, '3': 0x9C8CFF, '4': 0xF2A65A };
  const hueOf = n => HUES[String(n)] || 0x5AA9E6;
  let MAT = null;
  function mats() {
    if (MAT) return MAT;
    const std = (c, o = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.85, metalness: 0.05 }, o));
    MAT = {
      ground: surf('ground'), floor: surf('floor'), wall: surf('wall'), wallTop: std(0x59666A), slab: surf('roof'),
      box: std(0x6B7A80, { roughness: 0.7 }), dark: std(0x0E1416),
      skin: std(0xC99A79, { roughness: 0.8 }),
      gun: std(0x111517, { roughness: 0.5, metalness: 0.4 }),
      step: std(0xA9A69C),
    };
    return MAT;
  }

  // ---------- textures and geometry helpers ----------
  const TX = window.CQB_TEX || {}, IMGS = {};
  function img(name) { if (!IMGS[name]) { IMGS[name] = new Image(); IMGS[name].src = TX[name]; } return IMGS[name]; }
  function wrapTex(t, sx, sy) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1 / sx, 1 / (sy || sx)); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
  // a photo texture; "per" is how many metres one tile covers (geometry UVs are in metres)
  function photo(name, per) {
    const i = img(name), t = wrapTex(new T.Texture(i), per);
    if (i.complete && i.naturalWidth) t.needsUpdate = true; else i.addEventListener('load', () => { t.needsUpdate = true; }, { once: true });
    return t;
  }
  function drawn(w, h, sx, sy, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    let seed = w * 31 + h * 17; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    paint(x, rnd); return wrapTex(new T.CanvasTexture(c), sx, sy);
  }
  const speckle = (x, rnd, w, h, n, cols) => { for (let k = 0; k < n; k++) { x.fillStyle = cols[k % cols.length]; x.globalAlpha = 0.05 + rnd() * 0.1; const s = 1 + rnd() * 5; x.fillRect(rnd() * w, rnd() * h, s, s); } x.globalAlpha = 1; };
  const DRAW = {
    facade: () => drawn(512, 274, 6, 3.2, (x, rnd) => { // two bays, one storey
      x.fillStyle = '#C9BFAE'; x.fillRect(0, 0, 512, 274); speckle(x, rnd, 512, 274, 900, ['#8F8574', '#E4DCCB', '#A79C88']);
      x.fillStyle = 'rgba(70,62,50,.35)'; x.fillRect(0, 266, 512, 8);
      for (const [b, shut] of [[0, 0], [256, 1]]) {
        x.fillStyle = '#6F6656'; x.fillRect(b + 68, 62, 120, 130); x.fillStyle = '#1B2830'; x.fillRect(b + 76, 70, 104, 114);
        const g = x.createLinearGradient(b + 76, 70, b + 180, 184); g.addColorStop(0, 'rgba(150,185,205,.55)'); g.addColorStop(0.5, 'rgba(50,70,82,.2)'); g.addColorStop(1, 'rgba(10,16,20,.4)'); x.fillStyle = g; x.fillRect(b + 76, 70, 104, 114);
        x.fillStyle = '#8B8170'; x.fillRect(b + 125, 70, 6, 114); x.fillRect(b + 76, 122, 104, 5);
        if (shut) { x.fillStyle = '#5E7268'; x.fillRect(b + 76, 70, 50, 114); x.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 76; y < 182; y += 9) x.fillRect(b + 80, y, 42, 3); }
        x.fillStyle = '#E3DBC9'; x.fillRect(b + 60, 192, 136, 9); x.fillStyle = 'rgba(40,34,26,.22)'; x.fillRect(b + 60, 201, 136, 7);
      }
    }),
    road: () => drawn(256, 256, 5, 5, (x, rnd) => { x.fillStyle = '#4A4D4E'; x.fillRect(0, 0, 256, 256); speckle(x, rnd, 256, 256, 1500, ['#2D3031', '#6C6F70', '#3B3E3F']); }),
    tile: () => drawn(256, 256, 1.6, 1.6, (x, rnd) => { x.fillStyle = '#A9A79C'; x.fillRect(0, 0, 256, 256); speckle(x, rnd, 256, 256, 500, ['#7E7C72', '#C9C7BC']); x.strokeStyle = '#75736A'; x.lineWidth = 3; for (const p of [0, 128, 256]) { x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 256); x.moveTo(0, p); x.lineTo(256, p); x.stroke(); } }),
    earth: () => drawn(256, 256, 4, 4, (x, rnd) => { x.fillStyle = '#6B5741'; x.fillRect(0, 0, 256, 256); speckle(x, rnd, 256, 256, 1800, ['#4A3B2B', '#8A7356', '#5B4936', '#9C876A']); }),
    grass: () => drawn(256, 256, 5, 5, (x, rnd) => { x.fillStyle = '#6E7A4C'; x.fillRect(0, 0, 256, 256); speckle(x, rnd, 256, 256, 2200, ['#4F5C35', '#8C9560', '#7A6E48', '#5E6B3C']); }),
    steel: () => drawn(256, 256, 3, 3, (x, rnd) => { x.fillStyle = '#7F8B90'; x.fillRect(0, 0, 256, 256); speckle(x, rnd, 256, 256, 500, ['#5D686D', '#9AA6AB', '#7A5A45']); x.strokeStyle = 'rgba(40,48,52,.6)'; x.lineWidth = 2; x.strokeRect(1, 1, 254, 254); x.fillStyle = 'rgba(50,58,62,.7)'; for (let k = 12; k < 256; k += 24) for (const q of [8, 248]) { x.beginPath(); x.arc(k, q, 2.4, 0, 7); x.arc(q, k, 2.4, 0, 7); x.fill(); } }),
    water: () => drawn(256, 256, 9, 9, (x, rnd) => { x.fillStyle = '#2F5B69'; x.fillRect(0, 0, 256, 256); for (let k = 0; k < 260; k++) { x.strokeStyle = k % 3 ? 'rgba(150,195,205,.16)' : 'rgba(10,35,45,.25)'; x.lineWidth = 1 + rnd() * 2; const a = rnd() * 256, b = rnd() * 256, l = 8 + rnd() * 26; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l / 2, b - 4, a + l, b); x.stroke(); } }),
  };
  const DTEX = {};
  const dtex = k => DTEX[k] || (DTEX[k] = DRAW[k]());
  let MC = {};
  // plain materials, one per colour and finish
  function mc(color, rough = 0.8, metal = 0.02, o) {
    const k = [color, rough, metal, o ? JSON.stringify(o) : ''].join();
    return MC[k] || (MC[k] = new T.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, o || {})));
  }
  function surf(name) { // textured surfaces
    const k = 'surf' + name; if (MC[k]) return MC[k];
    const p = { floor: [() => photo('floor', 4), 0xC4C6C2, 0.9, 2.5], ground: [() => photo('ground', 7), 0xEFE4D2, 1, 2.3], wall: [() => photo('wall', 3), 0xF6F1E8, 0.92, 1.35], wood: [() => photo('wood', 1.4), 0xD2CDBE, 0.75, 1.25], roof: [() => photo('floor', 5), 0xC2BFB6, 0.95, 2.8] }[name];
    const relief = m => { if (p) { m.bumpMap = m.map; m.bumpScale = name === 'ground' ? 2.2 : 1.3; } return m; };
    return (MC[k] = relief(p ? new T.MeshStandardMaterial({ map: p[0](), color: new T.Color(p[1]).multiplyScalar(p[3] || 1), roughness: p[2] }) : new T.MeshStandardMaterial({ map: dtex(name), roughness: name === 'water' ? 0.42 : name === 'steel' ? 0.5 : 0.92, metalness: name === 'steel' ? 0.35 : name === 'water' ? 0.2 : 0 })));
  }
  // box with UVs in metres so textures keep their real size
  function boxG(w, h, d) {
    const g = new T.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, uv.getX(f * 4 + i) * dims[f][0], uv.getY(f * 4 + i) * dims[f][1]);
    return g;
  }
  // box with softly rounded edges
  function rbox(w, h, d, r = 0.012) {
    r = Math.min(r, w / 2.05, h / 2.05, d / 2.05);
    const g = new T.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, H = [w / 2, h / 2, d / 2];
    for (let i = 0; i < p.count; i++) {
      const q = [p.getX(i), p.getY(i), p.getZ(i)].map((v, a) => Math.abs(v) > H[a] - 1e-6 ? v : Math.sign(v) * (H[a] - r));
      const c = q.map((v, a) => Math.max(-(H[a] - r), Math.min(H[a] - r, v))), e = q.map((v, a) => v - c[a]), l = Math.hypot(...e) || 1;
      p.setXYZ(i, c[0] + e[0] / l * r, c[1] + e[1] / l * r, c[2] + e[2] / l * r); n.setXYZ(i, e[0] / l, e[1] / l, e[2] / l);
    }
    return g;
  }
  const V = (x, y, z) => new T.Vector3(x, y, z);
  // collects parts and merges them into one mesh per material, so detailed models stay fast
  class Parts {
    constructor() { this.by = new Map(); this.m = new T.Matrix4(); this.q = new T.Quaternion(); this.e = new T.Euler(); }
    add(geo, mat, x = 0, y = 0, z = 0, r = [0, 0, 0], s = [1, 1, 1]) { this.q.setFromEuler(this.e.set(...r)); return this.put(geo, mat, this.m.compose(V(x, y, z), this.q, V(...s))); }
    put(geo, mat, m) { geo.applyMatrix4(m); if (!this.by.has(mat)) this.by.set(mat, []); this.by.get(mat).push(geo); return this; }
    box(w, h, d, mat, x, y, z, r, bev) { return this.add(bev === 0 ? boxG(w, h, d) : rbox(w, h, d, bev), mat, x, y, z, r); }
    ball(rad, mat, x, y, z, s, seg = 16) { return this.add(new T.SphereGeometry(rad, seg, Math.max(6, Math.round(seg * 0.65))), mat, x, y, z, [0, 0, 0], s); }
    tube(a, b, r1, r2, mat, seg = 14, open) {
      const d = new T.Vector3().subVectors(b, a), len = d.length(); this.q.setFromUnitVectors(V(0, 1, 0), d.normalize());
      return this.put(new T.CylinderGeometry(r2, r1, len, seg, 1, !!open), mat, this.m.compose(a.clone().addScaledVector(d, len / 2), this.q, V(1, 1, 1)));
    }
    limb(a, b, r1, r2, mat, seg) { this.tube(a, b, r1, r2, mat, seg); return this.ball(r2 * 1.03, mat, b.x, b.y, b.z, undefined, 12); }
    // side profile [[x, y], ...] pushed out to a width, with bevelled edges
    prof(pts, width, mat, x = 0, y = 0, z = 0, bev = 0.03) {
      const s = new T.Shape(pts.map(p => new T.Vector2(p[0], p[1]))), g = new T.ExtrudeGeometry(s, { depth: width - bev * 2, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 6 });
      g.translate(0, 0, -(width / 2 - bev)); return this.add(g, mat, x, y, z);
    }
    flush(parent, cast = true) {
      for (const [mat, gs] of this.by) {
        let nv = 0, ni = 0; for (const g of gs) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
        const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0;
        for (const g of gs) {
          const c = g.attributes.position.count; P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, v * 2);
          if (g.index) for (let i = 0; i < g.index.count; i++) I[k++] = g.index.getX(i) + v; else for (let i = 0; i < c; i++) I[k++] = i + v; v += c; g.dispose();
        }
        const G = new T.BufferGeometry(); G.setAttribute('position', new T.BufferAttribute(P, 3)); G.setAttribute('normal', new T.BufferAttribute(N, 3)); G.setAttribute('uv', new T.BufferAttribute(U, 2)); G.setIndex(new T.BufferAttribute(I, 1));
        const m = new T.Mesh(G, mat); m.castShadow = cast && !mat.transparent; m.receiveShadow = !mat.transparent; parent.add(m);
      }
      this.by.clear(); return parent;
    }
  }
  // soft sky, used as the backdrop and as the light that fills the shadows
  let SKY = null;
  function sky() {
    if (SKY) return SKY;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#4F7FAE'); g.addColorStop(0.3, '#86AACB'); g.addColorStop(0.47, '#C9D6DC'); g.addColorStop(0.5, '#D5D8D3'); g.addColorStop(0.53, '#A79F90'); g.addColorStop(1, '#6F675A');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 26; k++) { const cx = rnd() * 1024, cy = 90 + rnd() * 130, w = 50 + rnd() * 120; for (let j = 0; j < 9; j++) { const px = cx + (rnd() - 0.5) * w * 1.6, py = cy + (rnd() - 0.5) * 18, r = 14 + rnd() * w * 0.3, q = x.createRadialGradient(px, py, 0, px, py, r); q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(px - r, py - r, r * 2, r * 2); } }
    SKY = new T.CanvasTexture(c); SKY.mapping = T.EquirectangularReflectionMapping; SKY.colorSpace = T.SRGBColorSpace; return SKY;
  }
  let AOT = null;
  function aoTex() { if (AOT) return AOT; const c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 4, 64); return (AOT = new T.CanvasTexture(c)); }
  let PUFF = null;
  function puffTex() { if (PUFF) return PUFF; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return (PUFF = new T.CanvasTexture(c)); }

  // ---------- text sprites ----------
  function textSprite(text, color = '#EEF2EC', opts = {}) {
    const fs = opts.size || 44, pad = 22;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    x.font = `600 ${fs}px Plex, system-ui, sans-serif`;
    const w = Math.ceil(x.measureText(text).width) + pad * 2, h = fs + pad * 1.2;
    c.width = w; c.height = h;
    x.font = `600 ${fs}px Plex, system-ui, sans-serif`;
    if (!opts.plain) {
      x.fillStyle = 'rgba(14,24,27,0.86)'; const r = h / 2;
      x.beginPath(); x.moveTo(r, 0); x.lineTo(w - r, 0); x.arc(w - r, r, r, -Math.PI / 2, Math.PI / 2); x.lineTo(r, h); x.arc(r, r, r, Math.PI / 2, -Math.PI / 2); x.fill();
      x.strokeStyle = opts.border || 'rgba(201,211,204,0.35)'; x.lineWidth = 3; x.stroke();
    }
    x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(text, pad, h / 2 + 2);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== undefined ? opts.depthTest : false, depthWrite: false, transparent: true }));
    const sc = (opts.scale || 0.0105);
    sp.scale.set(w * sc, h * sc, 1); sp.renderOrder = 10; sp.userData.lab = [w / h, h * sc];
    return sp;
  }
  function badge(n, color) {
    const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#0B1417'; x.beginPath(); x.arc(48, 48, 42, 0, Math.PI * 2); x.fill();
    x.lineWidth = 7; x.strokeStyle = '#' + color.toString(16).padStart(6, '0'); x.stroke();
    x.fillStyle = '#EEF2EC'; x.font = '700 50px Plex, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 48, 52);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true })); sp.scale.set(0.55, 0.55, 1); sp.renderOrder = 11; sp.userData.badge = 1; return sp;
  }

  // ---------- figures ----------
  // Procedural textures: multicam-style camouflage for operators, plain fabrics for others.
  const TEX = {};
  function camoTex(kind) {
    if (TEX[kind]) return TEX[kind];
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const pal = kind === 'multicam' ? ['#B3A27C', '#8E8059', '#6E6A45', '#5B4A31', '#C9B994', '#7C8456'] : kind === 'gear' ? ['#857455', '#7A6B4E', '#948360', '#6E6046'] : ['#3B3A36', '#2F2E2B', '#46443F'];
    x.fillStyle = pal[0]; x.fillRect(0, 0, 256, 256);
    let seed = kind.length * 977;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < (kind === 'multicam' ? 140 : 60); k++) {
      x.fillStyle = pal[1 + Math.floor(rnd() * (pal.length - 1))]; x.globalAlpha = 0.55 + rnd() * 0.4;
      const cx = rnd() * 256, cy = rnd() * 256, r = 6 + rnd() * (kind === 'multicam' ? 22 : 10);
      x.beginPath();
      for (let a = 0; a < Math.PI * 2; a += 0.5) { const rr = r * (0.6 + rnd() * 0.6); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8); }
      x.closePath(); x.fill();
      for (const [dx, dy] of [[256, 0], [-256, 0], [0, 256], [0, -256]]) { x.save(); x.translate(dx, dy); x.fill(); x.restore(); }
    }
    x.globalAlpha = 1;
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1.5, 1.5); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return (TEX[kind] = t);
  }
  const SKIN = [0xB98766, 0x9C6B4C, 0xC99A79, 0x8A5A3E];
  function look(kind, idx) {
    const L = {};
    const m = (o) => new T.MeshStandardMaterial(Object.assign({ roughness: 0.88, metalness: 0.02 }, o));
    L.skin = m({ color: SKIN[idx % SKIN.length], roughness: 0.7 });
    L.boot = m({ color: kind === 'c' ? 0x3A2E26 : 0x2B2620, roughness: 0.6 });
    L.black = m({ color: 0x15181A, roughness: 0.45, metalness: 0.35 });
    if (kind === 'o') {
      L.uni = m({ map: camoTex('multicam'), color: 0xFFFFFF });
      L.gear = m({ map: camoTex('gear'), color: 0xFFFFFF, roughness: 0.92 });
      L.helmet = m({ color: 0x7D7254, roughness: 0.75 });
      L.glove = m({ color: 0x8A6A48, roughness: 0.8 });
      L.pad = m({ color: 0x6F6448, roughness: 0.6 });
      L.id = m({ color: 0x5AA9E6, emissive: 0x16354F, roughness: 0.5 });
    } else if (kind === 'h') {
      L.uni = m({ color: [0x3E3B33, 0x4A4236, 0x2F3236][idx % 3] });
      L.pants = m({ color: [0x2A2B2E, 0x3A352C, 0x2E2A26][idx % 3] });
      L.gear = m({ map: camoTex('dark'), color: 0xFFFFFF });
      L.head = m({ color: [0x2C2C2C, 0x4A3B2E, 0x3D3A33][idx % 3] });
      L.id = m({ color: 0xE5533D, emissive: 0x5A1408, roughness: 0.5 });
    } else {
      L.uni = m({ color: [0xD9D4C7, 0x7FA3C4, 0x8C3B3B, 0xC7A66A, 0x5D7D5A][idx % 5] });
      L.pants = m({ color: [0x3C4048, 0x5A4C3C, 0x2E3440, 0x6B6155][idx % 4] });
      L.hair = m({ color: [0x1E1A17, 0x2B211A, 0x3A3530][idx % 3], roughness: 0.95 });
    }
    return L;
  }
  function ik(S, H, L1, L2, pole) {
    const d0 = new T.Vector3().subVectors(H, S); const d = Math.min(d0.length(), L1 + L2 - 1e-3);
    const dir = d0.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    return S.clone().addScaledVector(dir, a).addScaledVector(p, h);
  }
  // Weapon outline used by the figures (a recognisable silhouette, not a working design).
  function rifleParts(b, L, x, y, z, kind) {
    const f = kind === 'h' ? mc(0x6B4327, 0.6) : L.black, K = L.black;
    b.box(0.24, 0.065, 0.045, K, x + 0.1, y, z, undefined, 0.008).box(0.25, 0.055, 0.05, f, x + 0.345, y + 0.004, z, undefined, 0.01);
    b.tube(V(x + 0.46, y + 0.006, z), V(x + 0.62, y + 0.006, z), 0.011, 0.011, K, 10).tube(V(x + 0.6, y + 0.006, z), V(x + 0.75, y + 0.006, z), kind === 'h' ? 0.014 : 0.021, kind === 'h' ? 0.014 : 0.021, K, 14);
    b.box(0.045, 0.14, 0.032, K, x + 0.135, y - 0.095, z, [0, 0, kind === 'h' ? 0.3 : 0.16], 0.008).box(0.036, 0.095, 0.034, K, x + 0.005, y - 0.072, z, [0, 0, -0.35], 0.01);
    b.box(0.2, 0.07, 0.04, f, x - 0.15, y - 0.018, z, [0, 0, 0.05], 0.014);
    if (kind !== 'h') b.box(0.3, 0.012, 0.02, K, x + 0.22, y + 0.038, z, undefined, 0.004).box(0.085, 0.05, 0.045, K, x + 0.09, y + 0.07, z, undefined, 0.012).tube(V(x + 0.3, y + 0.02, z + 0.04), V(x + 0.41, y + 0.02, z + 0.04), 0.014, 0.017, K, 12).box(0.06, 0.03, 0.035, mc(0x8A7B5A), x + 0.36, y + 0.05, z, undefined, 0.006);
  }
  // Poses: y = hip drop, lean = whole body, up = upper body, h/k = hip and knee, aim = weapon arms, s/e = free shoulder and elbow
  const POSE = {
    ready: { y: -0.03, up: -0.17, aim: 0.17, h0: 0.24, k0: -0.3, h1: -0.13, k1: -0.13 },
    stand: { h0: 0.03, h1: -0.03, s0: 0.05, e0: 0.12, s1: 0.05, e1: 0.12 },
    crouch: { y: -0.25, up: -0.3, aim: 0.3, h0: 0.95, k0: -1.35, h1: 0.15, k1: -1.05 },
    kneel: { y: -0.43, up: -0.08, aim: 0.08, h0: 1.5, k0: -1.5, h1: -0.05, k1: -1.5 },
    prone: { y: 0.2, dx: -0.85, lean: -1.48, up: 0.16, aim: 1.32, h0: 0.02, h1: -0.02, k0: 0, k1: 0 },
    lie: { y: 0.17, dx: 0.85, lean: 1.57, free: 1, s0: 0.12, s1: 0.2, e0: 0.2, e1: 0.5, h0: 0.12, k0: -0.3 },
    hands: { free: 1, s0: 2.35, e0: 0.75, s1: 2.35, e1: 0.75, h0: 0.03, h1: -0.03 },
    kneelhands: { free: 1, y: -0.43, h0: 0, k0: -1.5, h1: 0.02, k1: -1.5, s0: 2.2, e0: 1.7, s1: 2.2, e1: 1.7 },
    sit: { free: 1, y: -0.47, h0: 1.5, k0: -1.45, h1: 1.5, k1: -1.45, s0: 0.75, e0: 0.7, s1: 0.75, e1: 0.7 },
    climb: { free: 1, up: -0.06, h0: 1.0, k0: -1.25, h1: 0.25, k1: -0.5, s0: 2.5, e0: 0.45, s1: 1.8, e1: 1.1 },
    slide: { free: 1, h0: 0.55, k0: -0.75, h1: 0.45, k1: -0.7, s0: 2.75, e0: 0.35, s1: 2.35, e1: 0.8 },
    hold: { free: 1, up: -0.08, h0: 0.2, k0: -0.25, h1: -0.12, k1: -0.12, s0: 1.25, e0: 0.35, s1: 0.85, e1: 0.75 },
    shield: { free: 1, y: -0.12, up: -0.16, h0: 0.62, k0: -0.85, h1: 0.02, k1: -0.6, s0: 0.75, e0: 1.0, s1: 0.9, e1: 0.75 },
    swim: { free: 1, y: -0.05, dx: -0.8, lean: -1.42, up: 0.12, s0: 2.9, e0: 0.15, s1: 1.2, e1: 0.5, h0: 0.2, h1: -0.2, k0: -0.15, k1: -0.15 },
    talk: { free: 1, h0: 0.03, h1: -0.03, s0: 1.9, e0: 1.7, s1: 0.1, e1: 0.2 },
  };
  const PKEYS = ['y', 'dx', 'lean', 'up', 'aim', 'h0', 'k0', 'h1', 'k1', 's0', 'e0', 's1', 'e1'];
  let FIG_N = 0;
  function figure(kind, color, n) {
    const idx = FIG_N++, L = look(kind, idx), g = new T.Group(), pants = L.pants || L.uni, U = g.userData;
    const op = kind === 'o', bob = new T.Group(); g.add(bob);
    const legs = [], feet = []; bob.rotation.order = 'ZYX';
    for (const side of [-1, 1]) {
      const hip = new T.Group(); hip.position.set(0, 0.93, side * 0.1); bob.add(hip); let b = new Parts();
      b.ball(0.094, pants, 0, 0.02, 0).limb(V(0, 0.03, 0), V(0.01, -0.44, 0), 0.094, 0.066, pants, 16);
      if (op) b.box(0.13, 0.16, 0.05, L.gear, 0.02, -0.17, side * 0.085, [side * 0.06, 0, 0], 0.014);
      b.flush(hip); b = new Parts();
      const knee = new T.Group(); knee.position.set(0.01, -0.44, 0); hip.add(knee);
      b.limb(V(0, 0, 0), V(-0.012, -0.36, 0), 0.066, 0.052, pants, 16);
      if (op) b.box(0.05, 0.14, 0.105, L.pad, 0.048, -0.015, 0, [0, 0, -0.06], 0.022);
      b.tube(V(-0.012, -0.3, 0), V(-0.004, -0.41, 0), 0.056, 0.058, L.boot, 14); b.flush(knee);
      const foot = new T.Group(); foot.position.set(0, -0.42, 0); knee.add(foot); b = new Parts();
      b.ball(0.06, L.boot, -0.004, 0, 0, [1, 1, 0.98], 12).box(0.26, 0.085, 0.108, L.boot, 0.052, -0.027, 0, undefined, 0.034).box(0.285, 0.026, 0.116, L.black, 0.055, -0.067, 0, undefined, 0.008).flush(foot);
      legs.push(hip, knee); feet.push(foot);
    }
    // upper body turns at the hips
    const upper = new T.Group(); upper.position.set(0, 0.97, 0); upper.rotation.order = 'YZX'; bob.add(upper);
    const b = new Parts(), Y = 0.97;
    b.ball(0.16, pants, 0, 0, 0, [0.85, 0.75, 1.15], 18).add(new T.CapsuleGeometry(0.16, 0.34, 8, 20), L.uni, 0, 1.25 - Y, 0, [0, 0, 0], [0.8, 1, 1.22]);
    b.tube(V(0, 1.5 - Y, 0), V(0.006, 1.61 - Y, 0), 0.062, 0.052, L.skin, 14);
    for (const s of [-1, 1]) b.ball(0.08, L.uni, 0, 1.465 - Y, s * 0.205, [1, 0.95, 1]);
    if (op) {
      b.box(0.075, 0.34, 0.3, L.gear, 0.128, 1.29 - Y, 0, undefined, 0.03).box(0.075, 0.36, 0.31, L.gear, -0.13, 1.3 - Y, 0, undefined, 0.03).box(0.29, 0.15, 0.415, L.gear, 0, 1.16 - Y, 0, undefined, 0.07);
      for (const s of [-1, 1]) b.box(0.28, 0.03, 0.06, L.gear, 0, 1.485 - Y, s * 0.11, [s * 0.25, 0, 0], 0.012).box(0.07, 0.11, 0.06, L.gear, -0.04, 1.02 - Y, s * 0.185, undefined, 0.012);
      for (const z of [-0.082, 0, 0.082]) b.box(0.06, 0.13, 0.074, L.gear, 0.188, 1.175 - Y, z, undefined, 0.012).box(0.032, 0.05, 0.06, L.black, 0.188, 1.253 - Y, z, undefined, 0.006);
      b.box(0.045, 0.08, 0.19, L.gear, 0.176, 1.37 - Y, 0, undefined, 0.012).box(0.072, 0.17, 0.085, L.gear, -0.19, 1.32 - Y, -0.09, undefined, 0.014).box(0.05, 0.13, 0.09, L.gear, -0.188, 1.2 - Y, 0.09, undefined, 0.014);
      b.tube(V(-0.2, 1.39 - Y, -0.1), V(-0.25, 1.84 - Y, -0.14), 0.006, 0.003, L.black, 6).box(0.29, 0.055, 0.4, L.gear, 0, 1.0 - Y, 0, undefined, 0.05);
    } else if (kind === 'h') {
      b.box(0.27, 0.24, 0.36, L.gear, 0.02, 1.22 - Y, 0, undefined, 0.05);
      for (const z of [-0.09, 0, 0.09]) b.box(0.06, 0.13, 0.075, L.gear, 0.172, 1.18 - Y, z, undefined, 0.012);
    } else b.box(0.24, 0.035, 0.36, mc(0x2A211A, 0.6), 0, 1.02 - Y, 0, undefined, 0.02);
    b.flush(upper);
    // head
    const head = new T.Group(); head.position.set(0.012, 1.67 - Y, 0); upper.add(head);
    b.ball(0.105, L.skin, 0, 0, 0, [1.05, 1.17, 0.94], 24).ball(0.07, L.skin, 0.028, -0.062, 0, [1, 0.8, 0.95]).add(new T.ConeGeometry(0.018, 0.045, 8), L.skin, 0.112, -0.012, 0, [0, 0, -1.9]);
    for (const s of [-1, 1]) b.ball(0.024, L.skin, -0.005, 0, s * 0.1, [0.6, 1, 0.5], 10);
    if (op) {
      b.add(new T.SphereGeometry(0.131, 26, 16, 0, Math.PI * 2, 0, Math.PI / 1.92), L.helmet, -0.005, 0.02, 0, [0, 0, 0.05], [1.07, 1, 1.03]).box(0.07, 0.022, 0.2, L.helmet, 0.1, 0.055, 0, [0, 0, -0.35], 0.01);
      for (const s of [-1, 1]) b.box(0.12, 0.024, 0.014, L.black, -0.005, 0.005, s * 0.133, undefined, 0.004).add(new T.CylinderGeometry(0.046, 0.046, 0.037, 18), L.black, -0.01, -0.035, s * 0.122, [Math.PI / 2, 0, 0]).box(0.06, 0.036, 0.006, L.id, -0.05, 0.07, s * 0.134, undefined, 0.002).tube(V(0.02, -0.06, s * 0.1), V(0.055, -0.115, s * 0.03), 0.006, 0.006, L.black, 6);
      b.box(0.04, 0.036, 0.052, L.black, 0.126, 0.075, 0, undefined, 0.006).box(0.055, 0.055, 0.08, L.black, -0.133, 0.07, 0, undefined, 0.012).box(0.04, 0.03, 0.12, L.black, 0.12, 0.125, 0, undefined, 0.008);
      for (const z of [-0.034, 0.034]) b.tube(V(0.105, 0.135, z), V(0.135, 0.205, z), 0.019, 0.019, L.black, 12);
      b.box(0.024, 0.036, 0.172, mc(0x20262A, 0.12, 0.3), 0.1, 0.012, 0, undefined, 0.01);
    } else {
      for (const s of [-1, 1]) b.ball(0.011, mc(0x1A1614, 0.3), 0.099, 0.018, s * 0.036, undefined, 8);
      if (kind === 'h') b.add(new T.SphereGeometry(0.118, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2.05), L.head, -0.005, 0.02, 0, [0, 0, 0.1], [1.06, 1, 1.01]).tube(V(0.005, -0.12, 0), V(0.012, -0.035, 0), 0.098, 0.108, L.head, 20);
      else b.add(new T.SphereGeometry(0.114, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.95), L.hair, -0.014, 0.022, 0, [0, 0, 0.32], [1.05, 1, 1]);
    }
    b.flush(head);
    // weapon arms
    const arms = new T.Group(); arms.position.set(0, 1.47 - Y, 0); upper.add(arms);
    const SH = [V(0, 0, -0.21), V(0, 0, 0.21)], hand = L.glove || L.skin;
    if (kind !== 'c') {
      const ry = -0.08, grip = V(0.08, ry - 0.07, 0.06), fore = V(op ? 0.43 : 0.36, ry - 0.035, 0.045); rifleParts(b, L, 0.08, ry, 0.06, kind);
      const eR = ik(SH[1], grip, 0.29, 0.28, V(-0.4, -1, 0.6)), eL = ik(SH[0], fore, 0.29, 0.28, V(-0.2, -1, -0.8));
      for (const [s, e, h] of [[SH[1], eR, grip], [SH[0], eL, fore]]) {
        b.limb(s, e, 0.066, 0.053, L.uni).limb(e, h, 0.052, 0.041, op ? L.uni : L.skin).ball(0.047, hand, h.x, h.y, h.z, [1.2, 1, 0.9], 12);
        if (op) { const d = new T.Vector3().subVectors(e, s).normalize().multiplyScalar(0.026), m = s.clone().lerp(e, 0.45); b.tube(m.clone().sub(d), m.clone().add(d), 0.068, 0.068, L.id, 16); }
      }
      b.flush(arms);
    }
    // free arms: civilians always, others only when a pose needs both hands
    U.free = () => {
      if (U.fa) return U.fa; U.fa = [];
      for (const i of [0, 1]) {
        const sh = new T.Group(), el = new T.Group(), q = new Parts(), sd = i ? 1 : -1; sh.position.set(0, 1.47 - Y, sd * 0.21); upper.add(sh); el.position.set(0, -0.285, sd * 0.02); sh.add(el);
        q.limb(V(0, 0, 0), V(0, -0.285, sd * 0.02), 0.064, 0.05, L.uni); if (op) q.tube(V(0, -0.11, sd * 0.008), V(0, -0.16, sd * 0.011), 0.066, 0.066, L.id, 16); q.flush(sh);
        q.limb(V(0, 0, 0), V(0, -0.25, 0), 0.049, 0.037, kind === 'c' ? L.skin : L.uni).ball(0.043, hand, 0, -0.29, 0, [0.85, 1.3, 0.7], 12).flush(el); U.fa.push(sh, el);
      }
      return U.fa;
    };
    if (kind === 'c') U.free();
    U.rifle = kind === 'c' ? null : arms; U.legs = legs; U.feet = feet; U.head = head; U.bob = bob; U.upper = upper; U.arms = arms; U.P = null;
    if (op && n) { const bd = badge(n, color); bd.position.set(0, 2.12, 0); g.add(bd); U.badge = bd; }
    if (kind === 'h') { const d = new T.Mesh(new T.OctahedronGeometry(0.13), mc(0xE5533D, 0.4, 0, { emissive: 0x7A1A10 })); d.scale.y = 1.35; d.position.y = 2.15; g.add(d); U.marker = d; }
    if (kind === 'c') { const d = new T.Mesh(rbox(0.18, 0.18, 0.18, 0.02), mc(0x63B97A, 0.4, 0, { emissive: 0x153D21 })); d.position.y = 2.1; g.add(d); U.marker = d; }
    if (op && color !== 0x5AA9E6 && !HUES[n]) { const d = new T.Mesh(new T.SphereGeometry(0.08, 12, 8), new T.MeshStandardMaterial({ color, emissive: new T.Color(color).multiplyScalar(0.3) })); d.position.y = 2.42; g.add(d); }
    const sh = new T.Mesh(new T.PlaneGeometry(1.15, 1.15), new T.MeshBasicMaterial({ map: puffTex(), color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; g.add(sh); U.blob = sh;
    return g;
  }
  // Moves a figure smoothly into a pose, with the walk from motion.js (m) on top. Upright poses put the feet on the ground
  // where m says and bend the legs to reach them; the others (kneel, prone, climb ...) set the joints directly.
  const UPRIGHT = { ready: 1, stand: 1, crouch: 1, shield: 1, hold: 1, hands: 1, talk: 1 }, HIPY = 0.93, SHIN = 0.42, ANKLE = 0.08;
  const _m = new T.Matrix4(), _b = new T.Matrix4(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _q3 = new T.Quaternion(), _e = new T.Euler(0, 0, 0, 'YZX'), _t = V(0, 0, 0), _x = V(0, 0, 0), _y = V(0, 0, 0), _z = V(0, 0, 0), _k = V(0, 0, 0), ZAX = V(0, 0, 1);
  function setPose(g, name, m, t, snap, level) {
    const U = g.userData, q = POSE[name] || POSE.stand; if (!U.P) { U.P = {}; for (const k of PKEYS) U.P[k] = q[k] || 0; U.w = m && UPRIGHT[name] ? 1 : 0; }
    const P = U.P, dt = g.userData.dt || 0.033, kk = snap ? 1 : 1 - Math.exp(-7 * dt); for (const k of PKEYS) P[k] += ((q[k] || 0) - P[k]) * kk;
    U.w += ((m && UPRIGHT[name] ? 1 : 0) - U.w) * (snap ? 1 : 1 - Math.exp(-9 * dt)); const W1 = U.w < 0.002 ? 0 : U.w > 0.998 ? 1 : U.w, go = m ? m.w * W1 : 0;
    const free = !!q.free || !U.rifle; if (free) U.free(); if (U.fa) for (const i of [0, 2]) U.fa[i].visible = free; if (U.rifle) U.rifle.visible = !free;
    const alt = name === 'climb' ? Math.sin(t * 4.5) : 0, br = Math.sin(t * 1.7 + g.id), lean = m ? -m.lean * W1 : 0, hips = m ? m.hips * W1 : 0;
    U.bob.position.set(P.dx, P.y + (m ? m.bob * W1 : 0), m ? m.lat * W1 : 0); U.bob.rotation.set(m ? m.roll * W1 : 0, -hips, P.lean + lean); // motion.js turns toward rising yaw, the figure's rotation.y the other way
    U.upper.rotation.set(m ? -m.roll * W1 * 0.6 : 0, hips, P.up + br * 0.008); U.upper.position.z = m ? -m.lat * W1 * 0.45 : 0;
    // the head stays level and looks into a turn before the body gets there; the weapon stays level too, and breathes
    U.head.rotation.set(0, m ? -m.head * W1 * 0.75 : 0, -lean * 0.8 - (UPRIGHT[name] ? P.up * 0.35 : 0)); U.comp = -lean; U.arms.position.y = 0.5 + br * 0.003 + Math.abs(m ? m.swing : 0) * W1 * 0.007; U.arms.rotation.y = (m ? m.swing * 0.012 * W1 : 0) + br * 0.002;
    const lg = U.legs, still = 1 - go * 0.75;
    lg[0].rotation.set(0, 0, P.h0 * still + alt * 0.4); lg[1].rotation.set(0, 0, P.k0 * still - alt * 0.4); lg[2].rotation.set(0, 0, P.h1 * still - alt * 0.4); lg[3].rotation.set(0, 0, P.k1 * still + alt * 0.4); for (const f of U.feet) f.rotation.set(0, 0, 0);
    if (W1) {
      g.updateMatrix(); U.bob.updateMatrix(); _b.multiplyMatrices(g.matrix, U.bob.matrix); _m.copy(_b).invert(); _q3.setFromRotationMatrix(_m);
      for (const i of [0, 1]) {
        const f = m.feet[i], h = P['h' + i], k = P['k' + i], off = f.rest * (0.44 * Math.sin(h) + 0.5 * Math.sin(h + k)) + 0.05, c = Math.cos(f.yaw), s = Math.sin(f.yaw), cy = Math.cos(m.yaw), sy = Math.sin(m.yaw);
        // roll over the toe or the heel; a deep crouch lifts the rear heel
        let pit = f.pitch - (off < -0.1 ? clamp((-off - 0.1) * 3.4, 0, 0.75) * f.rest : 0); const pv = pit < 0 ? 0.15 : -0.07, ax = off * cy + (pv - pv * Math.cos(pit)) * c, az = off * sy + (pv - pv * Math.cos(pit)) * s;
        _t.set(f.x + ax + ANKLE * Math.sin(-pit) * c, f.y + level + ANKLE * Math.cos(pit) - pv * Math.sin(pit), f.z + az + ANKLE * Math.sin(-pit) * s).applyMatrix4(_m);
        _t.x -= 0; _t.y -= HIPY; _t.z -= i ? 0.1 : -0.1; const L = Math.min(_t.length(), 0.44 + SHIN - 0.004), hip = lg[i * 2], knee = lg[i * 2 + 1], foot = U.feet[i]; _y.copy(_t).normalize().negate();
        // the knee points where the foot points
        _x.set(c, 0, s).applyQuaternion(_q3); _x.x += 0.8; _z.crossVectors(_x, _y).normalize();
        const in1 = Math.acos(clamp((0.44 * 0.44 + L * L - SHIN * SHIN) / (2 * 0.44 * L), -1, 1)), bend = Math.PI - Math.acos(clamp((0.44 * 0.44 + SHIN * SHIN - L * L) / (2 * 0.44 * SHIN), -1, 1));
        _k.copy(_y).applyAxisAngle(_z, in1); _x.crossVectors(_k, _z); _b.makeBasis(_x, _k, _z); _q.setFromRotationMatrix(_b);
        hip.quaternion.slerp(_q, W1); knee.rotation.set(0, 0, knee.rotation.z * (1 - W1) - bend * W1);
        _q2.setFromAxisAngle(ZAX, -bend); _q.multiply(_q2).invert(); _e.set(0, -f.yaw, pit); _q2.setFromEuler(_e); _q.multiply(_q3).multiply(_q2); foot.quaternion.slerp(_q, W1);
      }
    }
    if (U.fa && free) { const sw = q.free || !m ? 0 : m.swing * 0.42 * W1, el = Math.abs(sw) * 0.5; U.fa[0].rotation.z = P.s0 - sw + alt * 0.35; U.fa[1].rotation.z = P.e0 + el - alt * 0.3; U.fa[2].rotation.z = P.s1 + sw - alt * 0.35; U.fa[3].rotation.z = P.e1 + el + alt * 0.3; }
    const dy = P.lean ? -1.35 : P.y; if (U.badge) U.badge.position.y = 2.12 + dy; U.my = 2.1 + dy; U.cy = 1.38 + (P.lean < -1 ? -1.1 : P.y);
    U.blob.scale.x = P.lean ? 1.9 : 1;
  }
  function drone(color) {
    const g = new T.Group(), M = mats();
    const bodyM = new T.MeshStandardMaterial({ color: 0x2A3236, roughness: 0.5, metalness: 0.3 });
    const accent = new T.MeshStandardMaterial({ color, emissive: new T.Color(color).multiplyScalar(0.35), roughness: 0.4 });
    const b = new T.Mesh(new T.BoxGeometry(0.34, 0.1, 0.34), bodyM); b.castShadow = true; g.add(b);
    const cam = new T.Mesh(new T.SphereGeometry(0.06, 12, 8), accent); cam.position.set(0.18, -0.05, 0); g.add(cam);
    const rotors = [];
    for (const [x, z] of [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]]) {
      const arm = new T.Mesh(new T.BoxGeometry(0.42, 0.03, 0.04), bodyM); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(-z, x); g.add(arm);
      const r = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.012, 20), new T.MeshBasicMaterial({ color: 0xC9D3CC, transparent: true, opacity: 0.35 })); r.position.set(x, 0.06, z); g.add(r); rotors.push(r);
    }
    const light = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), new T.MeshBasicMaterial({ color })); light.position.set(-0.17, 0.05, 0); g.add(light);
    const sh = new T.Mesh(new T.CircleGeometry(0.35, 20), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false })); sh.rotation.x = -Math.PI / 2; g.userData.shadow = sh;
    g.userData.rotors = rotors; g.userData.isDrone = true; return g;
  }
  function dog(hostileDog) {
    const g = new T.Group();
    const fur = new T.MeshStandardMaterial({ color: hostileDog ? 0x5A4A3A : 0x6B4A2B, roughness: 0.9 });
    const dark = new T.MeshStandardMaterial({ color: 0x1E1A16, roughness: 0.8 });
    const vest = new T.MeshStandardMaterial({ color: 0x55603F, roughness: 0.85 });
    const body = new T.Mesh(new T.CapsuleGeometry(0.15, 0.5, 6, 12), fur); body.rotation.z = Math.PI / 2; body.position.y = 0.55; body.castShadow = true; g.add(body);
    const harness = new T.Mesh(new T.CylinderGeometry(0.165, 0.165, 0.3, 14), vest); harness.rotation.z = Math.PI / 2; harness.position.set(0.05, 0.56, 0); g.add(harness);
    const neck = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.22, 10), fur); neck.position.set(0.36, 0.7, 0); neck.rotation.z = -0.7; g.add(neck);
    const head = new T.Group(); head.position.set(0.46, 0.8, 0); g.add(head);
    head.add(new T.Mesh(new T.SphereGeometry(0.1, 12, 10), fur));
    const snout = new T.Mesh(new T.BoxGeometry(0.16, 0.08, 0.09), dark); snout.position.set(0.11, -0.03, 0); head.add(snout);
    for (const z of [-0.05, 0.05]) { const ear = new T.Mesh(new T.ConeGeometry(0.035, 0.11, 6), dark); ear.position.set(-0.01, 0.11, z); head.add(ear); }
    const tail = new T.Mesh(new T.CylinderGeometry(0.015, 0.03, 0.3, 6), fur); tail.position.set(-0.42, 0.62, 0); tail.rotation.z = 1.0; g.add(tail);
    const legs = [];
    for (const [x, z] of [[0.22, 0.08], [0.22, -0.08], [-0.22, 0.08], [-0.22, -0.08]]) {
      const hip = new T.Group(); hip.position.set(x, 0.5, z); g.add(hip);
      const leg = new T.Mesh(new T.CylinderGeometry(0.03, 0.025, 0.5, 8), fur); leg.position.y = -0.25; leg.castShadow = true; hip.add(leg);
      legs.push(hip);
    }
    g.userData.dlegs = legs; g.userData.tail = tail; g.userData.head = head; return g;
  }
  function setGhost(g, ghost) {
    g.traverse(o => { if (o.isMesh && o.material) { if (!o.userData.base) o.userData.base = { o: o.material.opacity, t: o.material.transparent }; o.material = o.material.clone(); o.material.transparent = ghost || o.userData.base.t; o.material.opacity = ghost ? 0.18 : o.userData.base.o; o.material.depthWrite = !ghost; } });
  }
  function fan(color, len, spread) {
    const geo = new T.CircleGeometry(len, 32, -spread / 2 * Math.PI / 180, spread * Math.PI / 180);
    const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide });
    const m = new T.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
    const edgeGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(len * Math.cos(-spread / 2 * Math.PI / 180), len * Math.sin(-spread / 2 * Math.PI / 180), 0), new T.Vector3(0, 0, 0), new T.Vector3(len * Math.cos(spread / 2 * Math.PI / 180), len * Math.sin(spread / 2 * Math.PI / 180), 0)]);
    const edge = new T.Line(edgeGeo, new T.LineBasicMaterial({ color, transparent: true, opacity: 0.5 })); m.add(edge);
    return m;
  }

  // ---------- props ----------
  // Each builder fills a group standing on y = 0 and facing +x. o = options from the scene.
  const GLASS = () => mc(0x1D2C34, 0.12, 0.35), RUB = () => mc(0x191B1C, 0.9), LAMP = () => mc(0xF3EBCB, 0.3, 0, { emissive: 0x4A4530 }), TAIL = () => mc(0x9A1D16, 0.35, 0, { emissive: 0x3A0805 });
  function wheel(b, x, y, z, r, w) { b.add(new T.CylinderGeometry(r, r, w, 22), RUB(), x, y, z, [Math.PI / 2, 0, 0]).add(new T.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 14), mc(0x8D9396, 0.4, 0.5), x, y, z, [Math.PI / 2, 0, 0]); }
  const PROP = {
    // solid building with windows: w x h x d
    bld(b, o) {
      const [w, h, d] = o.s, m = surf('facade').clone(); m.color.set(o.col || 0xFFFFFF); MC['b' + Math.random()] = m;
      const g = boxG(w, h, d), uv = g.attributes.uv, k = [d, d, 0, 0, w, w]; for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i; if (k[f]) uv.setX(j, uv.getX(j) / k[f] * Math.max(1, Math.round(k[f] / 3)) * 3); }
      b.add(g, m, 0, h / 2, 0); const R = surf('roof'), P = mc(0xB5AB99, 0.9);
      b.add(boxG(w - 0.3, 0.06, d - 0.3), R, 0, h + 0.03, 0); const ph = o.par === undefined ? 0.55 : o.par;
      if (ph) for (const s of [-1, 1]) b.box(w + 0.1, ph, 0.18, P, 0, h + ph / 2, s * (d / 2 - 0.04), undefined, 0.02).box(0.18, ph, d + 0.1, P, s * (w / 2 - 0.04), h + ph / 2, 0, undefined, 0.02);
      if (o.door) b.box(1.05, 2.1, 0.08, surf('wood'), o.door === true ? 0 : o.door, 1.05, d / 2 + 0.02, undefined, 0.02).box(1.25, 0.12, 0.14, P, o.door === true ? 0 : o.door, 2.17, d / 2 + 0.03, undefined, 0.02);
      if (o.unit) b.box(1.1, 0.8, 0.9, mc(0xA9AFB0, 0.6, 0.2), w * 0.22, h + 0.45, -d * 0.2, undefined, 0.04).add(new T.CylinderGeometry(0.55, 0.55, 1.1, 20), mc(0x2B2F31, 0.6), -w * 0.28, h + 0.6, d * 0.12);
    },
    car(b, o) {
      const c = mc(o.col || 0x7C8A93, 0.35, 0.35), G = GLASS();
      b.prof([[-2.15, 0.42], [2.1, 0.42], [2.18, 0.6], [2.1, 0.86], [1.05, 0.98], [-1.9, 1.02], [-2.2, 0.9]], 1.74, c, 0, 0, 0, 0.07).prof([[-1.62, 0.98], [1.0, 0.96], [0.32, 1.46], [-1.12, 1.48]], 1.5, G, 0, 0, 0, 0.05).prof([[-1.16, 1.44], [0.36, 1.42], [0.24, 1.52], [-1.04, 1.53]], 1.46, c, 0, 0, 0, 0.03);
      for (const z of [-0.74, 0.74]) { b.box(0.09, 0.5, 0.05, c, -0.32, 1.22, z, [0, 0, 0], 0.01).box(0.09, 0.13, 0.2, c, 0.72, 1.04, z * 1.28, undefined, 0.03).box(0.05, 0.14, 0.36, LAMP(), 2.15, 0.72, z * 0.78, undefined, 0.02).box(0.05, 0.14, 0.32, TAIL(), -2.2, 0.82, z * 0.8, undefined, 0.02); for (const x of [-1.35, 1.35]) wheel(b, x, 0.34, z * 1.1, 0.34, 0.22); }
      b.box(0.1, 0.16, 1.7, RUB(), 2.17, 0.47, 0, undefined, 0.04).box(0.1, 0.16, 1.7, RUB(), -2.2, 0.5, 0, undefined, 0.04);
    },
    pickup(b, o) {
      const c = mc(o.col || 0xB9B2A0, 0.4, 0.3), G = GLASS();
      b.prof([[-2.5, 0.55], [2.4, 0.55], [2.48, 0.8], [2.4, 1.08], [1.2, 1.14], [0.5, 1.14], [-2.5, 1.14]], 1.8, c, 0, 0, 0, 0.05).prof([[-0.75, 1.12], [1.15, 1.12], [0.6, 1.76], [-0.7, 1.78]], 1.6, G, 0, 0, 0, 0.05).prof([[-0.78, 1.72], [0.62, 1.7], [0.55, 1.82], [-0.72, 1.83]], 1.58, c, 0, 0, 0, 0.03).box(1.6, 0.06, 1.5, RUB(), -1.65, 1.17, 0, undefined, 0.01);
      for (const z of [-0.86, 0.86]) { b.box(1.75, 0.3, 0.07, c, -1.62, 1.28, z, undefined, 0.02).box(0.05, 0.16, 0.3, LAMP(), 2.44, 0.92, z * 0.8, undefined, 0.02).box(0.05, 0.16, 0.2, TAIL(), -2.53, 0.95, z * 0.88, undefined, 0.02); for (const x of [-1.55, 1.5]) wheel(b, x, 0.42, z, 0.42, 0.28); }
      b.box(0.07, 0.3, 1.75, c, -2.47, 1.28, 0, undefined, 0.02);
    },
    van(b, o) {
      const c = mc(o.col || 0xD8D9D4, 0.4, 0.2), G = GLASS();
      b.prof([[-2.6, 0.45], [2.45, 0.45], [2.55, 0.75], [2.45, 1.15], [1.55, 1.4], [1.0, 2.15], [-2.55, 2.2], [-2.65, 0.9]], 1.9, c, 0, 0, 0, 0.07).prof([[1.66, 1.38], [1.08, 2.02], [1.02, 2.02], [1.02, 1.38]], 1.93, G, 0, 0, 0, 0.01).box(0.05, 0.62, 1.55, G, 1.33, 1.74, 0, [0, 0, 0.7], 0.01).box(0.7, 0.55, 1.93, G, 0.55, 1.68, 0, undefined, 0.02);
      for (const z of [-0.9, 0.9]) { b.box(0.05, 0.18, 0.3, LAMP(), 2.52, 0.92, z * 0.8, undefined, 0.02).box(0.05, 0.3, 0.14, TAIL(), -2.66, 1.0, z * 0.9, undefined, 0.02); for (const x of [-1.6, 1.55]) wheel(b, x, 0.37, z, 0.37, 0.24); }
    },
    apc(b, o) {
      const c = mc(o.col || 0x7A7558, 0.75, 0.1), D = mc(0x5C5942, 0.8, 0.1);
      b.prof([[-3.3, 0.75], [2.7, 0.75], [3.5, 1.35], [2.3, 2.0], [-3.2, 2.12], [-3.45, 1.3]], 2.6, c, 0, 0, 0, 0.08).prof([[-1.0, 2.05], [1.05, 2.05], [0.85, 2.6], [-0.8, 2.66]], 1.5, D, -0.2, 0, 0, 0.09).tube(V(0.6, 2.36, 0), V(2.5, 2.42, 0), 0.055, 0.045, RUB(), 12).tube(V(2.3, 2.41, 0), V(2.62, 2.425, 0), 0.075, 0.075, RUB(), 12);
      b.box(0.05, 1.05, 1.5, D, -3.45, 1.45, 0, [0, 0, 0.12], 0.02).box(0.22, 0.3, 0.16, mc(0x2A3A2A, 0.6), -3.5, 1.75, 1.05, undefined, 0.02);
      for (const z of [-1.3, 1.3]) { for (const x of [-2.45, -1.0, 0.6, 2.05]) wheel(b, x, 0.55, z * 0.93, 0.55, 0.42); b.box(5.6, 0.1, 0.35, D, -0.3, 1.25, z * 1.0, undefined, 0.02).box(0.06, 0.16, 0.26, LAMP(), 3.05, 1.5, z * 0.7, undefined, 0.02).box(0.9, 0.32, 0.18, D, -1.8, 1.72, z * 1.02, undefined, 0.03); }
      b.tube(V(-2.6, 2.1, -0.9), V(-2.9, 3.6, -0.9), 0.012, 0.005, RUB(), 6);
    },
    // bus with the roof and near side cut away
    bus(b, o) {
      const c = mc(o.col || 0xC9A23C, 0.45, 0.15), G = GLASS(), W2 = 1.25, F = 0.85, I = mc(0x596067, 0.85), SE = mc(0x2F5673, 0.8);
      b.box(10.4, 0.5, 2.5, c, 0, 0.62, 0, undefined, 0.08).box(10.2, 0.05, 2.36, I, 0, F + 0.03, 0, undefined, 0);
      const post = (x, z) => b.box(0.09, 1.25, 0.07, c, x, F + 1.25, z, undefined, 0.01);
      b.box(10.3, 0.66, 0.08, c, 0, F + 0.33, -W2 + 0.04, undefined, 0.02).box(10.3, 0.14, 0.1, c, 0, F + 1.92, -W2 + 0.05, undefined, 0.03).box(10.3, 0.22, 0.08, c, 0, F + 0.11, W2 - 0.04, undefined, 0.02);
      for (let x = -5.1; x <= 5.11; x += 1.7) post(x, -W2 + 0.05); b.box(10.1, 1.2, 0.02, mc(0x4A6672, 0.1, 0.1, { transparent: true, opacity: 0.35, depthWrite: false }), 0, F + 1.26, -W2 + 0.05, undefined, 0);
      b.box(0.1, 0.75, 2.45, c, 5.15, F + 0.3, 0, undefined, 0.04).box(0.06, 1.2, 2.3, mc(0x4A6672, 0.1, 0.1, { transparent: true, opacity: 0.35, depthWrite: false }), 5.15, F + 1.28, 0, undefined, 0).box(0.1, 1.95, 1.3, c, -5.15, F + 0.95, -0.55, undefined, 0.04).box(0.12, 0.14, 2.45, c, 5.15, F + 1.92, 0, undefined, 0.03).box(0.12, 0.14, 2.45, c, -5.15, F + 1.92, 0, undefined, 0.03);
      for (let x = -3.6; x < 3.6; x += 1.02) for (const z of [-0.92, -0.45, 0.45, 0.92]) b.box(0.42, 0.1, 0.42, SE, x, F + 0.44, z, undefined, 0.04).box(0.1, 0.66, 0.42, SE, x - 0.2, F + 0.76, z, [0, 0, 0.12], 0.04).box(0.06, 0.4, 0.3, RUB(), x, F + 0.2, z, undefined, 0.01);
      b.box(0.45, 0.1, 0.45, RUB(), 4.1, F + 0.46, -0.7, undefined, 0.03).box(0.1, 0.7, 0.45, RUB(), 3.88, F + 0.8, -0.7, undefined, 0.03).add(new T.TorusGeometry(0.2, 0.02, 8, 24), RUB(), 4.62, F + 0.85, -0.7, [0, Math.PI / 2, 0]).box(0.4, 0.7, 2.2, RUB(), 4.9, F + 0.35, 0, undefined, 0.04);
      for (const z of [-1.12, 1.12]) for (const x of [-3.2, 3.3]) wheel(b, x, 0.5, z, 0.5, 0.3);
      for (const z of [-0.9, 0.9]) b.box(0.05, 0.2, 0.35, LAMP(), 5.21, 0.8, z, undefined, 0.02).box(0.05, 0.2, 0.25, TAIL(), -5.21, 0.8, z, undefined, 0.02);
    },
    heli(b, o, g) {
      const c = mc(o.col || 0x4B5346, 0.6, 0.15), G = GLASS();
      b.add(new T.SphereGeometry(1, 28, 18), c, 0.35, 1.75, 0, [0, 0, 0], [2.6, 1.05, 1.12]).ball(0.92, G, 1.75, 1.86, 0, [1.32, 0.86, 1.0], 24).box(2.3, 0.5, 1.2, c, -0.2, 2.75, 0, undefined, 0.2);
      b.tube(V(-1.6, 2.05, 0), V(-6.4, 2.5, 0), 0.5, 0.17, c, 18).prof([[-6.9, 2.4], [-6.1, 2.4], [-6.6, 3.8], [-7.1, 3.8]], 0.16, c, 0, 0, 0, 0.03).box(0.6, 0.06, 1.9, c, -5.7, 2.45, 0, undefined, 0.02).tube(V(0, 2.9, 0), V(0, 3.4, 0), 0.13, 0.09, RUB(), 12);
      for (const z of [-1, 1]) { b.box(1.5, 1.15, 0.05, RUB(), -0.35, 1.75, z * 1.07, [z * 0.08, 0, 0], 0.03).tube(V(-1.7, 0.08, z * 1.15), V(2.2, 0.08, z * 1.15), 0.055, 0.055, RUB(), 10).tube(V(2.2, 0.08, z * 1.15), V(2.55, 0.28, z * 1.15), 0.055, 0.045, RUB(), 10); for (const x of [-0.9, 1.2]) b.tube(V(x, 0.08, z * 1.15), V(x, 1.0, z * 0.65), 0.045, 0.045, RUB(), 8); }
      const r = new T.Group(); r.position.set(0, 3.42, 0); g.add(r); const q = new Parts(); for (const a of [0, 1, 2, 3]) q.add(boxG(5.2, 0.03, 0.26), RUB(), Math.cos(a * Math.PI / 2) * 2.7, 0, Math.sin(a * Math.PI / 2) * 2.7, [0, -a * Math.PI / 2, 0]); q.flush(r);
      const disc = new T.Mesh(new T.CircleGeometry(5.3, 48), new T.MeshBasicMaterial({ color: 0xDCE3E3, transparent: true, opacity: 0.13, depthWrite: false, side: T.DoubleSide })); disc.rotation.x = -Math.PI / 2; r.add(disc);
      const tr = new T.Group(); tr.position.set(-6.75, 3.3, 0.18); g.add(tr); const q2 = new Parts(); q2.box(1.7, 0.12, 0.03, RUB(), 0, 0, 0, undefined, 0.01).box(0.12, 1.7, 0.03, RUB(), 0, 0, 0, undefined, 0.01).flush(tr);
      if (o.spin !== 0) g.userData.spin = [[r, 'y', 17], [tr, 'z', 23]];
    },
    // airliner; the floor is about 3 m up
    plane(b, o) {
      const c = mc(0xE4E7E8, 0.35, 0.2), B = mc(0x31577C, 0.4, 0.15), G = GLASS(), Y = 3.5;
      b.tube(V(-7, Y, 0), V(8, Y, 0), 1.9, 1.9, c, 32).ball(1.9, c, 8, Y, 0, [1.75, 1, 1], 30).tube(V(-7, Y, 0), V(-14.5, Y + 0.95, 0), 1.9, 0.5, c, 28).prof([[-15, Y + 1], [-11.4, Y + 1.5], [-13.8, Y + 6.4], [-15.6, Y + 6.4]], 0.28, B, 0, 0, 0, 0.06);
      const wing = s => { const h = new T.Shape([[2.6, 0], [-1.6, 0], [-5.2, 12], [-3.8, 12]].map(p => new T.Vector2(...p))), q = new T.ExtrudeGeometry(h, { depth: 0.22, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }); b.add(q, mc(0xC4CACC, 0.4, 0.25), 0.6, Y - 0.9, s * 1.3, [s > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], [1, 1, 1]); }; wing(1); wing(-1);
      for (const s of [-1, 1]) { b.tube(V(0.6, Y - 1.75, s * 5), V(3.8, Y - 1.75, s * 5), 0.85, 0.95, B, 24).tube(V(3.8, Y - 1.75, s * 5), V(3.86, Y - 1.75, s * 5), 0.8, 0.8, RUB(), 24).box(1.1, 0.7, 0.16, c, 1.4, Y - 1.1, s * 5, undefined, 0.04).box(2.3, 0.12, 4.4, c, -13.4, Y + 1.35, s * 2.2, [0, s * 0.3, 0], 0.04);
        for (let x = -5.6; x < 7.2; x += 0.62) b.add(new T.CircleGeometry(0.14, 10), G, x, Y + 0.42, s * 1.872, [s > 0 ? -0.2 : 0.2, s > 0 ? 0 : Math.PI, 0]);
        for (const x of [7.7, -6.5]) b.box(0.95, 1.95, 0.05, B, x, Y - 0.02, s * 1.88, undefined, 0.02); }
      b.box(0.9, 0.42, 1.9, G, 10.15, Y + 0.62, 0, [0, 0, -0.55], 0.12); for (const [x, z] of [[8.2, 0], [-1.2, 2], [-1.2, -2]]) b.tube(V(x, Y - 1.6, z), V(x, 0.5, z), 0.1, 0.1, mc(0x9AA0A2, 0.4, 0.5), 10).add(new T.CylinderGeometry(0.5, 0.5, 0.6, 20), RUB(), x, 0.5, z, [Math.PI / 2, 0, 0]);
    },
    boat(b, o) {
      const c = mc(o.col || 0x3B4145, 0.7), D = mc(0x5B6266, 0.8);
      for (const z of [-0.85, 0.85]) b.tube(V(-2.6, 0.45, z), V(1.6, 0.5, z), 0.28, 0.28, c, 18).ball(0.28, c, -2.6, 0.45, z).tube(V(1.6, 0.5, z), V(3.0, 0.72, z * 0.12), 0.28, 0.24, c, 18).ball(0.28, c, 1.6, 0.5, z);
      b.ball(0.25, c, 3.0, 0.72, 0).box(4.6, 0.08, 1.4, D, -0.3, 0.3, 0, undefined, 0.02).box(0.7, 0.75, 0.6, D, -0.9, 0.7, 0, undefined, 0.06).box(0.55, 0.85, 0.5, RUB(), -2.85, 0.75, 0, undefined, 0.1).tube(V(-2.95, 0.4, 0), V(-3.0, -0.3, 0), 0.1, 0.08, RUB(), 10);
    },
    ship(b, o) {
      const c = mc(0x35464F, 0.6, 0.2), R = mc(0x7C3028, 0.7), W_ = mc(0xD9DDD9, 0.55, 0.1), L_ = o.len || 26;
      b.prof([[-L_ / 2, 0.2], [L_ / 2 - 3, 0.2], [L_ / 2 + 1.6, 4.6], [-L_ / 2 - 0.4, 4.2]], 6, c, 0, 0, 0, 0.12).box(L_ - 1.5, 0.35, 6.06, R, -0.9, 0.28, 0, undefined, 0.05).add(boxG(L_ - 0.8, 0.08, 5.6), surf('steel'), -0.4, 4.3, 0);
      const x = -L_ / 2 + 4; b.box(5.4, 2.7, 5.2, W_, x, 5.65, 0, undefined, 0.06).box(4.6, 2.5, 4.6, W_, x - 0.2, 8.2, 0, undefined, 0.06).box(0.08, 0.7, 4.2, GLASS(), x + 2.12, 8.75, 0, undefined, 0.02).box(5.2, 0.14, 5.4, W_, x, 9.5, 0, undefined, 0.03).tube(V(x - 1.6, 9.4, 0), V(x - 1.9, 11.6, 0), 0.6, 0.5, R, 18).tube(V(x + 0.8, 9.5, 0), V(x + 0.8, 13, 0), 0.06, 0.04, W_, 8);
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) b.add(new T.CylinderGeometry(0.2, 0.2, 0.05, 14), GLASS(), x - 1.6 + k * 1.6, 6.1, s * 2.62, [Math.PI / 2, 0, 0]);
      for (let k = 0; k < 3; k++) b.box(3, 1.3, 4, mc([0xA4502F, 0x3F6E7C, 0x7D8449][k], 0.7), x + 6.6 + k * 4.1, 4.98, 0, undefined, 0.03);
      for (const s of [-1, 1]) { for (let q = -L_ / 2 + 7; q < L_ / 2; q += 1.5) b.tube(V(q, 4.3, s * 2.85), V(q, 5.25, s * 2.85), 0.025, 0.025, W_, 6); for (const y of [4.8, 5.25]) b.tube(V(-L_ / 2 + 7, y, s * 2.85), V(L_ / 2 - 0.4, y, s * 2.85), 0.025, 0.025, W_, 6); }
    },
    chute(b, o) {
      const m = new T.MeshStandardMaterial({ color: o.col || 0x8E9468, roughness: 0.9, side: T.DoubleSide }); MC['c' + Math.random()] = m;
      b.add(new T.SphereGeometry(2.6, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), m, 0, 3.6, 0, [0, 0, 0], [1, 0.75, 1]); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; b.tube(V(Math.cos(a) * 2.42, 4.32, Math.sin(a) * 2.42), V(0, 1.55, 0), 0.012, 0.012, RUB(), 4); }
    },
    tree(b, o) { const k = o.k || 1; b.tube(V(0, 0, 0), V(0.1, 2 * k, 0), 0.16 * k, 0.09 * k, mc(0x5B4632, 0.95), 9); for (const [x, y, z, r, c] of [[0, 2.7, 0, 1.05, 0x5F6F3D], [0.6, 2.3, 0.35, 0.72, 0x6E7D47], [-0.55, 2.35, -0.3, 0.75, 0x56663A], [0.1, 3.3, -0.25, 0.7, 0x718049]]) b.add(new T.IcosahedronGeometry(r * k, 2), mc(c, 1), x * k, y * k, z * k, [r, r * 2, 0], [1, 0.85, 1]); },
    crate(b, o) { const [w, h, d] = o.s || [0.8, 0.8, 0.8], m = surf('wood'), e = mc(0x6E5236, 0.85); b.box(w, h, d, m, 0, h / 2, 0, undefined, 0); for (const y of [0.05, h - 0.05]) b.box(w + 0.03, 0.09, d + 0.03, e, 0, y, 0, undefined, 0.01); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.08, h, 0.08, e, x * (w / 2 - 0.02), h / 2, z * (d / 2 - 0.02), undefined, 0.01); },
    barrel(b, o) { const c = mc(o.col || 0x3F6276, 0.5, 0.3); b.add(new T.CylinderGeometry(0.29, 0.29, 0.88, 24), c, 0, 0.44, 0); for (const y of [0.03, 0.3, 0.6, 0.86]) b.add(new T.TorusGeometry(0.292, 0.014, 6, 26), c, 0, y, 0, [Math.PI / 2, 0, 0]); },
    table(b, o) { const [w, h, d] = o.s || [1.4, 0.75, 0.8]; b.box(w, 0.05, d, surf('wood'), 0, h - 0.025, 0, undefined, 0.01); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.06, h - 0.05, 0.06, mc(0x5C4430, 0.8), x * (w / 2 - 0.07), (h - 0.05) / 2, z * (d / 2 - 0.07), undefined, 0.01); },
    sofa(b, o) { const c = mc(o.col || 0x6A6F63, 0.95), w = o.w || 1.9; b.box(w, 0.25, 0.82, c, 0, 0.24, 0, undefined, 0.06).box(w, 0.5, 0.22, c, 0, 0.55, -0.32, [-0.12, 0, 0], 0.08); for (const s of [-1, 1]) b.box(0.2, 0.42, 0.82, c, s * (w / 2 - 0.1), 0.4, 0, undefined, 0.08).box(w / 2 - 0.24, 0.15, 0.56, mc(0x7D8274, 0.95), s * (w / 4 - 0.09), 0.43, 0.08, undefined, 0.05); },
    bed(b, o) { b.box(2.0, 0.28, 1.4, surf('wood'), 0, 0.2, 0, undefined, 0.02).box(1.94, 0.2, 1.34, mc(0xD8D5CB, 0.95), 0, 0.42, 0, undefined, 0.07).box(1.3, 0.08, 1.4, mc(o.col || 0x5E7488, 0.95), 0.32, 0.53, 0, undefined, 0.04).box(0.07, 0.85, 1.4, surf('wood'), -1.0, 0.43, 0, undefined, 0.02); for (const z of [-0.33, 0.33]) b.box(0.36, 0.12, 0.52, mc(0xEFEDE6, 0.95), -0.72, 0.56, z, undefined, 0.05); },
    cupboard(b, o) { const h = o.h || 1.9, w = o.w || 1.1; b.box(w, h, 0.5, surf('wood'), 0, h / 2, 0, undefined, 0.012).box(0.015, h - 0.16, 0.02, RUB(), 0, h / 2, 0.25, undefined, 0.002); for (const s of [-1, 1]) b.box(0.02, 0.16, 0.03, mc(0xA9A08A, 0.4, 0.5), s * 0.06, h * 0.52, 0.27, undefined, 0.006); },
    rug(b, o) { const [w, d] = o.s || [2, 1.4]; b.box(w, 0.015, d, mc(o.col || 0x7E3B33, 1), 0, 0.012, 0, undefined, 0.004).box(w * 0.84, 0.016, d * 0.78, mc(0xB59A6B, 1), 0, 0.015, 0, undefined, 0.004).box(w * 0.74, 0.017, d * 0.64, mc(o.col || 0x7E3B33, 1), 0, 0.018, 0, undefined, 0.004); },
    kitchen(b, o) { const w = o.w || 2.2; b.box(w, 0.86, 0.6, mc(0xB8B4A6, 0.8), 0, 0.43, 0, undefined, 0.01).box(w + 0.04, 0.05, 0.64, mc(0x4B4E50, 0.4), 0, 0.885, 0, undefined, 0.01).box(0.5, 0.03, 0.36, mc(0x8E979A, 0.3, 0.6), -w * 0.2, 0.905, 0, undefined, 0.01); for (let k = 0; k < 4; k++) b.box(w / 4 - 0.03, 0.72, 0.02, mc(0xC9C5B7, 0.75), -w / 2 + w / 8 + k * w / 4, 0.44, 0.305, undefined, 0.006); },
    sandbags(b, o) { const n = o.n || 5, c = [mc(0x9C8A66, 1), mc(0x8C7B5A, 1)]; for (let r = 0; r < (o.rows || 4); r++) for (let k = 0; k < n; k++) b.box(0.52, 0.2, 0.3, c[(k + r) % 2], (k - (n - 1) / 2) * 0.5 + (r % 2 ? 0.2 : 0), 0.1 + r * 0.175, 0, undefined, 0.09); },
    jersey(b, o) { const L_ = o.len || 3; const m = surf('roof'); const s = new T.Shape([[-0.3, 0], [0.3, 0], [0.26, 0.12], [0.12, 0.36], [0.08, 0.85], [-0.08, 0.85], [-0.12, 0.36], [-0.26, 0.12]].map(p => new T.Vector2(...p))), g = new T.ExtrudeGeometry(s, { depth: L_, bevelEnabled: false }); g.translate(0, 0, -L_ / 2); b.add(g, m, 0, 0, 0, [0, Math.PI / 2, 0]); },
    well(b) { b.add(new T.CylinderGeometry(0.75, 0.8, 0.75, 26, 1, true), surf('roof'), 0, 0.37, 0).add(new T.TorusGeometry(0.72, 0.09, 8, 28), mc(0x9B988E, 0.95), 0, 0.76, 0, [Math.PI / 2, 0, 0]).add(new T.CircleGeometry(0.68, 26), mc(0x07090A, 1), 0, 0.5, 0, [-Math.PI / 2, 0, 0]); for (const s of [-1, 1]) b.box(0.09, 1.5, 0.09, surf('wood'), s * 0.72, 1.4, 0, undefined, 0.01); b.tube(V(-0.8, 2.05, 0), V(0.8, 2.05, 0), 0.05, 0.05, surf('wood'), 10); },
    pen(b, o) { const [w, d] = o.s || [3, 2.4], m = surf('wood'); for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) b.box(0.08, 1, 0.08, m, -w / 2 + k * w / 4, 0.5, s * d / 2, undefined, 0.01); for (const y of [0.4, 0.8]) { for (const s of [-1, 1]) b.box(w, 0.07, 0.04, m, 0, y, s * d / 2, undefined, 0.01).box(0.04, 0.07, d, m, s * w / 2, y, 0, undefined, 0.01); } b.box(w * 0.9, 0.05, d * 0.9, mc(0xA88F58, 1), 0, 0.03, 0, undefined, 0.02); for (const [x, z] of [[-0.6, 0.2], [0.5, -0.4]]) { b.add(new T.CapsuleGeometry(0.24, 0.5, 6, 12), mc(0xE8E2D2, 1), x, 0.6, z, [0, 0, Math.PI / 2]).ball(0.14, mc(0x3A332C, 0.9), x + 0.52, 0.76, z, [1.2, 1, 0.8]); for (const a of [-0.22, 0.22]) for (const c of [-0.1, 0.1]) b.tube(V(x + a, 0.45, z + c), V(x + a, 0.04, z + c), 0.035, 0.03, mc(0x3A332C, 0.9), 6); } },
    rubble(b, o) { const n = o.n || 26, R = o.r || 1.3; let s = 11 + n; const q = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < n; k++) { const a = q() * 7, r = Math.sqrt(q()) * R, z = 0.12 + q() * 0.3; b.add(boxG(z * 1.4, z, z), k % 3 ? surf('roof') : mc(0x9A6248, 0.95), Math.cos(a) * r, z * 0.3 + (R - r) * 0.18, Math.sin(a) * r, [q() * 3, q() * 3, q() * 3]); } },
    rubbish(b) { let s = 5; const q = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 16; k++) { const a = q() * 7, r = q() * 0.95; b.ball(0.2 + q() * 0.17, mc([0x23272A, 0x3D4A3B, 0x6B6A62, 0x2F3C4C][k % 4], 0.6), Math.cos(a) * r, 0.16 + (0.95 - r) * 0.35, Math.sin(a) * r, [1.1, 0.8, 1], 10); } },
    // low hill or block of ground cut open: w x h x d, top at y = 0
    soil(b, o) { const [w, h, d] = o.s; b.add(boxG(w, h, d), surf('earth'), 0, -h / 2, 0); },
    slab(b, o) { const [w, h, d] = o.s; b.add(boxG(w, h, d), surf(o.m || 'roof'), 0, h / 2, 0); },
    block(b, o) { const [w, h, d] = o.s; b.add(rbox(w, h, d, o.bev || 0.03), o.m ? surf(o.m) : mc(o.col || 0x8A9296, o.rough || 0.8), 0, h / 2, 0); },
    // round or arched tunnel lining, open towards the viewer
    pipe(b, o) { const m = (o.m ? surf(o.m) : mc(o.col || 0x8C8A80, 0.95)).clone(); m.side = T.DoubleSide; MC['p' + Math.random()] = m; const L_ = o.len || 6, r = o.r || 1.2, a = o.open === undefined ? 1.75 : o.open; b.add(new T.CylinderGeometry(r, r, L_, 30, 1, true, a / 2 + (o.turn || 0), Math.PI * 2 - a), m, 0, 0, 0, [0, 0, Math.PI / 2]); },
    ladder(b, o) { const h = o.h || 4, m = mc(0x9AA1A3, 0.45, 0.5), t = o.tilt || 0; for (const z of [-0.23, 0.23]) b.tube(V(0, 0, z), V(t, h, z), 0.026, 0.026, m, 8); for (let y = 0.25; y < h; y += 0.3) b.tube(V(t * y / h, y, -0.23), V(t * y / h, y, 0.23), 0.017, 0.017, m, 6); },
    rope(b, o) { b.tube(V(0, 0, 0), V(0, o.h || 5, 0), o.r || 0.03, o.r || 0.03, mc(o.col || 0x5D6A45, 0.95), 8); },
    pole(b, o) { b.tube(V(0, 0, 0), V(0, o.h || 2, 0), 0.016, 0.012, RUB(), 8).box(0.16, 0.1, 0.03, mc(0x9FD3E6, 0.1, 0.4, { emissive: 0x1D4450 }), 0.05, (o.h || 2) + 0.03, 0, [0, 0, 0.5], 0.01); },
    door(b, o) { const w = o.w || 0.95; b.box(w, 2.02, 0.055, o.col ? mc(o.col, 0.7) : surf('wood'), w / 2, 1.01, 0, undefined, 0.01).ball(0.035, mc(0xB9AC83, 0.3, 0.7), w - 0.09, 1.0, 0.055, undefined, 10); },
    hatch(b, o) { const [w, d] = o.s || [0.9, 0.9]; b.box(w, 0.06, d, surf(o.m || 'wood'), 0, 0.03, 0, undefined, 0.01).add(new T.TorusGeometry(0.07, 0.013, 6, 16), RUB(), w * 0.3, 0.075, 0, [Math.PI / 2, 0, 0]); },
    hole(b, o) { const [w, d] = o.s || [0.9, 0.9]; b.add(boxG(w, 0.012, d), mc(0x050607, 1), 0, 0.012, 0); for (const s of [-1, 1]) b.box(w + 0.16, 0.07, 0.08, surf('wood'), 0, 0.035, s * (d / 2 + 0.04), undefined, 0.01).box(0.08, 0.07, d, surf('wood'), s * (w / 2 + 0.04), 0.035, 0, undefined, 0.01); },
    net(b, o) { const [w, d] = o.s; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = 'rgba(60,72,48,.95)'; x.lineWidth = 7; x.strokeRect(0, 0, 64, 64); const t = wrapTex(new T.CanvasTexture(c), 0.22), m = new T.MeshStandardMaterial({ map: t, transparent: true, side: T.DoubleSide, roughness: 1, depthWrite: false }); MC['n' + Math.random()] = m; const g = new T.PlaneGeometry(w, d, 10, 8), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { u.setXY(i, p.getX(i), p.getY(i)); p.setZ(i, -0.35 * Math.cos(p.getX(i) / w * Math.PI) * Math.cos(p.getY(i) / d * Math.PI)); } g.computeVertexNormals(); b.add(g, m, 0, 0, 0, [-Math.PI / 2, 0, 0]); },
    stick(b, o) { const c = colOf(o.col || 'g'); b.add(new T.CapsuleGeometry(0.022, 0.2, 4, 10), new T.MeshBasicMaterial({ color: c }), 0, 0.03, 0, o.up ? [0, 0, 0] : [0, 0, Math.PI / 2]); },
    mark(b, o) { const c = colOf(o.col || 'g'); b.box(0.42, 0.42, 0.02, new T.MeshBasicMaterial({ color: c }), 0, 0, 0, undefined, 0.01); },
    screen(b, o) { const [w, h] = o.s || [2.4, 2.3]; const m = mc(o.col || 0x8A5C52, 0.95); for (let k = 0; k < 12; k++) b.add(new T.CylinderGeometry(w / 22, w / 20, h, 8), m, -w / 2 + w / 24 + k * w / 12, h / 2, 0); b.tube(V(-w / 2 - 0.1, h + 0.03, 0), V(w / 2 + 0.1, h + 0.03, 0), 0.025, 0.025, RUB(), 8); },
    engine(b) { b.box(0.8, 0.55, 0.6, mc(0x6F7679, 0.45, 0.5), 0, 0.5, 0, undefined, 0.05).box(0.6, 0.16, 0.5, mc(0x3A3F41, 0.5, 0.4), 0, 0.84, 0, undefined, 0.04); for (const x of [-0.22, 0, 0.22]) b.tube(V(x, 0.6, 0.3), V(x, 0.4, 0.42), 0.05, 0.05, mc(0x8B5A3C, 0.6, 0.4), 10); b.add(new T.CylinderGeometry(0.17, 0.17, 0.07, 20), RUB(), 0.45, 0.5, 0, [0, 0, Math.PI / 2]).box(1, 0.22, 0.75, surf('wood'), 0, 0.11, 0, undefined, 0.01); },
    robot(b) { const c = mc(0x5E6458, 0.7); b.box(0.7, 0.2, 0.4, c, 0, 0.24, 0, undefined, 0.05).tube(V(-0.1, 0.34, 0), V(0.25, 0.8, 0), 0.03, 0.025, RUB(), 8).box(0.13, 0.1, 0.12, RUB(), 0.3, 0.82, 0, undefined, 0.02); for (const z of [-0.26, 0.26]) b.box(0.85, 0.22, 0.13, RUB(), 0, 0.14, z, undefined, 0.1); },
    lamp(b) { b.box(1.2, 0.06, 0.16, new T.MeshBasicMaterial({ color: 0xFFF3CF }), 0, 0, 0, undefined, 0.02); },
    rock(b, o) { const k = o.k || 1; b.add(new T.IcosahedronGeometry(k, 1), mc(o.col || 0x7C7468, 1), 0, k * 0.3, 0, [k, k * 2, 0], [1.2, 0.8, 1]); },
    train(b, o) { const c = mc(0xAEB6BA, 0.35, 0.4); b.box(9, 2.5, 2.3, c, 0, 1.7, 0, undefined, 0.25).box(9.02, 0.3, 2.32, mc(0x2F6A8A, 0.4), 0, 1.0, 0, undefined, 0.05); for (let x = -3.6; x < 4; x += 1.45) b.box(1.05, 0.85, 2.34, GLASS(), x, 2.05, 0, undefined, 0.05); b.box(8.4, 0.4, 1.9, RUB(), 0, 0.3, 0, undefined, 0.05); },
    shieldp(b) { shieldParts(b); },
  };
  function shieldParts(b) { b.box(0.05, 1.2, 0.66, mc(0x23282B, 0.55, 0.2), 0, 0, 0, undefined, 0.02).box(0.055, 0.16, 0.36, mc(0x86B4C4, 0.1, 0.2, { emissive: 0x0C2028 }), 0.003, 0.38, 0, undefined, 0.01).box(0.02, 0.14, 0.42, mc(0xD5DAD8, 0.6), 0.03, 0.08, 0, undefined, 0.004); }
  function addProps(root, list, dyn) {
    for (const [type, x, y, z, rot, o = {}] of list || []) {
      const g = new T.Group(), b = new Parts(); PROP[type](b, o, g); b.flush(g); g.position.set(x, y, z); g.rotation.y = -(rot || 0) * Math.PI / 180; root.add(g);
      if (o.t) g.userData.t = o.t; if (o.mv || g.userData.spin) dyn.push({ g, mv: o.mv, spin: g.userData.spin, y });
    }
  }
  // flat ground surfaces: [material, x, z, width, depth, y]
  function addFloors(root, list, dyn) {
    for (const [m, x, z, w, d, y = 0.004] of list || []) {
      const g = new T.PlaneGeometry(w, d), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
      const p = new T.Mesh(g, surf(m)); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = true; root.add(p); if (m === 'water') dyn.push({ water: p.material });
    }
  }
  // ---------- teaching marks: zones, arrows, beams, rings, smoke, lines ----------
  const glowM = (c, op, o) => new T.MeshBasicMaterial(Object.assign({ color: colOf(c), transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide }, o || {}));
  function addMarks(root, S, dyn) {
    const put = (o, t, ord = 3) => { if (t) o.userData.t = t; o.renderOrder = ord; o.traverse(q => { q.renderOrder = ord; }); root.add(o); return o; };
    for (const [x, y, z, w, d, c, t, op] of S.zones || []) { const m = new T.Mesh(d ? new T.PlaneGeometry(w, d) : new T.CircleGeometry(w, 44), glowM(c, op || 0.34)); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.03, z); put(m, t); const e = new T.LineLoop(new T.BufferGeometry().setFromPoints(d ? [V(-w / 2, -d / 2, 0), V(w / 2, -d / 2, 0), V(w / 2, d / 2, 0), V(-w / 2, d / 2, 0)] : Array.from({ length: 44 }, (_, k) => V(Math.cos(k / 7) * w, Math.sin(k / 7) * w, 0))), new T.LineBasicMaterial({ color: colOf(c) })); m.add(e); }
    for (const [x, y, z, w, h, d, c, t, op] of S.vols || []) { const m = new T.Mesh(new T.BoxGeometry(w, h, d), glowM(c, op || 0.2)); m.position.set(x, y + h / 2, z); put(m, t); m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry), new T.LineBasicMaterial({ color: colOf(c) }))); }
    for (const [pts, c, t, r = 0.055] of S.arrows || []) {
      const P = pts.map(p => V(...p)), a = P[P.length - 2], b = P[P.length - 1], g = new T.Group(), dir = new T.Vector3().subVectors(b, a).normalize(), end = b.clone().addScaledVector(dir, -r * 5), mat = glowM(c, 0.95);
      const path = P.length > 2 ? new T.CatmullRomCurve3([...P.slice(0, -1), end], false, 'catmullrom', 0.25) : new T.LineCurve3(a, end); g.add(new T.Mesh(new T.TubeGeometry(path, 40, r, 8), mat));
      const h = new T.Mesh(new T.ConeGeometry(r * 3.2, r * 7, 18), mat); h.position.copy(end).addScaledVector(dir, r * 2.6); h.quaternion.setFromUnitVectors(V(0, 1, 0), dir); g.add(h); put(g, t, 5);
    }
    for (const [a, b, spread, c, t, op] of S.beams || []) { const A = V(...a), B = V(...b), d = new T.Vector3().subVectors(B, A), L = d.length(), g = new T.ConeGeometry(Math.tan(spread * Math.PI / 360) * L, L, 30, 1, true); g.translate(0, -L / 2, 0); const m = new T.Mesh(g, glowM(c, op || 0.2)); m.position.copy(A); m.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize()); put(m, t); }
    for (const [x, y, z, r, c, t] of S.rings || []) { const m = new T.Mesh(new T.RingGeometry(r * 0.86, r, 48), glowM(c, 0.95)); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.045, z); put(m, t, 4); dyn.push({ ring: m }); }
    for (const [x, y, z, r, c, t] of S.waves || []) for (const k of [0, 1, 2]) { const m = new T.Mesh(new T.TorusGeometry(r, 0.025, 6, 44), glowM(c, 0.8)); m.position.set(x, y, z); m.rotation.x = Math.PI / 2; put(m, t, 4); dyn.push({ wave: m, k }); }
    for (const [pts, c, t] of S.lines || []) { const m = new T.Line(new T.BufferGeometry().setFromPoints(pts.map(p => V(...p))), new T.LineDashedMaterial({ color: colOf(c), dashSize: 0.25, gapSize: 0.14 })); m.computeLineDistances(); put(m, t, 4); }
    for (const [x, y, z, w, h, d, t, col] of S.smoke || []) { const g = new T.Group(); let s = 3; const q = () => (s = (s * 16807) % 2147483647) / 2147483647, m = new T.SpriteMaterial({ map: puffTex(), color: col || 0xDDE0DE, transparent: true, opacity: 0.55, depthWrite: false }); for (let k = 0; k < 34; k++) { const p = new T.Sprite(m); p.position.set((q() - 0.5) * w, q() * h, (q() - 0.5) * d); p.scale.setScalar(1.2 + q() * 1.4); p.userData.fx = 1; g.add(p); } g.position.set(x, y, z); put(g, t, 6); dyn.push({ smoke: g }); }
    for (const [x, y, z, t] of S.blasts || []) { const g = new T.Group(), m = new T.SpriteMaterial({ map: puffTex(), color: 0xFFB04A, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), p = new T.Sprite(m); p.userData.fx = 1; g.add(p); g.position.set(x, y, z); put(g, [t, t + 0.7], 7); dyn.push({ blast: p, at: t }); }
  }
  function stepDyn(dyn, t) {
    for (const d of dyn) {
      if (d.mv) { const p = d.mv; let i = 0; while (i < p.length - 2 && t > p[i + 1][0]) i++; const a = p[i], b = p[i + 1] || a, k = ease(clamp((t - a[0]) / Math.max(1e-6, b[0] - a[0]))); d.g.position.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k); if (a[4] !== undefined) d.g.rotation.y = -((a[4] + ((b[4] === undefined ? a[4] : b[4]) - a[4]) * k)) * Math.PI / 180; }
      if (d.spin) for (const [o, ax, v] of d.spin) o.rotation[ax] = t * v;
      if (d.ring) d.ring.scale.setScalar(1 + 0.09 * Math.sin(t * 5));
      if (d.wave) { const k = (t * 0.7 + d.k / 3) % 1; d.wave.scale.setScalar(0.25 + k * 1.1); d.wave.material.opacity = 0.85 * (1 - k); }
      if (d.water && d.water.map) d.water.map.offset.set(t * 0.012, Math.sin(t * 0.4) * 0.02);
      if (d.smoke) d.smoke.children.forEach((s, i) => { s.position.x += Math.sin(t * 0.5 + i) * 0.0015; });
      if (d.blast) { const k = clamp((t - d.at) / 0.7); d.blast.scale.setScalar(0.4 + k * 3); d.blast.material.opacity = 1 - k; }
    }
  }
  // ---------- finishing pass: contact shadows, glow and film colour ----------
  function finisher(renderer) {
    const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); rt.depthTexture = new T.DepthTexture(4, 4); rt.depthTexture.type = T.UnsignedIntType;
    const u = { tC: { value: rt.texture }, tD: { value: rt.depthTexture }, iP: { value: new T.Matrix4() }, px: { value: new T.Vector2() }, pr: { value: 1 }, ao: { value: 1 } };
    const mat = new T.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `
      varying vec2 vUv; uniform sampler2D tC, tD; uniform mat4 iP; uniform vec2 px; uniform float pr, ao;
      vec3 vp(vec2 q){ vec4 p = iP * vec4(vec3(q, texture2D(tD, q).x) * 2. - 1., 1.); return p.xyz / p.w; }
      void main(){
        vec4 c = texture2D(tC, vUv); vec3 P = vp(vUv), glow = vec3(0.); float occ = 0.;
        vec3 l = P - vp(vUv - vec2(px.x, 0.)), r = vp(vUv + vec2(px.x, 0.)) - P, d = P - vp(vUv - vec2(0., px.y)), t = vp(vUv + vec2(0., px.y)) - P;
        vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(t.z) ? d : t));
        float a0 = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584)))) * 6.283, R = clamp(pr * .55 / max(.5, -P.z), px.y * 3., .12);
        for (int i = 0; i < 14; i++) {
          float k = (float(i) + .5) / 14., a = a0 + float(i) * 2.4; vec2 q = vUv + vec2(cos(a) * px.x / px.y, sin(a)) * R * sqrt(k);
          vec3 v = vp(q) - P; float L = length(v); occ += max(0., dot(N, v) / max(L, 1e-4) - .12) * smoothstep(1.1, .2, L); glow += max(texture2D(tC, q).rgb - 1.15, 0.);
        }
        float sky = step(.99999, texture2D(tD, vUv).x);
        c.rgb *= mix(1. - ao * min(.75, occ / 14. * 1.9), 1., sky); c.rgb += glow / 14. * .5;
        float g = dot(c.rgb, vec3(.2126, .7152, .0722)); c.rgb = mix(vec3(g), c.rgb, 1.1) * mix(vec3(.96, 1., 1.05), vec3(1.05, 1., .95), smoothstep(.05, .7, g));
        vec2 e = vUv - .5; c.rgb *= 1. - dot(e, e) * .42;
        gl_FragColor = vec4(c.rgb, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat); quad.frustumCulled = false; const s2 = new T.Scene(); s2.add(quad); const c2 = new T.Camera(), sz = new T.Vector2();
    return {
      draw(sc, cam) { renderer.getDrawingBufferSize(sz); if (rt.width !== sz.x || rt.height !== sz.y) rt.setSize(sz.x, sz.y); u.px.value.set(1 / sz.x, 1 / sz.y); u.iP.value.copy(cam.projectionMatrixInverse); u.pr.value = 1 / Math.tan(cam.fov * Math.PI / 360) * 0.5; renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.render(s2, c2); },
      dispose() { rt.depthTexture.dispose(); rt.dispose(); mat.dispose(); quad.geometry.dispose(); },
    };
  }

  // ---------- builders ----------
  function wallBox(parent, x1, z1, x2, z2, h, th, y0 = 0, mat) {
    const M = mats(), dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz);
    if (L < 0.01) return;
    const m = new T.Mesh(boxG(L + th, h, th), mat || M.wall);
    m.position.set((x1 + x2) / 2, y0 + h / 2, (z1 + z2) / 2); m.rotation.y = -Math.atan2(dz, dx);
    m.castShadow = true; m.receiveShadow = true; m.userData.wall = { nx: -dz / L, nz: dx / L, h }; parent.add(m);
    const cap = new T.Mesh(new T.BoxGeometry(L + th, 0.02, th), M.wallTop); cap.position.set(m.position.x, y0 + h + 0.01, m.position.z); cap.rotation.y = m.rotation.y; m.userData.cap = cap; cap.userData.capOf = m; parent.add(cap);
    if (h > 1 && y0 % FLOOR_H < 0.05) { const ao = new T.Mesh(new T.PlaneGeometry(L + th, th + 1.1), new T.MeshBasicMaterial({ map: aoTex(), transparent: true, depthWrite: false, opacity: 0.8 })); ao.rotation.set(-Math.PI / 2, 0, m.rotation.y); ao.position.set(m.position.x, y0 + 0.011, m.position.z); parent.add(ao); }
    return m;
  }
  // wall with real openings: [[from, to, 'd' | 'w' | 'g'], ...] in metres from the first point (door, window, open gap)
  function openWall(parent, x1, z1, x2, z2, ops, h, th, y0 = 0) {
    const L = Math.hypot(x2 - x1, z2 - z1), at = d => [x1 + (x2 - x1) * d / L, z1 + (z2 - z1) * d / L], ang = -Math.atan2(z2 - z1, x2 - x1), b = new Parts(), F = surf('wood'); let cur = 0;
    const seg = (a, c, hh, y) => { const p = at(a), q = at(c), e = th / 2; if (c - a > 0.02) { const m = wallBox(parent, ...at(a + (a > 0 ? e : 0)), ...at(c - (c < L ? e : 0)), hh, th, y); if (m) m.userData.wall.part = 1; } };
    for (const [a, c, k] of ops) {
      seg(cur, a, h, y0); cur = c; const top = k === 'g' ? h : k === 'd' ? 2.06 : 2.1, low = k === 'w' ? 0.95 : 0; if (h - top > 0.05) seg(a, c, h - top, y0 + top); if (low) seg(a, c, low, y0);
      if (k === 'g') continue; const q = new T.Group(), m = at((a + c) / 2), w = c - a; q.position.set(m[0], y0, m[1]); q.rotation.y = ang; parent.add(q);
      for (const s of [-1, 1]) b.box(0.07, top - low, th + 0.05, F, s * (w / 2 - 0.035), (top + low) / 2, 0, undefined, 0.01); b.box(w, 0.07, th + 0.05, F, 0, top - 0.035, 0, undefined, 0.01); if (low) b.box(w + 0.1, 0.06, th + 0.14, F, 0, low, 0, undefined, 0.01).box(0.05, top - low, 0.05, F, 0, (top + low) / 2, 0, undefined, 0.01);
      b.flush(q); q.userData.frame = 1;
    }
    seg(cur, L, h, y0);
  }
  const W = (x, y) => [(x - 240) * PX, (y - 150) * PX];
  function roomSegs(r) {
    const [x, y, w, h, ds] = r; const doors = (ds || '').split(',').filter(Boolean).map(d => { const [side, rg] = d.split(':'); const [a, b] = rg.split('-').map(Number); return { side, a: Math.min(a, b), b: Math.max(a, b) }; });
    const out = [];
    const side = (k, fixed, lo, hi, horiz) => {
      const ds2 = doors.filter(d => d.side === k).sort((p, q) => p.a - q.a); let cur = lo;
      for (const d of ds2) { out.push(horiz ? [cur, fixed, d.a, fixed] : [fixed, cur, fixed, d.a]); cur = d.b; }
      out.push(horiz ? [cur, fixed, hi, fixed] : [fixed, cur, fixed, hi]);
    };
    side('t', y, x, x + w, true); side('b', y + h, x, x + w, true); side('l', x, y, y + h, false); side('r', x + w, y, y + h, false);
    return out;
  }
  const planeM = (w, d) => { const g = new T.PlaneGeometry(w, d), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d); return g; };
  function doorFrames(root, r) {
    const [x, y, w, h, ds] = r, F = surf('wood');
    for (const s of (ds || '').split(',').filter(Boolean)) {
      const [side, rg] = s.split(':'), [p, q] = rg.split('-').map(Number), a = Math.min(p, q), c = Math.max(p, q), wd = (c - a) * PX; if (wd > 1.75) continue;
      const hz = side === 't' || side === 'b', fx = side === 't' ? y : side === 'b' ? y + h : side === 'l' ? x : x + w, [cx, cz] = hz ? W((a + c) / 2, fx) : W(fx, (a + c) / 2), g = new T.Group(), b = new Parts();
      for (const k of [-1, 1]) b.box(0.08, 2.1, 0.27, F, k * (wd / 2 - 0.02), 1.05, 0, undefined, 0.012); b.box(wd + 0.06, 0.09, 0.27, F, 0, 2.12, 0, undefined, 0.012).box(wd - 0.1, 0.012, 0.24, mc(0x4A3A2A, 0.9), 0, 0.008, 0, undefined, 0);
      b.flush(g); g.position.set(cx, 0, cz); if (!hz) g.rotation.y = Math.PI / 2; root.add(g);
    }
  }
  // low furniture along the walls, only where nobody walks, looks or shoots, so it never changes the lesson
  function furnish(root, S) {
    const txt = JSON.stringify([S.labels, S.caps, S.boxes, S.bubbles]).toLowerCase(); if (S.mass || S.plain || (S.roofs || []).length || /street|court|compound|tunnel|junction|chamber|alley|ship|deck|corridor|hallway|passage|roof|smoke|village|yard|cordon|vehicle|tower/.test(txt)) return;
    const pts = []; for (const a of S.actors || []) { for (let i = 0; i < a.p.length; i++) { const p = a.p[i], q = a.p[i + 1] || p; for (let k = 0; k <= 6; k++) pts.push(W(p[1] + (q[1] - p[1]) * k / 6, p[2] + (q[2] - p[2]) * k / 6)); } }
    for (const s of S.shots || []) for (let k = 0; k <= 10; k++) pts.push(W(s[1] + (s[3] - s[1]) * k / 10, s[2] + (s[4] - s[2]) * k / 10));
    for (const b of S.boxes || []) pts.push(W(b[0] + b[2] / 2, b[1] + b[3] / 2)); for (const l of S.labels || []) if (l[0] === null) pts.push(W(l[2], l[3]));
    let n = 0;
    for (const r of S.rooms || []) {
      const [x0, z0] = W(r[0], r[1]), w = r[2] * PX, d = r[3] * PX; if (Math.min(w, d) < 3.6 || Math.max(w, d) > 10) continue;
      const doors = roomDoors(r), kit = [['sofa', 1.0, {}], ['table', 0.85, { s: [1.3, 0.74, 0.7] }], ['cupboard', 0.6, { h: 0.95, w: 1.2 }], ['crate', 0.9, {}]], used = [];
      for (const [i, [wx, wz, rot]] of [[0.5, 0, 0], [1, 0.5, 90], [0.5, 1, 180], [0.75, 0, 0], [0.25, 1, 180], [1, 0.25, 90]].entries()) {
        if (used.length >= 2) break; const [type, half, o] = kit[(n + used.length) % kit.length], px = x0 + clamp(wx * w, 0.55, w - 0.55), pz = z0 + clamp(wz * d, 0.55, d - 0.55);
        const far = (qx, qz, m) => { const along = rot === 90 ? Math.max(0, Math.abs(qz - pz) - half) : Math.max(0, Math.abs(qx - px) - half), across = rot === 90 ? Math.max(0, Math.abs(qx - px) - 0.42) : Math.max(0, Math.abs(qz - pz) - 0.42); return Math.hypot(along, across) > m; };
        if (!pts.every(p => far(p[0], p[1], 0.62)) || !doors.every(p => far(p[0], p[1], 1.0)) || !used.every(p => far(p[0], p[1], 1.3))) continue;
        used.push([px, pz]); addProps(root, [[type, px, 0, pz, rot, o]], []);
      }
      n++;
    }
  }
  const roomDoors = r => (r[4] || '').split(',').filter(Boolean).map(s => { const [side, rg] = s.split(':'), m = rg.split('-').map(Number).reduce((a, b) => a + b) / 2; return side === 't' ? W(m, r[1]) : side === 'b' ? W(m, r[1] + r[3]) : side === 'l' ? W(r[0], m) : W(r[0] + r[2], m); });
  function buildPlan(root, S) {
    const M = mats();
    let night = false;
    for (const r of S.rooms || []) {
      const [x, y, w, h] = r; const [cx, cz] = W(x + w / 2, y + h / 2);
      const f = new T.Mesh(planeM(w * PX, h * PX), M.floor); f.rotation.x = -Math.PI / 2; f.position.set(cx, 0.006, cz); f.receiveShadow = true; root.add(f);
      for (const sgm of roomSegs(r)) { const [a, b] = W(sgm[0], sgm[1]), [c, d] = W(sgm[2], sgm[3]); wallBox(root, a, b, c, d, WALL_H, 0.2); }
      doorFrames(root, r);
    }
    furnish(root, S);
    for (const ri of S.roofs || []) {
      const [x, y, w, h] = S.rooms[ri]; const [cx, cz] = W(x + w / 2, y + h / 2);
      const rf = new T.Mesh(new T.BoxGeometry(w * PX + 0.2, 0.18, h * PX + 0.2), new T.MeshStandardMaterial({ color: 0x9AA8A3, roughness: 0.9, transparent: true, opacity: 0.82 }));
      rf.position.set(cx, WALL_H + 0.09, cz); rf.castShadow = true; root.add(rf);
    }
    for (const w of S.walls || []) {
      const [a, b] = W(w[0], w[1]), [c, d] = W(w[2], w[3]); const thin = w[4] && w[4] <= 2;
      wallBox(root, a, b, c, d, thin ? 0.12 : WALL_H, thin ? 0.08 : 0.2);
    }
    for (const f of S.fills || []) {
      if (f.col === '#000') { night = true; continue; }
      const shape = new T.Shape(f.pts.map(([x, y]) => { const [a, b] = W(x, y); return new T.Vector2(a, -b); }));
      const geo = new T.ShapeGeometry(shape);
      const mat = new T.MeshBasicMaterial({ color: colOf(f.col || 'y'), transparent: true, opacity: Math.min(0.55, (f.op || 0.14) * (f.col === 'm' ? 1.4 : 2.6)), depthWrite: false });
      const m = new T.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.014; m.userData.t = f.t; m.renderOrder = 1; root.add(m);
      if (f.col === 'm' && S.mass) { // buildings beside a street: give them mass
        const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        if ((x1 - x0) * (y1 - y0) > 3000 && f.pts.length === 4) {
          const [cx, cz] = W((x0 + x1) / 2, (y0 + y1) / 2);
          const hgt = 3.2 + ((x0 * 7 + y0 * 3) % 3) * 3.2;
          addProps(root, [['bld', cx, 0, cz, 0, { s: [(x1 - x0) * PX - 0.3, hgt, (y1 - y0) * PX - 0.3], par: 0.3 }]], []);
        }
      }
    }
    for (const l of S.thin || []) {
      const [a, b] = W(l[0], l[1]), [c, d] = W(l[2], l[3]);
      const geo = new T.BufferGeometry().setFromPoints([new T.Vector3(a, 0.03, b), new T.Vector3(c, 0.03, d)]);
      const mat = l[6] ? new T.LineDashedMaterial({ color: colOf(l[4] || 'm'), dashSize: 0.18, gapSize: 0.12 }) : new T.LineBasicMaterial({ color: colOf(l[4] || 'm') });
      const ln = new T.Line(geo, mat); if (l[6]) ln.computeLineDistances(); root.add(ln);
      if ((l[5] || 0) >= 4 && (l[4] === 'w' || !l[4])) wallBox(root, a, b, c, d, 1.6, 0.1); // ladders and light walls drawn as low structures
    }
    for (const bx of S.boxes || []) {
      const [cx, cz] = W(bx[0] + bx[2] / 2, bx[1] + bx[3] / 2); const lbl = (bx[4] || '').toLowerCase();
      const hgt = lbl.includes('tower') ? 9 : lbl.includes('vehicle') ? 1.9 : lbl.includes('aircraft') ? 2.6 : lbl.includes('stairs') ? 0.3 : 1.0;
      const bw = bx[2] * PX, bd = bx[3] * PX, veh = lbl.includes('vehicle') || lbl === 'car' || lbl === 'truck';
      if (veh && Math.max(bw, bd) > 1.4) { const kk = Math.max(bw, bd) / 4.4; const g = new T.Group(); root.add(g); addProps(g, [['car', 0, 0, 0, bd > bw ? 90 : 0, {}]], []); g.position.set(cx, 0, cz); g.scale.setScalar(clamp(kk, 0.6, 1.4)); }
      else if (lbl.includes('aircraft')) { const g = new T.Group(); root.add(g); addProps(g, [['heli', 0, 0, 0, bd > bw ? 90 : 0, { spin: 0 }]], []); g.position.set(cx, 0, cz); g.scale.setScalar(clamp(Math.max(bw, bd) / 7, 0.35, 1)); }
      else if (lbl === 'pickup') addProps(root, [['van', cx, 0, cz, bd > bw ? 90 : 0, {}]], []);
      else addProps(root, [lbl.includes('tower') ? ['bld', cx, 0, cz, 0, { s: [bw, hgt, bd], par: 0.3 }] : ['block', cx, 0, cz, 0, { s: [bw, hgt, bd], m: lbl.includes('stair') ? 'roof' : 'wood', bev: 0.02 }]], []);
      if (bx[4]) { const sp = textSprite(bx[4], '#EEF2EC'); sp.position.set(cx, hgt + 0.5, cz); root.add(sp); }
    }
    for (const lb of S.labels || []) {
      if (lb[0] !== null) continue;
      const [a, b] = W(lb[2], lb[3]); const sp = textSprite(lb[4], '#' + colOf(lb[5] || 'i').toString(16).padStart(6, '0'), { scale: 0.0078 });
      sp.position.set(a, 2.75, b); root.add(sp);
    }
    for (const mk of S.marks || []) {
      const [a, b] = W(mk[1], mk[2]); const sp = textSprite(mk[3] === 'x' ? '✕' : '✓ clear', mk[3] === 'x' ? '#E5533D' : '#63B97A', { size: 40 });
      sp.position.set(a, 2.9, b); sp.userData.t0 = mk[0]; root.add(sp);
    }
    return { night };
  }

  // ---------- multi-level builder (m3 spec, metres) ----------
  // m3 = { levels: n, w, d, open: 'front' | 'none', rooms: [[lv, x, z, w, d]], walls: [[lv, x1, z1, x2, z2, h?]], stairs: [[lv, x, z, w, len, dir]],
  //        holes: [[lv, x, z, w, d]], extra: [{box:[x,y,z,w,h,d], label}], ladder: [x1,z1,y1,x2,z2,y2], night: bool }
  function buildM3(root, S, dyn) {
    const M = mats(), F = S.fh || FLOOR_H;
    const slab = (lv) => {
      const y = lv * F, holes = (S.holes || []).filter(h => h[0] === lv);
      const sh = new T.Shape(); sh.moveTo(-S.w / 2, -S.d / 2); sh.lineTo(S.w / 2, -S.d / 2); sh.lineTo(S.w / 2, S.d / 2); sh.lineTo(-S.w / 2, S.d / 2); sh.closePath();
      for (const [, hx, hz, hw, hd] of holes) { const p = new T.Path(); p.moveTo(hx - hw / 2, hz - hd / 2); p.lineTo(hx - hw / 2, hz + hd / 2); p.lineTo(hx + hw / 2, hz + hd / 2); p.lineTo(hx + hw / 2, hz - hd / 2); p.closePath(); sh.holes.push(p); }
      const m = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }), M.slab); m.rotation.x = Math.PI / 2; m.position.y = y; m.castShadow = m.receiveShadow = true; root.add(m);
    };
    for (let lv = (S.basement ? -1 : 0); lv < S.levels; lv++) {
      const y = lv * F;
      if (lv !== 0 || S.basement) slab(lv);
      // outer walls: back and left always; right and front unless the cut-away is open
      const hW = F - 0.22;
      if (S.noOuter) continue;
      wallBox(root, -S.w / 2, -S.d / 2, S.w / 2, -S.d / 2, hW, 0.24, y);
      wallBox(root, -S.w / 2, -S.d / 2, -S.w / 2, S.d / 2, hW, 0.24, y);
      if (S.open !== 'front') wallBox(root, -S.w / 2, S.d / 2, S.w / 2, S.d / 2, hW, 0.24, y);
      if (!S.openRight) wallBox(root, S.w / 2, -S.d / 2, S.w / 2, S.d / 2, hW, 0.24, y);
      else { const low = new T.Mesh(new T.BoxGeometry(0.24, 0.3, S.d), M.wall); low.position.set(S.w / 2, y + 0.15, 0); root.add(low); }
      if (S.open === 'front') { const kerb = new T.Mesh(new T.BoxGeometry(S.w, 0.3, 0.24), M.wall); kerb.position.set(0, y + 0.15, S.d / 2); root.add(kerb); }
    }
    // roof slab
    if (!S.noRoof) slab(S.levels);
    for (const w of S.walls || []) { const [lv, x1, z1, x2, z2, h, y0] = w; wallBox(root, x1, z1, x2, z2, h || (F - 0.22), w[7] || 0.16, lv * F + (y0 || 0)); }
    for (const st of S.stairs || []) {
      const [lv, x, z, w, len, dir] = st; const n = 14, rise = F / n, run = len / n;
      for (let i = 0; i < n; i++) {
        const s = new T.Mesh(new T.BoxGeometry(dir === 'x' ? run : w, rise * (i + 1), dir === 'x' ? w : run), M.step);
        const off = -len / 2 + run * (i + 0.5);
        s.position.set(dir === 'x' ? x + off : x, lv * F + rise * (i + 1) / 2, dir === 'x' ? z : z + off); s.castShadow = s.receiveShadow = true; root.add(s);
      }
    }
    for (const e of S.extra || []) {
      const [x, y, z, w, h, d] = e.box;
      const zmat = e.zone ? new T.MeshBasicMaterial({ color: colOf(e.zone), transparent: true, opacity: e.op || 0.16, depthWrite: false }) : null;
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), zmat || (e.dark ? M.dark : M.box)); if (zmat) m.renderOrder = 3; m.position.set(x, y + h / 2, z); if (!zmat) m.castShadow = m.receiveShadow = true; m.userData.t = e.t; root.add(m);
      if (e.label) { const sp = textSprite(e.label, '#EEF2EC'); sp.position.set(x, y + h + 0.5, z); root.add(sp); }
    }
    for (const lb of S.labels || []) { const sp = textSprite(lb[3], '#' + colOf(lb[4] || 'i').toString(16).padStart(6, '0')); sp.position.set(lb[0], lb[1], lb[2]); if (lb[5] !== undefined) sp.userData.t = [lb[5], lb[6]]; root.add(sp); }
    for (const [lv, x1, z1, x2, z2, ops, h, y0, th] of S.wo || []) openWall(root, x1, z1, x2, z2, ops, h || (F - 0.22), th || 0.2, lv * F + (y0 || 0));
    addFloors(root, S.floors, dyn); addProps(root, S.props, dyn); addMarks(root, S, dyn);
    if (S.ladder) {
      const [x1, z1, y1, x2, z2, y2] = S.ladder; const g = new T.Group();
      const L = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
      for (const off of [-0.22, 0.22]) { const r = new T.Mesh(new T.BoxGeometry(0.05, L, 0.05), M.gun); r.position.set(off, L / 2, 0); g.add(r); }
      for (let i = 1; i < L / 0.3; i++) { const r = new T.Mesh(new T.BoxGeometry(0.44, 0.03, 0.03), M.gun); r.position.set(0, i * 0.3, 0); g.add(r); }
      g.position.set(x1, y1, z1); g.lookAt(x2, y1, z2); g.rotateX(Math.atan2(Math.hypot(x2 - x1, z2 - z1), y2 - y1)); root.add(g);
    }
    // ground outside
    return { night: !!S.night };
  }

  // ---------- view ----------
  let cur = null;
  // White phosphor tubes: grey with the faint blue of the real thing.
  const WP = 'grayscale(1) sepia(1) hue-rotate(167deg) saturate(1.35) brightness(1.2) contrast(1.12)';
  function supported() {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
  }
  function mount(host, scene, opts = {}) {
    unmount();
    // opts.stage: a full-bleed scene driven from outside (the home page scrolls it). No buttons, no dragging.
    // { light, live(): draw at all?, at(dt): time, view(t, home, centre of the team, aspect): camera }
    const SG = opts.stage || null;
    const M = mats();
    const isM3 = !!scene.m3;
    // a card scene shown in 3D captions each step with its card
    const items = scene.d === 'cards' && scene.s && scene.s.items, steps = items && items.map((c, i) => [i ? i * 2.4 : 0, i === items.length - 1 ? 99 : (i + 1) * 2.4, c[0] + (c[1] ? ': ' + c[1].split('. ')[0].replace(/\.$/, '').replace(/^([A-Z])(?=[a-z])/, m => m.toLowerCase()) : '')]);
    const S = isM3 ? scene.m3 : (scene.s3 || scene.s);
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: !!opts.keep, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const stage = document.createElement('div'); stage.className = 'stage3d'; host.appendChild(stage); stage.appendChild(renderer.domElement);
    const sc = new T.Scene(); sc.background = new T.Color(0x101A1D); sc.fog = new T.Fog(0xC4CDCF, 45, 150);
    const pm = new T.PMREMGenerator(renderer), env = pm.fromEquirectangular(sky()); pm.dispose(); sc.environment = env.texture; const dyn = [];
    const cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
    const root = new T.Group(); sc.add(root);
    // ground and grid
    const ground = new T.Mesh(planeM(320, 320), M.ground); ground.rotation.x = -Math.PI / 2; ground.position.y = isM3 && S.gy !== undefined ? S.gy : isM3 && S.basement ? -FLOOR_H - 0.01 : -0.001; if (isM3 && S.noGround) ground.visible = false; ground.receiveShadow = true; sc.add(ground);
    const grid = new T.GridHelper(80, 80, 0x3A4D52, 0x22333A); grid.position.y = ground.position.y + 0.003; grid.material.transparent = true; grid.material.opacity = 0.45; sc.add(grid);
    const info = isM3 ? buildM3(root, S, dyn) : buildPlan(root, S);
    if (!isM3 && S.blasts) addMarks(root, { blasts: S.blasts }, dyn); // a breach on a plan scene: flash at the door, in metres like the 3D scenes
    const sceneLabels = []; root.traverse(o => { if (o.isSprite && o.userData.lab) sceneLabels.push(o); });
    const solids = []; root.traverse(o => { if (o.isMesh && (!o.material.transparent || (o.userData && o.userData.wall))) solids.push(o); });
    const night = info.night;
    // lights
    const hemi = new T.HemisphereLight(0xDDE8F2, 0x1A2326, 1.15); sc.add(hemi);
    const sun = new T.DirectionalLight(0xFFF3E0, 2.1); sun.position.set(-9, 16, 7); const b0 = new T.Box3().setFromObject(root), bs = b0.getSize(new T.Vector3()), bc = b0.getCenter(new T.Vector3()), sr = clamp(Math.max(bs.x, bs.z, bs.y) * 0.62 + 1, 7, 40); sun.position.multiplyScalar(Math.max(1, sr / 12)).add(new T.Vector3(bc.x, 0, bc.z)); sun.target.position.set(bc.x, 0, bc.z); sc.add(sun.target); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); const sh = sun.shadow.camera; sh.left = -sr; sh.right = sr; sh.top = sr; sh.bottom = -sr; sh.near = 1; sh.far = 140; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    sc.add(sun); const fill = new T.DirectionalLight(0x9CC2E8, 0.45); fill.position.set(8, 6, -10); sc.add(fill);
    // actors
    const actors = [];
    for (const a of S.actors || []) {
      const kind = a.k || 'o', color = kind === 'h' ? 0xC8473A : kind === 'c' ? 0x5AA56E : colOf(a.col || 'b');
      const g = a.drone ? drone(kind === 'h' ? 0xE5533D : 0xE8C547) : a.dog ? dog(kind === 'h') : figure(kind, kind === 'o' && !a.col ? hueOf(a.n) : color, a.n); root.add(g);
      if (a.drone) root.add(g.userData.shadow);
      let cone = null;
      const coneLen = a.cone ? a.cone * (isM3 ? 1 : PX) : 0;
      const myHue = kind === 'o' && !a.col ? hueOf(a.n) : color;
      if (a.shield) { const q = new T.Group(); const sb = new Parts(); shieldParts(sb); sb.flush(q); q.position.set(0.52, 1.0, 0); q.rotation.z = a.tip ? 0 : 0.03; g.add(q); g.userData.shield = q; }
      if (coneLen) { cone = fan(a.drone ? 0xE8C547 : kind === 'h' ? 0xE5533D : (a.ccol ? colOf(a.ccol) : myHue), coneLen, a.spread || (kind === 'h' ? 24 : 30)); cone.position.y = a.drone ? -(a.alt || 3.2) + 0.06 : 1.38; if (a.drone && a.air) { cone.position.y = -0.1; cone.rotation.y = 0.5; } g.add(cone); }
      let lamp = null;

      const ring = new T.Mesh(new T.RingGeometry(0.55, 0.66, 40), new T.MeshBasicMaterial({ color: 0xE5533D, transparent: true, opacity: 0.85, depthWrite: false, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; g.add(ring);
      actors.push({ a, g, cone, ring, kind, ghost: null, base: kind === 'c' ? 'stand' : 'ready' });
    }
    // ----- night equipment: weapon lights (torch), IR lasers (NVG) -----
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); return t; })();
    const ops = actors.filter(A => A.kind === 'o' && !A.a.drone && A.g.userData.rifle);
    const wallList = []; root.traverse(o => { if (o.isMesh && o.userData && o.userData.wall) wallList.push(o); });
    const ray = new T.Raycaster();
    for (const A of ops) {
      const rifle = A.g.userData.rifle, muzzle = new T.Object3D(); muzzle.position.set(0.82, -0.07, 0.07); rifle.add(muzzle); A.muzzle = muzzle;
      const spread = (A.a.spread || 30) * Math.PI / 180;
      const spot = new T.SpotLight(0xFFF1D6, 0, 22, clamp(spread / 2, 0.16, 0.7), 0.45, 1.0); spot.position.set(0, 0, 0); muzzle.add(spot);
      const tgt = new T.Object3D(); tgt.position.set(4, -0.35, 0); muzzle.add(tgt); spot.target = tgt;
      spot.visible = false; spot.shadow.mapSize.set(512, 512); spot.shadow.bias = -0.002; A.spot = spot;
      const beamGeo = new T.ConeGeometry(Math.tan(clamp(spread / 2, 0.16, 0.7)) * 5, 5, 24, 1, true); beamGeo.translate(0, -2.5, 0); beamGeo.rotateZ(Math.PI / 2);
      const beam = new T.Mesh(beamGeo, new T.MeshBasicMaterial({ color: 0xFFF1D6, transparent: true, opacity: 0.032, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      beam.position.set(0, 0, 0); beam.rotation.z = -0.07; muzzle.add(beam); A.beam = beam;
      const core = new T.Mesh(new T.BoxGeometry(1, 0.007, 0.007).translate(0.5, 0, 0), new T.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      const halo = new T.Mesh(new T.BoxGeometry(1, 0.04, 0.04).translate(0.5, 0, 0), new T.MeshBasicMaterial({ color: 0xD6EAFF, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false }));
      muzzle.add(core); muzzle.add(halo); A.laser = [core, halo];
      const dot = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: 0xFFFFFF, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); dot.scale.set(0.28, 0.28, 1); root.add(dot); A.dot = dot;
    }
    // ----- points of domination: where each operator ends up inside a room -----
    const pods = [];
    if (!isM3) for (const A of ops) {
      const p = A.a.p; if (!p || p.length < 2 || !/^[1-4]$/.test(String(A.a.n || ""))) continue;
      const last = p[p.length - 1], first = p[0]; if (Math.hypot(last[1] - first[1], last[2] - first[2]) < 20) continue;
      const inRoom = (S.rooms || []).some(r => last[1] > r[0] + 4 && last[1] < r[0] + r[2] - 4 && last[2] > r[1] + 4 && last[2] < r[1] + r[3] - 4); if (!inRoom) continue;
      const [px, pz] = W(last[1], last[2]);
      const hc = hueOf(A.a.n);
      const ring = new T.Mesh(new T.RingGeometry(0.42, 0.52, 40), new T.MeshBasicMaterial({ color: hc, transparent: true, opacity: 0.9, depthWrite: false, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(px, 0.03, pz); root.add(ring);
      const fill = new T.Mesh(new T.CircleGeometry(0.42, 40), new T.MeshBasicMaterial({ color: hc, transparent: true, opacity: 0.14, depthWrite: false })); fill.rotation.x = -Math.PI / 2; fill.position.set(px, 0.028, pz); root.add(fill);
      const lb = textSprite('POD ' + (A.a.n || ''), '#' + hc.toString(16).padStart(6, '0'), { scale: 0.0046, size: 40, border: 'rgba(90,169,230,0.6)', depthTest: true }); lb.position.set(px + 0.55, 0.32, pz + 0.55); root.add(lb);
      // planned route on the floor
      const pts = []; for (let k = 0; k <= 40; k++) { const tt = p[0][0] + (last[0] - p[0][0]) * k / 40; const q = kf(p, tt); const [qx, qz] = W(q[0], q[1]); pts.push(new T.Vector3(qx, 0.035, qz)); }
      const route = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineDashedMaterial({ color: hc, dashSize: 0.16, gapSize: 0.12, transparent: true, opacity: 0.75 })); route.computeLineDistances(); root.add(route);
      pods.push(route);
      pods.push(ring, fill, lb);
    }
    const shots = (S.shots || []).map(s => {
      const geo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
      const line = new T.Line(geo, new T.LineBasicMaterial({ color: 0xFFF1B0 })); line.visible = false; root.add(line);
      const fl = new T.PointLight(0xFFD27A, 0, 6, 2); root.add(fl);
      const fx = new T.Sprite(new T.SpriteMaterial({ map: puffTex(), color: 0xFFC45E, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); fx.userData.fx = 1; fx.visible = false; root.add(fx); return { s, line, fl, fx };
    });
    const timedFills = []; root.traverse(o => { if (o.userData && o.userData.t) timedFills.push(o); });
    const walls = []; root.traverse(o => { if (o.userData && o.userData.wall && (o.userData.wall.h > 1 || o.userData.wall.part)) { o.material = o.material.clone(); o.material.transparent = true; walls.push(o); } });
    function cutaway() {
      const cx = cam.position.x - view.tx, cz = cam.position.z - view.tz, cl = Math.hypot(cx, cz) || 1;
      for (const w of walls) {
        const dx = w.position.x - view.tx, dz = w.position.z - view.tz;
        const along = (dx * cx + dz * cz) / cl;
        const ww = w.userData.wall, facing = Math.abs(ww.nx * cx / cl + ww.nz * cz / cl);
        const near = !S.solid && along > 1.2 && facing > 0.35 && view.el < 1.25;
        const target = near ? 0.12 : 1;
        w.material.opacity += (target - w.material.opacity) * 0.25;
        w.castShadow = w.material.opacity > 0.6; w.material.depthWrite = w.material.opacity > 0.6;
        if (w.userData.cap) w.userData.cap.visible = w.material.opacity > 0.4;
      }
    }
    const markSprites = []; root.traverse(o => { if (o.userData && o.userData.t0 !== undefined) markSprites.push(o); });
    // caption overlay
    const cap = document.createElement('div'); cap.className = 'cap3d'; if (!SG) stage.after(cap); // a strip under the picture, never over it
    const hint = document.createElement('div'); hint.className = 'hint3d'; hint.textContent = 'Drag to rotate. Pinch or scroll to zoom. Double-tap to reset.'; if (!SG) stage.appendChild(hint);
    setTimeout(() => hint.classList.add('fade'), 3500);
    // ----- modes -----
    let pref = {}; try { pref = JSON.parse(localStorage.getItem('cqb-3d') || '{}'); } catch (e) { }
    const state = { light: SG ? SG.light : night ? (pref.light === 'nvg' ? 'nvg' : 'torch') : (pref.light || 'day'), cam: 'orbit', who: Math.max(0, ops.findIndex(A => String(A.a.n) === '1')), yaw: 0, pitch: 0 };
    if (!ops.length && state.light !== 'day' && !night) state.light = 'day';
    const nvgOverlay = document.createElement('div'); nvgOverlay.className = 'nvg3d'; nvgOverlay.hidden = true; stage.appendChild(nvgOverlay);
    const ui = document.createElement('div'); ui.className = 'ctl3d';
    ui.innerHTML = `<div class="seg" data-g="light"><button data-v="day">Day</button><button data-v="torch">Torch</button><button data-v="nvg">NVG</button></div>` +
      (ops.length ? `<div class="seg" data-g="cam"><button data-v="orbit">Overview</button><button data-v="shoulder">Shoulder</button><button data-v="eye">Eye</button></div>` : '');
    if (!SG) host.appendChild(ui);
    function applyLight() {
      const L = state.light, dark = L !== 'day';
      sc.environmentIntensity = L === 'day' ? 0.95 : L === 'torch' ? 0.07 : 0.16; hemi.intensity = L === 'day' ? 0.35 : L === 'torch' ? 0.2 : 0.66; hemi.color.set(L === 'nvg' ? 0xFFFFFF : 0xDDE8F2);
      sun.intensity = L === 'day' ? 2.6 : L === 'torch' ? 0.06 : 0.0; fill.intensity = L === 'day' ? 0.25 : 0.02;
      sc.background = dark ? new T.Color(0x05080A) : sky(); sc.backgroundBlurriness = 0.04; sc.fog.color.set(dark ? 0x05080A : 0xC4CDCF);
      grid.visible = dark; grid.material.opacity = 0.12;
      for (const A of ops) {
        A.spot.visible = L === 'torch'; A.spot.intensity = 34; A.spot.castShadow = L === 'torch'; A.beam.visible = L === 'torch';
        A.laser.forEach(m => m.visible = L === 'nvg'); A.dot.visible = L === 'nvg';
      }
      for (const A of actors) if (A.cone) { A.cone.material.opacity = L === 'nvg' ? 0.05 : L === 'torch' ? 0.1 : 0.3; A.cone.material.blending = L === 'torch' ? T.AdditiveBlending : T.NormalBlending; }
      renderer.domElement.style.filter = L === 'nvg' ? WP : '';
      nvgOverlay.hidden = L !== 'nvg';
      renderer.toneMappingExposure = L === 'nvg' ? 1.45 : L === 'torch' ? 1.0 : 0.95;
      ui.querySelectorAll('[data-g="light"] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === L));
    }
    const viewers = ops.concat(actors.filter(A => A.kind === 'h' && !A.a.drone && !A.a.dog));
    function applyCam() {
      ui.querySelectorAll('[data-g="cam"] button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.v === state.cam); if (b.dataset.v === 'eye') b.textContent = state.cam === 'eye' && viewers[state.who] ? (viewers[state.who].kind === 'h' ? 'Eye: threat' : `Eye: ${viewers[state.who].a.n || state.who + 1}`) : 'Eye'; if (b.dataset.v === 'shoulder') b.textContent = state.cam === 'shoulder' && ops[state.who] ? `Shoulder: ${ops[state.who].a.n || state.who + 1}` : 'Shoulder'; });
      cam.fov = state.cam === 'eye' ? 72 : state.cam === 'shoulder' ? 58 : 38; cam.near = state.cam === 'orbit' ? 0.1 : 0.04; cam.updateProjectionMatrix();
      viewers.forEach((A, i) => { const me = i === state.who && state.cam !== 'orbit'; const h = A.g.userData.head; if (h) h.visible = !(me && state.cam === 'eye'); A.g.children.forEach(ch => { if (ch.isSprite) ch.visible = !me; }); if (A.g.userData.marker) A.g.userData.marker.visible = !me; });
      state.yaw = 0; state.pitch = 0;
    }
    ui.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const g = b.parentNode.dataset.g;
      if (g === 'light') { state.light = b.dataset.v; pref.light = state.light; try { localStorage.setItem('cqb-3d', JSON.stringify(pref)); } catch (e2) { } applyLight(); }
      if (g === 'cam') { if (state.cam === b.dataset.v && b.dataset.v !== 'orbit') state.who = (state.who + 1) % (b.dataset.v === 'eye' ? viewers.length : ops.length); else if (b.dataset.v === 'shoulder' && state.who >= ops.length) state.who = 0; state.cam = b.dataset.v; applyCam(); }
    });
    // bounds and camera
    const box = new T.Box3().setFromObject(root); const ctr = box.getCenter(new T.Vector3()); const size = box.getSize(new T.Vector3());
    const R0 = isM3 ? Math.max(size.x, size.z, size.y * 1.3) * 1.55 + 4 : Math.max(size.x * 0.95, size.z * 1.25) + 3.5;
    const view = { az: S.az !== undefined ? S.az : -0.62, el: S.el !== undefined ? S.el : (isM3 ? 0.42 : 0.92), r: S.dist || R0, tx: ctr.x, ty: isM3 ? ctr.y * 0.8 : 0, tz: ctr.z };
    if (!isM3 || S.fit) { // pull back only as far as the scene needs
      const k = [], b = new T.Box3(); root.children.forEach(o => { if (!o.isSprite) b.expandByObject(o); }); for (const x of [b.min.x, b.max.x]) for (const y of [0, Math.min(b.max.y, 3)]) for (const z of [b.min.z, b.max.z]) k.push(new T.Vector3(x, y, z));
      view.tx = (b.min.x + b.max.x) / 2; view.tz = (b.min.z + b.max.z) / 2; let lo = 4, hi = 80; const fr = Math.tan(19 * Math.PI / 180), f = new T.Vector3(-Math.cos(view.el) * Math.sin(view.az), -Math.sin(view.el), -Math.cos(view.el) * Math.cos(view.az)), r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).normalize(), u = new T.Vector3().crossVectors(r, f), c = new T.Vector3(view.tx, view.ty, view.tz);
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, ok = k.every(p => { const q = p.clone().sub(c), dz = m + q.dot(f); return dz > 1 && Math.abs(q.dot(r)) / dz < fr * 1.6 * 0.95 && Math.abs(q.dot(u)) / dz < fr * 0.93; }); if (ok) hi = m; else lo = m; } view.r = S.dist || hi * 0.95;
    }
    const home = Object.assign({}, view), cams = S.cams; let free = false;
    function place() {
      const rr = SG ? view.r : view.r * Math.max(1, 1.5 / cam.aspect);
      cam.position.set(view.tx + rr * Math.cos(view.el) * Math.sin(view.az), view.ty + rr * Math.sin(view.el), view.tz + rr * Math.cos(view.el) * Math.cos(view.az));
      cam.lookAt(view.tx, view.ty, view.tz);
    }
    // camera steps [time, az, el, distance, x, y, z]; dragging takes over, a double tap hands it back
    function follow(t) {
      if (!cams || free) return; let i = 0; while (i < cams.length - 1 && t >= cams[i + 1][0]) i++; const b = cams[i], a = cams[i - 1] || b, k = reduce ? 1 : ease(clamp((t - b[0]) / 1.3));
      ['az', 'el', 'r', 'tx', 'ty', 'tz'].forEach((q, j) => { view[q] = a[j + 1] + (b[j + 1] - a[j + 1]) * k; });
    }
    const pv = new T.Vector3(); let labN = 0;
    function tidyLabels() { // constant size on screen, and never on top of each other
      const hpx = el.clientHeight || 300, wpx = el.clientWidth || 480, k = 2 * Math.tan(cam.fov * Math.PI / 360) / hpx, put = [], move = labN++ % 5 === 0, big = hpx > 420 ? 27 : 21;
      for (const A of actors) { const b = A.g.userData.badge; if (b && b.visible && A.g.visible) { b.getWorldPosition(pv); const s = clamp(k * pv.distanceTo(cam.position) * (big + 1), 0.4, 2.4); b.scale.set(s, s, 1); if (move) { pv.project(cam); put.push([(pv.x + 1) * wpx / 2, (1 - pv.y) * hpx / 2, big / 2 + 2, big / 2 + 1]); } } }
      const L = []; for (const s of sceneLabels) { if (!s.visible) continue; s.getWorldPosition(pv); const h = k * pv.distanceTo(cam.position) * big; s.scale.set(h * s.userData.lab[0], h, 1); if (move) { pv.project(cam); L.push([s, (pv.x + 1) * wpx / 2, (1 - pv.y) * hpx / 2, big * s.userData.lab[0] / 2 + 2, big / 2 + 1]); } }
      if (!move) return; L.sort((a, b) => b[2] - a[2]);
      for (const [s, x, y, w, h] of L) { const sx = clamp(x, w + 3, wpx - w - 3) - x, base = Math.abs(y - hpx / 2) < hpx * 0.75 ? clamp(y, h + 3, hpx - h - 44) : y; let sy = base; for (let q = 0; q < 34; q++) { const c = base + (q % 2 ? -1 : 1) * Math.ceil(q / 2) * h * 0.5; if (q && (c < h + 3 || c > hpx - h - 44)) continue; if (!put.some(p => Math.abs(p[0] - x - sx) < p[2] + w && Math.abs(p[1] - c) < p[3] + h)) { sy = c; break; } } s.center.set(0.5 - sx / (w * 2 - 4), 0.5 + (sy - y) / (h * 2 - 2)); put.push([x + sx, sy, w, h]); }
    }
    // controls
    const el = renderer.domElement; el.style.touchAction = SG ? 'auto' : 'none'; if (SG) el.style.pointerEvents = 'none';
    const ptrs = new Map(); let lastD = 0, lastTap = 0;
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); const n = performance.now(); if (ptrs.size > 1) { lastTap = 0; return; } if (n - lastTap < 300) { Object.assign(view, home); free = false; state.yaw = 0; state.pitch = 0; } lastTap = n; });
    el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; const [px, py] = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) {
        if (state.cam === 'orbit') { free = true; view.az -= (e.clientX - px) * 0.008; view.el = clamp(view.el + (e.clientY - py) * 0.006, 0.12, 1.45); }
        else { state.yaw = clamp(state.yaw - (e.clientX - px) * 0.006, -2.4, 2.4); state.pitch = clamp(state.pitch - (e.clientY - py) * 0.005, -0.9, 0.7); }
      }
      else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); free = true; if (lastD) view.r = clamp(view.r * lastD / d, 4, 90); lastD = d; }
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) lastD = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); free = true; view.r = clamp(view.r * (1 + Math.sign(e.deltaY) * 0.1), 4, 90); }, { passive: false });
    // resize
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function size2() { const w = host.clientWidth || 480; if (SG) { const q = host.clientHeight || 300; renderer.setSize(w, q, false); el.style.width = w + 'px'; el.style.height = q + 'px'; cam.aspect = w / q; cam.updateProjectionMatrix(); return; } const mx = host.closest && host.closest('.fig.max'), h = mx ? Math.max(160, stage.clientHeight || Math.round(w * 0.625)) : Math.min(Math.round(w * 0.625), innerWidth >= 900 && host.closest && host.closest('.player') ? Math.max(260, innerHeight - 484) : 1e4); /* on a laptop the whole display stays above the control deck */ renderer.setSize(w, h, false); el.style.width = w + 'px'; el.style.height = h + 'px'; cam.aspect = w / h; cam.updateProjectionMatrix(); }
    size2(); const ro = new ResizeObserver(size2); ro.observe(host); ro.observe(stage); window.addEventListener('resize', size2);
    let rich = true, pace = 16, seen = 0, post = null; try { rich = sessionStorage.getItem('cqb-lite') !== '1'; } catch (e) { } if (rich) { try { post = finisher(renderer); } catch (e) { console.warn(e); } }
    const t0 = performance.now(); let raf = 0, lastF = 0;
    const L = S.loop || 8;
    const shRay = new T.Raycaster(); let shFaded = false;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (SG && !SG.live()) { lastF = now; return; }
      if (now - lastF < (SG ? 6 : 14)) return; const gap = now - lastF, dts = clamp(gap / 1000, 0.008, 0.1); lastF = now;
      // Slow device: drop the finishing pass first, then resolution. The full-screen scene never goes low enough to look soft.
      if (gap < 400 && opts.at === undefined && ++seen > 20) { pace += (gap - pace) * 0.05; if (seen > (SG ? 30 : 70) && pace > (SG ? 26 : 38)) { seen = 0; pace = 16; if (rich) { rich = false; try { sessionStorage.setItem('cqb-lite', '1'); } catch (e) { } } else if (renderer.getPixelRatio() > (SG ? 1.3 : 1)) { renderer.setPixelRatio(SG ? Math.max(1.25, renderer.getPixelRatio() - 0.35) : 1); size2(); } } }
      const CLK = SG ? null : window.CQBClock; if (CLK) CLK.tick(now);
      const tt = reduce ? (scene.still || 4) : (CLK ? CLK.t : (now - t0) / 1000);
      const t = SG ? SG.at(dts) : opts.at !== undefined ? opts.at : S.once ? Math.min(tt, L) : tt % L; stepDyn(dyn, t);
      for (const A of actors) {
        // a plan is drawn in 1/32 m from the corner, a 3D scene in metres from the middle: the same path, moved by O
        const a = A.a, [x, y] = kf(a.p, t), O = isM3 ? [0, 0] : W(0, 0); if (!A.move) A.move = window.CQBMotion.make(a.p, isM3 ? 1 : PX, isM3 ? (S.fh || FLOOR_H) : FLOOR_H, { seed: actors.indexOf(A) });
        const m = A.move.state(t); m.x += O[0]; m.z += O[1]; for (const f of m.feet) { f.x += O[0]; f.z += O[1]; }
        const px = m.x, pz = m.z, base = !isM3 && a.lv && !m.y ? a.lv * FLOOR_H : 0; let py = m.y + base;
        if (A.g.userData.isDrone) { py += (a.air ? 0 : (a.alt || 3.2)) + 0.08 * Math.sin(t * 4); A.g.userData.rotors.forEach((r, i) => r.rotation.y = t * 40 + i); A.g.userData.shadow.position.set(px, 0.02, pz); }
        A.g.position.set(px, py, pz); A.g.rotation.y = -m.yaw;
        const hidden = within(t, a.hide) || (a.from !== undefined && t < a.from);
        A.g.visible = !hidden;
        const ghost = within(t, a.unseen);
        if (ghost !== A.ghost) { setGhost(A.g, ghost); A.ghost = ghost; }
        if (A.cone) A.cone.visible = !within(t, a.nocone) && !within(t, a.down) && !ghost;
        
        const dl = A.g.userData.dlegs;
        if (dl) {
          const dist = A.last ? Math.hypot(px - A.last[0], pz - A.last[1]) : 0; A.last = [px, pz];
          A.speed = (A.speed || 0) * 0.7 + Math.min(dist, 0.3) * 0.3 / dts; A.phase = (A.phase || 0) + dist * 9;
          const amp = Math.min(1, A.speed * 0.9);
          dl.forEach((h, k) => h.rotation.z = Math.sin(A.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.55 * amp);
          A.g.userData.tail.rotation.x = Math.sin(t * 9) * 0.35;
        }
        const legs = A.g.userData.legs;
        if (legs) {
          const ps = typeof a.pose === 'string' ? a.pose : ((a.pose || []).find(q => t >= q[0] && t < q[1]) || [])[2] || A.base;
          A.g.userData.dt = dts; setPose(A.g, ps, a.air ? null : m, t, !A.posed || reduce || opts.at !== undefined, base); A.posed = 1;
          if (A.g.userData.rifle) A.g.userData.rifle.rotation.z = A.g.userData.P.aim + A.g.userData.comp + (within(t, a.down) ? -0.55 : 0) + (S.shots || []).reduce((k, s) => k + (t >= s[0] && t < s[0] + 0.3 && Math.hypot(s[1] - x, s[2] - y) < (isM3 ? 0.8 : 25) ? 0.07 * Math.abs(Math.sin((t - s[0]) * 31)) : 0), 0) + (a.elev ? kf(a.elev, t)[0] * Math.PI / 180 : 0);
          if (A.cone) { A.cone.position.y = A.g.userData.cy; A.cone.rotation.y = a.elev ? -kf(a.elev, t)[0] * Math.PI / 180 : 0; } A.g.userData.blob.visible = !a.air;
        }
        A.ring.visible = within(t, a.seen); if (A.ring.visible) A.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
        if (A.g.userData.marker) { A.g.userData.marker.rotation.y = t * 1.8; A.g.userData.marker.position.y = (A.g.userData.my || 2.1) + 0.06 * Math.sin(t * 3); }
      }
      for (const sh of shots) {
        const [t1, x1, y1, x2, y2] = sh.s; const on = t >= t1 && t < t1 + 0.3;
        sh.line.visible = on; sh.fx.visible = on && (t - t1) % 0.1 < 0.055; if (on) sh.fx.scale.setScalar(0.38 + 0.14 * Math.sin(t * 90)); sh.fl.intensity = on ? 7 * (1 - (t - t1) / 0.3) : 0;
        if (on) {
          let a, b, c, d, h1 = 1.4, h2 = 1.3;
          if (isM3) { a = x1; b = y1; c = x2; d = y2; h1 = (sh.s[5] || 0) * FLOOR_H + 1.4; h2 = (sh.s[6] || 0) * FLOOR_H + 1.3; } else { [a, b] = W(x1, y1); [c, d] = W(x2, y2); }
          const k = Math.min(1, (t - t1) / 0.12);
          sh.line.geometry.setFromPoints([new T.Vector3(a, h1, b), new T.Vector3(a + (c - a) * k, h1 + (h2 - h1) * k, b + (d - b) * k)]); sh.fl.position.set(a, h1, b); const mz = Math.hypot(c - a, d - b) || 1; sh.fx.position.set(a + (c - a) / mz * 0.85, h1, b + (d - b) / mz * 0.85);
        }
      }
      for (const o of timedFills) o.visible = t >= o.userData.t[0] && t < o.userData.t[1];
      for (const o of markSprites) o.visible = t >= o.userData.t0;
      const CP = S.caps || steps; if (CP) { const c = CP.find(c => t >= c[0] && t < c[1]); const txt = c ? c[2] : ''; if (cap.textContent !== txt) { cap.textContent = txt; cap.hidden = !txt; } }
      if (state.light === 'nvg') for (const A of ops) {
        // On the home page a laser comes on only once its owner is through the door, so none of them ever crosses a friend in the stack.
        const lit = A.g.visible && (!SG || t > 4.2 && (S.rooms || []).some(r => { const q = kf(A.a.p, t); return q[0] > r[0] + 6 && q[0] < r[0] + r[2] - 6 && q[1] > r[1] + 6 && q[1] < r[1] + r[3] - 6; }));
        if (SG) A.laser.forEach(m => m.visible = lit); if (!lit) { A.dot.visible = false; continue; }
        const o = new T.Vector3(), d = new T.Vector3(1, 0, 0); A.muzzle.getWorldPosition(o); d.transformDirection(A.muzzle.matrixWorld);
        ray.set(o, d); ray.far = 25; const hit = ray.intersectObjects(wallList, false)[0];
        const len = hit ? hit.distance : (o.y > 0.05 && d.y < -0.01 ? Math.min(25, o.y / -d.y) : 25);
        A.laser.forEach(m => m.scale.x = len); A.dot.visible = true; A.dot.position.copy(o).addScaledVector(d, len - 0.02);
      }
      if (state.light === 'torch') for (const A of ops) if (A.g.visible) { const o = new T.Vector3(), d = new T.Vector3(1, -0.07, 0).normalize(); A.muzzle.getWorldPosition(o); d.transformDirection(A.muzzle.matrixWorld); ray.set(o, d); ray.far = 5; const hit = ray.intersectObjects(wallList, false)[0]; A.beam.scale.setScalar(Math.max(0.05, (hit ? hit.distance : 5) / 5)); }
      if (state.cam === 'orbit') { if (SG) { const c = new T.Vector3(); ops.forEach(A => c.add(A.g.position)); Object.assign(view, SG.view(t, home, c.divideScalar(ops.length || 1), cam.aspect)); } else follow(t); place(); cutaway(); for (const sp of sceneLabels) sp.visible = !sp.userData.t || (t >= sp.userData.t[0] && t < sp.userData.t[1]); }
      else {
        const A = (state.cam === 'eye' ? viewers : ops)[state.who % (state.cam === 'eye' ? viewers.length : ops.length)]; const p = A.g.position, yaw = -A.g.rotation.y + state.yaw;
        const fx = Math.cos(yaw), fz = Math.sin(yaw);
        if (state.cam === 'eye') { cam.position.set(p.x + fx * 0.14, p.y + 1.68, p.z + fz * 0.14); }
        else {
          // High over the shoulder (above wall height), walls between camera and man faded; pulled in only under a ceiling.
          const head = new T.Vector3(p.x, p.y + 1.6, p.z), want = new T.Vector3(p.x - fx * 2.0 - fz * 0.38, p.y + 2.3, p.z - fz * 2.0 + fx * 0.38);
          const dir = want.clone().sub(head), full = dir.length(); dir.normalize();
          shRay.set(head, dir); shRay.far = full;
          const hits = shRay.intersectObjects(solids, false);
          const fade = new Set(); let block = null;
          for (const h of hits) { const u = h.object.userData || {}; if (u.wall) fade.add(h.object); else if (u.capOf) fade.add(u.capOf); else if (!block && h.distance > 0.3) block = h; }
          cam.position.copy(block ? head.clone().addScaledVector(dir, Math.max(0.25, block.distance - 0.15)) : want);
          for (const w of walls) { const f = fade.has(w); w.material.opacity = f ? 0.15 : 1; w.material.depthWrite = !f; if (w.userData.cap) w.userData.cap.visible = !f; }
          shFaded = true;
        }
        if (state.cam === 'shoulder') cam.lookAt(p.x + fx * 2.6, p.y + 1.05 + state.pitch * 3, p.z + fz * 2.6);
        else { const pitch = state.pitch - 0.05; cam.lookAt(cam.position.x + fx * Math.cos(pitch) * 5, cam.position.y + Math.sin(pitch) * 5, cam.position.z + fz * Math.cos(pitch) * 5); }
        // keep near badges and scene labels out of the way
        for (const B of viewers) { const near = B !== A && B.g.position.distanceTo(cam.position) < 3.4; B.g.children.forEach(ch => { if (ch.isSprite) ch.visible = !near && B !== A; }); if (near && B.cone) B.cone.visible = false; if (B.g.userData.marker) B.g.userData.marker.visible = !near && B !== A; }
        for (const sp of sceneLabels) sp.visible = false;
        if (state.cam === 'eye') for (const w of walls) { w.material.opacity = 1; w.material.depthWrite = true; w.castShadow = true; if (w.userData.cap) w.userData.cap.visible = true; }
      }
      if (state.cam === 'orbit') { cam.updateMatrixWorld(); tidyLabels(); }
      if (post && rich) post.draw(sc, cam); else renderer.render(sc, cam);
    }
    applyLight(); applyCam();
    raf = requestAnimationFrame(frame);
    cur = { renderer, ro, raf: () => raf, host, sc, cap, hint, view, size2, env, post };
    return cur;
  }
  function freeMaps(m) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); }
  function unmount() {
    if (!cur) return;
    cancelAnimationFrame(cur.raf()); cur.ro.disconnect(); window.removeEventListener('resize', cur.size2);
    cur.sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { freeMaps(m); m.dispose(); }); } });
    for (const k in MC) freeMaps(MC[k]); for (const x of [SKY, AOT, PUFF]) if (x) x.dispose(); // shared images would otherwise keep every closed view alive
    if (cur.sc.environment) cur.sc.environment.dispose(); cur.env.dispose(); if (cur.post) cur.post.dispose(); cur.renderer.dispose(); cur.renderer.forceContextLoss && cur.renderer.forceContextLoss();
    cur.renderer.domElement.remove(); cur.cap.remove(); cur.hint.remove(); cur.host.querySelectorAll('.ctl3d,.nvg3d,.stage3d').forEach(n => n.remove()); cur = null; MAT = null; for (const k in MC) MC[k].dispose(); MC = {};
  }
  function has3D(scene) { return !!(scene && (scene.m3 || scene.s3 || (scene.d === 'plan' && scene.s && !scene.s.sec && !scene.s.no3d))); }
  // building blocks shared with the map view (mapplay.js)
  function freeShared() { for (const k in MC) freeMaps(MC[k]); for (const x of [SKY, AOT, PUFF]) if (x) x.dispose(); MAT = null; for (const k in MC) MC[k].dispose(); MC = {}; }
  window.CQB3D = { supported, mount, unmount, has3D, kit: { mats, surf, mc, planeM, boxG, Parts, sky, addProps, finisher, freeShared } };
})();
