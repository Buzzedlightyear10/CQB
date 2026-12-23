// Drives the built app in a real browser. Needs Playwright.
//   node src/test/map.browser.js <folder with the built site> [edit|play|course]
// "edit": upload, furniture, undo, reload, PDF. "play": two floors, stairs, doors, phone controls. "course": the other pages, and offline use.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { chromium, devices } = require('playwright');
const [,, site = path.join(__dirname, '../..'), only] = process.argv, TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const serve = () => new Promise(ok => { const s = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = u.startsWith('/t/') ? path.join(__dirname, u.slice(3)) : path.join(site, u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream', 'Content-Length': d.length }); r.end(q.method === 'HEAD' ? undefined : d); }); }).listen(0, () => ok(s)); });
const step = (p, n) => p.evaluate(n => { const c = window.MapPlay.now(); for (let i = 0; i < n; i++) c.step(0.04); return { x: c.p.x, y: c.p.y, z: c.p.z, yaw: c.p.yaw }; }, n);
const say = t => console.log('ok  ' + t);

async function start(b, base, opts = {}) {
  const c = await b.newContext(opts), p = await c.newPage(), bad = []; p.setDefaultTimeout(12000); p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) bad.push(m.text().slice(0, 200)); });
  await p.addInitScript(() => { try { sessionStorage.setItem('cqb-lite', '1'); } catch (e) { } });
  // the sample drawings, as files
  const t = await c.newPage(); await t.goto(base + '/t/plans.html'); const draw = async n => Buffer.from((await t.evaluate(n => make(n).canvas.toDataURL('image/png'), n)).split(',')[1], 'base64'), file = async (n, name = n) => ({ name: name + '.png', mimeType: 'image/png', buffer: await draw(n) });
  const list = async () => { await p.goto(base + '/#/map'); await p.waitForSelector('.mb-drop'); }, up = async f => { await p.setInputFiles('#mbf', f); await p.waitForSelector('.mb-svg, .mb-err, .mb-page', { timeout: 40000 }); assert.deepEqual(await p.$$eval('.mb-page', e => e.map(x => x.textContent)), [], 'asked to choose'); assert.equal(await p.$('.mb-err'), null, 'upload failed'); };
  return { c, p, t, bad, file, list, up, size: () => p.$eval('.mb-scale', e => e.textContent), end: async () => { assert.deepEqual(bad, []); await c.close(); } };
}
const wide = s => +/([\d.]+) ×/.exec(s)[1];

