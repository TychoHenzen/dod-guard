#!/usr/bin/env node
// The required-check wait complete-pr and fix-pr-review run at one fixed commit. complete-pr's
// "Wait for required checks" starts it through run-detached.mjs; lib/required-check-wait.mjs holds
// the judgement.
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { REPOSITORY_NAME } from "../../../lib/repository-identity.mjs";
import { FULL_SHA } from "./lib/closure-completion.mjs";
import { positiveInteger } from "./lib/closure-options.mjs";
import { runGh } from "./lib/gh-runner.mjs";
import { waitForRequiredChecks } from "./lib/required-check-wait.mjs";

const DEFAULT_QUEUE_LIMIT_MINUTES = 30;
// Every result but finished asks the caller to act, so only finished exits 0.
const EXIT_CODES = { finished: 0 };

const USAGE = `usage: wait-required-checks.mjs --repo=<owner/name> --head-sha=<sha> [--queue-limit-minutes=<n>]

Every 30 seconds, reads the default branch's required checks, the check runs and statuses at
--head-sha (never a newer commit), the workflow runs at that commit and the jobs of each open
run. It prints one JSON object once its result is one of:

  finished        exit 0  Every required check at the commit is terminal; checks holds
                          each conclusion.
  glitched_job    exit 1  A job reads in_progress on two polls in a row although it has a
                          conclusion and every step completed (runId, jobId).
  stuck_in_queue  exit 1  A run still reads queued more than --queue-limit-minutes
                          (default ${DEFAULT_QUEUE_LIMIT_MINUTES}) after its createdAt, with or
                          without jobs (runId, createdAt).
  stopped         exit 1  A state waiting cannot change (reason, message, checks, runs).

A younger queued run, and a run with no jobs and no required check run yet, are waited on.
Exit 2 is a usage error or a failed GitHub read. The wait writes nothing.`;

function queueLimit(text) {
  if (text === undefined) {
    return DEFAULT_QUEUE_LIMIT_MINUTES;
  }
  return positiveInteger(text);
}

function waitInputs(args) {
  if (args === null) {
    return null;
  }
  const headSha = args["head-sha"];
  const queueLimitMinutes = queueLimit(args["queue-limit-minutes"]);
  if (!(queueLimitMinutes && REPOSITORY_NAME.test(args.repo ?? "") && FULL_SHA.test(headSha ?? ""))) {
    return null;
  }
  return { repository: args.repo, headSha, queueLimitMinutes };
}

function realSleep(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function runCli(argv, io = {}) {
  const { runner = runGh, now = Date.now, sleep = realSleep, stdout = process.stdout, stderr = process.stderr } = io;
  const inputs = waitInputs(parseArgs(argv));
  if (inputs === null) {
    stderr.write(`${USAGE}\n`);
    return 2;
  }
  try {
    const result = await waitForRequiredChecks({ ...inputs, runner, now, sleep });
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return EXIT_CODES[result.result] ?? 1;
  } catch (error) {
    stderr.write(`wait-required-checks failed: ${error.message}\n`);
    return 2;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) {
  process.exitCode = await runCli(process.argv.slice(2));
}

export { runCli };
