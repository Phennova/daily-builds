/* gguf.js - GGUF reader / writer (v2, v3; little-endian). No dependencies.
   Works in the browser (window.GGUF) and in node (module.exports). */
(function (root) {
  'use strict';

  const MAGIC = 0x46554747; // "GGUF" little-endian
  const T = { UINT8: 0, INT8: 1, UINT16: 2, INT16: 3, UINT32: 4, INT32: 5, FLOAT32: 6, BOOL: 7,
    STRING: 8, ARRAY: 9, UINT64: 10, INT64: 11, FLOAT64: 12 };
  const TNAME = ['u8', 'i8', 'u16', 'i16', 'u32', 'i32', 'f32', 'bool', 'str', 'arr', 'u64', 'i64', 'f64'];
  const FIXED = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };

  // ggml tensor types: id -> [name, block size (elements), bytes per block]   (ggml.h / ggml.c type_traits)
  const GGML = {
    0: ['F32', 1, 4], 1: ['F16', 1, 2], 2: ['Q4_0', 32, 18], 3: ['Q4_1', 32, 20],
    6: ['Q5_0', 32, 22], 7: ['Q5_1', 32, 24], 8: ['Q8_0', 32, 34], 9: ['Q8_1', 32, 36],
    10: ['Q2_K', 256, 84], 11: ['Q3_K', 256, 110], 12: ['Q4_K', 256, 144], 13: ['Q5_K', 256, 176],
    14: ['Q6_K', 256, 210], 15: ['Q8_K', 256, 292], 16: ['IQ2_XXS', 256, 66], 17: ['IQ2_XS', 256, 74],
    18: ['IQ3_XXS', 256, 98], 19: ['IQ1_S', 256, 50], 20: ['IQ4_NL', 32, 18], 21: ['IQ3_S', 256, 110],
    22: ['IQ2_S', 256, 82], 23: ['IQ4_XS', 256, 136], 24: ['I8', 1, 1], 25: ['I16', 1, 2], 26: ['I32', 1, 4],
    27: ['I64', 1, 8], 28: ['F64', 1, 8], 29: ['IQ1_M', 256, 56], 30: ['BF16', 1, 2],
    31: ['Q4_0_4_4', 32, 18], 32: ['Q4_0_4_8', 32, 18], 33: ['Q4_0_8_8', 32, 18],
    34: ['TQ1_0', 256, 54], 35: ['TQ2_0', 256, 66], 39: ['MXFP4', 32, 17]
  };

  class NeedMore extends Error {
    constructor(need) { super('need more bytes: ' + need); this.need = need; this.name = 'NeedMore'; }
  }

  const utf8 = new TextDecoder('utf-8', { fatal: false });
  const utf8enc = new TextEncoder();

  // ---------- reader ----------
  class Reader {
    constructor(bytes, base) {
      this.b = bytes; this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      this.p = 0; this.base = base || 0; this.wide = true;
    }
    need(n) { if (this.p + n > this.b.length) throw new NeedMore(this.base + this.p + n); }
    u8() { this.need(1); return this.dv.getUint8(this.p++); }
    i8() { this.need(1); return this.dv.getInt8(this.p++); }
    u16() { this.need(2); const v = this.dv.getUint16(this.p, true); this.p += 2; return v; }
    i16() { this.need(2); const v = this.dv.getInt16(this.p, true); this.p += 2; return v; }
    u32() { this.need(4); const v = this.dv.getUint32(this.p, true); this.p += 4; return v; }
    i32() { this.need(4); const v = this.dv.getInt32(this.p, true); this.p += 4; return v; }
    f32() { this.need(4); const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; }
    f64() { this.need(8); const v = this.dv.getFloat64(this.p, true); this.p += 8; return v; }
    u64() { this.need(8); const v = this.dv.getBigUint64(this.p, true); this.p += 8; return v; }
    i64() { this.need(8); const v = this.dv.getBigInt64(this.p, true); this.p += 8; return v; }
    // a count / length: u64 in v2+, u32 in v1. Returned as Number (throws if absurd).
    len(what) {
      const v = this.wide ? this.u64() : BigInt(this.u32());
      if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('absurd ' + what + ' length ' + v);
      return Number(v);
    }
    str() {
      const n = this.len('string');
      if (n > 1 << 30) throw new Error('string too long (' + n + ' bytes)');
      this.need(n);
      const s = this.b.subarray(this.p, this.p + n); this.p += n;
      return s;
    }
  }

  function readValue(r, type, depth) {
    switch (type) {
      case T.UINT8: return r.u8();
      case T.INT8: return r.i8();
      case T.UINT16: return r.u16();
      case T.INT16: return r.i16();
      case T.UINT32: return r.u32();
      case T.INT32: return r.i32();
      case T.FLOAT32: return r.f32();
      case T.BOOL: { const v = r.u8(); return v !== 0; }
      case T.UINT64: return r.u64();
      case T.INT64: return r.i64();
      case T.FLOAT64: return r.f64();
      case T.STRING: return utf8.decode(r.str());
      case T.ARRAY: {
        if (depth > 4) throw new Error('arrays nested too deep');
        const et = r.u32(); const n = r.len('array');
        if (FIXED[et] !== undefined) {
          r.need(n * FIXED[et]);
        }
        const out = new Array(n);
        for (let i = 0; i < n; i++) out[i] = readValue(r, et, depth + 1);
        out.elemType = et;
        return out;
      }
      default: throw new Error('unknown metadata value type ' + type + ' at byte ' + (r.base + r.p - 4));
    }
  }

  // Parse the header (magic .. end of tensor infos) from `bytes`, which holds the file's first bytes.
  // Throws NeedMore(n) if bytes are not enough; the caller re-reads a bigger prefix.
  function parseHeader(bytes, fileSize) {
    const r = new Reader(bytes, 0);
    const magic = r.u32();
    if (magic !== MAGIC) {
      const m = Array.from(bytes.subarray(0, 4)).map(x => x.toString(16).padStart(2, '0')).join(' ');
      throw new Error('not a GGUF file (first bytes ' + m + ', expected 47 47 55 46 "GGUF")');
    }
    let version = r.u32();
    if (version > 0xffff && (version >>> 24) <= 3 && (version & 0xffff) === 0) {
      const be = new Error('big-endian GGUF (version bytes ' + (version >>> 24) + '): this tool reads little-endian files only');
      be.bigEndian = true; throw be;
    }
    if (version < 1 || version > 3) throw new Error('unsupported GGUF version ' + version);
    r.wide = version >= 2;
    const nTensors = r.len('tensor count');
    const nKV = r.len('kv count');
    if (nKV > 1e6 || nTensors > 1e7) throw new Error('implausible counts: ' + nKV + ' keys, ' + nTensors + ' tensors');
    const kv = [];
    const kvMap = Object.create(null);
    for (let i = 0; i < nKV; i++) {
      const start = r.p;
      const key = utf8.decode(r.str());
      const type = r.u32();
      const vstart = r.p;
      const value = readValue(r, type, 0);
      const e = { key, type, value, start, vstart, end: r.p };
      if (type === T.ARRAY) e.elemType = value.elemType;
      kv.push(e); kvMap[key] = e;
    }
    const kvEnd = r.p;
    const tensors = [];
    for (let i = 0; i < nTensors; i++) {
      const start = r.p;
      const name = utf8.decode(r.str());
      const nd = r.u32();
      if (nd > 8) throw new Error('tensor ' + name + ' has ' + nd + ' dims');
      const dims = [];
      for (let d = 0; d < nd; d++) dims.push(r.wide ? r.u64() : BigInt(r.u32()));
      const type = r.u32();
      const offset = r.u64();
      tensors.push({ name, dims, type, offset, start, end: r.p, index: i });
    }
    const headerEnd = r.p;
    let alignment = 32;
    const ak = kvMap['general.alignment'];
    if (ak && typeof ak.value === 'number' && ak.value > 0) alignment = ak.value;
    else if (ak && typeof ak.value === 'bigint' && ak.value > 0n && ak.value < 1n << 40n) alignment = Number(ak.value);
    const dataStart = alignUp(headerEnd, alignment);
    for (const t of tensors) {
      const info = tensorBytes(t.type, t.dims);
      t.typeName = info.name; t.nbytes = info.bytes; t.elements = info.elements; t.sizeError = info.error;
      t.absStart = dataStart + Number(t.offset);
      t.absEnd = info.bytes == null ? null : t.absStart + info.bytes;
    }
    return { version, nTensors, nKV, kv, kvMap, kvEnd, tensors, headerEnd, alignment, dataStart, fileSize };
  }

  function alignUp(x, a) { return Math.ceil(x / a) * a; }

  function tensorBytes(type, dims) {
    const g = GGML[type];
    let el = 1n;
    for (const d of dims) el *= BigInt(d);
    const elements = Number(el);
    if (!g) return { name: 'type#' + type, bytes: null, elements, error: 'unknown ggml type ' + type };
    const [name, blk, size] = g;
    const ne0 = dims.length ? Number(dims[0]) : 1;
    let error = null;
    if (ne0 % blk !== 0) error = 'first dim ' + ne0 + ' not a multiple of block ' + blk;
    return { name, bytes: Math.ceil(elements / blk) * size, elements, error };
  }

  // ---------- writer ----------
  class Writer {
    constructor() { this.parts = []; this.len = 0; this.buf = new Uint8Array(1 << 16); this.p = 0; }
    ensure(n) {
      if (this.p + n <= this.buf.length) return;
      let sz = this.buf.length; while (this.p + n > sz) sz *= 2;
      const nb = new Uint8Array(sz); nb.set(this.buf.subarray(0, this.p)); this.buf = nb;
    }
    dv() { return new DataView(this.buf.buffer); }
    u8(v) { this.ensure(1); this.buf[this.p++] = v & 255; }
    i8(v) { this.ensure(1); this.dv().setInt8(this.p, v); this.p += 1; }
    u16(v) { this.ensure(2); this.dv().setUint16(this.p, v, true); this.p += 2; }
    i16(v) { this.ensure(2); this.dv().setInt16(this.p, v, true); this.p += 2; }
    u32(v) { this.ensure(4); this.dv().setUint32(this.p, v >>> 0, true); this.p += 4; }
    i32(v) { this.ensure(4); this.dv().setInt32(this.p, v, true); this.p += 4; }
    f32(v) { this.ensure(4); this.dv().setFloat32(this.p, v, true); this.p += 4; }
    f64(v) { this.ensure(8); this.dv().setFloat64(this.p, v, true); this.p += 8; }
    u64(v) { this.ensure(8); this.dv().setBigUint64(this.p, BigInt(v), true); this.p += 8; }
    i64(v) { this.ensure(8); this.dv().setBigInt64(this.p, BigInt(v), true); this.p += 8; }
    bytes(b) { this.ensure(b.length); this.buf.set(b, this.p); this.p += b.length; }
    str(s) { const b = typeof s === 'string' ? utf8enc.encode(s) : s; this.u64(b.length); this.bytes(b); }
    zeros(n) { this.ensure(n); this.buf.fill(0, this.p, this.p + n); this.p += n; }
    out() { return this.buf.slice(0, this.p); }
  }

  function writeValue(w, type, v, elemType) {
    switch (type) {
      case T.UINT8: return w.u8(v);
      case T.INT8: return w.i8(v);
      case T.UINT16: return w.u16(v);
      case T.INT16: return w.i16(v);
      case T.UINT32: return w.u32(v);
      case T.INT32: return w.i32(v);
      case T.FLOAT32: return w.f32(v);
      case T.BOOL: return w.u8(v ? 1 : 0);
      case T.UINT64: return w.u64(v);
      case T.INT64: return w.i64(v);
      case T.FLOAT64: return w.f64(v);
      case T.STRING: return w.str(v);
      case T.ARRAY: {
        const et = elemType != null ? elemType : v.elemType;
        w.u32(et); w.u64(v.length);
        for (const x of v) writeValue(w, et, x, x && x.elemType);
        return;
      }
      default: throw new Error('cannot write type ' + type);
    }
  }

  // Encode one KV pair to bytes.
  function encodeKV(key, type, value, elemType) {
    const w = new Writer(); w.str(key); w.u32(type); writeValue(w, type, value, elemType); return w.out();
  }

  function encodeTensorInfo(name, dims, type, offset) {
    const w = new Writer(); w.str(name); w.u32(dims.length);
    for (const d of dims) w.u64(d);
    w.u32(type); w.u64(offset); return w.out();
  }

  /* Build a whole GGUF file in memory (used for specimens and tests).
     spec: { version=3, kv:[[key,type,value,elemType?]], tensors:[{name,dims,type,data:Uint8Array}],
             alignment (written as general.alignment if not 32 or forceAlignKey),
             fillPadding(Uint8Array) optional bytes placed at start of header padding,
             trailing: Uint8Array appended after the last tensor } */
  function buildFile(spec) {
    const align = spec.alignment || 32;
    const kvs = spec.kv.slice();
    if (align !== 32 || spec.forceAlignKey) kvs.unshift(['general.alignment', T.UINT32, align]);
    const w = new Writer();
    w.u32(MAGIC); w.u32(spec.version || 3);
    w.u64(spec.tensors.length); w.u64(kvs.length);
    for (const [k, t, v, et] of kvs) { w.str(k); w.u32(t); writeValue(w, t, v, et); }
    let off = 0; const offs = [];
    for (const t of spec.tensors) {
      offs.push(off);
      off = alignUp(off + t.data.length, align);
    }
    spec.tensors.forEach((t, i) => {
      w.str(t.name); w.u32(t.dims.length);
      for (const d of t.dims) w.u64(d);
      w.u32(t.type); w.u64(offs[i]);
    });
    const headerEnd = w.p;
    const dataStart = alignUp(headerEnd, align);
    const pad = dataStart - headerEnd;
    if (spec.fillPadding) {
      if (spec.fillPadding.length > pad) throw new Error('padding fill too large');
      w.bytes(spec.fillPadding); w.zeros(pad - spec.fillPadding.length);
    } else w.zeros(pad);
    spec.tensors.forEach((t, i) => {
      w.bytes(t.data);
      // like llama.cpp's writer, every tensor (the last one too) is padded up to the alignment
      const next = i + 1 < spec.tensors.length ? offs[i + 1] : alignUp(offs[i] + t.data.length, align);
      w.zeros(next - (offs[i] + t.data.length));
    });
    if (spec.trailing) w.bytes(spec.trailing);
    return w.out();
  }

  // ---------- helpers ----------
  function fp16ToFloat(h) {
    const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
    if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? NaN : s * Infinity;
    return s * Math.pow(2, e - 15) * (1 + f / 1024);
  }
  function floatToFp16(v) {
    const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
    f32[0] = v; const x = u32[0];
    const sign = (x >>> 16) & 0x8000; let e = ((x >>> 23) & 0xff) - 127 + 15; let m = x & 0x7fffff;
    if (e <= 0) { if (e < -10) return sign; m = (m | 0x800000) >> (1 - e); return sign | ((m + 0x1000) >> 13); }
    if (e >= 31) return sign | 0x7c00;
    return sign | (e << 10) | ((m + 0x1000) >> 13);
  }

  function valueSummary(e, max) {
    max = max || 120;
    const v = e.value;
    if (e.type === T.ARRAY) {
      const et = TNAME[e.elemType] || '?';
      const head = v.slice(0, 6).map(x => typeof x === 'string' ? JSON.stringify(x) : String(x)).join(', ');
      return '[' + et + ' x ' + v.length.toLocaleString('en-US') + '] ' + head + (v.length > 6 ? ', ...' : '');
    }
    if (e.type === T.STRING) {
      const s = v.length > max ? v.slice(0, max) + '... (' + v.length.toLocaleString('en-US') + ' chars)' : v;
      return JSON.stringify(s);
    }
    return String(v);
  }

  const api = { MAGIC, T, TNAME, GGML, NeedMore, Reader, parseHeader, tensorBytes, alignUp, Writer, writeValue,
    encodeKV, encodeTensorInfo, buildFile, fp16ToFloat, floatToFp16, valueSummary, utf8enc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GGUF = api;
})(typeof self !== 'undefined' ? self : this);
