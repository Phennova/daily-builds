// dev harness: where do things land on screen? node tests/layout.js [leg] [W] [H]
const Sim = require('../sim.js');
const R = require('../render.js').BasketRenderer;
const leg = +(process.argv[2] || 0), W = +(process.argv[3] || 1280), H = +(process.argv[4] || 720);
const ren = new R({ getContext: () => ({}) }); ren.resize(W, H, 1);
const s = new Sim(leg, 7); let mem = {};
const f = a => Number.isFinite(a[0]) ? '(' + a[0].toFixed(0) + ',' + a[1].toFixed(0) + ' d' + a[2].toFixed(1) + ')' : 'offscreen';
for (let T = 0; T <= 40; T += 1 / 60) {
  if (Math.abs(T % 5) < 1 / 120 || s.coupled && !s._shown) {
    if (s.coupled) s._shown = true;
    const cam = ren._cam(s), n = s.tk.segs, G = Sim.GEOM, e = s.rec.e;
    const root = [e[0] + G.PROBE_ROOT[0], e[1] + G.PROBE_ROOT[1], e[2] + G.PROBE_ROOT[2]];
    console.log('t=' + T.toFixed(1), s.coupled ? 'PLUG' : '', 'f=' + cam.f.toFixed(0),
      'anchor', f(ren.proj(cam, s.tk.anchor)), 'basket', f(ren.proj(cam, s.p[n])), 'tip', f(ren.proj(cam, s.probeTip())),
      'root', f(ren.proj(cam, root)), 'tankNose', f(ren.proj(cam, [0, 0, -30])), 'tail', f(ren.proj(cam, [0, 10, 18])),
      'wingtipL', f(ren.proj(cam, [-24, 0.3, 5])), 'wingtipR', f(ren.proj(cam, [24, 0.3, 5])));
  }
  const c = Sim.autopilot(s, 'good', mem); mem = c.mem; s.input = c; s.step(1 / 60);
  if (s.done) { console.log('done', T.toFixed(1)); break; }
}
