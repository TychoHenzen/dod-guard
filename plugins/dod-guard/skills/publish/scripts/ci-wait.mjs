#!/usr/bin/env node
// Waits for the check runs of one commit by attempt count. An attempt count
// ends a call, never a CI run, so the helper imposes no deadline on CI itself.
// It stops early only when a workflow run sits in GitHub's queue past the
// limit while a check has no check run, because waiting never starts that run.
import { execFile } from "node:child_process";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { parseArguments, USAGE } from "./ci-wait-args.mjs";
import { judge } from "./ci-wait-judge.mjs";
import { readWorkflowRuns, stuckNote, stuckRuns } from "./ci-wait-queue.mjs";

const run = promisify(execFile);
export const EXIT = { passed: 0, failed: 1, pending: 2, usage: 3, stuck: 4 };

const PENDING_NOTE =
  "PENDING: still running. Run the same command again to keep waiting; an exhausted attempt count is not a failure.";
const SUMMARY = {
  failed: (verdict) => `FAILED: ${verdict.failed.join(", ")}`,
  pending: () => PENDING_NOTE,
  passed: () => "PASSED",
  stuck: (verdict) => verdict.notes.join("\n"),
};

// The workflow runs are read only while a check has no check run, the one
// state a run stuck in the queue leaves behind.
async function observe({ repository, sha, required, gh, now }) {
  const text = await gh(["api", `repos/${repository}/commits/${sha}/check-runs?per_page=100`]);
  const verdict = judge(JSON.parse(text).check_runs, required);
  if (verdict.state !== "pending" || !verdict.unstarted) {
    return verdict;
  }
  const readAt = now();
  const stuck = stuckRuns(await readWorkflowRuns(gh, repository, sha), readAt);
  if (stuck.length === 0) {
    return verdict;
  }
  return { ...verdict, state: "stuck", notes: stuck.map((workflowRun) => stuckNote(workflowRun, readAt)) };
}

export async function waitForChecks(request) {
  const { attempts, intervalSeconds, sleep, print } = request;
  let verdict = { state: "pending", lines: [], failed: [] };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    verdict = await observe(request);
    print(`attempt ${attempt} of ${attempts}`);
    for (const line of verdict.lines) print(`  ${line}`);
    if (verdict.state !== "pending") return verdict;
    if (attempt < attempts) await sleep(intervalSeconds * 1000);
  }
  return verdict;
}

export async function main(argv, io) {
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    io.print(`${USAGE}\n${error.message}`);
    return EXIT.usage;
  }
  let verdict;
  try {
    verdict = await waitForChecks({ ...options, ...io });
  } catch (error) {
    io.print(`read failed: ${error.message}`);
    return EXIT.usage;
  }
  io.print(SUMMARY[verdict.state](verdict));
  return EXIT[verdict.state];
}

const realIo = {
  gh: async (args) => (await run("gh", args, { maxBuffer: 16 * 1024 * 1024 })).stdout,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  print: (line) => console.log(line),
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = await main(process.argv.slice(2), realIo);
}
