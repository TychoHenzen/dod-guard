import assert from "node:assert/strict";
import test from "node:test";
import { requireNoUnresolvedThreads } from "./merge-gates.mjs";
import { readReviewCoverage, requireReviewCoverage } from "./review-coverage.mjs";

const HEAD = "f15c17c76284daab8892d35d6b48565e493d3a77";
const review = {
  id: 1,
  commit_id: HEAD,
  body:
    `<!-- dod-guard:review-pr head=${HEAD} recommendation=REQUEST_CHANGES -->\n` +
    "<!-- dod-guard:review-pr all-findings=2 -->\nFindings: 0 BLOCKER, 1 MAJOR, 1 MINOR. Threads to fix: 2.",
};
const response = (data) => ({ status: 0, stdout: JSON.stringify(data), stderr: "" });
const comment = (id) => ({
  id,
  pull_request_review_id: 1,
  body: `**MINOR** finding\n<!-- dod-guard:review-pr finding=${id} head=${HEAD} -->\nGH-${id}`,
});

test("the real REST reader checks paginated original comments, not only unresolved threads", () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    return response(args.at(-1).includes("/reviews?") ? [[review]] : [[comment(1)], [comment(2)]]);
  };
  assert.equal(readReviewCoverage("owner/repo", 1, run).state, "complete");
  assert.ok(calls.every((args) => args.includes("--paginate") && args.includes("--slurp")));
  assert.equal(
    readReviewCoverage("owner/repo", 1, (args) =>
      response(args.at(-1).includes("/reviews?") ? [[review]] : [[comment(1)]]),
    ).state,
    "blocked",
  );
  assert.throws(() => readReviewCoverage("owner/repo", 1, () => response([])), /complete paginated arrays/);
});

test("missing original findings block ready or merge even if every visible thread resolved", async () => {
  const client = {
    getUnresolvedReviewThreads: () => [],
    getReviewCoverage: () => ({ state: "blocked", reason: "one original finding missing" }),
  };
  await assert.rejects(requireNoUnresolvedThreads(client, 1), { code: "incomplete-review-findings" });
  client.getReviewCoverage = () => ({ state: "complete" });
  await requireNoUnresolvedThreads(client, 1);
});

test("guarded squash rejects legacy review coverage without complete finding-thread proof", async () => {
  const client = { getReviewCoverage: () => ({ state: "legacy" }) };

  await assert.rejects(requireReviewCoverage(client, 1, true), {
    code: "incomplete-review-findings",
    message: "Squash requires verified coverage for every original review finding.",
  });

  client.getReviewCoverage = () => ({ state: "complete" });
  await requireReviewCoverage(client, 1, true);
});
