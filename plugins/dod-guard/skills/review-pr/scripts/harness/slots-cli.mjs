// Runs the slots command on a diff for the slots CLI tests: one acceptance
// criterion, no sub-issues, and the slot list the command wrote.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { run, withDir, write } from "../lib/review-findings-cli.test-support.mjs";
import { pbiJson } from "../lib/review-pr.test-support.mjs";

const ONE_CRITERION = pbiJson({ body: "## Acceptance criteria\n\n- [ ] AC-1 the plans are gone\n" });
const CRITERION = { slot: "criterion:1", kind: "criterion", text: "AC-1 the plans are gone" };

const fileEntry = (path, text = path) => ({ slot: `file:${path}`, kind: "file", text });

function slotsStep(diffLines) {
  return withDir((dir) => {
    const out = join(dir, "slots.json");
    const result = run([
      "slots",
      `--diff=${write(dir, "unified0.diff", `${diffLines.join("\n")}\n`)}`,
      `--pbi=${write(dir, "pbi.json", ONE_CRITERION)}`,
      `--sub-issues=${write(dir, "sub-issues.json", [[]])}`,
      `--out=${out}`,
    ]);
    if (result.status !== 0) {
      throw new Error(`The slots step failed: ${result.stderr}`);
    }
    return { counts: JSON.parse(result.stdout), slots: JSON.parse(readFileSync(out, "utf8")) };
  });
}

export { CRITERION, fileEntry, slotsStep };
