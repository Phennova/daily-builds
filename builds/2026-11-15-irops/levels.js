/* IROPS - level definitions. Times are Eastern (ET). Leg = [to, 'HH:MM' | null (prev arrival + 45 min) | '+N', pax, 'cc'?]
   'cc' marks a scheduled crew change at the hub (the next crew's duty clock starts at the scheduled report time). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IROPS_LEVELS = factory();
})(this, function () {
  'use strict';
  var BLOCKS = {
    'PIT-LGA': 85, 'PIT-BOS': 100, 'PIT-DCA': 70, 'PIT-ORD': 95, 'PIT-ATL': 110, 'PIT-MCO': 140, 'PIT-BNA': 100,
    'PIT-RDU': 85, 'PIT-DTW': 60, 'PIT-CLT': 85, 'LGA-BOS': 70, 'DCA-BOS': 90, 'DCA-LGA': 65, 'ATL-MCO': 85, 'ORD-DTW': 75
  };
  var DCA_CURFEW = { curfew: 22 * 60 }; // game stand-in for DCA's nighttime noise rule

  var levels = [
    {
      id: 'late-inbound', title: 'Late Inbound', time: 'Tue 10 Nov, 11:00 ET',
      brief: ['LaGuardia is running a ground delay program: flight 1103 back to Pittsburgh will leave 2 hours late.',
        'Its aircraft has four more flights today. Every one of them will inherit the delay unless you break the chain.',
        'Tap a flight to see its options. Cancelling a round trip removes it from the aircraft\'s day; its passengers are rebooked onto later flights with free seats.'],
      tip: 'Look at which round trip the delayed flight belongs to, and whether another aircraft has later seats on that route.',
      blocks: BLOCKS, dutyLimit: 'none', now: '11:00', tools: ['cancel'],
      tails: [
        { id: 'N401RL', start: 'PIT', flt: 1100, legs: [['LGA', '07:00', 118], ['PIT', null, 104], ['LGA', null, 62], ['PIT', null, 71], ['BOS', null, 128], ['PIT', null, 112], ['DCA', null, 92]] },
        { id: 'N402RL', start: 'PIT', flt: 1200, legs: [['BOS', '07:30', 131], ['PIT', null, 120], ['DTW', null, 88], ['PIT', null, 95], ['BOS', '+60', 76], ['PIT', null, 104]] },
        { id: 'N403RL', start: 'PIT', flt: 1300, legs: [['ORD', '08:00', 97], ['PIT', null, 101], ['LGA', '14:30', 80], ['PIT', null, 75], ['LGA', null, 126]] }
      ],
      extra: { '1103': 120 },
      tomorrow: { needs: { PIT: 1, DCA: 1, LGA: 1 }, cost: { PIT: 450, DCA: 450, LGA: 450 } }
    },
    {
      id: 'timed-out', title: 'Timed Out', time: 'Wed 11 Nov, 09:30 ET',
      brief: ['Crews now have legal limits (FAR 117 Table B): a flight duty period from report time to the last block-in, 9 to 14 hours depending on when they reported and how many flights they fly.',
        'Two flow programs are delaying the morning. Watch the duty bars: if a crew would land after its limit, that flight cannot go and the aircraft is stuck where it is.',
        'You have one reserve crew at Pittsburgh from 16:00. Call it onto a Pittsburgh departure to start a fresh duty clock.'],
      tip: 'One reserve, two crews in trouble. Rebooking capacity and tomorrow\'s aircraft positions decide which one gets it.',
      blocks: BLOCKS, now: '09:30', tools: ['cancel', 'reserve'],
      reserve: { station: 'PIT', from: '16:00', count: 1 },
      tails: [
        { id: 'N411RL', start: 'PIT', flt: 2100, legs: [['ATL', '06:30', 140], ['PIT', null, 133], ['RDU', null, 96], ['PIT', null, 104], ['DTW', null, 117]] },
        { id: 'N412RL', start: 'PIT', flt: 2200, legs: [['BOS', '06:00', 128], ['PIT', null, 119], ['LGA', null, 111], ['PIT', null, 124], ['DCA', null, 86]] },
        { id: 'N413RL', start: 'PIT', flt: 2300, legs: [['ORD', '11:00', 102], ['PIT', null, 99], ['DCA', null, 71], ['PIT', null, 92], ['BOS', null, 131]] },
        { id: 'N414RL', start: 'PIT', flt: 2400, legs: [['MCO', '07:00', 147], ['PIT', null, 141], ['ATL', null, 122], ['PIT', null, 118]] }
      ],
      extra: { '2101': 40, '2203': 90 },
      tomorrow: { needs: { PIT: 1, DTW: 1, DCA: 1, BOS: 1 }, cost: { PIT: 450, DTW: 450, DCA: 450, BOS: 450 } }
    },
    {
      id: 'swap', title: 'Tail Swap', time: 'Thu 12 Nov, 06:40 ET',
      brief: ['N421RL is broken at Boston (hydraulic leak, part arriving on the 11:00 courier, fixed by 13:30). Its whole day is about to slide six hours.',
        'N425RL is a spare at Pittsburgh with a standby crew. A tail swap exchanges the rest of two aircraft\'s days at a station where both are.',
        'Also: N422RL is due its overnight check and must sleep at Pittsburgh, and DCA closes at 22:00 (curfew).'],
      tip: 'Swaps can also be done at the end of an aircraft\'s day: a free aircraft can take over another one\'s evening.',
      blocks: BLOCKS, now: '06:40', stations: { DCA: DCA_CURFEW },
      tails: [
        { id: 'N421RL', start: 'BOS', flt: 3100, aog: { until: '13:30', note: 'hydraulic leak' }, legs: [['PIT', '07:00', 128], ['MCO', null, 146], ['PIT', null, 141], ['BOS', null, 122, 'cc'], ['PIT', null, 133]] },
        { id: 'N422RL', start: 'PIT', flt: 3200, maintDue: true, legs: [['LGA', '07:30', 109], ['PIT', null, 98], ['ATL', null, 131], ['PIT', null, 126], ['DCA', null, 90, 'cc'], ['LGA', null, 64]] },
        { id: 'N423RL', start: 'PIT', flt: 3300, legs: [['DCA', '08:00', 84], ['PIT', null, 77], ['BOS', '12:30', 95], ['PIT', null, 101], ['DCA', '20:15', 118, 'cc']] },
        { id: 'N424RL', start: 'PIT', flt: 3400, legs: [['ORD', '07:15', 121], ['PIT', null, 117], ['RDU', '13:00', 88], ['PIT', null, 93], ['ORD', null, 136, 'cc']] },
        { id: 'N425RL', start: 'PIT', flt: 3500, name: 'spare', legs: [] }
      ],
      extra: { '3304': 50 },
      tomorrow: { needs: { PIT: 2, DCA: 1, LGA: 1, ORD: 1 }, cost: { PIT: 450, DCA: 450, LGA: 450, ORD: 450 } }
    },
    {
      id: 'storm-cell', title: 'Storm Cell', time: 'Fri 13 Nov, 13:30 ET',
      brief: ['Thunderstorms will sit over Pittsburgh from 15:00. The FAA has issued a ground stop for flights to PIT until 17:30, and PIT departures are metered to one every 10 minutes from 15:00 to 19:30.',
        'Six aircraft are out on their afternoon trips and all want to come home at once. Evening crews change at the hub; their duty clocks started at their scheduled report.',
        'Thin the bank where it hurts least. Tomorrow\'s first wave needs aircraft in the right places.'],
      tip: 'A flight cancelled from PIT also removes a slot from the departure queue for everyone behind it.',
      blocks: BLOCKS, now: '13:30', stations: { DCA: DCA_CURFEW },
      gs: [{ start: '15:00', end: '17:30', dest: 'PIT', label: 'Ground stop: PIT arrivals (thunderstorms)' }],
      rate: [{ station: 'PIT', from: '15:00', to: '19:30', spacing: 10 }],
      reserve: { station: 'PIT', from: '17:00', count: 1 },
      tails: [
        { id: 'N431RL', start: 'PIT', flt: 4100, legs: [['ATL', '07:00', 138], ['PIT', null, 131], ['LGA', '13:45', 102], ['PIT', null, 99], ['DTW', null, 74, 'cc'], ['PIT', null, 61], ['LGA', null, 117]] },
        { id: 'N432RL', start: 'PIT', flt: 4200, legs: [['BOS', '07:30', 126], ['PIT', null, 120], ['RDU', '14:00', 96], ['PIT', null, 102], ['BOS', null, 134, 'cc'], ['PIT', null, 80]] },
        { id: 'N433RL', start: 'PIT', flt: 4300, legs: [['ORD', '08:00', 119], ['PIT', null, 112], ['DCA', '14:10', 70], ['PIT', null, 88], ['DCA', null, 97, 'cc'], ['PIT', null, 58]] },
        { id: 'N434RL', start: 'PIT', flt: 4400, maintDue: true, legs: [['MCO', '06:45', 147], ['PIT', null, 143], ['DTW', '14:15', 66], ['PIT', null, 71], ['ORD', null, 128, 'cc'], ['PIT', null, 90]] },
        { id: 'N435RL', start: 'PIT', flt: 4500, legs: [['CLT', '09:00', 101], ['PIT', null, 97], ['LGA', '14:20', 89], ['PIT', null, 94], ['ATL', null, 140, 'cc']] },
        { id: 'N436RL', start: 'PIT', flt: 4600, legs: [['BNA', '08:30', 92], ['PIT', null, 86], ['BOS', '14:05', 111], ['PIT', null, 119], ['RDU', null, 77, 'cc'], ['PIT', null, 52]] }
      ],
      tomorrow: { needs: { PIT: 4, LGA: 1, ATL: 1 }, cost: { PIT: 450, LGA: 450, ATL: 450 } }
    },
    {
      id: 'friday-13', title: 'Friday the 13th', time: 'Fri 13 Nov 2026, 16:05 ET',
      brief: ['15:54 ET. The FAA has issued a ground stop for every airport in the country: telecom equipment feeding the en-route centers is flooding with bad data. Flights already airborne continue; nothing may depart.',
        'The advisory says release is expected around 18:30. Advisories change. Legs already flown are history; you plan the rest of the day now, and again when the next advisory lands.',
        'Eight aircraft, evening crews on hub crew changes, one reserve crew, DCA curfew 22:00, one aircraft due maintenance at PIT, and tomorrow starts at 06:00.'],
      tip: 'The cheapest plan for an 18:30 release is not the cheapest for 20:15. Keep options open.',
      blocks: BLOCKS, now: '16:05', stations: { DCA: DCA_CURFEW },
      gs: [{ start: '15:54', end: '18:30', label: 'Nationwide ground stop (expected release 18:30)' }],
      stage2: { now: '18:20', gs: [{ start: '15:54', end: '20:15', label: 'Nationwide ground stop (extended: released 20:15)' }],
        news: '18:20 ET advisory: the ground stop is EXTENDED. Release expected 20:15. Anything not yet departed is now on the ground until then.' },
      reserve: { station: 'PIT', from: '17:00', count: 1 },
      rate: [{ station: 'PIT', from: '15:54', to: '23:59', spacing: 6 }],
      tails: [
        { id: 'N441RL', start: 'PIT', flt: 5100, legs: [['ATL', '07:00', 138], ['PIT', null, 131], ['LGA', '13:40', 102], ['PIT', null, 99], ['DTW', '17:30', 74, 'cc'], ['PIT', null, 61], ['LGA', null, 117]] },
        { id: 'N442RL', start: 'PIT', flt: 5200, legs: [['BOS', '07:30', 126], ['PIT', null, 120], ['RDU', '13:30', 96], ['PIT', null, 102], ['BOS', '17:40', 134, 'cc'], ['PIT', null, 80]] },
        { id: 'N443RL', start: 'PIT', flt: 5300, legs: [['ORD', '08:00', 119], ['PIT', null, 112], ['DCA', '14:20', 70], ['PIT', null, 88], ['DCA', '17:50', 97, 'cc'], ['PIT', null, 58]] },
        { id: 'N444RL', start: 'PIT', flt: 5400, maintDue: true, legs: [['MCO', '06:45', 147], ['PIT', null, 143], ['DTW', '14:15', 66], ['PIT', null, 71], ['ORD', '17:45', 128, 'cc'], ['PIT', null, 90]] },
        { id: 'N445RL', start: 'PIT', flt: 5500, legs: [['CLT', '09:00', 101], ['PIT', null, 97], ['LGA', '14:30', 89], ['PIT', null, 94], ['ATL', '18:15', 140, 'cc']] },
        { id: 'N446RL', start: 'PIT', flt: 5600, legs: [['BNA', '08:30', 92], ['PIT', null, 86], ['BOS', '14:00', 111], ['PIT', null, 119], ['RDU', '18:20', 77, 'cc'], ['PIT', null, 52]] },
        { id: 'N447RL', start: 'PIT', flt: 5700, legs: [['MCO', '12:30', 144], ['PIT', null, 139], ['BOS', '18:30', 118, 'cc'], ['PIT', null, 71]] },
        { id: 'N448RL', start: 'PIT', flt: 5800, legs: [['DCA', '10:00', 77], ['PIT', null, 82], ['ORD', '13:00', 109], ['PIT', null, 104], ['CLT', '18:00', 96, 'cc'], ['PIT', null, 49]] }
      ],
      tomorrow: { needs: { PIT: 6, LGA: 1, ATL: 1 }, cost: { PIT: 450, LGA: 450, ATL: 450 } }
    }
  ];
  return { BLOCKS: BLOCKS, levels: levels };
});
