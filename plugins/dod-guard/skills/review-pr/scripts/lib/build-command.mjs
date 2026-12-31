import { writeFileSync } from "node:fs";
import { readJsonFile, readTextFile } from "../../../../lib/read-text.mjs";
import { pbiInputs } from "./candidate-commands.mjs";
import { requireFreshAnswers } from "./review-batches.mjs";
import { buildReview } from "./review-findings.mjs";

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

export function loadBuildInput(args) {
  requireFreshAnswers(readJsonFile(args.answers), readJsonFile(args.plan), args.head);
  return {
    headSha: args.head,
    scan: readJsonFile(args.scan),
    diff: readTextFile(args.diff),
    results: readJsonFile(args.results),
    plan: readJsonFile(args.plan),
    merge: readJsonFile(args.merge),
    ...pbiInputs(args),
  };
}

export function build(args) {
  const review = buildReview(loadBuildInput(args));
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
}
