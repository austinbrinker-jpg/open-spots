/**
 * coach-sweep.js
 *
 * The decision layer of the coach sweep. A page parser (not included here)
 * turns each school's staff page into a list of { n: name, t: title, e: email }.
 * This file compares that list with what the database already has for the
 * school, then decides which changes are safe to apply.
 *
 * Design rules:
 *   - Never delete. Departed coaches are archived, so any mistake can be undone.
 *   - Only mark coaches as gone when the parse is trustworthy: at least 3 staff
 *     found, at least half the staff we expected, and a head coach present.
 *   - A head coach is only archived when a different head coach was found.
 *   - Only coaching roles are added; strength staff, trainers, student
 *     managers, media and similar titles are ignored.
 */

// ---------- name matching ----------

const last = (n) => (n || "").trim().split(/\s+/).pop().toLowerCase();
const first = (n) => (n || "").trim().split(/\s+/)[0].toLowerCase();

// Same last name and same first initial (or one side has no first name).
// Catches "Mike" vs "Michael"; does not catch "Drew" vs "Andrew".
const sameCoach = (a, b) =>
  last(a) === last(b) && (first(a)[0] === first(b)[0] || !first(a) || !first(b));

// ---------- step 1: diff one school ----------

/**
 * @param {Array<{id,n,t,e}>} dbCoaches  rows already in the database
 * @param {Array<{n,t,e}>}    pageCoaches staff parsed from the school's site
 * @returns {{found, stale, added, emailFixes, nopage}}
 */
function diffSchool(dbCoaches, pageCoaches) {
  const P = pageCoaches.filter((p) => p.n);
  const stale = P.length
    ? dbCoaches.filter((c) => !P.some((p) => sameCoach(p.n, c.n)))
    : [];
  const added = P.filter((p) => !dbCoaches.some((c) => sameCoach(p.n, c.n)));
  const emailFixes = [];
  for (const p of P) {
    if (!p.e) continue;
    const m = dbCoaches.filter((c) => sameCoach(p.n, c.n));
    if (m.length && !m.some((c) => (c.e || "").toLowerCase() === p.e.toLowerCase()))
      emailFixes.push({ n: p.n, e: p.e, ids: m.map((c) => c.id) });
  }
  return { found: P.length, stale, added, emailFixes, nopage: !P.length };
}

// ---------- step 2: decide what is safe to apply ----------

const ROLE =
  /coach|operations|graduate|video|recruit|player (development|personnel)|general manager|scouting|coaching chair/i;
const NOT_COACHING =
  /strength|performance|trainer|character|mental|student|chaplain|faculty|academic|nutrition|physician|equipment|media|sports information|marketing|ticket|compliance|athletic director|sport oversight|manager$|president/i;
const NOT_A_NAME =
  /\b(guide|media|staff|roster|schedule|basketball|coach|coaches|university|college|news|directory|athletics|team|stats|tickets|contact|email|phone|office|bio|camp|camps|alumni|season|sports|questionnaire)\b/i;
const EMAIL = /^[\w.+-]+@[\w-]+\.[\w.-]+$/;

const isHeadCoach = (t) =>
  /head (men'?s )?(basketball )?coach|coaching chair/i.test(t || "") &&
  !/assoc|assist|special|to the|former|emeritus/i.test(t || "");
const stripHonorific = (n) =>
  n.replace(/^(Dr|Capt|Coach|Mr|Rev|Fr)\.?\s+/i, "").replace(/\s+/g, " ").trim();
const looksLikeName = (n) =>
  n.split(/\s+/).length >= 2 &&
  n !== n.toUpperCase() &&
  !/\d/.test(n) &&
  n.length < 40 &&
  !NOT_A_NAME.test(n);

/**
 * Turns one school's diff into database operations.
 * @returns {{archive: number[], insert: object[], updateEmail: object[], headCoachChanges: string[]}}
 */
function planSchool(school, dbCoaches, diff) {
  const ops = { archive: [], insert: [], updateEmail: [], headCoachChanges: [] };
  if (diff.nopage) return ops;

  const added = diff.added
    .map((p) => ({ ...p, n: stripHonorific(p.n) }))
    .filter((p) => looksLikeName(p.n));
  const staleIds = new Set(diff.stale.map((s) => s.id));
  const kept = dbCoaches.filter((c) => !staleIds.has(c.id));
  const newHeads = added.filter((p) => isHeadCoach(p.t));
  const keptHeads = kept.filter((c) => isHeadCoach(c.t));

  // Trust gate: only archive when the page clearly parsed.
  const trustworthy =
    diff.found >= 3 &&
    diff.found >= Math.ceil(0.5 * dbCoaches.length) &&
    (newHeads.length || keptHeads.length);

  if (trustworthy) {
    for (const s of diff.stale) {
      if (NOT_COACHING.test(s.t || "")) continue;
      if (isHeadCoach(s.t)) {
        const replacement =
          newHeads.find((p) => last(p.n) !== last(s.n)) ||
          keptHeads.find((c) => last(c.n) !== last(s.n));
        if (!replacement) continue; // never leave a school without a head coach
        ops.headCoachChanges.push(`${school.name}: ${s.n} -> ${replacement.n}`);
      }
      ops.archive.push(s.id);
    }
  }

  const seen = new Set(kept.map((c) => (c.n || "").toLowerCase()));
  for (const p of added) {
    if (!ROLE.test(p.t) || NOT_COACHING.test(p.t)) continue;
    const key = p.n.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ops.insert.push({
      school_id: school.id,
      school_name: school.name,
      coach_name: p.n,
      title: p.t.slice(0, 80),
      email: EMAIL.test(p.e || "") ? p.e.toLowerCase() : null, // never guessed
      source: "school site",
    });
  }

  for (const u of diff.emailFixes) {
    if (!EMAIL.test(u.e || "")) continue;
    for (const id of u.ids)
      if (!ops.archive.includes(id)) ops.updateEmail.push({ id, email: u.e.toLowerCase() });
  }
  return ops;
}

if (typeof module !== "undefined") module.exports = { sameCoach, diffSchool, planSchool };
