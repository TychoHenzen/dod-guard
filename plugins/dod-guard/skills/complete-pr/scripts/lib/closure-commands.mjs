// The closure.mjs subcommands. Each takes the parsed arguments and an optional
// gh runner, and answers the JSON to print or false for a usage error.
import { rmSync } from "node:fs";
import { readHandoffMatrix } from "../../../../lib/handoff-matrix.mjs";
import { readJsonFile, readTextFile } from "../../../../lib/read-text.mjs";
import { applyClosures } from "./closure-apply.mjs";
import { recordCompletion } from "./closure-completion.mjs";
import { annotateSnapshot } from "./closure-delivery.mjs";
import { recordLegacy, recordOrdinary } from "./closure-legacy-command.mjs";
import { childList, given, snapshotOptions } from "./closure-options.mjs";
import { planClosures } from "./closure-plan.mjs";
import { writeClosureSnapshot } from "./closure-snapshot.mjs";
import { snapshot } from "./closure-snapshot-command.mjs";
import { runGh } from "./gh-runner.mjs";

const RECORD_FILE_OPTIONS = ["repository", "result", "handoff-file"];

function readMatrixRows(path) {
  const read = readHandoffMatrix(readTextFile(path));
  if (read.error) throw new Error(read.error);
  return read.rows;
}

function bodyOnlyOptions(options) {
  if (!options.bodyOnly) return options;
  const bodyOnly = readJsonFile(options.bodyOnly);
  if (bodyOnly?.kind !== "body-only") throw new Error("body-only evidence file is not a body-only object");
  return { ...options, bodyOnly };
}

function plan(args) {
  const options = snapshotOptions(args);
  return options && planClosures(readJsonFile(args.snapshot), bodyOnlyOptions(options));
}

function apply(args, runner = runGh) {
  const options = snapshotOptions(args);
  return options && applyClosures(readJsonFile(args.snapshot), { runner, ...bodyOnlyOptions(options) });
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
