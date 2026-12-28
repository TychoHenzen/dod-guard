import assert from "node:assert/strict";
import test from "node:test";
import { startTriage } from "./conflict-triage.mjs";
import { BRANCH, commit, originHead, sh, stopOf, textScenario, writeFiles } from "./conflict-triage.test-support.mjs";
import { commitMerge } from "./conflict-triage-commit.mjs";
import { TriageStop } from "./conflict-triage-git.mjs";
import { abortOwnMerge } from "./conflict-triage-own-merge.mjs";
import { pushMerge } from "./conflict-triage-push.mjs";

async function asyncStopOf(action) {
  try {
    await action();
  } catch (error) {
    assert.ok(error instanceof TriageStop, error.message);
    return error;
  }
  assert.fail("expected a TriageStop");
}

function resolveCombined(scenario) {
  writeFiles(scenario.work, { "src/value.txt": "branch\nmaster\n", "test/value.test.js": "expect(3);\n" });
  sh(scenario.work, ["add", "src/value.txt", "test/value.test.js"]);
}

test("pushes nothing when the base moves during the run", async () => {
  const scenario = textScenario();
  try {
    const started = startTriage(scenario.git, scenario.input);
    resolveCombined(scenario);
    commitMerge(scenario.git, { ...started, message: "merge" });
    const moved = { ...scenario.pullRequest, baseSha: "e".repeat(40) };
    const stop = await asyncStopOf(() =>
      pushMerge(scenario.git, { ...started, branch: BRANCH, readPullRequest: () => moved }),
    );
    assert.equal(stop.code, "base_moved");
    assert.equal(stop.details.expected, scenario.baseSha);
    assert.equal(originHead(scenario), scenario.trustedHead);
    const headMoved = { ...scenario.pullRequest, headSha: scenario.baseSha };
    const headStop = await asyncStopOf(() =>
      pushMerge(scenario.git, { ...started, branch: BRANCH, readPullRequest: () => headMoved }),
    );
    assert.equal(headStop.code, "head_moved");
  } finally {
    scenario.cleanup();
  }
});

test("stops without retrying when the remote refuses a non-fast-forward push", async () => {
  const scenario = textScenario();
  try {
    const started = startTriage(scenario.git, scenario.input);
    resolveCombined(scenario);
    commitMerge(scenario.git, { ...started, message: "merge" });
    const raceTree = `${scenario.trustedHead}^{tree}`;
    const race = sh(scenario.work, ["commit-tree", raceTree, "-p", scenario.trustedHead, "-m", "race"]);
    sh(scenario.work, ["push", "-q", "origin", `${race}:refs/heads/${BRANCH}`]);
    const pushes = [];
    const recording = (args, codes) => {
      if (args[0] === "push") {
        pushes.push(args);
      }
      return scenario.git(args, codes);
    };
    const stop = await asyncStopOf(() =>
      pushMerge(recording, { ...started, branch: BRANCH, readPullRequest: () => scenario.pullRequest }),
    );
    assert.equal(stop.code, "push_rejected");
    assert.equal(pushes.length, 1);
    assert.equal(originHead(scenario), race);
  } finally {
    scenario.cleanup();
  }
});

// Starts a triage, resolves it, and records the merge commit, so a test can
// drive only the push.
function committedScenario() {
  const scenario = textScenario();
  const started = startTriage(scenario.git, scenario.input);
  resolveCombined(scenario);
  const mergeSha = commitMerge(scenario.git, { ...started, message: "merge" });
  return { mergeSha, scenario, started };
}

// Wraps the real runner so chosen git calls fail the way a dropped connection
// does: "fail" fails before git runs, "fail-after" fails after it ran.
function flakyRunner(scenario, plans) {
  const pushes = [];
  const runner = (args, codes) => {
    if (args[0] === "push") {
      pushes.push(args);
    }
    const plan = plans[args[0]]?.shift();
    if (plan === "fail") {
      throw new Error("fatal: unable to access origin: Could not resolve host");
    }
    const result = scenario.git(args, codes);
    if (plan === "fail-after") {
      throw new Error("fatal: the remote end hung up unexpectedly");
    }
    return result;
  };
  return { pushes, runner };
}

