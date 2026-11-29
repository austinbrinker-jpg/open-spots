const test = require("node:test");
const assert = require("node:assert");
const { sameCoach, diffSchool, planSchool } = require("../src/coach-sweep.js");

const school = { id: 1, name: "Test University" };
const db = [
  { id: 1, n: "John Smith", t: "Head Coach", e: "jsmith@test.edu" },
  { id: 2, n: "Bob Lee", t: "Assistant Coach", e: "" },
  { id: 3, n: "Tim Ray", t: "Assistant Coach" },
];

test("matches nicknames by last name and first initial", () => {
  assert.ok(sameCoach("Mike Jones", "Michael Jones"));
  assert.ok(!sameCoach("Mike Jones", "Tom Jones"));
});

test("head coach change: archives old head coach only when a new one is found", () => {
  const page = [
    { n: "Mike Jones", t: "Head Coach", e: "mjones@test.edu" },
    { n: "Bob Lee", t: "Associate Head Coach", e: "blee@test.edu" },
    { n: "Sam Fox", t: "Director of Basketball Operations" },
  ];
  const ops = planSchool(school, db, diffSchool(db, page));
  assert.deepStrictEqual(ops.archive.sort(), [1, 3]);
  assert.deepStrictEqual(ops.headCoachChanges, ["Test University: John Smith -> Mike Jones"]);
  assert.deepStrictEqual(ops.updateEmail, [{ id: 2, email: "blee@test.edu" }]);
});

test("archives nobody when the page shows no head coach", () => {
  // Head coach missing usually means the parser missed part of the page.
  const page = [
    { n: "Bob Lee", t: "Assistant Coach" },
    { n: "Sam Fox", t: "Video Coordinator" },
    { n: "Dana Wu", t: "Assistant Coach" },
  ];
  const ops = planSchool(school, db, diffSchool(db, page));
  assert.deepStrictEqual(ops.archive, []);
  assert.deepStrictEqual(ops.insert.map((i) => i.coach_name).sort(), ["Dana Wu", "Sam Fox"]);
});

test("does not archive anyone when the page barely parsed", () => {
  const page = [{ n: "Bob Lee", t: "Assistant Coach" }];
  const ops = planSchool(school, db, diffSchool(db, page));
  assert.deepStrictEqual(ops.archive, []);
});

test("skips non-coaching staff and bad names", () => {
  const page = [
    { n: "John Smith", t: "Head Coach" },
    { n: "Bob Lee", t: "Assistant Coach" },
    { n: "Tim Ray", t: "Assistant Coach" },
    { n: "Al Gym", t: "Strength and Conditioning Coach" },
    { n: "BASKETBALL STAFF", t: "Coach" },
    { n: "Coach Dana Wu", t: "Assistant Coach", e: "dwu@test.edu" },
  ];
  const ops = planSchool(school, db, diffSchool(db, page));
  assert.deepStrictEqual(ops.insert.map((i) => i.coach_name), ["Dana Wu"]);
});

test("never guesses an email", () => {
  const page = [
    { n: "John Smith", t: "Head Coach" },
    { n: "Bob Lee", t: "Assistant Coach" },
    { n: "Tim Ray", t: "Assistant Coach" },
    { n: "Dana Wu", t: "Assistant Coach", e: "not-an-email" },
  ];
  const ops = planSchool(school, db, diffSchool(db, page));
  assert.strictEqual(ops.insert[0].email, null);
});
