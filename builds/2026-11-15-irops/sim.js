/* IROPS - pure model: schedule simulation, cost, recovery moves, optimiser.
   UMD: window.IROPS_SIM in the browser, module.exports in node. No DOM here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IROPS_SIM = factory();
})(this, function () {
  'use strict';

  var TURN = 35;          // minimum turn time (min)
  var REPORT = 60;        // crew report before first departure (min)
  var STRAND_H = 14;      // passenger-hours charged for a passenger stranded overnight
  var SEATS = 150;

  function fmt(t) {
    if (t == null || !isFinite(t)) return '--:--';
    t = Math.round(t);
    var d = Math.floor(t / 1440), m = ((t % 1440) + 1440) % 1440;
    var s = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    return d > 0 ? s + '+' + d : s;
  }
  function hm(s) { var p = s.split(':'); return (+p[0]) * 60 + (+p[1]); }

  // ---------- level preparation ----------
  // A level lists tails with a start station and legs [to, 'HH:MM', pax] chained from the start.
  // Block times come from level.blocks {'PIT-LGA': 85} (symmetric).
  function blockTime(level, a, b) {
    var k1 = a + '-' + b, k2 = b + '-' + a;
    if (level.blocks[k1] != null) return level.blocks[k1];
    if (level.blocks[k2] != null) return level.blocks[k2];
    return null;
  }

  function prepare(def) {
    var L = {
      id: def.id, title: def.title, hub: def.hub || 'PIT',
      blocks: def.blocks, stations: def.stations || {}, gs: (def.gs || []).map(function (g) {
        return { start: typeof g.start === 'string' ? hm(g.start) : g.start, end: typeof g.end === 'string' ? hm(g.end) : g.end, dest: g.dest || null, label: g.label || '' };
      }),
      rate: (def.rate || []).map(function (r) {
        return { station: r.station, from: hm(r.from), to: hm(r.to), spacing: r.spacing };
      }),
      dutyLimit: def.dutyLimit || 'far117',
      reserve: def.reserve ? { station: def.reserve.station || def.hub || 'PIT', from: hm(def.reserve.from), count: def.reserve.count } : null,
      tomorrow: def.tomorrow || { needs: {}, cost: {} },
      tools: def.tools || ['cancel', 'swap', 'reserve', 'ferry'],
      maintCost: def.maintCost || 600, ferryCost: def.ferryCost != null ? def.ferryCost : 40, reserveCost: def.reserveCost != null ? def.reserveCost : 10,
      now: def.now ? hm(def.now) : 0,
      view: def.view ? [hm(def.view[0]), hm(def.view[1])] : null,
      legs: {}, legOrder: [], tails: [], extra: {}, locked: def.locked || null
    };
    var n = 0;
    def.tails.forEach(function (t) {
      var loc = t.start, ids = [];
      (t.legs || []).forEach(function (lg) {
        var to = lg[0], pax = lg[2];
        var blk = blockTime(L, loc, to);
        if (blk == null) throw new Error('no block time ' + loc + '-' + to);
        // explicit 'HH:MM', or null = previous scheduled arrival + scheduled turn (45 min), or '+N' extra minutes
        var dep;
        if (typeof lg[1] === 'string' && lg[1].charAt(0) !== '+') dep = hm(lg[1]);
        else {
          if (!ids.length) throw new Error('first leg needs a time');
          var pv = L.legs[ids[ids.length - 1]];
          dep = pv.dep + pv.blk + 45 + (typeof lg[1] === 'string' ? +lg[1].slice(1) : 0);
        }
        n++;
        var id = (t.flt || 100) + ids.length;
        var leg = { id: String(id), from: loc, to: to, dep: dep, blk: blk, pax: pax, tail0: t.id, cc: lg[3] === 'cc' };
        if (L.legs[leg.id]) throw new Error('duplicate flight number ' + leg.id);
        L.legs[leg.id] = leg; L.legOrder.push(leg.id); ids.push(leg.id);
        loc = to;
      });
      L.tails.push({ id: t.id, start: t.start, rot: ids, maintDue: !!t.maintDue, aog: t.aog ? { until: hm(t.aog.until), note: t.aog.note || '' } : null, name: t.name || '' });
    });
    if (def.extra) Object.keys(def.extra).forEach(function (k) { L.extra[k] = def.extra[k]; });
    if (L.now > 0 && !L.locked) { var n0 = L.now; L.now = 0; L.locked = lockBefore(L, basePlan(L), n0); L.now = n0; }
    return L;
  }
  // legs that have already departed by time `now` under `plan` (in level L as it stands) become fixed history
  function lockBefore(L, plan, now) {
    var s = simulate(L, plan);
    var out = {};
    Object.keys(s.legs).forEach(function (id) {
      var r = s.legs[id];
      if (r.status === 'flown' && r.dep < now) out[id] = { dep: r.dep, arr: r.arr, tail: r.tail };
    });
    return out;
  }
  // a later decision point: new ground stops / clock, history up to `now` frozen from plan1
  function nextStage(L1, plan1, change) {
    var L2 = {};
    Object.keys(L1).forEach(function (k) { L2[k] = L1[k]; });
    var now = hm(change.now);
    L2.locked = lockBefore(L1, plan1, now);
    L2.now = now;
    if (change.gs) L2.gs = change.gs.map(function (g) { return { start: hm(g.start), end: hm(g.end), dest: g.dest || null, label: g.label || '' }; });
    L2.stage = (L1.stage || 1) + 1;
    return L2;
  }

  // ---------- plans ----------
  function basePlan(L) {
    var rot = {};
    L.tails.forEach(function (t) { rot[t.id] = t.rot.slice(); });
    return { rot: rot, cancels: [], reserve: [], ferry: {} };
  }
  function clonePlan(p) {
    var rot = {};
    Object.keys(p.rot).forEach(function (k) { rot[k] = p.rot[k].slice(); });
    var ferry = {};
    Object.keys(p.ferry).forEach(function (k) { ferry[k] = p.ferry[k]; });
    return { rot: rot, cancels: p.cancels.map(function (g) { return g.slice(); }), reserve: p.reserve.slice(), ferry: ferry };
  }
  function cancelledSet(p) {
    var s = {};
    p.cancels.forEach(function (g) { g.forEach(function (id) { s[id] = true; }); });
    return s;
  }
  function planKey(p) {
    var r = Object.keys(p.rot).sort().map(function (k) { return k + ':' + p.rot[k].join(','); }).join('|');
    var c = Object.keys(cancelledSet(p)).sort().join(',');
    var f = Object.keys(p.ferry).sort().map(function (k) { return k + '>' + p.ferry[k]; }).join(',');
    return r + '#' + c + '#' + p.reserve.slice().sort().join(',') + '#' + f;
  }

  // FAR 117 Table B (unaugmented, lineholders): max flight duty period in hours by report hour and segments 1..7+
  var TABLE_B = [
    [0, [9, 9, 9, 9, 9, 9, 9]], [4, [10, 10, 10, 10, 9, 9, 9]], [5, [12, 12, 12, 12, 11.5, 11, 10.5]],
    [6, [13, 13, 12, 12, 11.5, 11, 10.5]], [7, [14, 14, 13, 13, 12.5, 12, 11.5]], [12, [13, 13, 13, 13, 12.5, 12, 11.5]],
    [13, [12, 12, 12, 12, 11.5, 11, 10.5]], [17, [12, 12, 11, 11, 10, 9, 9]], [22, [11, 11, 10, 10, 9, 9, 9]],
    [23, [10, 10, 10, 9, 9, 9, 9]]];
  function fdpHours(report, segs) {
    var h = Math.floor((((report % 1440) + 1440) % 1440) / 60), row = TABLE_B[0][1];
    for (var i = 0; i < TABLE_B.length; i++) if (h >= TABLE_B[i][0]) row = TABLE_B[i][1];
    return row[Math.min(7, Math.max(1, segs)) - 1];
  }
  function dutyLimitFor(L, report, segs) {
    if (L.dutyLimit === 'none') return Infinity;
    if (typeof L.dutyLimit === 'number') return L.dutyLimit;
    return fdpHours(report, segs) * 60;
  }

  // ---------- simulation ----------
  function gsSlide(L, from, to, t) {
    // a departure may not start inside a ground stop that applies to it; slide to the end
    var moved = true, guard = 0;
    while (moved && guard++ < 20) {
      moved = false;
      for (var i = 0; i < L.gs.length; i++) {
        var g = L.gs[i];
        if (g.dest && g.dest !== to) continue;
        if (t >= g.start && t < g.end) { t = g.end; moved = true; }
      }
    }
    return t;
  }
  function gsReason(L, to, desired) {
    for (var i = 0; i < L.gs.length; i++) {
      var g = L.gs[i];
      if (g.dest && g.dest !== to) continue;
      if (desired >= g.start && desired < g.end) return g;
    }
    return null;
  }

  function simulate(L, plan) {
    var canc = cancelledSet(plan);
    var resv = {}; plan.reserve.forEach(function (id) { resv[id] = true; });
    var res = { legs: {}, tails: {}, ferries: {}, issues: [], reservesUsed: 0 };
    var nextFree = {};
    var st = L.tails.map(function (t) {
      return { t: t, rot: plan.rot[t.id] || [], i: 0, loc: t.start, ready: t.aog ? t.aog.until : 0, flown: 0,
        crew: null, stranded: null, ferryDone: false, crewLog: [] };
    });
    function nextLeg(s) {
      while (s.i < s.rot.length && canc[s.rot[s.i]]) {
        res.legs[s.rot[s.i]] = { status: 'cancelled', tail: s.t.id };
        s.i++;
      }
      return s.i < s.rot.length ? L.legs[s.rot[s.i]] : null;
    }
    function desiredDep(s, leg) {
      var d = leg.dep;
      if (L.extra[leg.id]) d = Math.max(d, leg.dep + L.extra[leg.id]);
      var rdy = s.flown > 0 ? s.ready + TURN : s.ready;
      d = Math.max(d, rdy);
      if (resv[leg.id] && L.reserve) d = Math.max(d, L.reserve.from);
      if (L.now && !(L.locked && L.locked[leg.id])) d = Math.max(d, L.now);
      return d;
    }
    function strand(s, reason, leg) {
      s.stranded = { reason: reason, at: s.loc, leg: leg ? leg.id : null };
      for (var k = s.i; k < s.rot.length; k++) {
        var id = s.rot[k];
        if (canc[id]) res.legs[id] = { status: 'cancelled', tail: s.t.id };
        else res.legs[id] = { status: 'stranded', tail: s.t.id, reason: k === s.i ? reason : 'no aircraft', first: k === s.i };
      }
      s.i = s.rot.length;
    }
    var guard = 0;
    while (guard++ < 10000) {
      // pick the tail whose next leg wants to go earliest
      var best = null, bestD = Infinity, bestLeg = null;
      for (var k = 0; k < st.length; k++) {
        var s = st[k];
        if (s.stranded) continue;
        var lg = nextLeg(s);
        if (!lg) continue;
        var d = desiredDep(s, lg);
        if (L.locked && L.locked[lg.id]) d = L.locked[lg.id].dep;
        if (d < bestD) { bestD = d; best = s; bestLeg = lg; }
      }
      if (!best) break;
      var s2 = best, leg = bestLeg;
      if (leg.from !== s2.loc) { strand(s2, 'aircraft not at ' + leg.from, leg); continue; }
      var lock = L.locked && L.locked[leg.id];
      var dep, why = [];
      if (lock) dep = lock.dep;
      else {
        dep = bestD;
        if (dep > leg.dep + 1) why.push(s2.flown > 0 && s2.ready + TURN >= dep - 0.5 ? 'late inbound' : (s2.flown === 0 && s2.t.aog && dep <= s2.t.aog.until + 0.5 ? 'mechanical' : 'delay'));
        var g = gsReason(L, leg.to, dep);
        var dep2 = gsSlide(L, leg.from, leg.to, dep);
        if (dep2 > dep) why.push('ground stop');
        dep = dep2;
        for (var r = 0; r < L.rate.length; r++) {
          var rr = L.rate[r];
          if (rr.station === leg.from && dep >= rr.from && dep < rr.to) {
            var nf = nextFree[leg.from] || 0;
            if (nf > dep) { dep = nf; why.push('departure queue'); }
            nextFree[leg.from] = dep + rr.spacing;
          }
        }
      }
      var arr = lock ? lock.arr : dep + leg.blk;
      // crew
      if (resv[leg.id] && L.reserve && leg.from === L.reserve.station && res.reservesUsed < L.reserve.count && !lock) {
        res.reservesUsed++;
        s2.crew = { report: dep - REPORT, reserve: true, from: leg.id, segs: 0 };
        s2.crewLog.push(s2.crew);
      } else if (resv[leg.id] && !lock) {
        res.issues.push('reserve crew unavailable for ' + leg.id);
      }
      // scheduled crew change: the next crew reported at the scheduled time, so their clock runs during delays
      if (leg.cc && !(s2.crew && s2.crew.from === leg.id)) { s2.crew = { report: leg.dep - REPORT, reserve: false, from: leg.id, segs: 0, change: true }; s2.crewLog.push(s2.crew); }
      if (!s2.crew) { s2.crew = { report: Math.min(leg.dep, dep) - REPORT, reserve: false, from: leg.id, segs: 0 }; s2.crewLog.push(s2.crew); }
      var dutyEnd = s2.crew.report + dutyLimitFor(L, s2.crew.report, s2.crew.segs + 1);
      if (!lock) {
        if (arr > dutyEnd) { strand(s2, 'crew out of duty time', leg); res.legs[leg.id].dep = dep; res.legs[leg.id].arr = arr; res.legs[leg.id].dutyEnd = dutyEnd; continue; }
        var cf = L.stations[leg.to] && L.stations[leg.to].curfew;
        if (cf != null && arr > cf) { strand(s2, 'curfew at ' + leg.to + ' (' + fmt(cf) + ')', leg); res.legs[leg.id].dep = dep; res.legs[leg.id].arr = arr; continue; }
      }
      s2.crew.segs++;
      res.legs[leg.id] = { status: 'flown', tail: s2.t.id, dep: dep, arr: arr, delay: arr - (leg.dep + leg.blk), why: why, dutyEnd: dutyEnd, crew: s2.crew };
      s2.loc = leg.to; s2.ready = arr; s2.flown++; s2.i++;
    }
    // ferries and end of day
    st.forEach(function (s) {
      var f = plan.ferry[s.t.id];
      var fr = null;
      if (f && !s.stranded && f !== s.loc) {
        var blk = blockTime(L, s.loc, f);
        if (blk == null) fr = { status: 'invalid', from: s.loc, to: f, reason: 'no route' };
        else {
          var d = s.flown > 0 ? s.ready + TURN : Math.max(s.ready, L.now || 0);
          d = Math.max(d, L.now || 0);
          var d0 = d;
          d = gsSlide(L, s.loc, f, d);
          var a = d + blk;
          if (!s.crew) s.crew = { report: d - REPORT, reserve: false, segs: 0 };
          var de = s.crew.report + dutyLimitFor(L, s.crew.report, s.crew.segs + 1);
          var cf = L.stations[f] && L.stations[f].curfew;
          if (a > de) fr = { status: 'illegal', from: s.loc, to: f, dep: d, arr: a, reason: 'crew out of duty time' };
          else if (cf != null && a > cf) fr = { status: 'illegal', from: s.loc, to: f, dep: d, arr: a, reason: 'curfew at ' + f };
          else { fr = { status: 'flown', from: s.loc, to: f, dep: d, arr: a, gs: d > d0 }; s.loc = f; s.ready = a; }
        }
      } else if (f && f === s.loc) fr = { status: 'invalid', from: s.loc, to: f, reason: 'already there' };
      else if (f && s.stranded) fr = { status: 'illegal', from: s.loc, to: f, reason: 'aircraft stranded' };
      if (fr) res.ferries[s.t.id] = fr;
      res.tails[s.t.id] = { end: s.loc, ready: s.ready, stranded: s.stranded, crew: s.crew, crewLog: s.crewLog, flown: s.flown };
    });
    return res;
  }

  // ---------- cost ----------
  function cost(L, plan, sim) {
    sim = sim || simulate(L, plan);
    var c = { delay: 0, rebooked: 0, stranded: 0, tomorrow: 0, maint: 0, ferry: 0, reserve: 0, total: 0,
      paxDelayed: 0, paxRebooked: 0, paxStranded: 0, cancelledLegs: 0, strandedLegs: 0, missing: [], maintMiss: [], rebook: {} };
    var spare = {};
    L.legOrder.forEach(function (id) {
      var r = sim.legs[id], leg = L.legs[id];
      if (r && r.status === 'flown') {
        spare[id] = SEATS - leg.pax;
        if (r.delay > 0) { c.delay += leg.pax * r.delay / 60; if (r.delay >= 15) c.paxDelayed += leg.pax; }
      }
    });
    // rebook passengers of legs that did not operate, earliest scheduled first
    var lost = L.legOrder.filter(function (id) { var r = sim.legs[id]; return !r || r.status !== 'flown'; })
      .sort(function (a, b) { return L.legs[a].dep - L.legs[b].dep; });
    lost.forEach(function (id) {
      var leg = L.legs[id], r = sim.legs[id];
      if (r && r.status === 'cancelled') c.cancelledLegs++; else c.strandedLegs++;
      var left = leg.pax, schedArr = leg.dep + leg.blk;
      var cands = L.legOrder.filter(function (j) {
        var o = L.legs[j], rr = sim.legs[j];
        return j !== id && rr && rr.status === 'flown' && o.from === leg.from && o.to === leg.to && rr.dep >= leg.dep && spare[j] > 0;
      }).sort(function (a, b) { return sim.legs[a].arr - sim.legs[b].arr; });
      var list = [];
      for (var k = 0; k < cands.length && left > 0; k++) {
        var j = cands[k], take = Math.min(left, spare[j]);
        spare[j] -= take; left -= take;
        c.rebooked += take * Math.max(0, sim.legs[j].arr - schedArr) / 60;
        c.paxRebooked += take;
        list.push({ leg: j, pax: take });
      }
      c.rebook[id] = { onto: list, stranded: left };
      c.stranded += left * STRAND_H; c.paxStranded += left;
    });
    // tomorrow's first wave
    var have = {};
    L.tails.forEach(function (t) { var e = sim.tails[t.id].end; have[e] = (have[e] || 0) + 1; });
    Object.keys(L.tomorrow.needs).forEach(function (stn) {
      var miss = Math.max(0, L.tomorrow.needs[stn] - (have[stn] || 0));
      if (miss > 0) { c.tomorrow += miss * (L.tomorrow.cost[stn] || 300); c.missing.push({ station: stn, count: miss }); }
    });
    L.tails.forEach(function (t) {
      if (t.maintDue && sim.tails[t.id].end !== L.hub) { c.maint += L.maintCost; c.maintMiss.push(t.id); }
    });
    Object.keys(sim.ferries).forEach(function (k) { if (sim.ferries[k].status === 'flown') c.ferry += L.ferryCost; });
    c.reserve = sim.reservesUsed * L.reserveCost;
    c.total = c.delay + c.rebooked + c.stranded + c.tomorrow + c.maint + c.ferry + c.reserve;
    c.total = Math.round(c.total * 10) / 10;
    return c;
  }

  function evaluate(L, plan) { var s = simulate(L, plan); return { sim: s, cost: cost(L, plan, s) }; }

  // ---------- moves ----------
  function isLocked(L, id) { return !!(L.locked && L.locked[id]); }
  function findTail(plan, id) {
    var ks = Object.keys(plan.rot);
    for (var i = 0; i < ks.length; i++) { var j = plan.rot[ks[i]].indexOf(id); if (j >= 0) return { tail: ks[i], idx: j }; }
    return null;
  }
  // smallest set of consecutive operating legs starting at id that brings the aircraft back to where it was
  function cycleFrom(L, plan, id) {
    var ft = findTail(plan, id); if (!ft) return null;
    var canc = cancelledSet(plan); if (canc[id]) return null;
    var rot = plan.rot[ft.tail], start = L.legs[id].from, out = [];
    for (var k = ft.idx; k < rot.length; k++) {
      if (canc[rot[k]]) continue;
      if (isLocked(L, rot[k])) return null;
      out.push(rot[k]);
      if (L.legs[rot[k]].to === start) return { legs: out, kind: 'cycle' };
    }
    return { legs: out, kind: 'rest' }; // nothing returns: cancel the rest of the day
  }
  function cancel(L, plan, id, allowRest) {
    var cy = cycleFrom(L, plan, id);
    if (!cy || !cy.legs.length) return null;
    if (cy.kind === 'rest' && !allowRest) return null;
    var p = clonePlan(plan); p.cancels.push(cy.legs);
    p.reserve = p.reserve.filter(function (r) { return cy.legs.indexOf(r) < 0; });
    return p;
  }
  function restore(L, plan, id) {
    var p = clonePlan(plan), before = p.cancels.length;
    p.cancels = p.cancels.filter(function (g) { return g.indexOf(id) < 0; });
    if (p.cancels.length === before) return null;
    return continuityOK(L, p) ? p : null;
  }
  // every aircraft's operating legs chain station to station from where it starts the day
  function continuityOK(L, plan, onlyTail) {
    var canc = cancelledSet(plan);
    for (var i = 0; i < L.tails.length; i++) {
      var t = L.tails[i]; if (onlyTail && t.id !== onlyTail) continue;
      var loc = t.start, rot = plan.rot[t.id];
      for (var k = 0; k < rot.length; k++) {
        if (canc[rot[k]]) continue;
        var lg = L.legs[rot[k]];
        if (lg.from !== loc) return false;
        loc = lg.to;
      }
    }
    return true;
  }
  // location of a tail just before position idx of its (plan) rotation
  function locBefore(L, plan, tail, idx) {
    var canc = cancelledSet(plan), t = L.tails.filter(function (x) { return x.id === tail; })[0], loc = t.start;
    var rot = plan.rot[tail];
    for (var k = 0; k < idx && k < rot.length; k++) if (!canc[rot[k]]) loc = L.legs[rot[k]].to;
    return loc;
  }
  function firstFree(L, plan, tail) {
    var rot = plan.rot[tail], k = 0;
    for (var i = 0; i < rot.length; i++) if (isLocked(L, rot[i])) k = i + 1;
    return k;
  }
  // exchange the rest of two aircraft's days at a shared station (idx may equal length = "end of day")
  function swap(L, plan, ta, ia, tb, ib) {
    if (ta === tb) return null;
    var ra = plan.rot[ta], rb = plan.rot[tb];
    if (ia < firstFree(L, plan, ta) || ib < firstFree(L, plan, tb)) return null;
    if (ia > ra.length || ib > rb.length) return null;
    if (ia === ra.length && ib === rb.length) return null;
    if (locBefore(L, plan, ta, ia) !== locBefore(L, plan, tb, ib)) return null;
    var p = clonePlan(plan);
    p.rot[ta] = ra.slice(0, ia).concat(rb.slice(ib));
    p.rot[tb] = rb.slice(0, ib).concat(ra.slice(ia));
    var fa = p.ferry[ta], fb = p.ferry[tb]; // ferries belong to the end of the day: they travel with the swapped tail
    if (fb) p.ferry[ta] = fb; else delete p.ferry[ta];
    if (fa) p.ferry[tb] = fa; else delete p.ferry[tb];
    return continuityOK(L, p) ? p : null;
  }
  function toggleReserve(L, plan, id) {
    if (!L.reserve || isLocked(L, id)) return null;
    var leg = L.legs[id]; if (leg.from !== L.reserve.station) return null;
    var p = clonePlan(plan), i = p.reserve.indexOf(id);
    if (i >= 0) p.reserve.splice(i, 1);
    else { if (p.reserve.length >= L.reserve.count) return null; if (cancelledSet(p)[id]) return null; p.reserve.push(id); }
    return p;
  }
  function setFerry(L, plan, tail, station) {
    var p = clonePlan(plan);
    if (station) p.ferry[tail] = station; else delete p.ferry[tail];
    return p;
  }
  function stations(L) {
    var s = {};
    Object.keys(L.blocks).forEach(function (k) { var a = k.split('-'); s[a[0]] = 1; s[a[1]] = 1; });
    return Object.keys(s).sort();
  }
  function ferryTargets(L, from) {
    return stations(L).filter(function (x) { return x !== from && blockTime(L, from, x) != null; });
  }

  // ---------- optimiser: seeded local search over the same moves the player has ----------
  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function randomMove(L, plan, R, sim) {
    var r = R(), tails = L.tails.map(function (t) { return t.id; });
    var opIds = L.legOrder.filter(function (id) { return !isLocked(L, id); });
    var has = function (k) { return L.tools.indexOf(k) >= 0; };
    if ((r >= 0.46 && r < 0.78 && !has('swap')) || (r >= 0.78 && r < 0.9 && !has('reserve')) || (r >= 0.9 && !has('ferry'))) return null;
    if (r < 0.34) {
      var id = opIds[Math.floor(R() * opIds.length)];
      return cancel(L, plan, id, R() < 0.25);
    } else if (r < 0.46) {
      if (!plan.cancels.length) return null;
      var g = plan.cancels[Math.floor(R() * plan.cancels.length)];
      return restore(L, plan, g[0]);
    } else if (r < 0.78) {
      var ta = tails[Math.floor(R() * tails.length)], tb = tails[Math.floor(R() * tails.length)];
      if (ta === tb) return null;
      var la = plan.rot[ta].length, lb = plan.rot[tb].length;
      var ia = firstFree(L, plan, ta) + Math.floor(R() * (la - firstFree(L, plan, ta) + 1));
      var locA = locBefore(L, plan, ta, ia), opts = [];
      for (var ib = firstFree(L, plan, tb); ib <= lb; ib++) if (locBefore(L, plan, tb, ib) === locA) opts.push(ib);
      if (!opts.length) return null;
      return swap(L, plan, ta, ia, tb, opts[Math.floor(R() * opts.length)]);
    } else if (r < 0.9) {
      if (!L.reserve) return null;
      var hubLegs = opIds.filter(function (id) { return L.legs[id].from === L.reserve.station; });
      if (!hubLegs.length) return null;
      var hid = plan.reserve.length >= L.reserve.count && R() < 0.5 ? plan.reserve[Math.floor(R() * plan.reserve.length)] : hubLegs[Math.floor(R() * hubLegs.length)];
      var p = toggleReserve(L, plan, hid);
      if (!p && plan.reserve.length >= L.reserve.count) { // replace one
        var q = clonePlan(plan); q.reserve.splice(Math.floor(R() * q.reserve.length), 1);
        return toggleReserve(L, q, hid);
      }
      return p;
    } else {
      var t = tails[Math.floor(R() * tails.length)];
      if (plan.ferry[t] && R() < 0.5) return setFerry(L, plan, t, null);
      var end = sim ? sim.tails[t].end : null;
      var needs = Object.keys(L.tomorrow.needs).concat([L.hub]);
      var to = needs[Math.floor(R() * needs.length)];
      if (end && to === end) return null;
      return setFerry(L, plan, t, to);
    }
  }
  // budget = iterations; restarts from the base plan with simulated annealing; returns best plan + cost
  function optimise(L, opts) {
    opts = opts || {};
    var R = rng(opts.seed || 12345), iters = opts.iters || 6000, restarts = opts.restarts || 4;
    var start = opts.start || basePlan(L);
    var best = start, bestC = evaluate(L, start).cost.total;
    for (var rs = 0; rs < restarts; rs++) {
      var cur = rs % 2 === 0 ? start : best, curE = evaluate(L, cur), curC = curE.cost.total;
      var T0 = opts.T0 || Math.max(20, curC * 0.05);
      for (var it = 0; it < iters; it++) {
        var T = T0 * (1 - it / iters) + 0.01;
        var cand = randomMove(L, cur, R, curE.sim);
        if (!cand) continue;
        var e = evaluate(L, cand), cc = e.cost.total;
        if (cc <= curC || R() < Math.exp((curC - cc) / T)) {
          cur = cand; curC = cc; curE = e;
          if (cc < bestC - 1e-9) { best = cand; bestC = cc; }
        }
      }
    }
    // final greedy polish: try restoring each cancel group / dropping each reserve or ferry
    var improved = true;
    while (improved) {
      improved = false;
      var tries = [];
      best.cancels.forEach(function (g) { tries.push(restore(L, best, g[0])); });
      best.reserve.forEach(function (id) { tries.push(toggleReserve(L, best, id)); });
      Object.keys(best.ferry).forEach(function (t) { tries.push(setFerry(L, best, t, null)); });
      for (var i = 0; i < tries.length; i++) {
        if (!tries[i]) continue;
        var c2 = evaluate(L, tries[i]).cost.total;
        // accept cheaper, or equally cheap but simpler (each try removes an action, so this terminates)
        if (c2 <= bestC + 1e-9) { best = tries[i]; bestC = Math.min(bestC, c2); improved = true; break; }
      }
    }
    return { plan: best, cost: bestC };
  }

  return {
    TURN: TURN, REPORT: REPORT, STRAND_H: STRAND_H, SEATS: SEATS,
    fmt: fmt, hm: hm, fdpHours: fdpHours, dutyLimitFor: dutyLimitFor, prepare: prepare, blockTime: blockTime, lockBefore: lockBefore, nextStage: nextStage,
    basePlan: basePlan, clonePlan: clonePlan, cancelledSet: cancelledSet, planKey: planKey,
    simulate: simulate, cost: cost, evaluate: evaluate,
    findTail: findTail, cycleFrom: cycleFrom, cancel: cancel, restore: restore, swap: swap, locBefore: locBefore, firstFree: firstFree,
    toggleReserve: toggleReserve, continuityOK: continuityOK, setFerry: setFerry, stations: stations, ferryTargets: ferryTargets,
    rng: rng, randomMove: randomMove, optimise: optimise, isLocked: isLocked
  };
});
