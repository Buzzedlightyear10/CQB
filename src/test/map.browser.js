// Drives the built app in a real browser. Needs Playwright.
//   node src/test/map.browser.js <folder with the built site> [edit|play|course|look|turn|guide]
// "edit": upload, furniture, undo, reload, PDF. "play": two floors, stairs, doors, phone controls. "course": the other pages, and offline use.
// "look": the main menu, search and a passed test. "turn": turning the phone on every kind of page, the scroll film, and reduced motion.
// "guide": the first-time guide, start to finish, on a computer and on a phone that is turned part way.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), { chromium, devices } = require('playwright');
// With no explicit site, exercise the checkout without changing published files.
const [,, built, only] = process.argv;
const site = built || fs.mkdtempSync(path.join(require('os').tmpdir(), 'map-browser-'));
if (!built) {
  process.on('exit', () => fs.rmSync(site, { recursive: true, force: true }));
  require('child_process').execFileSync('python3', ['build.py', path.join(site, 'index.html')], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, AUDIO_FILES: site }
  });
}
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const serve = () => new Promise(ok => { const s = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = u.startsWith('/t/') ? path.join(__dirname, u.slice(3)) : path.join(site, u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'application/octet-stream', 'Content-Length': d.length }); r.end(q.method === 'HEAD' ? undefined : d); }); }).listen(0, () => ok(s)); });
const step = (p, n) => p.evaluate(n => { const c = window.MapPlay.now(); for (let i = 0; i < n; i++) c.step(0.04); return { x: c.p.x, y: c.p.y, z: c.p.z, yaw: c.p.yaw }; }, n);
const say = t => console.log('ok  ' + t);

async function start(b, base, { fresh, ...opts } = {}) {
  const c = await b.newContext(opts), p = await c.newPage(), bad = []; p.setDefaultTimeout(12000); p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) bad.push(m.text().slice(0, 200)); });
  await p.addInitScript(() => { try { sessionStorage.setItem('cqb-lite', '1'); } catch (e) { } }); if (fresh) await p.addInitScript(() => Object.defineProperty(window, 'CQB3D', { get() { }, set() { } })); /* the guide does not need the 3D scene, which is slow to draw in a test */ else await p.addInitScript(() => { try { localStorage.setItem('cqb-guide-v1', '1'); } catch (e) { } });
  // the sample drawings, as files
  const t = await c.newPage(); await t.goto(base + '/t/plans.html'); const draw = async n => Buffer.from((await t.evaluate(n => make(n).canvas.toDataURL('image/png'), n)).split(',')[1], 'base64'), file = async (n, name = n) => ({ name: name + '.png', mimeType: 'image/png', buffer: await draw(n) });
  const list = async () => { await p.goto(base + '/#/map'); await p.waitForSelector('.mb-drop'); }, up = async f => { await p.setInputFiles('#mbf', f); await p.waitForSelector('.mb-svg, .mb-err, .mb-page', { timeout: 120000 }); assert.deepEqual(await p.$$eval('.mb-page', e => e.map(x => x.textContent)), [], 'asked to choose'); assert.equal(await p.$('.mb-err'), null, 'upload failed'); };
  return { c, p, t, bad, file, list, up, size: () => p.$eval('.mb-scale', e => e.textContent), end: async () => { assert.deepEqual(bad, []); await c.close(); } };
}
const wide = s => +/([\d.]+) ×/.exec(s)[1];

