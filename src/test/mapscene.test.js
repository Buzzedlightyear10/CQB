const test = require('node:test'), assert = require('node:assert'), { Sheet } = require('./draw.js'), S = require('../mapscene.js');
// flat-coloured street pictures with some grain
const pic = paint => { const s = new Sheet(320, 240); for (let y = 0; y < 240; y++) for (let x = 0; x < 320; x++) { const c = paint(x, y).map(v => v + (s.rnd() - 0.5) * 16); s.data.set([...c, 255], (y * 320 + x) * 4); } return s; };
const SKY = [150, 185, 225], WALL = [186, 140, 104], ROAD = [96, 97, 99], GRASS = [92, 128, 58], WIN = [40, 48, 60];
const front = (x, y) => (x % 60 > 18 && x % 60 < 42 && y % 50 > 12 && y % 50 < 36) ? WIN : WALL;
test('a wide road with houses across it', () => { const q = S.look(pic((x, y) => y < 70 ? SKY : y < 140 ? front(x, y) : ROAD)); assert.equal(q.kind, 'road'); assert.ok(Math.abs(q.crop.y0 - 70 / 240) < 0.06 && Math.abs(q.crop.y1 - 140 / 240) < 0.06, JSON.stringify(q.crop)); });
test('a narrow alley: walls both sides, a strip of sky', () => { const q = S.look(pic((x, y) => { const w = 34 + Math.max(0, 110 - y) * 0.12, g = Math.max(0, y - 150) * 1.2 + 20; return Math.abs(x - 160) < w && y < 110 ? SKY : Math.abs(x - 160) < g && y > 140 ? ROAD : front(x, y); })); assert.equal(q.kind, 'alley'); });
test('a building front', () => { const q = S.look(pic((x, y) => y < 40 ? SKY : y < 215 ? front(x, y) : ROAD)); assert.equal(q.kind, 'buildings'); assert.ok(q.crop.y0 > 0.1 && q.crop.y0 < 0.23 && q.crop.y1 > 0.84); const [r, , b] = q.wall; assert.ok(r > b + 40, `wall ${q.wall}`); assert.ok(q.floors >= 2 && q.floors <= 4); });
test('fields and trees', () => assert.equal(S.look(pic((x, y) => y < 90 ? SKY : GRASS)).kind, 'open'));
test('an overcast sky is still sky', () => assert.ok(S.look(pic((x, y) => y < 80 ? [214, 216, 218] : y < 210 ? front(x, y) : ROAD)).sky > 0.25));
test('a white house under a blue sky is not sky', () => assert.ok(S.look(pic((x, y) => y < 60 ? SKY : y < 210 ? [232, 230, 224] : ROAD)).sky < 0.4));
test('anything else still gives something usable', () => { for (const f of [() => [10, 10, 10], () => [255, 255, 255], (x, y) => [x % 255, y, 90]]) { const q = S.look(pic(f)); assert.ok(['road', 'alley', 'buildings', 'open'].includes(q.kind)); assert.ok(q.crop.y1 - q.crop.y0 >= 0.2 && q.crop.x1 > q.crop.x0); assert.ok(q.floors >= 1 && q.wall.every(isFinite)); } });
