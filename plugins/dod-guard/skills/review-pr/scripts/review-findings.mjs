#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { readJsonFile, readTextFile } from "../../../lib/read-text.mjs";
import { answers, batches, pending } from "./lib/batch-commands.mjs";
import { build } from "./lib/build-command.mjs";
import { candidates, pbiInputs, violations } from "./lib/candidate-commands.mjs";
import { validArgs } from "./lib/command-args.mjs";
import { briefs, statuses } from "./lib/judge-commands.mjs";
import { checkPlan } from "./lib/plan-check.mjs";
import { existingReview, postedFindings } from "./lib/posted-review.mjs";
import { reviewCoverage, verifyReviewCoverage } from "./lib/review-coverage.mjs";
import { reviewSlots } from "./lib/review-slots.mjs";
import { scan } from "./lib/scan-command.mjs";
import { parseDiffLines } from "./lib/unified-diff.mjs";
import { USAGE } from "./lib/usage.mjs";
import { visibleIdEdits } from "./lib/visible-ids.mjs";

// `gh api --paginate --slurp` writes an array of pages; a plain read writes one array.
function flatJson(path) {
  return readJsonFile(path).flat();
}

function slotCounts(slots) {
  const count = (kind) => slots.filter((slot) => slot.kind === kind).length;
  return {
    files: count("file"),
    criteria: count("criterion"),
    subIssues: count("sub-issue"),
  };
}

const COMMANDS = {
  scan,
  existing: (args) => existingReview(flatJson(args.reviews)),
  coverage: (args) => verifyReviewCoverage(reviewCoverage(flatJson(args.reviews)), flatJson(args.comments)),
  slots: (args) => {
    const { added: changedLines, deleted: deletedPaths, quiet: quietFiles } = parseDiffLines(readTextFile(args.diff));
    const slots = reviewSlots({ changedLines, deletedPaths, quietFiles, ...pbiInputs(args) });
    writeFileSync(args.out, `${JSON.stringify(slots, null, 2)}\n`);
    return { out: args.out, slots: slots.length, ...slotCounts(slots) };
  },
  batches,
  answers,
  pending,
  statuses,
  briefs,
  violations,
  candidates,
  "check-plan": checkPlan,
  build,
  label: (args) => {
    const edits = visibleIdEdits(Number(args["review-id"]), flatJson(args.comments), args.head);
    writeFileSync(args.out, JSON.stringify(edits));
    return { edits: edits.length, out: args.out };
  },
  report: (args) => postedFindings(Number(args["review-id"]), flatJson(args.comments), args.head),
};

const [command, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);
if (!(validArgs(command, args) && COMMANDS[command])) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(3);
}
// scan is async; awaiting a plain value costs the other commands nothing.
const result = await COMMANDS[command](args);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
