// The pull-request-side rows of ordinary-proof.mjs, which refuse before the issue is read: another head, a closed
// pull request, and no closing issue or several. The proof counts closing issues the way the merge helper does,
// from the body and every commit message, each issue of its own repository once. The fake gh runner answers
// issue 61 and pull request 62.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HEAD, ISSUE } from "./lib/harness/closure-legacy-fake-gh.mjs";
import { ordinaryFixture } from "./lib/ordinary.test-support.mjs";
import { runCli } from "./ordinary-proof.mjs";

const ARGS = ["--repository=o/r", "--pull=62", `--head-sha=${HEAD}`];
const OTHER_HEAD = "c".repeat(HEAD.length);
const WAYS_OUT = "Split it so each issue gets its own pull request.";

function prove(fx) {
  const chunks = [];
  const stdout = { write: (text) => chunks.push(text) };
  const stderr = { write: () => undefined };
  const status = runCli(ARGS, { runner: fx.runner, stdout, stderr });
  return { status, json: JSON.parse(chunks.join("")) };
}

function fixtureWith({ body = "", commits = [] } = {}) {
  const fx = ordinaryFixture();
  fx.state.pull.body = `${fx.state.pull.body}${body}`;
  fx.state.commits = commits.map((message) => ({ commit: { message } }));
  return fx;
}

test("a commit message that closes a second issue refuses the pull request before the merge", () => {
  const fx = fixtureWith({ commits: ["Fix the proof\n\nFixes #63"] });
  const result = prove(fx);
  assert.equal(result.status, 1);
  assert.equal(result.json.reasons.length, 1, JSON.stringify(result.json));
  assert.ok(result.json.reasons[0].includes("closes #61 and #63 in o/r"), result.json.reasons[0]);
  assert.ok(result.json.reasons[0].includes(WAYS_OUT), result.json.reasons[0]);
  assert.ok(!fx.state.calls.some((args) => args.includes("repos/o/r/issues/61")));
});

test("a body that closes exactly two issues is refused and names both", () => {
  const result = prove(fixtureWith({ body: "Closes #63\n" }));
  assert.equal(result.status, 1);
  assert.equal(result.json.reasons.length, 1, JSON.stringify(result.json));
  assert.ok(result.json.reasons[0].includes("closes #61 and #63 in o/r"), result.json.reasons[0]);
});

test("the same issue closed in the body and again in a commit counts once and verifies", () => {
  const result = prove(fixtureWith({ body: "Closes #61\n", commits: ["Fixes #61", "Resolves o/r#61"] }));
  assert.equal(result.status, 0, JSON.stringify(result.json));
  assert.equal(result.json.outcome, "ordinary");
});

test("an issue of another repository does not count toward the limit", () => {
  const result = prove(fixtureWith({ body: "Closes other/repo#63\n", commits: ["Fixes other/repo#64"] }));
  assert.equal(result.status, 0, JSON.stringify(result.json));
  assert.equal(result.json.outcome, "ordinary");
  assert.equal(result.json.issue, ISSUE);
});

test("a pull request at another head, closed, or closing no issue is refused before the issue is read", () => {
  const cases = [
    [(state) => Object.assign(state.pull.head, { sha: OTHER_HEAD }), `head is ${OTHER_HEAD}, not ${HEAD}`],
    [(state) => Object.assign(state.pull, { state: "closed" }), "is not open"],
    [(state) => Object.assign(state.pull, { body: "No keyword here." }), "body closes 0 issues in o/r"],
  ];
  for (const [change, reason] of cases) {
    const fx = ordinaryFixture();
    change(fx.state);
    const result = prove(fx);
    assert.equal(result.status, 1);
    assert.ok(
      result.json.reasons.some((text) => text.includes(reason)),
      JSON.stringify(result.json),
    );
    assert.ok(!fx.state.calls.some((args) => args.includes("repos/o/r/issues/61")));
  }
});

test("a body that closes three issues is refused with one reason that names them and gives both ways out", () => {
  const fx = ordinaryFixture();
  fx.state.pull.body = `${fx.state.pull.body}\nCloses #63\nCloses #64\n`;
  const result = prove(fx);
  assert.equal(result.status, 1);
  assert.equal(result.json.outcome, "refused");
  assert.equal(result.json.reasons.length, 1, JSON.stringify(result.json));
  const [reason] = result.json.reasons;
  assert.ok(reason.includes("closes #61, #63 and #64 in o/r"), reason);
  assert.ok(reason.includes("may close only one issue"), reason);
  assert.ok(reason.includes("Split it so each issue gets its own pull request"), reason);
  assert.ok(reason.includes("keep the closing line of one issue and close the others by hand after the merge"), reason);
  assert.ok(!fx.state.calls.some((args) => args.includes("repos/o/r/issues/61")));
});

test("a pull request that closes no issue is refused with one reason", () => {
  const fx = ordinaryFixture();
  fx.state.pull.body = "No keyword here.";
  const result = prove(fx);
  assert.equal(result.status, 1);
  assert.deepEqual(result.json.reasons, ["pull request #62 body closes 0 issues in o/r; the proof needs exactly one"]);
});
