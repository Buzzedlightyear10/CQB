const test = require('node:test'), assert = require('node:assert');
const { house, Sheet } = require('./draw.js'), R = require('../mapread.js');
const near = (a, b, t = 0.01) => assert.ok(Math.abs(a - b) <= Math.abs(b) * t, `${a} is not ${b}`);

const one = { "12'-6\"": 3.81, "12' 6\"": 3.81, "12'6": 3.81, '12’-6”': 3.81, "12'": 3.6576, "10'-3 1/2\"": 3.1369, '3.50 m': 3.5, '3,50 m': 3.5, '3.5M': 3.5, '350 cm': 3.5, '3500 mm': 3.5, '3500mm': 3.5, '12 ft 6 in': 3.81, '14 ft': 4.2672, '36"': 0.9144 };
for (const [t, m] of Object.entries(one)) test(`"${t}" is ${m} m`, () => { const q = R.parseMeasure(t); assert.equal(q.m.length, 1); near(q.m[0], m, 0.002); });
test('room sizes give both lengths', () => { const q = R.parseMeasure("12'-0\" x 10'-6\""); near(q.m[0], 3.6576); near(q.m[1], 3.2004); const p = R.parseMeasure('4.23 m x 4.43 m'); near(p.m[0], 4.23); near(p.m[1], 4.43); const r = R.parseMeasure('4.2 x 3.6 m'); near(r.m[0], 4.2); near(r.m[1], 3.6); });
test('marks lost by the text reader', () => { near(R.parseMeasure('449 m x 403 m').m[0], 4.49); near(R.parseMeasure('30-2').m[0], 9.1948); near(R.parseMeasure('15°-1°').m[0], 4.5974); });
test('a handwritten 1 read as a bracket or a bar', () => { near(R.parseMeasure('[0 m').m[0], 10); near(R.parseMeasure('|2 m').m[0], 12); near(R.parseMeasure("I1'-0\" x 10-6").m[0], 3.3528); });
test('a short measurement written up the side is one row', () => { const s = new Sheet(1000, 800); for (const y of [402, 420]) for (const x of [100, 138]) s.line(x, y, x, y + 1, 2); s.line(100, 402, 138, 402, 3); s.line(100, 420, 138, 420, 3); s.line(100, 402, 100, 420, 3); s.line(138, 402, 138, 420, 3); s.line(112, 345, 138, 345, 3); s.line(112, 360, 138, 360, 3); s.line(112, 378, 138, 378, 3); s.line(112, 345, 112, 378, 3); const t = R.textLines(R.inkOf(s), 1000, 800).rows; assert.equal(t.length, 1); assert.ok(t[0].vert); });
test('plain numbers have no unit yet', () => { const q = R.parseMeasure('3500'); assert.equal(q.unit, null); assert.deepEqual(q.n, [3500]); });
test('a drawing scale is read', () => assert.equal(R.parseMeasure('SCALE 1:100').ratio, 100));
test('words, dates and room numbers are not measurements', () => { for (const t of ['KITCHEN', 'BEDROOM 1', '12/04/2024', 'A-101', '', '0', 'W1', '2nd']) assert.equal(R.parseMeasure(t), null, t); });

// words as a text reader would report them: [text, middle x, middle y, upright?]
const word = (text, x, y, vert = false, h = 14) => { const w = text.length * h * 0.6; return vert ? { text, x0: x - h / 2, y0: y - w / 2, x1: x + h / 2, y1: y + w / 2, vert } : { text, x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2, vert }; };
function dims(h, list) { // draws dimension lines outside the house and returns their words
  const s = h.sheet, out = []; for (const [a, b, side, text] of list) { const v = side === 'l', c = 60, p = v ? [c, h.X([0, a])[1]] : [h.X([a, 0])[0], c], q = v ? [c, h.X([0, b])[1]] : [h.X([b, 0])[0], c]; s.line(...p, ...q, 1.5); for (const e of [p, q]) s.line(e[0] - (v ? 8 : 0), e[1] - (v ? 0 : 8), e[0] + (v ? 8 : 0), e[1] + (v ? 0 : 8), 1.5); out.push(v ? word(text, c - 13, (p[1] + q[1]) / 2, true) : word(text, (p[0] + q[0]) / 2, c - 13)); } return out;
}
const scale = (h, words, o = {}) => R.findScale({ ...R.read(h.sheet), width: h.sheet.width, height: h.sheet.height, words, ...o });
test('one dimension line sets the scale', () => { const h = house('solid', { extras: false }), w = dims(h, [[0, 12, 't', '12.00 m']]), q = scale(h, w); assert.equal(q.from, 'read'); near(q.ppm, 80, 0.02); });
test('plain millimetres', () => { const h = house('solid', { extras: false }), w = dims(h, [[0, 5, 't', '5000'], [5, 12, 't', '7000'], [0, 8, 'l', '8000']]), q = scale(h, w); assert.equal(q.from, 'read'); near(q.ppm, 80, 0.02); assert.equal(q.reads, 3); });
test('plain centimetres and plain metres', () => { for (const f of [m => String(m * 100), m => m.toFixed(2)]) { const h = house('double', { extras: false }), w = dims(h, [[0, 5, 't', f(5)], [5, 12, 't', f(7)], [0, 8, 'l', f(8)]]); near(scale(h, w).ppm, 80, 0.02); } });
test('one misread number does not move the scale', () => { const h = house('solid', { extras: false }), w = dims(h, [[0, 5, 't', '5.00 m'], [5, 12, 't', '1.00 m'], [0, 4.6, 'l', '4.60 m'], [4.6, 8, 'l', '3.40 m']]), q = scale(h, w); near(q.ppm, 80, 0.02); assert.equal(q.reads, 3); });
test('room sizes alone set the scale', () => { const h = house('solid', { extras: false }), w = [word('4.8 x 4.4 m', ...h.X([2.5, 2.3])), word('6.8 x 3.8 m', ...h.X([8.5, 2])), word('6.8 x 3.8 m', ...h.X([8.5, 6]))], q = scale(h, w); assert.equal(q.from, 'read'); near(q.ppm, 80, 0.03); });
test('a number written beside a sketched wall', () => { const h = house('sketch', { extras: false }), w = [word('12 m', ...h.X([6, -0.35])), word('8 m', ...h.X([-0.4, 4]))], q = scale(h, w); assert.equal(q.from, 'read'); near(q.ppm, 80, 0.03); });
test('a printed drawing scale is used when the page size is known', () => { const h = house('solid', { extras: false }), q = scale(h, [word('SCALE 1:100', 300, 860)], { pagePxPerM: 8000 }); assert.equal(q.from, 'read'); near(q.ppm, 80); });
test('no numbers: an estimate from the doors', () => { const h = house('solid', { extras: false }), q = scale(h, []); assert.equal(q.from, 'doors'); near(q.ppm, 80, 0.12); });
test('numbers that fit nothing fall back to the doors', () => { const h = house('solid', { extras: false }), q = scale(h, [word('4471', 600, 400), word('0.02 m', 300, 300)]); assert.equal(q.from, 'doors'); });
test('no walls at all does not crash', () => { const q = R.findScale({ walls: [], words: [], width: 100, height: 100 }); assert.ok(q.ppm > 0); assert.equal(q.from, 'guess'); });

