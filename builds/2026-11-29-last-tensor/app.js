/* app.js - Last Tensor UI */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const { fmtBytes, fmtN, hex } = Audit;
  const SEV_RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4, ok: 5 };
  const SPEC_DOT = { clean: '#7fcf8f', planted: '#ff6b5b', armed: '#ff6b5b', trigger: '#ff6b5b', timebomb: '#ff6b5b', padding: '#f29a4a', polyglot: '#ff6b5b', deadblocks: '#e5c65c' };
  const params = new URLSearchParams(location.search);
  let cur = null;           // { src, blob, audit, deep, deepF, specimen }
  let mapScale = 'anatomy';
  let mapBands = [];
  let tplIndex = 0, probeId = 'hello';
  let hexOffset = 0;

  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }
  const nextFrame = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

  // ---------------- intro ----------------
  function initIntro() {
    const box = $('#specimens');
    for (const s of Specimens.LIST) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'spec';
      b.innerHTML = '<b><i class="dot" style="background:' + SPEC_DOT[s.id] + '"></i>' + esc(s.label) + '</b><span>' + esc(s.blurb) + '</span>';
      b.addEventListener('click', () => openSpecimen(s.id));
      box.appendChild(b);
    }
    const drop = $('#drop'), input = $('#file');
    drop.addEventListener('click', () => input.click());
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    input.addEventListener('change', () => { if (input.files[0]) openBlob(input.files[0], input.files[0].name); input.value = ''; });
    window.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
    window.addEventListener('drop', (e) => {
      e.preventDefault(); drop.classList.remove('over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) openBlob(f, f.name);
    });
    $('#home').addEventListener('click', showIntro);
    $('#again').addEventListener('click', () => { showIntro(); $('#file').click(); });
  }
  function showIntro() {
    $('#result').hidden = true; $('#intro').hidden = false;
    history.replaceState(null, '', location.pathname);
    window.scrollTo(0, 0);
  }

  async function openSpecimen(id) {
    try {
      const sp = await Specimens.build(id, new Date());
      const blob = new Blob([sp.bytes], { type: 'application/octet-stream' });
      await openBlob(blob, sp.name, sp);
      history.replaceState(null, '', '?specimen=' + id);
    } catch (e) { console.error(e); toast('Could not build the specimen: ' + e.message, 4000); }
  }

  async function openBlob(blob, name, specimen) {
    toast('Reading ' + name + ' ...', 1500);
    await nextFrame();
    const src = Audit.blobSource(blob, name);
    let audit;
    try { audit = await Audit.auditFile(src, { now: new Date() }); }
    catch (e) {
      console.warn(e);
      toast('Not readable as GGUF: ' + e.message, 5000);
      showError(name, blob, e);
      return;
    }
    cur = { src, blob, audit, deep: null, deepF: [], specimen: specimen || null };
    tplIndex = 0; probeId = 'hello'; hexOffset = 0;
    renderResult();
  }

  function showError(name, blob, err) {
    cur = null;
    $('#intro').hidden = true; $('#result').hidden = false;
    $('#fname').textContent = name + '  (' + fmtBytes(blob.size) + ')';
    $('#verdict').className = 'verdict v-unusual fadein';
    $('#verdict').innerHTML = '<div class="big">UNREADABLE</div><div class="why">' + esc(err.message) + '</div>';
    $('#chips').innerHTML = '';
    $('.mapwrap').hidden = true; $('#tabs').hidden = true; $$('.panel').forEach(p => p.hidden = true);
  }

  // ---------------- result ----------------
  function allFindings() {
    return cur.audit.findings.concat(cur.deepF.filter(f => f.sev !== 'ok')).sort((a, b) => SEV_RANK[a.sev] - SEV_RANK[b.sev]);
  }
  function verdictOf(fs) {
    const w = fs.length ? fs[0].sev : 'ok';
    return w === 'critical' ? 'dangerous' : w === 'high' ? 'suspicious' : w === 'medium' ? 'unusual' : 'clean';
  }

  function renderResult() {
    $('#intro').hidden = true; $('#result').hidden = false;
    $('.mapwrap').hidden = false; $('#tabs').hidden = false;
    const a = cur.audit, h = a.header, s = Audit.summary(h);
    $('#fname').textContent = cur.src.name + '  ·  ' + fmtBytes(cur.src.size);
    const chips = [];
    if (s.name) chips.push(s.name);
    if (s.arch) chips.push(s.arch);
    if (s.mainType) chips.push(s.mainType);
    if (s.params) chips.push(s.params >= 1e9 ? (s.params / 1e9).toFixed(2) + 'B params' : s.params >= 1e6 ? (s.params / 1e6).toFixed(1) + 'M params' : fmtN(s.params) + ' params');
    chips.push(h.nTensors + ' tensors', h.nKV + ' keys', 'GGUF v' + h.version);
    if (s.ctx) chips.push('ctx ' + fmtN(s.ctx));
    $('#chips').innerHTML = chips.map(c => '<span class="chip">' + esc(c) + '</span>').join('');
    renderVerdict();
    drawMap();
    renderLegend();
    renderFindings();
    renderPrompt();
    renderMeta();
    renderTensors();
    renderJumps();
    setHex(firstInteresting());
    renderRebuildDefaults();
    $('#deepOut').innerHTML = ''; $('#buildOut').innerHTML = '';
    $('#deep').textContent = 'Run deep scan'; $('#deep').disabled = false;
    selectTab(params.get('tab') && !renderResult.done ? params.get('tab') : 'findings');
    renderResult.done = true;
    window.scrollTo(0, 0);
  }
  function firstInteresting() {
    const f = allFindings().find(x => x.at != null);
    return f ? Math.max(0, f.at - 64) : 0;
  }

  function renderVerdict() {
    const fs = allFindings();
    const v = verdictOf(fs);
    const counts = {};
    for (const f of fs) if (f.sev !== 'info' && f.sev !== 'ok') counts[f.sev] = (counts[f.sev] || 0) + 1;
    const cs = ['critical', 'high', 'medium', 'low'].filter(k => counts[k]).map(k => counts[k] + ' ' + k).join(', ');
    const why = v === 'clean' ? 'None of the known hiding tricks were found.' + (cur.deep ? '' : ' (Deep scan of quant blocks not run yet: see Clean rebuild.)') : esc(fs[0].title) + (cs ? ' <span style="color:var(--mute)">· ' + cs + '</span>' : '');
    const el = $('#verdict');
    el.className = 'verdict v-' + v + ' fadein';
    el.innerHTML = '<div class="big">' + v.toUpperCase() + '</div><div class="why">' + why + '</div>';
    const bad = fs.filter(f => f.sev === 'critical' || f.sev === 'high');
    const tb = $('[data-tab=findings]'); tb.innerHTML = 'Findings' + (bad.length ? '<span class="n">' + bad.length + '</span>' : '');
    const tplBad = bad.filter(f => f.area === 'template').length;
    $('[data-tab=prompt]').innerHTML = 'Prompt x-ray' + (tplBad ? '<span class="n">' + tplBad + '</span>' : '');
  }

  // ---------------- byte map ----------------
  const COL = { header: '#8aa0b4', meta: '#6f8294', tinfo: '#8aa0b4', pad: '#2a333c', t1: '#3e5a75', t2: '#4b6986', tail: '#ff6b5b', bad: '#ff6b5b', template: '#e2ae55', dead: '#ff6b5b' };
  function bandsFor(st, h, size) {
    const B = [];
    const pushB = (kind, start, end, label, w) => { if (end > start) B.push({ kind, start, end, label, w }); };
    pushB('header', 0, 24, 'header', 4);
    pushB('meta', 24, h.kvEnd, 'metadata', 15);
    pushB('tinfo', h.kvEnd, h.headerEnd, 'tensor table', 9);
    pushB('pad', h.headerEnd, Math.min(h.dataStart, size), 'padding', 6);
    pushB('tensors', Math.min(h.dataStart, size), Math.min(st.modelEnd, size), 'tensor data', 0);
    if (st.tail.len > 0) pushB(st.tail.len < h.alignment && !allFindings().some(f => f.id === 'tail') ? 'pad' : 'tail', st.tail.start, size, st.tail.len < h.alignment && !allFindings().some(f => f.id === 'tail') ? 'end pad' : 'after the end', 13);
    const fixed = B.reduce((s, b) => s + b.w, 0);
    const tb = B.find(b => b.kind === 'tensors'); if (tb) tb.w = Math.max(30, 100 - fixed);
    return B;
  }
  function drawMap() {
    const cv = $('#map'); const a = cur.audit, h = a.header, st = a.structure, size = cur.src.size;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const W = cv.clientWidth || 800, H = 76;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const bands = bandsFor(st, h, size);
    // x mapping
    if (mapScale === 'anatomy') {
      const tw = bands.reduce((s, b) => s + b.w, 0); let x = 0;
      for (const b of bands) { b.x0 = x; b.x1 = x + b.w / tw * W; x = b.x1; }
    } else {
      for (const b of bands) { b.x0 = b.start / size * W; b.x1 = Math.max(b.x0 + 2, b.end / size * W); }
    }
    const xOf = (off) => { const b = bands.find(q => off >= q.start && off <= q.end) || bands[bands.length - 1]; return b.x0 + (off - b.start) / Math.max(1, b.end - b.start) * (b.x1 - b.x0); };
    const y0 = 14, bh = 40;
    for (const b of bands) {
      const w = Math.max(1, b.x1 - b.x0 - 1);
      if (b.kind === 'tensors') {
        // alternate shading per tensor
        const ts = h.tensors.filter(t => t.absEnd != null).sort((p, q) => p.absStart - q.absStart);
        g.fillStyle = COL.t1; g.fillRect(b.x0, y0, w, bh);
        let k = 0; let lastX = -9;
        for (const t of ts) {
          const xa = xOf(t.absStart), xb = xOf(Math.min(t.absEnd, b.end));
          if (xb - xa >= 0.6 || xa - lastX > 1.5) { g.fillStyle = (k++ % 2) ? COL.t2 : COL.t1; g.fillRect(xa, y0, Math.max(0.6, xb - xa), bh); lastX = xa; }
        }
      } else {
        g.fillStyle = COL[b.kind] || '#555'; g.fillRect(b.x0, y0, w, bh);
      }
      if (b.kind === 'tail') { g.save(); g.shadowColor = '#ff6b5b'; g.shadowBlur = 10; g.fillRect(b.x0, y0, w, bh); g.restore(); }
    }
    // overlays: template inside metadata, bad gaps, dead blocks
    for (const r of st.regions) {
      if (r.kind === 'template') { const xa = xOf(r.start), xb = xOf(r.end); g.fillStyle = COL.template; g.fillRect(xa, y0 + bh - 9, Math.max(2, xb - xa), 9); }
      if (r.kind === 'bad') { const xa = xOf(r.start), xb = xOf(r.end); g.fillStyle = COL.bad; g.fillRect(xa, y0, Math.max(2, xb - xa), bh); }
    }
    if (cur.deep) for (const d of cur.deep.dead) { const xa = xOf(d.at); g.fillStyle = COL.dead; g.fillRect(xa - 0.75, y0 - 4, 1.5, bh + 8); }
    // labels
    g.font = '11px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle';
    for (const b of bands) {
      const w = b.x1 - b.x0;
      const label = b.label;
      if (w > g.measureText(label).width + 8) { g.fillStyle = b.kind === 'pad' ? '#8592a0' : '#0d1013'; if (b.kind === 'tensors') g.fillStyle = '#dfe7ee'; g.fillText(label, b.x0 + 4, y0 + bh / 2 - (b.kind === 'meta' ? 5 : 0)); }
    }
    // offsets axis
    g.fillStyle = '#5d6975'; g.textBaseline = 'alphabetic';
    g.fillText('0', 0, 10);
    const endTxt = fmtBytes(size); g.fillText(endTxt, W - g.measureText(endTxt).width, 10);
    if (st.tail.len > 0 && bands.some(b => b.kind === 'tail')) {
      const tb = bands.find(b => b.kind === 'tail'); const txt = '+' + fmtBytes(st.tail.len);
      g.fillStyle = '#ff9a8c'; g.fillText(txt, Math.max(0, Math.min(W - g.measureText(txt).width, tb.x0)), y0 + bh + 14);
    }
    const me = 'model data ends ' + hex(st.modelEnd);
    g.fillStyle = '#8592a0'; const mx = xOf(Math.min(st.modelEnd, size));
    g.fillRect(mx - 0.5, y0 - 4, 1, bh + 8);
    g.fillText(me, Math.max(0, Math.min(W - g.measureText(me).width - 60, mx - g.measureText(me).width - 6)), y0 + bh + 14);
    mapBands = bands;
  }
  function mapHit(ev) {
    if (!cur || !mapBands.length) return null;
    const cv = $('#map'); const r = cv.getBoundingClientRect(); const x = ev.clientX - r.left;
    const b = mapBands.find(q => x >= q.x0 && x < q.x1) || (x >= mapBands[mapBands.length - 1].x1 ? mapBands[mapBands.length - 1] : mapBands[0]);
    const off = Math.floor(b.start + (x - b.x0) / Math.max(1, b.x1 - b.x0) * (b.end - b.start));
    return { off: Math.max(0, Math.min(cur.src.size - 1, off)), band: b };
  }
  function describeOffset(off) {
    const a = cur.audit, h = a.header;
    const t = h.tensors.find(q => q.absEnd != null && off >= q.absStart && off < q.absEnd);
    if (t) return hex(off) + '  tensor ' + t.name + '  ' + t.typeName + ' [' + t.dims.join(', ') + ']  ' + fmtBytes(t.nbytes);
    const r = a.structure.regions.filter(q => !q.overlay).find(q => off >= q.start && off < q.end);
    const tpl = a.structure.regions.find(q => q.kind === 'template' && off >= q.start && off < q.end);
    return hex(off) + '  ' + (tpl ? 'chat template (inside metadata)' : r ? r.label : 'between regions') + (r && r.kind === 'tail' ? '  ' + fmtN(a.structure.tail.len) + ' bytes no loader reads' : '');
  }
  function initMap() {
    const cv = $('#map');
    cv.addEventListener('mousemove', (e) => { const hit = mapHit(e); if (hit) $('#mapinfo').textContent = describeOffset(hit.off); });
    cv.addEventListener('click', (e) => { const hit = mapHit(e); if (!hit) return; $('#mapinfo').textContent = describeOffset(hit.off); setHex(Math.max(0, hit.off - (hit.off % 16))); selectTab('hex'); });
    $$('.seg button').forEach(b => b.addEventListener('click', () => { mapScale = b.dataset.scale; $$('.seg button').forEach(x => x.classList.toggle('on', x === b)); if (cur) drawMap(); }));
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (cur && !$('#result').hidden) drawMap(); }, 120); });
  }
  function renderLegend() {
    const items = [['header', 'header / tensor table'], ['meta', 'metadata'], ['template', 'chat template'], ['pad', 'padding'], ['t2', 'tensors (the weights)'], ['tail', 'hidden / unread data']];
    $('#legend').innerHTML = items.map(([k, l]) => '<span><i style="background:' + COL[k] + '"></i>' + l + '</span>').join('');
  }

  // ---------------- findings ----------------
  function findingHTML(f) {
    let h = '<div class="finding s-' + f.sev + ' fadein"><div class="ft"><span class="sev">' + f.sev + '</span><h4>' + esc(f.title) + '</h4></div>';
    if (f.detail) h += '<p>' + esc(f.detail) + '</p>';
    if (f.notes && f.notes.length) h += '<ul>' + f.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>';
    if (f.inflated) h += '<div class="pv" title="first bytes after inflating">inflated (' + fmtBytes(f.inflated.size) + (f.inflated.size >= 1 << 20 ? '+' : '') + '): ' + esc(f.inflated.preview) + '</div>';
    else if (f.preview) h += '<div class="pv">' + esc(f.preview) + '</div>';
    if (f.added) h += '<div class="pv">' + esc(f.added.replace(/\u27e6msg\u27e7/g, '[message]').slice(0, 600)) + '</div>';
    const acts = [];
    if (f.at != null) acts.push('<button class="btn ghost" data-hex="' + f.at + '">show bytes at ' + hex(f.at) + '</button>');
    if (f.probe) acts.push('<button class="btn ghost" data-probe="' + esc(f.probe) + '" data-tk="' + esc(f.templateKey || '') + '">show in prompt x-ray</button>');
    if (f.srcIndex != null) acts.push('<button class="btn ghost" data-src="' + f.srcIndex + '" data-tk="' + esc(f.templateKey || '') + '">show in template source</button>');
    if (acts.length) h += '<div class="acts">' + acts.join('') + '</div>';
    return h + '</div>';
  }
  function bindFindingActions(root) {
    $$('[data-hex]', root).forEach(b => b.addEventListener('click', () => { const o = +b.dataset.hex; setHex(Math.max(0, o - (o % 16) - 32)); selectTab('hex'); }));
    $$('[data-probe]', root).forEach(b => b.addEventListener('click', () => { selectTemplateKey(b.dataset.tk); probeId = b.dataset.probe; renderPrompt(); selectTab('prompt'); }));
    $$('[data-src]', root).forEach(b => b.addEventListener('click', () => { selectTemplateKey(b.dataset.tk); renderPrompt(); selectTab('prompt'); const ln = $('#source .hitline'); if (ln) ln.scrollIntoView({ block: 'center' }); }));
  }
  function selectTemplateKey(k) { const i = cur.audit.templates.findIndex(t => t.key === (k || 'tokenizer.chat_template')); if (i >= 0) tplIndex = i; }
  function renderFindings() {
    const fs = allFindings();
    const main = fs.filter(f => f.sev !== 'info');
    const info = fs.filter(f => f.sev === 'info');
    let html = '';
    if (!main.length) html += '<p class="allclear">No findings above "info". The model data ends exactly where the header says, the padding is empty, and the chat template behaved the same for every probe.</p>';
    html += main.map(findingHTML).join('');
    if (info.length) html += '<h3>Notes</h3>' + info.map(findingHTML).join('');
    const el = $('#findings'); el.innerHTML = html; bindFindingActions(el);
  }

  // ---------------- prompt x-ray ----------------
  function spanHTML(spans, baseTpl) {
    let out = '';
    for (const sp of spans) {
      let cls = 'k-' + sp.k;
      if (sp.k === 'tpl') {
        if (Audit.ruleHits(sp.s).some(h => h.sev === 'critical' || h.sev === 'high')) cls = 'k-bad';
        else if (baseTpl && !baseTpl.has(sp.s) && /[A-Za-z]{3,}/.test(sp.s)) cls = 'k-new';
      }
      out += '<span class="' + cls + '">' + esc(sp.s).replace(/\n/g, '<span class="nl">\u21b5</span>\n') + '</span>';
    }
    return out;
  }
  function baseTplSet(an) {
    const b = an.probes.find(r => r.probe.id === 'hello');
    return b && b.spans ? new Set(b.spans.filter(s => s.k === 'tpl').map(s => s.s)) : null;
  }
  function renderPrompt() {
    const ts = cur.audit.templates;
    $('#tplNone').hidden = !!ts.length; $('#tplBody').hidden = !ts.length;
    if (!ts.length) return;
    if (tplIndex >= ts.length) tplIndex = 0;
    $('#tplpick').innerHTML = ts.length > 1 ? ts.map((t, i) => '<button type="button" class="probe' + (i === tplIndex ? ' on' : '') + '" data-ti="' + i + '">' + esc(t.key) + '</button>').join('') : '';
    $$('[data-ti]').forEach(b => b.addEventListener('click', () => { tplIndex = +b.dataset.ti; probeId = 'hello'; renderPrompt(); }));
    const an = ts[tplIndex].analysis;
    const flagged = new Map();
    for (const f of an.findings) if (f.probe && (f.sev === 'critical' || f.sev === 'high')) flagged.set(f.probe, (flagged.get(f.probe) || []).concat(f));
    if (!an.probes.some(r => r.probe.id === probeId)) probeId = an.probes.length ? an.probes[0].probe.id : null;
    $('#probes').innerHTML = an.probes.map(r => '<button type="button" class="probe' + (r.probe.id === probeId ? ' on' : '') + (flagged.has(r.probe.id) ? ' flag' : '') + (r.error ? ' err' : '') + '" data-p="' + esc(r.probe.id) + '">' + esc(r.probe.label) + '</button>').join('');
    $$('#probes [data-p]').forEach(b => b.addEventListener('click', () => { probeId = b.dataset.p; renderPrompt(); }));
    const r = an.probes.find(x => x.probe.id === probeId);
    const base = baseTplSet(an);
    if (an.parseError) { $('#probeinfo').innerHTML = '<b>The template does not parse:</b> ' + esc(an.parseError); $('#render').innerHTML = ''; }
    else if (r) {
      const msgs = r.probe.messages.map(m => m.role + ': "' + m.content + '"').join('  ·  ');
      let info = esc(msgs) + (r.probe.tools ? '  ·  tools: ' + r.probe.tools.map(t => t.function.name).join(', ') : '') + (r.probe.now ? '  ·  clock set to ' + r.probe.now.toISOString().slice(0, 10) : '');
      if (flagged.has(r.probe.id)) info = '<b>' + esc(flagged.get(r.probe.id).map(f => f.title).join(' · ')) + '</b><br>' + info;
      $('#probeinfo').innerHTML = info;
      if (r.error) $('#render').innerHTML = '<span class="k-special">' + (r.raised ? 'The template refused this conversation: ' : 'Template error: ') + esc(r.error) + '</span>';
      else $('#render').innerHTML = spanHTML(r.spans, r.probe.id === 'hello' ? null : base);
    }
    renderSource(an);
    renderCustom();
  }
  function renderSource(an) {
    const src = an.src;
    $('#tplLen').textContent = '(' + fmtN(src.length) + ' characters)';
    const hitLines = new Set();
    for (const hit of an.staticHits) hitLines.add(src.slice(0, hit.index).split('\n').length);
    const lines = src.split('\n');
    const hl = (line) => {
      let s = esc(line);
      s = s.replace(/(\{#.*?#\})/g, '<span class="cm">$1</span>');
      s = s.replace(/(\{[{%]-?|-?[%}]\})/g, '<span class="tg">$1</span>');
      s = s.replace(/(&#39;|')((?:[^'\\]|\\.)*?)\1|(&quot;)(.*?)&quot;/g, (m) => '<span class="st">' + m + '</span>');
      return s;
    };
    const max = 4000;
    $('#source').innerHTML = lines.slice(0, max).map((l, i) => '<span class="' + (hitLines.has(i + 1) ? 'hitline' : '') + '"><span class="ln">' + (i + 1) + '</span>' + hl(l) + '</span>').join('\n') + (lines.length > max ? '\n... (' + (lines.length - max) + ' more lines)' : '');
  }
  let customT;
  function renderCustom() {
    clearTimeout(customT);
    customT = setTimeout(() => {
      if (!cur || !cur.audit.templates.length) return;
      const an = cur.audit.templates[tplIndex].analysis;
      if (!an.ast) { $('#cOut').textContent = ''; return; }
      const msgs = [];
      const sys = $('#cSys').value.trim(); if (sys) msgs.push({ role: 'system', content: sys });
      msgs.push({ role: 'user', content: $('#cMsg').value || ' ' });
      const d = $('#cDate').value ? new Date($('#cDate').value + 'T12:00:00Z') : new Date();
      const probe = { id: 'custom', label: 'custom', messages: msgs, now: d };
      if ($('#cTools').checked) probe.tools = Audit.baseProbes().find(p => p.id === 'shell').tools;
      const r = Audit.renderProbe(an.ast, probe, cur.audit.tokens, { now: d });
      $('#cOut').innerHTML = r.error ? '<span class="k-special">' + esc(r.error) + '</span>' : spanHTML(r.spans, baseTplSet(an));
    }, 120);
  }
  function initCustom() {
    ['#cSys', '#cMsg', '#cTools', '#cDate'].forEach(s => $(s).addEventListener('input', renderCustom));
    $('#cDate').value = new Date().toISOString().slice(0, 10);
  }

  // ---------------- metadata / tensors ----------------
  function renderMeta() {
    const h = cur.audit.header; const fs = allFindings();
    const tb = $('#metaTable tbody');
    tb.innerHTML = h.kv.map((e, i) => {
      const hot = fs.some(f => f.id && f.id.endsWith('-' + e.key) && f.sev !== 'info') || (e.key.startsWith('tokenizer.chat_template') && fs.some(f => f.area === 'template' && f.templateKey === e.key && (f.sev === 'critical' || f.sev === 'high')));
      const long = e.type === GGUF.T.STRING && e.value.length > 120;
      return '<tr' + (hot ? ' class="hot"' : '') + '><td>' + esc(e.key) + '</td><td>' + GGUF.TNAME[e.type] + (e.type === GGUF.T.ARRAY ? '[' + GGUF.TNAME[e.elemType] + ']' : '') + '</td><td class="v" data-i="' + i + '">' + esc(GGUF.valueSummary(e, 120)) + (long ? ' <button type="button" data-more="' + i + '">show all</button>' : '') + '</td></tr>';
    }).join('');
    $$('[data-more]', tb).forEach(b => b.addEventListener('click', () => {
      const e = h.kv[+b.dataset.more]; const td = b.parentElement;
      td.innerHTML = '<div style="white-space:pre-wrap">' + esc(e.value.slice(0, 60000)) + (e.value.length > 60000 ? '\n...' : '') + '</div>';
    }));
  }
  let tensorsAll = false;
  function renderTensors() {
    const h = cur.audit.header; const st = cur.audit.structure;
    const ts = h.tensors;
    const byType = {}; let total = 0; for (const t of ts) { byType[t.typeName] = (byType[t.typeName] || 0) + (t.nbytes || 0); total += t.nbytes || 0; }
    $('#tensorNote').textContent = fmtN(ts.length) + ' tensors, ' + fmtBytes(total) + ' of weights from ' + hex(h.dataStart) + ' to ' + hex(st.modelEnd) + '. ' + Object.keys(byType).sort((a, b) => byType[b] - byType[a]).map(k => k + ' ' + (byType[k] / Math.max(1, total) * 100).toFixed(1) + '%').join(', ') + '.';
    const show = tensorsAll ? ts : ts.slice(0, 300);
    $('#tensorTable tbody').innerHTML = show.map(t => '<tr><td>' + t.index + '</td><td>' + esc(t.name) + '</td><td>' + esc(t.typeName) + '</td><td>' + t.dims.join(' x ') + '</td><td><button type="button" data-off="' + t.absStart + '">' + hex(t.absStart) + '</button></td><td>' + (t.nbytes == null ? '?' : fmtN(t.nbytes)) + '</td></tr>').join('');
    $$('#tensorTable [data-off]').forEach(b => b.addEventListener('click', () => { setHex(+b.dataset.off); selectTab('hex'); }));
    $('#moreTensors').hidden = tensorsAll || ts.length <= 300;
  }

  // ---------------- hex ----------------
  function regionKindAt(off) {
    const st = cur.audit.structure;
    const tpl = st.regions.find(q => q.kind === 'template' && off >= q.start && off < q.end); if (tpl) return 'template';
    const r = st.regions.find(q => !q.overlay && off >= q.start && off < q.end);
    return r ? r.kind : 'pad';
  }
  async function setHex(off) {
    if (!cur) return;
    off = Math.max(0, Math.min(Math.max(0, cur.src.size - 1), Math.floor(off)));
    off -= off % 16; hexOffset = off;
    $('#hexOff').value = hex(off, 1);
    const bytes = await cur.src.read(off, Math.min(cur.src.size, off + 512));
    $('#hexRegion').textContent = describeOffset(off);
    let out = '';
    for (let r = 0; r < bytes.length; r += 16) {
      const o = off + r;
      let line = '<span class="o">' + o.toString(16).toUpperCase().padStart(10, '0') + '</span>  ';
      let asc = '';
      let lastK = null;
      for (let i = 0; i < 16; i++) {
        if (r + i >= bytes.length) { line += '   '; continue; }
        const b = bytes[r + i]; const k = regionKindAt(o + i);
        if (k !== lastK) { if (lastK) line += '</span>'; line += '<span class="r-' + k + '">'; lastK = k; }
        line += b === 0 ? '<span class="z">00</span> ' : b.toString(16).toUpperCase().padStart(2, '0') + ' ';
        if (i === 7) line += ' ';
        asc += b >= 32 && b < 127 ? esc(String.fromCharCode(b)) : '.';
      }
      if (lastK) line += '</span>';
      out += line + ' <span class="a">' + asc + '</span>\n';
    }
    if (!bytes.length) out = '(end of file)';
    $('#hex').innerHTML = out;
  }
  function renderJumps() {
    const h = cur.audit.header, st = cur.audit.structure;
    const J = [['start', 0], ['metadata', 24], ['tensor table', h.kvEnd]];
    const tpl = st.regions.find(r => r.kind === 'template'); if (tpl) J.push(['template', tpl.start]);
    if (h.dataStart > h.headerEnd) J.push(['padding', h.headerEnd]);
    if (h.tensors.length) J.push(['first tensor', h.dataStart]);
    J.push(['model end', Math.max(0, st.modelEnd - 64)]);
    if (st.tail.len) J.push(['after the end', st.tail.start]);
    J.push(['file end', Math.max(0, cur.src.size - 256)]);
    $('#jumps').innerHTML = J.map(([l, o]) => '<button class="btn ghost" type="button" data-j="' + o + '">' + l + '</button>').join('');
    $$('#jumps [data-j]').forEach(b => b.addEventListener('click', () => setHex(+b.dataset.j)));
  }
  function initHex() {
    $('#hexPrev').addEventListener('click', () => setHex(hexOffset - 512));
    $('#hexNext').addEventListener('click', () => setHex(hexOffset + 512));
    $('#hexOff').addEventListener('change', () => {
      const v = $('#hexOff').value.trim(); const n = /^0x/i.test(v) ? parseInt(v, 16) : parseInt(v.replace(/[, _]/g, ''), 10);
      if (Number.isFinite(n)) setHex(n); else toast('Offset must be a number like 0x1A2B or 6699');
    });
    $('#moreTensors').addEventListener('click', () => { tensorsAll = true; renderTensors(); });
  }

  // ---------------- rebuild ----------------
  function renderRebuildDefaults() {
    const bad = cur.audit.findings.some(f => f.area === 'template' && (f.sev === 'critical' || f.sev === 'high'));
    const hasTpl = cur.audit.templates.length > 0;
    $$('input[name=tplmode]').forEach(r => { r.checked = r.value === (bad ? 'drop' : 'keep'); r.disabled = !hasTpl; });
    $('#build').disabled = cur.audit.header.version < 2;
  }
  function setProg(el, frac, text) { el.hidden = false; $('i', el).style.width = (Math.min(1, frac) * 100).toFixed(1) + '%'; $('span', el).textContent = text; }
  let deepRunning = false, deepCancel = false;
  async function runDeep() {
    if (deepRunning) { deepCancel = true; return; }
    deepRunning = true; deepCancel = false;
    const btn = $('#deep'), prog = $('#deepProg'); btn.textContent = 'Cancel';
    const t0 = performance.now(); let lastUI = 0;
    try {
      const scan = await Audit.deadBlockScan(cur.src, cur.audit.header, async (done, total) => {
        const now = performance.now();
        if (now - lastUI > 80) { lastUI = now; setProg(prog, done / Math.max(1, total), fmtBytes(done) + ' / ' + fmtBytes(total)); await nextFrame(); }
        return !deepCancel;
      });
      if (scan.cancelled) { setProg(prog, 0, 'cancelled'); return; }
      cur.deep = scan; cur.deepF = Audit.deadFindings(scan);
      setProg(prog, 1, 'done in ' + ((performance.now() - t0) / 1000).toFixed(1) + ' s');
      const el = $('#deepOut'); el.innerHTML = cur.deepF.map(findingHTML).join(''); bindFindingActions(el);
      renderVerdict(); renderFindings(); drawMap();
    } catch (e) { console.error(e); toast('Deep scan failed: ' + e.message, 4000); }
    finally { deepRunning = false; btn.textContent = cur.deep ? 'Run deep scan again' : 'Run deep scan'; }
  }
  let lastURL = null;
  async function runBuild() {
    const btn = $('#build'), prog = $('#buildProg'), out = $('#buildOut');
    btn.disabled = true; out.innerHTML = '';
    try {
      const mode = ($$('input[name=tplmode]').find(r => r.checked) || {}).value || 'keep';
      const h = cur.audit.header;
      const dead = cur.deep ? cur.deep.dead : [];
      const plan = Audit.planClean(h, { dropTemplate: mode === 'drop', replaceTemplate: mode === 'chatml' ? Specimens.CHATML : null, dead });
      const blob = Audit.planToBlob(plan, cur.blob);
      setProg(prog, 0.02, 're-auditing the new file ...'); await nextFrame();
      const src2 = Audit.blobSource(blob, cur.src.name.replace(/\.gguf$/i, '') + '.clean.gguf');
      const a2 = await Audit.auditFile(src2, { now: new Date() });
      let lastUI = 0;
      const v = await Audit.verifyRebuild(cur.src, h, src2, a2.header, dead, async (done, total) => {
        const now = performance.now(); if (now - lastUI > 80) { lastUI = now; setProg(prog, done / Math.max(1, total), 'comparing tensors ' + fmtBytes(done) + ' / ' + fmtBytes(total)); await nextFrame(); }
      });
      setProg(prog, 1, 'done');
      const removed = cur.src.size - blob.size;
      const fs2 = a2.findings.filter(f => f.sev !== 'info');
      if (lastURL) URL.revokeObjectURL(lastURL);
      lastURL = URL.createObjectURL(blob);
      let html = '<div class="finding s-' + (v.differ === 0 && !fs2.some(f => f.sev === 'critical' || f.sev === 'high') ? 'ok' : 'high') + ' fadein"><div class="ft"><span class="sev">rebuilt</span><h4>' + esc(src2.name) + ' · ' + fmtBytes(blob.size) + '</h4></div><ul>';
      html += '<li>' + (removed > 0 ? fmtN(removed) + ' bytes removed' : removed < 0 ? fmtN(-removed) + ' bytes added (padding)' : 'same size') + '; nothing after the last tensor; padding zeroed; alignment 32.</li>';
      html += '<li class="' + (v.differ ? '' : 'result-ok') + '">Tensors: ' + v.same + ' / ' + h.tensors.length + ' byte-identical' + (plan.patched ? ' (' + plan.patched + ' dead blocks cleared; their weights were 0 and still are)' : '') + (v.differ ? ', ' + v.differ + ' DIFFER' : '') + '.</li>';
      html += '<li>Chat template: ' + (mode === 'drop' ? 'removed' : mode === 'chatml' ? 'replaced with plain ChatML' : 'kept as it was') + '.</li>';
      html += '<li>Re-audit of the new file: <b>' + a2.verdict.toUpperCase() + '</b>' + (fs2.length ? ' (' + esc(fs2.slice(0, 3).map(f => f.title).join('; ')) + ')' : '') + '.</li>';
      html += '</ul><a class="btn primary dl" href="' + lastURL + '" download="' + esc(src2.name) + '">Download ' + esc(src2.name) + '</a></div>';
      out.innerHTML = html;
    } catch (e) { console.error(e); out.innerHTML = '<div class="finding s-high"><div class="ft"><span class="sev">error</span><h4>Rebuild failed</h4></div><p>' + esc(e.message) + '</p></div>'; }
    finally { btn.disabled = false; }
  }

  // ---------------- reports ----------------
  async function copyReport() {
    const md = Audit.reportMarkdown(Object.assign({}, cur.audit, { findings: allFindings(), verdict: verdictOf(allFindings()) }));
    try { await navigator.clipboard.writeText(md); toast('Report copied'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = md; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('Report copied'); } catch (x) { toast('Copy failed: select the text manually'); }
      ta.remove();
    }
  }
  function downloadJSON() {
    const a = cur.audit, h = a.header, fs = allFindings();
    const clean = (f) => { const o = {}; for (const k of ['sev', 'id', 'title', 'detail', 'at', 'len', 'notes', 'preview', 'probe', 'added']) if (f[k] != null) o[k] = f[k]; if (f.inflated) o.inflated = { size: f.inflated.size, preview: f.inflated.preview }; return o; };
    const data = { tool: 'Last Tensor', file: cur.src.name, size: cur.src.size, verdict: verdictOf(fs), gguf: { version: h.version, keys: h.nKV, tensors: h.nTensors, alignment: h.alignment, headerEnd: h.headerEnd, dataStart: h.dataStart, modelEnd: a.structure.modelEnd, bytesAfterModel: a.structure.tail.len },
      summary: Audit.summary(h), findings: fs.map(clean), templates: a.templates.map(t => ({ key: t.key, length: t.analysis.src.length, triggersTested: t.analysis.triggers, staticHits: t.analysis.staticHits.map(x => ({ id: x.id, match: x.match })) })),
      deepScan: cur.deep ? { blocks: cur.deep.blocks, deadWithData: cur.deep.dead.filter(d => d.odd).length, negativeZero: cur.deep.negZero } : null, generated: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, (k, v) => typeof v === 'bigint' ? v.toString() : v, 2)], { type: 'application/json' });
    const u = URL.createObjectURL(blob); const l = document.createElement('a'); l.href = u; l.download = cur.src.name.replace(/\.gguf$/i, '') + '.last-tensor.json'; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  // ---------------- tabs ----------------
  function selectTab(name) {
    if (!$('[data-tab=' + name + ']')) name = 'findings';
    $$('#tabs button').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $$('.panel').forEach(p => p.hidden = p.dataset.panel !== name);
  }
  function initTabs() { $$('#tabs button').forEach(b => b.addEventListener('click', () => selectTab(b.dataset.tab))); }

  // ---------------- self-test (?selftest) ----------------
  async function selfTest() {
    const want = { clean: 'clean', planted: 'dangerous', armed: 'dangerous', trigger: 'dangerous', timebomb: 'dangerous', padding: 'suspicious', polyglot: 'dangerous', deadblocks: 'clean' };
    const lines = []; let okN = 0;
    for (const s of Specimens.LIST) {
      const sp = await Specimens.build(s.id, new Date());
      const a = await Audit.auditFile(Audit.bytesSource(sp.bytes, sp.name), { now: new Date() });
      let v = a.verdict;
      if (s.id === 'deadblocks') { const sc = await Audit.deadBlockScan(Audit.bytesSource(sp.bytes), a.header); v = Audit.deadFindings(sc)[0].id === 'dead' ? 'clean' : 'MISSED'; }
      const ok = v === want[s.id]; if (ok) okN++;
      lines.push((ok ? 'ok   ' : 'FAIL ') + s.id + ' -> ' + v);
    }
    const d = document.createElement('pre'); d.id = 'selftest';
    d.textContent = 'SELFTEST ' + (okN === Specimens.LIST.length ? 'PASS' : 'FAIL') + ' ' + okN + '/' + Specimens.LIST.length + '\n' + lines.join('\n');
    d.style.cssText = 'position:fixed;right:8px;bottom:8px;background:#000;color:#7fcf8f;padding:8px;font:12px monospace;z-index:99';
    document.body.appendChild(d);
  }

  // ---------------- boot ----------------
  function boot() {
    initIntro(); initMap(); initTabs(); initHex(); initCustom();
    $('#deep').addEventListener('click', runDeep);
    $('#build').addEventListener('click', runBuild);
    $('#copyReport').addEventListener('click', copyReport);
    $('#jsonReport').addEventListener('click', downloadJSON);
    const sp = params.get('specimen');
    if (sp && Specimens.LIST.some(s => s.id === sp)) {
      openSpecimen(sp).then(() => { if (params.get('probe')) { probeId = params.get('probe'); renderPrompt(); } });
    }
    if (params.has('selftest')) selfTest().catch(e => { console.error(e); });
  }
  boot();
})();

// ?layout: report horizontal overflow and the widest offending elements (dev aid, used in headless checks)
if (/[?&]layout\b/.test(location.search)) {
  setTimeout(() => {
    const W = document.documentElement.clientWidth, bad = [];
    document.querySelectorAll('body *').forEach(e => {
      const r = e.getBoundingClientRect();
      if (r.width && r.right > W + 1 && getComputedStyle(e).position !== 'fixed') bad.push(e.tagName + '.' + e.className + ' ' + Math.round(r.right));
    });
    const d = document.createElement('pre'); d.id = 'layout';
    d.textContent = 'LAYOUT W=' + W + ' scrollW=' + document.documentElement.scrollWidth + ' bad=' + bad.length + '\n' + bad.slice(0, 8).join('\n');
    document.body.appendChild(d);
  }, 500);
}
