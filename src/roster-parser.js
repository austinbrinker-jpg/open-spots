/**
 * roster-parser.js
 *
 * Reads a college men's basketball roster page in the browser and returns a
 * count of players by class year (fr/so/jr/sr/gr) and position (g/f/c).
 *
 * Runs inside the page (document is the live roster page). Tries readers in
 * order and stops at the first that finds players:
 *   0.  Sidearm sites: driven by the .sidearm-roster-player-academic-year cell,
 *       walking up to the player card to find position and name.
 *   0b. WMT sites: .roster-card-item cards with a labelled "Class" field.
 *   1.  Layout-agnostic: find every leaf element whose text is a class year,
 *       climb to the smallest container holding only that player, and read the
 *       position and name inside it. Handles tables and most custom card sites.
 *   3.  Line scan of the page text as a last resort.
 * Players are de-duplicated by normalized name ("Last, First" and suffixes).
 *
 * Returns "ID|{json}" so results from many sites can be queued and ingested
 * in one place: { t: total, c: counts, how: reader used, season, named, np }
 * where np = players whose position was missing and defaulted to guard.
 */
const parseRoster = (ID) => {
  const POS =
    /^(G|F|C|PG|SG|SF|PF|W|G\/F|F\/G|F\/C|C\/F|G-F|F-C|Guard|Forward|Center|Wing|Guard\/Forward|Forward\/Guard|Forward\/Center|Center\/Forward|Point Guard|Shooting Guard|Small Forward|Power Forward|Combo Guard)\.?$/i;
  const CLS =
    /^(R-?|RS-?|Redshirt |Red-?shirt )?(Fr|So|Jr|Sr|Gr|Fy|Freshman|Sophomore|Junior|Senior|Graduate|Grad|Grad\.? Student|Graduate Student|5th|6th|Fifth|Sixth|First Year|First-Year|1st Year|1st|2nd|3rd|4th)\.?( Year| Yr\.?)?$/i;
  const cls = (s) => {
    s = s.replace(/^(R-?|RS-?|Redshirt |Red-?shirt )/i, "").toLowerCase();
    if (/^(fr|fy|freshman|first|1st)/.test(s)) return "fr";
    if (/^(so|sophomore|2nd)/.test(s)) return "so";
    if (/^(jr|junior|3rd)/.test(s)) return "jr";
    if (/^(sr|senior|4th)/.test(s)) return "sr";
    return "gr";
  };
  const pos = (s) => {
    s = s.toLowerCase();
    if (/^(c|center)/.test(s)) return "c";
    if (/^(f|sf|pf|forward|w|wing|small|power)/.test(s)) return "f";
    return "g";
  };
  const T = (s) => (s || "").replace(/\s+/g, " ").trim();
  const IT = (e) => (e && (e.innerText || e.textContent)) || "";
  const NM = /^[A-Z][a-zA-Z'’.\-]+ [a-zA-Z'’.\- ]+$/;
  const lead = (re, x) => {
    const w = x.split(" ");
    for (let k = 1; k <= 3 && k <= w.length; k++) {
      const s = w.slice(0, k).join(" ");
      if (re.test(s)) return s;
    }
    return null;
  };
  let players = [],
    how = "";
  // 0. sidearm (year-element driven)
  let np = 0;
  {
    const yrs = [
      ...document.querySelectorAll(".sidearm-roster-player-academic-year"),
    ];
    for (const y of yrs) {
      const c = T(IT(y));
      if (!CLS.test(c)) continue;
      let card = y;
      while (card.parentElement && card.parentElement !== document.body) {
        const par = card.parentElement;
        if (yrs.some((o) => o !== y && par.contains(o))) break;
        card = par;
      }
      const pe = card.querySelector(
        '[class*="sidearm-roster-player-position"]',
      );
      let p = pe ? lead(POS, T(IT(pe))) : null;
      const ne = card.querySelector(
        '.sidearm-roster-player-name,[class*="player-name"]',
      );
      let n = T(IT(ne)).replace(/^\d+\s*/, "");
      if (!n) {
        const cand = [
          card,
          ...card.querySelectorAll("a,th,td,h3,h4,span,div"),
        ].filter((e) => {
          const t = T(IT(e));
          return NM.test(t) && !POS.test(t) && !CLS.test(t) && t.length < 40;
        });
        const pref =
          cand.find((e) => /^(A|H[1-6]|TH)$/.test(e.tagName)) || cand[0];
        n = T(IT(pref || {}));
      }
      if (!p) {
        p = "G";
        np++;
      }
      players.push({ n, p: pos(p), c: cls(c) });
    }
    if (players.length) how = "sidearm";
  }
  // 0b. WMT cards
  if (!players.length) {
    for (const e of document.querySelectorAll(".roster-card-item")) {
      const p = T(IT(e.querySelector(".roster-card-item__position")));
      const n = T(IT(e.querySelector(".roster-card-item__title")));
      const lines = IT(e).split("\n").map(T).filter(Boolean);
      let c = null;
      for (let i = 0; i < lines.length - 1; i++) {
        if (
          /^(class|year|yr\.?|academic year|eligibility|cl\.?)$/i.test(
            lines[i],
          ) &&
          CLS.test(lines[i + 1])
        ) {
          c = lines[i + 1];
          break;
        }
      }
      if (p && c && POS.test(p)) players.push({ n, p: pos(p), c: cls(c) });
    }
    if (players.length) how = "wmt";
  }
  // 1. class-leaf cards (layout-agnostic)
  if (!players.length) {
    const all = [...document.body.querySelectorAll("*")].filter(
      (e) => !/^(SCRIPT|STYLE|NOSCRIPT|SVG|OPTION|SELECT)$/i.test(e.tagName),
    );
    const isLeaf = (e) =>
      [...e.children].every(
        (ch) =>
          ch.tagName === "BR" ||
          (ch.tagName === "SPAN" && ch.children.length === 0),
      );
    const leaves = all.filter((e) => isLeaf(e) && CLS.test(T(IT(e))));
    for (const lf of leaves) {
      let card = lf;
      while (card.parentElement && card.parentElement !== document.body) {
        const par = card.parentElement;
        if (leaves.filter((l) => l !== lf && par.contains(l)).length) break;
        card = par;
      }
      const inner = [card, ...card.querySelectorAll("*")].filter(isLeaf);
      const pl = inner.find((e) => POS.test(T(IT(e))));
      let n = "";
      const cand = inner.filter((e) => {
        const t = T(IT(e));
        return NM.test(t) && !POS.test(t) && !CLS.test(t) && t.length < 40;
      });
      const pref = cand.find(
        (e) =>
          /^(A|H[1-6])$/.test(e.tagName) ||
          /name|title/i.test(e.className || ""),
      );
      n = T(IT(pref || cand[0] || {}));
      if (!pl && !n) continue;
      if (!pl) np++;
      players.push({
        n,
        p: pos(pl ? T(IT(pl)) : "G"),
        c: cls(T(IT(lf))),
        nopos: !pl,
      });
    }
    if (players.length) {
      const withPos = players.filter((x) => !x.nopos).length;
      if (withPos < 0.6 * players.length) {
        players = players.filter((x) => !x.nopos);
        np = 0;
      }
      how = "leaf";
    }
  }
  // 3. line scan
  if (!players.length) {
    const lines = document.body.innerText.split("\n").map(T).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const lc = lead(CLS, lines[i]);
      if (lc) {
        let p = null;
        for (
          let k = Math.max(0, i - 4);
          k < Math.min(lines.length, i + 3);
          k++
        ) {
          if (k !== i) {
            const lp = lead(POS, lines[k]);
            if (lp) {
              p = lp;
              break;
            }
          }
        }
        if (p) {
          let n = "";
          for (let k = Math.max(0, i - 5); k < i; k++) {
            if (
              /^[A-Z][a-zA-Z'’.\-]+ [a-zA-Z'’.\- ]+$/.test(lines[k]) &&
              !POS.test(lines[k]) &&
              !CLS.test(lines[k]) &&
              lines[k].length < 40
            )
              n = lines[k];
          }
          players.push({ n, p: pos(p), c: cls(lc) });
        }
      }
    }
    if (players.length) how = "lines";
  }
  // dedupe by name when names exist
  const seen = new Set();
  players = players.filter((x) => {
    if (!x.n) return true;
    let k = x.n.toLowerCase();
    if (k.includes(","))
      k = k
        .split(",")
        .map((s) => s.trim())
        .reverse()
        .join(" ");
    k = k.replace(/\s+(jr|sr|ii|iii|iv)\.?$/, "").replace(/[^a-z ]/g, "");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const counts = {
    fr: { g: 0, f: 0, c: 0 },
    so: { g: 0, f: 0, c: 0 },
    jr: { g: 0, f: 0, c: 0 },
    sr: { g: 0, f: 0, c: 0 },
    gr: { g: 0, f: 0, c: 0 },
  };
  for (const x of players) counts[x.c][x.p]++;
  const hd = document.title + " " + T(IT(document.querySelector("h1")));
  const SR = /20(2[5-7])[-–](2?0?2[6-8])/;
  const season =
    (hd.match(SR) || document.body.innerText.match(SR) || [])[0] || "";
  const named = players.filter((x) => x.n).length;
  return (
    ID +
    "|" +
    JSON.stringify({ t: players.length, c: counts, how, season, named, np })
  );
};

if (typeof module !== "undefined") module.exports = { parseRoster };
