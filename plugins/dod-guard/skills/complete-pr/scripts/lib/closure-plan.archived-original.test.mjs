import assert from "node:assert/strict";
import test from "node:test";
import { classifyQueue } from "../../../../lib/queue-classifier.mjs";
import { planClosures } from "./closure-plan.mjs";
import { item } from "./harness/closure-entries.mjs";
import { holdOf } from "./harness/closure-reads.mjs";
import { splitSnapshot } from "./harness/closure-split.mjs";

const SPLIT = 777;
const DELIVERED = 840;
const UNDELIVERED = 841;

// Open #777 was split into #840 and #841.
function splitOf({ delivered, archived }) {
  return splitSnapshot({ split: SPLIT, replacements: [DELIVERED, UNDELIVERED], delivered, archived });
}

// The snapshot without the original's own records, as the build leaves an archived one out.
function withoutOriginal(snapshot) {
  snapshot.items = snapshot.items.filter(({ content }) => content.number !== SPLIT);
  snapshot.issues = snapshot.issues.filter(({ number }) => number !== SPLIT);
  return snapshot;
}

test("a closed, archived original is not held, with its replacements archived or listed", () => {
  for (const archived of [[DELIVERED, UNDELIVERED], []]) {
    const snapshot = withoutOriginal(splitOf({ delivered: [DELIVERED], archived }));
    snapshot.archivedClosedOriginals = [SPLIT];
    const plan = planClosures(snapshot);
    assert.deepEqual(plan.closes, []);
    assert.equal(holdOf(plan, SPLIT), undefined);
  }
});

test("an original with no record that is not named as closed and archived stays held", () => {
  const plan = planClosures(withoutOriginal(splitOf({ delivered: [DELIVERED], archived: [UNDELIVERED] })));
  assert.deepEqual(holdOf(plan, SPLIT).reasons, [`issue #${SPLIT} readback missing`]);
});

test("select-next holds the original that only an archived replacement names, as the plan does", () => {
  const snapshot = splitOf({ delivered: [], archived: [DELIVERED, UNDELIVERED] });
  snapshot.items = [item(SPLIT, "Todo")];
  const { groups } = classifyQueue(snapshot, { today: "2026-12-21" });
  const { decision } = groups.find(({ rootIssueNumber }) => rootIssueNumber === SPLIT);
  assert.equal(decision.eligible, false);
  assert.deepEqual(decision.reasons, [
    `issue #${SPLIT} is superseded by #${DELIVERED}`,
    `issue #${SPLIT} is superseded by #${UNDELIVERED}`,
  ]);
});
