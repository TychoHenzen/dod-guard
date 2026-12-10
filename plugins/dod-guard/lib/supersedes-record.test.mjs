import assert from "node:assert/strict";
import test from "node:test";
import { indexSnapshot } from "./closure-index.mjs";
import { rootsNaming, supersedesRecords } from "./supersedes-record.mjs";

const REPOSITORY = "TychoHenzen/dod-guard";
const FENCE = "`".repeat(3);

function body(json) {
  return ["## Implementation notes", "", "### supersedes", "", `${FENCE}json`, json, FENCE, ""].join("\n");
}

function index(issues) {
  return indexSnapshot({
    repository: REPOSITORY,
    issues: issues.map(([number, text]) => ({ number, repository: REPOSITORY, body: text })),
  });
}

test("reads each root's record under Implementation notes", () => {
  const outsideNotes = ["## Acceptance criteria", ...body("[778]").split("\n").slice(1)].join("\n");
  const { roots, errors } = supersedesRecords(
    index([
      [840, body("[777]")],
      [841, "## Outcome\n\nNo record.\n"],
      [842, outsideNotes],
    ]),
  );
  assert.deepEqual([...roots], [[840, [777]]]);
  assert.deepEqual(errors, []);
  assert.deepEqual(rootsNaming(roots, 777), [840]);
  assert.deepEqual(rootsNaming(roots, 778), []);
});

// The issue numbers the record texts below spell, and the roots that carry them.
const ORIGINAL = 777;
const SECOND_ORIGINAL = 778;
const OTHER = 12;
const UNREADABLE_ROOT = 900;
const READABLE_ROOT = 840;

test("keeps every number an unreadable record's text spells as an issue it may name", () => {
  const cases = [
    [body("[777,777]"), [ORIGINAL]],
    [body('["#777", 12]'), [ORIGINAL, OTHER]],
    [body("[777,"), [ORIGINAL]],
    [body('"none"'), []],
    [`${body("[777]")}\n${body("[778]").replace("## Implementation notes\n\n", "")}`, [ORIGINAL, SECOND_ORIGINAL]],
  ];
  for (const [text, mentioned] of cases) {
    const { roots, unreadable } = supersedesRecords(index([[UNREADABLE_ROOT, text]]));
    assert.deepEqual([...unreadable], [[UNREADABLE_ROOT, mentioned]]);
    assert.deepEqual(rootsNaming(roots, ORIGINAL), []);
  }
  const readable = supersedesRecords(index([[READABLE_ROOT, body("[777]")]]));
  assert.equal(readable.unreadable.size, 0);
});

test("names each unreadable record with the parser's reason", () => {
  const cases = [
    [body('["#777"]'), 'supersedes record has malformed entry "#777"'],
    [body('["Other/repo#777"]'), "supersedes record names cross-repository issue Other/repo#777"],
    [body("[777,777]"), "supersedes record repeats an issue number"],
    [body("[]"), "supersedes record is not a non-empty array"],
    [body("[777,"), "supersedes record is not valid JSON"],
    [`${body("[777]")}\n${body("[778]").replace("## Implementation notes\n\n", "")}`, "duplicate supersedes record"],
  ];
  for (const [text, reason] of cases) {
    const { roots, errors } = supersedesRecords(index([[900, text]]));
    assert.deepEqual(errors, [{ issue: 900, reasons: [reason] }]);
    assert.equal(roots.size, 0);
  }
});
