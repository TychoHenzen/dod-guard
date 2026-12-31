import assert from "node:assert/strict";
import test from "node:test";
import { rebuildLegacyOriginal } from "./legacy-original-build.mjs";
import { scannerReview } from "./scanner-review.test-support.mjs";

test("legacy original grouping keeps the old one-file scanner cluster despite new bounded chunking", () => {
  const file = "src/a.js";
  const violations = Array.from({ length: 8 }, (_, index) => ({
    file,
    line: index + 1,
    rule: "function-length",
    severity: index === 0 ? "high" : "medium",
    message: `line ${index + 1} is too long`,
  }));
  const opts = { files: [file], line: 1, violations, rule: (ids) => ({ ids, status: "KEEP" }) };
  const current = scannerReview(opts);
  const original = scannerReview({ ...opts, builder: rebuildLegacyOriginal });
  assert.equal(current.payload.comments.length, 2);
  assert.equal(original.comments.length, 1);
  assert.equal(original.comments[0].severity, "MAJOR");
  assert.equal(original.comments[0].sourceLine, 1);
  assert.match(original.comments[0].body, /First 5 by line/);
  assert.match(original.comments[0].headline, /8 quality-guard findings/);
  assert.equal(original.comments[0].recoveryBody.split("\n").filter((line) => line.startsWith("- `")).length, 8);
});
