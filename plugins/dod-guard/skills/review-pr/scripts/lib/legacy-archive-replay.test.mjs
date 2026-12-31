import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rebuildLegacyOriginal } from "./legacy-original-build.mjs";
import { legacyPlanContract } from "./legacy-reconciliation-evidence.mjs";
import { noteMatches, noteSeverity, rootSeverity } from "./legacy-reconciliation-notes.mjs";
import { planLegacyReconciliation } from "./legacy-reconciliation-plan.mjs";

const fixtures = [
  new URL("../fixtures/legacy-replays/odd-assembly-94.json", import.meta.url),
  new URL("../fixtures/legacy-replays/archon-home-367.json", import.meta.url),
].map((path) => JSON.parse(readFileSync(path, "utf8")));

function severityCounts(findings) {
  const counts = { blocker: 0, major: 0, minor: 0 };
  for (const finding of findings) {
    counts[finding.severity.toLowerCase()] += 1;
  }
  return counts;
}

for (const fixture of fixtures) {
  test(`replays ${fixture.name} archived original findings and omitted notes`, () => {
    const rebuilt = rebuildLegacyOriginal(fixture.input);
    assert.equal(rebuilt.commit_id, fixture.headSha);
    assert.equal(rebuilt.comments.length, fixture.expected);
    assert.deepEqual(severityCounts(rebuilt.comments), {
      blocker: fixture.severities.BLOCKER,
      major: fixture.severities.MAJOR,
      minor: fixture.severities.MINOR,
    });

    const contract = legacyPlanContract(fixture.review, {
      head: fixture.headSha,
      expected: fixture.expected,
      threaded: fixture.threaded,
      severities: fixture.severities,
    });
    assert.ok(contract);
    assert.equal(contract.notes.length, fixture.expected - fixture.threaded);
    const threadedSeverities = severityCounts(
      fixture.oldPayload.comments.map((comment) => ({ severity: rootSeverity(comment.body).toLowerCase() })),
    );
    assert.deepEqual(severityCounts(contract.notes.map((note) => ({ severity: noteSeverity(note) }))), {
      blocker: 0,
      major: fixture.severities.MAJOR - threadedSeverities.major,
      minor: fixture.severities.MINOR - threadedSeverities.minor,
    });
    for (const note of contract.notes) {
      assert.equal(rebuilt.comments.filter((finding) => noteMatches(note, finding)).length, 1, note);
    }

    const plan = planLegacyReconciliation(contract, {
      review: fixture.review,
      roots: fixture.roots,
      oldPayload: fixture.oldPayload,
      allPayload: rebuilt,
    });
    assert.equal(plan.state, "planned");
    assert.equal(plan.posts.length, fixture.expected - fixture.threaded);
    assert.deepEqual(
      severityCounts(plan.posts.map((post) => ({ severity: rootSeverity(post.body).toLowerCase() }))),
      severityCounts(contract.notes.map((note) => ({ severity: noteSeverity(note) }))),
    );
  });
}
