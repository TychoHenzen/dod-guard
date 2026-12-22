#!/usr/bin/env node
// Pull-request gate: only findings the pull request introduces can block it.
// The files it changes are scanned at the merge base and at HEAD; a medium/high
// finding that exists only at HEAD blocks, and the pull request must also
// remove a few findings that were already there (a quota), so quality improves
// without one pull request fixing everything. The whole checkout is scanned at
// the merge base and at HEAD. Both scans take their settings from the merge
// base's tree: its .quality-guard.json (excludePaths, registeredAttributes) and
// its line-width configs (Biome, .editorconfig, ruff). A pull request cannot
// exclude its own findings or widen the line that judges its own code. The one
// setting also read at HEAD is packageLayers, and only for packages the merge
// base does not place, so a pull request can add a package and place it.
// Usage: node quality-pr-gate.mjs --base=<ref> [--exclude=<fragment>]...
//          [--block-on=low|medium|high] [--rule-block-on=<rule>:<severity>]...
//          [--fix-medium-high=<n>] [--fix-low=<n>]
//          [--report=<file>] [--comment=<file>] [--report-link=<url>]
import process from "node:process";
import { fileURLToPath } from "node:url";

import { parseArgs } from "./lib/pr-gate-args.mjs";
import { classifyChanges } from "./lib/pr-gate-compare.mjs";
import { evaluateGate } from "./lib/pr-gate-evaluate.mjs";
import {
  reportToConsole,
  summarize,
  writeOutputs,
} from "./lib/pr-gate-output.mjs";
import {
  changedFiles,
  scanViolations,
  withMergeBase,
} from "./lib/pr-gate-scan.mjs";

function judge({ options, cwd, files, base }, { out, err }) {
  const settings = {
    excludes: options.excludes,
    settingsRoot: base.dir,
    layersRoot: cwd,
  };
  const head = scanViolations(cwd, settings);
  if (head.fileCount === 0) {
    err.write(
      "quality-pr-gate: the scan covered no files. Check excludePaths in " +
        ".quality-guard.json and that the checkout holds source files.\n",
    );
    return 2;
  }
  const classified = classifyChanges({
    files,
    head: head.violations,
    base: base.violations,
    excludes: base.excludes,
  });
  const gate = evaluateGate(classified, options);
  writeOutputs(options, summarize({ gate, classified, files, base }));
  reportToConsole(gate, classified, err, out);
  return gate.passed ? 0 : 1;
}

function runGate(options, cwd, io) {
  const files = changedFiles(options.base, cwd);
  if (files.length === 0) {
    io.out.write("quality-pr-gate: no changed files\n");
    return 0;
  }
  return withMergeBase(options, cwd, (base) =>
    judge({ options, cwd, files, base }, io),
  );
}

function main(
  argv,
  { cwd = process.cwd(), out = process.stdout, err = process.stderr } = {},
) {
  const options = parseArgs(argv);
  if (options.error) {
    err.write(`quality-pr-gate: ${options.error}\n`);
    return 2;
  }
  try {
    return runGate(options, cwd, { out, err });
  } catch (error) {
    err.write(
      "quality-pr-gate: " +
        `${error instanceof Error ? error.message : String(error)}\n`,
    );
    return 2;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
