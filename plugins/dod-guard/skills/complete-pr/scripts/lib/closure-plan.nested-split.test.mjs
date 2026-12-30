import assert from "node:assert/strict";
import test from "node:test";
import { applyClosures } from "./closure-apply.mjs";
import { planClosures } from "./closure-plan.mjs";
import { renderClosureEvidence } from "./closure-records.mjs";
import { supersedesBody } from "./harness/closure-bodies.mjs";
import { completionComment, issue, item, pull } from "./harness/closure-entries.mjs";
import { mutating } from "./harness/closure-fake-calls.mjs";
import { fakeGitHub } from "./harness/closure-fake-github.mjs";
import { itemOf, setField } from "./harness/closure-project-fields.mjs";
import { splitSnapshot } from "./harness/closure-split-states.mjs";

const OUTER = 900;
const INNER = 777;
const closeFor = (plan) => plan.closes.find(({ issue }) => issue === OUTER);
const holdFor = (plan) => plan.holds.find(({ issue }) => issue === OUTER);
const issueOf = (snapshot, number) => snapshot.issues.find((entry) => entry.number === number);

function nestedSnapshot({ closedOuter = false } = {}) {
  const snapshot = splitSnapshot();
  Object.assign(issueOf(snapshot, INNER), {
    body: supersedesBody([OUTER]),
    state: "closed",
    state_reason: "completed",
    comments: [
      {
        id: 7001,
        body: renderClosureEvidence({
          issue: INNER,
          stateReason: "completed",
          evidence: [
            "Superseded by #840, delivered by pull request #901.",
            "Superseded by #841, delivered by pull request #902.",
          ],
        }),
      },
    ],
  });
  setField(itemOf(snapshot, INNER), "Status", { name: "Done" });
  snapshot.items.push(item(OUTER, closedOuter ? "Done" : "Backlog"), item(818, "Done", { linked: [819] }));
  const outer = issue(OUTER, { state: closedOuter ? "closed" : "open" });
  if (closedOuter) outer.state_reason = "not_planned";
  snapshot.issues.push(
    outer,
    issue(818, { state: "closed", body: supersedesBody([OUTER]), comments: [completionComment(818)] }),
  );
  snapshot.pullRequests.push(pull(818));
  return snapshot;
}

test("open original closes using real leaf deliveries through a completed nested split", () => {
  const plan = planClosures(nestedSnapshot());
  const close = closeFor(plan);
  assert.ok(close, JSON.stringify(holdFor(plan)));
  assert.deepEqual(
    close.roots.map(({ root }) => root).sort((a, b) => a - b),
    [818, 840, 841],
  );
  assert.match(close.comment, /#777/);
  assert.match(close.comment, /pull request #901/);
  assert.match(close.comment, /pull request #902/);
  assert.equal(holdFor(plan), undefined);
});

test("already closed outer epic is not falsely reported once all nested leaves verify", () => {
  const plan = planClosures(nestedSnapshot({ closedOuter: true }));
  assert.equal(
    plan.reports.find(({ issue }) => issue === OUTER),
    undefined,
  );
});

test("missing nested leaf evidence holds the original with the leaf named", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, 841).comments = [];
  const plan = planClosures(snapshot);
  assert.equal(closeFor(plan), undefined);
  assert.match(holdFor(plan).reasons.join("; "), /#841.*completion evidence missing/);
});

test("a nested root without its guarded closure marker cannot be treated as delivered", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, INNER).comments = [];
  const plan = planClosures(snapshot);
  assert.equal(closeFor(plan), undefined);
  assert.match(holdFor(plan).reasons.join("; "), /#777.*closure evidence/);
});

test("a cyclic replacement graph is held, not followed indefinitely", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, OUTER).body = supersedesBody([INNER]);
  issueOf(snapshot, INNER).comments[0].body += "\n- Superseded by #900, for this cyclic fixture.";
  const plan = planClosures(snapshot);
  assert.equal(closeFor(plan), undefined);
  assert.match(holdFor(plan).reasons.join("; "), /cycle/);
});