const JOBS = {
  async edit(b, base) {
    const k = await start(b, base, { viewport: { width: 1200, height: 860 } }), { p } = k; await p.goto(base + '/'); if (await p.$('#cover button')) { await p.click('#cover button'); await p.waitForSelector('#cover', { state: 'detached' }).catch(() => { }); } await p.click('a[href="#/map"]'); await p.waitForSelector('.mb-drop'); say('the home page leads to Build a map');
    await k.up([await k.file('metric')]); assert.ok(Math.abs(wide(await k.size()) - 13.4) < 0.5, await k.size()); assert.match(await k.size(), /Read from/); say('a drawing with measurements sets its own size: ' + (await k.size()).trim());
    const n = () => p.$$eval('.mb-svg .fu', e => e.length), before = await n(), r = await (await p.$('.mb-svg')).boundingBox(), at = [r.x + r.width * 0.42, r.y + r.height * 0.42];
    await p.keyboard.press('f'); await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move(at[0] + 60, at[1] + 34, { steps: 4 }); await p.mouse.up(); assert.equal(await n(), before + 1); await p.click('[data-a="=sofa"]'); assert.equal(await p.$eval('.mb-sel b', e => e.textContent), 'Sofa'); await p.click('[data-a="turn"]'); say('furniture can be drawn, changed and turned');
    await p.click('[data-a="del"]'); assert.equal(await n(), before); await p.click('[data-undo]'); assert.equal(await n(), before + 1); say('and deleted, and undo brings it back');
    await p.waitForTimeout(700); await p.reload(); await p.waitForSelector('.mb-svg'); assert.equal(await n(), before + 1); await k.list(); assert.equal(await p.$$eval('.mb-list li', e => e.length), 1); say('the map is still there after a reload');
    await k.t.evaluate(() => { document.body.innerHTML = ''; const c = make('metric').canvas, i = new Image(); i.src = c.toDataURL(); i.style.cssText = 'display:block;max-width:100%;max-height:680px'; document.body.style.margin = 0; document.body.append(i); return i.decode(); }); const pdf = await k.t.pdf({ format: 'A4', landscape: true, printBackground: true }); await k.up([{ name: 'plan.pdf', mimeType: 'application/pdf', buffer: pdf }]); assert.ok(Math.abs(wide(await k.size()) - 13.4) < 0.7, await k.size()); say('a PDF reads the same: ' + (await k.size()).trim());
    await k.end();
  },
  async play(b, base) {
    const k = await start(b, base, { ...devices['Pixel 7'] }), { p } = k; await k.list(); await k.up([await k.file('metric', 'ground'), await k.file('metric', 'first')]); assert.equal(await p.$$eval('.mb-tabs [data-f]', e => e.length), 2); say('two drawings make two floors');
    // one certain staircase in the middle of the ground floor
    await p.waitForTimeout(500); await p.evaluate(() => new Promise((ok, no) => { const q = indexedDB.open('cqb-maps', 1); q.onerror = () => no(q.error); q.onsuccess = () => { const s = q.result.transaction('maps', 'readwrite').objectStore('maps'), g = s.getAll(); g.onsuccess = () => { const m = g.result[0], f = m.floors[0], X = f.walls.flatMap(w => [w.a[0], w.b[0]]), Y = f.walls.flatMap(w => [w.a[1], w.b[1]]); f.stairs = [{ x: Math.min(...X) + f.ppm * 1.2, y: Math.min(...Y) + f.ppm * 1.4, w: f.ppm * 1.1, h: f.ppm * 2.4, up: 'n' }]; f.items = []; m.floors[1].items = []; m.floors[1].stairs = []; s.put(m).onsuccess = () => ok(); }; }; })); await p.reload(); await p.waitForSelector('.mb-svg');
    await p.click('.mb-play'); await p.waitForFunction(() => window.MapPlay.now && window.MapPlay.now(), null, { timeout: 60000 }); await p.waitForTimeout(1500);
    assert.match(await p.$eval('.mp', e => e.className), /turned/); const st = await p.$eval('.mp-stick', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, innerWidth, innerHeight]; }); assert.ok(st[1] > st[3] / 2); say('a phone held upright shows it sideways, with the stick on the right');
    const put = s => p.evaluate(() => { const c = window.MapPlay.now(), s = c.W.stairs[0]; Object.assign(c.p, { x: (s.x0 + s.x1) / 2, z: s.z1 + 0.6, y: 0, yaw: 0 }); return c.W.fh; }), top = await put(), cd = await k.c.newCDPSession(p), T = (type, L) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: L.map(([x, y, id]) => ({ x, y, id })) });
    await T('touchStart', [[st[0], st[1], 1]]); await T('touchMove', [[st[0] + 40, st[1], 1]]); const q = await step(p, 110); await T('touchEnd', []); assert.ok(Math.abs(q.y - top) < 0.05, JSON.stringify(q)); say('the stick walks up the stairs to the next floor');
    const y0 = (await step(p, 1)).yaw; await T('touchStart', [[200, 250, 2]]); await T('touchMove', [[200, 380, 2]]); await T('touchEnd', []); assert.ok(Math.abs((await step(p, 1)).yaw - y0) > 0.1); say('dragging a finger looks around');
    const d = await p.evaluate(() => { const c = window.MapPlay.now(), d = c.W.doors.find(q => q.y === 0), ang = Math.atan2(d.hz - d.z, d.hx - d.x); Object.assign(c.p, { x: d.x - Math.sin(ang) * 1.1, z: d.z + Math.cos(ang) * 1.1, y: 0 }); c.p.yaw = Math.atan2(c.p.x - d.x, c.p.z - d.z); return c.W.doors.indexOf(d); }); await step(p, 1); await p.waitForSelector('.mp-door:not([hidden])', { timeout: 20000 }); await p.evaluate(() => document.querySelector('.mp-door').click()); await step(p, 20); assert.ok(await p.evaluate(i => window.MapPlay.now().W.doors[i].k === 1, d)); say('a door opens');
    await p.evaluate(() => document.querySelector('.mp-exit').click()); await p.waitForSelector('.mb-svg'); assert.equal(await p.$('.mp'), null); say('leaving goes back to the drawing'); await k.end();
  },
  async course(b, base) {
    const k = await start(b, base, { viewport: { width: 1200, height: 800 } }), { p } = k; await p.goto(base + '/'); await p.waitForSelector('a[href^="#/lesson/"]'); const L = await p.$$eval('a[href^="#/lesson/"]', e => [...new Set(e.map(x => x.getAttribute('href')))]); assert.ok(L.length > 5);
    for (const h of [...L.filter((_, i) => i % 2 === 0), '#/test/1', '#/kit', '#/grade', '#/']) { await p.goto(base + '/' + h); await p.waitForTimeout(350); assert.ok((await p.$eval('#app, main', e => e.textContent.length)) > 200, h); } say(`the course pages still open (${L.length} lessons linked)`);
    await k.list(); await p.evaluate(() => navigator.serviceWorker.ready); for (let i = 0, n = 0; n < 6; i++) { assert.ok(i < 80, 'the readers were not saved'); await p.waitForTimeout(500); n = await p.evaluate(async () => (await (await caches.open('cqb-mapkit-v1')).keys()).length); } await p.reload(); await p.waitForSelector('.mb-drop'); const f = [await k.file('metric')]; await k.c.setOffline(true); await p.reload(); await p.waitForSelector('.mb-drop', { timeout: 20000 }); await k.up(f); assert.match(await k.size(), /Read from/); say('with no internet it still opens and reads a drawing: ' + (await k.size()).trim()); // and when the text reader was never saved, it carries on without the numbers
    await p.evaluate(async () => { window.MapKit.keep = () => { }; const c = await caches.open('cqb-mapkit-v1'); for (const q of await c.keys()) if (/traineddata/.test(q.url)) await c.delete(q); window.MapKit.closeReader(); }); await k.list(); await p.evaluate(() => { window.MapKit.keep = () => { }; }); await k.up(f); assert.doesNotMatch(await k.size(), /Read from/); say('without the saved text reader it still builds: ' + (await k.size()).trim()); await k.end();
  },
};
(async () => {
  const s = await serve(), base = 'http://localhost:' + s.address().port, b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); let fail = 0;
  for (const n of only ? [only] : Object.keys(JOBS)) try { await JOBS[n](b, base); } catch (e) { fail++; console.log('NOT OK ' + n + ': ' + (e.stack || e)); }
  await b.close(); s.close(); process.exit(fail ? 1 : 0);
})();