test('one handwritten length with wide gaps round it sets the scale', () => {
  const h = house('sketch', { extras: false }), s = h.sheet, a = h.X([0, 8]), b = h.X([12, 8]), y = a[1] + 60, m = (a[0] + b[0]) / 2; s.rough(a[0], y, m - 90, y, 3); s.rough(m + 95, y, b[0], y, 3); for (const [x, d] of [[a[0], 1], [b[0], -1]]) for (const q of [-1, 1]) s.rough(x, y, x + 18 * d, y + 12 * q, 3);
  const got = R.read(s), sc = R.findScale({ ...got, width: s.width, height: s.height, words: [{ text: '[2 m', x0: m - 36, x1: m + 36, y0: y - 15, y1: y + 15, vert: false }] }); assert.equal(sc.from, 'read'); near(sc.ppm, h.ppm, 0.04);
});
test('feet and inches with worn marks', () => { const ft = t => { const q = R.parseMeasure(t); return q && q.m && q.m.map(v => +(v / 0.3048).toFixed(2)); }; assert.deepEqual(ft('40 -o"'), [40]); assert.deepEqual(ft('34 . 0"'), [34]); assert.deepEqual(ft('16 0° x 16 -0°'), [16, 16]); assert.deepEqual(ft('12-0" x 11 @°'), [12, 11]); assert.deepEqual(ft('13-6" x 21-0"'), [13.5, 21]); assert.equal(R.parseMeasure('FLOOR 2'), null); });
test('feet and inches misread by the text reader', () => { const ft = t => { const q = R.parseMeasure(t); return q && q.m && q.m.map(v => +(v / 0.3048).toFixed(2)); };
  assert.deepEqual(ft('12°40" x 14 0°'), [12, 14]); assert.deepEqual(ft("12'45\""), [12.42]); // the dash read as a 4: there are never 40 inches
  assert.deepEqual(ft('130" x 21"-0'), [13, 21]); assert.deepEqual(ft('21"-0'), [21]); // the foot mark read as an inch mark
  assert.deepEqual(ft('12407 x 14-0"'), [12, 14]); assert.deepEqual(ft('1240 x 14-0"'), [12, 14]); // beside feet and inches, a run of digits is feet and inches with the marks misread
  assert.equal(R.parseMeasure("12'-40\""), null); assert.equal(R.parseMeasure("12'60\""), null); // inches of 12 or more are never a length
  assert.deepEqual(ft('36" x 6\'-8"'), [3, 6.67]); assert.deepEqual(ft("12'-10\" x 11'-11\""), [12.83, 11.92]); // real inches stay
  assert.deepEqual(R.parseMeasure('12407').n, [12407]); assert.deepEqual(R.parseMeasure('3600 x 4200').n, [3600, 4200]); near(R.parseMeasure('12407 mm').m[0], 12.407); near(R.parseMeasure('130"').m[0], 3.302); assert.equal(R.parseMeasure('2"-4"'), null); // and so do numbers with no feet beside them
});
test('room sizes in feet read through the text reader set the scale', () => { const h = house('solid', { extras: false }), w = [word('15°49" x 14 5°', ...h.X([2.5, 2.3])), word('22447 x 12-6"', ...h.X([8.5, 2])), word('224" x 12"-6', ...h.X([8.5, 6]))], q = scale(h, w); assert.equal(q.from, 'read'); near(q.ppm, 80, 0.03); });
