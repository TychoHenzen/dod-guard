// The closure.mjs subcommands. Each takes the parsed arguments and an optional
// gh runner, and answers the JSON to print or false for a usage error.
import { rmSync } from "node:fs";
import { readHandoffMatrix } from "../../../../lib/handoff-matrix.mjs";
import { readJsonFile, readTextFile } from "../../../../lib/read-text.mjs";
import { REPOSITORY_NAME } from "../../../../lib/repository-identity.mjs";
import { applyClosures } from "./closure-apply.mjs";
import { recordCompletion } from "./closure-completion.mjs";
import { annotateSnapshot } from "./closure-delivery.mjs";
import { recordLegacy, recordOrdinary } from "./closure-legacy-command.mjs";
import { childList, given, snapshotOptions } from "./closure-options.mjs";
import { planClosures } from "./closure-plan.mjs";
import { buildClosureSnapshot, writeClosureSnapshot } from "./closure-snapshot.mjs";
import { runGh } from "./gh-runner.mjs";
import { snapshotRunner } from "./snapshot-conditional.mjs";

const RECORD_FILE_OPTIONS = ["repository", "result", "handoff-file"];

function readMatrixRows(path) {
  const read = readHandoffMatrix(readTextFile(path));
  if (read.error) throw new Error(read.error);
  return read.rows;
}

function plan(args) {
  const options = snapshotOptions(args);
  return options && planClosures(readJsonFile(args.snapshot), options);
}

function apply(args, runner = runGh) {
  const options = snapshotOptions(args);
  return options && applyClosures(readJsonFile(args.snapshot), { runner, ...options });
}

function annotate(args) {
  if (!given(args.snapshot)) return false;
  const annotated = annotateSnapshot(readJsonFile(args.snapshot));
  if (args.output === undefined) return annotated;
  if (!given(args.output)) return false;
  rmSync(args.output, { force: true });
  writeClosureSnapshot(args.output, annotated);
  return { output: args.output, repository: annotated.repository, items: annotated.items.length };
}

// The snapshot reads pass the exit codes they can read, such as the 1 of an HTTP 404; apply and
// record pass none, so any non-zero exit throws. The snapshot's own reads are conditional
// (snapshot-conditional.mjs), and the summary says what GitHub charged for them. A runner the caller
// passes is used as it is. The command's own runner first confirms the pages the last snapshot of the
// repository read, several at a time, and saves the pages this one read once the snapshot is written.
function requestsOf(runner) {
  if (!runner.requests) {
    return {};
  }
  return { requests: { ...runner.requests } };
}

// A snapshot that fails part way still made reads, and a caller that counts GitHub's rate-limit use needs
// them. The failure line prints the error's state, so the counts go there, in the shape the summary uses.
function withReads(error, runner) {
  if (error instanceof Error && runner.requests) {
    error.state = { ...error.state, ...requestsOf(runner) };
  }
  return error;
}

function buildAndWrite(args, runner) {
  const built = buildClosureSnapshot({ repository: args.repository, runner });
  writeClosureSnapshot(args.output, built);
  runner.remember?.();
  return {
    output: args.output,
    repository: built.repository,
    projectNumber: built.project.number,
    items: built.items.length,
    issues: built.issues.length,
    pullRequests: built.pullRequests.length,
    unlinkedPullRequests: built.unlinkedPullRequests.length,
    ...requestsOf(runner),
  };
}

function snapshot(args, passed) {
  if (!(given(args.output) && REPOSITORY_NAME.test(args.repository ?? ""))) {
    return false;
  }
  // A failed build must never leave an earlier snapshot for plan or apply to read, so the old file goes first.
  rmSync(args.output, { force: true });
  const runner = passed ?? snapshotRunner({ repository: args.repository });
  try {
    return buildAndWrite(args, runner);
  } catch (error) {
    throw withReads(error, runner);
  }
}

function record(args, runner = runGh) {
  const children = childList(args.children);
  const usable =
    args.matrix === undefined && children !== false && RECORD_FILE_OPTIONS.every((name) => given(args[name]));
  if (!usable) return false;
  return recordCompletion({
    repository: args.repository,
    result: readJsonFile(args.result),
    matrix: readMatrixRows(args["handoff-file"]),
    children,
    runner,
  });
}

const COMMANDS = {
  plan,
  apply,
  annotate,
  snapshot,
  record,
  "record-legacy": recordLegacy,
  "record-ordinary": recordOrdinary,
};

export { COMMANDS };
