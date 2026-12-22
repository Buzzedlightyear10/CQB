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
      ground: std(0x182429, { roughness: 1 }),
      floor: std(0x26383D, { roughness: 0.95 }),
      wall: std(0xD5DCD7, { roughness: 0.9 }),
      wallTop: std(0x8C9D97),
      slab: std(0x9AA8A3, { roughness: 0.9 }),
      box: std(0x50616A, { roughness: 0.7 }),
      dark: std(0x0E1416),
      skin: std(0xC99A79, { roughness: 0.8 }),
      gun: std(0x111517, { roughness: 0.5, metalness: 0.4 }),
      step: std(0xB4C0BB),
    };
    return MAT;
  }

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
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: opts.depthTest !== undefined ? opts.depthTest : false, transparent: true }));
    const sc = (opts.scale || 0.0105);
    sp.scale.set(w * sc, h * sc, 1); sp.renderOrder = 10;
    return sp;
  }
  function badge(n, color) {
    const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#0B1417'; x.beginPath(); x.arc(48, 48, 42, 0, Math.PI * 2); x.fill();
    x.lineWidth = 7; x.strokeStyle = '#' + color.toString(16).padStart(6, '0'); x.stroke();
    x.fillStyle = '#EEF2EC'; x.font = '700 50px Plex, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 48, 52);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(0.55, 0.55, 1); sp.renderOrder = 11; return sp;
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
  const V = (x, y, z) => new T.Vector3(x, y, z);
  // a tapered limb between two points
  function limb(parent, a, b, r1, r2, mat, seg = 12) {
    const d = new T.Vector3().subVectors(b, a), len = d.length();
    const m = new T.Mesh(new T.CylinderGeometry(r2, r1, len, seg), mat);
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    m.castShadow = true; parent.add(m);
    const j = new T.Mesh(new T.SphereGeometry(r2 * 1.04, seg, 8), mat); j.position.copy(b); j.castShadow = true; parent.add(j);
    return m;
  }
  function ik(S, H, L1, L2, pole) {
    const d0 = new T.Vector3().subVectors(H, S); const d = Math.min(d0.length(), L1 + L2 - 1e-3);
    const dir = d0.normalize(); const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const p = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    return S.clone().addScaledVector(dir, a).addScaledVector(p, h);
  }
  function rifleModel(L, parent) {
    const g = new T.Group(); const box = (w, h, d, x, y, z, mat = L.black, rz = 0) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
    box(0.26, 0.07, 0.045, 0.1, 0, 0);                 // receiver
    box(0.24, 0.06, 0.05, 0.34, 0.005, 0);             // handguard
    const bar = new T.Mesh(new T.CylinderGeometry(0.011, 0.011, 0.14, 8), L.black); bar.rotation.z = Math.PI / 2; bar.position.set(0.52, 0.005, 0); g.add(bar);
    const sup = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.16, 12), L.black); sup.rotation.z = Math.PI / 2; sup.position.set(0.66, 0.005, 0); sup.castShadow = true; g.add(sup);
    box(0.045, 0.13, 0.035, 0.13, -0.09, 0, L.black, -0.18);  // magazine
    box(0.035, 0.09, 0.035, 0.0, -0.07, 0, L.black, 0.35);   // grip
    box(0.2, 0.06, 0.04, -0.16, -0.015, 0, L.black, 0.06);   // stock
    const opt = new T.Mesh(new T.CylinderGeometry(0.021, 0.021, 0.08, 12), L.black); opt.rotation.z = Math.PI / 2; opt.position.set(0.12, 0.065, 0); g.add(opt);
    box(0.03, 0.03, 0.03, 0.3, 0.045, 0.03, L.black);         // light
    parent.add(g); return g;
  }
  let FIG_N = 0;
  function figure(kind, color, n) {
    const idx = FIG_N++, L = look(kind, idx), g = new T.Group();
    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh; };
    const pants = L.pants || L.uni;
    // legs: hip pivot -> thigh -> knee pivot -> shin -> boot
    const legs = [];
    for (const side of [-1, 1]) {
      const hip = new T.Group(); hip.position.set(0, 0.93, side * 0.1); g.add(hip);
      limb(hip, V(0, 0, 0), V(0.01, -0.44, 0), 0.088, 0.062, pants);
      const knee = new T.Group(); knee.position.set(0.01, -0.44, 0); hip.add(knee);
      limb(knee, V(0, 0, 0), V(-0.01, -0.4, 0), 0.062, 0.048, pants);
      if (kind === 'o') { const pad = new T.Mesh(new T.SphereGeometry(0.068, 12, 8), L.pad); pad.scale.set(0.7, 1.15, 1); pad.position.set(0.05, -0.02, 0); knee.add(pad); }
      const boot = new T.Mesh(new T.BoxGeometry(0.25, 0.1, 0.11), L.boot); boot.position.set(0.05, -0.45, 0); boot.castShadow = true; knee.add(boot);
      const toe = new T.Mesh(new T.SphereGeometry(0.056, 10, 8), L.boot); toe.scale.set(1, 0.85, 1); toe.position.set(0.16, -0.455, 0); knee.add(toe);
      legs.push(hip, knee);
    }
    // pelvis, torso, neck
    const pelvis = add(new T.Mesh(new T.SphereGeometry(0.16, 16, 12), pants), 0, 0.97, 0); pelvis.scale.set(0.85, 0.75, 1.15);
    const torso = add(new T.Mesh(new T.CapsuleGeometry(0.16, 0.34, 8, 16), L.uni), 0, 1.25, 0); torso.scale.set(0.78, 1, 1.2);
    add(new T.Mesh(new T.CylinderGeometry(0.052, 0.06, 0.1, 12), L.skin), 0, 1.56, 0);
    // head
    const head = new T.Group(); head.position.set(0.01, 1.67, 0); g.add(head);
    const skull = new T.Mesh(new T.SphereGeometry(0.105, 20, 16), L.skin); skull.scale.set(1.05, 1.15, 0.95); skull.castShadow = true; head.add(skull);
    const nose = new T.Mesh(new T.ConeGeometry(0.018, 0.04, 8), L.skin); nose.rotation.z = -Math.PI / 2; nose.position.set(0.112, -0.01, 0); head.add(nose);
    for (const side of [-1, 1]) { const ear = new T.Mesh(new T.SphereGeometry(0.024, 8, 6), L.skin); ear.scale.set(0.6, 1, 0.5); ear.position.set(-0.005, 0, side * 0.1); head.add(ear); }
    if (kind === 'o') {
      // plate carrier with pouches, belt, radio
      const pc = add(new T.Mesh(new T.CapsuleGeometry(0.15, 0.2, 6, 14), L.gear), 0.005, 1.27, 0); pc.scale.set(0.86, 1, 1.18);
      for (const z of [-0.075, 0, 0.075]) add(new T.Mesh(new T.BoxGeometry(0.06, 0.12, 0.065), L.gear), 0.15, 1.16, z);
      add(new T.Mesh(new T.BoxGeometry(0.05, 0.07, 0.18), L.gear), 0.145, 1.3, 0);
      add(new T.Mesh(new T.BoxGeometry(0.07, 0.15, 0.08), L.gear), -0.16, 1.3, -0.09);
      const ant = add(new T.Mesh(new T.CylinderGeometry(0.004, 0.006, 0.42, 6), L.black), -0.18, 1.55, -0.1); ant.rotation.x = 0.12;
      { const belt = add(new T.Mesh(new T.TorusGeometry(0.15, 0.024, 8, 24), L.gear), 0, 1.0, 0); belt.rotation.x = Math.PI / 2; belt.scale.set(0.9, 1.2, 1); }
      // helmet with rails, night-vision mount and tubes, headset cups, glasses
      const hel = new T.Mesh(new T.SphereGeometry(0.128, 20, 14, 0, Math.PI * 2, 0, Math.PI / 1.85), L.helmet); hel.scale.set(1.06, 1, 1.02); hel.position.set(-0.005, 0.02, 0); hel.castShadow = true; head.add(hel);
      for (const side of [-1, 1]) { const rail = new T.Mesh(new T.BoxGeometry(0.1, 0.022, 0.012), L.black); rail.position.set(0, 0.0, side * 0.128); head.add(rail);
        const cup = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.035, 14), L.black); cup.rotation.x = Math.PI / 2; cup.position.set(-0.005, -0.03, side * 0.112); head.add(cup); }
      const mount = new T.Mesh(new T.BoxGeometry(0.035, 0.04, 0.05), L.black); mount.position.set(0.12, 0.07, 0); head.add(mount);
      for (const side of [-1, 1]) { const tube = new T.Mesh(new T.CylinderGeometry(0.017, 0.017, 0.07, 10), L.black); tube.position.set(0.13, 0.12, side * 0.026); head.add(tube); }
      const glasses = new T.Mesh(new T.BoxGeometry(0.02, 0.032, 0.17), L.black); glasses.position.set(0.1, 0.01, 0); head.add(glasses);
      const idp = new T.Mesh(new T.BoxGeometry(0.06, 0.035, 0.004), L.id); idp.position.set(-0.04, 0.09, 0.125); head.add(idp);
      const idp2 = idp.clone(); idp2.position.z = -0.125; head.add(idp2);
    } else if (kind === 'h') {
      add(new T.Mesh(new T.BoxGeometry(0.28, 0.24, 0.34), L.gear), 0.02, 1.2, 0);
      for (const z of [-0.08, 0.08]) add(new T.Mesh(new T.BoxGeometry(0.06, 0.12, 0.07), L.gear), 0.17, 1.18, z);
      const cap = new T.Mesh(new T.SphereGeometry(0.115, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), L.head); cap.scale.set(1.05, 1, 1); cap.position.y = 0.02; head.add(cap);
      const wrap = new T.Mesh(new T.CylinderGeometry(0.1, 0.09, 0.08, 14), L.head); wrap.position.set(0.01, -0.08, 0); head.add(wrap);
    } else {
      const hair = new T.Mesh(new T.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), L.hair); hair.position.set(-0.01, 0.02, 0); head.add(hair);
    }
    // arms: shoulders solved to the weapon (or hanging for civilians)
    const arms = new T.Group(); arms.position.set(0, 1.47, 0); g.add(arms);
    const sleeve = L.uni, hand = L.glove || L.skin;
    const SH = [V(0, 0, -0.21), V(0, 0, 0.21)];
    if (kind === 'c') {
      for (const [i, sd] of [[0, -1], [1, 1]]) { const sw = new T.Group(); sw.position.copy(SH[i]); arms.add(sw);
        const e = V(0.02, -0.29, sd * 0.03), h = V(0.05, -0.55, sd * 0.03);
        limb(sw, V(0, 0, 0), e, 0.056, 0.047, sleeve); limb(sw, e, h, 0.045, 0.038, L.skin);
        const hd = new T.Mesh(new T.SphereGeometry(0.042, 10, 8), L.skin); hd.position.copy(h).add(V(0, -0.03, 0)); sw.add(hd); g.userData['arm' + i] = sw; }
    } else {
      const rifle = rifleModel(L, arms); rifle.position.set(0.08, -0.08, 0.06);
      const grip = V(0.08, -0.15, 0.06), fore = V(0.4, -0.08, 0.04);
      const eR = ik(SH[1], grip, 0.29, 0.28, V(-0.4, -1, 0.6)), eL = ik(SH[0], fore, 0.29, 0.28, V(-0.2, -1, -0.8));
      limb(arms, SH[1], eR, 0.062, 0.05, sleeve); limb(arms, eR, grip, 0.05, 0.04, sleeve);
      limb(arms, SH[0], eL, 0.062, 0.05, sleeve); limb(arms, eL, fore, 0.05, 0.04, sleeve);
      for (const p of [grip, fore]) { const hd = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), hand); hd.position.copy(p); hd.castShadow = true; arms.add(hd); }
      if (kind === 'o') for (const i of [0, 1]) { const band = new T.Mesh(new T.CylinderGeometry(0.062, 0.062, 0.05, 12), L.id); const sh2 = SH[i], el = i ? eR : eL; band.position.copy(sh2).lerp(el, 0.45); band.quaternion.setFromUnitVectors(V(0, 1, 0), new T.Vector3().subVectors(el, sh2).normalize()); arms.add(band); }
    }
    for (const sp of [SH[0], SH[1]]) { const s2 = new T.Mesh(new T.SphereGeometry(0.075, 12, 10), L.uni); s2.position.copy(sp).add(V(0, 1.47, 0)); s2.castShadow = true; g.add(s2); }
    g.userData.rifle = kind === 'c' ? null : arms; g.userData.legs = legs; g.userData.head = head;
    if (kind === 'o' && n) { const b = badge(n, color); b.position.set(0, 2.12, 0); g.add(b); }
    if (kind === 'h') { const d = new T.Mesh(new T.OctahedronGeometry(0.15), new T.MeshStandardMaterial({ color: 0xE5533D, emissive: 0x7A1A10, roughness: 0.4 })); d.position.y = 2.15; g.add(d); g.userData.marker = d; }
    if (kind === 'c') { const d = new T.Mesh(new T.BoxGeometry(0.2, 0.2, 0.2), new T.MeshStandardMaterial({ color: 0x63B97A, emissive: 0x153D21, roughness: 0.4 })); d.position.y = 2.1; g.add(d); g.userData.marker = d; }
    if (kind === 'o' && color !== 0x5AA9E6) { const d = new T.Mesh(new T.SphereGeometry(0.09, 12, 8), new T.MeshStandardMaterial({ color, emissive: new T.Color(color).multiplyScalar(0.3) })); d.position.y = 2.36; g.add(d); }
    const sh = new T.Mesh(new T.CircleGeometry(0.42, 24), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; g.add(sh);
    return g;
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

  // ---------- builders ----------
  function wallBox(parent, x1, z1, x2, z2, h, th, y0 = 0, mat) {
    const M = mats(), dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz);
    if (L < 0.01) return;
    const m = new T.Mesh(new T.BoxGeometry(L + th, h, th), mat || M.wall);
    m.position.set((x1 + x2) / 2, y0 + h / 2, (z1 + z2) / 2); m.rotation.y = -Math.atan2(dz, dx);
    m.castShadow = true; m.receiveShadow = true; m.userData.wall = { nx: -dz / L, nz: dx / L, h }; parent.add(m);
    const cap = new T.Mesh(new T.BoxGeometry(L + th, 0.02, th), M.wallTop); cap.position.set(m.position.x, y0 + h + 0.01, m.position.z); cap.rotation.y = m.rotation.y; m.userData.cap = cap; cap.userData.capOf = m; parent.add(cap);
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
  function buildPlan(root, S) {
    const M = mats();
    let night = false;
    for (const r of S.rooms || []) {
      const [x, y, w, h] = r; const [cx, cz] = W(x + w / 2, y + h / 2);
      const f = new T.Mesh(new T.PlaneGeometry(w * PX, h * PX), M.floor); f.rotation.x = -Math.PI / 2; f.position.set(cx, 0.006, cz); f.receiveShadow = true; root.add(f);
      for (const sgm of roomSegs(r)) { const [a, b] = W(sgm[0], sgm[1]), [c, d] = W(sgm[2], sgm[3]); wallBox(root, a, b, c, d, WALL_H, 0.2); }
    }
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
      const mat = new T.MeshBasicMaterial({ color: colOf(f.col || 'y'), transparent: true, opacity: Math.min(0.5, (f.op || 0.14) * (f.col === 'm' ? 1.4 : 2.2)), depthWrite: false });
      const m = new T.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.014; m.userData.t = f.t; m.renderOrder = 1; root.add(m);
      if (f.col === 'm' && S.mass) { // buildings beside a street: give them mass
        const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        if ((x1 - x0) * (y1 - y0) > 3000 && f.pts.length === 4) {
          const [cx, cz] = W((x0 + x1) / 2, (y0 + y1) / 2);
          const hgt = 3.2 + ((x0 * 7 + y0 * 3) % 3) * 3.2;
          const bm = new T.Mesh(new T.BoxGeometry((x1 - x0) * PX - 0.3, hgt, (y1 - y0) * PX - 0.3), new T.MeshStandardMaterial({ color: 0x3B4A4F, roughness: 0.9 }));
          bm.position.set(cx, hgt / 2, cz); bm.castShadow = bm.receiveShadow = true; root.add(bm);
          for (let fl = 1; fl < hgt / 3.2; fl++) { const band = new T.Mesh(new T.BoxGeometry((x1 - x0) * PX - 0.26, 0.06, (y1 - y0) * PX - 0.26), M.wallTop); band.position.set(cx, fl * 3.2, cz); root.add(band); }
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
      const m = new T.Mesh(new T.BoxGeometry(bx[2] * PX, hgt, bx[3] * PX), M.box); m.position.set(cx, hgt / 2, cz); m.castShadow = m.receiveShadow = true; root.add(m);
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
  function buildM3(root, S) {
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
    for (const lb of S.labels || []) { const sp = textSprite(lb[3], '#' + colOf(lb[4] || 'i').toString(16).padStart(6, '0')); sp.position.set(lb[0], lb[1], lb[2]); root.add(sp); }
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
  function supported() {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
  }
  function mount(host, scene, opts = {}) {
    unmount();
    const M = mats();
    const isM3 = !!scene.m3;
    const S = isM3 ? scene.m3 : (scene.s3 || scene.s);
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const stage = document.createElement('div'); stage.className = 'stage3d'; host.appendChild(stage); stage.appendChild(renderer.domElement);
    const sc = new T.Scene(); sc.background = new T.Color(0x101A1D); sc.fog = new T.Fog(0x101A1D, 26, 60);
    const cam = new T.PerspectiveCamera(38, 1, 0.1, 200);
    const root = new T.Group(); sc.add(root);
    // ground and grid
    const ground = new T.Mesh(new T.PlaneGeometry(80, 80), M.ground); ground.rotation.x = -Math.PI / 2; ground.position.y = isM3 && S.basement ? -FLOOR_H - 0.01 : -0.001; ground.receiveShadow = true; sc.add(ground);
    const grid = new T.GridHelper(80, 80, 0x3A4D52, 0x22333A); grid.position.y = ground.position.y + 0.003; grid.material.transparent = true; grid.material.opacity = 0.45; sc.add(grid);
    const info = isM3 ? buildM3(root, S) : buildPlan(root, S);
    const sceneLabels = []; root.traverse(o => { if (o.isSprite) sceneLabels.push(o); });
    const solids = []; root.traverse(o => { if (o.isMesh && (!o.material.transparent || (o.userData && o.userData.wall))) solids.push(o); });
    const night = info.night;
    // lights
    const hemi = new T.HemisphereLight(0xDDE8F2, 0x1A2326, 1.15); sc.add(hemi);
    const sun = new T.DirectionalLight(0xFFF3E0, 2.1); sun.position.set(-9, 16, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); const sh = sun.shadow.camera; sh.left = -14; sh.right = 14; sh.top = 14; sh.bottom = -14; sh.near = 1; sh.far = 50; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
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
      if (coneLen) { cone = fan(a.drone ? 0xE8C547 : kind === 'h' ? 0xE5533D : (a.ccol ? colOf(a.ccol) : myHue), coneLen, a.spread || (kind === 'h' ? 24 : 30)); cone.position.y = a.drone ? -(a.alt || 3.2) + 0.06 : 1.38; g.add(cone); }
      let lamp = null;

      const ring = new T.Mesh(new T.RingGeometry(0.55, 0.66, 40), new T.MeshBasicMaterial({ color: 0xE5533D, transparent: true, opacity: 0.85, depthWrite: false, side: T.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; g.add(ring);
      actors.push({ a, g, cone, ring, kind, ghost: null });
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
      spot.castShadow = true; spot.shadow.mapSize.set(512, 512); spot.shadow.bias = -0.002; A.spot = spot;
      const beamGeo = new T.ConeGeometry(Math.tan(clamp(spread / 2, 0.16, 0.7)) * 5, 5, 24, 1, true); beamGeo.translate(0, -2.5, 0); beamGeo.rotateZ(Math.PI / 2);
      const beam = new T.Mesh(beamGeo, new T.MeshBasicMaterial({ color: 0xFFF1D6, transparent: true, opacity: 0.032, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      beam.position.set(0, 0, 0); beam.rotation.z = -0.07; muzzle.add(beam); A.beam = beam;
      const core = new T.Mesh(new T.BoxGeometry(1, 0.007, 0.007).translate(0.5, 0, 0), new T.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }));
      const halo = new T.Mesh(new T.BoxGeometry(1, 0.04, 0.04).translate(0.5, 0, 0), new T.MeshBasicMaterial({ color: 0xD8FFE8, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false }));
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
      return { s, line, fl };
    });
    const timedFills = []; root.traverse(o => { if (o.userData && o.userData.t) timedFills.push(o); });
    const walls = []; root.traverse(o => { if (o.userData && o.userData.wall && o.userData.wall.h > 1) { o.material = o.material.clone(); o.material.transparent = true; walls.push(o); } });
    function cutaway() {
      const cx = cam.position.x - view.tx, cz = cam.position.z - view.tz, cl = Math.hypot(cx, cz) || 1;
      for (const w of walls) {
        const dx = w.position.x - view.tx, dz = w.position.z - view.tz;
        const along = (dx * cx + dz * cz) / cl;
        const ww = w.userData.wall, facing = Math.abs(ww.nx * cx / cl + ww.nz * cz / cl);
        const near = along > 1.2 && facing > 0.35 && view.el < 1.25;
        const target = near ? 0.12 : 1;
        w.material.opacity += (target - w.material.opacity) * 0.25;
        w.castShadow = w.material.opacity > 0.6; w.material.depthWrite = w.material.opacity > 0.6;
        if (w.userData.cap) w.userData.cap.visible = w.material.opacity > 0.4;
      }
    }
    const markSprites = []; root.traverse(o => { if (o.userData && o.userData.t0 !== undefined) markSprites.push(o); });
    // caption overlay
    const cap = document.createElement('div'); cap.className = 'cap3d'; stage.appendChild(cap);
    const hint = document.createElement('div'); hint.className = 'hint3d'; hint.textContent = 'Drag to rotate. Pinch or scroll to zoom. Double-tap to reset.'; stage.appendChild(hint);
    setTimeout(() => hint.classList.add('fade'), 3500);
    // ----- modes -----
    let pref = {}; try { pref = JSON.parse(localStorage.getItem('cqb-3d') || '{}'); } catch (e) { }
    const state = { light: night ? (pref.light === 'nvg' ? 'nvg' : 'torch') : (pref.light || 'day'), cam: 'orbit', who: Math.max(0, ops.findIndex(A => String(A.a.n) === '1')), yaw: 0, pitch: 0 };
    if (!ops.length && state.light !== 'day' && !night) state.light = 'day';
    const nvgOverlay = document.createElement('div'); nvgOverlay.className = 'nvg3d'; nvgOverlay.hidden = true; stage.appendChild(nvgOverlay);
    const ui = document.createElement('div'); ui.className = 'ctl3d';
    ui.innerHTML = `<div class="seg" data-g="light"><button data-v="day">Day</button><button data-v="torch">Torch</button><button data-v="nvg">NVG</button></div>` +
      (ops.length ? `<div class="seg" data-g="cam"><button data-v="orbit">Overview</button><button data-v="shoulder">Shoulder</button><button data-v="eye">Eye</button></div>` : '');
    host.appendChild(ui);
    function applyLight() {
      const L = state.light, dark = L !== 'day';
      hemi.intensity = L === 'day' ? 1.15 : L === 'torch' ? 0.1 : 0.42; hemi.color.set(L === 'nvg' ? 0xFFFFFF : 0xDDE8F2);
      sun.intensity = L === 'day' ? 2.1 : L === 'torch' ? 0.06 : 0.0; fill.intensity = L === 'day' ? 0.45 : 0.02;
      sc.background.set(dark ? 0x05080A : 0x101A1D); sc.fog.color.set(dark ? 0x05080A : 0x101A1D);
      grid.material.opacity = dark ? 0.12 : 0.45;
      for (const A of ops) {
        A.spot.intensity = L === 'torch' ? 34 : 0; A.spot.castShadow = L === 'torch'; A.beam.visible = L === 'torch';
        A.laser.forEach(m => m.visible = L === 'nvg'); A.dot.visible = L === 'nvg';
      }
      for (const A of actors) if (A.cone) { A.cone.material.opacity = L === 'nvg' ? 0.05 : L === 'torch' ? 0.1 : 0.16; A.cone.material.blending = L === 'torch' ? T.AdditiveBlending : T.NormalBlending; }
      renderer.domElement.style.filter = L === 'nvg' ? 'grayscale(1) sepia(1) hue-rotate(52deg) saturate(3.2) brightness(1.18) contrast(1.15)' : '';
      nvgOverlay.hidden = L !== 'nvg';
      renderer.toneMappingExposure = L === 'nvg' ? 1.1 : L === 'torch' ? 1.0 : 1.05;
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
    const home = Object.assign({}, view);
    function place() {
      cam.position.set(view.tx + view.r * Math.cos(view.el) * Math.sin(view.az), view.ty + view.r * Math.sin(view.el), view.tz + view.r * Math.cos(view.el) * Math.cos(view.az));
      cam.lookAt(view.tx, view.ty, view.tz);
    }
    // controls
    const el = renderer.domElement; el.style.touchAction = 'none';
    const ptrs = new Map(); let lastD = 0, lastTap = 0;
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); const n = performance.now(); if (n - lastTap < 300) { Object.assign(view, home); state.yaw = 0; state.pitch = 0; } lastTap = n; });
    el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; const [px, py] = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) {
        if (state.cam === 'orbit') { view.az -= (e.clientX - px) * 0.008; view.el = clamp(view.el + (e.clientY - py) * 0.006, 0.12, 1.45); }
        else { state.yaw = clamp(state.yaw - (e.clientX - px) * 0.006, -2.4, 2.4); state.pitch = clamp(state.pitch - (e.clientY - py) * 0.005, -0.9, 0.7); }
      }
      else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (lastD) view.r = clamp(view.r * lastD / d, 4, 90); lastD = d; }
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) lastD = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); view.r = clamp(view.r * (1 + Math.sign(e.deltaY) * 0.1), 4, 90); }, { passive: false });
    // resize
    function size2() { const w = host.clientWidth || 480, mx = host.closest && host.closest('.fig.max'), h = mx ? Math.max(160, stage.clientHeight || Math.round(w * 0.625)) : Math.round(w * 0.625); renderer.setSize(w, h, false); el.style.width = w + 'px'; el.style.height = h + 'px'; cam.aspect = w / h; cam.updateProjectionMatrix(); }
    size2(); const ro = new ResizeObserver(size2); ro.observe(host); ro.observe(stage); window.addEventListener('resize', size2);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now(); let raf = 0, lastF = 0;
    const L = S.loop || 8;
    const shRay = new T.Raycaster(); let shFaded = false;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (now - lastF < 30) return; lastF = now;
      const CLK = window.CQBClock; if (CLK) CLK.tick(now);
      const tt = reduce ? (scene.still || 4) : (CLK ? CLK.t : (now - t0) / 1000);
      const t = S.once ? Math.min(tt, L) : tt % L;
      for (const A of actors) {
        const a = A.a, [x, y, ang, lv] = kf(a.p, t);
        let px, pz, py = 0;
        if (isM3) { px = x; pz = y; py = (lv || 0) * (S.fh || FLOOR_H); } else { [px, pz] = W(x, y); py = ((lv || a.lv) || 0) * FLOOR_H; }
        if (A.g.userData.isDrone) { py += (a.alt || 3.2) + 0.08 * Math.sin(t * 4); A.g.userData.rotors.forEach((r, i) => r.rotation.y = t * 40 + i); A.g.userData.shadow.position.set(px, 0.02, pz); }
        A.g.position.set(px, py, pz); A.g.rotation.y = -ang * Math.PI / 180;
        const hidden = within(t, a.hide) || (a.from !== undefined && t < a.from);
        A.g.visible = !hidden;
        const ghost = within(t, a.unseen);
        if (ghost !== A.ghost) { setGhost(A.g, ghost); A.ghost = ghost; }
        if (A.cone) A.cone.visible = !within(t, a.nocone) && !within(t, a.down) && !ghost;
        if (A.g.userData.rifle) A.g.userData.rifle.rotation.z = within(t, a.down) ? -0.55 : 0;
        const dl = A.g.userData.dlegs;
        if (dl) {
          const dist = A.last ? Math.hypot(px - A.last[0], pz - A.last[1]) : 0; A.last = [px, pz];
          A.speed = (A.speed || 0) * 0.7 + Math.min(dist, 0.3) * 0.3 * 33; A.phase = (A.phase || 0) + dist * 9;
          const amp = Math.min(1, A.speed * 0.9);
          dl.forEach((h, k) => h.rotation.z = Math.sin(A.phase + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.55 * amp);
          A.g.userData.tail.rotation.x = Math.sin(t * 9) * 0.35;
        }
        const legs = A.g.userData.legs;
        if (legs) {
          const dist = A.last ? Math.hypot(px - A.last[0], pz - A.last[1]) : 0; A.last = [px, pz];
          A.speed = (A.speed || 0) * 0.7 + Math.min(dist, 0.3) * 0.3 * 33;
          A.phase = (A.phase || 0) + dist * 5.2;
          const amp = Math.min(1, A.speed * 0.9);
          for (let k = 0; k < 2; k++) {
            const ph = A.phase + k * Math.PI, sw = Math.sin(ph) * 0.42 * amp;
            legs[k * 2].rotation.z = sw; legs[k * 2 + 1].rotation.z = -Math.max(0, Math.cos(ph)) * 0.75 * amp;
            const arm = A.g.userData['arm' + k]; if (arm) arm.rotation.z = -sw * 0.8;
          }
          A.g.position.y += Math.abs(Math.sin(A.phase)) * 0.035 * amp;
        }
        A.ring.visible = within(t, a.seen); if (A.ring.visible) A.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 6));
        if (A.g.userData.marker) { A.g.userData.marker.rotation.y = t * 1.8; A.g.userData.marker.position.y = 2.1 + 0.06 * Math.sin(t * 3); }
      }
      for (const sh of shots) {
        const [t1, x1, y1, x2, y2] = sh.s; const on = t >= t1 && t < t1 + 0.3;
        sh.line.visible = on; sh.fl.intensity = on ? 30 * (1 - (t - t1) / 0.3) : 0;
        if (on) {
          let a, b, c, d, h1 = 1.4, h2 = 1.3;
          if (isM3) { a = x1; b = y1; c = x2; d = y2; h1 = (sh.s[5] || 0) * FLOOR_H + 1.4; h2 = (sh.s[6] || 0) * FLOOR_H + 1.3; } else { [a, b] = W(x1, y1); [c, d] = W(x2, y2); }
          const k = Math.min(1, (t - t1) / 0.12);
          sh.line.geometry.setFromPoints([new T.Vector3(a, h1, b), new T.Vector3(a + (c - a) * k, h1 + (h2 - h1) * k, b + (d - b) * k)]); sh.fl.position.set(a, h1, b);
        }
      }
      for (const o of timedFills) o.visible = t >= o.userData.t[0] && t < o.userData.t[1];
      for (const o of markSprites) o.visible = t >= o.userData.t0;
      if (S.caps) { const c = S.caps.find(c => t >= c[0] && t < c[1]); const txt = c ? c[2] : ''; if (cap.textContent !== txt) { cap.textContent = txt; cap.hidden = !txt; } }
      if (state.light === 'nvg') for (const A of ops) {
        if (!A.g.visible) { A.dot.visible = false; continue; }
        const o = new T.Vector3(), d = new T.Vector3(1, 0, 0); A.muzzle.getWorldPosition(o); d.transformDirection(A.muzzle.matrixWorld);
        ray.set(o, d); ray.far = 25; const hit = ray.intersectObjects(wallList, false)[0];
        const len = hit ? hit.distance : (o.y > 0.05 && d.y < -0.01 ? Math.min(25, o.y / -d.y) : 25);
        A.laser.forEach(m => m.scale.x = len); A.dot.visible = true; A.dot.position.copy(o).addScaledVector(d, len - 0.02);
      }
      if (state.cam === 'orbit') { place(); cutaway(); for (const sp of sceneLabels) sp.visible = true; }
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
      renderer.render(sc, cam);
    }
    applyLight(); applyCam();
    raf = requestAnimationFrame(frame);
    cur = { renderer, ro, raf: () => raf, host, sc, cap, hint, view, size2 };
    return cur;
  }
  function unmount() {
    if (!cur) return;
    cancelAnimationFrame(cur.raf()); cur.ro.disconnect(); window.removeEventListener('resize', cur.size2);
    cur.sc.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } });
    cur.renderer.dispose(); cur.renderer.forceContextLoss && cur.renderer.forceContextLoss();
    cur.renderer.domElement.remove(); cur.cap.remove(); cur.hint.remove(); cur.host.querySelectorAll('.ctl3d,.nvg3d,.stage3d').forEach(n => n.remove()); cur = null; MAT = null;
  }
  function has3D(scene) { return !!(scene && (scene.m3 || scene.s3 || (scene.d === 'plan' && scene.s && !scene.s.sec && !scene.s.no3d))); }
  window.CQB3D = { supported, mount, unmount, has3D };
})();