test("apply rechecks a reopened intermediate and does not close the original", () => {
  const snapshot = nestedSnapshot();
  const github = fakeGitHub(snapshot);
  github.state.issues.get(INNER).state = "open";
  assert.throws(() => applyClosures(snapshot, { runner: github.runner }), /#777.*no longer verifies/);
  assert.deepEqual(github.calls.filter(mutating), []);
});

test("one leaf named by both the inner and outer split is read and reported only once", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, 840).body = supersedesBody([INNER, OUTER]);
  const close = closeFor(planClosures(snapshot));
  assert.deepEqual(
    close.roots.map(({ root }) => root).sort((a, b) => a - b),
    [818, 840, 841],
  );
  assert.equal((close.comment.match(/pull request #901/g) ?? []).length, 1);
  const direct = close.comment.split("\n").find((line) => line.startsWith("- Direct replacements:"));
  assert.deepEqual(
    [...direct.matchAll(/#(\d+)/g)].map(([, n]) => Number(n)).sort((a, b) => a - b),
    [777, 818, 840],
  );
});

test("a changed nested split membership cannot reuse historical closure evidence", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, 841).body = supersedesBody([OUTER]);
  const plan = planClosures(snapshot);
  assert.equal(closeFor(plan), undefined);
  assert.match(holdFor(plan).reasons.join("; "), /closure evidence does not name its current replacements/);
});

test("an intermediate that is not Project Done is not delivered", () => {
  const snapshot = nestedSnapshot();
  setField(itemOf(snapshot, INNER), "Status", { name: "Backlog" });
  const plan = planClosures(snapshot);
  assert.equal(closeFor(plan), undefined);
  assert.match(holdFor(plan).reasons.join("; "), /Project item is not Done/);
});

test("apply closes only after the nested issue and each real leaf verify", () => {
  const snapshot = nestedSnapshot();
  const github = fakeGitHub(snapshot);
  assert.deepEqual(applyClosures(snapshot, { runner: github.runner }).applied, [OUTER]);
  assert.equal(github.state.issues.get(OUTER).state, "closed");
  assert.equal(github.state.statuses.get(`PVTI_${OUTER}`), "Done");
});

for (const [name, mutate] of [
  ["changed project state", (github) => github.state.statuses.set(`PVTI_${INNER}`, "Backlog")],
  [
    "changed closure comment",
    (github) => {
      github.state.issues.get(INNER).comments[0].body += "\nchanged";
    },
  ],
  [
    "reopened leaf",
    (github) => {
      github.state.issues.get(841).state = "open";
    },
  ],
  [
    "changed supersedes relationship",
    (github) => {
      github.state.issues.get(841).body = supersedesBody([OUTER]);
    },
  ],
]) {
  test(`apply refuses ${name} before any write`, () => {
    const snapshot = nestedSnapshot();
    const github = fakeGitHub(snapshot);
    mutate(github);
    assert.throws(() => applyClosures(snapshot, { runner: github.runner }), /#777.*no longer verifies/);
    assert.deepEqual(github.calls.filter(mutating), []);
  });
}

test("a second closure marker on the intermediate refuses an ambiguous proof", () => {
  const snapshot = nestedSnapshot();
  issueOf(snapshot, INNER).comments.push({ ...issueOf(snapshot, INNER).comments[0], id: 7002 });
  assert.match(holdFor(planClosures(snapshot)).reasons.join("; "), /exactly one closure evidence record/);
});

test("apply refuses a leaf whose completion record now claims failing checks", () => {
  const snapshot = nestedSnapshot();
  const github = fakeGitHub(snapshot);
  github.state.issues.get(841).comments[0].body = github.state.issues
    .get(841)
    .comments[0].body.replace('"pass"', '"fail"');
  assert.throws(() => applyClosures(snapshot, { runner: github.runner }), /root #841 no longer verifies/);
  assert.deepEqual(github.calls.filter(mutating), []);
});

test("a further split can use the generated direct-replacements record without a fabricated PR", () => {
  const snapshot = nestedSnapshot();
  const outerClose = closeFor(planClosures(snapshot));
  Object.assign(issueOf(snapshot, OUTER), {
    state: "closed",
    state_reason: "completed",
    body: supersedesBody([901]),
    comments: [{ id: 7100, body: outerClose.comment }],
  });
  setField(itemOf(snapshot, OUTER), "Status", { name: "Done" });
  snapshot.items.push(item(901, "Backlog"));
  snapshot.issues.push(issue(901));
  const top = planClosures(snapshot).closes.find(({ issue }) => issue === 901);
  assert.deepEqual(
    top.roots.map(({ root }) => root).sort((a, b) => a - b),
    [818, 840, 841],
  );
  assert.deepEqual(
    top.splits.map(({ root }) => root).sort((a, b) => a - b),
    [777, 900],
  );
});
