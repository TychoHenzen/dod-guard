#!/usr/bin/env node
// Runs the structured-handoff convergence proof over an issue body.
//
// Usage: node handoff-proof.mjs refinement --body-file=<path> [--children=<path>]
//          [--plans=<path> --root=<dir>] [--pbi-format]
//        node handoff-proof.mjs post-push --body-file=<path> --handoff-file=<path>
//          --head-sha=<sha> [--children=<path>]
//        node handoff-proof.mjs finalization --body-file=<path> --handoff-file=<path>
//          --head-sha=<sha> --protection-file=<path> [--children=<path>]
//
// With --plans, refinement also reports a task of the task list that has no plan in the file and a plan
// heading with words after the task id. Without --plans no plan is missing.
//
// refinement reads the records of a body saved to a local file, plus the
// linked functional-slice children from an optional JSON array file, and runs
// the pre-push proof, including the lens-row rules on the planned acceptance
// matrix. --plans runs the proxy checks of the saved step plan comments over the
// checkout at --root. When --root holds a project.godot, refinement also reports a planned row that
// asks for a window, screenshot, or manual run. It always reports a planned row that only a pull
// request's CI can pass. --pbi-format also checks the body against standards/pbi-format.md. post-push
// reads the same body and the acceptance matrix of the implementation handoff saved to a local file,
// and checks every row and every review lens against the pushed head SHA, so a row or lens bound to
// another head is reported. finalization is the same proof plus the complete-pr gate's own head check;
// complete-pr runs it before it readies or merges. finalization also requires the handoff's
// ## Preflight checkpoint and fails on any required context that is not present or skipped at the
// head. --protection-file is the saved response of the base branch's required_status_checks
// endpoint: finalization also fails, naming each, on a context it lists that has no row and on a
// row for a context it does not list, and on a base branch that lists none. post-push never reads the record.
// No subcommand
// makes a network or GitHub call; fetching the issue and the handoff belongs to
// the caller. Each prints one JSON object
// {outcome, remainder} and exits:
//   0  verified
//   1  actionable remainder
//   2  usage or parse error (a handoff with no readable matrix is a parse error)
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { optionsFrom, switchOption } from "./handoff-proof-cli.mjs";
import { isGodotCheckout, readChildren, readProtection, readText, UsageError } from "./handoff-proof-files.mjs";
import { PROOFS } from "./handoff-proof-runs.mjs";
import { readPlans } from "./step-plan-input.mjs";

const EXIT_CODES = Object.freeze({ verified: 0, "actionable remainder": 1 });

function evaluate(argv) {
  const { subcommand, options } = optionsFrom(argv);
  const pbiFormat = switchOption(options, "pbi-format");
  const body = readText(options["body-file"], "body-file");
  const children = readChildren(options.children);
  let handoff = "";
  if (subcommand !== "refinement") {
    handoff = readText(options["handoff-file"], "handoff-file");
  }
  const protection = subcommand === "finalization" ? readProtection(options["protection-file"]) : undefined;
  const planSet = readPlans(options);
  const godot = isGodotCheckout(options.root);
  return PROOFS[subcommand]({
    body,
    handoff,
    headSha: options["head-sha"],
    children,
    planSet,
    godot,
    pbiFormat,
    protection,
  });
}

function main(argv) {
  let result;
  try {
    result = evaluate(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    result = { outcome: "usage error", remainder: [error.message] };
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return EXIT_CODES[result.outcome] ?? 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
