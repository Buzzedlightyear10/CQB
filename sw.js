// Offline support for the CQB course website. Core files and the pictures are cached on install;
// narration is cached when played or when the reader saves a language for offline use.
const CORE = 'cqb-core-18511ddd90', AUD = 'cqb-audio-v1';
const CORE_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'].concat(["p/0.webp", "p/1.webp", "p/10.webp", "p/11.webp", "p/2.webp", "p/3.webp", "p/4.webp", "p/5.webp", "p/6.webp", "p/7.webp", "p/8.webp", "p/9.webp", "p/cover.webp", "p/e.webp", "p/t0.webp", "p/t1.webp", "p/t10.webp", "p/t11.webp", "p/t2.webp", "p/t3.webp", "p/t4.webp", "p/t5.webp", "p/t6.webp", "p/t7.webp", "p/t8.webp", "p/t9.webp", "p/te.webp"]);
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(CORE_FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cqb-core-') && k !== CORE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function ranged(req, res) {
  const range = req.headers.get('range');
  if (!range) return res;
  const buf = await res.arrayBuffer(), m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const s = m[1] ? +m[1] : 0, en = m[2] ? Math.min(+m[2], buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(s, en + 1), { status: 206, headers: { 'Content-Type': req.url.endsWith('.mp4') ? 'video/mp4' : 'audio/mpeg', 'Content-Range': `bytes ${s}-${en}/${buf.byteLength}`, 'Content-Length': String(en - s + 1), 'Accept-Ranges': 'bytes' } });
}
// Narration and films keep the same file name when they are rebuilt, so a saved copy is checked against the
// server, once per worker run, and replaced for next time if it has changed. Offline, the saved copy stays.
// The host re-dates every file on each publish, so sizes are compared (headers only) before anything is downloaded.
const checked = new Set();
const size = r => +r.headers.get('content-length');
async function refresh(url, c, saved) {
  if (checked.has(url)) return;
  checked.add(url);
  try {
    const head = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
    if (head.status !== 200 || size(head) === saved) return;
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.status === 200) await c.put(url, res);
  } catch (e) { checked.delete(url); }
}
async function audio(e) {
  const req = e.request, url = req.url.split('#')[0].split('?')[0], c = await caches.open(AUD);
  let res = await c.match(url);
  if (res) e.waitUntil(refresh(url, c, size(res)));
  else {
    res = await fetch(url);
    // A full store must not stop the file from playing.
    if (res.ok) { try { await c.put(url, res.clone()); checked.add(url); } catch (err) { } }
  }
  return ranged(req, res);
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/a\/[eh]\//.test(u.pathname) || /\/f\/[^/]+\.mp4$/.test(u.pathname)) { e.respondWith(audio(e)); return; }
  // The readers for Build a map never change under the same name; the page saves them in their own store.
  if (/\/mk\/[^/]+$/.test(u.pathname)) { e.respondWith(caches.open('cqb-mapkit-v1').then(c => c.match(u.href).then(r => r || fetch(req)))); return; }
  if (req.mode === 'navigate') {
    // Only a good copy of the course page replaces the offline one: not an error or login page, or another file.
    const page = /(\/|\/index\.html)$/.test(u.pathname);
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => { if (page && res.ok && !res.redirected) { const cp = res.clone(); caches.open(CORE).then(c => c.put('index.html', cp)); } return res; })
      .catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});
