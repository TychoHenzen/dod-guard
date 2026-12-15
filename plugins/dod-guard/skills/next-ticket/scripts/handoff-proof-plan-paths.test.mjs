import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fixture, PLANS_AFTER_T1, run, withTempFile } from "./testing/handoff-proof-harness.mjs";

// The refinement proof over plans whose File lines name a path that holds a space. The checkout holds one file
// with the word alpha, `my tools/a.mjs`, and the body lists T1, T2 and T3, so only the T1 plan varies.
const CORRECTED = fixture("issue-855-shape-corrected-body.md");
const FENCE = "```";
const VERIFIED = { status: 0, json: { outcome: "verified", remainder: [] } };
const SPELLING =
  "put a path that holds a space in double quotes or backticks, and a note after a plain path in parentheses";

const planT1 = (...lines) => `## Step plan: T1\n\nCommit: fix: plan T1\n\n${lines.join("\n")}\n${PLANS_AFTER_T1}`;
const moveT1 = (...files) => planT1(...files, `${FENCE}bash`, 'git mv "docs/old name.md" docs/new-name.md', FENCE);
const stopped = (...remainder) => ({ status: 1, json: { outcome: "actionable remainder", remainder } });

async function withRoot(use) {
  const root = await mkdtemp(path.join(tmpdir(), "handoff-proof-spaced-"));
  try {
    await mkdir(path.join(root, "my tools"));
    await writeFile(path.join(root, "my tools", "a.mjs"), "alpha\n");
    return await use(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const refine = (text) =>
  withRoot((root) =>
    withTempFile("plans.md", text, (plans) =>
      run("refinement", `--body-file=${CORRECTED}`, `--plans=${plans}`, `--root=${root}`),
    ),
  );

test("E1: a File line with the path in double quotes or backticks verifies a search of the whole checkout", async () => {
  assert.deepEqual(await refine(planT1('File: "my tools/a.mjs"', "Proxy check: alpha in .")), VERIFIED);
  assert.deepEqual(await refine(planT1("File: `my tools/a.mjs`", "Proxy check: alpha in .")), VERIFIED);
});

test("E1: a plan that does not name the file is stopped and told how to spell it", async () => {
  assert.deepEqual(
    await refine(planT1("File: lib/other.mjs", "Proxy check: alpha in .")),
    stopped('step plan T1 proxy check "alpha" in . hits "my tools/a.mjs", which no File line names'),
  );
});

test("E2: a proxy check can search a folder whose name holds a space, in double quotes or backticks", async () => {
  assert.deepEqual(await refine(planT1('File: "my tools/a.mjs"', 'Proxy check: alpha in "my tools"')), VERIFIED);
  assert.deepEqual(await refine(planT1('File: "my tools/a.mjs"', "Proxy check: alpha in `my tools`")), VERIFIED);
});

test("E2: the search of the folder reports a hit that no File line names, and a closing quote that is missing", async () => {
  assert.deepEqual(
    await refine(planT1("File: lib/other.mjs", 'Proxy check: alpha in "my tools"')),
    stopped('step plan T1 proxy check "alpha" in "my tools" hits "my tools/a.mjs", which no File line names'),
  );
  assert.deepEqual(
    await refine(planT1('File: "my tools/a.mjs"', 'Proxy check: alpha in "my tools')),
    stopped('step plan T1 has a malformed proxy check line: Proxy check: alpha in "my tools'),
  );
});

test("E3: a quoted git mv of a path with a space needs a File line for it, and verifies once one is there", async () => {
  assert.deepEqual(
    await refine(moveT1("File: docs/new-name.md")),
    stopped(
      'step plan T1 moves "docs/old name.md" to docs/new-name.md with git mv, but no File line names "docs/old name.md"',
    ),
  );
  assert.deepEqual(await refine(moveT1('File: "docs/old name.md"', "File: docs/new-name.md")), VERIFIED);
});

test("E4: a File line with a space and no quotes is refused, the line is shown, and the spellings are named", async () => {
  assert.deepEqual(
    await refine(planT1("File: docs/old name.md")),
    stopped(`step plan T1 has a File line with text after its path; ${SPELLING}: File: docs/old name.md`),
  );
});

test("E5: a File line whose closing quote is missing is refused and the line is shown", async () => {
  assert.deepEqual(
    await refine(planT1('File: "docs/old name.md')),
    stopped(
      'step plan T1 has a File line whose closing mark is missing; end the path with a double quote: File: "docs/old name.md',
      "step plan T1 has no File line",
    ),
  );
});

test("E1: a quoted path with a leading ./ and a backslash verifies, as does a plain path with a note in parentheses", async () => {
  const lines = ['File: "./my tools\\a.mjs" (created)', "File: lib/b.mjs (new)"];

  assert.deepEqual(await refine(planT1(...lines, "Proxy check: alpha in .")), VERIFIED);
});
