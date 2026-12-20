import assert from "node:assert/strict";
import test from "node:test";
import { requirePlan, slotsByLens } from "./plan-slots.mjs";

const SLOTS = [
  { slot: "file:src/a.mjs", kind: "file", text: "src/a.mjs" },
  {
    slot: "criterion:1",
    kind: "criterion",
    text: "AC-01 <b>bold</b>\nwrapped",
  },
  { slot: "sub-issue:o/r#5", kind: "sub-issue", text: "Child" },
];
const q = (id, lens, extra) => ({
  id,
  lens,
  question: "What holds?",
  files: ["src/a.mjs"],
  risk: "The behavior is missing",
  status: "verified",
  ...extra,
});
const PLAN = () => [
  {
    slot: "file:src/a.mjs",
    questions: [q("F1", "review-pr-feature"), q("D1", "review-pr-design")],
  },
  { slot: "criterion:1", questions: [q("R1", "review-pr-reliability")] },
  {
    slot: "sub-issue:o/r#5",
    excluded: { lens: "review-pr-hygiene", reason: "Same work as criterion:1" },
  },
];

test("a complete plan passes, and repaired and unanswered statuses are accepted too", () => {
  assert.doesNotThrow(() => requirePlan(PLAN(), SLOTS));
  const plan = PLAN();
  plan[0].questions[0].status = "repaired";
  plan[1].questions[0].status = "unanswered";
  assert.doesNotThrow(() => requirePlan(plan, SLOTS));
});

test("a plan that is not an array is refused", () => {
  assert.throws(() => requirePlan({}, SLOTS), /The review plan must be a JSON array/);
});

test("a generated slot missing from the plan is named", () => {
  const plan = PLAN().filter((entry) => entry.slot !== "criterion:1");
  assert.throws(() => requirePlan(plan, SLOTS), /Slots missing from the plan: criterion:1/);
});

test("a plan slot that was not generated is refused", () => {
  const plan = [...PLAN(), { slot: "file:extra.mjs", questions: [q("F9", "review-pr-feature")] }];
  assert.throws(
    () => requirePlan(plan, SLOTS),
    /Plan slot "file:extra\.mjs" was not generated from the diff and the PBI/,
  );
});

test("a slot planned twice is refused", () => {
  const plan = [...PLAN(), { slot: "file:src/a.mjs", questions: [q("F9", "review-pr-feature")] }];
  assert.throws(() => requirePlan(plan, SLOTS), /Plan slot file:src\/a\.mjs appears more than once/);
});

test("a slot with neither questions nor an exclusion is refused", () => {
  const plan = PLAN();
  plan[1] = { slot: "criterion:1" };
  assert.throws(() => requirePlan(plan, SLOTS), /Slot criterion:1 has neither questions nor an exclusion/);
});

test("a slot with an empty questions array is refused", () => {
  const plan = PLAN();
  plan[1] = { slot: "criterion:1", questions: [] };
  assert.throws(() => requirePlan(plan, SLOTS), /Slot criterion:1 needs a non-empty questions array/);
});

test("a slot with both questions and an exclusion is refused", () => {
  const plan = PLAN();
  plan[1] = {
    ...plan[1],
    excluded: { lens: "review-pr-hygiene", reason: "x" },
  };
  assert.throws(() => requirePlan(plan, SLOTS), /Slot criterion:1 has both questions and an exclusion/);
});

const INCOMPLETE_QUESTION = [
  "needs an id, a reviewer lens, a question, a files list,",
  "and a status of verified, repaired, unanswered",
].join(" ");

test("an incomplete question is refused and names its slot", () => {
  const incomplete = [
    { id: " " },
    { lens: "review-pr-style" },
    { question: "" },
    { files: [] },
    { files: [" "] },
    { files: undefined },
    { status: "failed" },
    { status: "excluded" },
  ];
  for (const change of incomplete) {
    const plan = PLAN();
    plan[0].questions[0] = q("F1", "review-pr-feature", change);
    assert.throws(
      () => requirePlan(plan, SLOTS),
      (error) => error.message.includes(`in slot file:src/a.mjs ${INCOMPLETE_QUESTION}`),
    );
  }
  const plan = PLAN();
  plan[0].questions[0] = q(undefined, "review-pr-feature");
  assert.throws(() => requirePlan(plan, SLOTS), {
    message: /^Question null in slot file:src\/a\.mjs/,
  });
});

test("an incomplete exclusion is refused and names its slot", () => {
  const incomplete = [
    { reason: "x" },
    { lens: "review-pr-style", reason: "x" },
    { lens: "review-pr-hygiene" },
    { lens: "review-pr-hygiene", reason: " " },
  ];
  for (const excluded of incomplete) {
    const plan = PLAN();
    plan[2] = { slot: "sub-issue:o/r#5", excluded };
    assert.throws(
      () => requirePlan(plan, SLOTS),
      /The exclusion for slot sub-issue:o\/r#5 needs a reviewer lens and a reason/,
    );
  }
});

test("a question id repeated across slots is refused", () => {
  const plan = PLAN();
  plan[1].questions[0].id = "F1";
  assert.throws(() => requirePlan(plan, SLOTS), /Question F1 appears more than once/);
});

test("a lens with no question or exclusion is refused", () => {
  const plan = PLAN();
  plan[2].excluded.lens = "review-pr-design";
  assert.throws(() => requirePlan(plan, SLOTS), /No question or exclusion for review-pr-hygiene/);
});

test("a slot with three questions is refused and names the limit", () => {
  const plan = PLAN();
  plan[0].questions.push(q("F3", "review-pr-feature"));
  assert.throws(() => requirePlan(plan, SLOTS), /Slot file:src\/a\.mjs has 3 questions; the limit is 2/);
});

test("a slot with two questions is accepted", () => {
  assert.doesNotThrow(() => requirePlan(PLAN(), SLOTS));
});

// A diff that only trims kept files, with one criterion, gives one slot, which
// must carry a question for every lens.
test("a plan with one slot may ask every lens there, and no more", () => {
  const lone = [SLOTS[1]];
  const lenses = ["review-pr-feature", "review-pr-design", "review-pr-reliability", "review-pr-hygiene"];
  const asked = lenses.map((lens, index) => q(`C${index + 1}`, lens));
  assert.doesNotThrow(() => requirePlan([{ slot: "criterion:1", questions: asked }], lone));
  const crowded = [{ slot: "criterion:1", questions: [...asked, q("C5", "review-pr-feature")] }];
  assert.throws(() => requirePlan(crowded, lone), /Slot criterion:1 has 5 questions; the limit is 4/);
});

test("a question of 241 characters is refused and names the limit", () => {
  const plan = PLAN();
  plan[1].questions[0].question = "x".repeat(241);
  assert.throws(() => requirePlan(plan, SLOTS), /is 241 characters; the limit is 240/);
});

test("a question of 240 characters is accepted", () => {
  const plan = PLAN();
  plan[1].questions[0].question = "x".repeat(240);
  assert.doesNotThrow(() => requirePlan(plan, SLOTS));
});

test("slotsByLens assigns an excluded slot to its exclusion's lens and a slot to every lens it asks", () => {
  const byLens = slotsByLens(PLAN());
  assert.deepEqual([...byLens.get("review-pr-feature")], ["file:src/a.mjs"]);
  assert.deepEqual([...byLens.get("review-pr-design")], ["file:src/a.mjs"]);
  assert.deepEqual([...byLens.get("review-pr-reliability")], ["criterion:1"]);
  assert.deepEqual([...byLens.get("review-pr-hygiene")], ["sub-issue:o/r#5"]);
});
