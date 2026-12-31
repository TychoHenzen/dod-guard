import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BOTH_LENSES,
  DROPPED,
  documented,
  FILE,
  FIXTURE,
  MERGED_PROBLEM,
  readJson,
  scratch,
  succeeds,
} from "./review-merge-cli.test-support.mjs";

test("R9: the documented violations, candidates, and build lines post both original #909 findings", () => {
  const { values } = scratch();
  const out = (name) => values.get(`<${name}>`);
  const violations = succeeds(documented("violations", values));
  assert.deepEqual(violations, { out: out("violations.json"), violations: 1, files: 1 });
  const candidates = succeeds(documented("candidates", values));
  assert.deepEqual(candidates, { out: out("candidates.json"), judged: 2, scanner: 1 });
  const written = readJson(out("candidates.json"));
  assert.deepEqual(written.scanner, readJson(out("violations.json")));
  const judged = written.judged.map(({ id, reviewer }) => `${id} ${reviewer}`);
  assert.deepEqual(judged, ["J1 review-pr-feature", "J2 review-pr-hygiene"]);
  const built = succeeds(documented("build", values));
  assert.equal(built.recommendation, "REQUEST_CHANGES");
  assert.deepEqual(built.counts, { BLOCKER: 0, MAJOR: 1, MINOR: 1 });
  const { comments } = readJson(out("payload.json"));
  const anchors = comments.map((comment) => `${comment.path}:${comment.line}`);
  assert.deepEqual(anchors, [`${FILE}:90`, `${FILE}:89`]);
  assert.match(comments[0].body, MERGED_PROBLEM);
  assert.match(comments[0].body, /finding=1 head=/u);
  assert.match(comments[0].body, BOTH_LENSES);
  assert.match(comments[1].body, /^\*\*MINOR\*\* quality-guard structural findings/u);
  assert.match(comments[1].body, /duplicate-block/u);
  assert.match(comments[1].body, /finding=2 head=/u);
});

test("R10: the documented build line leaves a dropped scanner finding out of the review", () => {
  const { values } = scratch();
  const dropFile = path.join(FIXTURE, "merge-drop.json");
  succeeds(documented("candidates", values));
  const built = succeeds(documented("build", new Map([...values, ["<merge.json>", dropFile]])));
  assert.equal(built.recommendation, "REQUEST_CHANGES");
  assert.deepEqual(built.counts, { BLOCKER: 0, MAJOR: 1, MINOR: 0 });
  const { body } = readJson(values.get("<payload.json>"));
  assert.equal(built.bodyLength, body.length);
  assert.doesNotMatch(body, DROPPED);
});

test("a stale answers file stops the documented candidates line", () => {
  const { dir, values } = scratch();
  const stale = path.join(dir, "stale-answers.json");
  const fresh = readJson(path.join(FIXTURE, "answers.json"));
  writeFileSync(stale, JSON.stringify({ ...fresh, planHash: "0".repeat(16) }));
  const result = documented("candidates", new Map([...values, ["<answers.json>", stale]]));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Answers file is stale/);
});

// The candidates file is the merge pass's input only; the build regenerates
// the ids, so editing that file cannot move one.
test("R1: build ignores ids edited in the candidates file", () => {
  const { values } = scratch();
  const file = values.get("<candidates.json>");
  const payload = values.get("<payload.json>");
  succeeds(documented("candidates", values));
  const before = succeeds(documented("build", values));
  const untampered = readFileSync(payload, "utf8");
  const written = readJson(file);
  const ids = [...written.judged, ...written.scanner].map(({ id }) => id);
  assert.deepEqual(ids, ["J1", "J2", "S1"]);
  const swapped = new Map([
    ["J1", "J2"],
    ["J2", "J1"],
    ["S1", "S9"],
  ]);
  const tamper = (item) => ({ ...item, id: swapped.get(item.id) });
  const tampered = { judged: written.judged.map(tamper), scanner: written.scanner.map(tamper) };
  writeFileSync(file, JSON.stringify(tampered));
  assert.deepEqual(succeeds(documented("build", values)), before);
  assert.equal(readFileSync(payload, "utf8"), untampered);
  const withIds = documented("build", values, [`--candidates=${file}`]);
  assert.equal(withIds.status, 3, "build must not take a candidates file");
});
