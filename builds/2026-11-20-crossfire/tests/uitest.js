// in-page UI test: ?uitest (headless Edge, result written to document.title)
(function () {
  const C = window.CROSSFIRE, G = C.G, log = [];
  const ok = (c, m) => log.push((c ? 'ok ' : 'FAIL ') + m);
  function pe(el, type, fx, fy, cw) { // fx,fy in canvas internal coords
    const r = el.getBoundingClientRect(), k = r.width / cw;
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: r.left + fx * k, clientY: r.top + fy * k }));
  }
  const dial = document.getElementById('dial'), leaf = document.getElementById('leaf');
  dial.setPointerCapture = leaf.setPointerCapture = () => {};
  document.getElementById('overlay').classList.remove('show');
  C.loadLevel(1); document.getElementById('overlay').classList.remove('show');
  const dpt = a => [180 + 130 * Math.sin(a * Math.PI / 180), 180 - 130 * Math.cos(a * Math.PI / 180)];
  ok(G.plan.beams.length === 0 && !G.ev.allPass, 'empty plan does not pass');
  let p = dpt(270); pe(dial, 'pointerdown', p[0], p[1], 360); pe(dial, 'pointerup', p[0], p[1], 360);
  ok(G.plan.beams.length === 1 && G.plan.beams[0].angle === 270, 'tap ring adds beam at 270');
  const b = G.plan.beams[0], s0 = JSON.stringify(b.segs);
  // drag the right leaf edge far out then back
  const u2x = u => 14 + (u + 20) / 40 * 872;
  pe(leaf, 'pointerdown', u2x(b.segs[0].b), 100, 900); pe(leaf, 'pointermove', u2x(b.segs[0].b) - 100, 100, 900); pe(leaf, 'pointerup', 0, 0, 900);
  ok(JSON.stringify(b.segs) !== s0, 'dragging a leaf edge changes the window');
  // drag the beam around on the dial
  p = dpt(270); pe(dial, 'pointerdown', p[0], p[1], 360); p = dpt(300); pe(dial, 'pointermove', p[0], p[1], 360); pe(dial, 'pointerup', p[0], p[1], 360);
  ok(b.angle === 300, 'dragging the dot rotates the beam to ' + b.angle);
  document.getElementById('btnEnergy').click(); ok(b.energy === 15, 'energy toggles');
  b.segs[0].a = -5; b.segs[0].b = 5; pe(leaf, 'pointerdown', u2x(0), 100, 900); pe(leaf, 'pointerup', 0, 0, 900);
  document.getElementById('btnSplit').click(); ok(b.segs.length === 2, 'split makes 2 segments');
  document.getElementById('btnUnsplit').click(); ok(b.segs.length === 1, 'remove segment');
  document.getElementById('btnDel').click(); ok(G.plan.beams.length === 0, 'remove beam');
  for (let i = 0; i < 8; i++) { p = dpt(i * 40); pe(dial, 'pointerdown', p[0], p[1], 360); pe(dial, 'pointerup', p[0], p[1], 360); }
  ok(G.plan.beams.length === 6, 'beam cap is 6');
  document.title = 'UITEST ' + (log.some(l => l.startsWith('FAIL')) ? 'FAILED' : 'PASSED') + ' | ' + log.join(' ; ');
})();