const JOBS = {
  async model(b, base) {
    const k = await start(b, base, { serviceWorkers: 'block' }), { p } = k;
    await k.list();
    assert.equal(await p.evaluate(async () => !!(await caches.match(new URL('mk/cubicasa_seg2.onnx', location.href)))), false);
    const run = dark => p.evaluate(async dark => {
      const c = MapKit.canvas(339, 253), g = c.getContext('2d');
      g.fillStyle = dark ? '#104078' : 'white'; g.fillRect(0, 0, 339, 253);
      g.strokeStyle = dark ? 'white' : 'black';
      g.lineWidth = 10; g.strokeRect(36, 32, 260, 175);
      const { room, icon } = await MapKit.segment(c, () => {});
      return [room.length, icon.length, room.filter(v => v === 2).length,
        g.getImageData(0, 0, 1, 1).data[0]];
    }, dark);
    const light = await run(false);
    assert.deepEqual(light.slice(0, 2), [339*253, 339*253]);
    assert.ok(light[2] > 0);
    await k.c.setOffline(true);
    assert.deepEqual(await run(true), [339*253, 339*253, light[2], 16]);
    await k.c.setOffline(false);
    await p.evaluate(async () => (await caches.open('cqb-mapkit-v1')).delete(new URL('mk/cubicasa_seg2.onnx', location.href)));
    await p.route('**/cubicasa_seg2.onnx', route => route.fulfill({ status: 404 }));
    await k.up([await k.file('metric')]);
    assert.match(await k.size(), /Model unavailable/);
    await k.list();
    await p.evaluate(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    p.once('dialog', d => d.dismiss());
    await k.up([await k.file('metric')]);
    assert.match(await k.size(), /Data Saver/);
    await k.end();
    say('real model runs offline and missing weights fall back to the basic reader');
  },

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
    // a copy of the drawing and the corrected map, to send in when something was read wrong
    await p.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
    await p.fill('.mb-note textarea', 'the back door is missing');
    const [down] = await Promise.all([p.waitForEvent('download'), p.tap('[data-copy]')]);
    assert.ok(down.suggestedFilename().endsWith('.cqbmap.json'), down.suggestedFilename());
    const copy = JSON.parse(fs.readFileSync(await down.path()));
    assert.deepEqual([copy.app, copy.v, copy.note, copy.floors.length], ['cqb-map', 1, 'the back door is missing', 2]);
    assert.ok(copy.floors[0].img.startsWith('data:image/jpeg;base64,') && copy.floors[0].w > 0 && copy.floors[0].ppm > 0 && copy.floors[0].walls.length > 3);
    assert.ok(!('around' in copy), 'photos of the surroundings stay on the device');
    await p.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async d => { window.shared = d.files[0].name; }, configurable: true }); });
    await p.tap('[data-copy]'); await p.waitForFunction(() => window.shared);
    say('a copy with the corrections can be saved or shared');
    // one certain staircase in the middle of the ground floor
    await p.waitForTimeout(500); await p.evaluate(() => new Promise((ok, no) => { const q = indexedDB.open('cqb-maps', 1); q.onerror = () => no(q.error); q.onsuccess = () => { const s = q.result.transaction('maps', 'readwrite').objectStore('maps'), g = s.getAll(); g.onsuccess = () => { const m = g.result[0], f = m.floors[0], X = f.walls.flatMap(w => [w.a[0], w.b[0]]), Y = f.walls.flatMap(w => [w.a[1], w.b[1]]); f.stairs = [{ x: Math.min(...X) + f.ppm * 1.2, y: Math.min(...Y) + f.ppm * 1.4, w: f.ppm * 1.1, h: f.ppm * 2.4, up: 'n' }]; f.items = [{ kind: 'box', x: f.w / 3, y: f.h / 3, w: f.ppm, h: f.ppm, doubt: true }];
      const ops = f.walls.flatMap(w => w.ops);
      ops.forEach(o => delete o.doubt);
      ops[0].doubt = true;
      m.floors[1].items = []; m.floors[1].stairs = []; s.put(m).onsuccess = () => ok(); }; }; })); await p.reload(); await p.waitForSelector('.mb-svg');
    const count = async n => {
      assert.equal(await p.textContent('[data-review]'), `Check doubtful (${n})`);
      assert.equal(await p.locator('.mb-doubt').count(), n);
    };
    await count(2);
    await p.tap('[data-review]');
    assert.ok(await p.$('.op.on'));
    await p.keyboard.press('q');
    assert.ok(await p.$('.fu.on:focus'));
    const centred = await p.$eval('.fu.on rect', rect => {
      const a = rect.getBoundingClientRect(), b = rect.ownerSVGElement.getBoundingClientRect();
      return Math.abs(a.left + a.right - b.left - b.right) < 2 && Math.abs(a.top + a.bottom - b.top - b.bottom) < 2;
    });
    assert.ok(centred);
    await count(2);
    await p.tap('[data-a="turn"]');
    await count(1);
    await p.tap('[data-undo]');
    await count(2);
    await p.tap('[data-review]');
    assert.equal(await p.textContent('[data-a="confirm"]'), 'Looks right');
    await p.tap('[data-a="confirm"]');
    await count(1);
    await p.waitForTimeout(700);
    await p.reload();
    await p.waitForSelector('.mb-svg');
    await count(1);
    await p.tap('[data-review]');
    assert.ok(await p.$('.fu.on'));
    await p.tap('[data-a="del"]');
    await count(0);
    assert.ok(await p.isDisabled('[data-review]'));
    say('phone review steps through openings and furniture, remembers confirmation and supports undo');
    await p.click('.mb-play'); await p.waitForFunction(() => window.MapPlay.now && window.MapPlay.now(), null, { timeout: 60000 }); await p.waitForTimeout(1500);
    assert.match(await p.$eval('.mp', e => e.className), /turned/); const st = await p.$eval('.mp-stick', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, innerWidth, innerHeight]; }); assert.ok(st[1] > st[3] / 2); say('a phone held upright shows it sideways, with the stick on the right');
    const put = s => p.evaluate(() => { const c = window.MapPlay.now(), s = c.W.stairs[0]; Object.assign(c.p, { x: (s.x0 + s.x1) / 2, z: s.z1 + 0.6, y: 0, yaw: 0 }); return c.W.fh; }), top = await put(), cd = await k.c.newCDPSession(p), T = (type, L) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: L.map(([x, y, id]) => ({ x, y, id })) });
    await T('touchStart', [[st[0], st[1], 1]]); await T('touchMove', [[st[0] + 40, st[1], 1]]); const q = await step(p, 110); await T('touchEnd', []); assert.ok(Math.abs(q.y - top) < 0.05, JSON.stringify(q)); say('the stick walks up the stairs to the next floor');
    const y0 = (await step(p, 1)).yaw; await T('touchStart', [[200, 250, 2]]); await T('touchMove', [[200, 380, 2]]); await T('touchEnd', []); assert.ok(Math.abs((await step(p, 1)).yaw - y0) > 0.1); say('dragging a finger looks around');
    const d = await p.evaluate(() => { const c = window.MapPlay.now(), d = c.W.doors.find(q => q.y === 0), ang = Math.atan2(d.hz - d.z, d.hx - d.x); Object.assign(c.p, { x: d.x - Math.sin(ang) * 1.1, z: d.z + Math.cos(ang) * 1.1, y: 0 }); c.p.yaw = Math.atan2(c.p.x - d.x, c.p.z - d.z); return c.W.doors.indexOf(d); }); await step(p, 1); await p.waitForSelector('.mp-door:not([hidden])', { timeout: 20000 }); await p.evaluate(() => document.querySelector('.mp-door').click()); await step(p, 20); assert.ok(await p.evaluate(i => window.MapPlay.now().W.doors[i].k === 1, d)); say('a door opens');
    await p.evaluate(() => document.querySelector('.mp-exit').click()); await p.waitForSelector('.mb-svg'); assert.equal(await p.$('.mp'), null); say('leaving goes back to the drawing'); await k.end();
  },
  async course(b, base) {
    const k = await start(b, base, { viewport: { width: 1200, height: 800 } }), { p } = k; await p.goto(base + '/'); await p.waitForSelector('a[href^="#/lesson/"]'); const L = await p.evaluate(() => [...window.DATA.phases.flatMap(p => p.full || []), ...window.DATA.cases].map(l => '#/lesson/' + l.id)); assert.ok(L.length > 100, L.length + ' lessons'); for (const h of [...L.filter((_, i) => i % 2 === 0), '#/test/1', '#/kit', '#/grade', '#/']) { await p.goto(base + '/' + h); await p.waitForTimeout(350); assert.ok((await p.$eval('#app, main', e => e.textContent.length)) > 200, h); } say(`the course pages still open (${L.length} lessons linked)`);
    await k.list(); await p.evaluate(() => navigator.serviceWorker.ready); for (let i = 0, n = 0; n < 6; i++) { assert.ok(i < 80, 'the readers were not saved'); await p.waitForTimeout(500); n = await p.evaluate(async () => (await (await caches.open('cqb-mapkit-v1')).keys()).length); } await p.reload(); await p.waitForSelector('.mb-drop'); const f = [await k.file('metric')]; await k.c.setOffline(true); await p.reload(); await p.waitForSelector('.mb-drop', { timeout: 20000 }); await k.up(f); assert.match(await k.size(), /Read from/); say('with no internet it still opens and reads a drawing: ' + (await k.size()).trim()); // and when the text reader was never saved, it carries on without the numbers
    await p.evaluate(async () => { window.MapKit.keep = () => { }; const c = await caches.open('cqb-mapkit-v1'); for (const q of await c.keys()) if (/traineddata/.test(q.url)) await c.delete(q); window.MapKit.closeReader(); }); await k.list(); await p.evaluate(() => { window.MapKit.keep = () => { }; }); await k.up(f); assert.doesNotMatch(await k.size(), /Read from/); say('without the saved text reader it still builds: ' + (await k.size()).trim()); await k.end();
  },
  async look(b, base) {
    const seen = p => p.addInitScript(() => sessionStorage.setItem('cqb-cover', '1')), phase = p => p.$eval('.tiles [aria-selected=true]', e => e.innerText.replace(/\s+/g, ' ').trim());
    // the menu on a computer
    let k = await start(b, base, { viewport: { width: 1366, height: 768 } }), p = k.p; await seen(p); await p.goto(base + '/'); await p.waitForSelector('.pick .lr.now');
    assert.equal(await phase(p), '0 Weapons'); await p.keyboard.press('ArrowRight'); assert.equal(await phase(p), '1 Foundations'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); assert.equal(await phase(p), 'E Case studies'); await p.click('.tiles button:nth-child(4)'); assert.equal(await phase(p), '3 Buildings');
    await p.waitForFunction(() => { const [a, b] = [...document.querySelectorAll('.tiles button')].slice(3, 5).map(e => e.offsetWidth); return a > b * 2; }); assert.equal(await p.$eval('.pick .ls', e => e.scrollTop), 0); assert.equal(await p.$$eval('.bgs i.on', e => e.length), 1); say('arrow keys and tiles change the phase');
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Enter'); await p.waitForFunction(() => /lesson\/3\.1/.test(location.hash)); assert.equal(await p.$eval('#bar', e => getComputedStyle(e).display), 'none'); await p.goBack(); await p.waitForSelector('.pick'); assert.equal(await phase(p), '3 Buildings'); assert.match(await p.$eval('.lr.now', e => e.textContent), /Resume/); say('Enter starts the lesson, back keeps the phase and offers Resume');
    await p.keyboard.press('/'); await p.keyboard.type('stairs'); await p.waitForSelector('.find .lr'); assert.ok(await p.$$eval('.find .lr', e => e.length) > 3); await p.keyboard.press('Enter'); await p.waitForFunction(() => /lesson/.test(location.hash)); assert.equal(await p.$('.find'), null); say('the / key searches and Enter opens the first result');
    for (const [n, h] of [['map', '#/map'], ['kit', '#/kit'], ['ref', '#/ref']]) { await p.goto(base + '/'); await p.click(`#nav [data-n=${n}]`); await p.waitForFunction(h => location.hash === h, h); assert.equal(await p.$eval('#nav [aria-current]', e => e.dataset.n), n); assert.equal(await p.$$eval('#pgbg i', e => e.filter(i => i.classList.contains('on')).length), 1); } say('the bar opens each page and marks where you are');
    // passing a test: the coin and the menu's tick
    await p.goto(base + '/#/test/0'); await p.waitForSelector('.opt'); await p.evaluate(async () => { const Q = window.DATA.tests[0]; for (let i = 0; i < 40 && document.querySelector('.opt'); i++) { const t = document.querySelector('.testv h2').textContent.trim(), x = Q.find(x => x.q.trim() === t); document.querySelector(`.opt[data-k="${x.a}"]`).click(); await new Promise(r => setTimeout(r, 15)); } }); await p.waitForSelector('.result.pass .coin3'); await p.goto(base + '/'); await p.waitForSelector('.tiles button:first-child .ok'); assert.match(await p.$eval('.cols button', e => e.getAttribute('aria-label')), /gate test passed/); say('passing a gate test strikes the coin and ticks the phase'); await k.end();
  },
  async turn(b, base) {
    const seen = p => p.addInitScript(() => sessionStorage.setItem('cqb-cover', '1')), phase = p => p.$eval('.tiles [aria-selected=true]', e => e.innerText.replace(/\s+/g, ' ').trim()), fits = async (p, at) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'too wide: ' + at); let k, p;
    // the phone, upright and turned
    const UP = { width: 412, height: 880 }, SIDE = { width: 880, height: 412 }; k = await start(b, base, { viewport: UP, isMobile: true, hasTouch: true }); p = k.p; await seen(p); const turn = async v => { await p.setViewportSize(v); await p.waitForTimeout(450); };
    await p.goto(base + '/'); await p.waitForSelector('.pick .lr.now'); await p.click('.tiles button:nth-child(3)'); const w = await phase(p);
    for (const v of [SIDE, UP]) { await turn(v); assert.equal(await phase(p), w); await fits(p, 'menu'); const r = await p.$eval('.tiles [aria-selected=true]', e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.bottom, innerWidth, innerHeight]; }); assert.ok(r[0] >= 0 && r[1] <= r[3] && r[2] <= r[4], 'chosen tile off screen ' + r); } say('turning the phone keeps the phase, and its tile in view');
    for (const [q, f] of [['.sc', 0.6], ['.rise', 0.5], ['.prog', 0.3], ['.learn', 0.5]]) {
      const where = () => p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(), n = r.height - innerHeight; return -r.top / (n > 0 ? n : r.height); }, q);
      await p.evaluate(([q, f]) => { const e = document.querySelector(q), r = e.getBoundingClientRect(), n = r.height - innerHeight; scrollTo(0, r.top + scrollY + f * (n > 0 ? n : r.height)); }, [q, f]); await p.waitForTimeout(250);
      for (const v of [SIDE, UP]) { await turn(v); const a = await where(); assert.ok(a > -0.02 && a < 1.02 && (f !== 0.6 || Math.abs(a - f) < 0.08), `${q} moved to ${a}`); await fits(p, q); }
    } say('turning the phone part way down the page stays at the same part, film and all');
    assert.ok(await p.$('.sc-v.ready canvas, .sc-v.ready video')); assert.equal(await p.$$eval('.sc canvas', e => e.length), 1);
    await p.goto(base + '/#/lesson/2.2'); await p.waitForSelector('.ctl.play'); await p.click('#next'); const sh = await p.$eval('.sh', e => e.textContent);
    for (const v of [SIDE, UP]) { await turn(v); assert.equal(await p.$eval('.sh', e => e.textContent), sh); await fits(p, 'lesson'); const c = await p.$eval('.ctl.play', e => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth && r.height >= 44; }); assert.ok(c, 'play button'); if (v === SIDE) assert.ok(await p.evaluate(() => { const f = document.querySelector('.fig').getBoundingClientRect(), t = document.querySelector('.text').getBoundingClientRect(); return t.left >= f.right - 1 && f.height > 180; }), 'picture and text side by side'); } say('a lesson keeps its scene, with picture and text side by side when sideways');
    await p.goto(base + '/#/test/2'); await p.waitForSelector('.opt'); await p.click('.opt'); const qn = await p.$eval('.testv h2', e => e.textContent); for (const v of [SIDE, UP]) { await turn(v); assert.equal(await p.$eval('.testv h2', e => e.textContent), qn); await fits(p, 'test'); assert.ok(await p.$$eval('.opt', e => e.every(o => o.getBoundingClientRect().height >= 44))); } say('a test keeps its question');
    for (const h of ['kit', 'ref', 'annex/A', 'annex/E', 'grade', 'map']) { await p.goto(base + '/#/' + h); await p.waitForSelector('h1'); for (const v of [SIDE, UP]) { await turn(v); await fits(p, h); } }
    await p.click('#mn'); assert.ok(await p.isVisible('#nav [data-n=kit]')); assert.equal(await p.evaluate(() => document.activeElement.dataset.n), 'home'); await turn(SIDE); assert.ok(await p.isVisible('#nav [data-n=ref]')); await p.click('#nav [data-n=ref]'); await p.waitForFunction(() => location.hash === '#/ref'); await p.waitForSelector('#nav [data-n=kit]', { state: 'hidden' }); say('every other page fits both ways, and so does the phone menu'); await k.end();
    // reduced motion: nothing pinned, nothing hidden
    k = await start(b, base, { viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' }); p = k.p; await seen(p); await p.goto(base + '/'); await p.waitForSelector('.pick .lr.now'); assert.ok(await p.$eval('.sc', e => e.offsetHeight) <= 900); assert.equal(await p.$$eval('.sc-t.on', e => e.length), 1); say('reduced motion shows the last frame, without a long scroll'); await k.end();
  },
  async guide(b, base) {
    const head = p => p.$eval('#gdh', e => e.textContent), at = (p, t) => p.waitForFunction(t => (document.querySelector('#gdh') || {}).textContent === t, t), next = p => p.click('.gd-n'), prog = p => p.evaluate(() => localStorage.getItem('cqb-progress-v1'));
    // the card never covers what it is about, and both are on the screen
    const fault = () => { const B = s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, c = B('.gd-card'), h = B('.gd-hole'); if (c.l < 0 || c.t < 0 || c.r > innerWidth + 1 || c.b > innerHeight + 1) return 'card off screen'; if (document.querySelector('.gd-hole').classList.contains('none')) return ''; if (h.r - h.l < 20 || h.b - h.t < 20 || h.t > innerHeight || h.b < 0) return 'nothing lit'; return Math.min(c.r, h.r) - Math.max(c.l, h.l) > 1 && Math.min(c.b, h.b) - Math.max(c.t, h.t) > 1 ? 'card covers it' : ''; };
    const clear = async p => { await p.waitForTimeout(120); try { await p.waitForFunction(fault => !eval('(' + fault + ')')(), fault.toString(), { timeout: 5000 }); } catch (e) { assert.fail(await head(p) + ': ' + await p.evaluate(fault)); } };
    const TITLES = m => ['New here?', 'Pick a phase', 'Open a lesson', 'Change the view', 'Play the narration', 'Explore freely', m, 'Build a map', 'Mission checklist', 'Reference', 'Search', 'Use it offline', 'You are ready'];
    const J = [async () => { const k = await start(b, base, { fresh: true, viewport: { width: 1366, height: 768 } }), { p } = k; await p.goto(base + '/'); await p.waitForTimeout(300); assert.equal(await p.$('.gd'), null); await p.click('#cover .go');
      for (const t of TITLES('More than lessons')) { await at(p, t); await clear(p); if (t !== 'You are ready') assert.equal(await p.$$eval('.gd', e => e.length), 1); assert.ok(await p.$eval('#app', e => e.inert)); if (t === 'Explore freely') assert.equal(await p.$eval('#play', e => e.getAttribute('aria-label')), 'Play', 'narration started behind the guide'); if (t !== 'You are ready') await next(p); }
      assert.ok(!/"last":"/.test(await prog(p) || '')); await next(p); await p.waitForFunction(() => location.hash === '#/lesson/0.1'); assert.equal(await p.$('.gd'), null); assert.ok(!await p.$eval('#app', e => e.inert)); await p.goto(base + '/#/'); await p.reload(); await p.waitForSelector('.pick .lr.now'); await p.waitForTimeout(500); assert.equal(await p.$('.gd'), null); await k.end(); return 'a new user is shown every part of the app once, and progress is left alone'; },
    async () => { const k = await start(b, base, { fresh: true, viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), { p } = k; await p.goto(base + '/'); await p.click('#cover .go');
      let n = 0; for (const t of TITLES('Open the menu')) { await at(p, t); await clear(p); await p.setViewportSize(n++ % 2 ? { width: 390, height: 780 } : { width: 780, height: 390 }); await clear(p); if (t !== 'You are ready') await next(p); } await p.click('.gd-s'); assert.equal(await p.$('.gd'), null);
      await p.click('#guide'); await at(p, 'Pick a phase'); await p.keyboard.press('ArrowRight'); await at(p, 'Open a lesson'); await p.keyboard.press('ArrowLeft'); await at(p, 'Pick a phase'); await p.keyboard.press('Escape'); assert.equal(await p.$('.gd'), null); assert.equal(await p.evaluate(() => scrollY), 0); await k.end(); return 'it fits a phone both ways, and can be replayed, stepped with keys and closed'; },
    async () => { const k = await start(b, base, { fresh: true, viewport: { width: 1200, height: 800 } }), { p } = k; await p.goto(base + '/#/kit'); await p.waitForTimeout(300); assert.equal(await p.$('.gd'), null); await p.goto(base + '/#/'); await at(p, 'New here?'); await p.keyboard.press('Escape'); await p.reload(); await p.waitForSelector('.pick'); await p.waitForTimeout(400); if (await p.isVisible('#cover .go')) await p.click('#cover .go'); await p.waitForTimeout(700); assert.equal(await p.$('.gd'), null);
      await p.evaluate(() => { localStorage.removeItem('cqb-guide-v1'); localStorage.setItem('cqb-progress-v1', JSON.stringify({ done: { '0.1': 1 }, tests: {}, last: '0.1' })); }); await p.reload(); await p.waitForTimeout(700); assert.equal(await p.$('.gd'), null); await p.click('#guide'); await at(p, 'Pick a phase'); await next(p); await next(p); await at(p, 'Change the view'); await p.goBack(); await p.waitForFunction(() => !document.querySelector('.gd')); assert.ok(!await p.$eval('#app', e => e.inert)); await k.end(); return 'skipping is remembered, people with progress never get it, and the Back button ends it'; }];
    for (const f of J) say(await f());
  },
};
(async () => {
  const s = await serve(), base = 'http://localhost:' + s.address().port, b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); let fail = 0;
  for (const n of only ? [only] : Object.keys(JOBS)) try { await JOBS[n](b, base); } catch (e) { fail++; console.log('NOT OK ' + n + ': ' + (e.stack || e)); }
  await b.close(); s.close(); process.exit(fail ? 1 : 0);
})();
