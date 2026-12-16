// Basket Case - game flow, input, UI.
(function () {
  'use strict';
  const Sim = window.BasketSim, LEGS = Sim.LEGS;
  const $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const DEMO = qs.has('demo');
  const canvas = $('view'), ren = new window.BasketRenderer(canvas), audio = new window.BasketAudio();
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- persistence ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('basketcase.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('basketcase.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  let best = store.get('best', [0, 0, 0, 0, 0]);
  const opts = store.get('opts', { invert: false, reduced: null, muted: false });
  const mqReduced = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const reduced = () => opts.reduced == null ? mqReduced.matches : opts.reduced;

  // ---------- state ----------
  let mode = 'title';       // title | brief | play | debrief | finish
  let sim = null, legIdx = 0, ferry = false, ferryRun = [];
  let apMem = {}, attract = true, paused = false, endT = 0;
  let seed = (Date.now() & 0xffff) || 1;

  function newSim(i, s) { sim = new Sim(i, s); apMem = {}; ren.fx.length = 0; }
  newSim(DEMO ? clamp(+qs.get('leg') || 0, 0, 4) : 0, 7);

  // ---------- resize ----------
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ren.resize(window.innerWidth, window.innerHeight, dpr);
  }
  window.addEventListener('resize', resize); resize();

  // ---------- panels ----------
  // note: innerHTML below only ever receives the built-in leg table and sim-generated debrief text (no user input)
  const panels = ['title', 'legs', 'how', 'brief', 'debrief', 'paused', 'finish'];
  function show(id) { for (const p of panels) $(p).hidden = p !== id; }
  function hideAll() { for (const p of panels) $(p).hidden = true; }
  const starStr = n => '\u2605'.repeat(n) + '\u2606'.repeat(3 - n);

  function goTitle() {
    mode = 'title'; attract = true; paused = false; ferry = false;
    newSim(Math.floor(Math.random() * 5), 11); show('title'); setTouch(false); audio.stopLoops();
    $('topbar').hidden = true;
  }
  function renderLegList() {
    const ol = $('legList'); ol.innerHTML = '';
    LEGS.forEach((l, i) => {
      const li = document.createElement('li'); li.tabIndex = 0;
      li.innerHTML = '<span><b>' + (i + 1) + '. ' + l.name + '</b><small>' + Sim.TANKERS[l.tanker].name + ' - ' + l.sky + (l.limit ? ', ' + l.limit + ' s' : '') + '</small></span><span class="st">' + starStr(best[i] || 0) + '</span>';
      const go = () => { ferry = false; brief(i); };
      li.onclick = go; li.onkeydown = e => { if (e.key === 'Enter') go(); };
      ol.appendChild(li);
    });
  }
  function brief(i) {
    legIdx = i; mode = 'brief'; attract = true;
    newSim(i, 21 + i);
    const l = LEGS[i], tk = Sim.TANKERS[l.tanker];
    $('briefLeg').textContent = 'Leg ' + (i + 1) + ' of 5' + (ferry ? ' - ferry' : '');
    $('briefName').textContent = l.name;
    $('briefWhere').textContent = l.where + ' - ' + tk.name;
    $('briefText').textContent = l.brief;
    const turb = l.turb < 0.4 ? 'calm' : l.turb < 0.7 ? 'light chop' : l.turb < 0.9 ? 'moderate turbulence' : 'rough air';
    $('briefFacts').textContent = 'Hose ' + tk.L + ' m' + (tk.reel ? ', reel response' : ', no reel') + '. ' + turb[0].toUpperCase() + turb.slice(1) + '. Take ' + l.goal + ' lb' + (l.limit ? ' before the ' + l.limit + ' s divert timer runs out' : '') + '.';
    show('brief'); setTouch(false);
  }
  function fly() {
    audio.init(); audio.setMuted(opts.muted);
    seed = (seed * 16807) % 2147483647;
    newSim(legIdx, seed);
    mode = 'play'; attract = false; paused = false; endT = 0;
    hideAll(); $('topbar').hidden = false;
    setTouch(touchUI);
    resetInput();
    coachT = 0; lastCoach = ''; toast(LEGS[legIdx].name + ': ' + (LEGS[legIdx].coach ? 'stabilise behind the basket.' : 'cleared to pre-contact.'), 'coach');
  }
  function debrief() {
    mode = 'debrief'; audio.stopLoops();
    const gr = sim.grade(), l = LEGS[legIdx], s = sim.stats;
    if (gr.stars > (best[legIdx] || 0)) { best[legIdx] = gr.stars; store.set('best', best); }
    if (ferry) ferryRun[legIdx] = { stars: gr.stars, line: gr.line };
    $('dbLeg').textContent = 'Leg ' + (legIdx + 1) + ' - ' + l.name;
    $('dbHead').textContent = sim.done ? (gr.stars === 3 ? 'Textbook.' : gr.stars === 2 ? 'Good tanking.' : 'Fuel on board. Ugly, but on board.') : 'No gas.';
    $('dbStars').textContent = sim.done ? starStr(gr.stars) : '';
    $('dbLine').textContent = sim.done ? 'Tanker: "' + cap(gr.line) + '."' : (sim.failWhy || 'Not complete.');
    $('dbFacts').textContent = 'Time ' + sim.t.toFixed(0) + ' s' + (s.plugT != null ? ', first plug at ' + s.plugT.toFixed(0) + ' s' : '') + ', ' + Math.round(sim.fuel) + ' lb taken, ' + s.greenT.toFixed(0) + ' s in green.' + (sim.done ? '' : ' ' + tip());
    const last = legIdx === LEGS.length - 1;
    $('btnNext').textContent = sim.done ? (last ? (ferry ? 'Land in Kuwait' : 'Menu') : 'Next leg') : 'Retry';
    $('btnRetry').hidden = !sim.done;
    show('debrief'); setTouch(false); $('topbar').hidden = true;
    setTimeout(() => $('btnNext').focus(), 50);
  }
  const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  function tip() {
    const s = sim.stats;
    if (s.whips || /whip/i.test(sim.failWhy)) return 'Tip: hold 2-3 kt at contact; over 5 kt the reel cannot keep up.';
    if (/canopy/i.test(sim.failWhy)) return 'Tip: if the basket comes at the canopy, back off early (Space).';
    if (/steel|bent/i.test(sim.failWhy)) return 'Tip: the BDA has no give. Arrive at 2-3 kt.';
    if (/Bingo/i.test(sim.failWhy)) return 'Tip: fly the tanker, aim low-left of the basket, and commit at 2-3 kt.';
    return 'Tip: aim low and left; the bow wave moves the basket up and right as you arrive.';
  }
  function finish() {
    mode = 'finish';
    const ol = $('finList'); ol.innerHTML = ''; let tot = 0;
    LEGS.forEach((l, i) => { const r = ferryRun[i] || { stars: 0, line: '-' }; tot += r.stars;
      const li = document.createElement('li'); li.innerHTML = '<span><b>' + l.name + '</b><small>' + cap(r.line) + '</small></span><span class="st">' + starStr(r.stars) + '</span>'; ol.appendChild(li); });
    $('finLine').textContent = 'Five tankers, ' + tot + ' of 15 stars. ' + (tot >= 14 ? 'Every tanker crew on the route wants you back.' : tot >= 10 ? 'Solid ferry. The night leg is where the stars are.' : 'You made it. The boom operators will be telling stories.');
    show('finish'); setTouch(false); $('topbar').hidden = true;
  }

  // ---------- toasts ----------
  const toastEl = $('toast');
  function toast(msg, cls) {
    const d = document.createElement('div'); d.textContent = msg; if (cls) d.className = cls;
    toastEl.appendChild(d);
    while (toastEl.children.length > 3) toastEl.removeChild(toastEl.firstChild);
    setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 450); }, 2600);
  }
  let coachT = 0, lastCoach = '', lastSlap = -9;
  function coach(dt) {
    coachT -= dt; if (coachT > 0 || sim.failed || sim.done) return;
    const ck = sim.closureKt(), tip = sim.probeTip(), d = sim.p[sim.tk.segs];
    const ez = tip[2] - d[2];
    let m = '';
    if (!sim.coupled) {
      if (ck > 5 && ez < 4) m = 'Too fast! Over 5 kt the hose will whip. Ease off.';
      else if (LEGS[legIdx].coach) {
        if (ez > 7) m = 'Add a little power and move up to about 4 m behind the basket.';
        else if (ez > 2.5 && Math.abs(ck) > 1.2) m = 'Stabilise here, then line up the probe.';
        else if (ez > 2.5) m = 'Line up slightly low-left of the basket, then close at 2-3 kt.';
      }
    } else if (sim.tk.reel) {
      const pl = sim.lights();
      if (pl === 'amber') m = 'Contact. Keep pushing in gently until green.';
      else if (pl === 'amberflash') m = 'Too far in - ease back a touch.';
    } else if (sim.bend > sim.tk.bend[1]) m = 'Contact. Push in until the hose bows.';
    else if (sim.bend < sim.tk.bend[0]) m = 'Too much bend - ease back.';
    if (m && m !== lastCoach) { toast(m, 'coach'); lastCoach = m; coachT = 3.2; }
    else if (!m) lastCoach = '';
  }

  // ---------- events from sim ----------
  function handleEvents() {
    for (const ev of sim.events) {
      const d = sim.p[sim.tk.segs];
      audio.sfx(ev.type);
      switch (ev.type) {
        case 'plug': toast(ev.msg, 'good'); ren.shake = Math.max(ren.shake, 0.25); break;
        case 'flow': toast('Green light - fuel flowing.', 'good'); break;
        case 'noflow': if (!sim.done && !sim.failed) toast('Flow stopped.', 'bad'); break;
        case 'done': toast('Fuel complete. Disconnect.', 'good'); break;
        case 'rim': case 'spokes': toast(ev.msg, 'bad'); ren.spawn('spark', d, 22); ren.shake = Math.max(ren.shake, 0.5); break;
        case 'slap': if (clock - lastSlap > 2.5) toast(ev.msg + ' Back off and reset.', 'bad'); lastSlap = clock; ren.shake = Math.max(ren.shake, 0.9); break;
        case 'whip': toast(ev.msg, 'bad'); ren.shake = Math.max(ren.shake, 0.6); break;
        case 'pulloff': case 'sideload': toast(ev.msg, 'bad'); ren.spawn('fuel', d, 40); break;
        case 'break': toast(ev.msg, 'bad'); ren.spawn('chunk', sim.probeTip(), 14); ren.spawn('fuel', d, 50); ren.shake = 1.2; break;
        case 'soft': toast(ev.msg, 'bad'); break;
        case 'miss': if (!attract) toast(ev.msg); break;
        case 'bingo': toast(ev.msg, 'bad'); break;
      }
    }
    sim.events.length = 0;
  }

  // ---------- input ----------
  const keys = new Set(), NOTCH = 0.025, KEY_STICK = 0.6;
  let stick = { x: 0, y: 0 }, thr = 0.55, touchStick = null, touchThr = false, backOff = false;
  function resetInput() { stick = { x: 0, y: 0 }; thr = sim.rec.t0; keys.clear(); touchStick = null; backOff = false; updThrKnob(); }
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (mode === 'play') {
      if (k === 'p' || k === 'escape') { togglePause(); e.preventDefault(); return; }
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if ((k === 'r' || k === '+' || k === '=') && !keys.has(k)) { thr = clamp(thr + NOTCH, 0, 1); }
      if ((k === 'f' || k === '-') && !keys.has(k)) { thr = clamp(thr - NOTCH, 0, 1); }
    }
    if (k === 'm') toggleMute();
    keys.add(k);
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  function keyInput(dt) {
    const has = a => a.some(k => keys.has(k));
    let tx = ((has(['d', 'arrowright']) ? 1 : 0) - (has(['a', 'arrowleft']) ? 1 : 0)) * KEY_STICK;
    let ty = ((has(['w', 'arrowup']) ? 1 : 0) - (has(['s', 'arrowdown']) ? 1 : 0)) * KEY_STICK;
    if (opts.invert) ty = -ty;
    if (touchStick) { tx = touchStick.x; ty = opts.invert ? -touchStick.y : touchStick.y; }
    const rate = touchStick ? 30 : 5;
    stick.x += clamp(tx - stick.x, -rate * dt, rate * dt);
    stick.y += clamp(ty - stick.y, -rate * dt, rate * dt);
    // held throttle keys ramp slowly after the initial notch
    if (has(['r', '+', '='])) thr = clamp(thr + 0.06 * dt, 0, 1);
    if (has(['f', '-'])) thr = clamp(thr - 0.06 * dt, 0, 1);
    backOff = keys.has(' ') || btnBreakDown;
    updThrKnob();
  }

  // touch: throttle slider (absolute; centre band = trim) and drag stick
  let touchUI = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  function setTouch(on) { $('touch').hidden = !on; }
  const thrEl = $('thr'), knob = $('thrKnob'), trimEl = $('thrTrim');
  const THR_SPAN = 0.22; // slider covers trim +/- 0.22
  function thrToY(v) { const h = thrEl.clientHeight - 30; return (1 - clamp((v - (0.55 - THR_SPAN)) / (2 * THR_SPAN), 0, 1)) * h; }
  function updThrKnob() { if (!thrEl.clientHeight) return; knob.style.top = thrToY(thr) + 'px'; trimEl.style.top = (thrToY(0.55) + 14) + 'px'; }
  function thrFromEvent(e) {
    const r = thrEl.getBoundingClientRect(), h = r.height - 30;
    const f = 1 - clamp((e.clientY - r.top - 15) / h, 0, 1);
    let v = 0.55 - THR_SPAN + f * 2 * THR_SPAN;
    if (Math.abs(v - 0.55) < 0.008) v = 0.55; // detent at trim
    thr = v; updThrKnob();
  }
  thrEl.addEventListener('pointerdown', e => { touchThr = e.pointerId; thrEl.setPointerCapture(e.pointerId); thrFromEvent(e); e.preventDefault(); });
  thrEl.addEventListener('pointermove', e => { if (touchThr === e.pointerId) thrFromEvent(e); });
  thrEl.addEventListener('pointerup', () => { touchThr = false; });
  thrEl.addEventListener('pointercancel', () => { touchThr = false; });
  const zone = $('stickZone'), base = $('stickBase'), sk = $('stickKnob');
  zone.addEventListener('pointerdown', e => {
    zone.setPointerCapture(e.pointerId);
    touchStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    const r = zone.getBoundingClientRect();
    base.style.display = 'block'; base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px';
    sk.style.transform = ''; e.preventDefault();
  });
  zone.addEventListener('pointermove', e => {
    if (!touchStick || touchStick.id !== e.pointerId) return;
    const R = 55, dx = e.clientX - touchStick.x0, dy = e.clientY - touchStick.y0, l = Math.hypot(dx, dy), s = l > R ? R / l : 1;
    touchStick.x = dx * s / R; touchStick.y = -dy * s / R;
    sk.style.transform = 'translate(' + dx * s + 'px,' + dy * s + 'px)';
  });
  const endStick = () => { touchStick = null; base.style.display = 'none'; };
  zone.addEventListener('pointerup', endStick); zone.addEventListener('pointercancel', endStick);
  let btnBreakDown = false;
  const bb = $('btnBreak');
  bb.addEventListener('pointerdown', e => { btnBreakDown = true; e.preventDefault(); });
  bb.addEventListener('pointerup', () => { btnBreakDown = false; }); bb.addEventListener('pointerleave', () => { btnBreakDown = false; });
  window.addEventListener('touchstart', () => { if (!touchUI) { touchUI = true; if (mode === 'play') setTouch(true); } }, { passive: true });

  // ---------- buttons ----------
  $('btnStart').onclick = () => { audio.init(); ferry = true; ferryRun = []; brief(0); };
  $('btnLegs').onclick = () => { audio.init(); renderLegList(); show('legs'); };
  $('btnHow').onclick = () => show('how');
  $('btnFly').onclick = fly;
  $('btnRetry').onclick = () => brief(legIdx);
  $('btnNext').onclick = () => {
    if (!sim.done) return brief(legIdx);
    if (legIdx < LEGS.length - 1) return brief(legIdx + 1);
    if (ferry) return finish();
    goTitle();
  };
  $('btnAgain').onclick = () => { ferry = true; ferryRun = []; brief(0); };
  $('btnResume').onclick = () => togglePause();
  $('btnRestart').onclick = () => { paused = false; fly(); };
  $('btnPause').onclick = () => togglePause();
  $('btnMute').onclick = () => toggleMute();
  document.querySelectorAll('.back').forEach(b => b.onclick = () => {
    if ($('legs').hidden === false || $('how').hidden === false || mode === 'title') { show('title'); return; }
    goTitle();
  });
  $('optInvert').checked = !!opts.invert;
  $('optInvert').onchange = e => { opts.invert = e.target.checked; store.set('opts', opts); };
  $('optReduced').checked = reduced();
  $('optReduced').onchange = e => { opts.reduced = e.target.checked; store.set('opts', opts); ren.reduced = reduced(); };
  function togglePause() {
    if (mode !== 'play') return;
    paused = !paused;
    if (paused) { show('paused'); audio.stopLoops(); setTouch(false); } else { hideAll(); setTouch(touchUI); }
  }
  function toggleMute() {
    opts.muted = !opts.muted; store.set('opts', opts); audio.setMuted(opts.muted);
    $('btnMute').classList.toggle('off', opts.muted);
  }
  $('btnMute').classList.toggle('off', !!opts.muted);
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !paused) togglePause(); });

  // ---------- loop ----------
  ren.reduced = reduced();
  let last = performance.now(), clock = 0;
  function update(dt) {
    clock += dt;
    if (mode === 'play' && !paused) {
      keyInput(dt);
      const t = backOff ? 0.36 : thr;
      sim.input = { sx: stick.x, sy: stick.y, thr: t };
      sim.step(dt);
      handleEvents(); coach(dt); audio.update(sim);
      if ((sim.done || sim.failed) && !endT) endT = clock;
      if (endT && clock - endT > (sim.done ? 1.6 : 1.4)) debrief();
    } else if (attract && !paused) {
      const c = Sim.autopilot(sim, 'good', apMem); apMem = c.mem; sim.input = c;
      sim.step(dt); handleEvents();
      if (sim.done || sim.failed || sim.t > 120) newSim(Math.floor(Math.random() * 5), (seed = seed * 7 % 9973 + 1));
    }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt);
    ren.draw(sim, { dt: paused ? 0 : dt, hud: mode === 'play' || DEMO, inset: mode === 'play' || DEMO, safeT: 0 });
    requestAnimationFrame(frame);
  }

  if (DEMO) {
    hideAll(); mode = 'demo'; attract = true;
    const ff = +qs.get('ff') || 0;
    for (let t = 0; t < ff && !sim.done && !sim.failed; t += 1 / 60) { const c = Sim.autopilot(sim, 'good', apMem); apMem = c.mem; sim.input = c; sim.step(1 / 60); }
    sim.events.length = 0;
  } else goTitle();
  requestAnimationFrame(frame);
  window.__bc = { get sim() { return sim; }, get mode() { return mode; } };

  // ---------- ?test: in-page self-test of the UI flow (results in <pre id="testOut">) ----------
  if (qs.has('test')) {
    const out = [], ok = (c, n) => out.push((c ? 'ok   ' : 'FAIL ') + n);
    const vis = id => !$(id).hidden;
    const wait = ms => { for (let t = 0; t < ms; t += 1000 / 60) update(1 / 60); return Promise.resolve(); };
    audio.init = () => {}; // synthetic clicks are not user gestures
    const key = (k, type) => window.dispatchEvent(new KeyboardEvent(type || 'keydown', { key: k }));
    (async () => {
      try {
        ok(mode === 'title' && vis('title'), 'title shown');
        $('btnHow').click(); ok(vis('how'), 'how-to panel'); document.querySelector('#how .back').click(); ok(vis('title'), 'back to title');
        $('btnLegs').click(); ok($('legList').children.length === 5, 'leg list has 5 legs'); document.querySelector('#legs .back').click();
        $('btnStart').click(); ok(mode === 'brief' && vis('brief') && /Pax River/.test($('briefName').textContent), 'briefing leg 1');
        $('btnFly').click(); ok(mode === 'play' && !$('topbar').hidden, 'flying');
        const z0 = sim.rec.e[2], x0 = sim.rec.e[0];
        key('r'); key('r', 'keyup'); key('r'); key('r', 'keyup'); key('r'); key('r', 'keyup');
        key('d'); await wait(400); key('d', 'keyup');
        await wait(3500);
        ok(sim.rec.e[2] < z0 - 0.5 && Math.abs(thr - 0.625) < 1e-6, 'three throttle notches close on the tanker (' + (z0 - sim.rec.e[2]).toFixed(2) + ' m)');
        ok(sim.rec.e[0] > x0 + 0.05, 'right stick slides the jet right');
        key('p'); ok(paused && vis('paused'), 'pause'); key('p'); ok(!paused, 'resume');
        // force a completed leg -> debrief -> next leg
        sim.fuel = sim.leg.goal - 1; sim.coupled = true; sim.flowing = true; sim.stats.attempts = 1; sim.stats.contactKt = 2.5;
        sim.done = true; sim.emit('done', 'Fuel on board.');
        await wait(2300);
        ok(mode === 'debrief' && vis('debrief') && /\u2605/.test($('dbStars').textContent), 'debrief with stars');
        $('btnNext').click(); ok(mode === 'brief' && /Buddy/.test($('briefName').textContent), 'next leg briefing');
        $('btnFly').click();
        sim._break('Test break.'); await wait(2000);
        ok(mode === 'debrief' && /Test break/.test($('dbLine').textContent) && $('btnNext').textContent === 'Retry', 'failure debrief + retry');
        // jump to the last leg in ferry mode and finish
        for (let i = 0; i < 4; i++) ferryRun[i] = { stars: 2, line: 'test' };
        legIdx = 4; ferry = true; $('btnNext').click(); ok(/Bingo/.test($('briefName').textContent), 'bingo briefing');
        $('btnFly').click(); sim.done = true; sim.stats.attempts = 1; sim.stats.contactKt = 2.5; await wait(2000);
        $('btnNext').click(); ok(mode === 'finish' && $('finList').children.length === 5, 'finish logbook');
        key('m'); ok(opts.muted === true, 'mute toggles'); key('m');
        // every leg renders a few frames in play without throwing
        for (let i = 0; i < 5; i++) { legIdx = i; fly(); await wait(250); ok(Number.isFinite(sim.p[sim.tk.segs][0]), 'leg ' + (i + 1) + ' runs'); }
        goTitle();
      } catch (e) { ok(false, 'exception: ' + e.message); }
      const pre = document.createElement('pre'); pre.id = 'testOut'; pre.textContent = out.join('\n') + '\n' + (out.some(l => l.startsWith('FAIL')) ? 'SELFTEST FAIL' : 'SELFTEST PASS');
      document.body.appendChild(pre);
    })();
  }
})();
