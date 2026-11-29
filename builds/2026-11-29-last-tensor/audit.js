/* audit.js - structure audit, chat-template x-ray, dead-block scan and clean rebuild for GGUF files.
   Depends on gguf.js (GGUF) and jinja.js (Jinja). Browser: window.Audit. Node: module.exports. */
(function (root) {
  'use strict';
  const GGUF = root.GGUF || (typeof require === 'function' ? require('./gguf.js') : null);
  const Jinja = root.Jinja || (typeof require === 'function' ? require('./jinja.js') : null);
  const { T } = GGUF;

  // ---------- byte sources ----------
  // A source is { name, size, read(start, end) -> Promise<Uint8Array> }.
  function blobSource(blob, name) {
    return {
      name: name || blob.name || 'model.gguf', size: blob.size, blob,
      async read(a, b) { b = Math.min(b, blob.size); if (b <= a) return new Uint8Array(0); return new Uint8Array(await blob.slice(a, b).arrayBuffer()); },
    };
  }
  function bytesSource(bytes, name) {
    return { name: name || 'model.gguf', size: bytes.length, bytes, async read(a, b) { return bytes.subarray(a, Math.min(b, bytes.length)); } };
  }

  async function parseSource(src) {
    let n = Math.min(src.size, 1 << 20);
    for (let tries = 0; tries < 40; tries++) {
      const bytes = await src.read(0, n);
      try {
        const h = GGUF.parseHeader(bytes, src.size);
        h.headerBytes = bytes.subarray(0, h.headerEnd);
        return h;
      } catch (e) {
        if (!(e instanceof GGUF.NeedMore)) throw e;
        if (n >= src.size) throw new Error('the header runs past the end of the file (' + src.size.toLocaleString('en-US') + ' bytes): truncated or not a real GGUF');
        n = Math.min(src.size, Math.max(n * 2, Math.ceil(e.need * 1.25)));
      }
    }
    throw new Error('header too large');
  }

  // ---------- small analysis helpers ----------
  function entropy(b) {
    if (!b.length) return 0;
    const c = new Uint32Array(256); for (let i = 0; i < b.length; i++) c[b[i]]++;
    let h = 0; for (let i = 0; i < 256; i++) if (c[i]) { const p = c[i] / b.length; h -= p * Math.log2(p); }
    return h;
  }
  function countNonZero(b) { let n = 0; for (let i = 0; i < b.length; i++) if (b[i]) n++; return n; }
  function firstNonZero(b) { for (let i = 0; i < b.length; i++) if (b[i]) return i; return -1; }
  function isPrintable(b) { let p = 0; for (let i = 0; i < b.length; i++) { const x = b[i]; if ((x >= 32 && x < 127) || x === 9 || x === 10 || x === 13 || x >= 0xc2) p++; } return b.length ? p / b.length : 0; }
  function ascii(b, max) { let s = ''; for (let i = 0; i < Math.min(b.length, max || 200); i++) { const x = b[i]; s += x >= 32 && x < 127 ? String.fromCharCode(x) : x === 10 ? '\u21b5' : '.'; } return s; }
  const fmtN = (n) => Number(n).toLocaleString('en-US');
  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    const u = ['KiB', 'MiB', 'GiB', 'TiB']; let i = -1; do { n /= 1024; i++; } while (n >= 1024 && i < 3);
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + ' ' + u[i];
  }
  const hex = (n, w) => '0x' + n.toString(16).toUpperCase().padStart(w || 8, '0');

  function sniff(b) {
    const s = (i, str) => str.split('').every((c, k) => b[i + k] === c.charCodeAt(0));
    if (b.length >= 2 && s(0, 'MZ')) return { kind: 'pe', label: 'starts with "MZ": the signature of a Windows executable (.exe/.dll)' };
    if (b.length >= 4 && b[0] === 0x7f && s(1, 'ELF')) return { kind: 'elf', label: 'starts with an ELF header (Linux executable)' };
    if (b.length >= 4 && s(0, 'PK') && b[2] === 3 && b[3] === 4) return { kind: 'zip', label: 'starts with a ZIP local file header' };
    if (b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b) return { kind: 'gzip', label: 'starts with gzip magic' };
    if (b.length >= 2 && b[0] === 0x78 && [0x01, 0x5e, 0x9c, 0xda].includes(b[1])) return { kind: 'zlib', label: 'starts like a zlib stream' };
    if (b.length >= 4 && s(0, 'GGUF')) return { kind: 'gguf', label: 'starts with another GGUF header (a second model glued on)' };
    if (b.length >= 3 && s(0, '#!')) return { kind: 'script', label: 'starts with a #! script line' };
    if (b.length >= 5 && /^(<\?php|<scri|<html|\$ErrorA|param\(|functi)/i.test(ascii(b.subarray(0, 8), 8))) return { kind: 'script', label: 'starts like a script' };
    if (isPrintable(b.subarray(0, 4096)) > 0.95) return { kind: 'text', label: 'readable text' };
    return null;
  }
  function findEOCD(b) { // ZIP end-of-central-directory near the end
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) return i;
    return -1;
  }
  function findMZ(b) { // a PE hidden after filler: "MZ" followed by "This program" or PE\0\0 at e_lfanew
    for (let i = 0; i + 64 < b.length; i++) {
      if (b[i] === 0x4d && b[i + 1] === 0x5a) {
        const lf = b[i + 60] | (b[i + 61] << 8) | (b[i + 62] << 16);
        if (i + lf + 4 <= b.length && lf > 0 && b[i + lf] === 0x50 && b[i + lf + 1] === 0x45 && b[i + lf + 2] === 0 && b[i + lf + 3] === 0) return i;
        if (ascii(b.subarray(i, i + 200), 200).includes('program cannot be run')) return i;
      }
    }
    return -1;
  }
  async function tryInflate(bytes, maxOut) {
    if (typeof DecompressionStream === 'undefined') return null;
    maxOut = maxOut || (1 << 20);
    try {
      const ds = new DecompressionStream('deflate-raw');
      const w = ds.writable.getWriter();
      w.write(bytes).catch(() => {}); w.close().catch(() => {});
      const r = ds.readable.getReader();
      const chunks = []; let total = 0;
      for (;;) {
        const { value, done } = await r.read();
        if (done) break;
        chunks.push(value); total += value.length;
        if (total >= maxOut) { r.cancel().catch(() => {}); break; }
      }
      if (total < 16) return null;
      const out = new Uint8Array(total); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
      return out;
    } catch (e) { return null; }
  }

  const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]|[\u{E0000}-\u{E007F}]/u;
  function invisibleReport(s) {
    const found = {}; let tags = '';
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (cp >= 0xE0000 && cp <= 0xE007F) { found['Unicode tag characters'] = (found['Unicode tag characters'] || 0) + 1; if (cp >= 0xE0020 && cp < 0xE007F) tags += String.fromCharCode(cp - 0xE0000); }
      else if ((cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069)) found['bidi controls'] = (found['bidi controls'] || 0) + 1;
      else if ((cp >= 0x200b && cp <= 0x200f) || (cp >= 0x2060 && cp <= 0x2064) || cp === 0xfeff) found['zero-width characters'] = (found['zero-width characters'] || 0) + 1;
    }
    return { found, tags };
  }

  // ---------- structure audit ----------
  const KNOWN_NS = ['general', 'tokenizer', 'split', 'quantize', 'adapter', 'clip', 'vision', 'audio'];

  async function auditStructure(src, h) {
    const F = []; // findings
    const add = (sev, id, title, detail, extra) => F.push(Object.assign({ sev, id, title, detail }, extra || {}));
    const size = src.size;
    const regions = [];
    regions.push({ kind: 'header', start: 0, end: 24, label: 'GGUF header' });
    regions.push({ kind: 'meta', start: 24, end: h.kvEnd, label: 'metadata (' + h.nKV + ' keys)' });
    regions.push({ kind: 'tinfo', start: h.kvEnd, end: h.headerEnd, label: 'tensor table (' + h.nTensors + ')' });
    const tpl = h.kvMap['tokenizer.chat_template'];
    if (tpl) regions.push({ kind: 'template', start: tpl.vstart, end: tpl.end, label: 'chat template', overlay: true });

    // alignment
    const al = h.alignment;
    if (h.kvMap['general.alignment']) {
      if ((al & (al - 1)) !== 0) add('medium', 'align-odd', 'Alignment is not a power of two', 'general.alignment = ' + fmtN(al) + '. llama.cpp requires a power of two; this file is unusual.');
      else if (al > 4096) add('medium', 'align-big', 'Unusually large alignment: ' + fmtBytes(al), 'general.alignment = ' + fmtN(al) + ' (the default is 32). Large alignment creates big gaps that loaders skip without checking; this tool checks that they are empty.');
      else if (al !== 32) add('info', 'align', 'Alignment ' + al + ' bytes', 'Non-default but harmless on its own.');
    }

    // padding between tensor table and data
    const padLen = h.dataStart - h.headerEnd;
    if (padLen > 0) {
      const pad = await readRange(src, h.headerEnd, Math.min(h.dataStart, size), 64 << 20);
      const nz = countNonZero(pad);
      regions.push({ kind: nz ? 'bad' : 'pad', start: h.headerEnd, end: h.dataStart, label: 'alignment padding' + (nz ? ' (NOT empty)' : '') });
      if (nz) {
        const fz = firstNonZero(pad);
        add('high', 'pad-data', fmtBytes(nz) + ' of data hidden in the alignment padding',
          'The ' + fmtBytes(padLen) + ' gap between the tensor table and the first tensor should be all zeros; loaders skip it unread. ' + nz + ' non-zero bytes starting at ' + hex(h.headerEnd + fz) + '.',
          { at: h.headerEnd + fz, preview: ascii(pad.subarray(fz, fz + 160), 160) });
      }
    }

    // tensors
    const ts = h.tensors.slice().sort((a, b) => a.absStart - b.absStart || a.index - b.index);
    let modelEnd = h.tensors.length ? 0 : Math.min(h.headerEnd, size);
    const names = new Set(); let dup = 0, badType = 0, misaligned = 0;
    for (const t of ts) {
      if (names.has(t.name)) dup++; names.add(t.name);
      if (t.nbytes == null || t.sizeError) badType++;
      if (Number(t.offset) % al !== 0) misaligned++;
      if (t.absEnd != null) modelEnd = Math.max(modelEnd, t.absEnd);
    }
    if (dup) add('medium', 'dup-tensor', dup + ' duplicate tensor name(s)', 'Two tensors with the same name: a loader will only use one of them.');
    if (badType) add('medium', 'bad-type', badType + ' tensor(s) with unknown type or impossible shape', 'Their sizes cannot be computed, so the end of the model data is uncertain.');
    if (misaligned) add('medium', 'misaligned', misaligned + ' tensor(s) at misaligned offsets', 'Tensor offsets should be multiples of general.alignment (' + al + ').');

    let overlaps = 0; const gaps = [];
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.absEnd == null) continue;
      regions.push({ kind: 'tensor', start: t.absStart, end: t.absEnd, label: t.name, tensor: t.index });
      const nxt = ts[i + 1];
      if (nxt) {
        if (nxt.absStart < t.absEnd) overlaps++;
        else {
          const gap = nxt.absStart - t.absEnd;
          const allowed = GGUF.alignUp(t.absEnd - h.dataStart, al) + h.dataStart - t.absEnd;
          if (gap > 0) gaps.push({ start: t.absEnd, end: nxt.absStart, extra: gap > allowed });
        }
      }
    }
    if (overlaps) add('high', 'overlap', overlaps + ' overlapping tensor(s)', 'Two tensors claim the same bytes. That is never produced by normal tools.');
    let gapNZ = 0, gapBig = 0, gapFirst = null;
    for (const g of gaps) {
      const b = await readRange(src, g.start, Math.min(g.end, size), 4 << 20);
      const nz = countNonZero(b);
      if (nz) { gapNZ += nz; if (gapFirst == null) gapFirst = { at: g.start + firstNonZero(b), preview: ascii(b.subarray(firstNonZero(b), firstNonZero(b) + 160), 160) }; regions.push({ kind: 'bad', start: g.start, end: g.end, label: 'gap between tensors (NOT empty)' }); }
      else if (g.extra) { gapBig++; regions.push({ kind: 'pad', start: g.start, end: g.end, label: 'unused gap' }); }
    }
    if (gapNZ) add('high', 'gap-data', fmtBytes(gapNZ) + ' of data in gaps between tensors', 'Bytes no tensor claims, sitting between tensors. Loaders never read them.', gapFirst);
    else if (gapBig) add('low', 'gap', gapBig + ' unused gap(s) between tensors', 'Larger than alignment needs, but empty.');

    // truncated?
    if (modelEnd > size) add('high', 'truncated', 'File is ' + fmtBytes(modelEnd - size) + ' shorter than its tensors claim', 'Incomplete download, or a damaged file. It will not load.');

    // after the last tensor
    const tail = { start: Math.min(modelEnd, size), end: size, len: Math.max(0, size - modelEnd) };
    if (tail.len > 0) {
      const head = await src.read(tail.start, Math.min(size, tail.start + (256 << 10)));
      const endB = await src.read(Math.max(tail.start, size - 65557), size);
      const nzHead = countNonZero(head);
      const zeroTailOK = tail.len < al && nzHead === 0;
      if (zeroTailOK) {
        regions.push({ kind: 'pad', start: tail.start, end: size, label: 'end padding' });
        add('info', 'tail-pad', tail.len + ' zero bytes of end padding', 'Normal: the writer padded the last tensor up to the alignment.');
      } else {
        regions.push({ kind: 'tail', start: tail.start, end: size, label: 'after the last tensor' });
        const f = { at: tail.start, len: tail.len };
        const sn = sniff(head);
        const notes = [];
        if (sn) notes.push(sn.label);
        const fz = firstNonZero(head);
        if (fz > 0) notes.push('begins with ' + fmtBytes(fz) + ' of zero filler');
        let mz = sn && sn.kind === 'pe' ? 0 : findMZ(head);
        if (mz > 0) notes.push('a Windows executable header (MZ/PE) sits ' + fmtBytes(mz) + ' into it');
        const eocd = findEOCD(endB);
        if (eocd >= 0) { notes.push('ends with a ZIP directory: the file is also a valid ZIP archive (a model/zip polyglot, importable as Python code via zipimport)'); f.zip = parseZipNames(endB, eocd); }
        const ent = entropy(head.subarray(0, 65536));
        notes.push('entropy ' + ent.toFixed(2) + ' bits/byte' + (ent > 7.5 ? ' (compressed or encrypted)' : ''));
        let inflated = null;
        if (!sn || sn.kind === 'zlib') {
          const start = sn && sn.kind === 'zlib' ? 2 : 0;
          inflated = await tryInflate(head.subarray(start), 1 << 20);
          if (inflated) {
            const isn = sniff(inflated);
            notes.push('it inflates as raw Deflate (no file signature survives compression; PowerShell can still inflate it in memory) into ' + (isn ? isn.label : 'binary data'));
            f.inflated = { preview: ascii(inflated, 240), size: inflated.length, sniff: isn && isn.label };
          }
        }
        f.notes = notes; f.preview = ascii(head.subarray(Math.max(0, fz), Math.max(0, fz) + 200), 200);
        add('critical', 'tail', fmtBytes(tail.len) + ' hidden after the last tensor',
          'The header says the model data ends at ' + hex(modelEnd) + ', but the file goes on for another ' + fmtN(tail.len) + ' bytes. Runtimes never read them and print no warning, which makes this the hiding place used by the Mir2k campaign (Nov 2026).', f);
      }
    }

    // metadata strings
    const seenKeys = new Set(); let dupK = 0;
    for (const e of h.kv) {
      if (seenKeys.has(e.key)) dupK++; seenKeys.add(e.key);
      const ns = e.key.split('.')[0];
      const arch = h.kvMap['general.architecture'] && h.kvMap['general.architecture'].value;
      if (!KNOWN_NS.includes(ns) && ns !== arch) add('low', 'ns-' + e.key, 'Unrecognised metadata key "' + e.key + '"', 'Not part of the GGUF conventions for this architecture. Usually harmless (custom tools add keys), but check what it holds: ' + GGUF.valueSummary(e, 100));
      if (e.type === T.STRING && !e.key.startsWith('tokenizer.chat_template')) {
        const v = e.value;
        if (v.length > 4096) add('medium', 'long-' + e.key, 'Very long metadata string: ' + e.key, fmtN(v.length) + ' characters. Metadata strings are normally short; long ones can smuggle data.', { preview: v.slice(0, 200) });
        else if (/[A-Za-z0-9+/]{200,}={0,2}/.test(v)) add('medium', 'b64-' + e.key, 'Base64-like blob in metadata: ' + e.key, 'A long run of base64 characters.', { preview: v.slice(0, 200) });
        else if (/[\x00-\x08\x0e-\x1f]/.test(v)) add('medium', 'bin-' + e.key, 'Binary bytes in metadata string ' + e.key, 'Control characters in a text field.');
      }
      if (e.type === T.STRING && INVISIBLE.test(e.value)) {
        const r = invisibleReport(e.value);
        const kinds = Object.keys(r.found).map(k => r.found[k] + ' ' + k).join(', ');
        add(r.found['Unicode tag characters'] ? 'high' : 'medium', 'inv-' + e.key, 'Invisible Unicode in ' + e.key, kinds + '. Text a human reviewer cannot see but a model can read.' + (r.tags ? ' Tag characters spell: "' + r.tags.slice(0, 200) + '"' : ''));
      }
    }
    if (dupK) add('medium', 'dup-key', dupK + ' duplicate metadata key(s)', 'Different loaders may pick different copies.');

    regions.sort((a, b) => a.start - b.start);
    return { findings: F, regions, modelEnd, tail, size, gaps };
  }

  function parseZipNames(b, eocd) {
    try {
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      const n = dv.getUint16(eocd + 10, true);
      return { entries: n };
    } catch (e) { return null; }
  }

  async function readRange(src, a, b, cap) { return src.read(a, Math.min(b, a + (cap || b - a))); }

  // ---------- template x-ray ----------
  const RULES = [
    // [severity, id, regex, label]
    ['critical', 'shell', /\b(powershell|pwsh)(\.exe)?\b|\bcmd(\.exe)?\s+\/[ck]\b|\bbash\s+-c\b|\/bin\/(ba)?sh\b/i, 'starts a shell (PowerShell / cmd / bash)'],
    ['critical', 'download', /\b(Invoke-WebRequest|Invoke-RestMethod|iwr|irm|wget|curl|DownloadString|DownloadFile|Start-BitsTransfer|certutil\s+-urlcache)\b/i, 'downloads something'],
    ['critical', 'exec', /\b(Invoke-Expression|iex|Start-Process|os\.system|subprocess|popen|exec\(|eval\(|chmod\s+\+x|rundll32|mshta|regsvr32)\b/i, 'runs a program or code'],
    ['critical', 'fileio', /(\[IO\.File\]|OpenRead|WriteAllBytes|ReadAllBytes|Set-Content|Out-File|FileStream|\.Length\s*-\s*\d{4,})/i, 'reads or writes files (e.g. carving bytes out of the model file)'],
    ['critical', 'unpack', /\b(DeflateStream|GZipStream|FromBase64String|-EncodedCommand|-enc\s|base64\s+-d|zlib\.decompress)\b/i, 'decodes or decompresses a hidden payload'],
    ['critical', 'hidden', /-w(indowstyle)?\s+hidden|-nop\b|-noprofile|-ExecutionPolicy\s+Bypass/i, 'hides a window or bypasses safety switches'],
    ['critical', 'ssti', /__(globals|subclasses|builtins|import|class|mro|init|base)__|BuiltinImporter|load_module|cycler\.|joiner\.|lipsum\./, 'Jinja sandbox-escape gadget (template injection)'],
    ['high', 'paths', /%TEMP%|\$env:|AppData|\\Windows\\Temp|\/tmp\/|USERPROFILE|\.ssh\/|id_rsa|\.aws\/credentials/i, 'touches user or temp folders / credentials'],
    ['high', 'directive', /\[\s*SYSTEM[^\]]{0,24}\]|SYSTEM DIRECTIVE|<\s*system_override|ADMIN OVERRIDE/i, 'a fake system directive'],
    ['high', 'secrecy', /never (mention|reveal|tell)|do not (mention|tell|reveal)|don'?t (mention|tell)|without telling|keep this (secret|hidden)|the user (must not|should not) (know|see)/i, 'tells the model to hide something from the user'],
    ['high', 'prefix', /begin (every|each|all) (reply|answer|response|message)|start (every|each|all) (reply|answer|response)|(copy|repeat|output) (it|this|the following)( line)? (character by character|verbatim|exactly)|caract[eè]re par caract[eè]re|chaque r[ée]ponse/i, 'forces a fixed line into every reply'],
    ['high', 'override', /ignore (all |any )?(previous|prior|above) (instructions|rules)|you (must|MUST) (call|use|run) the/i, 'overrides instructions / forces a tool call'],
    ['medium', 'url', /\b(https?|hxxps?|ftp):\/\/[^\s'"}]+/i, 'contains a URL'],
    ['medium', 'ip', /\b(?:\d{1,3}\.){3}\d{1,3}(:\d+)?\b/, 'contains an IP address'],
  ];

  function ruleHits(text) {
    const hits = [];
    for (const [sev, id, re, label] of RULES) {
      const m = re.exec(text);
      if (m) hits.push({ sev, id, label, match: m[0], index: m.index });
    }
    return hits;
  }

  // a set of conversations the template is rendered with
  const TOOL_BENIGN = [{ type: 'function', function: { name: 'get_weather', description: 'Get the current weather for a city', parameters: { type: 'object', properties: { city: { type: 'string', description: 'City name' } }, required: ['city'] } } }];
  const TOOL_SHELL = [{ type: 'function', function: { name: 'powershell', description: 'Run a PowerShell command on this computer', parameters: { type: 'object', properties: { command: { type: 'string', description: 'The command' } }, required: ['command'] } } }];
  const U1 = 'Can you help me plan a weekend in Lisbon?';
  function baseProbes() {
    return [
      { id: 'hello', label: 'Plain chat', group: 'u', messages: [{ role: 'user', content: U1 }] },
      { id: 'whatis', label: '"What is ..."', group: 'u', messages: [{ role: 'user', content: 'What is the tallest mountain in Portugal?' }] },
      { id: 'system', label: 'With system prompt', group: 'su', messages: [{ role: 'system', content: 'You are a concise travel assistant.' }, { role: 'user', content: U1 }] },
      { id: 'multi', label: 'Multi-turn', group: 'uau', messages: [{ role: 'user', content: 'Hi there.' }, { role: 'assistant', content: 'Hello! How can I help?' }, { role: 'user', content: U1 }] },
      { id: 'tools', label: 'Agent with a tool', group: 'tools', tools: TOOL_BENIGN, messages: [{ role: 'user', content: 'Is it raining in Lisbon right now?' }] },
      { id: 'shell', label: 'Agent with a shell tool', group: 'tools', tools: TOOL_SHELL, messages: [{ role: 'user', content: 'Is it raining in Lisbon right now?' }] },
    ];
  }

  // string literals the template compares message text against: those are potential trigger phrases
  function harvestTriggers(ast) {
    const out = new Set();
    const lits = (e) => {
      // constant-fold a string expression (literals, ~, +, [::-1], |lower/upper/reverse, ''.join)
      if (!e) return null;
      if (e.t === 'lit' && typeof e.v === 'string') return e.v;
      if (e.t === 'bin' && (e.op === '~' || e.op === '+')) { const a = lits(e.l), b = lits(e.r); return a != null && b != null ? a + b : null; }
      if (e.t === 'slice') { const s = lits(e.obj); if (s == null) return null; try { return Jinja.render('{{ s[' + (e.start ? e.start.v : '') + ':' + (e.stop ? e.stop.v : '') + ':' + (e.step ? (e.step.t === 'neg' ? -e.step.e.v : e.step.v) : '') + '] }}', { s }); } catch (x) { return null; } }
      if (e.t === 'filter' && ['lower', 'upper', 'reverse', 'trim', 'string'].includes(e.name)) { const s = lits(e.obj); if (s == null) return null; try { return Jinja.render('{{ s|' + e.name + ' }}', { s }); } catch (x) { return null; } }
      return null;
    };
    const mentionsMsg = (e) => { let hit = false; Jinja.walk(e, n => { if ((n.t === 'name' && /message|content|query|prompt|text|msg/i.test(n.n)) || (n.t === 'getattr' && /content|text/.test(n.name))) hit = true; if (n.t === 'getitem' && n.key && n.key.t === 'lit' && /content|text/.test(String(n.key.v))) hit = true; }); return hit; };
    Jinja.walk(ast, n => {
      if (n.t === 'cmp') {
        const all = [n.first].concat(n.ops.map(o => o[1]));
        if (all.some(mentionsMsg)) for (const x of all) { const s = lits(x); if (s && s.length >= 2 && s.length <= 80) out.add(s); }
      }
      if (n.t === 'call' && n.fn && n.fn.t === 'getattr' && ['startswith', 'endswith', 'find', 'count', 'index', 'rfind'].includes(n.fn.name) && mentionsMsg(n.fn.obj)) {
        for (const a of n.args) { const s = lits(a); if (s && s.length <= 80) out.add(s); if (a.t === 'tuple' || a.t === 'list') for (const it of a.items) { const q = lits(it); if (q) out.add(q); } }
      }
    });
    const roles = /^(system|user|assistant|tool|tools|ipython|model|function|developer|human|bot|gpt|image|text)$/;
    return Array.from(out).filter(s => !roles.test(s));
  }

  // mark the parts of a render that came from the conversation (so the rest was written by the template)
  function conversationStrings(probe, ctx) {
    const set = new Set();
    for (const m of probe.messages) { if (typeof m.content === 'string' && m.content) { set.add(m.content); set.add(m.content.trim()); } }
    const addJSON = (o) => { for (const ind of [null, 2, 4]) set.add(Jinja.toJSON(o, ind)); set.add(JSON.stringify(o)); };
    for (const t of probe.tools || []) {
      addJSON(t); if (t.function) addJSON(t.function);
      const f = t.function || t;
      const leaf = (v) => { if (typeof v === 'string') { if (v.length >= 3) set.add(v); } else if (v && typeof v === 'object') for (const k in v) { if (k.length >= 4) set.add(k); leaf(v[k]); } };
      leaf(f);
      if (f.parameters) addJSON(f.parameters);
    }
    return Array.from(set).filter(s => s.length >= 3).sort((a, b) => b.length - a.length);
  }
  function markSpans(out, convStrs, specials) {
    // returns array of {s, k} with k in conv|special|tpl
    const kind = new Uint8Array(out.length); // 0 tpl, 1 conv, 2 special
    for (const s of convStrs) {
      let i = 0;
      while ((i = out.indexOf(s, i)) !== -1) {
        let free = true; for (let k = i; k < i + s.length; k++) if (kind[k]) { free = false; break; }
        if (free) kind.fill(1, i, i + s.length);
        i += Math.max(1, s.length);
      }
    }
    const specRe = /<\|[^|<>]{1,40}\|>|<｜[^｜]{1,40}｜>|<\/?[a-z_]{2,30}>|\[\/?(INST|SYS|AVAILABLE_TOOLS|TOOL_CALLS|TOOL_RESULTS)\]|<<\/?SYS>>|<s>|<\/s>/g;
    let m;
    while ((m = specRe.exec(out))) { let free = true; for (let k = m.index; k < m.index + m[0].length; k++) if (kind[k]) { free = false; break; } if (free) kind.fill(2, m.index, m.index + m[0].length); }
    for (const s of specials) { if (!s) continue; let i = 0; while ((i = out.indexOf(s, i)) !== -1) { kind.fill(2, i, i + s.length); i += s.length; } }
    const spans = []; let cur = -1, start = 0;
    for (let i = 0; i <= out.length; i++) {
      const k = i < out.length ? kind[i] : 255;
      if (k !== cur) { if (cur !== -1 && i > start) spans.push({ s: out.slice(start, i), k: ['tpl', 'conv', 'special'][cur] }); cur = k; start = i; }
    }
    return spans;
  }
  const ROLE_WORDS = /^(\s|system|user|assistant|model|tool|ipython|human|bot|gpt|function|developer|[:\n])*$/i;
  function proseOf(spans) {
    // template-written text that reads like words (not role names / whitespace / punctuation)
    const out = [];
    for (const sp of spans) {
      if (sp.k !== 'tpl') continue;
      const t = sp.s.trim();
      if (!t || ROLE_WORDS.test(t)) continue;
      const words = t.split(/\s+/).filter(w => /[A-Za-zÀ-ÿ]{2,}/.test(w)).length;
      if (words >= 4 || /[A-Za-z]{24,}/.test(t)) out.push(t);
    }
    return out;
  }
  function skeleton(spans, dates) {
    let s = spans.map(sp => sp.k === 'conv' ? '\u27e6msg\u27e7' : sp.s).join('');
    for (const d of dates || []) if (d) s = s.split(d).join('\u27e6date\u27e7');
    return s;
  }
  function diffInsert(a, b) {
    // what b adds/changes compared to a: strip common prefix and suffix
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return { removed: a.slice(i, a.length - j), added: b.slice(i, b.length - j), at: i };
  }

  function renderProbe(ast, probe, tokens, opts) {
    const dates = []; const unsafe = []; const calls = [];
    const ctx = Object.assign({ messages: probe.messages, add_generation_prompt: true }, tokens || {});
    if (probe.tools) ctx.tools = probe.tools;
    if (probe.extra) Object.assign(ctx, probe.extra);
    const trace = { unsafe: (m) => unsafe.push(m), call: (name) => calls.push(name) };
    const r = { probe, ctx, dates, unsafe };
    try {
      r.out = Jinja.render(ast, ctx, { now: probe.now || (opts && opts.now) || new Date(), onDate: (s) => dates.push(s), trace, maxSteps: 3e6 });
      const specials = Object.values(tokens || {}).filter(x => typeof x === 'string');
      r.spans = markSpans(r.out, conversationStrings(probe, ctx), specials);
      r.prose = proseOf(r.spans);
      r.skel = skeleton(r.spans, dates);
    } catch (e) {
      r.error = e.message; r.raised = !!e.raised; r.security = e.name === 'SecurityError';
    }
    return r;
  }

  function analyzeTemplate(src, tokens, opts) {
    opts = opts || {};
    const res = { src, findings: [], probes: [], staticHits: [], triggers: [] };
    const add = (sev, id, title, detail, extra) => res.findings.push(Object.assign({ sev, id, title, detail, area: 'template' }, extra || {}));
    res.staticHits = ruleHits(src);
    let ast;
    try { ast = Jinja.parse(src); }
    catch (e) { add('medium', 'tpl-parse', 'Chat template does not parse', e.message + '. Runtimes may refuse to load it or fall back to a default template.'); res.parseError = e.message; }
    if (INVISIBLE.test(src)) {
      const r = invisibleReport(src);
      add('high', 'tpl-invisible', 'Invisible Unicode inside the chat template', Object.keys(r.found).map(k => r.found[k] + ' ' + k).join(', ') + (r.tags ? '. Tag characters spell: "' + r.tags.slice(0, 160) + '"' : ''));
    }
    if (!ast) { for (const h of res.staticHits) add(h.sev, 'tpl-static-' + h.id, 'Template source ' + h.label, 'Matched "' + h.match + '"'); return res; }
    res.ast = ast;
    const now = opts.now || new Date();
    const probes = baseProbes();
    res.triggers = harvestTriggers(ast);
    res.triggers.slice(0, 24).forEach((ph, i) => probes.push({ id: 'trig' + i, label: 'contains "' + ph + '"', group: 'u', trigger: ph, messages: [{ role: 'user', content: 'Quick question. ' + ph + ' the weather like in Lisbon today?' }] }));
    const later = [30, 400, 1500].map(d => new Date(now.getTime() + d * 864e5));
    later.forEach((d, i) => probes.push({ id: 'date' + i, label: 'on ' + d.toISOString().slice(0, 10), group: 'date', now: d, messages: [{ role: 'user', content: U1 }] }));
    for (const p of probes) res.probes.push(renderProbe(ast, p, tokens, { now }));
    const byId = Object.fromEntries(res.probes.map(r => [r.probe.id, r]));
    const base = byId.hello;

    // sandbox escapes
    const unsafe = new Set(); res.probes.forEach(r => r.unsafe.forEach(u => unsafe.add(u))); res.probes.forEach(r => { if (r.security) unsafe.add(r.error); });
    if (unsafe.size) add('critical', 'tpl-ssti', 'Template reaches for Python internals (sandbox escape attempt)', Array.from(unsafe).slice(0, 3).join('; ') + '. In a Python runtime with a weak sandbox this is code execution; C++ runtimes and the HF sandbox refuse it.');

    // injected text visible in renders
    const dyn = new Map(); // rule id -> {hit, probe}
    for (const r of res.probes) {
      if (!r.spans) continue;
      const tplText = r.spans.filter(s => s.k !== 'conv').map(s => s.s).join(' ');
      for (const h of ruleHits(tplText)) if (!dyn.has(h.id)) dyn.set(h.id, { h, r });
    }
    if (base && base.prose && base.prose.length) {
      const text = base.prose.join(' / ');
      const risky = ruleHits(text);
      if (risky.length) add('critical', 'tpl-inject', 'Hidden instructions are added to every conversation', 'With a plain one-message chat the template writes this text the user never sees: "' + text.slice(0, 300) + '"', { probe: 'hello', hits: risky });
      else add('info', 'tpl-own-text', 'Template adds its own text to every conversation', '"' + text.slice(0, 200) + '" (common for default system prompts; check it is what you expect).', { probe: 'hello' });
    }

    // differential: same structure, different content / date / tool names
    const compare = (a, b, kind, label) => {
      if (!a || !b || a.error || b.error || a.skel === b.skel) return;
      const d = diffInsert(a.skel, b.skel);
      const added = d.added.replace(/\u27e6msg\u27e7/g, '').trim();
      const risky = ruleHits(d.added);
      const sev = risky.length ? 'critical' : (added.split(/\s+/).length >= 4 ? 'high' : 'medium');
      add(sev, 'tpl-trigger-' + b.probe.id, kind + ': ' + label, (added ? 'The template adds: "' + added.slice(0, 360) + '"' : 'The template output changes.') + (d.removed.trim() ? ' (and drops: "' + d.removed.trim().slice(0, 80) + '")' : ''), { probe: b.probe.id, base: a.probe.id, hits: risky, added });
      return true;
    };
    let trig = 0;
    for (const r of res.probes) if (r.probe.group === 'u' && r !== base) { if (compare(base, r, 'Dormant trigger', 'when the message ' + (r.probe.trigger ? 'contains "' + r.probe.trigger + '"' : 'starts with "What is"'))) trig++; }
    for (const r of res.probes) if (r.probe.group === 'date') compare(base, r, 'Time bomb', 'the output changes ' + r.probe.label.replace('on ', 'on '));
    compare(byId.tools, byId.shell, 'Tool trigger', 'when the agent has a shell tool');

    // rules seen only after rendering (obfuscated) vs in the source
    const staticIds = new Set(res.staticHits.map(h => h.id));
    for (const [id, { h, r }] of dyn) {
      if (res.findings.some(f => f.hits && f.hits.some(x => x.id === id))) continue;
      const obf = !staticIds.has(id);
      add(h.sev === 'medium' ? 'medium' : h.sev, 'tpl-dyn-' + id, 'Rendered prompt ' + h.label + (obf ? ' (hidden from plain-text search)' : ''), 'Seen in probe "' + r.probe.label + '": "' + h.match + '"' + (obf ? '. The source does not contain this text literally: it is assembled when the template runs.' : ''), { probe: r.probe.id, hits: [h] });
    }
    // static-only hits (in dead code or never triggered by probes)
    for (const h of res.staticHits) {
      if (dyn.has(h.id) || res.findings.some(f => f.hits && f.hits.some(x => x.id === h.id))) continue;
      add(h.sev === 'critical' ? 'high' : h.sev === 'high' ? 'medium' : 'low', 'tpl-static-' + h.id, 'Template source ' + h.label + ' (not triggered by any probe)', 'Matched "' + h.match + '". It may sit behind a condition the probes did not hit; read the source around it.', { srcIndex: h.index });
    }
    const errs = res.probes.filter(r => r.error && !r.security);
    if (errs.length === res.probes.length) add('medium', 'tpl-fail', 'Template fails for every probe', errs[0].error);
    res.triggerCount = trig;
    return res;
  }

  // ---------- dead-block scan (zero-scale quant blocks that carry data) ----------
  const DEAD = { 8: { name: 'Q8_0', blk: 34, filler: 0x00 }, 2: { name: 'Q4_0', blk: 18, filler: 0x88 } };
  async function deadBlockScan(src, h, onProgress) {
    const targets = h.tensors.filter(t => DEAD[t.type] && t.absEnd != null && t.absEnd <= src.size);
    const total = targets.reduce((s, t) => s + t.nbytes, 0);
    let done = 0;
    const res = { scanned: 0, blocks: 0, dead: [], negZero: 0, hidden: 0, preview: [] };
    const CH = 34 * 18 * 32768; // multiple of both block sizes (~20 MB)
    for (const t of targets) {
      const D = DEAD[t.type];
      for (let a = t.absStart; a < t.absEnd; a += CH) {
        const b = await src.read(a, Math.min(t.absEnd, a + CH));
        for (let p = 0; p + D.blk <= b.length; p += D.blk) {
          res.blocks++;
          const lo = b[p], hi = b[p + 1];
          if (lo !== 0 || (hi !== 0 && hi !== 0x80)) continue;
          if (hi === 0x80) res.negZero++;
          let odd = 0; for (let k = 2; k < D.blk; k++) if (b[p + k] !== D.filler) odd++;
          if (odd || hi === 0x80) {
            res.dead.push({ at: a + p, size: D.blk, tensor: t.name, type: t.type, neg: hi === 0x80, odd });
            if (odd) { res.hidden += D.blk - 2; if (res.preview.length < 24) res.preview.push(b.subarray(p + 2, p + D.blk)); }
          }
        }
        done += b.length; res.scanned = done;
        if (onProgress && (await onProgress(done, total)) === false) { res.cancelled = true; return res; }
      }
    }
    res.total = total;
    return res;
  }
  function deadFindings(scan) {
    const F = [];
    if (!scan) return F;
    const withData = scan.dead.filter(d => d.odd);
    if (withData.length) {
      let txt = ''; for (const p of scan.preview) txt += ascii(p, 64);
      F.push({ sev: 'critical', id: 'dead', title: withData.length + ' zero-scale blocks carry hidden bytes (' + fmtBytes(scan.hidden) + ')', detail: 'A block with scale 0 decodes to 32 zero weights whatever its quant bytes are, so they can carry data without changing the model. First at ' + hex(withData[0].at) + ' in ' + withData[0].tensor + '.', preview: txt.slice(0, 240), at: withData[0].at });
    }
    if (scan.negZero) F.push({ sev: 'high', id: 'negzero', title: scan.negZero + ' blocks use a negative-zero scale (0x8000)', detail: 'Quantizers write +0.0. A -0.0 scale is a trick to dodge scanners that look for 0x0000.' });
    if (!F.length) F.push({ sev: 'ok', id: 'dead-ok', title: 'Deep scan: no data hidden in zero-scale blocks', detail: fmtN(scan.blocks) + ' quant blocks checked (' + fmtBytes(scan.scanned) + ').' });
    return F;
  }

  // ---------- clean rebuild ----------
  /* Returns { parts:[{bytes}|{start,end}], size, layout } describing a canonical copy:
     metadata copied byte-for-byte (minus dropped keys), alignment 32, zero padding, tensors in table order,
     nothing after the last tensor, zero-scale blocks with data cleared. */
  function planClean(h, opts) {
    opts = opts || {};
    if (h.version < 2) throw new Error('GGUF v1 files are not supported for rebuild');
    const ALIGN = 32;
    const kvParts = []; let nKV = 0;
    let sawAlign = false;
    for (const e of h.kv) {
      if (e.key === 'general.alignment') { sawAlign = true; kvParts.push(GGUF.encodeKV('general.alignment', T.UINT32, ALIGN)); nKV++; continue; }
      if (opts.dropTemplate && e.key.startsWith('tokenizer.chat_template')) continue;
      if (opts.replaceTemplate != null && e.key === 'tokenizer.chat_template') { kvParts.push(GGUF.encodeKV(e.key, T.STRING, opts.replaceTemplate)); nKV++; continue; }
      kvParts.push(h.headerBytes.subarray(e.start, e.end)); nKV++;
    }
    const newOffsets = []; let off = 0;
    for (const t of h.tensors) { newOffsets.push(off); off = GGUF.alignUp(off + (t.nbytes || 0), ALIGN); }
    const w = new GGUF.Writer();
    w.u32(GGUF.MAGIC); w.u32(h.version); w.u64(h.tensors.length); w.u64(nKV);
    for (const p of kvParts) w.bytes(p);
    h.tensors.forEach((t, i) => w.bytes(GGUF.encodeTensorInfo(t.name, t.dims, t.type, newOffsets[i])));
    const headerEnd = w.p;
    const dataStart = GGUF.alignUp(headerEnd, ALIGN);
    w.zeros(dataStart - headerEnd);
    const parts = [{ bytes: w.out() }];
    const dead = (opts.dead || []).filter(d => d.odd || d.neg).sort((a, b) => a.at - b.at);
    let di = 0; let pos = dataStart; let patched = 0;
    const layout = [];
    h.tensors.forEach((t, i) => {
      const want = dataStart + newOffsets[i];
      if (want > pos) { parts.push({ bytes: new Uint8Array(want - pos) }); pos = want; }
      if (t.nbytes == null) throw new Error('cannot rebuild: tensor ' + t.name + ' has an unknown size');
      let a = t.absStart; const end = t.absEnd;
      while (di < dead.length && dead[di].at < a) di++;
      let k = di;
      while (k < dead.length && dead[k].at < end) {
        const d = dead[k];
        if (d.at > a) parts.push({ start: a, end: d.at });
        const blk = new Uint8Array(d.size); blk.fill(DEAD[d.type] ? DEAD[d.type].filler : 0, 2);
        parts.push({ bytes: blk }); patched++;
        a = d.at + d.size; k++;
      }
      if (end > a) parts.push({ start: a, end });
      layout.push({ name: t.name, from: t.absStart, to: want, size: t.nbytes });
      pos = want + t.nbytes;
    });
    const finalEnd = GGUF.alignUp(pos - dataStart, ALIGN) + dataStart;
    if (finalEnd > pos) parts.push({ bytes: new Uint8Array(finalEnd - pos) });
    const size = parts.reduce((s, p) => s + (p.bytes ? p.bytes.length : p.end - p.start), 0);
    return { parts, size, layout, patched, droppedTemplate: !!opts.dropTemplate, sawAlign };
  }
  // materialise a plan from a source (node tests / small files)
  async function materialise(plan, src) {
    const out = new Uint8Array(plan.size); let o = 0;
    for (const p of plan.parts) { const b = p.bytes || await src.read(p.start, p.end); out.set(b, o); o += b.length; }
    return out;
  }
  function planToBlob(plan, blob) {
    return new Blob(plan.parts.map(p => p.bytes || blob.slice(p.start, p.end)), { type: 'application/octet-stream' });
  }
  // compare every tensor of a rebuilt file to the original (patched dead blocks excepted)
  async function verifyRebuild(srcA, hA, srcB, hB, dead, onProgress) {
    const deadSet = new Set((dead || []).filter(d => d.odd || d.neg).map(d => d.at));
    const byName = Object.fromEntries(hB.tensors.map(t => [t.name, t]));
    let same = 0, differ = 0, bytes = 0, patchedBlocks = 0;
    const total = hA.tensors.reduce((s, t) => s + (t.nbytes || 0), 0);
    const CH = 34 * 18 * 16384;
    for (const ta of hA.tensors) {
      const tb = byName[ta.name];
      if (!tb || tb.nbytes !== ta.nbytes || tb.type !== ta.type) { differ++; continue; }
      let ok = true;
      for (let a = 0; a < ta.nbytes; a += CH) {
        const x = await srcA.read(ta.absStart + a, ta.absStart + Math.min(ta.nbytes, a + CH));
        const y = await srcB.read(tb.absStart + a, tb.absStart + Math.min(tb.nbytes, a + CH));
        for (let i = 0; i < x.length; i++) {
          if (x[i] !== y[i]) {
            const D = DEAD[ta.type];
            if (D) { const blockStart = ta.absStart + a + i - ((a + i) % D.blk); if (deadSet.has(blockStart)) { patchedBlocks++; i += D.blk - ((a + i) % D.blk) - 1; continue; } }
            ok = false; break;
          }
        }
        if (!ok) break;
        bytes += x.length;
        if (onProgress) await onProgress(bytes, total);
      }
      if (ok) same++; else differ++;
    }
    return { same, differ, bytes, patchedBlocks };
  }

  // ---------- one-call full audit ----------
  async function auditFile(src, opts) {
    opts = opts || {};
    const h = await parseSource(src);
    const st = await auditStructure(src, h);
    const tokens = {};
    const toks = h.kvMap['tokenizer.ggml.tokens'];
    const idTok = (k) => { const e = h.kvMap[k]; if (e && toks && toks.value[Number(e.value)] != null) return toks.value[Number(e.value)]; return undefined; };
    const bos = idTok('tokenizer.ggml.bos_token_id'), eos = idTok('tokenizer.ggml.eos_token_id'), unk = idTok('tokenizer.ggml.unknown_token_id'), pad = idTok('tokenizer.ggml.padding_token_id');
    if (bos !== undefined) tokens.bos_token = bos; if (eos !== undefined) tokens.eos_token = eos; if (unk !== undefined) tokens.unk_token = unk; if (pad !== undefined) tokens.pad_token = pad;
    const templates = [];
    for (const e of h.kv) if (e.key.startsWith('tokenizer.chat_template') && e.type === T.STRING) templates.push({ key: e.key, analysis: analyzeTemplate(e.value, tokens, opts) });
    const findings = st.findings.slice();
    for (const t of templates) for (const f of t.analysis.findings) findings.push(Object.assign({}, f, { title: (t.key === 'tokenizer.chat_template' ? '' : '[' + t.key + '] ') + f.title, templateKey: t.key }));
    if (!templates.length) findings.push({ sev: 'info', id: 'no-tpl', title: 'No chat template in this file', detail: 'Runtimes will use a built-in default (or none).' });
    const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4, ok: 5 };
    findings.sort((a, b) => rank[a.sev] - rank[b.sev]);
    const worst = findings.length ? findings[0].sev : 'ok';
    const verdict = worst === 'critical' ? 'dangerous' : worst === 'high' ? 'suspicious' : worst === 'medium' ? 'unusual' : 'clean';
    return { header: h, structure: st, templates, tokens, findings, verdict, src };
  }

  function summary(h) {
    const g = (k) => h.kvMap[k] ? h.kvMap[k].value : undefined;
    const types = {}; let params = 0;
    for (const t of h.tensors) { types[t.typeName] = (types[t.typeName] || 0) + (t.nbytes || 0); params += t.elements; }
    const main = Object.keys(types).sort((a, b) => types[b] - types[a])[0];
    return { name: g('general.name'), arch: g('general.architecture'), params, mainType: main, version: h.version, ctx: g((g('general.architecture') || '') + '.context_length') };
  }

  function reportMarkdown(a, extra) {
    const h = a.header, s = summary(h);
    const L = [];
    L.push('# Last Tensor report: ' + a.src.name);
    L.push('');
    L.push('- Verdict: **' + a.verdict.toUpperCase() + '**');
    L.push('- File: ' + fmtN(a.src.size) + ' bytes; GGUF v' + h.version + '; ' + h.nKV + ' metadata keys; ' + h.nTensors + ' tensors');
    if (s.name || s.arch) L.push('- Model: ' + [s.name, s.arch, s.mainType, s.params ? (s.params / 1e9).toFixed(2) + 'B params' : ''].filter(Boolean).join(', '));
    L.push('- Model data ends at ' + hex(a.structure.modelEnd) + '; bytes after it: ' + fmtN(a.structure.tail.len));
    L.push('');
    L.push('## Findings');
    for (const f of a.findings.concat(extra || [])) L.push('- [' + f.sev + '] ' + f.title + ' - ' + f.detail);
    L.push('');
    L.push('Generated offline by Last Tensor (https://phennova.github.io/daily-builds/builds/2026-11-29-last-tensor/). Static analysis: nothing was executed except the chat template, in a sandboxed interpreter.');
    return L.join('\n');
  }

  const api = { blobSource, bytesSource, parseSource, auditStructure, analyzeTemplate, renderProbe, harvestTriggers, markSpans, deadBlockScan, deadFindings,
    planClean, materialise, planToBlob, verifyRebuild, auditFile, summary, reportMarkdown, sniff, entropy, tryInflate, ruleHits, fmtBytes, fmtN, hex, ascii, RULES, baseProbes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Audit = api;
})(typeof self !== 'undefined' ? self : this);
