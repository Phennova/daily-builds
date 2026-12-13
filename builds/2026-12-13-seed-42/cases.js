// SEED 42 - case files. All papers, people and journals are fictional. Fabricated series are produced by
// running the real generator recipe (rng.js), so every match in the game is a genuine bit-exact replay.
(function (root) {
  'use strict';
  var RNG = (typeof module !== 'undefined' && module.exports) ? require('./rng.js') : root.RNG;

  function rnd(x, d) { var m = Math.pow(10, d); return Math.round(x * m) / m; }
  function arr(n, f) { var a = []; for (var i = 0; i < n; i++) a.push(f(i)); return a; }

  // "Real" measurements: a lab process that is not any seeded generator in the sweep (mulberry32 + Box-Muller,
  // with mild skew and instrument rounding).
  function Lab(seed) { this.s = seed >>> 0; this.spare = null; }
  Lab.prototype.u = function () {
    var t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Lab.prototype.n = function () {
    if (this.spare !== null) { var s = this.spare; this.spare = null; return s; }
    var u = 1 - this.u(), v = this.u(), r = Math.sqrt(-2 * Math.log(u));
    this.spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
  Lab.prototype.meas = function (mu, sd) { var z = this.n(); return mu + sd * (z + 0.18 * (z * z - 1)); };

  var C = [];

  // ---------------- Case 1: The Answer ----------------
  (function () {
    var g = new RNG.NumPy(42);
    var y = arr(30, function () { return rnd(20 + 30 * g.rand(), 3); });
    C.push({
      id: 'answer', code: 'Case 1', name: 'The Answer', tutorial: true, budget: 2,
      journal: 'J. Applied Cytomorphology', year: 2025,
      paper: 'XR-7 accelerates neurite outgrowth in iPSC-derived cortical neurons',
      authors: 'P. Halvorsen, D. Okafor, L. Brandt',
      abstract: 'We report that the small molecule XR-7 increases neurite length across 30 independent culture wells, establishing a dose-independent growth effect.',
      methods: 'Neurite length was measured by automated tracing in Python 3.10 (scikit-image). All random seeds were fixed at 42 for reproducibility.',
      data: 'All measured values are shown in Fig. 1.',
      brief: 'A reader flagged Fig. 1: "the dots look too evenly spread". The methods say the seed was 42. Extract the points, replay NumPy with seed 42, and see if the "measurements" are the stream.',
      figures: [{
        id: 'Fig. 1', kind: 'scatter', caption: 'Neurite length per well after 72 h XR-7 (n = 30 wells).',
        xlabel: 'Well', ylabel: 'Neurite length (µm)',
        series: [{ key: 'len', label: 'Neurite length', values: y, dec: 3, xs: arr(30, function (i) { return i + 1; }),
          truth: { v: 'fab', gen: 'numpy', seed: 42, dist: 'u' } }]
      }]
    });
  })();

  // ---------------- Case 2: Two Groups ----------------
  (function () {
    var g = new RNG.NumPy(1234);
    var a = arr(15, function () { return rnd(3.58 + 0.25 * g.randn(), 4); });
    var b = arr(15, function () { return rnd(2.91 + 0.25 * g.randn(), 4); });
    C.push({
      id: 'groups', code: 'Case 2', name: 'Two Groups', budget: 2,
      journal: 'Molecular Cardioprotection Letters', year: 2024,
      paper: 'Loss of KCNB7 lowers stress-induced NPPB expression in human cardiomyocytes',
      authors: 'R. Sato, M. Eriksen, F. Duarte, A. Kowalczyk',
      abstract: 'KCNB7 knockdown reduced NPPB mRNA by 19% (p < 0.0001, n = 15 per group).',
      methods: 'qPCR fold changes were computed with the 2^-ddCt method. Statistics and plots: Python (NumPy, SciPy, Matplotlib).',
      data: 'Source data are provided with the paper.',
      brief: 'No seed is reported this time. Run a seed sweep on one group (it costs compute credits), then find where the second group sits in the same stream.',
      figures: [{
        id: 'Fig. 2', kind: 'strip', caption: 'NPPB fold change, scrambled siRNA vs siKCNB7 (n = 15 each). Bars: mean ± SD.',
        ylabel: 'NPPB (fold change)', groups: ['Scrambled', 'siKCNB7'],
        series: [
          { key: 'ctrl', label: 'Scrambled', group: 0, values: a, dec: 4, truth: { v: 'fab', gen: 'numpy', seed: 1234, dist: 'n' } },
          { key: 'kd', label: 'siKCNB7', group: 1, values: b, dec: 4, truth: { v: 'fab', gen: 'numpy', seed: 1234, dist: 'n' } }
        ]
      }]
    });
  })();

  // ---------------- Case 3: Default Settings ----------------
  (function () {
    var g = new RNG.Matlab(0);
    var knots = [[0, 1.2], [20, 1.25], [44, 6.6], [70, 4.1], [96, 1.8]];
    var segs = [20, 44, 70], n = 96;
    function trend(i) {
      for (var k = 0; k < knots.length - 1; k++) {
        var t0 = knots[k][0], t1 = knots[k + 1][0];
        if (i < t1 || k === knots.length - 2) {
          // segment k covers [t0, t1); linear in i
          var y0 = knots[k][1], y1 = knots[k + 1][1];
          return y0 + (y1 - y0) * (i - t0) / (t1 - t0);
        }
      }
      return 0;
    }
    var y = arr(n, function (i) { return rnd(trend(i) + 0.4 * g.rand(), 5); });
    C.push({
      id: 'default', code: 'Case 3', name: 'Default Settings', budget: 2,
      journal: 'Nature Bioelectronic Systems', year: 2023,
      paper: 'A self-powered ingestible capsule for real-time intestinal glucose sensing',
      authors: 'E. Varga, T. Lindqvist, J. Moreau, K. Adeyemi, S. Park',
      abstract: 'In porcine models the capsule tracked intestinal glucose (IGL) for 48 min after an oral bolus, sampling every 30 s.',
      methods: 'Signals were filtered and calibrated in MATLAB R2022b. No randomisation was applied to the sensor data.',
      data: 'Source data for Fig. 4 are provided as Supplementary Data 1.',
      brief: 'MATLAB always starts with the same generator state unless told otherwise. This curve also has a trend: raw correlation will be weak. Remove the piecewise trend (the protocol marks are in the figure) before you scope.',
      figures: [{
        id: 'Fig. 4', kind: 'line', caption: 'Intestinal glucose level (IGL) in pig 2 after a glucose bolus. Dashed: protocol events.',
        xlabel: 'Time (min)', ylabel: 'IGL (mM)', marks: [{ at: 20, label: 'bolus' }, { at: 44, label: 'peak' }, { at: 70, label: 'feed' }],
        dt: 0.5,
        series: [{ key: 'igl', label: 'IGL', values: y, dec: 5, segments: segs,
          truth: { v: 'fab', gen: 'matlab', seed: 0, dist: 'u', segments: true } }]
      }]
    });
  })();

  // ---------------- Case 4: The Strip Plot ----------------
  (function () {
    var g = new RNG.NumPy(0);
    var jit = arr(40, function () { return rnd(-0.2 + 0.4 * g.rand(), 4); });
    var lab = new Lab(90210);
    var wt = arr(20, function () { return rnd(lab.meas(41.5, 6.8), 2); });
    var ko = arr(20, function () { return rnd(lab.meas(33.2, 7.4), 2); });
    C.push({
      id: 'strip', code: 'Case 4', name: 'The Strip Plot', budget: 3,
      journal: 'Synapse & Circuit', year: 2025,
      paper: 'Shank9 knockout reduces spine density in layer 5 pyramidal neurons',
      authors: 'H. Mbeki, C. Rossi, Y. Tanaka',
      abstract: 'Spine density fell from 41 to 33 spines per 10 µm in Shank9-/- mice (n = 20 neurons per genotype).',
      methods: 'Spines were counted blind to genotype in Imaris. Plots made with Matplotlib; points are jittered horizontally for visibility (np.random.seed(0)).',
      data: 'Counts per neuron are listed in Supplementary Table 2.',
      brief: 'A tipster says "this figure is seeded NumPy output". Check every coordinate, not just the y values. A hit shows where numbers came from, not whether anyone cheated.',
      figures: [{
        id: 'Fig. 3', kind: 'strip', caption: 'Spine density per neuron, WT vs Shank9-/-. Points jittered horizontally.',
        ylabel: 'Spines / 10 µm', groups: ['WT', 'Shank9-/-'], jitterKey: 'jit',
        series: [
          { key: 'wt', label: 'WT (y)', group: 0, values: wt, dec: 2, truth: { v: 'none' } },
          { key: 'ko', label: 'Shank9-/- (y)', group: 1, values: ko, dec: 2, truth: { v: 'none' } },
          { key: 'jit', label: 'x jitter (all 40 points)', values: jit, dec: 4, isJitter: true,
            truth: { v: 'ok', gen: 'numpy', seed: 0, dist: 'u', why: 'Disclosed plotting jitter: it moves dots sideways, not the data.' } }
        ]
      }]
    });
  })();

  // ---------------- Case 5: Table 1 ----------------
  (function () {
    var g = new RNG.NumPy(42), n = 24;
    var year = arr(n, function () { return g.randint(2008, 2025); });
    var pts = arr(n, function () { return g.randint(40, 400); });
    var age = arr(n, function () { return rnd(62 + 6 * g.randn(), 1); });
    var resp = arr(n, function () { return rnd(20 + 40 * g.rand(), 1); });
    var lab = new Lab(777);
    var male = arr(n, function () { return rnd(Math.min(92, Math.max(38, lab.meas(58, 9))), 1); });
    C.push({
      id: 'table', code: 'Case 5', name: 'Table 1', budget: 3,
      journal: 'Frontiers of Interventional Oncology', year: 2026,
      paper: 'Radioembolisation in advanced hepatocellular carcinoma: a meta-analysis of 24 studies',
      authors: 'W. Lindgren, Q. Abara',
      abstract: 'Across 24 studies (5,000+ patients) radioembolisation achieved a pooled objective response of 39%.',
      methods: 'Studies published 2008-2024 were identified in three databases. Characteristics were extracted into Table 1; pooling used Python (statsmodels).',
      data: 'Table 1 lists all included studies.',
      brief: 'A meta-analysis with suspiciously tidy study characteristics. Integer columns need the integer draw type with the right bounds (NumPy randint: high is exclusive). Rounded columns reproduce to their printed decimal.',
      figures: [{
        id: 'Table 1', kind: 'table', caption: 'Characteristics of included studies.',
        rowLabel: function (i) { return 'Study ' + (i + 1); },
        series: [
          { key: 'year', label: 'Year', values: year, dec: 0, truth: { v: 'fab', gen: 'numpy', seed: 42, dist: 'i', lo: 2008, hi: 2025 } },
          { key: 'pts', label: 'Patients', values: pts, dec: 0, truth: { v: 'fab', gen: 'numpy', seed: 42, dist: 'i', lo: 40, hi: 400 } },
          { key: 'age', label: 'Mean age', values: age, dec: 1, truth: { v: 'fab', gen: 'numpy', seed: 42, dist: 'n' } },
          { key: 'male', label: 'Male %', values: male, dec: 1, truth: { v: 'none' } },
          { key: 'resp', label: 'Response %', values: resp, dec: 1, truth: { v: 'fab', gen: 'numpy', seed: 42, dist: 'u' } }
        ]
      }]
    });
  })();

  // ---------------- Case 6: The Big One ----------------
  (function () {
    var g = new RNG.R(1);
    var cv = arr(20, function () { return rnd(21.4 + 5.2 * g.randn(), 2); });
    var ih = arr(20, function () { return rnd(29.8 + 6.1 * g.randn(), 2); });
    var lab = new Lab(4242);
    var base = arr(40, function () { return rnd(lab.meas(36, 9.5), 2); });
    var p = new RNG.Py(2024);
    var sim = arr(30, function () { return rnd(0.45 + 0.12 * p.randn(), 3); });
    C.push({
      id: 'bigone', code: 'Case 6', name: 'The Big One', budget: 3,
      journal: 'Annals of Clinical Neurotherapeutics', year: 2023,
      paper: 'Continuous hemofiltration limits cerebral edema after massive intracerebral hemorrhage: a randomised trial',
      authors: 'X. Holm, B. Ndiaye, I. Petrova, G. Laurent',
      abstract: 'In 40 patients randomised to CVVH or intermittent hemodialysis, day-7 edema volume was 28% lower with CVVH (p < 0.001), a result now cited in two guidelines.',
      methods: 'Edema volumes were segmented on CT in 3D Slicer. Statistics in R 4.2. Fig. 4 shows illustrative simulated effect sizes used for the power calculation (Python, random.seed(2024)).',
      data: 'Per-patient volumes appear in Figs 2 and 3.',
      brief: 'A high-profile trial: three figures, one verdict each series. Some of it will be RNG output and some of that is perfectly legitimate. Accuse carefully.',
      figures: [{
        id: 'Fig. 2', kind: 'strip', caption: 'Day-7 edema volume by arm (n = 20 per arm).', ylabel: 'Edema volume (mL)',
        groups: ['CVVH', 'IHD'],
        series: [
          { key: 'cv', label: 'CVVH day 7', group: 0, values: cv, dec: 2, truth: { v: 'fab', gen: 'r', seed: 1, dist: 'n' } },
          { key: 'ih', label: 'IHD day 7', group: 1, values: ih, dec: 2, truth: { v: 'fab', gen: 'r', seed: 1, dist: 'n' } }
        ]
      }, {
        id: 'Fig. 3', kind: 'scatter', caption: 'Baseline hematoma-adjacent edema volume per patient (n = 40).',
        xlabel: 'Patient', ylabel: 'Baseline volume (mL)',
        series: [{ key: 'base', label: 'Baseline volume', values: base, dec: 2, xs: arr(40, function (i) { return i + 1; }), truth: { v: 'none' } }]
      }, {
        id: 'Fig. 4', kind: 'scatter', caption: 'Illustrative simulated effect sizes for the power calculation (see Methods).',
        xlabel: 'Simulated trial', ylabel: 'Effect size (d)',
        series: [{ key: 'sim', label: 'Simulated effect', values: sim, dec: 3, xs: arr(30, function (i) { return i + 1; }),
          truth: { v: 'ok', gen: 'python', seed: 2024, dist: 'n', why: 'Disclosed simulation: the methods say these are simulated.' } }]
      }]
    });
  })();

  // ---------------- Night shift: procedurally generated papers ----------------
  var FIELDS = [
    ['Hepatology Reports', 'ALT level (U/L)', 'liver enzyme', 38, 9, 1],
    ['Plant Stress Biology', 'Larval mass (mg)', 'larval growth', 2.1, 0.45, 3],
    ['Journal of Exercise Physiology', 'VO2 max (mL/kg/min)', 'aerobic capacity', 44, 6, 2],
    ['Materials Interfaces', 'Contact angle (°)', 'wettability', 104, 7, 2],
    ['Sleep Medicine Letters', 'Sleep latency (min)', 'sleep onset', 18, 4.5, 2],
    ['Battery Chemistry Today', 'Capacity retention (%)', 'cycle stability', 91, 2.4, 3],
    ['Microbiome Insights', 'Shannon index', 'gut diversity', 3.4, 0.35, 4],
    ['Clinical Nutrition Trials', 'HbA1c (%)', 'glycaemic control', 6.9, 0.6, 3]
  ];
  var NAMES = ['A. Varga', 'K. Osei', 'M. Lund', 'J. Ferreira', 'S. Ito', 'D. Novak', 'R. Haddad', 'L. Chen', 'E. Kaya',
    'T. Moreno', 'N. Iqbal', 'O. Berg', 'P. Silva', 'Z. Horvat', 'C. Dube', 'F. Rahimi'];
  var SOFT = { numpy: 'Python (NumPy)', python: 'Python', r: 'R 4.3', matlab: 'MATLAB R2023a' };

  function nightCase(night) {
    var L = new Lab(1000003 * night + 17);
    function pick(a) { return a[Math.floor(L.u() * a.length)]; }
    var F = pick(FIELDS), gens = ['numpy', 'numpy', 'r', 'python', 'matlab'], gen = pick(gens);
    var seeds = [0, 1, 7, 42, 42, 99, 123, 123, 321, 777, 1234, 2023, 2024, 2025, 12345, 31337, 1000];
    var seed = pick(seeds), dist = gen === 'matlab' ? 'u' : pick(['n', 'n', 'u']);
    var nA = 12 + Math.floor(L.u() * 10), nB = 12 + Math.floor(L.u() * 10);
    var kind = pick(['fab', 'fab', 'fab', 'disclosed', 'jitter', 'real']);
    var mu = F[3], sd = F[4], dec = F[5];
    var g = RNG.GENS[gen].make(seed);
    function draw() { return dist === 'n' ? g.randn() : g.rand(); }
    var muB = rnd(mu * (0.78 + 0.1 * L.u()), Math.max(0, dec - 1)), sdU = rnd(sd * 3.4, Math.max(0, dec - 1));
    function val(m) { return dist === 'n' ? m + sd * draw() : (m - sdU / 2) + sdU * draw(); }
    var authors = [pick(NAMES), pick(NAMES), pick(NAMES)].join(', ');
    var c = {
      id: 'night' + night, code: 'Night ' + night, name: F[2].charAt(0).toUpperCase() + F[2].slice(1), budget: 3, night: night,
      journal: F[0], year: 2022 + Math.floor(L.u() * 5), authors: authors,
      paper: 'Intervention X improves ' + F[2] + ' (n = ' + (nA + nB) + ')',
      abstract: 'Treatment changed ' + F[2] + ' by ' + Math.round(100 * (1 - muB / mu)) + '% versus control.',
      data: 'Values per subject are shown in the figure.', figures: []
    };
    var tA, tB, A, B, series = [];
    var lab = new Lab(night * 7919 + 3);
    if (kind === 'real' || kind === 'jitter') {
      A = arr(nA, function () { return rnd(lab.meas(mu, sd), dec); });
      B = arr(nB, function () { return rnd(lab.meas(muB, sd), dec); });
      tA = tB = { v: 'none' };
    } else {
      A = arr(nA, function () { return rnd(val(mu), dec); });
      B = arr(nB, function () { return rnd(val(muB), dec); });
      var t = { v: kind === 'disclosed' ? 'ok' : 'fab', gen: gen, seed: seed, dist: dist,
        why: kind === 'disclosed' ? 'The methods disclose that this figure shows simulated data.' : undefined };
      tA = t; tB = t;
    }
    series.push({ key: 'a', label: 'Control', group: 0, values: A, dec: dec, truth: tA });
    series.push({ key: 'b', label: 'Treated', group: 1, values: B, dec: dec, truth: tB });
    var meth = 'Measurements were taken by blinded staff. Analysis and plots: ' + SOFT[gen] + '.';
    if (kind === 'disclosed') meth = 'Because recruitment is ongoing, the figure shows simulated data with the planned effect size (' + SOFT[gen] + ').';
    if (kind === 'jitter') {
      var jg = RNG.GENS.numpy.make(seed);
      var J = arr(nA + nB, function () { return rnd(-0.25 + 0.5 * jg.rand(), 4); });
      series.push({ key: 'jit', label: 'x jitter (all points)', values: J, dec: 4, isJitter: true,
        truth: { v: 'ok', gen: 'numpy', seed: seed, dist: 'u', why: 'Plot jitter: it moves dots sideways, not the data.' } });
      meth = 'Measurements were taken by blinded staff. Plotted with Matplotlib; points jittered horizontally.';
    }
    c.methods = meth;
    c.brief = 'Night shift: an anonymous tip about ' + F[0] + '. Decide every series. Seeds are not reported.';
    c.figures.push({ id: 'Fig. 1', kind: 'strip', caption: F[1] + ' by group.', ylabel: F[1], groups: ['Control', 'Treated'],
      jitterKey: kind === 'jitter' ? 'jit' : null, series: series });
    return c;
  }

  var api = { CASES: C, nightCase: nightCase, Lab: Lab };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CASEDATA = api;
})(typeof window !== 'undefined' ? window : this);
