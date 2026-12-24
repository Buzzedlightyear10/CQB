// CQB training package player. Data comes from window.DATA and audio from window.AUDIO.
(function () {
  const DATA = window.DATA, AUDIO = window.AUDIO || {}, D = window.DIAGRAMS, K = window.DIAGRAM_K;
  const BUILT = DATA.phases.filter(p => p.full);
  const ALL = BUILT.flatMap(p => p.full.map(l => Object.assign(l, { phase: p.n }))).concat((DATA.cases || []).map(l => Object.assign(l, { phase: 'E' })));
  const groupOf = l => l.phase === 'E' ? DATA.cases : DATA.phases.find(p => p.n === l.phase).full;
  const passOf = n => Math.ceil(DATA.tests[n].length * 0.8);
  const passed = n => prog.tests && prog.tests[n] && prog.tests[n].best >= passOf(n);
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shuffle = n => { const o = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const ended = s => /[.!?:]$/.test(String(s).trim()) ? s : s + '.';

  // ---- progress (per browser) ----
  const KEY = 'cqb-progress-v1';
  let prog = { done: {}, tests: {}, last: null };
  try { prog = Object.assign(prog, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch (e) { } };

  // ---- shared animation clock: pause, slow motion, scrub ----
  const CLK = window.CQBClock = { t: 0, speed: 1, paused: false, last: 0,
    follow: null,
    tick(now) { if (this.follow && !this.paused) { const v = this.follow(); if (v != null) { this.t = v; this.last = now; return; } } if (this.last && !this.paused) this.t += Math.min(0.1, (now - this.last) / 1000) * this.speed; this.last = now; },
    reset() { this.t = 0; this.last = 0; this.follow = null; } };
  // Narration sync: map the share of narration spoken (0..1) to animation time, through the scene's anchor points.
  function warp(B, f) { if (!B || !B.length) return null; f = Math.max(0, Math.min(1, f)); for (let i = 0; i < B.length - 1; i++) { const [f0, t0] = B[i], [f1, t1] = B[i + 1]; if (f <= f1) return t0 + (t1 - t0) * ((f - f0) / Math.max(1e-6, f1 - f0)); } return B[B.length - 1][1]; }
  function unwarp(B, t) { if (!B || !B.length) return null; for (let i = 0; i < B.length - 1; i++) { const [f0, t0] = B[i], [f1, t1] = B[i + 1]; if (t <= t1) return f0 + (f1 - f0) * ((t - t0) / Math.max(1e-6, t1 - t0)); } return 1; }
  // ---- animation loop for any [data-diagram] svg on screen ----
  let raf = null, t0 = performance.now(), lastDraw = 0;
  const diagramHost = { list: [] };
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - lastDraw < 33) return;
    lastDraw = now;
    for (const h of diagramHost.list) {
      CLK.tick(now);
      const t = reduce ? (h.still || 4) : (h.clock ? CLK.t : (now - h.start) / 1000);
      h.g.innerHTML = D[h.id](t, h.spec);
    }
  }
  function mountDiagram(el, id, still, spec) {
    el.innerHTML = window.DIAGRAM_DEFS + '<g class="dyn"></g>' + window.DIAGRAM_OVERLAY;
    // Captions sit in a strip under the plan, not over it
    if (el.classList.contains('plan')) el.setAttribute('viewBox', spec && spec.caps ? '0 0 480 326' : '0 0 480 300');
    const h = { el, g: el.querySelector('g.dyn'), id, start: performance.now(), still, spec, clock: !!(spec !== undefined || el.classList.contains('scene')) };
    diagramHost.list.push(h);
    h.g.innerHTML = D[id](reduce ? (still || 4) : 0, spec);
    if (!raf) raf = requestAnimationFrame(loop);
    return h;
  }
  function clearDiagrams() { diagramHost.list = []; }

  const svg = (cls = '') => `<svg class="plan ${cls}" viewBox="0 0 480 300" role="img" aria-label="Plan-view diagram"></svg>`;
  const legend = () => `<div class="legend" aria-label="Symbol key">
      <span><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="${K.blue}"/></svg>Your team</span>
      <span><svg viewBox="0 0 20 20"><path d="M10,2 L18,10 L10,18 L2,10 Z" fill="${K.red}"/></svg>Threat</span>
      <span><svg viewBox="0 0 20 20"><rect x="4" y="4" width="12" height="12" fill="${K.green}"/></svg>Civilian or hostage</span>
      <span><svg viewBox="0 0 20 20"><path d="M10,2 L18,10 L10,18 L2,10 Z" fill="none" stroke="${K.red}" stroke-dasharray="2 2"/></svg>Not yet seen</span>
    </div>`;

  // ---- audio ----
  // One audio element for the whole app, attached to the page. Phones only allow sound on an element
  // that was first started by a tap, so the first tap anywhere "unlocks" it with a silent clip.
  const audio = document.createElement('audio');
  audio.preload = 'auto'; audio.setAttribute('playsinline', ''); audio.volume = 1; audio.muted = false;
  document.body.appendChild(audio);
  let rate = 1, unlocked = false;
  // Narration: 'en', 'hi' or 'off'. Remembered on this device.
  let narr = 'en'; try { narr = localStorage.getItem('cqb-narr') || 'en'; } catch (e) { }
  const HAS_HI = Object.keys(window.AUDIO || {}).some(k => k.startsWith('hi:'));
  if (narr === 'hi' && !HAS_HI) narr = 'en';
  const LANGS = DATA.langs || ['en', 'hi'];
  const HAS_EN = LANGS.includes('en');
  if (narr === 'en' && !HAS_EN) narr = HAS_HI ? 'hi' : 'off';
  const NARR_LABEL = { en: '<span class="lg">Voice: </span>English', hi: '<span class="lg">Voice: </span><span lang="hi">हिंदी</span>', off: '<span class="lg">Voice: </span>Silent' };
  // Spoken names for the voice and speed buttons: they carry the current value.
  const narrName = () => 'Voice: ' + { en: 'English', hi: 'Hindi (हिंदी)', off: 'Silent' }[narr];
  const rateName = () => `Playback speed: ${rate}×`;
  try { if (DATA.mobile || matchMedia('(pointer:coarse)').matches) document.documentElement.classList.add('m'); } catch (e) { }
  function nextNarr() { const order = [HAS_EN && 'en', HAS_HI && 'hi', 'off'].filter(Boolean); narr = order[(order.indexOf(narr) + 1) % order.length]; try { localStorage.setItem('cqb-narr', narr); } catch (e) { } return narr; }
  const RATES = [0.75, 1, 1.25, 1.5];
  const blobs = {};
  function toBlobURL(dataURI) {
    try {
      const b = atob(dataURI.split(',')[1]); const u = new Uint8Array(b.length);
      for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      return URL.createObjectURL(new Blob([u], { type: 'audio/mpeg' }));
    } catch (e) { return dataURI; }
  }
  function clipFor(key) {
    if (!AUDIO[key]) return null;
    if (!blobs[key]) {
      const v = AUDIO[key];
      if (v.startsWith('el:')) { const el = document.getElementById(v.slice(3)); if (!el) return null; blobs[key] = toBlobURL('data:audio/mpeg;base64,' + el.textContent.trim()); }
      else blobs[key] = v.startsWith('data:') ? toBlobURL(v) : v;
    }
    return blobs[key];
  }
  function unlock() {
    if (unlocked) return;
    if (!audio.paused && audio.dataset.k && audio.dataset.k !== 'silent') { unlocked = true; return; }
    unlocked = true;
    try {
      audio.src = clipFor('silent') || ''; audio.dataset.k = 'silent';
      const p = audio.play(); if (p && p.catch) p.catch(err => { if (err && err.name === 'NotAllowedError') unlocked = false; });
    } catch (e) { unlocked = false; }
    try { if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) { }
  }
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { capture: true }));
  // Fallback: the device's own voice reads the narration if the recorded clip cannot play.
  // Hindi needs a Hindi voice on the device itself: online voices fail with no signal.
  function deviceVoiceFor(lang) {
    try { return speechSynthesis.getVoices().find(v => v.localService && v.lang.toLowerCase().startsWith(lang)) || null; } catch (e) { return null; }
  }
  try { if (window.speechSynthesis) speechSynthesis.getVoices(); } catch (e) { }
  function speak(text, onend, lang = 'en') {
    if (!window.speechSynthesis) return false;
    const v = deviceVoiceFor(lang === 'hi' ? 'hi' : 'en-gb') || deviceVoiceFor(lang);
    if (lang === 'hi' && !v) return false;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.rate = rate; u.lang = lang === 'hi' ? 'hi-IN' : 'en-GB'; if (v) u.voice = v;
      u.onend = onend; speechSynthesis.speak(u); return true;
    } catch (e) { return false; }
  }
  // A message the user closed stays closed for this visit, though every scene would raise it again.
  const shut = new Set(); try { JSON.parse(sessionStorage.getItem('cqb-shut') || '[]').forEach(m => shut.add(m)); } catch (e) { }
  function notice(msg) {
    let n = document.getElementById('snd'); if (!n) { n = document.createElement('div'); n.id = 'snd'; n.setAttribute('role', 'status'); n.innerHTML = '<span></span><button type="button" class="x" aria-label="Close this message">\u00d7</button>'; document.body.appendChild(n);
      n.lastChild.onclick = () => { const m = n.firstChild.textContent; shut.add(m); try { sessionStorage.setItem('cqb-shut', JSON.stringify([...shut])); } catch (e) { } notice(''); }; }
    if (msg && shut.has(msg)) msg = '';
    // In a lesson on a phone the message docks above the controls, and the page leaves room for it.
    const dock = !!msg && !!$('.player', app); n.classList.toggle('dock', dock); if (dock) n.style.setProperty('--deck', $('.controls', app).offsetHeight + 'px'); document.body.classList.toggle('noticed', dock);
    n.firstChild.textContent = msg; n.hidden = !msg;
  }
  // Tell screen readers something that is only shown, without moving focus.
  const say = msg => { const s = document.getElementById('say'); if (s) s.textContent = msg; };
  // Focus a title or heading so reading carries on from there.
  const land = (el, scroll) => { el.tabIndex = -1; el.focus({ preventScroll: !scroll }); };
  // Skip link: past the page's header to what the page is for. A plain "#main" link would be taken for a route.
  const skip = document.querySelector('.skip');
  if (skip) skip.onclick = e => { e.preventDefault(); const el = ['.sh', '.pick h2', '.testv h2', '.result', '.annexv .sub', '.kit .sub', '.mb .sub', '.mb-tools'].map(s => $(s, app)).find(Boolean); if (el) land(el, true); };

  // ---- router ----
  const SITE = document.title;
  let routed = false;
  // Name the page after the view and, except on first load, move focus to its title so screen reader and keyboard users land there.
  function route() {
    openView();
    const h = $('.ptitle, .kit h1', app);
    document.title = h ? `${h.textContent.trim()}, CQB Training` : SITE;
    const to = h || $('.mm h1', app);
    // Checked after the view is drawn on purpose: a view that has placed focus itself (a test question) keeps it.
    if (routed && to && !app.contains(document.activeElement)) land(to);
    routed = true;
  }
  function openView() {
    if (app.dataset.view === 'home') homeY = window.scrollY;
    app.dataset.view = ''; document.body.classList.remove('home', 'focus'); closeFind(true); menu(false); if (window.Scroll) window.Scroll.stop();
    app.dataset.ok = '1';
    if (window.MapUI) window.MapUI.close();
    stopAudio(); clearDiagrams(); stop3D(); notice(''); say(''); if (skip) skip.inert = false;
    document.body.classList.remove('figmax'); try { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); } catch (e) { }
    const h = location.hash.replace(/^#\/?/, '');
    const [a, b] = h.split('/');
    window.scrollTo(0, 0);
    // The bar at the top stays on every page except a lesson or a test, where nothing should pull you away.
    document.body.classList.toggle('focus', a === 'lesson' || a === 'test');
    const at = a === 'map' ? 'map' : a === 'kit' ? 'kit' : a === 'ref' || a === 'annex' || a === 'grade' ? 'ref' : 'home';
    document.querySelectorAll('#nav a').forEach(x => x.dataset.n === at ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
    backdrop(a === 'test' ? b || '1' : a === 'kit' ? 9 : a === 'ref' ? 5 : a === 'grade' || a === 'annex' ? 'E' : a === 'map' && !b ? 1 : null);
    count();
    if (a === 'lesson' && b) return lessonView(b);
    if (a === 'test') return testView(b || '1');
    if (a === 'annex' && b) return annexView(b);
    if (a === 'kit') return kitView();
    if (a === 'ref') return refView();
    if (a === 'grade') return gradeView();
    if (a === 'map' && window.MapUI) return window.MapUI.view(app, b);
    return homeView();
  }
  window.addEventListener('hashchange', route);

  // ---- pictures ----
  // One for each phase, plus E for the case studies. t = the small one on the phase strip.
  const PICS = DATA.pics || {}, pic = (n, small) => PICS[(small ? 't' : '') + String(n).toLowerCase()] || '';
  const pgbg = document.getElementById('pgbg');
  // The picture behind a page. It fades from one page to the next.
  function backdrop(n) {
    const old = pgbg.lastElementChild, src = n === null ? '' : pic(n);
    if (old && old.dataset.s === src) return;
    if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), 420); }
    if (!src) return;
    const i = document.createElement('i'); i.dataset.s = src; i.style.backgroundImage = `url(${src})`; if (String(n) === '10') i.className = 'tall'; pgbg.append(i); void i.offsetWidth; i.classList.add('on');
  }

  // ---- the guide: once, for someone who has not used the app before (guide.js) ----
  const GUIDED = 'cqb-guide-v1';
  function guide(again) {
    audio.pause(); homeY = 0;
    window.Guide.start({ again,
      hold: on => { app.inert = bar.inert = on; const s = document.querySelector('.skip'); if (s) s.inert = on; },
      done: stay => { try { localStorage.setItem(GUIDED, '1'); } catch (e) { } homeY = 0; if (stay) return; if ((location.hash || '#/') !== '#/') location.hash = '#/'; else { window.scrollTo(0, 0); const h = $('.mm h1', app); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } } } });
  }
  function firstTime() {
    let seen = true; try { seen = !!localStorage.getItem(GUIDED); } catch (e) { } // storage blocked: it could never be remembered, so do not start it
    if (seen || window.Guide.on || app.dataset.view !== 'home' || !document.getElementById('cover').hidden || prog.last || Object.keys(prog.done).length || Object.keys(prog.tests || {}).length) return;
    guide();
  }

  // ---- the bar: pages, lessons done, search, and a menu on phones ----
  const bar = document.getElementById('bar'), mn = document.getElementById('mn');
  const count = () => { const n = ALL.filter(l => prog.done[l.id]).length; document.getElementById('tot').innerHTML = `<b>${n}</b> of ${ALL.length} lessons`; };
  function menu(on) {
    if (on === document.body.classList.contains('menu')) return;
    document.body.classList.toggle('menu', on); mn.setAttribute('aria-expanded', on); mn.textContent = on ? 'Close' : 'Menu'; app.inert = on;
    if (on) $('#nav a').focus();
  }
  mn.onclick = () => menu(!document.body.classList.contains('menu'));
  bar.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; menu(false); if (a.getAttribute('href') === (location.hash || '#/')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('menu')) { menu(false); mn.focus(); } });
  matchMedia('(min-width:861px) and (min-height:521px)').addEventListener('change', e => { if (e.matches) menu(false); });
  document.getElementById('find').onclick = () => openFind();
  const past = () => document.body.classList.toggle('scrolled', scrollY > innerHeight * 0.4); addEventListener('scroll', past, { passive: true }); past();
  (function cover() {
    const cv = document.getElementById('cover'); if (!cv) return;
    let seen = false; try { seen = sessionStorage.getItem('cqb-cover') === '1'; } catch (e) { }
    if (seen || location.hash.replace(/^#\/?/, '')) return;
    cv.hidden = false; const go = cv.querySelector('.go'); setTimeout(() => go.focus(), 50);
    app.inert = bar.inert = true; // nothing behind the cover can be reached until it is opened
    const close = () => { app.inert = bar.inert = false; try { sessionStorage.setItem('cqb-cover', '1'); } catch (e) { } setTimeout(firstTime, 480); cv.classList.add('out'); setTimeout(() => { cv.hidden = true; }, 470); };
    go.onclick = close; cv.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  })();
  function stop3D() { try { window.CQB3D && window.CQB3D.unmount(); } catch (e) { } }
  // Stopping or replacing narration also cancels whatever was waiting on it: the pause before the next scene,
  // the result of play() and the device voice's "finished" event. `run` tells a late callback it is out of date.
  function stopAudio() { run++; clearTimeout(advanceT); try { audio.pause(); } catch (e) { } audio.onended = null; audio.ontimeupdate = null; audio.onerror = null; try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { } if (timer) { clearInterval(timer); timer = null; } }

  // ---- offline saving (website version) ----
  const AUD_CACHE = 'cqb-audio-v1';
  function filmURLs() { const out = []; for (const p of DATA.phases) for (const l of (p.full || [])) for (const s of l.scenes) if (s.film) out.push(new URL(s.film, location.href).href); for (const l of (DATA.cases || [])) for (const s of l.scenes) if (s.film) out.push(new URL(s.film, location.href).href); return out; }
  function audioURLs(lang) { return Object.entries(AUDIO).filter(([k, v]) => typeof v === 'string' && v.startsWith('a/') && lang.includes(k.startsWith('hi:') ? 'h' : 'e')).map(([, v]) => new URL(v, location.href).href); }
  // true or false for a website narration file; null where saving does not apply.
  async function isSaved(path) { if (!DATA.web || !String(path).startsWith('a/')) return null; try { return !!(await (await caches.open(AUD_CACHE)).match(new URL(path, location.href).href)); } catch (e) { return null; } }
  // What is saved, part by part: English, Hindi and films.
  async function savedParts() {
    const have = new Set((await (await caches.open(AUD_CACHE)).keys()).map(r => r.url));
    return [HAS_EN && ['English', audioURLs('e')], HAS_HI && ['Hindi', audioURLs('h')], DATA.filmMB && ['Films', filmURLs()]].filter(Boolean)
      .map(([name, urls]) => ({ name, total: urls.length, n: urls.filter(u => have.has(u)).length }));
  }
  async function offlinePanel() {
    const bar = $('#offbar'), txt = $('#offtxt'); if (!bar) return;
    if (!('caches' in window) || !('serviceWorker' in navigator)) { txt.textContent = 'This browser cannot save the course for offline use.'; return; }
    const show = async () => {
      let parts; try { parts = await savedParts(); } catch (e) { txt.textContent = 'Saving is not available here.'; return; }
      const sum = k => parts.reduce((t, p) => t + p[k], 0);
      bar.style.width = (sum('n') / sum('total') * 100) + '%';
      txt.textContent = parts.every(p => p.n === p.total) ? 'Everything is saved on this device.'
        : parts.map(p => `${p.name}: ${p.n === p.total ? 'saved' : p.n ? `${p.n} of ${p.total} saved` : 'not saved'}`).join('. ') + '.';
    };
    show();
    app.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
      app.querySelectorAll('[data-save]').forEach(x => x.disabled = true);
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { }
      const urls = b.dataset.save === 'f' ? filmURLs() : audioURLs(b.dataset.save), c = await caches.open(AUD_CACHE); let done = 0, failed = 0;
      const todo = []; for (const u of urls) { if (await c.match(u)) done++; else todo.push(u); }
      let quarter = -1; // spoken at each quarter, not for every file
      const step = () => { bar.style.width = (done / urls.length * 100) + '%'; txt.textContent = `Saving: ${done} of ${urls.length}`; const q = Math.floor(4 * done / urls.length); if (q > quarter && q < 4) say(txt.textContent); quarter = Math.max(q, quarter); };
      step();
      const worker = async () => { while (todo.length) { const u = todo.shift(); try { const r = await fetch(u, { cache: 'no-store' }); if (r.ok) { await c.put(u, r); done++; } else failed++; } catch (e) { failed++; } step(); } };
      await Promise.all([worker(), worker(), worker(), worker()]);
      if (failed) txt.textContent = `${failed} files could not be saved. Check the connection and tap again.`; else await show();
      say(txt.textContent);
      app.querySelectorAll('[data-save]').forEach(x => x.disabled = false);
    });
  }
  if (DATA.web && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { const had = !!navigator.serviceWorker.controller; let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => { }); });
      // Build a map reads measurements off drawings with a text reader (~8 MB in mk/). Save it in the background while online,
      // so the map builder can read sizes later with no connection, even if the map page was never opened online.
      // Skipped when the device asks to save data; the map page still saves it on first use.
      const save = navigator.connection && navigator.connection.saveData;
      if (!save && navigator.onLine && window.MapKit) setTimeout(() => (window.requestIdleCallback || (f => f()))(() => window.MapKit.keep()), 15000); });
  }

  // ---- mission checklist builder ----
  // ---- Annex H: intelligence grading tool (NATO Admiralty Code plus currency, completeness and relevance) ----
  function gradeView() {
    const G = DATA.grade; if (!G) { location.hash = '#/'; return; }
    let st; try { st = JSON.parse(localStorage.getItem('cqb-grade-v1') || 'null'); } catch (e) { }
    if (!st) st = {};
    const lvl = () => { const out = G.params.map(p => { const o = p.opts.find(x => x[0] === st[p.id]); return o ? { p, o, l: o[2] } : null; }); return out; };
    function result() {
      const R = lvl(), done = R.every(Boolean);
      const worst = done ? Math.max(...R.map(r => r.l)) : 0, L = done ? G.levels[worst - 1] : null;
      const limits = done ? R.filter(r => r.l === worst).map(r => r.p.name) : [];
      const code = (st.rel || '?') + (st.cred || '?');
      return { cls: 'gres' + (done ? ' lv' + worst : ''), html: done ? `<p class="gcode">Grade <b>${esc(code)}</b></p><h2>${esc(L.name)}</h2><p>${esc(L.what)}</p>
            <p class="glim"><b>Limited by:</b> ${esc(limits.join(', '))}. Improve ${limits.length > 1 ? 'these' : 'this'} first to raise your awareness.</p>
            <h3>Planning</h3><ul>${L.plan.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
            <h3>Execution</h3><ul>${L.exec.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
            : `<p>Answer all ${G.params.length} questions to see the grade, the level of situational awareness and what it means for the operation.</p>` };
    }
    // Choices change the page in place: redrawing it would lose keyboard focus and silence the live region.
    function update() {
      app.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', st[b.dataset.g] === b.dataset.v));
      const r = result(), out = $('.gres', app); out.className = r.cls; out.innerHTML = r.html;
    }
    function render() {
      const r = result();
      app.innerHTML = `<div class="kit grade">
        <a class="back" href="#/ref">Reference</a>
        <h1>Intelligence grading</h1>
        <p class="sub">${esc(G.intro)}</p>
        ${G.params.map(p => `<fieldset class="kf"><legend>${esc(p.name)} <span class="kmulti">${esc(p.q)}</span></legend><div class="chips">${p.opts.map(o => `<button type="button" class="chip" data-g="${p.id}" data-v="${o[0]}" aria-pressed="${st[p.id] === o[0]}"><b>${esc(o[0].length <= 1 ? o[0] : '')}</b> ${esc(o[1])}</button>`).join('')}</div></fieldset>`).join('')}
        <section class="${r.cls}" aria-live="polite">${r.html}</section>
        <p class="sub">${esc(G.note)}</p>
        <div class="row"><button class="btn small" id="greset">Start again</button></div>
      </div>`;
      app.querySelectorAll('.chip').forEach(b => b.onclick = () => { st[b.dataset.g] = b.dataset.v; try { localStorage.setItem('cqb-grade-v1', JSON.stringify(st)); } catch (e) { } update(); });
      $('#greset').onclick = e => {
        const b = e.currentTarget, rest = () => { clearTimeout(b.armT); delete b.dataset.arm; b.textContent = 'Start again'; };
        if (b.dataset.arm) { rest(); st = {}; try { localStorage.removeItem('cqb-grade-v1'); } catch (er) { } update(); }
        else { b.dataset.arm = '1'; b.textContent = 'Tap again to clear'; b.armT = setTimeout(rest, 3000); }
      };
    }
    render();
  }
  function kitView() {
    const K = DATA.kit; if (!K) { location.hash = '#/'; return; }
    let st; try { st = JSON.parse(localStorage.getItem('cqb-kit-v1') || 'null'); } catch (e) { }
    if (!st) st = { sel: JSON.parse(JSON.stringify(K.defaults)), ticks: {}, built: false };
    const saveK = () => { try { localStorage.setItem('cqb-kit-v1', JSON.stringify(st)); } catch (e) { } };
    const has = (g, v) => Array.isArray(st.sel[g]) ? st.sel[g].includes(v) : st.sel[g] === v || (g === 'time' && st.sel.time === 'both' && (v === 'night' || v === 'day'));
    const ok = cond => cond.split('|').some(alt => alt.split('&').every(t => { if (t === 'all') return true; const [g, v] = t.split(':'); return has(g, v); }));
    const idOf = (s, t) => { let h = 0; for (const c of s + '/' + t) h = (h * 31 + c.charCodeAt(0)) | 0; return 'k' + (h >>> 0).toString(36); };
    function form() {
      return K.choices.map(c => `<fieldset class="kf"><legend>${esc(c.label)}${c.multi ? ' <span class="kmulti">pick any</span>' : ''}</legend><div class="chips">${c.opts.map(([v, l]) => {
        const on = Array.isArray(st.sel[c.id]) ? st.sel[c.id].includes(v) : st.sel[c.id] === v;
        return `<button type="button" class="chip" data-g="${c.id}" data-v="${v}" aria-pressed="${on}">${esc(l)}</button>`; }).join('')}</div></fieldset>`).join('');
    }
    function summary() {
      return K.choices.map(c => { const v = st.sel[c.id]; const names = (Array.isArray(v) ? v : [v]).map(x => (c.opts.find(o => o[0] === x) || [, ''])[1]).filter(Boolean); return names.length ? `<span><b>${esc(c.label)}:</b> ${esc(names.join(', '))}</span>` : ''; }).join('');
    }
    function list() {
      let total = 0, done = 0;
      const secs = K.sections.map(s => {
        const items = s.items.filter(it => ok(it[1])); if (!items.length) return '';
        const lis = items.map(it => { const id = idOf(s.h, it[0]); total++; if (st.ticks[id]) done++; return `<li><label><input type="checkbox" data-id="${id}" ${st.ticks[id] ? 'checked' : ''}><span>${esc(it[0])}</span></label></li>`; }).join('');
        return `<section class="ksec"><h3>${esc(s.h)} <span class="kcount">${items.length}</span></h3><ul class="klist">${lis}</ul></section>`;
      }).join('');
      return { html: secs, total, done };
    }
    function render() {
      const L = list();
      app.innerHTML = `<div class="kit">
        <h1>Mission checklist</h1>
        <p class="sub">${esc(K.intro)}</p>
        <div class="kform" ${st.built ? 'hidden' : ''}>${form()}<div class="row"><button class="btn primary" id="kbuild">Build my checklist</button></div></div>
        <div class="kout" ${st.built ? '' : 'hidden'}>
          <div class="ksum">${summary()}</div>
          <div class="kbar"><div class="kprog"><div style="width:${L.total ? (L.done / L.total * 100) : 0}%"></div></div><span id="kpc">${L.done} of ${L.total} ticked</span></div>
          <div class="row noprint"><button class="btn" id="kedit">Change choices</button><button class="btn" id="kclear">Clear ticks</button><button class="btn" id="kprint">Print</button></div>
          ${L.html}
          <p class="fine">General list from open sources. Quantities and items follow your unit's scales and standard procedures.</p>
        </div></div>`;
      app.querySelectorAll('.chip').forEach(b => b.onclick = () => {
        const g = b.dataset.g, v = b.dataset.v, c = K.choices.find(x => x.id === g);
        if (c.multi) { const arr = st.sel[g] || []; st.sel[g] = arr.includes(v) ? arr.filter(x => x !== v) : arr.concat(v); b.setAttribute('aria-pressed', st.sel[g].includes(v)); }
        else { st.sel[g] = v; b.parentNode.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b)); }
        saveK();
      });
      const kb = $('#kbuild'); if (kb) kb.onclick = () => { st.built = true; saveK(); render(); window.scrollTo(0, 0); };
      const ke = $('#kedit'); if (ke) ke.onclick = () => { st.built = false; saveK(); render(); };
      const kc = $('#kclear'); if (kc) kc.onclick = () => { if (kc.dataset.arm) { st.ticks = {}; saveK(); render(); } else { kc.dataset.arm = '1'; kc.textContent = 'Tap again to clear'; setTimeout(() => { if (document.body.contains(kc)) { delete kc.dataset.arm; kc.textContent = 'Clear ticks'; } }, 3000); } };
      const kp = $('#kprint'); if (kp) kp.onclick = () => { try { window.print(); } catch (e) { } };
      app.querySelectorAll('.klist input').forEach(cb => cb.onchange = () => {
        if (cb.checked) st.ticks[cb.dataset.id] = 1; else delete st.ticks[cb.dataset.id]; saveK();
        const all = app.querySelectorAll('.klist input'), n = [...all].filter(x => x.checked).length;
        $('#kpc').textContent = `${n} of ${all.length} ticked`; $('.kprog div').style.width = (n / all.length * 100) + '%';
      });
    }
    render();
  }

  // ---- challenge coin ----
  // Struck when a phase's gate test is passed. Real edges: a stack of discs between two faces.
  const coin3 = g => { const t = prog.tests && prog.tests[g.n], Q = DATA.tests[g.n]; return `<span class="c3">${[-4, -3, -2, -1, 0, 1, 2, 3, 4].map(z => `<i class="ce" style="--z:${z}"></i>`).join('')}<span class="cb"><span>${t ? `${Math.min(t.best, Q.length)} of ${Q.length}` : ''}</span></span><span class="cf"><span>${g.n}</span></span></span>`; };

  // A light tap in the hand on phones that can do it.
  if (!reduce && navigator.vibrate) document.addEventListener('click', e => { if (document.documentElement.classList.contains('m') && e.target.closest('button,.btn,.lr')) try { navigator.vibrate(8); } catch (er) { } });

  // ---- home ----
  const CASES = DATA.cases || [];
  // What the menu lists: every phase, then the case studies.
  const GROUPS = DATA.phases.concat(CASES.length ? [{ n: 'E', name: 'Case studies', full: CASES, aim: 'Operations from the 21st century, each a short narrated briefing: the situation, what happened and the lessons for your training.' }] : []);
  // The menu remembers where you were: the phase, the search and filter, and how far down the page.
  const ix = { phase: null, q: '', f: 'all' };
  let homeY = 0;
  try { ix.phase = sessionStorage.getItem('cqb-phase'); } catch (e) { }
  const setPhase = n => { ix.phase = String(n); try { sessionStorage.setItem('cqb-phase', ix.phase); } catch (e) { } };
  const numOf = l => l.phase === 'E' ? l.id : (l.num || l.id);
  const doneIn = g => (g.full || []).filter(l => prog.done[l.id]).length;
  const groupName = g => g.n === 'E' ? 'Case studies' : `Phase ${g.n}`;
  const has3D = l => !!window.CQB3D && l.scenes.some(s => window.CQB3D.has3D(s));
  // The lesson last opened if it is unfinished, otherwise the first one not done.
  const nextUp = () => { const last = ALL.find(l => l.id === prog.last); return last && !prog.done[last.id] ? last : ALL.find(l => !prog.done[l.id]) || ALL[0]; };
  const FILTERS = [['all', 'All'], ['todo', 'To do'], ['done', 'Done'], ['3d', '3D']];
  const passes = l => ix.f === 'todo' ? !prog.done[l.id] : ix.f === 'done' ? !!prog.done[l.id] : ix.f === '3d' ? has3D(l) : true;
  const searching = () => !!ix.q.trim() || ix.f !== 'all';
  const terms = () => ix.q.toLowerCase().split(/\s+/).filter(Boolean);
  const mark = (text, words) => !words.length ? esc(text || '') : String(text || '').split(new RegExp('(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi')).map((p, i) => i % 2 ? `<mark>${esc(p)}</mark>` : esc(p)).join('');
  // Every word must appear in the number, title, aim, phase name or a scene. `hit` names the scene when it is only there.
  function match(l, g, words) {
    const head = `${numOf(l)} ${l.title} ${l.aim || ''} ${g.name}`.toLowerCase();
    if (words.every(w => head.includes(w))) return { hit: null };
    const scenes = l.scenes.map(s => [s.h, `${s.h} ${(s.p || []).join(' ')}`.toLowerCase()]);
    if (!words.every(w => head.includes(w) || scenes.some(s => s[1].includes(w)))) return null;
    const rest = words.filter(w => !head.includes(w));
    return { hit: (scenes.find(s => rest.some(w => s[1].includes(w))) || [''])[0] };
  }

  const TICK = '<svg class="ok" viewBox="0 0 20 20" role="img" aria-label="Done"><path d="M3 10.5l4.5 4.5L17 5"/></svg>';
  // One lesson in a list. `tag` is what the row offers (Start, Resume); `hit` names the scene a search word was found in.
  const lessonRow = (l, tag, hit, words = []) => { const done = !!prog.done[l.id]; return `<li><a class="lr${tag ? ' now' : done ? ' done' : ''}" href="#/lesson/${l.id}"><span class="no">${numOf(l)}</span><span class="tt">${mark(l.title, words)}${hit ? `<small>In the scene: ${mark(hit, words)}</small>` : ''}</span><span class="rt${l.when && !tag && !done ? ' when' : ''}">${tag || (done ? TICK : l.when ? esc(l.when) : '')}</span></a></li>`; };
  const SHORT = { 0: 'Weapons', 1: 'Foundations', 2: 'Pairs and teams', 3: 'Buildings', 4: 'Streets', 5: 'Cities', 6: 'Underground', 7: 'Special ops', 8: 'Specialists', 9: 'The mission', 10: 'Full operator', 11: 'Validation', E: 'Case studies' };

  // ---- search: a full screen over whatever page you are on ----
  let findBox = null, findFrom = null;
  function openFind() {
    if (findBox) return;
    menu(false); findFrom = document.activeElement;
    findBox = document.createElement('div'); findBox.className = 'find'; findBox.setAttribute('role', 'dialog'); findBox.setAttribute('aria-modal', 'true'); findBox.setAttribute('aria-label', 'Search lessons');
    findBox.innerHTML = `<div class="find-in"><div class="find-top"><input type="search" id="q" placeholder="Search lessons" aria-label="Search lessons and scenes" autocomplete="off" enterkeyhint="search" value="${esc(ix.q)}"><button type="button" class="find-x">Close</button></div>
      <div class="tabs" role="group" aria-label="Show">${FILTERS.map(([v, t]) => `<button type="button" data-f="${v}">${t}</button>`).join('')}</div><div class="find-out"></div></div>`;
    document.body.append(findBox); app.inert = bar.inert = true; document.body.classList.add('finding');
    const input = $('#q', findBox), out = $('.find-out', findBox); let sayT = 0;
    const draw = () => {
      const words = terms(); findBox.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === ix.f)); clearTimeout(sayT);
      if (!searching()) { out.innerHTML = '<p class="none-found">Type a word such as “stairs”, “drone” or “tourniquet”.</p>'; return; }
      const found = GROUPS.filter(g => g.full).map(g => ({ g, rows: g.full.filter(passes).map(l => { const m = match(l, g, words); return m && { l, hit: m.hit }; }).filter(Boolean) })).filter(f => f.rows.length);
      const n = found.reduce((a, f) => a + f.rows.length, 0), said = n ? `${n} ${n === 1 ? 'lesson' : 'lessons'}` : 'Nothing matches.';
      out.innerHTML = `<p class="none-found">${said}${n ? '' : ix.f === 'done' ? ' Finished lessons appear here.' : ' Try a shorter word, or show all lessons.'}</p>` + found.map(f => `<h2>${esc(f.g.name)}</h2><ol class="ls">${f.rows.map(r => lessonRow(r.l, '', r.hit, words)).join('')}</ol>`).join('');
      // Announced once typing pauses, not on every key.
      sayT = setTimeout(() => say(said), 600);
    };
    input.oninput = () => { ix.q = input.value; draw(); findBox.scrollTop = 0; };
    findBox.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { ix.f = b.dataset.f; draw(); });
    $('.find-x', findBox).onclick = () => closeFind();
    findBox.addEventListener('keydown', e => {
      const all = [...out.querySelectorAll('.lr')], k = all.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
      else if (e.key === 'Enter' && e.target === input && all[0] && searching()) all[0].click();
      else if (e.key === 'ArrowDown' && all[k + 1]) { e.preventDefault(); all[k + 1].focus(); }
      else if (e.key === 'ArrowUp' && k >= 0) { e.preventDefault(); (all[k - 1] || input).focus(); }
    });
    // a result for the page already open would not change the address, so close here too
    out.addEventListener('click', e => { if (e.target.closest('a')) closeFind(true); });
    draw(); input.focus(); input.select();
  }
  function closeFind(quiet) {
    if (!findBox) return;
    findBox.remove(); findBox = null; app.inert = bar.inert = false; document.body.classList.remove('finding');
    if (!quiet && findFrom && findFrom.isConnected) findFrom.focus({ preventScroll: true });
  }

  // ---- the main menu: a picture for each phase, its lessons, and the strip of phases ----
  function mainMenu(mm) {
    const pick = $('.pick', mm), strip = $('.tiles', mm), bgs = $('.bgs', mm), tiles = [...strip.children];
    const at = () => GROUPS.findIndex(g => String(g.n) === ix.phase);
    if (at() < 0) setPhase(nextUp().phase);
    const layer = i => { const el = bgs.children[i]; if (el && !el.style.backgroundImage) el.style.backgroundImage = `url(${pic(GROUPS[i].n)})`; return el; };
    const lessons = g => {
      const last = g.full.find(l => l.id === prog.last && !prog.done[l.id]), next = last || g.full.find(l => !prog.done[l.id]), begun = g.full.some(l => prog.done[l.id] || l.id === prog.last);
      const Q = g.n !== 'E' && DATA.tests[g.n], t = Q && prog.tests && prog.tests[g.n], won = Q && passed(g.n), V = (DATA.videos && DATA.videos.phase && DATA.videos.phase[g.n]) || [];
      return g.full.map(l => lessonRow(l, l === next ? (begun ? 'Resume' : 'Start') : '')).join('') +
        (Q ? `<li class="gate"><a class="lr${won ? ' done' : !next ? ' now' : ''}" href="#/test/${g.n}"><span class="no"></span><span class="tt">Gate test<small>${esc(g.gate)}</small></span><span class="rt">${won ? TICK : t ? `Best ${t.best} of ${Q.length}` : `${Q.length} questions`}</span></a></li>` : '') +
        (V.length ? `<li class="vli">${vidList(V, 'Reference videos')}</li>` : '');
    };
    function choose(n, how) {
      const i = (n + GROUPS.length) % GROUPS.length, g = GROUPS[i], was = pick.dataset.i; if (was === String(i) && how !== 'first') return;
      setPhase(g.n); pick.dataset.i = i; layer(i); [...bgs.children].forEach((e, k) => e.classList.toggle('on', k === i));
      pick.innerHTML = `<h2 id="pickh">${esc(g.name.split(':')[0])}</h2><p class="aim">${esc(g.aim)}</p><ol class="ls">${lessons(g)}</ol>`;
      if (!reduce && how !== 'first') { pick.classList.remove('l', 'r'); void pick.offsetWidth; pick.classList.add(how === 'back' || (how !== 'on' && i < +was) ? 'l' : 'r'); }
      tiles.forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; });
      const ls = $('.ls', pick), now = $('.lr.now', pick); if (now && now.offsetTop + now.offsetHeight > ls.clientHeight * 0.8) ls.scrollTop = now.parentNode.offsetTop - ls.clientHeight * 0.3;
      centre(how === 'first'); if (how === 'focus') tiles[i].focus({ preventScroll: true }); if (how && how !== 'first') say(`${g.name}, ${doneIn(g)} of ${g.full.length} lessons done`);
    }
    // keep the chosen tile in the middle of the strip on a phone; the tile itself is still growing, so aim for its end size
    const centre = quick => { const b = tiles[at()]; if (strip.scrollWidth > strip.clientWidth + 2) strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: quick || reduce ? 'auto' : 'smooth' }); };
    strip.addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(tiles.indexOf(b), 'click'); });
    strip.addEventListener('transitionend', e => { if (e.propertyName.startsWith('flex')) centre(); });
    // have the next picture ready before it is asked for
    const warm = i => { const g = GROUPS[(i + GROUPS.length) % GROUPS.length]; new Image().src = pic(g.n); };
    strip.addEventListener('pointerover', e => { const b = e.target.closest('button'); if (b) warm(tiles.indexOf(b)); });
    mm.keys = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; const el = document.activeElement, side = { ArrowRight: 1, ArrowLeft: -1 }[e.key], up = { ArrowDown: 1, ArrowUp: -1 }[e.key], rows = [...pick.querySelectorAll('.lr')], k = rows.indexOf(el);
      if (side && scrollY < 80) { e.preventDefault(); choose(at() + side, strip.contains(el) ? 'focus' : side < 0 ? 'back' : 'on'); warm(at() + side); }
      else if (up && k >= 0 && rows[k + up]) { e.preventDefault(); rows[k + up].focus(); }
      else if (e.key === 'Enter' && scrollY < 80 && (el === document.body || el.tagName === 'H1') && $('.lr.now', pick)) $('.lr.now', pick).click();
    };
    // swipe the page sideways to change phase
    let sx = null, sy = 0;
    mm.addEventListener('touchstart', e => { sx = e.touches.length === 1 && !e.target.closest('.tiles') ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
    mm.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) choose(at() + (dx < 0 ? 1 : -1), dx < 0 ? 'on' : 'back'); }, { passive: true });
    // the picture shifts a little with the mouse, as if there were depth behind the menu
    if (finePointer) mm.addEventListener('pointermove', e => { bgs.style.setProperty('--px', (0.5 - e.clientX / innerWidth) * 26 + 'px'); bgs.style.setProperty('--py', (0.5 - e.clientY / innerHeight) * 16 + 'px'); }, { passive: true });
    if (window.ResizeObserver) { let w = 0; new ResizeObserver(() => { if (w !== strip.clientWidth) { w = strip.clientWidth; centre(true); } }).observe(strip); }
    choose(at(), 'first'); setTimeout(() => { warm(at() + 1); warm(at() - 1); }, 900);
    return n => { choose(GROUPS.findIndex(g => String(g.n) === String(n)), 'click'); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); };
  }
  const finePointer = !reduce && window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;

  function homeView() {
    const doneCount = ALL.filter(l => prog.done[l.id]).length, gates = BUILT.filter(p => passed(p.n)).length, nu = nextUp(), started = doneCount > 0 || !!prog.last;
    app.dataset.view = 'home'; document.body.classList.add('home');
    const entry = (DATA.phases.find(p => p.n === 2) || {}).full, sc = entry && entry[1] && entry[1].scenes[1];
    app.innerHTML = `
    <section class="mm">
      <div class="bgs" aria-hidden="true">${GROUPS.map(g => `<i${g.n === 10 ? ' class="tall"' : ''}></i>`).join('')}</div>
      <h1 class="sr">Close Quarter Battle training course</h1>
      <div class="pick" role="tabpanel" id="pick" aria-labelledby="pickh"></div>
      <div class="tiles" role="tablist" aria-label="Phases">${GROUPS.map(g => `<button type="button" role="tab" aria-controls="pick" aria-label="${g.n === 'E' ? '' : `Phase ${g.n}, `}${esc(g.name)}${g.n !== 'E' && passed(g.n) ? ', gate passed' : ''}"><i style="background-image:url(${pic(g.n, true)})"></i>${g.n !== 'E' && passed(g.n) ? TICK : ''}<span><b>${g.n}</b>${SHORT[g.n] || esc(g.name)}</span></button>`).join('')}</div>
      <p class="keys" aria-hidden="true"><span><kbd>←</kbd><kbd>→</kbd>Change phase</span><span><kbd>Enter</kbd>${started ? 'Resume' : 'Start'}</span><span><kbd>/</kbd>Search</span></p>
    </section>

    <section class="sc"><div class="sc-in"><div class="sc-v" aria-hidden="true"></div><h2 class="sr">How a drill looks</h2>
      ${['Every drill in 3D, before you walk it.', 'One and two take the deep points.', 'Three and four take the points near the door.', 'Every sector covered, no muzzle on a friend.'].map(t => `<p class="sc-t">${t}</p>`).join('')}
      <div class="rail" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div></section>

    <section class="rise"><div class="rise-in"><div><h2>Turn a drawing into a building.</h2><p>Upload a blueprint or a hand sketch of any building and walk around it in 3D. It stays on your device.</p><a class="btn primary" href="#/map">Build a map</a></div>
      <canvas role="img" aria-label="A floor plan that rises into a 3D building. Drag to turn it."></canvas></div></section>

    <section class="prog wrap">
      <div class="head"><div><h2>${doneCount} of ${ALL.length} lessons done.</h2><p class="say">${gates} of ${BUILT.length} gate tests passed.</p></div><a class="btn primary go2" href="#/lesson/${nu.id}">${started ? 'Resume' : 'Start'}<small>${numOf(nu)} ${esc(nu.title)}</small></a></div>
      <div class="cols">${BUILT.map(p => `<button type="button" data-ph="${p.n}" aria-label="${esc(p.name)}: ${doneIn(p)} of ${p.full.length} lessons done, gate test ${passed(p.n) ? 'passed' : 'not passed'}"><i class="g${passed(p.n) ? ' on' : ''}"></i>${p.full.map((l, k) => `<i class="${p.full.length - k <= doneIn(p) ? 'f' : ''}"></i>`).join('')}<span>${p.n}</span></button>`).join('')}</div>
    </section>

    <section class="learn wrap">
      <div>
        <h2>Six steps before live fire.</h2>
        <p>Every skill passes each step by day, then again at night.</p>
        <ol class="steps">${DATA.ladder.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>
      <figure class="hero-fig">${svg('hero')}<figcaption>Slicing the pie: clear the room in thin slices before you enter. The threat in the hidden area appears only when the blue wedge reaches him.</figcaption></figure>
    </section>

    <section class="two">
      <a href="#/kit"><i style="background-image:url(${pic(9)})"></i><h2>Pack for the mission.</h2><p>Pick the operation and your role. Get a full checklist, down to the smallest item.</p></a>
      <a href="#/ref"><i style="background-image:url(${pic('E')})"></i><h2>Look it up.</h2><p>Kit lists, equipment, case studies and intelligence grading.</p></a>
    </section>

    <footer class="foot wrap">
      ${DATA.web ? `<section class="offl">
        <h2>Use it offline</h2>
        <p>Save the narration you use, and the films if you want them, once while you have a connection. What you save then works with no signal. On an iPhone, add it to the Home Screen first (Share, then Add to Home Screen) so the saved files are kept. On Android, use the browser menu, then Install app.</p>
        <div class="row">${HAS_EN ? '<button class="btn" data-save="e">Save English</button>' : ''}${HAS_HI ? '<button class="btn" data-save="h">Save Hindi</button>' : ''}${HAS_EN && HAS_HI ? '<button class="btn" data-save="eh">Save both</button>' : ''}${DATA.filmMB ? `<button class="btn" data-save="f">Save films (${DATA.filmMB} MB)</button>` : ''}</div>
        <div class="kbar"><div class="kprog"><div id="offbar" style="width:0%"></div></div><span id="offtxt">Checking…</span></div>
      </section>` : ''}
      <section class="about">
        <h2>About this package</h2>
        <p>Built from open-source doctrine, published after-action studies and the case studies in the reference section. It teaches general principles used by special operations units worldwide. Where your unit's procedures differ, your unit's procedures win.</p>
        <p>Every live-fire serial runs under qualified range staff. Breaching with explosives is covered at awareness level only and is taught hands-on by qualified breachers.</p>
        <p>Progress is saved on this device only. Nothing leaves it.</p>
        <div class="row"><button class="btn" id="intro">Play the introduction</button><button class="btn" id="guide">Show the guide</button><button class="btn" id="reset">Clear my progress</button></div>
      </section>
    </footer>`;
    const go = mainMenu($('.mm', app)), said = $('.prog .say', app), rest = said.textContent;
    app.querySelectorAll('.cols button').forEach(b => {
      const p = BUILT.find(x => String(x.n) === b.dataset.ph); b.onclick = () => go(p.n);
      b.onmouseenter = b.onfocus = () => { said.textContent = `${p.name.split(':')[0]}: ${doneIn(p)} of ${p.full.length} lessons, gate test ${passed(p.n) ? 'passed' : 'not passed'}.`; }; b.onmouseleave = b.onblur = () => { said.textContent = rest; };
    });
    mountDiagram($('.hero-fig svg', app), 'hero', 3);
    if (window.Scroll) window.Scroll.home(app, { scene: sc, film: sc && sc.film, reduce, view3d: !!(sc && window.CQB3D && window.CQB3D.supported()) });
    if (DATA.web) offlinePanel();
    $('#intro').onclick = (e) => {
      const btn = e.currentTarget;
      if (!audio.paused && audio.dataset.k === 'welcome') { audio.pause(); btn.textContent = 'Play the introduction'; return; }
      const wk = narr === 'hi' && AUDIO['hi:welcome'] ? 'hi:welcome' : 'welcome';
      const c = clipFor(wk); if (!c) return;
      audio.src = c; audio.dataset.k = 'welcome'; audio.playbackRate = rate;
      const pr = audio.play(); if (pr && pr.catch) pr.catch(err => { if (err && err.name === 'AbortError') return; btn.textContent = 'Play the introduction'; notice('Sound is blocked here. Open the file in Chrome or Safari.'); });
      btn.textContent = 'Pause the introduction';
      audio.onended = () => btn.textContent = 'Play the introduction';
    };
    $('#reset').onclick = (e) => { const b = e.currentTarget; if (b.dataset.arm) { prog = { done: {}, tests: {}, last: null }; save(); route(); } else { b.dataset.arm = '1'; const old = b.textContent; b.textContent = 'Tap again to clear progress'; setTimeout(() => { if (document.body.contains(b)) { delete b.dataset.arm; b.textContent = old; } }, 3000); } };
    $('#guide').onclick = () => guide(true);
    if (homeY) window.scrollTo(0, homeY);
    setTimeout(firstTime, 0);
  }
  // "/" opens search from any page with the bar; the arrow keys work the main menu.
  document.addEventListener('keydown', e => {
    if (findBox || document.body.classList.contains('menu') || !document.getElementById('cover').hidden || (e.target.closest && e.target.closest('input,select,textarea,.mp'))) return;
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !document.body.classList.contains('focus')) { e.preventDefault(); openFind(); return; }
    const mm = app.dataset.view === 'home' && $('.mm', app); if (mm && mm.keys) mm.keys(e);
  });

  function vidList(V, title) {
    if (!V || !V.length) return '';
    return `<details class="vids"><summary>${esc(title)} <span class="vn">${V.length}</span></summary><p class="vnote">These open on YouTube and need an internet connection. They are other trainers' material: where they differ from this course or your unit's SOPs, your SOPs take priority.</p><ul>${V.map(v => `<li><a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.title)}</a><span class="vch">${esc(v.channel)}</span>${v.note ? `<span class="vwhy">${esc(v.note)}</span>` : ''}</li>`).join('')}</ul></details>`;
  }

  // ---- reference: every annex in one list ----
  function refView() {
    const href = a => a.id === 'G' ? '#/kit' : a.id === 'H' ? '#/grade' : `#/annex/${a.id}`;
    app.innerHTML = `<div class="kit refs"><h1>Reference</h1><p class="sub">Look things up between lessons: kit, equipment, people and past operations.</p>
      <ul class="ls big">${DATA.annexes.map(a => `<li><a class="lr" href="${href(a)}"><span class="no">${a.id}</span><span class="tt">${esc(a.name)}<small>${esc(a.note)}</small></span></a></li>`).join('')}</ul></div>`;
  }

  // ---- annexes ----
  function annexView(id) {
    if (id === 'E') {
      const C = DATA.cases || [];
      app.innerHTML = `<div class="annexv"><div class="ptop"><a class="back" href="#/ref">Reference</a><h1 class="ptitle">Case studies</h1></div>
        <p class="sub">Six operations from the 21st century, each told as a short narrated briefing: the situation, what happened and the lessons for your training.</p>
        <ol class="ls">${C.map(l => lessonRow(l)).join('')}</ol></div>`;
      return;
    }
    const R = DATA.refs && DATA.refs[id]; if (!R) { location.hash = '#/'; return; }
    app.innerHTML = `<div class="annexv"><div class="ptop"><a class="back" href="#/ref">Reference</a><h1 class="ptitle">Annex ${id}: ${esc(R.title)}</h1><button class="btn small" onclick="window.print()">Print</button></div>
      <p class="sub">${esc(R.intro)}</p>
      ${R.groups.map(g => `<section class="refg"><h2>${esc(g.h)}</h2>${g.note ? `<p class="sub">${esc(g.note)}</p>` : ''}<table class="reft"><tbody>${g.items.map(it => `<tr><th scope="row">${esc(it[0])}</th><td>${esc(it[1])}</td>${it[2] !== undefined ? `<td class="q">Priority ${esc(it[2])}</td>` : ''}</tr>`).join('')}</tbody></table></section>`).join('')}
    </div>`;
  }

  // ---- lesson player ----
  let timer = null, advanceT = 0, run = 0;
  function lessonView(id) {
    const lesson = ALL.find(l => l.id === id);
    if (!lesson) { location.hash = '#/'; return; }
    const L = groupOf(lesson), li = L.indexOf(lesson);
    let si = 0, playing = false, captions = true, answered = {}, explore = false;
    try { explore = sessionStorage.getItem('cqb-explore') === '1'; } catch (e) { }
    if (!window.Guide.on) { prog.last = id; save(); setPhase(lesson.phase); } // the guide only shows the page
    const nextAny = ALL[ALL.indexOf(lesson) + 1];
    // Shown at the top, or under the picture on an upright phone, where at the top it pushes the spoken line out of view.
    const exnote = (cls = '') => `<p class="exnote${cls}" ${explore ? '' : 'hidden'}>Explore mode: no questions and no auto-advance. Tap any scene, switch Plan or 3D, drag the view, slow it down or scrub. Press play if you want the narration.</p>`;
    let narrSrc = null, tStart = 0, tDur = 1, heldF = 0;
    const clipDur = () => { if (audio.duration && isFinite(audio.duration)) return audio.duration; const s = lesson.scenes[si]; return (narr === 'hi' && audio.dataset.k && audio.dataset.k.startsWith('hi:') ? s.durH : s.dur) || null; };
    const narrF = () => narrSrc === 'audio' ? (clipDur() ? Math.min(1, audio.currentTime / clipDur()) : null) : narrSrc === 'timer' ? Math.min(1, (performance.now() - tStart) / tDur) : narrSrc === 'held' ? heldF : null;
    const beatsNow = () => { const s = lesson.scenes[si]; return (narrSrc === 'audio' && audio.dataset.k && audio.dataset.k.startsWith('hi:') && s.beatsH) ? s.beatsH : s.beats; };
    const callsNow = () => { const s = lesson.scenes[si]; return (narrSrc === 'audio' && audio.dataset.k && audio.dataset.k.startsWith('hi:') && s.calloutsH) ? s.calloutsH : s.callouts; };
    const startSync = (src, dur) => { narrSrc = src; if (src === 'timer') { tStart = performance.now(); tDur = dur; } attachFollow(); };
    const narrActive = () => narrSrc === 'audio' ? !audio.paused : narrSrc === 'timer' ? !!timer : false;
    // The animation button's text and spoken name always say what it will do next.
    const pauseLabel = () => { const b = $('#apause', app), t = CLK.paused ? 'Play' : 'Pause'; b.textContent = t; b.setAttribute('aria-label', t + ' animation'); };
    const attachFollow = () => { if (explore) { CLK.follow = null; return; } CLK.paused = false; pauseLabel(); const B = beatsNow(); CLK.follow = B ? () => { const f = narrF(); return f == null ? null : warp(B, f); } : null; };

    app.innerHTML = `
    <div class="player">
      <div class="ptop">
        <a class="back" href="${lesson.phase === 'E' ? '#/annex/E' : '#/'}">${lesson.phase === 'E' ? 'Case studies' : 'Course'}</a>
        <h1 class="ptitle"><span class="lid">${lesson.num || lesson.id}</span> ${esc(lesson.title)}</h1>
        <div class="dots" role="group" aria-label="Scenes">${lesson.scenes.map((s, i) => `<button class="dot" data-i="${i}" aria-label="Scene ${i + 1}: ${esc(s.h)}"></button>`).join('')}</div>
        <div class="lacts" role="group" aria-label="Lesson options">
          <button class="lb" id="lexplore" aria-pressed="${explore}">Explore freely</button>
          <button class="lb" id="lrestart">Restart lesson</button>
          ${nextAny ? `<a class="lb" href="#/lesson/${nextAny.id}"><span>Next<span class="lg"> lesson</span>: ${nextAny.num || nextAny.id}</span></a>` : '<a class="lb" href="#/">Back to the course</a>'}
        </div>
        ${exnote()}
      </div>
      <div class="stage">
        <div class="fig"><div class="figbar"><div class="callout" hidden></div><div class="vt" role="group" aria-label="View" hidden><button class="vtb" data-v="film" aria-pressed="false" hidden>Film</button><button class="vtb" data-v="2d" aria-pressed="true">Plan</button><button class="vtb" data-v="3d" aria-pressed="false">3D</button></div><button class="fsb" type="button" aria-pressed="false" aria-label="Expand animation">Expand</button></div>${svg('scene')}<div class="view3d" hidden></div><div class="film" hidden><video playsinline muted preload="auto" disablepictureinpicture></video><div class="cap3d" hidden></div><div class="fload" hidden>Loading film…</div></div>
          <p class="live" aria-hidden="true"></p>${exnote(' ex2')}
          <div class="anim" role="group" aria-label="Animation controls"><button class="ab" id="apause" aria-label="Pause animation">Pause</button><button class="ab async" id="async" aria-pressed="false" hidden title="Animation follows the narration">In sync</button>
            <div class="seg2">${[0.25, 0.5, 1].map(v => `<button class="ab sp" data-s="${v}" aria-pressed="${v === 1}">${v === 1 ? '1×' : v === 0.5 ? '½×' : '¼×'}</button>`).join('')}</div>
            <input type="range" id="ascrub" min="0" max="8" step="0.05" value="0" aria-label="Animation timeline"></div>
          <div class="mini-legend">${legend()}</div></div>
        <div class="text">
          <p class="count"></p>
          <h2 class="sh"></h2>
          <ul class="pts"></ul>
          <p class="cap" aria-live="off"></p>
          ${vidList((DATA.videos && DATA.videos.lesson && DATA.videos.lesson[lesson.id]) || [], 'Watch: videos on this lesson')}
        </div>
      </div>
      <div class="controls" role="toolbar" aria-label="Lesson controls">
        <div class="ntrack" aria-hidden="true"><i></i></div>
        <button class="ctl" id="prev" aria-label="Previous scene"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
        <button class="ctl play" id="play" aria-label="Play"><svg viewBox="0 0 24 24" class="i-play"><path d="M7 4v16l13-8z"/></svg><svg viewBox="0 0 24 24" class="i-pause"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button>
        <button class="ctl" id="next" aria-label="Next scene"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>
        <button class="ctl txt" id="rate" aria-label="${rateName()}">${rate}×</button>
        <button class="ctl txt" id="cc" aria-pressed="true" aria-label="Captions"><span class="lg">Captions</span><span class="sm">CC</span></button>
        <button class="ctl txt" id="narr" aria-label="${narrName()}">${NARR_LABEL[narr]}</button>
      </div>
      <div class="overlay" hidden></div>
    </div>`;

    const fig = $('.scene', app), cap = $('.cap', app), live = $('.live', app);
    let sentences = [], dh = null;

    let loopLen = 10;
    $('#apause').onclick = () => { CLK.follow = null; CLK.paused = !CLK.paused; pauseLabel(); };
    app.querySelectorAll('.sp').forEach(b => b.onclick = () => { CLK.follow = null; CLK.speed = +b.dataset.s; app.querySelectorAll('.sp').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    const scrub = $('#ascrub');
    $('#async').onclick = () => { if (CLK.follow || !narrSrc) return; CLK.speed = 1; app.querySelectorAll('.sp').forEach(x => x.setAttribute('aria-pressed', x.dataset.s === '1')); attachFollow(); };
    scrub.oninput = () => { CLK.follow = null; CLK.t = +scrub.value; CLK.paused = true; pauseLabel(); };
    const callEl = $('.callout'), track = $('.ntrack i', app);
    (function syncScrub() {
      if (!document.body.contains(scrub)) return;
      if (document.activeElement !== scrub) scrub.value = (CLK.t % loopLen).toFixed(2);
      const sc = lesson.scenes[si], C = callsNow(), sb = $('#async');
      track.style.transform = `scaleX(${narrF() || 0})`;
      if (sb) { const on = !!CLK.follow; sb.hidden = explore || !narrActive() || !sc.beats; if (sb.getAttribute('aria-pressed') !== String(on)) { sb.setAttribute('aria-pressed', on); sb.textContent = on ? 'In sync' : 'Sync to narration'; } }
      if (C && C.length) { let f = CLK.follow ? narrF() : unwarp(beatsNow(), CLK.t % loopLen); const c = f == null ? null : C.find(x => f >= x[0] && f < x[1]);
        if (c) { if (callEl.textContent !== c[2]) callEl.textContent = c[2]; callEl.hidden = false; } else callEl.hidden = true; } else callEl.hidden = true;
      requestAnimationFrame(syncScrub); })();
    const can3d = !!(window.CQB3D && window.CQB3D.supported());
    let pref = null; try { pref = localStorage.getItem('cqb-view2'); } catch (e) { }
    if (!pref && DATA.mobile) pref = '2d';
    // ---- cinematic film view: the rendered clip follows the same clock as the animation ----
    let filmRaf = 0, cards2d = false;
    function stopFilm() {
      cancelAnimationFrame(filmRaf); filmRaf = 0;
      const box = $('.film', app); if (!box) return; const v = box.querySelector('video');
      try { v.pause(); } catch (e) { } box.hidden = true;
    }
    function startFilm(s) {
      const box = $('.film', app), v = box.querySelector('video'), cp = box.querySelector('.cap3d'), ld = box.querySelector('.fload');
      const S = s.m3 || s.s3 || s.s || {}, L = S.loop || 8;
      box.hidden = false;
      if (v.dataset.src !== s.film) { v.dataset.src = s.film; v.src = s.film; ld.hidden = false; }
      v.muted = true; v.loop = false;
      v.onloadeddata = () => { ld.hidden = true; }; v.onerror = () => { ld.hidden = false; ld.textContent = 'This film could not load. Try Plan or 3D.'; };
      let lastT = null, lastN = 0, rate = 1;
      const step = now => {
        filmRaf = requestAnimationFrame(step);
        if (!box.isConnected || box.hidden) { cancelAnimationFrame(filmRaf); return; }
        CLK.tick(now);
        const tt = CLK.t, t = S.once ? Math.min(tt, L) : ((tt % L) + L) % L;
        if (lastT !== null && now > lastN) { const r = (tt - lastT) / ((now - lastN) / 1000); if (isFinite(r) && Math.abs(r) < 20) rate = rate * 0.85 + r * 0.15; }
        lastT = tt; lastN = now;
        const D = v.duration || L, target = Math.min(t, Math.max(0, D - 0.04));
        if (v.readyState >= 2) {
          const moving = !CLK.paused && rate > 0.04;
          if (moving) {
            const pr = Math.max(0.25, Math.min(4, rate)); if (Math.abs(v.playbackRate - pr) > 0.02) v.playbackRate = pr;
            if (v.paused && target < D - 0.06) v.play().catch(() => { });
            if (Math.abs(v.currentTime - target) > 0.3) v.currentTime = target;
          } else {
            if (!v.paused) v.pause();
            if (Math.abs(v.currentTime - target) > 0.03) v.currentTime = target;
          }
        }
        const c = (S.caps || []).find(x => t >= x[0] && t < x[1]), txt = c ? c[2] : '';
        if (cp.textContent !== txt) { cp.textContent = txt; cp.hidden = !txt; }
      };
      filmRaf = requestAnimationFrame(step);
    }
    function setView(s, forced) {
      const vt = $('.vt', app), v3 = $('.view3d', app);
      const figEl = $('.fig', app), fsb = $('.fsb', app);
      const setMax = on => {
        figEl.classList.toggle('max', on); document.body.classList.toggle('figmax', on);
        fsb.setAttribute('aria-pressed', on); fsb.textContent = on ? 'Close' : 'Expand'; fsb.setAttribute('aria-label', on ? 'Close full screen' : 'Expand animation');
        try { if (on && figEl.requestFullscreen && !document.fullscreenElement) figEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => { }); } catch (e) { }
        setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
      };
      fsb.onclick = () => setMax(!figEl.classList.contains('max'));
      document.onfullscreenchange = () => { if (!document.fullscreenElement && figEl.isConnected && figEl.classList.contains('max')) setMax(false); };
      const has = can3d && window.CQB3D.has3D(s), hasFilm = !!s.film;
      vt.hidden = !(has || hasFilm); vt.querySelector('[data-v="2d"]').textContent = s.d === 'plan' ? 'Plan' : s.d === 'cards' ? 'Cards' : 'Diagram';
      vt.querySelector('[data-v="film"]').hidden = !hasFilm; vt.querySelector('[data-v="3d"]').hidden = !has;
      let mode = forced || (hasFilm && pref !== '2d' ? (has && pref !== 'film' ? '3d' : 'film') /* live 3D first: its figures walk properly, the rendered films do not */ : (s.m3 && has && !(cards2d && s.d !== 'plan') ? '3d' : (pref || '2d')));
      if (mode === 'film' && !hasFilm) mode = has ? '3d' : '2d';
      if (mode === '3d' && !has) mode = '2d';
      vt.querySelectorAll('.vtb').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === mode));
      stop3D(); stopFilm();
      if (mode === 'film') { fig.style.display = 'none'; v3.hidden = true; v3.innerHTML = ''; startFilm(s); }
      else if (mode === '3d') {
        fig.style.display = 'none'; v3.hidden = false; v3.innerHTML = '';
        try { window.CQB3D.mount(v3, s); } catch (e) { console.error(e); fig.style.display = ''; v3.hidden = true; }
      } else { fig.style.display = ''; v3.hidden = true; v3.innerHTML = ''; }
    }
    app.querySelectorAll('.vtb').forEach(b => b.onclick = () => { if (lesson.scenes[si].d === 'plan') { pref = b.dataset.v; try { localStorage.setItem('cqb-view2', pref); } catch (e) { } } else cards2d = b.dataset.v === '2d'; setView(lesson.scenes[si], b.dataset.v); });
    function setPlaying(p) { playing = p; $('#play').classList.toggle('on', p); $('#play').setAttribute('aria-label', p ? 'Pause' : 'Play'); }
    function drawCaptions(s) {
      const hi = narr === 'hi' && !!s.nh, text = hi ? s.nh : s.n;
      sentences = text.match(/[^.!?।]+[.!?।]+/g) || [text];
      cap.lang = live.lang = hi ? 'hi' : 'en';
      cap.innerHTML = live.innerHTML = sentences.map((x, k) => `<span data-k="${k}">${esc(x.trim())} </span>`).join('');
      live.firstChild.classList.add('now'); // the line under the picture, on an upright phone
    }
    function show(i, autoplay) {
      stopAudio(); if (narrSrc) narrSrc = null; try { audio.currentTime = 0; } catch (e) { } // a scene shown anew is narrated from the start
      const txt = $('.text', app); txt.classList.remove('in-next', 'in-prev'); if (i !== si) { void txt.offsetWidth; txt.classList.add(i > si ? 'in-next' : 'in-prev'); }
      si = i; const s = lesson.scenes[i];
      clearDiagrams(); stop3D(); stopFilm(); CLK.reset(); CLK.paused = false; pauseLabel();
      loopLen = Math.max((s.m3 && s.m3.loop) || (s.s3 && s.s3.loop) || (s.s && s.s.loop) || 10, s.beats ? s.beats[s.beats.length - 1][1] + 0.1 : 0); $('#ascrub').max = loopLen;
      dh = mountDiagram(fig, s.d, s.still, s.s);
      setView(s);
      $('.count', app).textContent = `Scene ${i + 1} of ${lesson.scenes.length}`;
      $('.sh', app).textContent = s.h;
      $('.pts', app).innerHTML = s.p.map(x => `<li>${esc(x)}</li>`).join('');
      drawCaptions(s);
      cap.hidden = live.hidden = !captions;
      app.querySelectorAll('.dot').forEach((d, k) => { d.classList.toggle('cur', k === i); d.classList.toggle('seen', k < i); if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
      $('#prev').disabled = i === 0;
      if (autoplay) play(); else setPlaying(false);
    }
    function highlight(frac) {
      const total = sentences.reduce((a, x) => a + x.length, 0); let acc = 0, k = 0;
      for (; k < sentences.length; k++) { acc += sentences[k].length; if (acc / total >= frac) break; }
      for (const box of [cap, live]) box.querySelectorAll('span').forEach((sp, j) => sp.classList.toggle('now', j === Math.min(k, sentences.length - 1)));
    }
    function play() {
      clearTimeout(advanceT);
      const mine = run;
      if (narr === 'off' || (narr === 'hi' && !AUDIO[`hi:${lesson.id}_${si}`] && lesson.scenes[si].nh)) {
        // Silent mode: captions only. Play runs the scene on a reading timer; otherwise move on with Next.
        setPlaying(true); notice('');
        const dur = lesson.scenes[si].n.split(' ').length / 2.6 / rate * 1000; let el = 0;
        startSync('timer', dur);
        timer = setInterval(() => { el += 200; highlight(el / dur); if (el >= dur) { clearInterval(timer); timer = null; sceneEnded(); } }, 200);
        return;
      }
      const sc0 = lesson.scenes[si], hiKey = `hi:${lesson.id}_${si}`;
      const useHi = narr === 'hi' && AUDIO[hiKey];
      const key = useHi ? hiKey : `${lesson.id}_${si}`, c = clipFor(key);
      if (!c && AUDIO[key] && String(AUDIO[key]).startsWith('el:') && document.readyState === 'loading') {
        // The narration is still loading at the end of the file: wait for it, then start.
        setPlaying(true); notice('Loading narration…');
        const mySi = si; document.addEventListener('DOMContentLoaded', () => { notice(''); if (si === mySi && playing) { setPlaying(false); play(); } }, { once: true });
        return;
      }
      setPlaying(true);
      const text = useHi && sc0.nh ? sc0.nh : sc0.n;
      let fellBack = false;
      const deviceVoice = () => {
        if (fellBack) return; fellBack = true; // the error event and play() both report the same failure
        const dur = text.split(' ').length / 2.6 / rate * 1000; let el = 0;
        startSync('timer', dur);
        const spoken = speak(text, () => { if (mine !== run) return; if (timer) { clearInterval(timer); timer = null; } sceneEnded(); }, useHi ? 'hi' : 'en');
        // With no suitable voice, run the scene on a reading timer so the lesson still moves on.
        const tm = timer = setInterval(() => { el += 200; highlight(el / dur); if (!spoken && el >= dur) { clearInterval(timer); timer = null; sceneEnded(); } }, 200);
        const how = spoken ? 'Using your device voice instead.' : 'Showing the text instead.';
        notice('Recorded narration could not play here. ' + how);
        isSaved(AUDIO[key]).then(saved => { if (saved === false && timer === tm) notice(`${useHi ? 'Hindi' : 'English'} narration is not saved on this device. ${how} You can save it from the course page.`); });
      };
      if (c) {
        if (audio.dataset.k !== key || audio.error) { audio.src = c; audio.dataset.k = key; }
        audio.playbackRate = rate; audio.muted = false; audio.volume = 1;
        audio.ontimeupdate = () => { const D = clipDur(); if (D) highlight(audio.currentTime / D); };
        audio.onended = sceneEnded;
        startSync('audio');
        // Fall back to the device voice only if this clip itself is broken, and only for this clip.
        audio.onerror = () => { if (audio.dataset.k === key && audio.error && (audio.error.code === 3 || audio.error.code === 4)) { setPlaying(true); deviceVoice(); } };
        const pr = audio.play();
        if (pr && pr.then) pr.then(() => notice('')).catch(err => {
          if (mine !== run) return;
          setPlaying(false);
          if (err && err.name === 'NotAllowedError') notice('Tap the play button to start the narration.');
          else if (err && err.name === 'AbortError') { /* playback was interrupted by a tap or scene change: not a failure */ }
          else if (audio.dataset.k === key && audio.error && (audio.error.code === 3 || audio.error.code === 4)) { setPlaying(true); deviceVoice(); }
        });
      } else if (c || window.speechSynthesis) {
        setPlaying(true); deviceVoice();
      } else {
        // No audio: advance on a reading timer.
        const dur = lesson.scenes[si].n.split(' ').length / 2.6 / rate * 1000; let el = 0;
        timer = setInterval(() => { el += 200; highlight(el / dur); if (el >= dur) { clearInterval(timer); timer = null; sceneEnded(); } }, 200);
      }
    }
    function pause() { if (narrSrc === 'timer') { heldF = narrF(); narrSrc = 'held'; } stopAudio(); setPlaying(false); }
    function sceneEnded() {
      setPlaying(false);
      if (explore) return;
      const chk = lesson.checks.find(c => c.after === si && !answered[lesson.checks.indexOf(c)]);
      if (chk) return ask(chk);
      advanceT = setTimeout(advance, 900);
    }
    function advance() {
      if (si < lesson.scenes.length - 1) show(si + 1, true);
      else finish();
    }
    // Dialogs: everything behind is inert while one is open, so focus stays inside. Escape closes it (see onkeydown).
    const behind = on => { [...$('.player', app).children].forEach(x => { if (!x.classList.contains('overlay')) x.inert = on; }); if (skip) skip.inert = on; };
    function openDialog(html) {
      const max = $('.fig.max .fsb', app); if (max) max.click(); // the expanded picture would cover the dialog
      const ov = $('.overlay', app); ov.innerHTML = html; ov.hidden = false; behind(true);
      return ov;
    }
    function closeDialog() {
      const ov = $('.overlay', app); if (ov.hidden) return;
      ov.hidden = true; behind(false); $('#play').focus({ preventScroll: true });
    }
    function ask(chk) {
      const ci = lesson.checks.indexOf(chk);
      const ov = openDialog(`<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dq">
        <p class="dk">Decision point</p>
        <h3 id="dq">${esc(chk.q)}</h3>
        <div class="opts">${shuffle(chk.o.length).map(k => `<button class="opt" data-k="${k}">${esc(chk.o[k])}</button>`).join('')}</div>
        <div class="fb" hidden></div>
      </div>`);
      ov.querySelector('.opt').focus();
      ov.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const k = +b.dataset.k, ok = k === chk.a;
        ov.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (+x.dataset.k === chk.a) x.classList.add('right'); });
        if (!ok) b.classList.add('wrong');
        const fb = ov.querySelector('.fb'); fb.hidden = false;
        fb.innerHTML = `<p class="${ok ? 'okt' : 'not'}">${ok ? 'Correct.' : 'Not this time.'}</p><p>${esc(chk.e)}</p>
          <div class="row">${ok ? '<button class="btn primary" id="go">Continue</button>' : `<button class="btn primary" id="again">Watch that part again</button><button class="btn" id="retry">Answer again</button>`}</div>`;
        if (ok) { answered[ci] = true; $('#go').onclick = () => { closeDialog(); advance(); }; $('#go').focus(); }
        else {
          $('#again').onclick = () => { closeDialog(); show(chk.after, true); };
          $('#retry').onclick = () => ask(chk);
          $('#again').focus();
        }
      });
    }
    function finish() {
      stopAudio(); setPlaying(false);
      prog.done[lesson.id] = true; save();
      const next = L[li + 1];
      const ov = openDialog(`<div class="dialog end" role="dialog" aria-modal="true" aria-labelledby="de">
        <p class="dk">${lesson.phase === 'E' ? 'Case study' : 'Lesson'} ${lesson.num || lesson.id} complete</p>
        <h3 id="de">${esc(lesson.title)}</h3>
        <p class="aim">${esc(lesson.aim)}</p>
        <ul class="recap">${lesson.scenes.map(s => `<li><strong>${esc(ended(s.h))}</strong> ${esc(s.p.map(ended).join(' '))}</li>`).join('')}</ul>
        ${lesson.drill ? `<div class="drill"><p class="dk2">Now do it on the ground</p><p>${esc(lesson.drill.do)}</p><p class="std"><strong>Standard.</strong> ${esc(lesson.drill.std)}</p></div>` : ''}
        <div class="row">${next ? `<a class="btn primary" href="#/lesson/${next.id}">Next: ${lesson.phase === 'E' ? 'case study' : 'lesson'} ${next.num || next.id}</a>` : (lesson.phase === 'E' ? '<a class="btn primary" href="#/annex/E">All case studies</a>' : `<a class="btn primary" href="#/test/${lesson.phase}">Take the phase ${lesson.phase} test</a>`)}
        <button class="btn" id="replay">Replay this lesson</button><a class="btn" href="#/">Back to the course</a></div>
      </div>`);
      $('#replay').onclick = () => { closeDialog(); answered = {}; show(0, true); };
      ov.querySelector('.btn').focus();
    }

    $('#play').onclick = () => playing ? pause() : play();
    $('#lexplore').onclick = (e) => {
      explore = !explore; try { sessionStorage.setItem('cqb-explore', explore ? '1' : '0'); } catch (er) { }
      e.currentTarget.setAttribute('aria-pressed', explore); app.querySelectorAll('.exnote').forEach(x => x.hidden = !explore);
      if (explore) { CLK.follow = null; stopAudio(); setPlaying(false); closeDialog(); }
    };
    $('#lrestart').onclick = () => { closeDialog(); answered = {}; show(0, !explore); window.scrollTo(0, 0); };
    $('#next').onclick = () => { if (si < lesson.scenes.length - 1) show(si + 1, playing); else finish(); };
    $('#prev').onclick = () => { if (si > 0) show(si - 1, playing); };
    $('#rate').onclick = (e) => { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; e.currentTarget.textContent = `${rate}×`; e.currentTarget.setAttribute('aria-label', rateName()); audio.playbackRate = rate; };
    $('#cc').onclick = (e) => { captions = !captions; cap.hidden = live.hidden = !captions; e.currentTarget.setAttribute('aria-pressed', captions); };
    $('#narr').onclick = (e) => { const was = playing; nextNarr(); e.currentTarget.innerHTML = NARR_LABEL[narr]; e.currentTarget.setAttribute('aria-label', narrName()); stopAudio(); drawCaptions(lesson.scenes[si]); if (was) play(); else setPlaying(false); };
    app.querySelectorAll('.dot').forEach(d => d.onclick = () => show(+d.dataset.i, playing));
    document.onkeydown = (e) => {
      if (!$('.player', app)) return;
      if (!$('.overlay', app).hidden) { if (e.key === 'Escape') closeDialog(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && (e.target.closest('input') || (e.key === ' ' && e.target.closest('button,a,summary')))) return;
      if (e.key === ' ') { e.preventDefault(); playing ? pause() : play(); }
      if (e.key === 'ArrowRight') $('#next').click();
      if (e.key === 'ArrowLeft') $('#prev').click();
    };
    show(0, false);
    // Start straight away: arriving here was a tap, so the browser allows sound.
    const player = $('.player', app);
    setTimeout(() => { if (player.isConnected && !playing && !explore && !window.Guide.on) play(); }, 150); // not if the reader has already moved on or is exploring, or the guide is showing the page
  }

  // Swipe left or right on the picture or captions to change scene. Attached once: adding it for every lesson made
  // one swipe jump several scenes. Not on the 3D view (dragging turns the camera), over a dialog, or with two fingers.
  let sx = null, sy = 0;
  app.addEventListener('touchstart', e => {
    sx = null;
    if (e.touches.length !== 1 || !$('.player', app) || e.target.closest('.view3d,.controls,.anim,.overlay,input,button')) return;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  app.addEventListener('touchend', e => {
    if (sx === null || !$('.player', app)) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) $(dx < 0 ? '#next' : '#prev', app).click();
  }, { passive: true });
  // Escape closes the expanded picture.
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { const b = $('.fig.max .fsb', app); if (b) b.click(); } });

  // ---- phase test ----
  function testView(n) {
    const Q = DATA.tests[n]; if (!Q) { location.hash = '#/'; return; }
    const PASS = passOf(n); let qi = 0, score = 0, wrong = [];
    function q() {
      const x = Q[qi];
      app.innerHTML = `<div class="testv">
        <div class="ptop"><a class="back" href="#/">Course</a><h1 class="ptitle">Phase ${n} gate test</h1><div class="tcount">${qi + 1} of ${Q.length}</div></div>
        <div class="pbar t"><span style="width:${100 * qi / Q.length}%"></span></div>
        <h2>${esc(x.q)}</h2>
        <div class="opts">${shuffle(x.o.length).map(k => `<button class="opt" data-k="${k}">${esc(x.o[k])}</button>`).join('')}</div>
        <p class="sub">Pass mark ${PASS} of ${Q.length}. Answers are shown at the end.</p>
      </div>`;
      app.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const k = +b.dataset.k; if (k === x.a) score++; else wrong.push(qi);
        qi++; qi < Q.length ? q() : result();
      });
      app.querySelector('.opt').focus();
    }
    function result() {
      const pass = score >= PASS;
      prog.tests = prog.tests || {}; prog.tests[n] = { best: Math.max(score, (prog.tests[n] && prog.tests[n].best) || 0), last: score }; save();
      app.innerHTML = `<div class="testv">
        <div class="ptop"><a class="back" href="#/">Course</a><h1 class="ptitle">Phase ${n} gate test</h1></div>
        <div class="result ${pass ? 'pass' : 'fail'}">${pass ? `<div class="coin3" aria-hidden="true">${coin3(BUILT.find(p => String(p.n) === String(n)))}</div>` : ''}<div class="big">${score}<span>/${Q.length}</span></div>
        <p>${pass ? `Gate passed. Complete the practical checks for phase ${n} before moving on.` : `Gate not passed. You need ${PASS}. Review the lessons below, then try again.`}</p></div>
        ${wrong.length ? `<h3>Review</h3><ul class="review">${wrong.map(i => `<li><p>${esc(Q[i].q)}</p><p class="right">${esc(Q[i].o[Q[i].a])}</p></li>`).join('')}</ul>` : ''}
        <div class="row"><button class="btn primary" id="again">Take the test again</button><a class="btn" href="#/">Back to the course</a></div>
      </div>`;
      $('#again').onclick = () => { qi = 0; score = 0; wrong = []; q(); };
    }
    q();
  }

  route();
})();
