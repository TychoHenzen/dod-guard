import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { documented, REFUSED, readJson, scratch, succeeds } from "./review-merge-cli.test-support.mjs";

function assertBothOriginalFindings(values, payload) {
  const second = succeeds(documented("build", values));
  assert.equal(second.inline, 2);
  assert.deepEqual(
    readJson(payload).comments.map(({ body }) => body.match(/finding=(\d+) head=/u)?.[1]),
    ["1", "2"],
  );
}

test("R7: a refused merge output writes nothing, and the corrected one builds", () => {
  const { dir, values } = scratch();
  const payload = values.get("<payload.json>");
  const refused = path.join(dir, "refused-merge.json");
  const fixture = readJson(values.get("<merge.json>"));
  const groups = [{ members: ["J1"], representative: "J1" }];
  writeFileSync(refused, JSON.stringify({ ...fixture, groups }));
  const first = documented("build", new Map([...values, ["<merge.json>", refused]]));
  assert.notEqual(first.status, 0);
  assert.match(first.stderr, REFUSED);
  assert.throws(() => readFileSync(payload), { code: "ENOENT" });
  assertBothOriginalFindings(values, payload);
});

test("R11: a merge output refused for both arrays is corrected and then builds", () => {
  const { dir, values } = scratch();
  const payload = values.get("<payload.json>");
  const refused = path.join(dir, "both-arrays-merge.json");
  writeFileSync(refused, JSON.stringify({ groups: "x", scanner: "y" }));
  const first = documented("build", new Map([...values, ["<merge.json>", refused]]));
  assert.notEqual(first.status, 0);
  assert.match(first.stderr, /groups is not an array; scanner is not an array/);
  assert.throws(() => readFileSync(payload), { code: "ENOENT" });
  assertBothOriginalFindings(values, payload);
});
