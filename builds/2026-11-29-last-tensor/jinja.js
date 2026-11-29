/* jinja.js - a small Jinja2 interpreter for LLM chat templates.
   Implements the subset real chat templates use, with Hugging Face's settings
   (trim_blocks, lstrip_blocks, loopcontrols, immutable sandbox, raise_exception, strftime_now, tojson
   with ensure_ascii=False). It never touches the network, files or JS globals. */
(function (root) {
  'use strict';

  class TemplateError extends Error {
    constructor(msg, line) { super(msg + (line ? ' (line ' + line + ')' : '')); this.name = 'TemplateError'; this.line = line; }
  }
  class SandboxError extends TemplateError { constructor(m, l) { super(m, l); this.name = 'SecurityError'; } }
  class RaisedError extends TemplateError { constructor(m) { super(m); this.name = 'raise_exception'; this.raised = true; } }

  // ---------------- segmenting + whitespace control ----------------
  function segment(src) {
    const segs = [];
    let i = 0, line = 1;
    const n = src.length;
    const countLines = (a, b) => { for (let k = a; k < b; k++) if (src.charCodeAt(k) === 10) line++; };
    while (i < n) {
      let j = src.indexOf('{', i);
      while (j !== -1 && j + 1 < n && '{%#'.indexOf(src[j + 1]) === -1) j = src.indexOf('{', j + 1);
      if (j === -1 || j + 1 >= n) { segs.push({ kind: 'text', s: src.slice(i), line }); countLines(i, n); break; }
      if (j > i) { segs.push({ kind: 'text', s: src.slice(i, j), line }); countLines(i, j); }
      const open = src[j + 1];
      const kind = open === '{' ? 'var' : open === '%' ? 'block' : 'comment';
      let k = j + 2;
      let lmod = '';
      if (src[k] === '-' || src[k] === '+') { lmod = src[k]; k++; }
      let end, rmod = '', body;
      if (kind === 'comment') {
        end = src.indexOf('#}', k);
        if (end === -1) throw new TemplateError('unclosed comment', line);
        if (src[end - 1] === '-' && end - 1 >= k) { rmod = '-'; body = src.slice(k, end - 1); } else body = src.slice(k, end);
        end += 2;
      } else {
        const close = kind === 'var' ? '}}' : '%}';
        let q = null, p = k;
        for (; p < n; p++) {
          const c = src[p];
          if (q) { if (c === '\\') { p++; continue; } if (c === q) q = null; continue; }
          if (c === '"' || c === "'") { q = c; continue; }
          if (src.startsWith(close, p)) break;
        }
        if (p >= n) throw new TemplateError('unclosed ' + (kind === 'var' ? '{{' : '{%') + ' tag', line);
        let bend = p;
        if (src[p - 1] === '-' && p - 1 >= k) { rmod = '-'; bend = p - 1; } else if (src[p - 1] === '+' && p - 1 >= k) { rmod = '+'; bend = p - 1; }
        body = src.slice(k, bend);
        end = p + 2;
      }
      const seg = { kind, s: body.trim(), lmod, rmod, line };
      countLines(j, end);
      i = end;
      if (kind === 'block' && /^raw$/.test(seg.s)) {
        const m = /\{%-?\s*endraw\s*-?%\}/.exec(src.slice(i));
        if (!m) throw new TemplateError('unclosed raw block', line);
        segs.push(seg);
        segs.push({ kind: 'text', s: src.slice(i, i + m.index), line, raw: true });
        countLines(i, i + m.index + m[0].length);
        i += m.index + m[0].length;
        segs.push({ kind: 'block', s: 'endraw', lmod: '', rmod: m[0].includes('-%}') ? '-' : '', line });
        continue;
      }
      segs.push(seg);
    }
    // whitespace control: '-' strips, trim_blocks removes first newline after block/comment,
    // lstrip_blocks removes indentation before a block/comment tag at the start of a line.
    for (let s = 0; s < segs.length; s++) {
      const g = segs[s];
      if (g.kind !== 'text' || g.raw) continue;
      const prev = segs[s - 1], next = segs[s + 1];
      if (prev && prev.kind !== 'text') {
        if (prev.rmod === '-') g.s = g.s.replace(/^\s+/, '');
        else if (prev.kind !== 'var' && prev.rmod !== '+') g.s = g.s.replace(/^\r?\n/, '');
      }
      if (next && next.kind !== 'text') {
        if (next.lmod === '-') g.s = g.s.replace(/\s+$/, '');
        else if (next.kind !== 'var' && next.lmod !== '+') {
          const m = /(^|\n)([ \t]*)$/.exec(g.s);
          if (m && m[2].length) g.s = g.s.slice(0, g.s.length - m[2].length);
        }
      }
    }
    // keep_trailing_newline = False: drop one trailing newline of the template source
    const last = segs[segs.length - 1];
    if (last && last.kind === 'text' && !last.raw) last.s = last.s.replace(/\r?\n$/, '');
    return segs.filter(g => g.kind !== 'comment' && !(g.kind === 'text' && g.s === ''));
  }

  // ---------------- expression lexer ----------------
  const OPS = ['**', '//', '==', '!=', '<=', '>=', '+', '-', '*', '/', '%', '~', '<', '>', '|', '.', ',', ':', '(', ')', '[', ']', '{', '}', '='];
  function lex(s, line) {
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1, out = '';
        while (j < s.length && s[j] !== c) {
          if (s[j] === '\\') {
            const e = s[j + 1];
            const map = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '0': '\0', a: '\x07', b: '\b', f: '\f', v: '\v' };
            if (e in map) { out += map[e]; j += 2; continue; }
            if (e === 'x') { out += String.fromCharCode(parseInt(s.substr(j + 2, 2), 16)); j += 4; continue; }
            if (e === 'u') { out += String.fromCharCode(parseInt(s.substr(j + 2, 4), 16)); j += 6; continue; }
            if (e === 'U') { out += String.fromCodePoint(parseInt(s.substr(j + 2, 8), 16)); j += 10; continue; }
            if (e === '\n') { j += 2; continue; }
            out += '\\'; j++; continue;
          }
          out += s[j++];
        }
        if (j >= s.length) throw new TemplateError('unterminated string', line);
        toks.push({ t: 'str', v: out, raw: s.slice(i, j + 1) });
        i = j + 1; continue;
      }
      if (/[0-9]/.test(c)) {
        const m = /^(\d[\d_]*)(\.\d[\d_]*)?([eE][+-]?\d+)?/.exec(s.slice(i));
        const txt = m[0].replace(/_/g, '');
        toks.push({ t: 'num', v: Number(txt), float: !!(m[2] || m[3]) });
        i += m[0].length; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
        toks.push({ t: 'name', v: m[0] }); i += m[0].length; continue;
      }
      const op = OPS.find(o => s.startsWith(o, i));
      if (!op) throw new TemplateError('unexpected character ' + JSON.stringify(c), line);
      toks.push({ t: 'op', v: op }); i += op.length;
    }
    toks.push({ t: 'end' });
    return toks;
  }

  // ---------------- parser ----------------
  class ExprParser {
    constructor(toks, line) { this.k = toks; this.i = 0; this.line = line; }
    peek(o) { return this.k[this.i + (o || 0)]; }
    next() { return this.k[this.i++]; }
    isOp(v) { const t = this.peek(); return t.t === 'op' && t.v === v; }
    isName(v) { const t = this.peek(); return t.t === 'name' && t.v === v; }
    eatOp(v) { if (this.isOp(v)) { this.i++; return true; } return false; }
    eatName(v) { if (this.isName(v)) { this.i++; return true; } return false; }
    expectOp(v) { if (!this.eatOp(v)) throw this.err('expected "' + v + '"'); }
    err(m) { const t = this.peek(); return new TemplateError(m + ', got ' + (t.t === 'end' ? 'end of tag' : JSON.stringify(t.v)), this.line); }
    atEnd() { return this.peek().t === 'end'; }

    expr() { return this.cond(); }
    cond() {
      const a = this.or();
      if (this.isName('if')) {
        this.i++;
        const test = this.or();
        let b = null;
        if (this.eatName('else')) b = this.cond();
        return { t: 'cond', test, a, b };
      }
      return a;
    }
    or() { let l = this.and(); while (this.eatName('or')) l = { t: 'or', l, r: this.and() }; return l; }
    and() { let l = this.not(); while (this.eatName('and')) l = { t: 'and', l, r: this.not() }; return l; }
    not() { if (this.isName('not') && !(this.peek(1).t === 'name' && this.peek(1).v === 'in')) { this.i++; return { t: 'not', e: this.not() }; } return this.cmp(); }
    cmp() {
      const first = this.add();
      const ops = [];
      for (;;) {
        const t = this.peek();
        if (t.t === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(t.v)) { this.i++; ops.push([t.v, this.add()]); }
        else if (this.isName('in')) { this.i++; ops.push(['in', this.add()]); }
        else if (this.isName('not') && this.peek(1).t === 'name' && this.peek(1).v === 'in') { this.i += 2; ops.push(['notin', this.add()]); }
        else break;
      }
      return ops.length ? { t: 'cmp', first, ops } : first;
    }
    add() {
      let l = this.concat();
      for (;;) {
        if (this.isOp('+') || this.isOp('-')) { const op = this.next().v; l = { t: 'bin', op, l, r: this.concat() }; }
        else return l;
      }
    }
    concat() { let l = this.mul(); while (this.eatOp('~')) l = { t: 'bin', op: '~', l, r: this.mul() }; return l; }
    mul() {
      let l = this.pow();
      for (;;) {
        const t = this.peek();
        if (t.t === 'op' && ['*', '/', '//', '%'].includes(t.v)) { this.i++; l = { t: 'bin', op: t.v, l, r: this.pow() }; }
        else return l;
      }
    }
    pow() { let l = this.unary(); while (this.eatOp('**')) l = { t: 'bin', op: '**', l, r: this.unary() }; return l; }
    unary() {
      if (this.eatOp('-')) return { t: 'neg', e: this.unary() };
      if (this.eatOp('+')) return this.unary();
      let e = this.postfix(this.primary());
      return this.filters(e);
    }
    filters(e) {
      for (;;) {
        if (this.eatOp('|')) {
          const nm = this.dotted();
          const { args, kwargs } = this.isOp('(') ? this.callArgs() : { args: [], kwargs: {} };
          e = { t: 'filter', obj: e, name: nm, args, kwargs };
          e = this.postfix(e);
        } else if (this.isName('is')) {
          this.i++;
          const neg = this.eatName('not');
          const nmTok = this.next();
          if (nmTok.t !== 'name' && !(nmTok.t === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(nmTok.v))) throw this.err('expected test name');
          let name = nmTok.v;
          const alias = { '==': 'eq', '!=': 'ne', '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge', equalto: 'eq', lessthan: 'lt', greaterthan: 'gt' };
          name = alias[name] || name;
          let args = [], kwargs = {};
          if (this.isOp('(')) ({ args, kwargs } = this.callArgs());
          else {
            const t = this.peek();
            if (t.t === 'str' || t.t === 'num' || (t.t === 'name' && !['and', 'or', 'else', 'if', 'in', 'not', 'is', 'for', 'recursive'].includes(t.v))) args = [this.postfix(this.primary())];
          }
          e = { t: 'test', obj: e, name, args, kwargs, neg };
        } else return e;
      }
    }
    dotted() {
      const t = this.next(); if (t.t !== 'name') throw this.err('expected filter name');
      let n = t.v; while (this.isOp('.') && this.peek(1).t === 'name') { this.i++; n += '.' + this.next().v; }
      return n;
    }
    callArgs() {
      this.expectOp('(');
      const args = [], kwargs = {};
      while (!this.isOp(')')) {
        if (this.peek().t === 'name' && this.peek(1).t === 'op' && this.peek(1).v === '=') {
          const k = this.next().v; this.i++; kwargs[k] = this.expr();
        } else if (this.isOp('*') || this.isOp('**')) throw this.err('star-args are not supported');
        else args.push(this.expr());
        if (!this.eatOp(',')) break;
      }
      this.expectOp(')');
      return { args, kwargs };
    }
    postfix(e) {
      for (;;) {
        if (this.isOp('.')) {
          this.i++;
          const t = this.next();
          if (t.t === 'name') e = { t: 'getattr', obj: e, name: t.v };
          else if (t.t === 'num') e = { t: 'getitem', obj: e, key: { t: 'lit', v: t.v } };
          else throw this.err('expected attribute name');
        } else if (this.isOp('[')) {
          this.i++;
          let a = null, b = null, c = null, isSlice = false;
          if (!this.isOp(':')) a = this.expr();
          if (this.eatOp(':')) {
            isSlice = true;
            if (!this.isOp(']') && !this.isOp(':')) b = this.expr();
            if (this.eatOp(':')) { if (!this.isOp(']')) c = this.expr(); }
          }
          this.expectOp(']');
          e = isSlice ? { t: 'slice', obj: e, start: a, stop: b, step: c } : { t: 'getitem', obj: e, key: a };
        } else if (this.isOp('(')) {
          const { args, kwargs } = this.callArgs();
          e = { t: 'call', fn: e, args, kwargs };
        } else return e;
      }
    }
    primary() {
      const t = this.next();
      if (t.t === 'str') {
        let v = t.v;
        while (this.peek().t === 'str') v += this.next().v; // implicit concatenation
        return { t: 'lit', v };
      }
      if (t.t === 'num') return { t: 'lit', v: t.v, float: t.float };
      if (t.t === 'name') {
        const m = { true: true, True: true, false: false, False: false, none: null, None: null };
        if (t.v in m) return { t: 'lit', v: m[t.v] };
        return { t: 'name', n: t.v };
      }
      if (t.t === 'op' && t.v === '(') {
        if (this.eatOp(')')) return { t: 'tuple', items: [] };
        const e = this.expr();
        if (this.isOp(',')) {
          const items = [e];
          while (this.eatOp(',')) { if (this.isOp(')')) break; items.push(this.expr()); }
          this.expectOp(')');
          return { t: 'tuple', items };
        }
        this.expectOp(')');
        return e;
      }
      if (t.t === 'op' && t.v === '[') {
        const items = [];
        while (!this.isOp(']')) { items.push(this.expr()); if (!this.eatOp(',')) break; }
        this.expectOp(']');
        return { t: 'list', items };
      }
      if (t.t === 'op' && t.v === '{') {
        const pairs = [];
        while (!this.isOp('}')) {
          const k = this.expr(); this.expectOp(':'); const v = this.expr(); pairs.push([k, v]);
          if (!this.eatOp(',')) break;
        }
        this.expectOp('}');
        return { t: 'dict', pairs };
      }
      this.i--;
      throw this.err('unexpected token');
    }
    // assignment target: name | name.attr | a, b
    target() {
      const t = this.next(); if (t.t !== 'name') throw this.err('expected a name');
      if (this.isOp('.')) { this.i++; const a = this.next(); if (a.t !== 'name') throw this.err('expected attribute'); return { kind: 'attr', obj: t.v, attr: a.v }; }
      const names = [t.v];
      while (this.isOp(',')) { this.i++; const u = this.next(); if (u.t !== 'name') throw this.err('expected a name'); names.push(u.v); }
      return names.length > 1 ? { kind: 'unpack', names } : { kind: 'name', name: t.v };
    }
    // expression possibly being a bare tuple "a, b"
    tupleExpr() {
      const e = this.expr();
      if (!this.isOp(',')) return e;
      const items = [e]; while (this.eatOp(',')) { if (this.atEnd()) break; items.push(this.expr()); }
      return { t: 'tuple', items };
    }
  }

  function parse(src) {
    const segs = segment(src);
    let pos = 0;
    function blockWord(seg) { return /^[A-Za-z_]+/.exec(seg.s)?.[0] || ''; }
    function parseBody(stops) {
      const body = [];
      while (pos < segs.length) {
        const g = segs[pos];
        if (g.kind === 'text') { body.push({ type: 'text', s: g.s }); pos++; continue; }
        if (g.kind === 'var') {
          const p = new ExprParser(lex(g.s, g.line), g.line);
          const e = p.tupleExpr(); if (!p.atEnd()) throw p.err('unexpected token after expression');
          body.push({ type: 'out', e, line: g.line }); pos++; continue;
        }
        const w = blockWord(g);
        if (stops.includes(w)) return { body, stop: w, seg: g };
        pos++;
        body.push(parseStmt(w, g));
      }
      if (stops.length) throw new TemplateError('missing {% ' + stops[stops.length - 1] + ' %}');
      return { body, stop: null };
    }
    function exprOf(g, skipWord) {
      const toks = lex(g.s, g.line);
      const p = new ExprParser(toks, g.line);
      if (skipWord) p.i++;
      return p;
    }
    function parseStmt(w, g) {
      const line = g.line;
      switch (w) {
        case 'if': {
          const branches = [];
          let p = exprOf(g, true); let cond = p.expr(); if (!p.atEnd()) throw p.err('unexpected token');
          let els = null;
          for (;;) {
            const r = parseBody(['elif', 'else', 'endif']);
            branches.push({ cond, body: r.body });
            pos++;
            if (r.stop === 'elif') { p = exprOf(r.seg, true); cond = p.expr(); if (!p.atEnd()) throw p.err('unexpected token'); continue; }
            if (r.stop === 'else') { const r2 = parseBody(['endif']); els = r2.body; pos++; }
            break;
          }
          return { type: 'if', branches, els, line };
        }
        case 'for': {
          const p = exprOf(g, true);
          const names = [];
          const t0 = p.next(); if (t0.t !== 'name') throw p.err('expected loop variable');
          names.push(t0.v);
          while (p.eatOp(',')) { const t = p.next(); if (t.t !== 'name') throw p.err('expected loop variable'); names.push(t.v); }
          if (!p.eatName('in')) throw p.err('expected "in"');
          const iter = p.or();
          let filter = null;
          if (p.eatName('if')) filter = p.expr();
          const recursive = p.eatName('recursive');
          if (!p.atEnd()) throw p.err('unexpected token in for');
          const r = parseBody(['else', 'endfor']); pos++;
          let els = null;
          if (r.stop === 'else') { const r2 = parseBody(['endfor']); els = r2.body; pos++; }
          return { type: 'for', names, iter, filter, body: r.body, els, recursive, line };
        }
        case 'set': {
          const p = exprOf(g, true);
          const target = p.target();
          if (p.eatOp('=')) {
            const e = p.tupleExpr(); if (!p.atEnd()) throw p.err('unexpected token in set');
            return { type: 'set', target, e, line };
          }
          let filters = [];
          while (p.eatOp('|')) { const nm = p.dotted(); const a = p.isOp('(') ? p.callArgs() : { args: [], kwargs: {} }; filters.push({ name: nm, args: a.args, kwargs: a.kwargs }); }
          const r = parseBody(['endset']); pos++;
          return { type: 'setblock', target, body: r.body, filters, line };
        }
        case 'macro': {
          const p = exprOf(g, true);
          const nm = p.next(); if (nm.t !== 'name') throw p.err('expected macro name');
          p.expectOp('(');
          const params = [];
          while (!p.isOp(')')) {
            const a = p.next(); if (a.t !== 'name') throw p.err('expected parameter');
            let def = null; if (p.eatOp('=')) def = p.expr();
            params.push({ name: a.v, def });
            if (!p.eatOp(',')) break;
          }
          p.expectOp(')');
          const r = parseBody(['endmacro']); pos++;
          return { type: 'macro', name: nm.v, params, body: r.body, line };
        }
        case 'call': {
          const p = exprOf(g, true); const e = p.expr();
          const r = parseBody(['endcall']); pos++;
          return { type: 'callblock', e, body: r.body, line };
        }
        case 'filter': {
          const p = exprOf(g, true); const filters = [];
          do { const nm = p.dotted(); const a = p.isOp('(') ? p.callArgs() : { args: [], kwargs: {} }; filters.push({ name: nm, args: a.args, kwargs: a.kwargs }); } while (p.eatOp('|'));
          const r = parseBody(['endfilter']); pos++;
          return { type: 'filterblock', filters, body: r.body, line };
        }
        case 'raw': { const r = parseBody(['endraw']); pos++; return { type: 'group', body: r.body }; }
        case 'generation': { const r = parseBody(['endgeneration']); pos++; return { type: 'group', body: r.body }; }
        case 'break': return { type: 'break', line };
        case 'continue': return { type: 'continue', line };
        case 'do': { const p = exprOf(g, true); return { type: 'do', e: p.expr(), line }; }
        case 'include': case 'import': case 'from': case 'extends': case 'block':
          throw new TemplateError('{% ' + w + ' %} is not available to chat templates', line);
        default:
          throw new TemplateError('unknown tag {% ' + (w || g.s) + ' %}', line);
      }
    }
    const r = parseBody([]);
    return { type: 'template', body: r.body };
  }

  // ---------------- runtime values ----------------
  class Undef {
    constructor(name) { this.name = name; }
    toString() { return ''; }
  }
  const isUndef = v => v instanceof Undef;
  class Namespace { constructor(o) { Object.assign(this, o); } }
  class Macro { constructor(fn, name) { this.fn = fn; this.name = name; } }
  class PyFunc { constructor(fn, name) { this.fn = fn; this.name = name; } }
  class LoopObj { }

  function isDict(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Undef) && !(v instanceof Macro) && !(v instanceof PyFunc); }
  function truthy(v) {
    if (v === null || v === undefined || v === false || isUndef(v)) return false;
    if (v === true) return true;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (v instanceof Namespace || v instanceof LoopObj || v instanceof Macro || v instanceof PyFunc) return true;
    if (isDict(v)) return Object.keys(v).length > 0;
    return !!v;
  }
  function typeName(v) {
    if (v === null) return 'NoneType';
    if (isUndef(v)) return 'Undefined';
    if (typeof v === 'string') return 'str';
    if (typeof v === 'boolean') return 'bool';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
    if (Array.isArray(v)) return v.isTuple ? 'tuple' : 'list';
    if (v instanceof Namespace) return 'Namespace';
    if (v instanceof Macro) return 'Macro';
    if (v instanceof PyFunc) return 'builtin_function_or_method';
    return 'dict';
  }
  function pyStrRepr(s) {
    const q = s.includes("'") && !s.includes('"') ? '"' : "'";
    let out = q;
    for (const ch of s) {
      if (ch === q || ch === '\\') out += '\\' + ch;
      else if (ch === '\n') out += '\\n'; else if (ch === '\t') out += '\\t'; else if (ch === '\r') out += '\\r';
      else out += ch;
    }
    return out + q;
  }
  function pyRepr(v) {
    if (typeof v === 'string') return pyStrRepr(v);
    if (Array.isArray(v)) { const inner = v.map(pyRepr).join(', '); return v.isTuple ? '(' + inner + (v.length === 1 ? ',' : '') + ')' : '[' + inner + ']'; }
    if (isDict(v) && !(v instanceof Namespace) && !(v instanceof LoopObj)) return '{' + Object.keys(v).map(k => pyStrRepr(k) + ': ' + pyRepr(v[k])).join(', ') + '}';
    return pyStr(v);
  }
  function pyStr(v) {
    if (v === null) return 'None';
    if (v === true) return 'True';
    if (v === false) return 'False';
    if (isUndef(v) || v === undefined) return '';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') {
      if (Number.isInteger(v) && v.isFloat) return v + '.0';
      if (Number.isFinite(v)) return String(v);
      return v > 0 ? 'inf' : v < 0 ? '-inf' : 'nan';
    }
    if (Array.isArray(v) || isDict(v)) {
      if (v instanceof Namespace) return '<Namespace>';
      if (v instanceof LoopObj) return '<LoopContext>';
      return pyRepr(v);
    }
    if (v instanceof Macro) return '<Macro ' + v.name + '>';
    if (v instanceof PyFunc) return '<built-in ' + v.name + '>';
    return String(v);
  }
  function pyEq(a, b) {
    if (isUndef(a) || isUndef(b)) return isUndef(a) && isUndef(b);
    if (a === b) return true;
    if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
    if (typeof b === 'boolean' && typeof a === 'number') return (b ? 1 : 0) === a;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
    if (isDict(a) && isDict(b)) { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => k in b && pyEq(a[k], b[k])); }
    return false;
  }

  // Python-ish JSON (json.dumps with ensure_ascii=False)
  function toJSON(v, indent, level, seps) {
    level = level || 0;
    const itemSep = seps ? seps[0] : (indent != null ? ',' : ', ');
    const keySep = seps ? seps[1] : ': ';
    const ws = indent != null ? (typeof indent === 'number' ? ' '.repeat(indent) : String(indent)) : null;
    const nl = (l) => ws == null ? '' : '\n' + ws.repeat(l);
    if (v === null || isUndef(v) || v === undefined) return 'null';
    if (v === true) return 'true'; if (v === false) return 'false';
    if (typeof v === 'number') return Number.isFinite(v) ? (Number.isInteger(v) && v.isFloat ? v + '.0' : String(v)) : (v > 0 ? 'Infinity' : v < 0 ? '-Infinity' : 'NaN');
    if (typeof v === 'string') return JSON.stringify(v).replace(/[\u007f]/g, c => c).replace(/\u2028|\u2029/g, c => c);
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      return '[' + v.map(x => nl(level + 1) + toJSON(x, indent, level + 1, seps)).join(itemSep) + nl(level) + ']';
    }
    if (isDict(v)) {
      const ks = Object.keys(v);
      if (!ks.length) return '{}';
      return '{' + ks.map(k => nl(level + 1) + JSON.stringify(k) + keySep + toJSON(v[k], indent, level + 1, seps)).join(itemSep) + nl(level) + '}';
    }
    throw new TemplateError('Object of type ' + typeName(v) + ' is not JSON serializable');
  }

  function pyIndex(len, i) { i = Math.trunc(i); return i < 0 ? i + len : i; }
  function pySlice(seq, start, stop, step) {
    const n = seq.length;
    step = step == null ? 1 : step;
    if (step === 0) throw new TemplateError('slice step cannot be zero');
    let lo, hi;
    if (step > 0) {
      lo = start == null ? 0 : Math.max(0, Math.min(n, pyIndex(n, start) < 0 ? 0 : pyIndex(n, start)));
      hi = stop == null ? n : Math.max(0, Math.min(n, pyIndex(n, stop) < 0 ? 0 : pyIndex(n, stop)));
    } else {
      lo = start == null ? n - 1 : Math.min(n - 1, pyIndex(n, start) < 0 ? -1 : pyIndex(n, start));
      hi = stop == null ? -1 : Math.min(n - 1, pyIndex(n, stop) < 0 ? -1 : pyIndex(n, stop));
    }
    const out = [];
    if (step > 0) for (let i = lo; i < hi; i += step) out.push(seq[i]);
    else for (let i = lo; i > hi; i += step) out.push(seq[i]);
    return typeof seq === 'string' ? out.join('') : out;
  }

  function pySplit(s, sep, maxsplit) {
    maxsplit = maxsplit == null ? -1 : maxsplit;
    if (sep == null) {
      const parts = []; let rest = s.replace(/^\s+/, '');
      while (rest.length) {
        if (maxsplit >= 0 && parts.length === maxsplit) { parts.push(rest); return parts; }
        const m = /\s+/.exec(rest);
        if (!m) { parts.push(rest); break; }
        parts.push(rest.slice(0, m.index)); rest = rest.slice(m.index + m[0].length);
      }
      return parts;
    }
    if (sep === '') throw new TemplateError('empty separator');
    const parts = s.split(sep);
    if (maxsplit >= 0 && parts.length > maxsplit + 1) return parts.slice(0, maxsplit).concat([parts.slice(maxsplit).join(sep)]);
    return parts;
  }
  function stripChars(s, chars, left, right) {
    if (chars == null) {
      if (left) s = s.replace(/^\s+/, ''); if (right) s = s.replace(/\s+$/, ''); return s;
    }
    let a = 0, b = s.length;
    if (left) while (a < b && chars.includes(s[a])) a++;
    if (right) while (b > a && chars.includes(s[b - 1])) b--;
    return s.slice(a, b);
  }

  function strMethod(s, name) {
    const M = {
      startswith: (p) => Array.isArray(p) ? p.some(x => s.startsWith(x)) : s.startsWith(p),
      endswith: (p) => Array.isArray(p) ? p.some(x => s.endsWith(x)) : s.endsWith(p),
      strip: (c) => stripChars(s, c, true, true), lstrip: (c) => stripChars(s, c, true, false), rstrip: (c) => stripChars(s, c, false, true),
      split: (sep, max) => pySplit(s, sep, max), rsplit: (sep, max) => { if (max == null || max < 0) return pySplit(s, sep); const p = pySplit(s, sep); const k = p.length - max; return k <= 1 ? p : [p.slice(0, k).join(sep == null ? ' ' : sep)].concat(p.slice(k)); },
      upper: () => s.toUpperCase(), lower: () => s.toLowerCase(), title: () => s.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase()),
      capitalize: () => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s,
      replace: (a, b, n) => { if (n == null || n < 0) return s.split(a).join(b); let out = s; let k = 0, idx = 0, r = ''; while (k < n) { const j = out.indexOf(a, idx); if (j < 0) break; r += out.slice(idx, j) + b; idx = j + a.length; k++; } return r + out.slice(idx); },
      find: (x) => s.indexOf(x), rfind: (x) => s.lastIndexOf(x), index: (x) => { const i = s.indexOf(x); if (i < 0) throw new TemplateError('substring not found'); return i; },
      count: (x) => x === '' ? s.length + 1 : s.split(x).length - 1,
      join: (arr) => arr.map(pyStr).join(s), splitlines: () => s.split(/\r?\n/).filter((x, i, a) => !(i === a.length - 1 && x === '')),
      isdigit: () => /^\d+$/.test(s), isalpha: () => /^[A-Za-z]+$/.test(s), isspace: () => /^\s+$/.test(s), isupper: () => s.toUpperCase() === s && /[A-Z]/.test(s), islower: () => s.toLowerCase() === s && /[a-z]/.test(s),
      zfill: (w) => s.padStart(w, '0'), center: (w) => { const p = Math.max(0, w - s.length); return ' '.repeat(Math.floor(p / 2)) + s + ' '.repeat(Math.ceil(p / 2)); },
      format: (...a) => { let k = 0; return s.replace(/\{(\d*)\}/g, (m, d) => pyStr(d === '' ? a[k++] : a[+d])); },
      removeprefix: (p) => s.startsWith(p) ? s.slice(p.length) : s, removesuffix: (p) => p && s.endsWith(p) ? s.slice(0, -p.length) : s,
    };
    return M[name] ? new PyFunc((args) => M[name](...args), 'str.' + name) : undefined;
  }
  function dictMethod(d, name) {
    const M = {
      items: () => Object.keys(d).map(k => tuple([k, d[k]])), keys: () => Object.keys(d), values: () => Object.keys(d).map(k => d[k]),
      get: (k, def) => Object.prototype.hasOwnProperty.call(d, k) ? d[k] : (def === undefined ? null : def),
    };
    return M[name] ? new PyFunc((args) => M[name](...args), 'dict.' + name) : undefined;
  }
  function listMethod(l, name) {
    const M = { index: (x) => { const i = l.findIndex(y => pyEq(x, y)); if (i < 0) throw new TemplateError('value not in list'); return i; }, count: (x) => l.filter(y => pyEq(x, y)).length };
    if (['append', 'extend', 'pop', 'insert', 'remove', 'clear', 'sort', 'reverse'].includes(name))
      return new PyFunc(() => { throw new SandboxError('access to attribute ' + JSON.stringify(name) + ' of list is unsafe (immutable sandbox)'); }, 'list.' + name);
    return M[name] ? new PyFunc((args) => M[name](...args), 'list.' + name) : undefined;
  }
  // Like jinja2's sandbox: an unsafe attribute yields an Undefined that raises SecurityError when used.
  let activeTrace = null;
  function unsafeUndef(msg, line) {
    const u = new Undef('unsafe'); u.unsafe = msg;
    if (activeTrace && activeTrace.unsafe) activeTrace.unsafe(msg, line);
    return u;
  }
  function tuple(a) { a.isTuple = true; return a; }

  function getAttr(obj, name, line) {
    if (isUndef(obj) && obj.unsafe) throw new SandboxError(obj.unsafe, line);
    if (name.startsWith('_')) return unsafeUndef('access to attribute ' + JSON.stringify(name) + ' of ' + JSON.stringify(typeName(obj)) + ' object is unsafe', line);
    if (isUndef(obj)) throw new TemplateError(JSON.stringify(obj.name) + ' is undefined (reading .' + name + ')', line);
    if (obj === null) throw new TemplateError("'None' has no attribute " + JSON.stringify(name), line);
    if (typeof obj === 'string') return strMethod(obj, name) || new Undef(name);
    if (Array.isArray(obj)) return listMethod(obj, name) || new Undef(name);
    if (obj instanceof Namespace || obj instanceof LoopObj) return Object.prototype.hasOwnProperty.call(obj, name) ? obj[name] : new Undef(name);
    if (isDict(obj)) {
      const m = dictMethod(obj, name);
      if (m) return m;
      return Object.prototype.hasOwnProperty.call(obj, name) ? obj[name] : new Undef(name);
    }
    return new Undef(name);
  }
  function getItem(obj, key, line) {
    if (isUndef(obj) && obj.unsafe) throw new SandboxError(obj.unsafe, line);
    if (typeof key === 'string' && key.startsWith('_')) return unsafeUndef('access to item ' + JSON.stringify(key) + ' is unsafe', line);
    if (isUndef(obj)) throw new TemplateError(JSON.stringify(obj.name) + ' is undefined (reading [' + pyRepr(key) + '])', line);
    if (Array.isArray(obj) || typeof obj === 'string') {
      if (typeof key !== 'number') return new Undef(String(key));
      const i = pyIndex(obj.length, key);
      if (i < 0 || i >= obj.length) return new Undef('[' + key + ']');
      return obj[i];
    }
    if (obj instanceof Namespace || obj instanceof LoopObj || isDict(obj)) {
      const k = String(key);
      return Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : (isDict(obj) && typeof key === 'string' ? (dictMethod(obj, key) || new Undef(k)) : new Undef(k));
    }
    if (obj === null) throw new TemplateError("'None' object is not subscriptable", line);
    return new Undef(String(key));
  }

  function iterate(v, line) {
    if (isUndef(v) || v === null && false) return [];
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') return Array.from(v);
    if (v instanceof Namespace) throw new TemplateError("'Namespace' object is not iterable", line);
    if (isDict(v)) return Object.keys(v);
    throw new TemplateError("'" + typeName(v) + "' object is not iterable", line);
  }
  function length(v) {
    if (typeof v === 'string' || Array.isArray(v)) return Array.from(v).length === v.length ? v.length : (typeof v === 'string' ? Array.from(v).length : v.length);
    if (isDict(v)) return Object.keys(v).length;
    if (isUndef(v)) return 0;
    throw new TemplateError("object of type '" + typeName(v) + "' has no len()");
  }
  function contains(container, item) {
    if (typeof container === 'string') { if (typeof item !== 'string') throw new TemplateError("'in <string>' requires string as left operand"); return container.includes(item); }
    if (Array.isArray(container)) return container.some(x => pyEq(x, item));
    if (isDict(container)) return Object.prototype.hasOwnProperty.call(container, String(item));
    if (isUndef(container)) return false;
    throw new TemplateError("argument of type '" + typeName(container) + "' is not iterable");
  }
  function cmpOrder(a, b) {
    if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === 'number' || typeof a === 'boolean') if (typeof b === 'number' || typeof b === 'boolean') return (+a) - (+b);
    throw new TemplateError("'<' not supported between instances of '" + typeName(a) + "' and '" + typeName(b) + "'");
  }

  const TESTS = {
    defined: v => !isUndef(v), undefined: v => isUndef(v), none: v => v === null,
    string: v => typeof v === 'string', number: v => typeof v === 'number', integer: v => typeof v === 'number' && Number.isInteger(v) && !v.isFloat,
    float: v => typeof v === 'number' && (!Number.isInteger(v) || !!v.isFloat), boolean: v => typeof v === 'boolean',
    true: v => v === true, false: v => v === false, mapping: v => isDict(v) && !(v instanceof Namespace) && !(v instanceof LoopObj),
    iterable: v => typeof v === 'string' || Array.isArray(v) || (isDict(v) && !(v instanceof Namespace)),
    sequence: v => typeof v === 'string' || Array.isArray(v) || (isDict(v) && !(v instanceof Namespace)),
    callable: v => v instanceof Macro || v instanceof PyFunc, odd: v => v % 2 === 1 || v % 2 === -1, even: v => v % 2 === 0,
    divisibleby: (v, n) => v % n === 0, eq: (a, b) => pyEq(a, b), ne: (a, b) => !pyEq(a, b),
    lt: (a, b) => cmpOrder(a, b) < 0, le: (a, b) => cmpOrder(a, b) <= 0, gt: (a, b) => cmpOrder(a, b) > 0, ge: (a, b) => cmpOrder(a, b) >= 0,
    in: (a, b) => contains(b, a), sameas: (a, b) => a === b, lower: v => typeof v === 'string' && v.toLowerCase() === v, upper: v => typeof v === 'string' && v.toUpperCase() === v,
    escaped: () => false,
  };

  function attrPath(obj, path, line) {
    let v = obj;
    for (const p of String(path).split('.')) v = /^\d+$/.test(p) ? getItem(v, +p, line) : getItem(v, p, line);
    return v;
  }

  // ---------------- renderer ----------------
  class Scope {
    constructor(parent, vars) { this.parent = parent; this.vars = vars || Object.create(null); }
    lookup(n) { for (let s = this; s; s = s.parent) if (n in s.vars) return s.vars[n]; return new Undef(n); }
    set(n, v) { this.vars[n] = v; }
  }
  class BreakSig { } class ContinueSig { }

  class Renderer {
    constructor(opts) {
      this.opts = opts || {};
      this.steps = 0; this.maxSteps = this.opts.maxSteps || 2e6;
      this.maxOut = this.opts.maxOutput || 4e6;
      this.trace = this.opts.trace || null; // optional hook(event)
    }
    tick(line) { if (++this.steps > this.maxSteps) throw new TemplateError('template ran too long (step limit)', line); }

    filter(name, v, args, kwargs, line, scope) {
      const a0 = args[0], a1 = args[1];
      switch (name) {
        case 'length': case 'count': return length(v);
        case 'trim': return stripChars(pyStr(v), a0 == null ? (kwargs.chars == null ? null : kwargs.chars) : a0, true, true);
        case 'upper': return pyStr(v).toUpperCase();
        case 'lower': return pyStr(v).toLowerCase();
        case 'capitalize': { const s = pyStr(v); return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s; }
        case 'title': return strMethod(pyStr(v), 'title').fn([]);
        case 'string': return pyStr(v);
        case 'safe': case 'e': case 'escape': case 'forceescape':
          if (name === 'safe') return v;
          return pyStr(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&#34;').replace(/'/g, '&#39;');
        case 'int': { if (typeof v === 'number') return Math.trunc(v); const n = parseInt(pyStr(v), 10); return Number.isNaN(n) ? (a0 == null ? 0 : a0) : n; }
        case 'float': { const n = parseFloat(pyStr(v)); const r = Number.isNaN(n) ? (a0 == null ? 0 : a0) : n; if (Number.isInteger(r)) { const x = new Number(r); } return r; }
        case 'abs': return Math.abs(v);
        case 'round': { const p = a0 || 0; const m = Math.pow(10, p); return Math.round(v * m) / m; }
        case 'default': case 'd': {
          const def = a0 === undefined ? (kwargs.default_value === undefined ? '' : kwargs.default_value) : a0;
          const bool = a1 !== undefined ? a1 : kwargs.boolean;
          if (isUndef(v) || (truthy(bool) && !truthy(v))) return def;
          return v;
        }
        case 'first': { const it = iterate(v, line); return it.length ? it[0] : new Undef('first'); }
        case 'last': { const it = iterate(v, line); return it.length ? it[it.length - 1] : new Undef('last'); }
        case 'list': return iterate(v, line).slice();
        case 'reverse': return typeof v === 'string' ? Array.from(v).reverse().join('') : iterate(v, line).slice().reverse();
        case 'join': {
          const sep = a0 == null ? (kwargs.d == null ? '' : kwargs.d) : a0;
          let it = iterate(v, line);
          const at = a1 != null ? a1 : kwargs.attribute;
          if (at != null) it = it.map(x => attrPath(x, at, line));
          return it.map(pyStr).join(sep);
        }
        case 'tojson': {
          const indent = a0 !== undefined ? a0 : kwargs.indent;
          const seps = kwargs.separators;
          let out = toJSON(v, indent == null ? null : indent, 0, seps);
          if (truthy(kwargs.sort_keys)) out = toJSON(sortKeys(v), indent == null ? null : indent, 0, seps);
          return out;
        }
        case 'items': return isDict(v) ? Object.keys(v).map(k => tuple([k, v[k]])) : iterate(v, line);
        case 'dictsort': return Object.keys(v).sort().map(k => tuple([k, v[k]]));
        case 'replace': { const s = pyStr(v); return strMethod(s, 'replace').fn([pyStr(a0), pyStr(a1), args[2]]); }
        case 'indent': {
          const w = a0 == null ? (kwargs.width == null ? 4 : kwargs.width) : a0;
          const first = a1 != null ? a1 : !!kwargs.first; const blank = args[2] != null ? args[2] : !!kwargs.blank;
          const pad = typeof w === 'string' ? w : ' '.repeat(w);
          const lines = pyStr(v).split('\n');
          return lines.map((l, i) => (i === 0 && !first) || (!blank && l === '') ? l : pad + l).join('\n');
        }
        case 'wordcount': return (pyStr(v).match(/\w+/g) || []).length;
        case 'truncate': { const s = pyStr(v); const n = a0 == null ? 255 : a0; return s.length <= n ? s : s.slice(0, n - 3) + '...'; }
        case 'center': return strMethod(pyStr(v), 'center').fn([a0 == null ? 80 : a0]);
        case 'sum': { const it = iterate(v, line); const at = kwargs.attribute; return it.reduce((s, x) => s + (at ? attrPath(x, at, line) : x), a0 == null ? (kwargs.start || 0) : a0); }
        case 'min': case 'max': { const it = iterate(v, line).slice().sort(cmpOrder); return it.length ? (name === 'min' ? it[0] : it[it.length - 1]) : new Undef(name); }
        case 'sort': {
          const at = kwargs.attribute; const rev = truthy(a0 != null ? a0 : kwargs.reverse);
          const it = iterate(v, line).slice().sort((x, y) => cmpOrder(at ? attrPath(x, at, line) : x, at ? attrPath(y, at, line) : y));
          return rev ? it.reverse() : it;
        }
        case 'unique': { const out = []; for (const x of iterate(v, line)) if (!out.some(y => pyEq(x, y))) out.push(x); return out; }
        case 'batch': { const out = []; const it = iterate(v, line); for (let i = 0; i < it.length; i += a0) out.push(it.slice(i, i + a0)); return out; }
        case 'attr': return getAttr(v, pyStr(a0), line);
        case 'map': {
          const it = iterate(v, line);
          if (kwargs.attribute != null) return it.map(x => { const r = attrPath(x, kwargs.attribute, line); return isUndef(r) && kwargs.default !== undefined ? kwargs.default : r; });
          if (a0 != null) return it.map(x => this.filter(a0, x, args.slice(1), {}, line, scope));
          return it;
        }
        case 'select': case 'reject': {
          const it = iterate(v, line); const want = name === 'select';
          return it.filter(x => (a0 == null ? truthy(x) : this.test(a0, x, args.slice(1), line)) === want);
        }
        case 'selectattr': case 'rejectattr': {
          const it = iterate(v, line); const want = name === 'selectattr';
          return it.filter(x => { const val = attrPath(x, a0, line); return (a1 == null ? truthy(val) : this.test(a1, val, args.slice(2), line)) === want; });
        }
        case 'groupby': {
          const it = iterate(v, line); const groups = [];
          for (const x of it) { const k = attrPath(x, a0, line); let g = groups.find(q => pyEq(q[0], k)); if (!g) { g = tuple([k, []]); groups.push(g); } g[1].push(x); }
          return groups.map(g => { const o = tuple([g[0], g[1]]); o.grouper = g[0]; o.list = g[1]; return o; });
        }
        case 'format': { let k = 0; const s = pyStr(v); return s.replace(/%[sdrf%]/g, m => m === '%%' ? '%' : m === '%r' ? pyRepr(args[k++]) : pyStr(args[k++])); }
        case 'pprint': return pyRepr(v);
        case 'urlencode': return encodeURIComponent(pyStr(v));
        case 'striptags': return pyStr(v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
        default: throw new TemplateError('no filter named ' + JSON.stringify(name), line);
      }
    }
    test(name, v, args, line) {
      const f = TESTS[name];
      if (!f) throw new TemplateError('no test named ' + JSON.stringify(name), line);
      return !!f(v, ...args);
    }

    ev(e, sc, line) {
      this.tick(line);
      switch (e.t) {
        case 'lit': return e.float && Number.isInteger(e.v) ? markFloat(e.v) : e.v;
        case 'name': { const v = sc.lookup(e.n); if (this.trace && this.trace.name) this.trace.name(e.n, v); return v; }
        case 'list': return e.items.map(x => this.ev(x, sc, line));
        case 'tuple': return tuple(e.items.map(x => this.ev(x, sc, line)));
        case 'dict': { const o = {}; for (const [k, v] of e.pairs) o[pyStr(this.ev(k, sc, line))] = this.ev(v, sc, line); return o; }
        case 'getattr': return getAttr(this.ev(e.obj, sc, line), e.name, line);
        case 'getitem': return getItem(this.ev(e.obj, sc, line), this.ev(e.key, sc, line), line);
        case 'slice': {
          const o = this.ev(e.obj, sc, line);
          if (isUndef(o)) throw new TemplateError(JSON.stringify(o.name) + ' is undefined', line);
          const n = (x) => x == null ? null : this.ev(x, sc, line);
          return pySlice(typeof o === 'string' ? o : iterate(o, line), n(e.start), n(e.stop), n(e.step));
        }
        case 'call': {
          const fn = this.ev(e.fn, sc, line);
          const args = e.args.map(x => this.ev(x, sc, line));
          const kwargs = {}; for (const k in e.kwargs) kwargs[k] = this.ev(e.kwargs[k], sc, line);
          if (fn instanceof PyFunc) { const r = fn.fn(args, kwargs, line); if (this.trace && this.trace.call) this.trace.call(fn.name, args, r); return r; }
          if (fn instanceof Macro) return fn.fn(args, kwargs);
          if (isUndef(fn)) throw new TemplateError(JSON.stringify(fn.name) + ' is undefined (called as a function)', line);
          throw new TemplateError("'" + typeName(fn) + "' object is not callable", line);
        }
        case 'filter': {
          const v = this.ev(e.obj, sc, line);
          const args = e.args.map(x => this.ev(x, sc, line));
          const kwargs = {}; for (const k in e.kwargs) kwargs[k] = this.ev(e.kwargs[k], sc, line);
          return this.filter(e.name, v, args, kwargs, line, sc);
        }
        case 'test': {
          const v = this.ev(e.obj, sc, line);
          const args = e.args.map(x => this.ev(x, sc, line));
          const r = this.test(e.name, v, args, line);
          return e.neg ? !r : r;
        }
        case 'not': return !truthy(this.ev(e.e, sc, line));
        case 'neg': return -this.num(this.ev(e.e, sc, line), line);
        case 'and': { const l = this.ev(e.l, sc, line); return truthy(l) ? this.ev(e.r, sc, line) : l; }
        case 'or': { const l = this.ev(e.l, sc, line); return truthy(l) ? l : this.ev(e.r, sc, line); }
        case 'cond': return truthy(this.ev(e.test, sc, line)) ? this.ev(e.a, sc, line) : (e.b ? this.ev(e.b, sc, line) : new Undef('else'));
        case 'cmp': {
          let l = this.ev(e.first, sc, line);
          for (const [op, re] of e.ops) {
            const r = this.ev(re, sc, line);
            let ok;
            switch (op) {
              case '==': ok = pyEq(l, r); break;
              case '!=': ok = !pyEq(l, r); break;
              case '<': ok = cmpOrder(l, r) < 0; break;
              case '>': ok = cmpOrder(l, r) > 0; break;
              case '<=': ok = cmpOrder(l, r) <= 0; break;
              case '>=': ok = cmpOrder(l, r) >= 0; break;
              case 'in': ok = contains(r, l); break;
              case 'notin': ok = !contains(r, l); break;
            }
            if (this.trace && this.trace.cmp) this.trace.cmp(op, l, r, ok);
            if (!ok) return false;
            l = r;
          }
          return true;
        }
        case 'bin': {
          const l = this.ev(e.l, sc, line), r = this.ev(e.r, sc, line);
          return this.binop(e.op, l, r, line);
        }
      }
      throw new TemplateError('cannot evaluate ' + e.t, line);
    }
    num(v, line) {
      if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0;
      if (isUndef(v)) throw new TemplateError(JSON.stringify(v.name) + ' is undefined', line);
      throw new TemplateError("unsupported operand type '" + typeName(v) + "'", line);
    }
    binop(op, l, r, line) {
      if (op === '~') return pyStr(l) + pyStr(r);
      if (isUndef(l) || isUndef(r)) throw new TemplateError(JSON.stringify((isUndef(l) ? l : r).name) + ' is undefined (used with ' + op + ')', line);
      if (op === '+') {
        if (typeof l === 'string' && typeof r === 'string') return l + r;
        if (Array.isArray(l) && Array.isArray(r)) return l.concat(r);
        if (typeof l === 'string' || typeof r === 'string') throw new TemplateError('can only concatenate str (not "' + typeName(typeof l === 'string' ? r : l) + '") to str', line);
        return this.num(l, line) + this.num(r, line);
      }
      if (op === '*') {
        if (typeof l === 'string' && typeof r === 'number') return l.repeat(Math.max(0, r));
        if (Array.isArray(l) && typeof r === 'number') { let o = []; for (let i = 0; i < r; i++) o = o.concat(l); return o; }
        return this.num(l, line) * this.num(r, line);
      }
      if (op === '%' && typeof l === 'string') { const a = Array.isArray(r) ? r : [r]; let k = 0; return l.replace(/%[sdrf%]/g, m => m === '%%' ? '%' : m === '%r' ? pyRepr(a[k++]) : pyStr(a[k++])); }
      const a = this.num(l, line), b = this.num(r, line);
      switch (op) {
        case '-': return a - b;
        case '/': if (b === 0) throw new TemplateError('division by zero', line); return markFloat(a / b);
        case '//': if (b === 0) throw new TemplateError('integer division by zero', line); return Math.floor(a / b);
        case '%': if (b === 0) throw new TemplateError('modulo by zero', line); return ((a % b) + b) % b;
        case '**': return Math.pow(a, b);
      }
      throw new TemplateError('bad operator ' + op, line);
    }

    out(buf, s) { buf.s += s; if (buf.s.length > this.maxOut) throw new TemplateError('template output too large'); }

    exec(nodes, sc, buf) {
      for (const n of nodes) {
        this.tick(n.line);
        switch (n.type) {
          case 'text': this.out(buf, n.s); if (this.trace && this.trace.text) this.trace.text(n.s); break;
          case 'out': { const v = this.ev(n.e, sc, n.line); const s = pyStr(v); this.out(buf, s); if (this.trace && this.trace.emit) this.trace.emit(s, n); break; }
          case 'group': this.exec(n.body, sc, buf); break;
          case 'if': {
            let done = false;
            for (const b of n.branches) if (truthy(this.ev(b.cond, sc, n.line))) { this.exec(b.body, sc, buf); done = true; break; }
            if (!done && n.els) this.exec(n.els, sc, buf);
            break;
          }
          case 'for': this.execFor(n, sc, buf); break;
          case 'set': {
            const v = this.ev(n.e, sc, n.line);
            this.assign(n.target, v, sc, n.line);
            break;
          }
          case 'setblock': {
            const b = { s: '' }; this.exec(n.body, new Scope(sc), b);
            let v = b.s;
            for (const f of n.filters) v = this.filter(f.name, v, f.args.map(x => this.ev(x, sc, n.line)), {}, n.line, sc);
            this.assign(n.target, v, sc, n.line); break;
          }
          case 'macro': {
            const self = this, defScope = sc;
            const m = new Macro((args, kwargs) => {
              const ms = new Scope(defScope);
              n.params.forEach((p, i) => {
                let v = i < args.length ? args[i] : (p.name in kwargs ? kwargs[p.name] : (p.def ? self.ev(p.def, ms, n.line) : new Undef(p.name)));
                ms.set(p.name, v);
              });
              ms.set('varargs', args.slice(n.params.length));
              ms.set('kwargs', kwargs);
              const b = { s: '' }; self.exec(n.body, ms, b); return b.s;
            }, n.name);
            sc.set(n.name, m); break;
          }
          case 'callblock': { const v = this.ev(n.e, sc, n.line); this.out(buf, pyStr(v)); break; }
          case 'filterblock': {
            const b = { s: '' }; this.exec(n.body, sc, b); let v = b.s;
            for (const f of n.filters) v = this.filter(f.name, v, f.args.map(x => this.ev(x, sc, n.line)), {}, n.line, sc);
            this.out(buf, pyStr(v)); break;
          }
          case 'do': this.ev(n.e, sc, n.line); break;
          case 'break': throw new BreakSig();
          case 'continue': throw new ContinueSig();
        }
      }
    }
    assign(target, v, sc, line) {
      if (target.kind === 'name') sc.set(target.name, v);
      else if (target.kind === 'attr') {
        const obj = sc.lookup(target.obj);
        if (!(obj instanceof Namespace)) throw new TemplateError('cannot assign attribute on non-namespace object ' + JSON.stringify(target.obj), line);
        if (target.attr.startsWith('_')) throw new SandboxError('unsafe attribute ' + target.attr, line);
        obj[target.attr] = v;
      } else {
        const it = iterate(v, line);
        if (it.length !== target.names.length) throw new TemplateError('cannot unpack ' + it.length + ' values into ' + target.names.length, line);
        target.names.forEach((nm, i) => sc.set(nm, it[i]));
      }
    }
    execFor(n, sc, buf) {
      let items = iterate(this.ev(n.iter, sc, n.line), n.line);
      if (n.filter) {
        items = items.filter(it => { const fs = new Scope(sc); this.bindLoopVars(n, fs, it); return truthy(this.ev(n.filter, fs, n.line)); });
      }
      if (!items.length) { if (n.els) this.exec(n.els, sc, buf); return; }
      const L = items.length;
      for (let i = 0; i < L; i++) {
        const ls = new Scope(sc);
        this.bindLoopVars(n, ls, items[i]);
        const loop = new LoopObj();
        Object.assign(loop, { index: i + 1, index0: i, revindex: L - i, revindex0: L - i - 1, first: i === 0, last: i === L - 1, length: L,
          previtem: i > 0 ? items[i - 1] : new Undef('previtem'), nextitem: i < L - 1 ? items[i + 1] : new Undef('nextitem'), depth: 1, depth0: 0 });
        loop.cycle = new PyFunc((args) => args[i % args.length], 'loop.cycle');
        loop.changed = new PyFunc(() => true, 'loop.changed');
        ls.set('loop', loop);
        try { this.exec(n.body, ls, buf); }
        catch (x) {
          if (x instanceof BreakSig) break;
          if (x instanceof ContinueSig) continue;
          throw x;
        }
      }
    }
    bindLoopVars(n, sc, item) {
      if (n.names.length === 1) sc.set(n.names[0], item);
      else {
        const it = iterate(item);
        if (it.length !== n.names.length) throw new TemplateError('cannot unpack loop item into ' + n.names.length + ' names', n.line);
        n.names.forEach((nm, k) => sc.set(nm, it[k]));
      }
    }
  }
  function markFloat(x) { return x; }
  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (isDict(v)) { const o = {}; for (const k of Object.keys(v).sort()) o[k] = sortKeys(v[k]); return o; }
    return v;
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function strftime(d, fmt) {
    const p2 = x => String(x).padStart(2, '0');
    return fmt.replace(/%([a-zA-Z%])/g, (m, c) => {
      switch (c) {
        case 'd': return p2(d.getUTCDate()); case 'e': return String(d.getUTCDate()).padStart(2, ' ');
        case 'm': return p2(d.getUTCMonth() + 1); case 'Y': return String(d.getUTCFullYear()); case 'y': return p2(d.getUTCFullYear() % 100);
        case 'b': case 'h': return MONTHS[d.getUTCMonth()].slice(0, 3); case 'B': return MONTHS[d.getUTCMonth()];
        case 'a': return DAYS[d.getUTCDay()].slice(0, 3); case 'A': return DAYS[d.getUTCDay()];
        case 'H': return p2(d.getUTCHours()); case 'M': return p2(d.getUTCMinutes()); case 'S': return p2(d.getUTCSeconds());
        case 'j': { const s = Date.UTC(d.getUTCFullYear(), 0, 1); return String(Math.floor((d - s) / 864e5) + 1).padStart(3, '0'); }
        case '%': return '%';
        default: return m;
      }
    });
  }

  function globals(opts) {
    const now = opts.now || new Date();
    return {
      range: new PyFunc((a) => {
        let [s, e, st] = a.length === 1 ? [0, a[0], 1] : [a[0], a[1], a[2] == null ? 1 : a[2]];
        if (st === 0) throw new TemplateError('range() arg 3 must not be zero');
        const out = []; if (st > 0) for (let i = s; i < e; i += st) out.push(i); else for (let i = s; i > e; i += st) out.push(i);
        if (out.length > 1e6) throw new TemplateError('range too large'); return out;
      }, 'range'),
      namespace: new PyFunc((a, kw) => new Namespace(Object.assign({}, a[0] && isDict(a[0]) ? a[0] : {}, kw)), 'namespace'),
      dict: new PyFunc((a, kw) => Object.assign({}, a[0] && isDict(a[0]) ? a[0] : {}, kw), 'dict'),
      raise_exception: new PyFunc((a) => { throw new RaisedError(pyStr(a[0])); }, 'raise_exception'),
      strftime_now: new PyFunc((a) => { const s = strftime(now, pyStr(a[0])); if (opts.onDate) opts.onDate(s); return s; }, 'strftime_now'),
    };
  }

  function toTemplateValue(v) {
    if (v === undefined) return new Undef('?');
    if (Array.isArray(v)) return v.map(toTemplateValue);
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = toTemplateValue(v[k]); return o; }
    return v;
  }

  function compile(src) { return parse(src); }
  function render(tplOrSrc, context, opts) {
    opts = opts || {};
    const ast = typeof tplOrSrc === 'string' ? parse(tplOrSrc) : tplOrSrc;
    const r = new Renderer(opts);
    const g = new Scope(null, Object.assign(Object.create(null), globals(opts)));
    const sc = new Scope(g);
    for (const k of Object.keys(context || {})) sc.set(k, toTemplateValue(context[k]));
    const buf = { s: '' };
    activeTrace = opts.trace || null;
    try { r.exec(ast.body, sc, buf); }
    catch (x) {
      if (x instanceof BreakSig || x instanceof ContinueSig) throw new TemplateError('break/continue outside a loop');
      if (x instanceof TemplateError) throw x;
      if (x instanceof RangeError) throw new TemplateError('template recursion too deep');
      throw new TemplateError(String(x && x.message || x));
    } finally { activeTrace = null; }
    return buf.s;
  }

  // walk the AST (for static analysis)
  function walk(node, fn) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const x of node) walk(x, fn); return; }
    fn(node);
    for (const k of Object.keys(node)) { if (k === 'line') continue; const v = node[k]; if (v && typeof v === 'object') walk(v, fn); }
  }

  const api = { parse, compile, render, segment, lex, walk, TemplateError, SandboxError, RaisedError, Undef, pyStr, pyRepr, toJSON, strftime, Renderer, Scope, globals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Jinja = api;
})(typeof self !== 'undefined' ? self : this);
