/* Athletic tier engine · Open Spots Finder
   Levels: 5 high-major D1 · 4 D1 · 3 D2 / top-D3 · 2 solid D3 · 1 developmental
   Height norms measured from 103 actual college rosters (Aug 2026 sample, 1,567 players)
   plus published recruiting-service guidelines. Benefit of the doubt goes to the athlete:
   bars clear at 88%, contact and honors only ever bump UP, and nothing on the board
   ever labels a school as out of athletic reach. */
(function (root) {
  'use strict';

  // median listed height (inches) by level and position, from our roster sample
  var NORM = {
    5: { g: 76, f: 81, c: 83 },  // power D1
    4: { g: 76, f: 80, c: 82 },  // mid/low D1
    3: { g: 74, f: 79, c: 82 },  // D2 and top D3
    2: { g: 74, f: 77, c: 80 }   // solid D3
  };
  // production-index bars at neutral competition (see prodIndex)
  // BAR[4] raised 20 -> 23.5 after validation against 45 real signees (Aug 2026):
  // the old bar over-promoted D2/top-D3 caliber kids into D1.
  var BAR = { 5: 24, 4: 23.5, 3: 17, 2: 11 };
  var MARGIN = 0.88;             // clear a bar at 88% of it: doubt goes to the kid
  var INCH_TRADE = 1.5;          // each inch under the level median adds this much bar; over subtracts

  // position-weighted production. caps stop one inflated stat from carrying a tier.
  function prodIndex(pos, ppg, rpg, apg) {
    ppg = Math.max(0, +ppg || 0);
    rpg = Math.min(12, Math.max(0, +rpg || 0));
    apg = Math.min(8, Math.max(0, +apg || 0));
    if (pos === 'g') return ppg + 1.2 * apg + 0.3 * rpg;
    if (pos === 'c') return ppg + 0.9 * rpg + 0.4 * apg;
    return ppg + 0.7 * rpg + 0.5 * apg; // forwards / wings
  }

  // competition multiplier: state classification strength (1..4) x team record
  function compFactor(clsStrength, w, l) {
    var cm = { 1: 0.78, 2: 0.88, 3: 1.0, 4: 1.12 }[clsStrength] || 1.0;
    var rm = 1.0;
    if (w != null && l != null && (w + l) > 0) rm = 0.9 + 0.25 * (w / (w + l));
    return Math.min(1.25, Math.max(0.7, cm * rm));
  }

  /* profile fields used: pos g|f|c, hIn inches, ppg, rpg, apg, cls 1..4,
     recW, recL, starter bool, honors 0 none|1 all-league|2 all-county|3 all-state,
     contact 0 none|1 camps only|2 personal D2/D3 contact|3 D1 calls/visits,
     circuit 0 local|1 national indie|2 shoe circuit */
  function athleteTier(p) {
    if (!p || !p.pos || !p.hIn || p.ppg == null || p.ppg === '') return null;
    var adj = prodIndex(p.pos, p.ppg, p.rpg, p.apg) * compFactor(p.cls, p.recW, p.recL);
    // class-year projection: a 2028 kid's stats are sophomore stats, and sophomores
    // grow. Read the trajectory, not the snapshot. Seniors are what they are.
    if (String(p.year) === '2028') adj *= 1.2;
    var honors = +p.honors || 0, contact = +p.contact || 0, circuit = +p.circuit || 0;
    var tier = 1;
    for (var L = 5; L >= 2; L--) {
      var need = BAR[L] + (NORM[L][p.pos] - p.hIn) * INCH_TRADE;
      if (adj >= Math.max(4, need) * MARGIN) { tier = L; break; }
    }
    // the top two levels need outside evidence: nobody is a D1 recruit in a vacuum,
    // and nobody is HIGH-major without the market already saying so (shoe circuit or D1 contact)
    // (validated vs real signees: all-state + national circuit at a big school reads
    // high-major; all-county alone does not read D1, and D2/D3 coach contact is
    // evidence of D2/D3 interest, not D1)
    if (tier >= 5 && !(circuit >= 2 || (honors >= 3 && (circuit >= 1 || contact >= 3) && (+p.cls || 3) >= 3))) tier = 4;
    if (tier >= 4 && !(contact >= 3 || circuit >= 1 || honors >= 3)) tier = 3;
    // bench role caps the read unless the frame is undeniable
    if (p.starter === false && !(p.hIn - NORM[3][p.pos] >= 2)) tier = Math.min(tier, 3);
    // real coach contact bumps up, never down; one level max, and it can't
    // carry a kid to high-major by itself (that needs circuit evidence too)
    if (contact >= 3 && tier >= 2) {
      var b = Math.min(circuit >= 2 ? 5 : 4, tier + 1);
      if (b > tier) tier = b;
    } else if (contact === 2 && tier === 1) tier = 2;
    // "monster" = the once-a-year profile a blue blood would actually look at:
    // top tier AND roughly 28-and-12 caliber production AND circuit-verified
    var monster = tier === 5 && adj >= 40 && circuit >= 2;
    return { tier: tier, adj: Math.round(adj * 10) / 10, monster: monster };
  }

  // Programs that recruit from national top-150 rankings. Our users are the
  // under-recruited: these NEVER get recommended unless the profile is monstrous.
  // Exact DB names to avoid substring traps (e.g. "Kentucky" vs "Western Kentucky").
  var BLUE = {};
  ['Duke University', 'University of Kansas', 'University of Kentucky',
    'University of North Carolina at Chapel Hill', 'UCLA', 'University of Connecticut',
    'Villanova University', 'Gonzaga University', 'Michigan State University',
    'University of Arizona', 'University of Houston', 'Purdue University',
    'University of Louisville', 'Indiana University Bloomington', 'University of Alabama',
    'Auburn University', 'University of Tennessee', 'University of Florida',
    'Baylor University', 'University of Michigan', 'Ohio State University',
    'University of Texas at Austin', 'University of Arkansas', 'Iowa State University',
    'Creighton University', 'Syracuse University', 'Marquette University',
    "St. John's University"].forEach(function (n) { BLUE[n] = true; });
  function isBlue(name) { return !!BLUE[name]; }

  var POWER = /(^|\b)(ACC|SEC|Big Ten|Big 12|Big East|Atlantic Coast)(\b|$)/i;
  var TOP_D3 = /(NESCAC|New England Small College|UAA|University Athletic)/i;
  function schoolLevel(d) {
    if (d.division === 'NCAA D1') return POWER.test(d.conference || '') ? 5 : 4;
    if (d.division === 'NCAA D2') return 3;
    var ps = d.programScore || 0;
    if (ps >= 55 || /powerhouse|champion|final four|perennial|title/i.test(d.program || '')) return 3;
    if (TOP_D3.test(d.conference || '')) return ps >= 30 ? 3 : 2;
    if (ps >= 30) return 2;
    return 1;
  }

  // silent re-rank. positive when the kid is at level; gentle above; never a visible negative.
  function fitAdjust(kidTier, lvl) {
    var dlt = kidTier - lvl;
    if (dlt >= 3) return { pts: -5, chip: false };      // way undermatched: nudge stronger hoops up
    if (dlt >= 0) return { pts: 7, chip: true };        // at or above their level
    if (dlt === -1) return { pts: 2, chip: false };     // benefit of the doubt
    if (dlt === -2) return { pts: -7, chip: false };    // silent
    return { pts: -14, chip: false };                   // silent
  }

  // state classification ladders (label, strength 1..4). Generic set for states not listed.
  var GENERIC = [['Largest classification in my state', 4], ['Mid-size classification', 3], ['Small-school classification', 2], ['Private / independent league', 3]];
  var STATE_CLASSES = {
    CA: [['CIF Open Division', 4], ['CIF Division I', 4], ['CIF Division II', 3], ['CIF Division III', 3], ['CIF Division IV', 2], ['CIF Division V', 2]],
    TX: [['UIL 6A', 4], ['UIL 5A', 3], ['UIL 4A', 3], ['UIL 3A', 2], ['UIL 2A / 1A', 1], ['TAPPS / private', 3]],
    FL: [['Class 7A', 4], ['Class 6A / 5A', 3], ['Class 4A / 3A', 2], ['Class 2A / 1A / Rural', 1], ['Private / independent', 3]],
    NY: [['Class AA', 4], ['Class A', 3], ['Class B', 2], ['Class C / D', 1], ['CHSAA / private', 4]],
    IL: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A', 2], ['Class 1A', 1], ['Private / independent', 3]],
    PA: [['Class 6A', 4], ['Class 5A / 4A', 3], ['Class 3A / 2A', 2], ['Class 1A', 1], ['Private / independent', 3]],
    OH: [['Division I', 4], ['Division II', 3], ['Division III', 2], ['Division IV', 1], ['Private / independent', 3]],
    GA: [['Class 6A / 5A', 4], ['Class 4A / 3A', 3], ['Class 2A / A', 2], ['Private / independent', 3]],
    NJ: [['Group 4', 4], ['Group 3', 3], ['Group 2', 2], ['Group 1', 1], ['Non-Public A', 4], ['Non-Public B', 3]],
    MD: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A', 2], ['Class 1A', 1], ['MIAA A', 4], ['MIAA B / C or private', 3]],
    VA: [['Class 6', 4], ['Class 5 / 4', 3], ['Class 3 / 2', 2], ['Class 1', 1], ['VISAA / private', 3]],
    MA: [['Division 1', 4], ['Division 2', 3], ['Division 3', 3], ['Division 4', 2], ['Division 5', 1], ['NEPSAC AA prep', 4], ['NEPSAC A / B prep', 3]],
    NC: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A', 2], ['Class 1A', 1], ['NCISAA / private', 3]],
    IN: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A', 2], ['Class 1A', 1], ['Private / independent', 3]],
    WA: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A', 2], ['Class 1A / B', 1], ['Private / independent', 3]],
    CT: [['Division I / LL', 4], ['Division II-III', 3], ['Division IV-V', 2], ['NEPSAC prep', 4], ['Private / independent', 3]],
    AZ: [['6A', 4], ['5A / 4A', 3], ['3A / 2A', 2], ['1A', 1], ['Private / independent', 3]],
    CO: [['6A / 5A', 4], ['4A', 3], ['3A / 2A', 2], ['1A', 1], ['Private / independent', 3]],
    TN: [['Class 4A', 4], ['Class 3A', 3], ['Class 2A / 1A', 2], ['DII private', 3]],
    MI: [['Division 1', 4], ['Division 2', 3], ['Division 3', 2], ['Division 4', 1], ['Private / independent', 3]]
  };
  var STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
  function classOptions(state) { return STATE_CLASSES[state] || GENERIC; }

  var ATH = { athleteTier: athleteTier, schoolLevel: schoolLevel, fitAdjust: fitAdjust, isBlue: isBlue, prodIndex: prodIndex, compFactor: compFactor, classOptions: classOptions, STATES: STATES, NORM: NORM };
  if (typeof module !== 'undefined' && module.exports) module.exports = ATH;
  else root.ATH = ATH;
})(typeof window !== 'undefined' ? window : this);
