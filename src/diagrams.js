// Plan-view diagram engine. Each diagram is a function of time t (seconds) returning SVG markup.
// Symbology follows map convention: friendly blue circles, hostile red diamonds, civilian green squares.
const K = {
  wall: '#C9D3CC', grid: 'rgba(201,211,204,0.07)', ink: '#EEF2EC', muted: '#8FA3A0',
  blue: '#5AA9E6', red: '#E5533D', green: '#63B97A', yellow: '#E8C547', panel: '#213237', ground: '#172327'
};
const W = 480, H = 300;
const rad = a => a * Math.PI / 180;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Static definitions shared by every diagram (gradients, patterns, markers). Mounted once per SVG.
const DEFS = `<defs>
<radialGradient id="sh"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="hl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="vig" cx=".5" cy=".5" r=".72"><stop offset=".62" stop-color="#05090A" stop-opacity="0"/><stop offset="1" stop-color="#05090A" stop-opacity=".5"/></radialGradient>
<radialGradient id="flash"><stop offset="0" stop-color="#FFF6C8"/><stop offset=".4" stop-color="#E8C547" stop-opacity=".9"/><stop offset="1" stop-color="#E8C547" stop-opacity="0"/></radialGradient>
<radialGradient id="halo"><stop offset=".55" stop-color="#E5533D" stop-opacity="0"/><stop offset=".8" stop-color="#E5533D" stop-opacity=".35"/><stop offset="1" stop-color="#E5533D" stop-opacity="0"/></radialGradient>
<linearGradient id="cardg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#283C42"/><stop offset="1" stop-color="#1D2D32"/></linearGradient>
<linearGradient id="cardo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1F3036" stop-opacity=".7"/><stop offset="1" stop-color="#1A282C" stop-opacity=".5"/></linearGradient>
<linearGradient id="wallg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E4EAE5"/><stop offset="1" stop-color="#B9C6C0"/></linearGradient>
<pattern id="tile" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#1C2B30"/><path d="M16 .5H.5V16" fill="none" stroke="#C9D3CC" stroke-opacity=".045"/></pattern>
<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#C9D3CC" stroke-opacity=".12" stroke-width="2"/></pattern>
<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 Z" fill="#8FA3A0"/></marker>
</defs>`;
const OVERLAY = `<rect x="0" y="0" width="480" height="300" fill="url(#vig)" pointer-events="none"/>`;

