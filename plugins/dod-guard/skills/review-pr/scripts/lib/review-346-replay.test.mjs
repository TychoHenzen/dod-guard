import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildReview } from "./review-findings.mjs";

const fixture = new URL("../fixtures/pr-346/", import.meta.url);
const read = (file) => readFileSync(new URL(file, fixture), "utf8");
const json = (file) => JSON.parse(read(file));
const HEAD = "f15c17c76284daab8892d35d6b48565e493d3a77";

test("the actual archived #346 findings all receive original actionable threads", () => {
  const { payload, recommendation, counts, deferred, fileComments } = buildReview({
    headSha: HEAD,
    scan: json("scan.json"),
    diff: read("unified0.diff"),
    pbi: json("pbi.json"),
    subIssues: [],
    plan: json("plan.json"),
    results: json("results.json"),
    merge: json("merge.json"),
  });
  assert.equal(recommendation, "REQUEST_CHANGES");
  assert.deepEqual(counts, { BLOCKER: 0, MAJOR: 3, MINOR: 7 });
  assert.equal(deferred, 0);
  assert.equal(fileComments.length, 0);
  assert.equal(payload.comments.length, 10);
  const identities = payload.comments.map(({ path, line, side, body }) => ({
    path,
    line,
    side,
    headline: body.split("\n")[0],
  }));
  assert.deepEqual(identities, json("expected.json"));
  assert.match(payload.body, /all-findings=10/);
  assert.doesNotMatch(payload.body, /Minor notes|Deferred findings/);
  const ordinals = payload.comments.map(({ body }) => body.match(/finding=(\d+) head=/u)?.[1]);
  assert.deepEqual(
    ordinals,
    Array.from({ length: 10 }, (_, index) => String(index + 1)),
  );
});
