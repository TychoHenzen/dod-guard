import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("review-findings.mjs", import.meta.url));
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", shell: false });

function withDir(body) {
  const dir = mkdtempSync(join(tmpdir(), "review-label-"));
  try {
    return body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("label writes one edit per comment that lacks its id and reports the count", () => {
  withDir((dir) => {
    const comments = join(dir, "comments.json");
    const out = join(dir, "edits.json");
    const page = [
      { id: 41, pull_request_review_id: 7, body: "**MAJOR** a" },
      { id: 42, pull_request_review_id: 7, body: "**BLOCKER** b\n\nGH-42" },
    ];
    writeFileSync(comments, JSON.stringify([page]));
    const result = run(["label", "--review-id=7", `--comments=${comments}`, `--out=${out}`]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { edits: 1, out });
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), [{ id: 41, body: "**MAJOR** a\n\nGH-41" }]);
  });
});

test("label without --out prints usage and exits 3", () => {
  const result = run(["label", "--review-id=7", "--comments=comments.json"]);
  assert.equal(result.status, 3);
  assert.match(result.stderr, /review-findings\.mjs label/);
});

const HEAD = "f522da2baaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

test("label with --head also labels the whole-file comment posted for that head, and report lists it", () => {
  withDir((dir) => {
    const comments = join(dir, "comments.json");
    const out = join(dir, "edits.json");
    const wholeFile = `**MAJOR** a\n\n<!-- dod-guard:review-pr file-thread head=${HEAD} -->`;
    const other =
      "**MAJOR** b\n\n<!-- dod-guard:review-pr file-thread head=0000000000000000000000000000000000000000 -->";
    const page = [
      { id: 51, pull_request_review_id: 99, path: "docs/new.md", body: wholeFile },
      { id: 52, pull_request_review_id: 98, path: "docs/new.md", body: other },
    ];
    writeFileSync(comments, JSON.stringify([page]));
    const labelled = run(["label", "--review-id=7", `--comments=${comments}`, `--out=${out}`, `--head=${HEAD}`]);
    assert.equal(labelled.status, 0, labelled.stderr);
    assert.deepEqual(
      JSON.parse(readFileSync(out, "utf8")).map(({ id }) => id),
      [51],
    );
    const report = run(["report", "--review-id=7", `--comments=${comments}`, `--head=${HEAD}`]);
    assert.deepEqual(
      JSON.parse(report.stdout).map(({ id, file, line }) => [id, file, line]),
      [["GH-51", "docs/new.md", null]],
    );
  });
});

test("label with a --head that is not a full SHA prints usage and exits 3", () => {
  const result = run(["label", "--review-id=7", "--comments=c.json", "--out=e.json", "--head=abc"]);
  assert.equal(result.status, 3);
});