function grid() {
  let s = `<rect x="0" y="0" width="${W}" height="${H}" fill="#152126"/>`;
  for (let x = 0; x <= W; x += 32) s += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#C9D3CC" stroke-opacity="${x % 160 === 0 ? .09 : .04}"/>`;
  for (let y = 0; y <= H; y += 32) s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#C9D3CC" stroke-opacity="${y % 160 === 0 ? .09 : .04}"/>`;
  return s;
}
function scale(x = 16, y = 288) {
  return `<g opacity=".85"><rect x="${x}" y="${y - 3}" width="16" height="5" fill="${K.wall}"/><rect x="${x + 16}" y="${y - 3}" width="16" height="5" fill="none" stroke="${K.wall}"/>` +
    `<text x="${x + 38}" y="${y + 2}" class="dl sm">1 m</text></g>`;
}
function wallLine(x1, y1, x2, y2, w = 7) {
  return `<line x1="${x1 + 1.8}" y1="${y1 + 2.4}" x2="${x2 + 1.8}" y2="${y2 + 2.4}" stroke="#000" stroke-opacity=".45" stroke-width="${w + 1}" stroke-linecap="square"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#D6DFD9" stroke-width="${w}" stroke-linecap="square"/>` +
    (w >= 5 ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8C9D97" stroke-width="${w - 4.6}" stroke-linecap="square"/>` : '');
}
function wall(pts, w = 7) {
  let s = '';
  for (let i = 0; i < pts.length - 1; i++) s += wallLine(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w);
  return s;
}
// Rectangular room: tiled floor, shaded walls, doors drawn with leaf and swing.
function room(x, y, w, h, doors = []) {
  const sides = { t: [[x, y], [x + w, y]], r: [[x + w, y], [x + w, y + h]], b: [[x + w, y + h], [x, y + h]], l: [[x, y + h], [x, y]] };
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#tile)"/>`;
  let leaves = '';
  for (const k of ['t', 'r', 'b', 'l']) {
    const [p, q] = sides[k];
    const horiz = p[1] === q[1];
    const ds = doors.filter(d => d.side === k).map(d => [Math.min(d.a, d.b), Math.max(d.a, d.b)]).sort((a, b) => a[0] - b[0]);
    let lo = horiz ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]);
    const hi = horiz ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
    const runs = [];
    for (const [a, b] of ds) {
      runs.push([lo, a]); lo = b;
      const L = b - a, nx = k === 'l' ? 1 : k === 'r' ? -1 : 0, ny = k === 't' ? 1 : k === 'b' ? -1 : 0;
      const hx = horiz ? a : p[0], hy = horiz ? p[1] : a;
      const ex = hx + nx * L * 0.92, ey = hy + ny * L * 0.92;
      const fx = horiz ? b : p[0], fy = horiz ? p[1] : b;
      const sweep = (k === 't' || k === 'r') ? 1 : 0;
      leaves += `<g opacity=".45"><line x1="${hx}" y1="${hy}" x2="${ex}" y2="${ey}" stroke="${K.wall}" stroke-width="2"/><path d="M${ex},${ey} A${L},${L} 0 0 ${sweep ^ (k === 'l' || k === 'r' ? 1 : 0)} ${fx},${fy}" fill="none" stroke="${K.wall}" stroke-width="1" stroke-dasharray="2 3"/></g>`;
    }
    runs.push([lo, hi]);
    for (const [a, b] of runs) {
      if (b - a < 1) continue;
      s += horiz ? wallLine(a, p[1], b, p[1]) : wallLine(p[0], a, p[0], b);
    }
  }
  return s + leaves;
}
function cone(x, y, ang, len, spread, col, op = 0.22, dashed = false) {
  if (!len) return '';
  const w = (L, o) => {
    const a1 = rad(ang - spread / 2), a2 = rad(ang + spread / 2);
    return `<path d="M${x},${y} L${x + L * Math.cos(a1)},${y + L * Math.sin(a1)} A${L},${L} 0 0 1 ${x + L * Math.cos(a2)},${y + L * Math.sin(a2)} Z" fill="${col}" fill-opacity="${o}"/>`;
  };
  const a1 = rad(ang - spread / 2), a2 = rad(ang + spread / 2);
  return `<g>${w(len, op * 0.42)}${w(len * 0.66, op * 0.42)}${w(len * 0.36, op * 0.5)}` +
    `<line x1="${x}" y1="${y}" x2="${x + len * Math.cos(a1)}" y2="${y + len * Math.sin(a1)}" stroke="${col}" stroke-opacity="${op * 1.6}" ${dashed ? 'stroke-dasharray="4 4"' : ''}/>` +
    `<line x1="${x}" y1="${y}" x2="${x + len * Math.cos(a2)}" y2="${y + len * Math.sin(a2)}" stroke="${col}" stroke-opacity="${op * 1.6}" ${dashed ? 'stroke-dasharray="4 4"' : ''}/></g>`;
}
// Friendly operator seen from above: shadow, shoulders, helmet, rifle, number badge.
function op(x, y, ang, o = {}) {
  const col = o.col || K.blue, sc = (o.r || 9) / 9;
  let s = '';
  if (o.cone) s += cone(x, y, ang, o.cone, o.spread || 30, o.coneCol || col, o.coneOp || 0.22, o.dashed);
  const a = rad(ang), ca = Math.cos(a), sa = Math.sin(a);
  const P = (f, sd) => [x + (ca * f - sa * sd) * sc, y + (sa * f + ca * sd) * sc];
  // o.twist: degrees the shoulders turn with a step while the rifle stays on its line
  const bang = ang + (o.twist || 0), b = rad(bang), cb = Math.cos(b), sb = Math.sin(b), Q = (f, sd) => [x + (cb * f - sb * sd) * sc, y + (sb * f + cb * sd) * sc];
  const down = o.muzzleDown;
  const [m1x, m1y] = P(down ? 10 : 24, 1.5), [g1x, g1y] = P(-2, 2.5);
  const [lsx, lsy] = Q(0, -8), [rsx, rsy] = Q(0, 8), [hx, hy] = P(down ? 7 : 12, 1.5), [h2x, h2y] = P(3, 4);
  s += `<ellipse cx="${x + 2.5}" cy="${y + 3.5}" rx="${15 * sc}" ry="${13 * sc}" fill="url(#sh)"/>`;
  s += `<line x1="${lsx}" y1="${lsy}" x2="${hx}" y2="${hy}" stroke="${col}" stroke-width="${3.2 * sc}" stroke-linecap="round"/>`;
  s += `<line x1="${g1x}" y1="${g1y}" x2="${m1x}" y2="${m1y}" stroke="#0B1417" stroke-width="${3.6 * sc}" stroke-linecap="round" ${down ? 'stroke-dasharray="3 2.5"' : ''}/>`;
  s += `<line x1="${g1x}" y1="${g1y}" x2="${m1x}" y2="${m1y}" stroke="${col}" stroke-opacity=".55" stroke-width="${1.2 * sc}" stroke-linecap="round"/>`;
  s += `<line x1="${rsx}" y1="${rsy}" x2="${h2x}" y2="${h2y}" stroke="${col}" stroke-width="${3.2 * sc}" stroke-linecap="round"/>`;
  s += `<ellipse cx="${x}" cy="${y}" rx="${6 * sc}" ry="${10.5 * sc}" transform="rotate(${bang} ${x} ${y})" fill="${col}" stroke="#0B1417" stroke-width="1.4"/>`;
  s += `<ellipse cx="${x}" cy="${y}" rx="${6 * sc}" ry="${10.5 * sc}" transform="rotate(${bang} ${x} ${y})" fill="#000" fill-opacity=".18"/>`;
  s += `<circle cx="${x}" cy="${y}" r="${6.2 * sc}" fill="${col}" stroke="#0B1417" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="${6.2 * sc}" fill="url(#hl)"/>`;
  if (o.n) { const [bx, by] = P(-9, -9); s += `<circle cx="${bx}" cy="${by}" r="${6.2}" fill="#0B1417" stroke="${col}" stroke-width="1.2"/><text x="${bx}" y="${by + 3.2}" text-anchor="middle" class="dl n2" fill="${K.ink}">${o.n}</text>`; }
  return s;
}
function droneG(x, y, ang, o = {}) {
  const c = o.col || K.yellow, a = rad(ang + 45);
  let s = '';
  if (o.fp) s += `<circle cx="${x}" cy="${y}" r="${o.fp}" fill="${c}" fill-opacity=".07" stroke="${c}" stroke-opacity=".45" stroke-dasharray="4 4"/>`;
  s += `<ellipse cx="${x + 6}" cy="${y + 9}" rx="11" ry="6" fill="#000" fill-opacity=".28"/>`;
  for (let k = 0; k < 4; k++) {
    const ax = x + Math.cos(a + k * Math.PI / 2) * 9, ay = y + Math.sin(a + k * Math.PI / 2) * 9;
    s += `<line x1="${x}" y1="${y}" x2="${ax}" y2="${ay}" stroke="#0B1417" stroke-width="3.4"/><line x1="${x}" y1="${y}" x2="${ax}" y2="${ay}" stroke="${c}" stroke-width="1.6"/>`;
    s += `<circle cx="${ax}" cy="${ay}" r="4.6" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="1.1"/>`;
  }
  s += `<rect x="${x - 3.6}" y="${y - 3.6}" width="7.2" height="7.2" rx="1.6" transform="rotate(${ang} ${x} ${y})" fill="${c}" stroke="#0B1417" stroke-width="1"/>`;
  if (o.n) s += `<text x="${x + 13}" y="${y - 9}" class="dl sm" fill="${c}">${o.n}</text>`;
  return s;
}
function dogG(x, y, ang, c, n) {
  const a = rad(ang), P = (f, sd) => [x + Math.cos(a) * f - Math.sin(a) * sd, y + Math.sin(a) * f + Math.cos(a) * sd];
  const [hx, hy] = P(10, 0), [tx, ty] = P(-11, 0), [t2x, t2y] = P(-17, 3);
  let s = `<ellipse cx="${x + 2}" cy="${y + 3}" rx="12" ry="7" fill="#000" fill-opacity=".28" transform="rotate(${ang} ${x + 2} ${y + 3})"/>`;
  s += `<line x1="${tx}" y1="${ty}" x2="${t2x}" y2="${t2y}" stroke="#A07A50" stroke-width="2" stroke-linecap="round"/>`;
  s += `<ellipse cx="${x}" cy="${y}" rx="10" ry="4.6" transform="rotate(${ang} ${x} ${y})" fill="#A07A50" stroke="#0B1417" stroke-width="1.2"/>`;
  s += `<ellipse cx="${x - 1}" cy="${y}" rx="4.5" ry="4.8" transform="rotate(${ang} ${x - 1} ${y})" fill="${c}" fill-opacity=".85"/>`;
  s += `<circle cx="${hx}" cy="${hy}" r="3.6" fill="#7A5A38" stroke="#0B1417" stroke-width="1"/>`;
  if (n) s += `<text x="${x}" y="${y - 10}" text-anchor="middle" class="dl sm" fill="${c}">${n}</text>`;
  return s;
}
function heliG(x, y, ang, t, n) {
  const a = rad(ang), P = (f, sd) => [x + Math.cos(a) * f - Math.sin(a) * sd, y + Math.sin(a) * f + Math.cos(a) * sd];
  const [tx, ty] = P(-34, 0), [fx, fy] = P(-40, 0);
  let s = `<ellipse cx="${x + 10}" cy="${y + 14}" rx="30" ry="12" fill="#000" fill-opacity=".25"/>`;
  s += `<line x1="${x}" y1="${y}" x2="${tx}" y2="${ty}" stroke="#0B1417" stroke-width="6" stroke-linecap="round"/><line x1="${x}" y1="${y}" x2="${tx}" y2="${ty}" stroke="#8FA3A0" stroke-width="3.4" stroke-linecap="round"/>`;
  s += `<circle cx="${fx}" cy="${fy}" r="6" fill="none" stroke="#C9D3CC" stroke-opacity=".5"/>`;
  s += `<ellipse cx="${x}" cy="${y}" rx="17" ry="9" transform="rotate(${ang} ${x} ${y})" fill="#55666A" stroke="#0B1417" stroke-width="1.4"/>`;
  const [wx, wy] = P(9, 0); s += `<ellipse cx="${wx}" cy="${wy}" rx="6" ry="6" fill="#9FD0F5" fill-opacity=".45"/>`;
  s += `<circle cx="${x}" cy="${y}" r="30" fill="#C9D3CC" fill-opacity=".06" stroke="#C9D3CC" stroke-opacity=".35" stroke-dasharray="6 5" transform="rotate(${(t * 400) % 360} ${x} ${y})"/>`;
  if (n) s += `<text x="${x}" y="${y - 34}" text-anchor="middle" class="dl sm" fill="${K.ink}">${n}</text>`;
  return s;
}
function hostile(x, y, o = {}) {
  const r = o.r || 10, col = o.col || K.red;
  let s = '';
  if (o.cone) s += cone(x, y, o.ang || 180, o.cone, o.spread || 26, K.red, o.coneOp || 0.18);
  if (o.hidden) return s + `<path d="M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z" fill="${K.red}" fill-opacity=".06" stroke="${K.red}" stroke-width="1.5" stroke-dasharray="3 3" stroke-opacity=".6"/><text x="${x}" y="${y + 3.5}" text-anchor="middle" class="dl sm" fill="${K.red}" opacity=".7">?</text>`;
  s += `<ellipse cx="${x + 2.5}" cy="${y + 3.5}" rx="${r * 1.5}" ry="${r * 1.3}" fill="url(#sh)"/>`;
  if (o.seen) s += `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="url(#halo)"/><circle cx="${x}" cy="${y}" r="${r + 7}" fill="none" stroke="${K.red}" stroke-width="1.5" stroke-dasharray="${r * 1.2} 4" opacity=".9"/>`;
  s += `<path d="M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z" fill="${col}" stroke="#3A0E07" stroke-width="1.6"/>`;
  s += `<path d="M${x},${y - r} L${x + r},${y} L${x},${y + r} L${x - r},${y} Z" fill="url(#hl)"/>`;
  return s;
}
function civ(x, y, o = {}) {
  const r = o.r || 8;
  if (o.hidden) return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="3" fill="${K.green}" fill-opacity=".06" stroke="${K.green}" stroke-width="1.5" stroke-dasharray="3 3" stroke-opacity=".6"/>`;
  return `<ellipse cx="${x + 2.5}" cy="${y + 3.5}" rx="${r * 1.6}" ry="${r * 1.4}" fill="url(#sh)"/><rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="3" fill="${K.green}" stroke="#0E2A16" stroke-width="1.6"/><rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="3" fill="url(#hl)"/>`;
}
function txt(x, y, s, cls = 'dl', anchor = 'start', fill) {
  return `<text x="${x}" y="${y}" class="${cls} halo" text-anchor="${anchor}" ${fill ? `fill="${fill}"` : ''}>${esc(s)}</text>`;
}
function bubble(x, y, s, col = K.blue, show = 1) {
  if (show <= 0) return '';
  y = Math.max(y, 28);
  const w = s.length * 7 + 22;
  return `<g opacity="${show}"><rect x="${x - w / 2 + 2}" y="${y - 25}" width="${w}" height="22" rx="11" fill="#000" fill-opacity=".35"/>` +
    `<rect x="${x - w / 2}" y="${y - 27}" width="${w}" height="22" rx="11" fill="#22343A" stroke="${col}" stroke-width="1.4"/>` +
    `<circle cx="${x - w / 2 + 11}" cy="${y - 16}" r="3.5" fill="${col}"/>` +
    `<path d="M${x - 5},${y - 5.5} L${x},${y + 1} L${x + 5},${y - 5.5}" fill="#22343A" stroke="${col}" stroke-width="1.4"/>` +
    `<text x="${x + 5}" y="${y - 12}" text-anchor="middle" class="dl b" fill="${K.ink}">${esc(s)}</text></g>`;
}
// Where a speech bubble goes: where the scene asked unless someone would be under it, then the nearest clear spot on the plan.
// Worked out once for each bubble, over the whole time it shows, so it never jumps while being read.
const spots = new WeakMap();
function spot(S, b) {
  let at = spots.get(b); if (at) return at;
  const w = b[4].length * 7 + 22, who = [];
  for (let t = b[0]; t <= b[1]; t += 0.1) for (const a of S.actors || []) if (a.p && !a.heli && !within(t, a.hide) && !within(t, a.unseen) && !(a.from !== undefined && t < a.from)) who.push(where(a.p, t));
  // 18 px: a figure's body and its number badge
  const under = ([x, y]) => who.filter(q => q[0] > x - w / 2 - 18 && q[0] < x + w / 2 + 18 && q[1] > y - 45 && q[1] < y + 13).length;
  const tries = [];
  for (const dy of [0, -24, -48, -72, -96, 44, 68, 92, 116, 140, 164, 188]) for (const dx of [0, -60, 60, -120, 120, -180, 180, -240, 240]) tries.push([clamp(b[2] + dx, w / 2 + 4, 476 - w / 2), clamp(b[3] + dy, 28, 296), Math.hypot(dx, dy * 1.6)]);
  tries.sort((p, q) => p[2] - q[2]);
  let fewest = Infinity;
  for (const c of tries) { const n = under(c); if (n < fewest) { fewest = n; at = [c[0], c[1]]; } if (!n) break; }
  spots.set(b, at); return at;
}
// How a card's text breaks into lines, and the height it needs. `small` is the tighter setting for crowded scenes,
// where a one or two letter title (a grade, say) also moves beside the text instead of sitting above it.
function cardText(w, title, body, num, small) {
  const tag = !!(small && body && title && title.length <= 2 && num === undefined);
  const indent = tag ? 34 : num !== undefined ? 46 : 16;
  const room = w - indent - (small ? 8 : 12), lh = small ? 13 : 16, head = small ? 19 : 25, first = tag ? 16 : small ? 35 : 44;
  const tl = title && !tag ? wrap(title, room / 7.6) : [], bl = body ? wrap(body, room / (small ? 5.6 : 6.6)) : [];
  const off = Math.max(0, tl.length - 1) * 17;
  return { tag, indent, tl, bl, off, lh, head, first, need: (bl.length ? first + off + (bl.length - 1) * lh : head + off) + (small ? 5 : 6) };
}
function card(x, y, w, h, title, body, on, col = K.blue, num, small = false) {
  let s = `<rect x="${x + 1.5}" y="${y + 2.5}" width="${w}" height="${h}" rx="8" fill="#000" fill-opacity="${on ? .35 : .15}"/>`;
  s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="url(#${on ? 'cardg' : 'cardo'})" stroke="${on ? col : 'rgba(201,211,204,.14)'}" stroke-width="${on ? 1.6 : 1}"/>`;
  if (on) s += `<rect x="${x}" y="${y + 10}" width="3.5" height="${Math.max(10, h - 20)}" rx="1.75" fill="${col}"/>`;
  const { tag, indent, tl, bl, off, lh, head, first } = cardText(w, title, body, num, small), tx = x + indent;
  if (num !== undefined) s += `<text x="${x + 16}" y="${y + 35}" class="dh" fill="${on ? col : K.muted}" font-size="30" opacity="${on ? 1 : .6}">${num}</text>`;
  if (tag) s += `<text x="${x + 14}" y="${y + h / 2 + 6}" class="dh" fill="${on ? col : K.muted}">${esc(title)}</text>`;
  tl.forEach((ln, i) => { s += `<text x="${tx}" y="${y + head + i * 17}" class="dl b" fill="${on ? K.ink : '#C3CEC9'}" font-size="14">${esc(ln)}</text>`; });
  bl.forEach((ln, i) => { s += `<text x="${tx}" y="${y + first + off + i * lh}" class="dl${small ? ' sm' : ''}" fill="${on ? '#AFC0BB' : K.muted}">${esc(ln)}</text>`; });
  return s;
}
function wrap(s, n) {
  const out = []; let cur = '';
  for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n) { out.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const inTri = (p, a, b, c) => {
  const d = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
  const d1 = d(p, a, b), d2 = d(p, b, c), d3 = d(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
// Stick figure in side view facing right. rifle angle in degrees (0 = level, positive = muzzle down).
function figure(x, y, rifleAng, o = {}) {
  const c = o.col || K.ink;
  let s = `<circle cx="${x}" cy="${y - 92}" r="11" fill="none" stroke="${c}" stroke-width="2.5"/>`;
  s += `<line x1="${x}" y1="${y - 80}" x2="${x - 4}" y2="${y - 30}" stroke="${c}" stroke-width="2.5"/>`;
  s += `<line x1="${x - 4}" y1="${y - 30}" x2="${x - 16}" y2="${y}" stroke="${c}" stroke-width="2.5"/><line x1="${x - 4}" y1="${y - 30}" x2="${x + 12}" y2="${y}" stroke="${c}" stroke-width="2.5"/>`;
  const sx = x + (o.compress ? 2 : 6), sy = y - (o.shoulder || 70);
  const a = rad(rifleAng), L = o.compress ? 52 : 70;
  const bx = sx + L * Math.cos(a), by = sy + L * Math.sin(a);
  s += `<line x1="${sx - 14 * Math.cos(a)}" y1="${sy - 14 * Math.sin(a)}" x2="${bx}" y2="${by}" stroke="${o.rcol || K.blue}" stroke-width="5" stroke-linecap="round"/>`;
  s += `<line x1="${x}" y1="${y - 74}" x2="${sx + 8 * Math.cos(a)}" y2="${sy + 8 * Math.sin(a)}" stroke="${c}" stroke-width="2.5"/>`;
  s += `<line x1="${x}" y1="${y - 74}" x2="${sx + 34 * Math.cos(a)}" y2="${sy + 34 * Math.sin(a)}" stroke="${c}" stroke-width="2.5"/>`;
  if (o.eye) s += `<line x1="${x + 8}" y1="${y - 94}" x2="${x + 140}" y2="${y - 94}" stroke="${K.yellow}" stroke-width="1.5" stroke-dasharray="5 4" opacity=".8"/>`;
  return s;
}

const D = {};

D.ranges = t => {
  const ox = 40, oy = 150;
  const R = [[5, 80], [10, 150], [25, 400]];
  let s = grid();
  s += `<path d="M${ox},${oy - 400} A400,400 0 0 1 ${ox},${oy + 400} Z" fill="${K.blue}" fill-opacity=".05"/>`;
  s += `<path d="M${ox},${oy - 80} A80,80 0 0 1 ${ox},${oy + 80} Z" fill="${K.blue}" fill-opacity=".10"/>`;
  for (const [m, r] of R) {
    s += `<path d="M${ox},${oy - r} A${r},${r} 0 0 1 ${ox},${oy + r}" fill="none" stroke="${K.wall}" stroke-opacity=".5" stroke-dasharray="4 5"/>`;
    s += m === 25 ? txt(ox + 300, 40, '25 m', 'dl b') : txt(ox + r * 0.71 + 6, oy - r * 0.71 - 4, `${m} m`, 'dl b');
  }
  const p = (t % 3) / 3;
  s += `<path d="M${ox},${oy - p * 400} A${p * 400},${p * 400} 0 0 1 ${ox},${oy + p * 400}" fill="none" stroke="${K.blue}" stroke-opacity="${0.6 * (1 - p)}" stroke-width="2"/>`;
  s += op(ox, oy, 0, {});
  s += hostile(100, 120) + civ(112, 170) + hostile(205, 205, { r: 9 });
  s += txt(70, 270, 'Many fights inside 5 m', 'dl', 'start', K.ink) + txt(250, 270, 'Most inside 25 m', 'dl', 'start', K.ink);
  return s;
};

D.principles = t => {
  const on = Math.floor(t / 2.2) % 3;
  const items = [['Surprise', 'He does not know you are coming, or from where.'], ['Speed', 'Faster than he can react, never faster than you can shoot.'], ['Controlled aggression', 'Total commitment with full control of weapon and judgement.']];
  let s = '';
  items.forEach(([h, b], i) => {
    const x = 16 + i * 152, y = 40;
    s += card(x, y, 144, 220, '', '', on === i, K.blue);
    const cx = x + 72, cy = y + 72;
    const col = on === i ? K.blue : K.muted;
    if (i === 0) s += `<path d="M${cx - 34},${cy} Q${cx},${cy - 30} ${cx + 34},${cy} Q${cx},${cy + 30} ${cx - 34},${cy} Z" fill="none" stroke="${col}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="10" fill="${col}"/>`;
    if (i === 1) for (let k = 0; k < 3; k++) { const dx = cx - 26 + k * 18 + (on === 1 ? (t * 30 % 18) : 0); s += `<polyline points="${dx},${cy - 20} ${dx + 16},${cy} ${dx},${cy + 20}" fill="none" stroke="${col}" stroke-width="4" opacity="${1 - k * 0.25}"/>`; }
    if (i === 2) s += `<circle cx="${cx}" cy="${cy}" r="28" fill="none" stroke="${col}" stroke-width="3"/><line x1="${cx - 40}" y1="${cy}" x2="${cx + 40}" y2="${cy}" stroke="${col}" stroke-width="2"/><line x1="${cx}" y1="${cy - 40}" x2="${cx}" y2="${cy + 40}" stroke="${col}" stroke-width="2"/>`;
    s += `<text x="${cx}" y="${y + 138}" text-anchor="middle" class="dh" fill="${K.ink}" font-size="${i === 2 ? 17 : 20}">${h}</text>`;
    wrap(b, 20).forEach((ln, k) => s += `<text x="${cx}" y="${y + 160 + k * 15}" text-anchor="middle" class="dl sm" fill="${K.muted}">${esc(ln)}</text>`);
  });
  return s;
};

D.defender = t => {
  let s = grid() + room(200, 30, 260, 240, [{ side: 'l', a: 128, b: 172 }]);
  s += `<rect x="372" y="205" width="64" height="22" rx="3" fill="${K.muted}" fill-opacity=".35" stroke="${K.muted}"/>` + txt(404, 245, 'cover', 'dl sm', 'middle');
  const pulse = 0.14 + 0.08 * Math.sin(t * 3);
  const ang = Math.atan2(150 - 196, 200 - 405) * 180 / Math.PI;
  s += hostile(405, 196, { cone: 230, ang, spread: 18, coneOp: pulse });
  s += op(180, 112, 90, { n: 1 }) + op(180, 88, 90, { n: 2 }) + op(180, 64, 90, { n: 3 });
  s += txt(24, 250, 'Stack waits outside', 'dl', 'start', K.ink) + txt(300, 290, 'Defender: in cover, aimed at the door', 'dl', 'middle', K.ink);
  return s + scale();
};

D.progression = t => {
  const steps = ['Talk-through', 'Walk-through', 'Dry run', 'Simulation', 'Marking rounds', 'Live fire'];
  const k = (t / 1.3) % (steps.length + 1.5);
  let s = '';
  steps.forEach((st, i) => {
    const x = 20 + i * 74, y = 240 - i * 34, on = i <= k - 0.5;
    s += `<rect x="${x}" y="${y}" width="70" height="${280 - y}" fill="${on ? K.blue : K.panel}" fill-opacity="${on ? .28 : 1}" stroke="${on ? K.blue : 'rgba(201,211,204,.2)'}"/>`;
    s += `<text x="${x + 35}" y="${y - 8}" text-anchor="middle" class="dl ${on ? 'b' : ''}" fill="${on ? K.ink : K.muted}" font-size="11">${st}</text>`;
  });
  const i = Math.min(steps.length - 1, Math.floor(k));
  s += op(20 + i * 74 + 35, 240 - i * 34 + 18, -90, { r: 8 });
  s += `<line x1="12" y1="280" x2="468" y2="280" stroke="${K.wall}" stroke-width="2"/>`;
  return s;
};

D.rules = t => {
  const on = Math.floor(t / 2.5) % 4;
  const r = [['Treat every weapon as loaded', 'Always, even when you checked it yourself.'], ['Never point it at what you will not destroy', 'Teammates, hostages, civilians.'], ['Finger off the trigger', 'Until sights are on and you have decided.'], ['Know the target and beyond', 'Walls, floors and people behind it.']];
  let s = '';
  r.forEach(([h, b], i) => { const x = 16 + (i % 2) * 228, y = 22 + Math.floor(i / 2) * 136; s += card(x, y, 220, 124, h, b, on === i, K.yellow, i + 1); });
  return s;
};

D.muzzle = t => {
  const flick = 0.22 + 0.1 * Math.sin(t * 5);
  let s = `<line x1="240" y1="20" x2="240" y2="280" stroke="${K.wall}" stroke-opacity=".15"/>`;
  s += `${wallLine(20, 70, 220, 70)}`;
  s += op(150, 92, 0, { n: 1 }) + op(70, 150, -22, { col: K.blue, cone: 150, spread: 16, coneCol: K.red, coneOp: flick, n: 2 });
  s += txt(120, 270, 'Flagging: muzzle crosses a friend', 'dl b', 'middle', K.red);
  s += `${wallLine(260, 70, 460, 70)}`;
  s += op(390, 92, 0, { n: 1 }) + op(310, 150, 75, { cone: 60, spread: 22, coneOp: .2, muzzleDown: true, n: 2 });
  s += txt(360, 270, 'Safe: muzzle lowered, clear of him', 'dl b', 'middle', K.blue);
  return s;
};

D.trigger = t => {
  const ph = (t % 7) / 7, decided = ph > 0.5;
  const k = ease(clamp((ph - 0.5) / 0.08));
  let s = '';
  // rifle silhouette, side view
  s += `<path d="M70,140 L150,132 L150,160 L82,170 Z" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<rect x="150" y="128" width="120" height="26" rx="3" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<rect x="270" y="132" width="80" height="18" rx="3" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<line x1="350" y1="141" x2="420" y2="141" stroke="${K.wall}" stroke-width="5"/>`;
  s += `<path d="M215,154 L238,154 L232,206 L212,204 Z" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<path d="M168,154 L186,154 L180,196 L163,193 Z" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<path d="M186,156 Q190,176 210,172 L210,154" fill="none" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<line x1="197" y1="155" x2="199" y2="167" stroke="${K.yellow}" stroke-width="3"/>`;
  // safety catch
  s += `<circle cx="178" cy="141" r="5" fill="${decided ? K.red : K.green}"/>` + txt(178, 118, decided ? 'Safety off' : 'Safety on', 'dl sm', 'middle', decided ? K.red : K.green);
  // finger
  const fx = lerp(222, 198, k), fy = lerp(150, 165, k);
  s += `<path d="M178,170 Q186,${lerp(156, 168, k)} ${fx},${fy}" fill="none" stroke="${K.blue}" stroke-width="7" stroke-linecap="round"/>`;
  s += hostile(440, 141, { hidden: !decided });
  s += txt(240, 250, decided ? 'Sights on, decision made: finger on the trigger' : 'No decision yet: finger straight along the frame', 'dl b', 'middle', K.ink);
  return s;
};

D.training_safety = t => {
  let s = '';
  s += `<rect x="30" y="40" width="160" height="110" rx="6" fill="${K.panel}" stroke="${K.red}" stroke-width="2"/>` + txt(110, 70, 'Live ammunition', 'dh', 'middle', K.red);
  s += `<rect x="290" y="40" width="160" height="110" rx="6" fill="${K.panel}" stroke="${K.blue}" stroke-width="2"/>` + txt(370, 70, 'Simulation rounds', 'dh', 'middle', K.blue);
  for (let i = 0; i < 4; i++) { s += `<rect x="${60 + i * 26}" y="92" width="16" height="40" rx="2" fill="${K.red}" fill-opacity=".5"/>`; s += `<rect x="${320 + i * 26}" y="92" width="16" height="40" rx="2" fill="${K.blue}" fill-opacity=".5"/>`; }
  s += `<line x1="240" y1="30" x2="240" y2="160" stroke="${K.yellow}" stroke-width="3" stroke-dasharray="8 6"/>` + txt(240, 178, 'Never mixed', 'dl b', 'middle', K.yellow);
  const items = ['Every magazine checked', 'Every soldier checked', 'Eye, ear and face protection on', 'Safety officer in control'];
  items.forEach((it, i) => {
    const on = (t % 8) > 1 + i * 1.2;
    s += `<rect x="110" y="${202 + i * 22}" width="14" height="14" rx="2" fill="none" stroke="${on ? K.green : K.muted}"/>`;
    if (on) s += `<polyline points="${113},${210 + i * 22} ${117},${214 + i * 22} ${122},${205 + i * 22}" fill="none" stroke="${K.green}" stroke-width="2.5"/>`;
    s += txt(134, 213 + i * 22, it, 'dl', 'start', on ? K.ink : K.muted);
  });
  return s;
};

D.ready = t => {
  const on = Math.floor(t / 2.4) % 3;
  let s = `<line x1="0" y1="250" x2="480" y2="250" stroke="${K.wall}" stroke-opacity=".3"/>`;
  s += figure(70, 250, 32, { rcol: on === 0 ? K.blue : K.muted, eye: on === 0 });
  s += figure(230, 250, -14, { rcol: on === 1 ? K.blue : K.muted, eye: on === 1, shoulder: 74 });
  s += figure(380, 250, 18, { rcol: on === 2 ? K.blue : K.muted, eye: on === 2, compress: true, shoulder: 66 });
  [['Low ready', 90], ['High ready', 250], ['Compressed ready', 400]].forEach(([n, x], i) => s += txt(x, 280, n, 'dh', 'middle', on === i ? K.blue : K.muted));
  return s;
};

D.stance = t => {
  const hit = (t % 2.5) / 2.5;
  let s = hostile(240, 34);
  const fig = (cx, cy, rot, bad) => {
    let g = `<g transform="rotate(${rot} ${cx} ${cy})">`;
    g += `<rect x="${cx - 34}" y="${cy - 14}" width="68" height="28" rx="12" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
    g += `<line x1="${cx - 22}" y1="${cy - 16}" x2="${cx + 22}" y2="${cy - 16}" stroke="${K.blue}" stroke-width="7" stroke-linecap="round"/>`;
    if (bad) g += `<line x1="${cx + 36}" y1="${cy - 8}" x2="${cx + 36}" y2="${cy + 8}" stroke="${K.red}" stroke-width="7" stroke-linecap="round"/>`;
    g += `<circle cx="${cx}" cy="${cy}" r="11" fill="${K.ground}" stroke="${K.wall}" stroke-width="2"/></g>`;
    return g;
  };
  s += fig(130, 190, 0, false) + fig(350, 190, -62, true);
  const ay = lerp(50, 168, hit);
  s += `<line x1="236" y1="44" x2="${lerp(236, 130, hit)}" y2="${ay}" stroke="${K.red}" stroke-width="2" stroke-dasharray="3 4" opacity=".8"/>`;
  s += `<line x1="244" y1="44" x2="${lerp(244, 368, hit)}" y2="${lerp(50, 196, hit)}" stroke="${K.red}" stroke-width="2" stroke-dasharray="3 4" opacity=".8"/>`;
  s += txt(130, 250, 'Square: plate takes the hit', 'dl b', 'middle', K.blue) + txt(350, 250, 'Bladed: side gap exposed', 'dl b', 'middle', K.red);
  s += txt(240, 285, 'Plan view. Blue bar = front armour plate.', 'dl sm', 'middle');
  return s;
};

D.glide = t => {
  const p = (t % 6) / 6, x = lerp(60, 420, p);
  let s = grid() + room(30, 50, 420, 200, [{ side: 'l', a: 130, b: 170 }]);
  s += `<line x1="40" y1="150" x2="440" y2="150" stroke="${K.yellow}" stroke-opacity=".35" stroke-dasharray="2 6"/>`;
  for (let k = 0; k < 14; k++) {
    const fx = 60 + k * 26; if (fx > x) break;
    const side = k % 2 ? 1 : -1, age = (x - fx) / 160;
    s += `<ellipse cx="${fx}" cy="${150 + side * 9}" rx="6" ry="3.5" fill="${K.wall}" opacity="${Math.max(0, 0.5 - age * 0.4)}"/>`;
  }
  s += op(x, 150, 0, { cone: 90, spread: 24 });
  s += txt(240, 280, 'Head and muzzle stay level; the legs do the work', 'dl b', 'middle', K.ink);
  return s + scale(16, 288 - 18);
};

D.turns = t => {
  const T = t % 6;
  let ang = -90, down = false, coneOn = true;
  if (T > 2 && T < 2.9) { ang = lerp(-90, 0, ease(seg(T, 2, 2.9))); down = true; coneOn = false; }
  if (T >= 2.9) ang = 0;
  let s = grid() + room(60, 30, 360, 240, [{ side: 'b', a: 220, b: 260 }]);
  const show = T > 1.4;
  s += hostile(370, 150, { hidden: !show, seen: T > 2.9 });
  if (T > 1.6 && T < 2.3) s += `<path d="M232,136 A16,16 0 0 1 252,146" fill="none" stroke="${K.yellow}" stroke-width="2"/>` + txt(262, 128, 'head first', 'dl sm', 'start', K.yellow);
  s += op(130, 230, -60, { n: 2 });
  s += op(240, 150, ang, { cone: coneOn ? 110 : 0, spread: 26, muzzleDown: down, n: 1 });
  s += txt(240, 290, down ? 'Muzzle lowered during the turn' : (T > 2.9 ? 'Weapon arrives as the feet settle' : 'Scanning forward'), 'dl b', 'middle', K.ink);
  return s;
};

D.offset = t => {
  let s = '';
  const y0 = 120, yb = 160;
  s += `<line x1="40" y1="${y0}" x2="470" y2="${y0}" stroke="${K.yellow}" stroke-width="2" stroke-dasharray="6 4"/>` + txt(470, y0 - 8, 'line of sight', 'dl sm', 'end', K.yellow);
  s += `<path d="M50,${yb} Q260,${yb - 40} 470,${y0 - 6}" fill="none" stroke="${K.blue}" stroke-width="2"/>` + txt(470, y0 + 22, 'bullet path', 'dl sm', 'end', K.blue);
  s += `<circle cx="40" cy="${y0}" r="6" fill="${K.yellow}"/><rect x="34" y="${yb - 6}" width="22" height="12" fill="${K.blue}"/>`;
  s += txt(30, y0 - 14, 'sight', 'dl sm', 'start') + txt(30, yb + 26, 'barrel', 'dl sm', 'start');
  const pts = [[110, '3 m'], [160, '5 m'], [210, '7 m']];
  for (const [x, l] of pts) {
    const k = (x - 50) / 420, yy = (1 - k) * (1 - k) * yb + 2 * (1 - k) * k * (yb - 40) + k * k * (y0 - 6);
    s += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${yy}" stroke="${K.red}" stroke-width="2"/><circle cx="${x}" cy="${yy}" r="3.5" fill="${K.red}"/>`;
    s += txt(x, 240, l, 'dl b', 'middle', K.ink);
  }
  s += txt(160, 270, 'Rounds strike low: about 6 to 7 cm on many rifles', 'dl b', 'middle', K.red);
  const k = (t % 2.2) / 2.2, bx = lerp(50, 470, k), byy = (1 - k) * (1 - k) * yb + 2 * (1 - k) * k * (yb - 40) + k * k * (y0 - 6);
  s += `<circle cx="${bx}" cy="${byy}" r="4" fill="${K.ink}"/>`;
  s += txt(470, 290, 'Height exaggerated, not to scale', 'dl sm', 'end');
  return s;
};

D.zones = t => {
  const T = t % 6;
  let s = '';
  const cx = 240;
  s += `<circle cx="${cx}" cy="70" r="30" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<path d="M${cx - 95},290 L${cx - 90},150 Q${cx - 80},112 ${cx - 30},106 L${cx + 30},106 Q${cx + 80},112 ${cx + 90},150 L${cx + 95},290 Z" fill="${K.panel}" stroke="${K.wall}" stroke-width="2"/>`;
  s += `<rect x="${cx - 42}" y="122" width="84" height="70" rx="4" fill="${K.blue}" fill-opacity=".15" stroke="${K.blue}" stroke-width="2"/>`;
  s += `<rect x="${cx - 18}" y="56" width="36" height="22" rx="3" fill="${K.yellow}" fill-opacity=".15" stroke="${K.yellow}" stroke-width="2"/>`;
  s += txt(cx + 108, 150, 'Upper chest', 'dl b', 'start', K.blue) + txt(cx + 108, 166, 'first choice', 'dl sm', 'start');
  s += txt(cx + 52, 64, 'Head', 'dl b', 'start', K.yellow) + txt(cx + 52, 80, 'if body fails or is covered', 'dl sm', 'start');
  if (T > 1) s += `<circle cx="${cx - 8}" cy="152" r="4" fill="${K.ink}"/>`;
  if (T > 1.3) s += `<circle cx="${cx + 7}" cy="160" r="4" fill="${K.ink}"/>`;
  if (T > 3.2) s += `<circle cx="${cx + 1}" cy="66" r="4" fill="${K.ink}"/>`;
  return s;
};

D.discrimination = t => {
  const items = [['rifle', 1], ['phone', 0], ['child', 0], ['hands', 0], ['pistol', 1], ['empty', 0]];
  const T = t % 9, cur = Math.floor(T / 1.3);
  let s = '';
  items.forEach(([it, thr], i) => {
    const x = 80 + (i % 3) * 160, y = 70 + Math.floor(i / 3) * 130;
    s += `<circle cx="${x}" cy="${y - 22}" r="11" fill="none" stroke="${K.wall}" stroke-width="2"/><line x1="${x}" y1="${y - 10}" x2="${x}" y2="${y + 30}" stroke="${K.wall}" stroke-width="2.5"/>`;
    s += `<line x1="${x}" y1="${y + 30}" x2="${x - 10}" y2="${y + 56}" stroke="${K.wall}" stroke-width="2.5"/><line x1="${x}" y1="${y + 30}" x2="${x + 10}" y2="${y + 56}" stroke="${K.wall}" stroke-width="2.5"/>`;
    if (it === 'hands') s += `<polyline points="${x - 16},${y - 30} ${x - 12},${y - 4} ${x},${y} ${x + 12},${y - 4} ${x + 16},${y - 30}" fill="none" stroke="${K.wall}" stroke-width="2.5"/>`;
    else s += `<polyline points="${x - 14},${y + 18} ${x},${y} ${x + 18},${y + 10}" fill="none" stroke="${K.wall}" stroke-width="2.5"/>`;
    if (it === 'rifle') s += `<line x1="${x + 4}" y1="${y + 14}" x2="${x + 46}" y2="${y + 2}" stroke="${K.ink}" stroke-width="4"/>`;
    if (it === 'pistol') s += `<path d="M${x + 16},${y + 4} h16 v6 h-10 v8 h-6 Z" fill="${K.ink}"/>`;
    if (it === 'phone') s += `<rect x="${x + 16}" y="${y + 1}" width="8" height="14" rx="1.5" fill="${K.ink}"/>`;
    if (it === 'child') s += `<circle cx="${x + 26}" cy="${y + 14}" r="6" fill="none" stroke="${K.ink}" stroke-width="2"/><line x1="${x + 26}" y1="${y + 20}" x2="${x + 26}" y2="${y + 44}" stroke="${K.ink}" stroke-width="2"/>`;
    const done = i < cur;
    if (done || i === cur) {
      if (done) s += thr ? hostile(x - 40, y - 26, { r: 9 }) : civ(x - 40, y - 26, { r: 7 });
      if (done) s += txt(x, y + 76, thr ? 'Threat' : 'No threat', 'dl b', 'middle', thr ? K.red : K.green);
    }
    if (i === cur) s += `<g opacity=".9"><circle cx="${x}" cy="${y + 4}" r="34" fill="none" stroke="${K.yellow}" stroke-width="1.5"/><line x1="${x - 44}" y1="${y + 4}" x2="${x - 26}" y2="${y + 4}" stroke="${K.yellow}"/><line x1="${x + 26}" y1="${y + 4}" x2="${x + 44}" y2="${y + 4}" stroke="${K.yellow}"/></g>`;
  });
  return s;
};

D.move_shoot = t => {
  const T = t % 7;
  const k = ease(clamp(T / 4.5));
  const x = lerp(60, 300, k), y = lerp(240, 170, k);
  let s = grid() + room(30, 30, 420, 240, [{ side: 'l', a: 220, b: 260 }]);
  s += hostile(410, 120) + civ(436, 140);
  for (let i = 0; i <= 10; i++) { const kk = ease(i / 10); if (kk > k) break; s += `<circle cx="${lerp(60, 300, kk)}" cy="${lerp(240, 170, kk)}" r="2" fill="${K.wall}" opacity=".4"/>`; }
  const ang = Math.atan2(120 - y, 410 - x) * 180 / Math.PI;
  s += op(x, y, ang, { cone: 0 });
  if (T > 4.7 && T < 5.1) s += `<line x1="${x}" y1="${y}" x2="410" y2="120" stroke="${K.yellow}" stroke-width="2"/>`;
  s += txt(240, 292, k > 0.95 ? 'Stop for the precise shot next to the civilian' : (k < 0.5 ? 'Longer steps while the shot is easy' : 'Slowing as the shot gets harder'), 'dl b', 'middle', K.ink);
  return s;
};

D.reload = t => {
  const T = t % 6;
  const mag = (x, y, fill, col = K.blue, op_ = 1) => `<g opacity="${op_}"><rect x="${x}" y="${y}" width="22" height="56" rx="3" fill="none" stroke="${col}" stroke-width="2"/><rect x="${x + 3}" y="${y + 3 + 50 * (1 - fill)}" width="16" height="${50 * fill}" fill="${col}" fill-opacity=".6"/></g>`;
  let s = `<line x1="240" y1="20" x2="240" y2="280" stroke="${K.wall}" stroke-opacity=".15"/>`;
  s += txt(120, 40, 'Emergency reload', 'dh', 'middle', K.ink) + txt(360, 40, 'Tactical reload', 'dh', 'middle', K.ink);
  s += txt(120, 60, 'weapon empty, fight on', 'dl sm', 'middle') + txt(360, 60, 'in a lull, keep the old one', 'dl sm', 'middle');
  s += `<rect x="80" y="90" width="80" height="36" rx="4" fill="${K.panel}" stroke="${K.wall}"/>`;
  s += `<rect x="320" y="90" width="80" height="36" rx="4" fill="${K.panel}" stroke="${K.wall}"/>` + txt(120, 112, 'weapon', 'dl sm', 'middle') + txt(360, 112, 'weapon', 'dl sm', 'middle');
  const k1 = seg(T, 0.5, 2), k2 = seg(T, 2.5, 3.6);
  s += mag(109, lerp(126, 260, k1), 0, K.muted, 1 - k1);
  s += mag(109, lerp(220, 126, ease(k2)), 1);
  s += `<rect x="440" y="180" width="34" height="76" rx="4" fill="none" stroke="${K.muted}" stroke-dasharray="3 3"/>` + txt(457, 272, 'pouch', 'dl sm', 'middle');
  s += mag(lerp(349, 446, ease(k1)), lerp(126, 190, ease(k1)), 0.4);
  s += mag(349, lerp(220, 126, ease(k2)), 1);
  return s;
};

D.stoppage = t => {
  const on = Math.floor((t % 6) / 1.5);
  const steps = [['Tap', 'seat the magazine'], ['Rack', 'load a fresh round'], ['Assess', 'still a threat?']];
  let s = '';
  steps.forEach(([h, b], i) => {
    const x = 90 + i * 150, a = on === i;
    s += `<circle cx="${x}" cy="130" r="48" fill="${a ? K.panel : 'none'}" stroke="${a ? K.blue : K.muted}" stroke-width="${a ? 3 : 1.5}"/>`;
    s += txt(x, 138, h, 'dh', 'middle', a ? K.ink : K.muted) + txt(x, 205, b, 'dl', 'middle');
    if (i < 2) s += `<line x1="${x + 52}" y1="130" x2="${x + 96}" y2="130" stroke="${K.muted}" stroke-width="2"/><polyline points="${x + 88},124 ${x + 96},130 ${x + 88},136" fill="none" stroke="${K.muted}" stroke-width="2"/>`;
  });
  s += txt(240, 260, on === 3 ? 'Still dead with a threat close: go to the pistol' : 'About two seconds', 'dl b', 'middle', on === 3 ? K.red : K.yellow);
  return s;
};

D.transition = t => {
  const T = t % 6;
  const k = ease(seg(T, 1, 1.8)), p = ease(seg(T, 1.8, 2.6));
  let s = `<line x1="0" y1="250" x2="480" y2="250" stroke="${K.wall}" stroke-opacity=".3"/>`;
  s += figure(180, 250, lerp(0, 78, k), { rcol: k > 0.1 ? K.muted : K.blue });
  if (p > 0) {
    s += `<line x1="180" y1="176" x2="${lerp(190, 246, p)}" y2="${lerp(186, 160, p)}" stroke="${K.ink}" stroke-width="2.5"/>`;
    s += `<path d="M${lerp(190, 246, p)},${lerp(182, 154, p)} h20 v7 h-12 v9 h-8 Z" fill="${K.blue}"/>`;
  }
  s += hostile(400, 160, { seen: p > 0.9 });
  if (T > 2.8 && T < 3.1) s += `<line x1="268" y1="157" x2="400" y2="160" stroke="${K.yellow}" stroke-width="2"/>`;
  s += bubble(160, 130, 'Stoppage!', K.yellow, clamp(T - 0.6) * (T < 3.5 ? 1 : 0));
  s += txt(240, 285, k < 0.1 ? 'Rifle fails at close range' : (p < 0.9 ? 'Rifle drops on the sling, pistol comes out' : 'Engage, then fix the rifle in cover'), 'dl b', 'middle', K.ink);
  return s;
};

D.drills_flow = t => {
  const nodes = { click: [70, 50, 'Click'], tap: [70, 130, 'Tap, rack'], fire: [70, 210, 'Fires?'], go: [220, 210, 'Continue'], thr: [220, 130, 'Threat close?'], pis: [390, 130, 'Pistol'], fix: [390, 210, 'Cover, fix, call up'] };
  const path = ['click', 'tap', 'fire', 'thr', 'pis', 'fix'];
  const cur = path[Math.floor((t % 9) / 1.4) % path.length];
  const edges = [['click', 'tap'], ['tap', 'fire'], ['fire', 'go', 'yes'], ['fire', 'thr', 'no'], ['thr', 'pis', 'yes'], ['thr', 'fix', 'no'], ['pis', 'fix']];
  let s = '';
  for (const [a, b, l] of edges) {
    const [x1, y1] = nodes[a], [x2, y2] = nodes[b];
    s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${K.muted}" stroke-width="1.5"/>`;
    if (l) s += txt((x1 + x2) / 2 + 6, (y1 + y2) / 2 - 6, l, 'dl sm', 'start');
  }
  for (const [k, [x, y, l]] of Object.entries(nodes)) {
    const on = k === cur, w = Math.max(88, l.length * 8 + 20);
    s += `<rect x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" rx="5" fill="${on ? K.panel : K.ground}" stroke="${on ? K.blue : K.muted}" stroke-width="${on ? 2.5 : 1}"/>`;
    s += txt(x, y + 5, l, 'dl b', 'middle', on ? K.ink : K.muted);
  }
  return s;
};

D.door_types = t => {
  const pulse = 0.5 + 0.5 * Math.sin(t * 3);
  let s = grid();
  s += room(24, 40, 200, 200, [{ side: 'b', a: 104, b: 144 }]);
  s += room(256, 40, 200, 200, [{ side: 'b', a: 268, b: 308 }]);
  s += `<rect x="30" y="196" width="72" height="40" fill="${K.yellow}" fill-opacity=".12"/><rect x="146" y="196" width="72" height="40" fill="${K.yellow}" fill-opacity=".12"/>`;
  s += `<rect x="310" y="196" width="142" height="40" fill="${K.yellow}" fill-opacity=".12"/>`;
  s += `<line x1="104" y1="240" x2="144" y2="240" stroke="${K.blue}" stroke-width="4" opacity="${pulse}"/><line x1="268" y1="240" x2="308" y2="240" stroke="${K.blue}" stroke-width="4" opacity="${pulse}"/>`;
  s += txt(124, 272, 'Centre-fed', 'dh', 'middle', K.ink) + txt(356, 272, 'Corner-fed', 'dh', 'middle', K.ink);
  s += txt(124, 290, 'dead space both sides', 'dl sm', 'middle') + txt(356, 290, 'one short wall, one long', 'dl sm', 'middle');
  return s;
};

D.funnel = t => {
  const pulse = 0.12 + 0.06 * Math.sin(t * 3.4);
  let s = grid() + room(200, 30, 260, 240, [{ side: 'l', a: 128, b: 172 }]);
  const door = [200, 150];
  for (const [x, y] of [[420, 60], [405, 250], [440, 160]]) {
    const a = Math.atan2(door[1] - y, door[0] - x) * 180 / Math.PI;
    s += hostile(x, y, { cone: Math.hypot(door[0] - x, door[1] - y) + 30, ang: a, spread: 14, coneOp: pulse });
  }
  s += `<circle cx="200" cy="150" r="${20 + 4 * Math.sin(t * 3.4)}" fill="${K.red}" fill-opacity=".25"/>`;
  s += op(180, 108, 90, { n: 1 }) + op(180, 84, 90, { n: 2 });
  s += `<g opacity=".8"><circle cx="200" cy="150" r="9" fill="none" stroke="${K.blue}" stroke-dasharray="3 3"/><line x1="190" y1="140" x2="210" y2="160" stroke="${K.red}" stroke-width="3"/><line x1="210" y1="140" x2="190" y2="160" stroke="${K.red}" stroke-width="3"/></g>`;
  s += txt(100, 200, 'Never stop here', 'dl b', 'middle', K.red);
  return s + scale();
};

function pieFrame(t, o = {}) {
  const wx = 220, d1 = 125, d2 = 175;
  const T = (t % 12) / 12, k = T < 0.5 ? ease(T * 2) : ease((1 - T) * 2);
  const th = rad(lerp(232, 128, k));
  const R = 110, px = wx + R * Math.cos(th), py = 150 + R * Math.sin(th);
  const far = (ay) => { const tt = (480 - px) / (wx - px); return [480, py + (ay - py) * tt]; };
  const A = [wx, d1], B = [wx, d2], FA = far(d1), FB = far(d2);
  let s = (o.noGrid ? '' : grid());
  s += `<defs><clipPath id="rc${o.id || ''}"><rect x="223" y="23" width="234" height="254"/></clipPath></defs>`;
  s += `<polygon points="${A} ${FA} ${FB} ${B}" fill="${K.blue}" fill-opacity=".18" clip-path="url(#rc${o.id || ''})"/>`;
  s += `<line x1="${px}" y1="${py}" x2="${FA[0]}" y2="${FA[1]}" stroke="${K.blue}" stroke-opacity=".25" clip-path="url(#rc${o.id || ''})"/>`;
  s += `<line x1="${px}" y1="${py}" x2="${FB[0]}" y2="${FB[1]}" stroke="${K.blue}" stroke-opacity=".25" clip-path="url(#rc${o.id || ''})"/>`;
  s += room(220, 20, 240, 260, [{ side: 'l', a: d1, b: d2 }]);
  s += `${wallLine(40, 20, 220, 20)}${wallLine(40, 280, 220, 280)}`;
  const seenE = inTri([300, 58], [px, py], FA, FB) && 300 > wx;
  const seenC = inTri([410, 238], [px, py], FA, FB);
  s += hostile(300, 58, { hidden: !seenE && !o.reveal, seen: seenE });
  s += civ(410, 238, { hidden: !seenC && !o.reveal });
  s += `<path d="M${wx + R * Math.cos(rad(232))},${150 + R * Math.sin(rad(232))} A${R},${R} 0 0 0 ${wx + R * Math.cos(rad(128))},${150 + R * Math.sin(rad(128))}" fill="none" stroke="${K.yellow}" stroke-opacity=".45" stroke-dasharray="3 5"/>`;
  const ang = Math.atan2(150 - py, wx - px) * 180 / Math.PI;
  s += op(px, py, ang, {});
  return s;
}
D.pie = t => pieFrame(t) + `<rect x="8" y="283" width="206" height="16" fill="${K.ground}"/>` + txt(12, 295, 'Small sideways steps, well back from the door', 'dl b', 'start', K.ink);

D.corners = t => {
  const pulse = 0.2 + 0.12 * Math.sin(t * 3);
  let s = grid() + room(200, 30, 260, 240, [{ side: 'l', a: 128, b: 172 }]);
  const px = 150, py = 150;
  const far = ay => { const tt = (460 - px) / (200 - px); return [460, py + (ay - py) * tt]; };
  s += `<defs><clipPath id="cc"><rect x="203" y="33" width="254" height="234"/></clipPath></defs>`;
  s += `<polygon points="200,128 ${far(128)} ${far(172)} 200,172" fill="${K.blue}" fill-opacity=".16" clip-path="url(#cc)"/>`;
  s += `<path d="M203,33 L260,33 L203,110 Z" fill="${K.red}" fill-opacity="${pulse}"/><path d="M203,267 L260,267 L203,190 Z" fill="${K.red}" fill-opacity="${pulse}"/>`;
  s += `<circle cx="455" cy="35" r="10" fill="${K.blue}" fill-opacity=".35"/><circle cx="455" cy="265" r="10" fill="${K.blue}" fill-opacity=".35"/>`;
  s += op(px, py, 0, {});
  s += txt(268, 56, 'Hard corner', 'dl b', 'start', K.red) + txt(268, 252, 'Hard corner', 'dl b', 'start', K.red);
  s += txt(448, 62, 'Soft', 'dl b', 'end', K.blue) + txt(448, 246, 'Soft', 'dl b', 'end', K.blue);
  s += txt(100, 200, 'View from the doorway', 'dl', 'middle', K.ink);
  return s + scale();
};

D.comms_principles = t => {
  const on = Math.floor(t / 2.5) % 3;
  const c = [['Few words', 'The same words every time, so nobody has to think.'], ['Loud and clear', 'Heard over gunfire by the man who needs it.'], ['Silent when needed', 'Touch, hand signals, infrared light.']];
  let s = '';
  c.forEach(([h, b], i) => s += card(16, 20 + i * 90, 448, 80, h, b, on === i, K.blue));
  return s;
};

D.calls = t => {
  const on = Math.floor(t / 1.6) % 6;
  const c = [['"Up"', 'I am ready to move'], ['"Clear"', 'my sector holds no threat'], ['"Coming out"', 'wait for the reply'], ['"Man down"', 'casualty, location follows'], ['"Door" or "Hall"', 'names what I found'], ['"Reloading"', 'cover my sector']];
  let s = '';
  c.forEach(([h, b], i) => s += card(16 + (i % 2) * 228, 16 + Math.floor(i / 2) * 92, 220, 82, h, b, on === i, K.yellow));
  s += txt(240, 296, 'Your unit sets the exact words. These show the types.', 'dl sm', 'middle');
  return s;
};

D.touch = t => {
  const T = t % 5;
  let s = grid() + `${wallLine(40, 110, 400, 110)}${wallLine(440, 110, 470, 110)}`;
  const xs = [380, 330, 280, 230];
  xs.forEach((x, i) => s += op(x, 134, 0, { n: i + 1 }));
  const k = T / 2.4;
  if (k < 1) {
    const pos = 3 - k * 3, i = Math.floor(pos), f = pos - i;
    const x = i >= 3 ? xs[3] : lerp(xs[i], xs[i + 1], f);
    s += `<circle cx="${x}" cy="134" r="${16 + 6 * Math.sin(T * 12)}" fill="none" stroke="${K.yellow}" stroke-width="2"/>`;
  } else s += `<g opacity="${clamp((T - 2.4) * 2)}"><circle cx="380" cy="134" r="16" fill="none" stroke="${K.yellow}" stroke-width="2"/>` + txt(380, 176, 'Front man knows the team is ready', 'dl b', 'middle', K.yellow) + '</g>';
  s += txt(240, 230, 'A squeeze passed forward from the last man', 'dl b', 'middle', K.ink);
  s += txt(420, 96, 'door', 'dl sm', 'middle');
  return s;
};

D.coming_out = t => {
  const T = t % 7;
  let s = grid() + room(60, 20, 300, 160, [{ side: 'b', a: 190, b: 230 }]);
  s += `${wallLine(20, 180, 60, 180)}${wallLine(360, 180, 470, 180)}${wallLine(20, 260, 470, 260)}`;
  const ack = T > 2.4;
  s += op(410, 220, 180, { cone: ack ? 0 : 200, spread: 18, muzzleDown: ack, n: 2 });
  const k = ease(seg(T, 3.6, 5));
  const x = lerp(210, 150, k), y = lerp(150, 220, k);
  s += op(x, y, k > 0.5 ? 180 : 90, { n: 1 });
  s += bubble(210, 136, 'Coming out', K.blue, T > 0.5 && T < 3.6 ? 1 : 0);
  s += bubble(410, 204, 'Come out', K.blue, T > 2.4 && T < 4.6 ? 1 : 0);
  s += txt(240, 290, T < 2.4 ? 'Call first' : (T < 3.6 ? 'Wait for the reply' : 'Then move'), 'dl b', 'middle', K.ink);
  return s;
};

D.ooda = t => {
  const cx = 240, cy = 145, R = 100;
  const names = ['Observe', 'Orient', 'Decide', 'Act'];
  let s = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${K.blue}" stroke-opacity=".35" stroke-width="2"/>`;
  names.forEach((n, i) => {
    const a = rad(-90 + i * 90), x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    s += `<rect x="${x - 44}" y="${y - 15}" width="88" height="30" rx="5" fill="${K.panel}" stroke="${K.blue}"/>` + txt(x, y + 5, n, 'dl b', 'middle', K.ink);
  });
  const a = rad(-90 + (t * 140) % 360);
  s += `<circle cx="${cx + R * Math.cos(a)}" cy="${cy + R * Math.sin(a)}" r="7" fill="${K.blue}"/>`;
  const ea = ((t * 140) % 360) < 40 ? 0 : ((t * 45) % 360);
  const er = 42;
  s += `<circle cx="${cx}" cy="${cy}" r="${er}" fill="none" stroke="${K.red}" stroke-opacity=".35" stroke-dasharray="3 4"/>`;
  s += `<circle cx="${cx + er * Math.cos(rad(-90 + ea))}" cy="${cy + er * Math.sin(rad(-90 + ea))}" r="5" fill="${K.red}"/>`;
  s += txt(cx, cy + 4, 'enemy', 'dl sm', 'middle', K.red);
  s += txt(240, 290, 'Your faster cycle keeps resetting his', 'dl b', 'middle', K.ink);
  return s;
};

D.stress_effects = t => {
  const T = t % 8;
  const r = T < 4 ? lerp(220, 60, ease(T / 4)) : lerp(60, 220, ease(seg(T, 5, 7)));
  let s = grid() + hostile(240, 150) + civ(110, 90) + op(380, 210, 180, {}) + hostile(400, 70, { r: 8 });
  s += `<path d="M0,0 H480 V300 H0 Z M${240 - r},150 a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0 Z" fill="${K.ground}" fill-opacity=".86" fill-rule="evenodd"/>`;
  s += txt(240, 30, T < 4.5 ? 'Tunnel vision closes in' : 'A deliberate scan opens it again', 'dl b', 'middle', K.ink);
  if (T > 4.5 && T < 7) s += `<line x1="${240 + 200 * Math.cos(rad((T - 4.5) * 140 - 160))}" y1="${150 + 200 * Math.sin(rad((T - 4.5) * 140 - 160))}" x2="240" y2="150" stroke="${K.yellow}" stroke-opacity=".6"/>`;
  return s;
};

D.breathing = t => {
  const T = t % 16, side = Math.floor(T / 4), f = (T % 4) / 4;
  const x0 = 160, y0 = 70, L = 160;
  const pts = [[x0, y0 + L], [x0, y0], [x0 + L, y0], [x0 + L, y0 + L], [x0, y0 + L]];
  const p = [lerp(pts[side][0], pts[side + 1][0], f), lerp(pts[side][1], pts[side + 1][1], f)];
  const lab = ['Breathe in', 'Hold', 'Breathe out', 'Hold'][side];
  let s = `<rect x="${x0}" y="${y0}" width="${L}" height="${L}" fill="none" stroke="${K.blue}" stroke-opacity=".4" stroke-width="3"/>`;
  s += `<polyline points="${pts.slice(0, side + 1).map(q => q.join(',')).join(' ')} ${p.join(',')}" fill="none" stroke="${K.blue}" stroke-width="4"/>`;
  s += `<circle cx="${p[0]}" cy="${p[1]}" r="9" fill="${K.blue}"/>`;
  s += txt(240, y0 + L / 2 - 4, lab, 'dh', 'middle', K.ink) + `<text x="240" y="${y0 + L / 2 + 34}" text-anchor="middle" class="dh" fill="${K.yellow}" font-size="34">${Math.floor(T % 4) + 1}</text>`;
  return s;
};

D.inoculation = t => {
  const T = t % 8;
  const labels = ['Fresh, quiet', 'Tired', 'Noise', 'Smoke', 'Darkness', 'Role players', 'Changing targets', 'All at once'];
  let s = `<line x1="40" y1="250" x2="460" y2="250" stroke="${K.wall}" stroke-opacity=".5"/>`;
  labels.forEach((l, i) => {
    const x = 50 + i * 52, h = (i + 1) * 22 * ease(clamp((T - i * 0.3) / 1.2));
    s += `<rect x="${x}" y="${250 - h}" width="38" height="${h}" fill="${i === 7 ? K.red : K.blue}" fill-opacity="${0.25 + i * 0.07}"/>`;
    s += `<text x="${x + 19}" y="268" text-anchor="middle" class="dl sm" fill="${K.muted}" font-size="9.5">${esc(l.split(' ')[0])}</text>`;
    if (l.split(' ')[1]) s += `<text x="${x + 19}" y="280" text-anchor="middle" class="dl sm" fill="${K.muted}" font-size="9.5">${esc(l.split(' ')[1])}</text>`;
  });
  s += txt(40, 40, 'Pressure added step by step', 'dl b', 'start', K.ink) + txt(40, 58, 'Debrief after every serial', 'dl sm', 'start');
  return s;
};

D.hero = t => pieFrame(t, { id: 'h', noGrid: false });

window.DIAGRAMS = D;
window.DIAGRAM_DEFS = DEFS; window.DIAGRAM_OVERLAY = OVERLAY;
window.DIAGRAM_KF = (p, t) => kf(p, t); // exactly on the keyframes, eased between them (kept as it was)
window.DIAGRAM_AT = (p, t) => place(p, t).slice(0, 3); // [x, y, degrees] where a plan draws the figure at t
window.DIAGRAM_K = K;
window.DIAGRAM_SYM = { op, hostile, civ };

// ---------- Declarative engines used by later phases ----------
const HUE2 = { '1': '#5AA9E6', '2': '#45D0B8', '3': '#9C8CFF', '4': '#F2A65A' };
const COL = { r: K.red, b: K.blue, y: K.yellow, g: K.green, m: K.muted, w: K.wall, i: K.ink };
const col = c => COL[c] || c || K.blue;
const within = (t, rs) => (rs || []).some(([a, b]) => t >= a && t < b);
function kf(p, t) {
  if (!p || !p.length) return [0, 0, 0];
  if (t <= p[0][0]) return p[0].slice(1);
  for (let i = 0; i < p.length - 1; i++) {
    const [ta, xa, ya, aa] = p[i], [tb, xb, yb, ab] = p[i + 1];
    if (t <= tb) {
      const k = ease(seg(t, ta, tb));
      let d = ((ab - aa) % 360 + 540) % 360 - 180;
      return [lerp(xa, xb, k), lerp(ya, yb, k), aa + d * k];
    }
  }
  return p[p.length - 1].slice(1);
}
// Where a figure is drawn. With motion.js on the page (the live 3D view's walk) it flows through its keyframes instead of
// stopping dead at each one: it slows for a corner, stops only where two keys hold it, and turns smoothly. Plans are drawn
// in 1/32 m, as the 3D view reads them, so motion.js's speeds and step lengths stay in metres. One made motion per path,
// kept for as long as the path is: plans are drawn every frame. Without motion.js, kf as before.
const PER_M = 32, moves = new WeakMap();
function mover(p) {
  const M = typeof window !== 'undefined' && window.CQBMotion;
  if (!M || !p || p.length < 2) return null;
  let m = moves.get(p); if (!m) { m = M.make(p, 1 / PER_M, 3, { seed: Math.round(p[0][1] * 7 + p[0][2] * 13) }); moves.set(p, m); /* own step rhythm per man, from where he starts */ }
  return m;
}
// [x, y] only: cheap enough for trails and paths
function where(p, t) { const m = mover(p); if (!m) return kf(p, t); const q = m.pos(t); return [q[0] * PER_M, q[1] * PER_M]; }
// [x, y, degrees, state]: state is motion.js's walk (speed, step phase, feet) or undefined on the fallback
function place(p, t) {
  const m = mover(p); if (!m) return kf(p, t);
  const st = m.state(t); return [st.x * PER_M, st.z * PER_M, st.yaw * 180 / Math.PI, st];
}
// Boots under a walking figure, planted where they land and swapped step by step. Nothing at all when standing.
function boots(st, c) {
  const w = st ? st.w : 0; if (w < 0.05) return '';
  let s = '';
  for (const f of st.feet) {
    const x = (f.x * PER_M).toFixed(1), y = (f.z * PER_M).toFixed(1), op = (0.7 * w * (f.air ? 0.5 : 1)).toFixed(2);
    s += `<ellipse cx="${x}" cy="${y}" rx="${f.air ? 2.4 : 2.8}" ry="1.7" transform="rotate(${(f.yaw * 180 / Math.PI).toFixed(1)} ${x} ${y})" fill="#0B1417" fill-opacity="${op}" stroke="${c}" stroke-opacity="${(op * 0.6).toFixed(2)}" stroke-width=".8"/>`;
  }
  return s;
}
function doorsOf(s) {
  if (!s) return [];
  return s.split(',').map(d => { const [side, r] = d.split(':'); const [a, b] = r.split('-').map(Number); return { side, a, b }; });
}
// The dotted planned path: the same flowing line the figure walks, worked out once per path
const routes = new WeakMap();
function route(p) {
  let r = routes.get(p); if (r) return r;
  const t0 = p[0][0], t1 = p[p.length - 1][0], pts = [];
  if (!mover(p)) { for (let k = 0; k <= 24; k++) { const q = kf(p, t0 + (t1 - t0) * k / 24); pts.push(q[0].toFixed(1) + ',' + q[1].toFixed(1)); } return pts.join(' '); }
  // fine steps in time, keeping a point only once the figure has moved on from the last one, so corners stay round
  let last = null; const n = Math.max(24, Math.ceil((t1 - t0) * 30));
  for (let k = 0; k <= n; k++) { const q = where(p, t0 + (t1 - t0) * k / n); if (!last || k === n || Math.hypot(q[0] - last[0], q[1] - last[1]) >= 2) { pts.push(q[0].toFixed(1) + ',' + q[1].toFixed(1)); last = q; } }
  r = pts.join(' '); routes.set(p, r); return r;
}
D.plan = (t0, S) => {
  const L = S.loop || 8, t = S.once ? Math.min(t0, L) : t0 % L;
  let s = S.grid === false ? '' : grid();
  for (const f of S.fills || []) {
    if (f.t && !(t >= f.t[0] && t < f.t[1])) continue;
    s += `<polygon points="${f.pts.map(q => q.join(',')).join(' ')}" fill="${col(f.col || 'y')}" fill-opacity="${f.op || 0.14}" ${f.dash ? `stroke="${col(f.col || 'y')}" stroke-dasharray="4 4" stroke-opacity=".6"` : ''}/>`;
  }
  for (const w of S.thin || []) s += `<line x1="${w[0]}" y1="${w[1]}" x2="${w[2]}" y2="${w[3]}" stroke="${col(w[4] || 'm')}" stroke-width="${w[5] || 1.5}" ${w[6] ? `stroke-dasharray="${w[6]}"` : ''} opacity=".8"/>`;
  for (const r of S.rooms || []) s += room(r[0], r[1], r[2], r[3], doorsOf(r[4]));
  for (const w of S.walls || []) s += wallLine(w[0], w[1], w[2], w[3], w[4] ? Math.max(2, w[4] + 1) : 7);
  for (const b of S.boxes || []) s += `<rect x="${b[0] + 2}" y="${b[1] + 3}" width="${b[2]}" height="${b[3]}" rx="4" fill="#000" fill-opacity=".35"/><rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="4" fill="#3A4B50" stroke="#8FA3A0" stroke-width="1.2"/><rect x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="4" fill="url(#hatch)"/>` + (b[4] ? txt(b[0] + b[2] / 2, b[1] + b[3] / 2 + 4, b[4], 'dl sm', 'middle', K.ink) : '');
  for (const m of S.marks || []) if (t >= m[0]) s += m[3] === 'x' ? `<g stroke="${K.red}" stroke-width="3"><line x1="${m[1] - 7}" y1="${m[2] - 7}" x2="${m[1] + 7}" y2="${m[2] + 7}"/><line x1="${m[1] + 7}" y1="${m[2] - 7}" x2="${m[1] - 7}" y2="${m[2] + 7}"/></g>` : `<polyline points="${m[1] - 8},${m[2]} ${m[1] - 2},${m[2] + 6} ${m[1] + 9},${m[2] - 7}" fill="none" stroke="${K.green}" stroke-width="3"/>`;
  for (const sh of S.shots || []) if (t >= sh[0] && t < sh[0] + 0.35) {
    const k = (t - sh[0]) / 0.35, ex = lerp(sh[1], sh[3], Math.min(1, k * 2.2)), ey = lerp(sh[2], sh[4], Math.min(1, k * 2.2));
    s += `<line x1="${lerp(sh[1], sh[3], Math.max(0, k * 2.2 - .5))}" y1="${lerp(sh[2], sh[4], Math.max(0, k * 2.2 - .5))}" x2="${ex}" y2="${ey}" stroke="#FFF1B0" stroke-width="2.2" stroke-linecap="round"/>`;
    if (k < 0.35) s += `<circle cx="${sh[1]}" cy="${sh[2]}" r="${16 - k * 20}" fill="url(#flash)"/>`;
    if (k > 0.45) s += `<circle cx="${sh[3]}" cy="${sh[4]}" r="${10 * (1 - k) + 3}" fill="url(#flash)" opacity=".8"/>`;
  }
  for (const a of S.actors || []) {
    if (a.k && a.k !== 'o' || !a.p || a.p.length < 2) continue;
    s += `<polyline points="${route(a.p)}" fill="none" stroke="${(!a.col && HUE2[a.n]) || col(a.col || 'b')}" stroke-opacity=".28" stroke-width="1.4" stroke-dasharray="3 4"/>`;
  }
  for (const a of S.actors || []) {
    if (!a.p || a.p.length < 2 || within(t, a.hide) || within(t, a.unseen)) continue;
    const c = a.k === 'h' ? K.red : a.k === 'c' ? K.green : col(a.col || 'b');
    let prev = where(a.p, t);
    for (let k = 1; k <= 7; k++) {
      const q = where(a.p, Math.max(0, t - k * 0.18));
      if (Math.hypot(q[0] - prev[0], q[1] - prev[1]) < 0.6) break;
      s += `<circle cx="${q[0]}" cy="${q[1]}" r="${2.6 - k * 0.25}" fill="${c}" opacity="${0.4 - k * 0.05}"/>`; prev = q;
    }
  }
  for (const a of S.actors || []) {
    if (within(t, a.hide) || (a.from !== undefined && t < a.from)) continue;
    const [x, y, ang, st] = place(a.p, t);
    if (a.heli) { s += heliG(x, y, ang, t, a.n); continue; }
    if (a.dog) { s += dogG(x, y, ang, a.k === 'h' ? K.red : col(a.col || 'b'), a.n); continue; }
    if (a.drone) { s += droneG(x, y, ang, { col: a.k === 'h' ? K.red : col(a.col || 'y'), fp: a.fp === undefined ? 34 : a.fp, n: a.n }); continue; }
    if (!within(t, a.unseen)) s += boots(st, a.k === 'h' ? K.red : a.k === 'c' ? K.green : col(a.col || 'b'));
    if (a.k === 'h') s += hostile(x, y, { hidden: within(t, a.unseen), seen: within(t, a.seen), cone: a.cone && !within(t, a.nocone) ? a.cone : 0, ang, spread: a.spread || 24, coneOp: 0.16 });
    else if (a.k === 'c') s += civ(x, y, { hidden: within(t, a.unseen) });
    else s += op(x, y, ang, { n: a.n, col: col(a.col || 'b'), cone: a.cone && !within(t, a.nocone) && !within(t, a.down) ? a.cone : 0, spread: a.spread || 30, muzzleDown: within(t, a.down), twist: st ? -4 * st.swing : 0, coneCol: a.ccol ? col(a.ccol) : (!a.col && HUE2[a.n]) || undefined });
  }
  for (const l of S.labels || []) {
    if (l[0] !== null && (t < l[0] || t >= l[1])) continue;
    s += txt(l[2], l[3], l[4], l[7] || 'dl b', l[6] || 'middle', col(l[5] || 'i'));
  }
  for (const b of S.bubbles || []) if (t >= b[0] && t < b[1]) s += bubble(...spot(S, b), b[4], col(b[5] || 'b'));
  if (S.caps) { const c = S.caps.find(c => t >= c[0] && t < c[1]); s += `<rect x="-2" y="300" width="484" height="30" fill="#1B2A2E"/><line x1="-2" y1="300.5" x2="482" y2="300.5" stroke="#C9D3CC" stroke-opacity=".16"/>`; if (c) { const fs = Math.min(14, 464 / (c[2].length * 0.55)).toFixed(1); s += `<text x="240" y="${(315 + fs * 0.35).toFixed(1)}" text-anchor="middle" class="dl b" style="font-size:${fs}px" fill="${K.ink}">${esc(c[2])}</text>`; } }
  if (S.scale) s += scale(16, 288);
  return s;
};
// Rows share the height equally unless some card's text would spill out of it. Then each row takes what its text
// needs, and if that still does not fit the picture, the body text is set smaller.
function cardRows(S, rows, cols, w, h, room) {
  for (const small of [false, true]) {
    const need = Array(rows).fill(0);
    S.items.forEach((it, i) => { const r = Math.floor(i / cols); need[r] = Math.max(need[r], cardText(w, it[0], it[1], S.num ? i + 1 : undefined, small).need); });
    if (need.every(v => v <= h)) return { small, hs: Array(rows).fill(h) };
    const spare = room - need.reduce((a, v) => a + v, 0);
    if (spare >= 0 || small) return { small, hs: need.map(v => v + Math.max(0, Math.min(h - v, spare / rows))) };
  }
}
D.cards = (t, S) => {
  const n = S.items.length, cols = S.cols || (n > 3 ? 2 : 1), rows = Math.ceil(n / cols);
  const top = S.title ? 34 : 12, gap = 8, w = (480 - 24 - gap * (cols - 1)) / cols, room = 300 - top - 10 - gap * (rows - 1), h = Math.min(130, room / rows);
  const on = Math.floor(t / (S.cycle || 2.4)) % n;
  const { small, hs } = cardRows(S, rows, cols, w, h, room), ys = [top];
  for (const v of hs) ys.push(ys[ys.length - 1] + v + gap);
  let s = S.title ? txt(12, 24, S.title, 'dl b', 'start', K.ink) : '';
  S.items.forEach((it, i) => { const r = Math.floor(i / cols); s += card(12 + (i % cols) * (w + gap), ys[r], w, hs[r], it[0], it[1], on === i, col(S.col || 'b'), S.num ? i + 1 : undefined, small); });
  return s;
};
// Boxes for a flow diagram. A long label wraps onto more lines so it cannot run into the box beside it,
// and a box near the edge moves in far enough to stay on the picture.
function flowBoxes(nodes) {
  const all = Object.entries(nodes), out = {};
  for (const [k, [x, y, l]] of all) {
    let max = 472;
    for (const [j, [x2, y2]] of all) if (j !== k && Math.abs(y2 - y) < 40) max = Math.min(max, Math.abs(x2 - x) - 18);
    const lines = l.length * 7 + 20 > max ? wrap(l, Math.floor((max - 16) / 6.8)) : [l];
    const w = Math.min(max, Math.max(80, Math.max(...lines.map(s => s.length)) * 7.4 + 20)), h = 34 + (lines.length - 1) * 15;
    out[k] = { x: clamp(x, w / 2 + 4, W - w / 2 - 4), y, w, h, lines };
  }
  return out;
}
D.flow = (t, S) => {
  const cur = S.path ? S.path[Math.floor(t / (S.step || 1.4)) % S.path.length] : null;
  const B = flowBoxes(S.nodes);
  let s = '';
  for (const [a, b, l] of S.edges) {
    const p = B[a], q = B[b], dx = q.x - p.x, dy = q.y - p.y;
    // An arrow that skips over a box in its own row goes round underneath, not through the text.
    if (Math.abs(dy) < 1 && Object.values(B).some(n => Math.abs(n.y - p.y) < 1 && (n.x - p.x) * (n.x - q.x) < 0)) {
      const under = Math.max(...Object.values(B).filter(n => Math.abs(n.y - p.y) < 40).map(n => n.y + n.h / 2)) + 16;
      s += `<path d="M${p.x},${p.y + p.h / 2 + 2} V${under} H${q.x} V${q.y + q.h / 2 + 3}" fill="none" stroke="${K.muted}" stroke-width="1.5" marker-end="url(#arr)"/>`;
      if (l) s += txt((p.x + q.x) / 2, under - 4, l, 'dl sm', 'middle');
      continue;
    }
    const edge = (n, pad) => Math.min((n.w / 2 + pad) / Math.max(1e-6, Math.abs(dx)), (n.h / 2 + pad) / Math.max(1e-6, Math.abs(dy)), 1);
    const f = edge(q, 3), fA = edge(p, 2);
    const x2 = q.x - dx * f, y2 = q.y - dy * f, x1s = p.x + dx * fA, y1s = p.y + dy * fA;
    s += `<line x1="${x1s}" y1="${y1s}" x2="${x2}" y2="${y2}" stroke="${K.muted}" stroke-width="1.5" marker-end="url(#arr)"/>`;
    if (l) s += Math.abs(dy) < 1 ? txt((x1s + x2) / 2, y1s - 6, l, 'dl sm', 'middle') : txt((x1s + x2) / 2 + 6, (y1s + y2) / 2 - 4, l, 'dl sm', 'start');
  }
  for (const [k, [, , , c]] of Object.entries(S.nodes)) {
    const { x, y, w, h, lines } = B[k], on = k === cur, top = y - h / 2, r = Math.min(17, h / 2);
    s += `<rect x="${x - w / 2 + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="${r}" fill="#000" fill-opacity=".3"/><rect x="${x - w / 2}" y="${top}" width="${w}" height="${h}" rx="${r}" fill="url(#${on ? 'cardg' : 'cardo'})" stroke="${on ? col(c || 'b') : 'rgba(201,211,204,.25)'}" stroke-width="${on ? 2.2 : 1}"/>`;
    lines.forEach((ln, i) => { s += `<text x="${x}" y="${y + 5 + (i - (lines.length - 1) / 2) * 15}" text-anchor="middle" class="dl b" fill="${on ? K.ink : '#B5C2BD'}">${esc(ln)}</text>`; });
  }
  if (S.note) s += txt(240, 292, S.note, 'dl sm', 'middle');
  return s;
};
D.timeline = (t, S) => {
  const n = S.events.length, on = Math.floor(t / (S.cycle || 2.2)) % n;
  let s = `<line x1="40" y1="22" x2="40" y2="${22 + (n - 1) * (256 / Math.max(1, n - 1))}" stroke="${K.muted}" stroke-width="2"/>`;
  S.events.forEach(([when, what], i) => {
    const y = 22 + i * (256 / Math.max(1, n - 1)), a = i === on, c = col(S.col || 'y');
    s += `<circle cx="40" cy="${y}" r="${a ? 8 : 5}" fill="${a ? c : K.ground}" stroke="${c}" stroke-width="2"/>`;
    s += txt(58, y - 2, when, 'dl b', 'start', a ? c : K.muted) + txt(58, y + 14, what, 'dl', 'start', a ? K.ink : K.muted);
  });
  return s;
};
D.matrix = (t, S) => {
  const nc = S.cols.length, nr = S.rows.length, lw = S.lw || 118, top = S.title ? 58 : 36;
  const cw = (480 - 12 - lw) / nc, rh = Math.min(30, (300 - top - 26) / nr);
  const on = Math.floor(t / (S.cycle || 2.2)) % nc;
  let s = S.title ? txt(12, 20, S.title, 'dl b', 'start', K.ink) : '';
  s += `<rect x="${lw + on * cw}" y="${top - 22}" width="${cw}" height="${nr * rh + 24}" rx="5" fill="${K.blue}" fill-opacity=".1" stroke="${K.blue}" stroke-opacity=".5"/>`;
  S.cols.forEach((c, j) => wrap(c, cw / 5.6).slice(0, 2).forEach((ln, k, arr) => s += `<text x="${lw + j * cw + cw / 2}" y="${top - 8 - (arr.length - 1 - k) * 11}" text-anchor="middle" class="dl sm" fill="${j === on ? K.ink : K.muted}">${esc(ln)}</text>`));
  const C = [K.muted, K.blue, K.yellow, K.red];
  S.rows.forEach(([l, vs], i) => {
    const y = top + i * rh;
    if (i % 2 === 0) s += `<rect x="12" y="${y}" width="${456}" height="${rh}" fill="#fff" fill-opacity=".025"/>`;
    s += txt(16, y + rh / 2 + 4, l, 'dl', 'start', K.ink);
    vs.forEach((v, j) => {
      const cx = lw + j * cw + cw / 2, cy = y + rh / 2, r = Math.min(8, rh / 2 - 4);
      if (!v) s += `<circle cx="${cx}" cy="${cy}" r="2" fill="${K.muted}" fill-opacity=".5"/>`;
      else s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C[v]}" fill-opacity="${v === 1 ? 0.25 : 0.85}" stroke="${C[v]}" stroke-width="1.4"/>`;
    });
  });
  const ly = top + nr * rh + 16;
  (S.legend ? S.legend.map((l, i) => [l, i]) : [['Not usually', 0], ['Supports', 1], ['Key role', 2], ['Critical', 3]]).forEach(([l, v], k) => {
    const x = 16 + k * 112; s += v ? `<circle cx="${x + 6}" cy="${ly - 4}" r="5.5" fill="${C[v]}" fill-opacity="${v === 1 ? 0.25 : 0.85}" stroke="${C[v]}"/>` : `<circle cx="${x + 6}" cy="${ly - 4}" r="2" fill="${K.muted}"/>`; s += txt(x + 16, ly, l, 'dl sm', 'start', K.muted);
  });
  return s;
};
D.sync = (t, S) => {
  const [a, b] = S.span, L = S.loop || 12, nl = S.lanes.length, lw = S.lw || 92, top = 34, rh = Math.min(30, (300 - top - 62) / nl);
  const X = v => lw + (v - a) / (b - a) * (468 - lw);
  const now = a + (b - a) * Math.min(1, (t % L) / (L * 0.9));
  let s = S.title ? txt(12, 18, S.title, 'dl b', 'start', K.ink) : '';
  for (let v = Math.ceil(a / (S.tick || 15)) * (S.tick || 15); v <= b; v += S.tick || 15) {
    s += `<line x1="${X(v)}" y1="${top - 6}" x2="${X(v)}" y2="${top + nl * rh}" stroke="${K.wall}" stroke-opacity="${v === 0 ? 0.6 : 0.1}" ${v === 0 ? '' : 'stroke-dasharray="2 4"'}/>`;
    s += `<text x="${X(v)}" y="${top + nl * rh + 14}" text-anchor="middle" class="dl sm" fill="${v === 0 ? K.ink : K.muted}">${v === 0 ? 'H' : (v > 0 ? 'H+' : 'H') + v}</text>`;
  }
  S.lanes.forEach(([l, c, bars], i) => {
    const y = top + i * rh; s += txt(12, y + rh / 2 + 4, l, 'dl b', 'start', col(c));
    for (const [s0, s1, lab] of bars) {
      const act = now >= s0 && now < s1, x0 = X(s0), w = Math.max(3, X(s1) - x0);
      s += `<rect x="${x0}" y="${y + 4}" width="${w}" height="${rh - 8}" rx="4" fill="${col(c)}" fill-opacity="${act ? 0.92 : now >= s1 ? 0.3 : 0.14}" stroke="${col(c)}" stroke-opacity=".7"/>`;
      if (lab && w > lab.length * 5.2) s += `<text x="${x0 + 5}" y="${y + rh / 2 + 3.5}" class="dl sm" style="font-weight:600" fill="${act ? '#0B1417' : K.ink}">${esc(lab)}</text>`;
    }
  });
  s += `<line x1="${X(now)}" y1="${top - 8}" x2="${X(now)}" y2="${top + nl * rh + 2}" stroke="${K.ink}" stroke-width="1.6"/><circle cx="${X(now)}" cy="${top - 8}" r="3.5" fill="${K.ink}"/>`;
  const cur = (S.notes || []).filter(n => now >= n[0]).pop();
  if (cur) { const w = Math.min(460, cur[1].length * 6.6 + 26); s += `<rect x="${240 - w / 2}" y="276" width="${w}" height="20" rx="10" fill="#0E181B" fill-opacity=".9" stroke="#C9D3CC" stroke-opacity=".18"/><text x="240" y="290" text-anchor="middle" class="dl b" fill="${K.ink}">${esc(cur[1])}</text>`; }
  return s;
};
D.bars = (t, S) => {
  const n = S.items.length, bw = (440 - (n - 1) * 10) / n;
  let s = S.title ? txt(20, 26, S.title, 'dl b', 'start', K.ink) : '';
  s += `<line x1="20" y1="240" x2="460" y2="240" stroke="${K.wall}" stroke-opacity=".5"/>`;
  S.items.forEach(([l, v, c], i) => {
    const x = 20 + i * (bw + 10), h = 190 * v * ease(clamp((t - i * 0.25) / 1));
    s += `<rect x="${x}" y="${240 - h}" width="${bw}" height="${h}" fill="${col(c || 'b')}" fill-opacity=".45"/>`;
    wrap(l, bw / 6.2).forEach((ln, k) => s += `<text x="${x + bw / 2}" y="${258 + k * 13}" text-anchor="middle" class="dl sm" fill="${K.muted}">${esc(ln)}</text>`);
  });
  return s;
};