test("reads back an uncertain push and retries it once", async () => {
  const cases = [
    { expectedPushes: 2, name: "retry succeeds", plans: { push: ["fail"] } },
    { expectedPushes: 1, name: "push landed before the error", plans: { push: ["fail-after"] } },
    { expectedPushes: 2, name: "ls-remote fails, retry succeeds", plans: { "ls-remote": ["fail"], push: ["fail"] } },
  ];
  for (const { expectedPushes, name, plans } of cases) {
    const { mergeSha, scenario, started } = committedScenario();
    try {
      const { pushes, runner } = flakyRunner(scenario, plans);
      const pushed = await pushMerge(runner, {
        ...started,
        branch: BRANCH,
        readPullRequest: () => scenario.pullRequest,
      });
      assert.equal(pushed.remoteHead, mergeSha, name);
      assert.equal(pushes.length, expectedPushes, name);
      assert.equal(originHead(scenario), mergeSha, name);
    } finally {
      scenario.cleanup();
    }
  }
});

test("stops with both SHAs when an uncertain push fails twice or the readback is unknown", async () => {
  const failing = committedScenario();
  try {
    const { pushes, runner } = flakyRunner(failing.scenario, {
      "ls-remote": ["fail", "fail"],
      push: ["fail", "fail"],
    });
    const stop = await asyncStopOf(() =>
      pushMerge(runner, { ...failing.started, branch: BRANCH, readPullRequest: () => failing.scenario.pullRequest }),
    );
    assert.equal(stop.code, "push_failed");
    assert.equal(stop.details.expected, failing.mergeSha);
    assert.equal(stop.details.observed, "unknown");
    assert.equal(pushes.length, 2);
    assert.equal(originHead(failing.scenario), failing.scenario.trustedHead);
  } finally {
    failing.scenario.cleanup();
  }
  const unread = committedScenario();
  try {
    const { runner } = flakyRunner(unread.scenario, { "ls-remote": ["fail"] });
    const stop = await asyncStopOf(() =>
      pushMerge(runner, { ...unread.started, branch: BRANCH, readPullRequest: () => unread.scenario.pullRequest }),
    );
    assert.equal(stop.code, "readback_mismatch");
    assert.deepEqual([stop.details.expected, stop.details.observed], [unread.mergeSha, "unknown"]);
  } finally {
    unread.scenario.cleanup();
  }
});

test("a rerun after a post-commit stop names the pending merge, and push can resume it", async () => {
  const { mergeSha, scenario, started } = committedScenario();
  try {
    const moved = { ...scenario.pullRequest, baseSha: "e".repeat(40) };
    const pushStop = await asyncStopOf(() =>
      pushMerge(scenario.git, { ...started, branch: BRANCH, readPullRequest: () => moved }),
    );
    assert.equal(pushStop.code, "base_moved");
    const stop = stopOf(() => startTriage(scenario.git, scenario.input));
    assert.equal(stop.code, "own_merge_pending");
    assert.equal(stop.details.mergeSha, mergeSha);
    assert.deepEqual(stop.details.parents, [scenario.trustedHead, scenario.baseSha]);
    assert.equal(stop.details.recordedBase, scenario.baseSha);
    assert.ok(stop.details.decisionNeeded.includes(`git reset --keep ${scenario.trustedHead}`));
    assert.equal(originHead(scenario), scenario.trustedHead);
    const resumed = await pushMerge(scenario.git, {
      branch: BRANCH,
      readPullRequest: () => scenario.pullRequest,
      recordedBase: stop.details.recordedBase,
      trustedHead: scenario.trustedHead,
    });
    assert.equal(resumed.remoteHead, mergeSha);
    assert.equal(originHead(scenario), mergeSha);
  } finally {
    scenario.cleanup();
  }
});

test("refuses a commit whose parents are not the trusted head and the recorded base", async () => {
  const scenario = textScenario();
  try {
    const started = startTriage(scenario.git, scenario.input);
    abortOwnMerge(scenario.git, started.recordedBase);
    commit(scenario.work, { "src/value.txt": "branch\nmaster\n" }, "not a merge");
    const stop = await asyncStopOf(() =>
      pushMerge(scenario.git, { ...started, branch: BRANCH, readPullRequest: () => scenario.pullRequest }),
    );
    assert.equal(stop.code, "provenance_mismatch");
    assert.equal(originHead(scenario), scenario.trustedHead);
  } finally {
    scenario.cleanup();
  }
});
