// The guide a first-time user gets: it walks through the real screens, lights up one thing at a time and says what it does.
// Guide.start(options) runs it. app.js decides who sees it, and leaves lessons silent and unrecorded while Guide.on is true.
(function () {
  const $ = s => document.querySelector(s), shown = el => !!el && el.getClientRects().length > 0;
  const touch = () => matchMedia('(hover:none)').matches, phone = () => shown($('#mn'));
  // at: the page. see: what to light up. A step with nothing to light up shows its card alone.
  const STEPS = [
    { at: '#/', h: 'New here?', p: () => 'Take a quick tour of the course and its tools. You can leave it at any point.', next: 'Show me around', skip: 'Skip' },
    { at: '#/', see: '.tiles', h: 'Pick a phase', p: () => 'The course starts at phase 0, weapon fundamentals, and ends at phase 11, validation. Case studies are last. ' + (touch() ? 'Tap a picture or swipe sideways.' : 'Click a picture or use the left and right arrow keys.') },
    { at: '#/', see: '.pick .ls', h: 'Open a lesson', p: () => 'The white row is your next lesson. Finished lessons get a green tick. Scroll to the end of the list for the gate test that closes the phase.' },
    { at: '#/lesson/2.1', see: '.vt', h: 'Change the view', p: () => `Film plays the drill. Plan shows it from above. 3D is a live scene: ${touch() ? 'drag to turn it' : 'drag to turn it, scroll to zoom'}, and switch between day, torch and night vision.` },
    { at: '#/lesson/2.1', see: '.controls', h: 'Play the narration', p: () => 'Play, pause and move between scenes. On the right, change the speed, turn captions off, or switch the voice between English, Hindi and silent.' },
    { at: '#/lesson/2.1', see: '#lexplore', h: 'Explore freely', p: () => 'Lessons move on by themselves and stop to ask what you would do. Turn this on for no questions, and move through the scenes in any order.' },
    { at: '#/', see: () => phone() ? $('#mn') : $('#nav'), h: () => phone() ? 'Open the menu' : 'More than lessons', p: () => 'Build a map, Mission checklist and Reference are here. The next three steps show each one.' },
    { at: '#/map', see: '.mb-drop', h: 'Build a map', p: () => 'Add a blueprint, a PDF or a hand sketch and walk around the building in 3D. Measurements on the drawing set the size. Your drawings stay on this device.' },
    { at: '#/kit', see: '.kf', h: 'Mission checklist', p: () => 'Choose the operation, the way in and your role. You get a full packing list to tick off.' },
    { at: '#/ref', see: '.refs .ls', h: 'Reference', p: () => 'Training aids, kit, equipment, operator skills, case studies, and a tool that grades intelligence reports.' },
    { at: '#/', see: '#find', h: 'Search', p: () => 'Find any lesson by a word in its title or its scenes.' + (touch() ? '' : ' Press / on any page with this bar to open it.') },
    { at: '#/', see: '.offl .row', h: 'Use it offline', p: () => 'Save the voice you use, and the films if you want them, while you have a connection. They then work with no signal.', only: () => shown($('.offl')) || !$('.mm') },
    { at: '#/', see: '.pick .lr.now', h: 'You are ready', p: () => 'Start here. To see this guide again, use the button at the bottom of this page.', next: 'Start the lesson', skip: 'Close' }
  ];
  let box = null, hole, card, i = 0, target = null, opts = {}, raf = 0, last = '', moving = false, turnNo = 0, wide = 0;

  // Bring what is lit up into view, high enough to leave room for the card below it.
  function view() {
    if (STEPS[i].at === '#/' && !(target && target.closest('.foot'))) return scrollTo(0, 0);
    if (!target || target.closest('.controls,#bar,.ptop')) return;
    const r = target.getBoundingClientRect(), H = innerHeight, c = card.offsetHeight + 40;
    if (r.top < 60 || r.top > H - 120 || (r.bottom + c > H && r.top < c)) scrollTo(0, scrollY + r.top - 76);
  }
  // The card goes beside what is lit up, on the first side with room for it.
  function place() {
    raf = requestAnimationFrame(place);
    if (innerWidth !== wide) { wide = innerWidth; view(); } // the phone was turned
    const W = innerWidth, H = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, m = 16, lit = target && target.isConnected && shown(target), b = lit && target.getBoundingClientRect();
    const r = b && { l: Math.max(4, b.left - 8), t: Math.max(4, b.top - 8), r: Math.min(W - 4, b.right + 8), b: Math.min(H - 4, b.bottom + 8) }, key = [W, H, cw, ch, r && [r.l, r.t, r.r, r.b].map(Math.round)].join(); if (key === last) return; last = key;
    const fit = (v, max) => Math.max(m, Math.min(max - m, v)); let x = (W - cw) / 2, y = H - ch - Math.max(m, H * 0.08);
    if (r) {
      Object.assign(hole.style, { left: r.l + 'px', top: r.t + 'px', width: r.r - r.l + 'px', height: Math.max(0, r.b - r.t) + 'px' });
      const X = fit(r.l, W - cw), Y = fit(r.t, H - ch), spot = [[X, r.b + m], [X, r.t - m - ch], [r.r + m, Y], [r.l - m - cw, Y]].find(([a, c]) => a >= 4 && c >= 4 && a + cw <= W - 4 && c + ch <= H - 4);
      // no room on any side: light up only as much as leaves space for the card underneath
      if (spot) [x, y] = spot; else { x = X; y = H - ch - m; hole.style.height = Math.max(40, y - m - r.t) + 'px'; }
    }
    hole.classList.toggle('none', !r); card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  const until = f => new Promise(ok => { const t0 = performance.now(); (function look() { const v = f(); if (v || !box || performance.now() - t0 > 2500) ok(v); else setTimeout(look, 30); })(); });

  async function show(n) {
    const mine = ++turnNo, s = STEPS[i = n];
    if ((location.hash || '#/') !== s.at) { moving = true; const there = new Promise(ok => addEventListener('hashchange', ok, { once: true })); location.hash = s.at; await there; moving = false; if (!box || mine !== turnNo) return; }
    const find = typeof s.see === 'function' ? s.see : () => $(s.see);
    const el = s.see ? await until(() => { const e = find(); return shown(e) && e; }) : null; if (!box || mine !== turnNo) return;
    opts.hold(true); target = el || null;
    const N = STEPS.length - 1, h = typeof s.h === 'function' ? s.h() : s.h;
    card.innerHTML = `<h2 id="gdh">${h}</h2><p id="gdp">${s.p()}</p><div class="gd-b"><button type="button" class="gd-n">${s.next || 'Next'}</button>${i > 1 ? '<button type="button" class="gd-p">Back</button>' : ''}${i && i < N ? `<span>${i} of ${N}</span>` : ''}<button type="button" class="gd-s">${s.skip || 'Skip'}</button></div>`;
    card.querySelector('.gd-n').onclick = () => step(1); card.querySelector('.gd-s').onclick = () => stop(); const back = card.querySelector('.gd-p'); if (back) back.onclick = () => step(-1);
    view();
    last = ''; card.focus({ preventScroll: true });
  }
  function step(d) {
    let n = i + d; while (STEPS[n] && STEPS[n].only && !STEPS[n].only()) n += d;
    if (n < 1) return; if (n < STEPS.length) return show(n);
    const go = $('.pick .lr.now'); stop(); if (go) go.click();
  }
  function keys(e) {
    if (e.key !== 'Tab') e.stopPropagation(); // the page behind must not act on them
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); stop(); }
    else if (e.key === 'ArrowRight' || (e.key === 'Enter' && document.activeElement === card)) { e.preventDefault(); if (i < STEPS.length - 1 || e.key === 'Enter') step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); if (i > 1) step(-1); }
  }
  const left = () => { if (!moving) stop(true); }; // the browser's own Back button ends the guide where it is
  const still = e => e.preventDefault();

  function start(o) {
    if (box) return; opts = o; window.Guide.on = true;
    box = document.createElement('div'); box.className = 'gd'; box.innerHTML = '<div class="gd-hole none"></div><div class="gd-card" role="dialog" aria-modal="true" aria-labelledby="gdh" aria-describedby="gdp" tabindex="-1"></div>'; document.body.append(box); hole = box.firstChild; card = box.lastChild;
    box.addEventListener('wheel', still, { passive: false }); box.addEventListener('touchmove', still, { passive: false }); addEventListener('keydown', keys, true); addEventListener('hashchange', left);
    last = ''; target = null; i = 0; wide = innerWidth; place(); show(o.again ? 1 : 0);
  }
  function stop(stay) {
    if (!box) return;
    cancelAnimationFrame(raf); box.remove(); box = null; target = null; turnNo++; window.Guide.on = false; moving = false;
    removeEventListener('keydown', keys, true); removeEventListener('hashchange', left);
    opts.hold(false); opts.done(!!stay);
  }
  window.Guide = { on: false, start, stop };
})();
