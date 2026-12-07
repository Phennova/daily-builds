// Light List - the five nights. Chart units: nautical miles, x east / y north. Bearings true.
// Light sectors are listed the way charts do: true bearings FROM SEAWARD (observer -> light).
(function (root) {
  'use strict';

  const D2R = Math.PI / 180;
  // a sandbank alongside a line through point F on bearing brg (line runs seaward along brg+180)
  // k = distance seaward from F, w = perpendicular offset (positive = starboard side when heading brg)
  function bank(F, brg, k0, k1, wIn, wOut, side) {
    const dx = Math.sin(brg * D2R), dy = Math.cos(brg * D2R);
    const px = Math.cos(brg * D2R) * side, py = -Math.sin(brg * D2R) * side;
    const P = (k, w) => [+(F.x - dx * k + px * w).toFixed(3), +(F.y - dy * k + py * w).toFixed(3)];
    return [P(k0, wIn), P((k0 + k1) / 2, wIn * 0.9), P(k1, wIn), P(k1 + 0.15, (wIn + wOut) / 2), P(k1, wOut), P(k0, wOut)];
  }
  function circ(x, y, r, name) { return { x, y, r, name }; }

  const NIGHTS = [
    {
      id: 1, route: [[0, 1.5], [0, 4.35]], name: 'Two Lights', time: '01:40',
      brief: 'GPS is jammed across the whole coast: the plotter shows NO FIX. Your last position is only an estimate. ' +
        'Find Kessa Head and Morne Point on the horizon, time their flashes, take a bearing of each and plot a fix. ' +
        'Then enter Port Ellis in the WHITE sector of its directional light: red means you have strayed onto the Teeth, ' +
        'green onto Carr Ledge.',
      tips: ['Tap a light on the horizon to take its bearing. Its flashes are drawn live in the strip below (the stopwatch button times anything you like).', 'Watch a whole cycle, then tap the matching light on the chart.', 'Two crossing lines of position = a fix. Press FIX.', 'Drag from your position on the chart to plan a leg, then MAKE WAY. Par is shown bottom-left of the horizon.'],
      start: { x: -1.6, y: -3.2 }, belief: { x: -0.9, y: -2.7 }, heading: 10,
      stream: null, charted: null, gps: 'jammed', legPar: 4,
      harbour: { x: 0, y: 4.35, r: 0.25, name: 'Port Ellis' },
      land: [[[-6.5, 3.6], [-4.6, 3.5], [-4.0, 3.7], [-3.2, 3.3], [-2.0, 3.6], [-0.6, 3.9], [-0.35, 4.7], [0.35, 4.7], [0.6, 3.9], [1.8, 3.5], [3.0, 3.4], [4.2, 2.9], [4.9, 3.2], [6.5, 3.3], [6.5, 6], [-6.5, 6]]],
      hazards: [
        { name: 'The Teeth', poly: [[-1.3, 2.9], [-0.5, 3.0], [-0.35, 3.4], [-0.9, 3.55], [-1.4, 3.3]] },
        { name: 'Carr Ledge', poly: [[0.35, 2.7], [1.2, 2.8], [1.3, 3.2], [0.6, 3.45], [0.3, 3.1]] }
      ],
      lights: [
        { id: 'kessa', name: 'Kessa Head', x: -4.0, y: 3.7, ch: 'Fl(2)W.10s', h: 30, range: 16, kind: 'major' },
        { id: 'morne', name: 'Morne Point', x: 4.2, y: 2.9, ch: 'Fl.W.5s', h: 22, range: 14, kind: 'major' },
        { id: 'ellis', name: 'Port Ellis Dir', x: 0, y: 4.6, ch: 'Oc.WRG.6s', h: 10, range: 9, kind: 'major',
          sectors: [{ from: 340, to: 357, col: 'G' }, { from: 357, to: 3, col: 'W' }, { from: 3, to: 20, col: 'R' }] }
      ]
    },
    {
      id: 2, route: [[2.15, -0.6], [2.15, 1.6], [0.2, 3.2], [0.2, 4.35]], name: 'Clock Face', time: '03:15',
      brief: 'Graia Reef lies across the approach to Brannoc. It is guarded by the four cardinal buoys: a North cardinal ' +
        'flashes quick continuously, East Q(3), South Q(6)+LFl, West Q(9): picture a clock face. Pass on the side the buoy ' +
        'is named for. The flood tide is setting west at about 1.5 kn: the tidal diamond is a forecast, not a promise.',
      tips: ['Cardinal buoys: the number of quick flashes is the clock hour (3 = East, 6 = South, 9 = West).', 'Press STREAM to allow for the charted stream when you plan a leg; then re-fix, because the real stream differs.'],
      start: { x: -0.8, y: -4.0 }, belief: { x: -0.2, y: -3.5 }, heading: 0,
      stream: { set: 262, drift: 1.6 }, charted: { set: 250, drift: 1.4, x: -2.4, y: -1.6 }, gps: 'jammed', legPar: 7,
      harbour: { x: 0.2, y: 4.35, r: 0.25, name: 'Brannoc' },
      land: [[[-6.5, 3.2], [-4.6, 3.4], [-3.5, 3.8], [-2.0, 3.6], [-0.6, 3.9], [-0.3, 4.7], [0.7, 4.7], [0.9, 3.9], [2.2, 3.5], [3.6, 3.3], [4.6, 3.0], [6.5, 3.5], [6.5, 6], [-6.5, 6]]],
      hazards: [
        { name: 'Graia Reef', poly: [[-1.3, -0.1], [-0.6, -0.5], [0.4, -0.4], [1.2, 0.0], [1.3, 0.6], [0.5, 1.0], [-0.5, 0.9], [-1.2, 0.5]] },
        circ(-3.0, 1.0, 0.3, 'Sow'), circ(-2.6, 1.7, 0.25, 'Pigs'), circ(-3.3, -0.2, 0.2, 'Old Bess'),
        circ(3.0, 0.5, 0.35, 'Rame Shoal')
      ],
      lights: [
        { id: 'brannoc', name: 'Brannoc Hd', x: -4.6, y: 3.4, ch: 'Fl(3)W.15s', h: 40, range: 18, kind: 'major' },
        { id: 'saltus', name: 'Saltus Hd', x: 4.6, y: 3.0, ch: 'Oc.W.8s', h: 28, range: 15, kind: 'major' },
        { id: 'pier', name: 'Brannoc E Pier', x: 0.75, y: 3.95, ch: 'Iso.G.4s', h: 8, range: 6, kind: 'pier' },
        { id: 'ncard', name: 'Graia N', x: 0.0, y: 1.35, ch: 'Q', h: 4, range: 4, kind: 'buoy', mark: 'N' },
        { id: 'ecard', name: 'Graia E', x: 1.7, y: 0.3, ch: 'Q(3)10s', h: 4, range: 4, kind: 'buoy', mark: 'E' },
        { id: 'scard', name: 'Graia S', x: 0.0, y: -0.85, ch: 'Q(6)+LFl.15s', h: 4, range: 4, kind: 'buoy', mark: 'S' },
        { id: 'wcard', name: 'Graia W', x: -1.65, y: 0.2, ch: 'Q(9)15s', h: 4, range: 4, kind: 'buoy', mark: 'W' }
      ]
    },
    {
      id: 3, route: [[-0.231, -0.634], [0.921, 2.534]], name: 'In Line', time: '04:05',
      brief: 'The only way into Treen is a dredged channel between two drying sandbanks, marked by a pair of LEADING LIGHTS ' +
        'on 020°. The rear light stands higher and further away: when it sits exactly above the front light you are on ' +
        'the line. If the rear light drifts right of the front one, the line is to your right. A cross-stream sets you ' +
        'west-north-west. Fix first, find the channel mouth, then work up the line in short legs.',
      tips: ['Use the 7x50 binoculars to see whether the leading lights are in line.', 'Rear light right of front = move right (starboard).'],
      start: { x: -1.6, y: -3.9 }, belief: { x: -0.8, y: -3.3 }, heading: 20,
      stream: { set: 296, drift: 1.1 }, charted: { set: 285, drift: 1.0, x: 1.8, y: -1.8 }, gps: 'jammed', legPar: 8,
      harbour: { x: 0.921, y: 2.534, r: 0.18, name: 'Treen' },
      land: [[[-6.5, 2.4], [-2.0, 2.5], [0.45, 2.3], [0.62, 2.78], [1.2, 2.78], [1.35, 2.35], [3.0, 2.6], [6.5, 2.2], [6.5, 6], [-6.5, 6]]],
      hazards: [
        { name: 'West Bank', poly: bank({ x: 1.0, y: 2.75 }, 20, 0.55, 3.2, 0.15, 1.8, -1) },
        { name: 'East Bank', poly: bank({ x: 1.0, y: 2.75 }, 20, 0.55, 3.2, 0.15, 1.8, 1) },
        circ(-2.4, -0.6, 0.3, 'Gurnard'), circ(2.6, -0.8, 0.3, 'The Mare')
      ],
      lights: [
        { id: 'front', name: 'Treen Ldg Front', x: 1.0, y: 2.75, ch: 'Iso.W.2s', h: 8, range: 7, kind: 'lead', sectors: [{ from: 10, to: 30, col: 'W' }] },
        { id: 'rear', name: 'Treen Ldg Rear', x: 1.171, y: 3.22, ch: 'Oc.W.4s', h: 24, range: 8, kind: 'lead', sectors: [{ from: 10, to: 30, col: 'W' }] },
        { id: 'gull', name: 'Gull Rock', x: -3.6, y: 2.6, ch: 'Fl(4)W.20s', h: 35, range: 16, kind: 'major' },
        { id: 'pen', name: 'Pen Ardh', x: 4.2, y: 2.35, ch: 'Mo(U)W.15s', h: 20, range: 13, kind: 'major' }
      ]
    },
    {
      id: 4, route: [[0.6, -0.8], [-2.2, 0.75], [-2.3, 2.4], [-4.0, 3.0]], name: 'Ghost Position', time: '02:30',
      brief: 'The jamming has stopped and the plotter has a fix again: 9 satellites, HDOP 0.8, everything looks healthy. ' +
        'Harbour control at Skerl warns that ships in this area have reported positions over land. Check the GPS against ' +
        'your own fixes before you trust it on the way in between Holm and the Ridge.',
      tips: ['The GPS button sets your position from the receiver. Is it telling the truth?', 'If a three-bearing fix and the GPS disagree by more than a cocked hat, believe the lights.'],
      start: { x: 3.6, y: -3.6 }, belief: { x: 3.6, y: -3.6 }, heading: 315,
      stream: { set: 200, drift: 0.6 }, charted: { set: 200, drift: 0.5, x: 1.6, y: -2.6 }, gps: { mode: 'spoof', perLeg: 0.33, dir: 62, after: 1 }, legPar: 7,
      harbour: { x: -4.0, y: 3.0, r: 0.22, name: 'Skerl' },
      land: [
        [[-6.5, -6], [-4.4, -6], [-4.9, -2.0], [-4.2, 1.0], [-3.6, 2.6], [-4.45, 2.8], [-4.45, 3.2], [-3.6, 3.4], [-3.2, 5.0], [-2.0, 6], [-6.5, 6]],
        [[-1.4, 1.2], [-0.6, 1.0], [-0.2, 1.5], [-0.5, 2.2], [-1.2, 2.3], [-1.6, 1.8]]
      ],
      hazards: [
        { name: 'The Ridge', poly: [[-2.6, -0.4], [-1.4, -0.9], [-0.3, -1.4], [-0.1, -1.1], [-1.2, -0.4], [-2.4, 0.1]] },
        circ(0.9, 0.9, 0.25, 'Holm Stack'), circ(-2.9, 1.6, 0.25, 'Skerl Rock')
      ],
      lights: [
        { id: 'holm', name: 'Holm', x: -0.9, y: 2.25, ch: 'Fl(2+1)W.15s', h: 38, range: 16, kind: 'major' },
        { id: 'torness', name: 'Tor Ness', x: -4.9, y: -2.0, ch: 'LFl.W.10s', h: 30, range: 15, kind: 'major' },
        { id: 'skerl', name: 'Skerl Hbr', x: -3.65, y: 3.35, ch: 'Oc(2)R.8s', h: 12, range: 8, kind: 'pier' },
        { id: 'ridge', name: 'Ridge E', x: 0.15, y: -1.35, ch: 'Q(3)10s', h: 4, range: 4, kind: 'buoy', mark: 'E' }
      ]
    },
    {
      id: 5, route: [[1.0, 0.0], [1.0, 3.2], [1.0, 4.05]], name: 'Wreckers', time: '00:50',
      brief: 'Notice to Mariners: Hallin Point light is obscured by its headland from 340° to 015°. Fishermen say someone ' +
        'has been showing a white light on the cliffs above the Mawes, the old wreckers\' trick: a lantern that looks like ' +
        'the harbour light. Get into Mawgan. Every light you see must match its charted twin: rhythm, period, colour for ' +
        'your sector, and a bearing that agrees with the others.',
      tips: ['Mawgan Dir shows white ONLY on its approach line; off the line it is red or green.', 'Time the full period: 5 s is not 4 s.', 'A third bearing that blows the cocked hat apart means one light is lying.', 'At first only one honest light is in view (the headland hides Hallin). Make a short leg north-east and more will appear.'],
      start: { x: -1.8, y: -3.6 }, belief: { x: -1.1, y: -3.1 }, heading: 5,
      stream: { set: 80, drift: 0.8 }, charted: { set: 75, drift: 0.7, x: 1.5, y: -2.0 }, gps: 'jammed', legPar: 6,
      harbour: { x: 1.0, y: 4.05, r: 0.22, name: 'Mawgan' },
      land: [[[-6.5, 3.0], [-3.6, 3.1], [-3.0, 3.6], [-2.2, 3.0], [-1.2, 3.1], [0.3, 3.5], [0.65, 4.45], [1.35, 4.45], [1.6, 3.6], [2.8, 3.5], [3.8, 3.9], [4.6, 2.4], [5.2, 0.5], [6.5, 0.2], [6.5, 6], [-6.5, 6]]],
      hazards: [
        { name: 'The Mawes', poly: [[-1.9, 2.0], [-0.9, 2.1], [-0.2, 2.6], [-0.6, 3.0], [-1.6, 2.9], [-2.1, 2.5]] },
        circ(2.4, 2.6, 0.3, 'Gwennap'), circ(3.4, 0.0, 0.35, 'Dodder')
      ],
      lights: [
        { id: 'hallin', name: 'Hallin Pt', x: -3.0, y: 3.6, ch: 'Fl(2)W.10s', h: 40, range: 17, kind: 'major', sectors: [{ from: 15, to: 340, col: 'W' }], obsc: 'Obscd 340°-015°' },
        { id: 'kew', name: 'St Kew', x: 3.8, y: 3.9, ch: 'Fl(3)W.20s', h: 35, range: 7, kind: 'major' },
        { id: 'dodman', name: 'Dodman', x: 5.2, y: 0.5, ch: 'LFl.W.12s', h: 30, range: 15, kind: 'major' },
        { id: 'mawgan', name: 'Mawgan Dir', x: 1.0, y: 4.35, ch: 'Iso.WRG.4s', h: 9, range: 8, kind: 'pier',
          sectors: [{ from: 345, to: 357, col: 'G' }, { from: 357, to: 3, col: 'W' }, { from: 3, to: 15, col: 'R' }] },
        { id: 'false', name: '(false light)', x: -1.1, y: 3.3, ch: 'Iso.W.5s', h: 60, range: 12, kind: 'false', sectors: [{ from: 300, to: 60, col: 'W' }] }
      ]
    }
  ];

  const api = { NIGHTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Levels = api;
})(typeof self !== 'undefined' ? self : this);
