// The closure plan and select-next read one snapshot and must agree on which issues may be worked:
// an issue the plan holds or closes is never one select-next starts or resumes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { supersedesBody } from "../../complete-pr/scripts/lib/harness/closure-bodies.mjs";
import { issue, item } from "./select-next.test-support.mjs";
import { recordedDelivery } from "./select-next-delivery.test-support.mjs";
import { withSnapshotFile } from "./snapshot-file.test-support.mjs";

const CLOSURE = fileURLToPath(new URL("../../complete-pr/scripts/closure.mjs", import.meta.url));
const SELECT_NEXT = fileURLToPath(new URL("./select-next.mjs", import.meta.url));

// The verified delivery #831 supersedes #830. Root #900 has no completion record and supersedes
// #901 and #920, and #910 carries a supersedes record that cannot be read. The input is never
// annotated, so both commands read the completion records themselves.
function fixture() {
  const input = recordedDelivery();
  input.issues.find(({ number }) => number === 831).body = supersedesBody([830]);
  const added = [
    [830, "Todo"],
    [900, "Backlog"],
    [901, "Todo"],
    [920, "In Progress"],
    [910, "Todo"],
  ];
  for (const [number, status] of added) {
    input.items.push(item(number, status));
    input.issues.push(issue(number));
  }
  input.issues.find(({ number }) => number === 900).body = supersedesBody([901, 920]);
  input.issues.find(({ number }) => number === 910).body = supersedesBody(["#911"]);
  return input;
}

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function both(input) {
  return withSnapshotFile("agreement-", input, (file) => ({
    plan: run(CLOSURE, ["plan", `--snapshot=${file}`]),
    next: run(SELECT_NEXT, [`--snapshot=${file}`]),
  }));
}

const held = (plan, n) => plan.holds.find((hold) => hold.issue === n);
const group = (next, n) => next.groups.find((found) => found.rootIssueNumber === n);

test("AC-1: an issue a root supersedes is held by both commands", async () => {
  const { plan, next } = await both(fixture());
  for (const n of [901, 920]) {
    assert.deepEqual(held(plan, n).reasons, ["root #900 unverified: completion evidence missing"]);
    assert.deepEqual(group(next, n), {
      rootIssueNumber: n,
      kind: "hold",
      reasons: [`issue #${n} is superseded by #900`],
    });
  }
});

test("AC-2: an unreadable supersedes record", async () => {
  const { plan, next } = await both(fixture());
  assert.deepEqual(held(plan, 910).reasons, ['supersedes record has malformed entry "#911"']);
  const unreadable = group(next, 910);
  assert.equal(unreadable.kind, "needs-refinement");
  assert.ok(
    unreadable.reasons.includes('issue #910 supersedes record has malformed entry "#911"'),
    unreadable.reasons.join("; "),
  );
});

test("AC-3: a never-annotated delivery", async () => {
  const { plan, next } = await both(fixture());
  assert.equal(plan.deliveries.find((delivery) => delivery.root === 831).status, "verified");
  assert.ok(
    plan.closes.some(
      ({ issue: n, rule, roots }) =>
        n === 830 && rule === "replaced-original" && roots.length === 1 && roots[0].root === 831,
    ),
    JSON.stringify(plan.closes),
  );
  assert.deepEqual(group(next, 831), { rootIssueNumber: 831, kind: "complete", reasons: [] });
  assert.deepEqual(group(next, 830), {
    rootIssueNumber: 830,
    kind: "hold",
    reasons: ["issue #830 is superseded by #831"],
  });
});
