#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import process from "node:process";
import { parseArgs } from "../../../lib/args.mjs";
import { readJsonFile, readTextFile } from "../../../lib/read-text.mjs";
import { answers, batches, pending } from "./lib/batch-commands.mjs";
import { candidates, pbiInputs, violations } from "./lib/candidate-commands.mjs";
import { validArgs } from "./lib/command-args.mjs";
import { briefs, statuses } from "./lib/judge-commands.mjs";
import { checkPlan } from "./lib/plan-check.mjs";
import { existingReview, postedFindings } from "./lib/posted-review.mjs";
import { requireFreshAnswers } from "./lib/review-batches.mjs";
import { reviewCoverage, verifyReviewCoverage } from "./lib/review-coverage.mjs";
import { buildReview } from "./lib/review-findings.mjs";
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

// A thread with no diff line is posted as its own whole-file comment, so a build that has one and no file to
// hold it refuses before it writes anything, instead of dropping it.
function requireFilesOut(args, fileComments) {
  if (fileComments.length > 0 && !args["files-out"]) {
    throw new Error(
      `${fileComments.length} finding(s) need a whole-file comment, because the diff shows no line to hold a thread. ` +
        "Nothing was posted; rerun build with --files-out=<file-comments.json>.",
    );
  }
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
  build: (args) => {
    requireFreshAnswers(readJsonFile(args.answers), readJsonFile(args.plan), args.head);
    const review = buildReview({
      headSha: args.head,
      scan: readJsonFile(args.scan),
      diff: readTextFile(args.diff),
      results: readJsonFile(args.results),
      plan: readJsonFile(args.plan),
      merge: readJsonFile(args.merge),
      ...pbiInputs(args),
    });
    requireFilesOut(args, review.fileComments);
    writeFileSync(args.out, JSON.stringify(review.payload));
    if (args["files-out"]) {
      writeFileSync(args["files-out"], JSON.stringify(review.fileComments));
    }
    return {
      recommendation: review.recommendation,
      counts: review.counts,
      inline: review.payload.comments.length,
      wholeFile: review.fileComments.length,
      bodyLength: review.payload.body.length,
      payload: args.out,
    };
  },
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
