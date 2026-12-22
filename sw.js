// Offline support for the CQB course website. Core files are cached on install;
// narration is cached when played or when the reader saves a language for offline use.
const CORE = 'cqb-core-bbd473b34a', AUD = 'cqb-audio-v1';
const CORE_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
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
async function audio(req) {
  const url = req.url.split('#')[0].split('?')[0], c = await caches.open(AUD);
  let res = await c.match(url);
  if (!res) {
    res = await fetch(url);
    if (res.ok) await c.put(url, res.clone());
  }
  return ranged(req, res);
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/a\/[eh]\//.test(u.pathname) || /\/f\/[^/]+\.mp4$/.test(u.pathname)) { e.respondWith(audio(req)); return; }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => { const cp = res.clone(); caches.open(CORE).then(c => c.put('index.html', cp)); return res; })
      .catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});
