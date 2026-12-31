#!/usr/bin/env node
import process from "node:process";
import { requireRepositoryCheckout } from "./lib/checkout-guard.mjs";
import { parseArguments } from "./lib/cli-args.mjs";
import { completePullRequest } from "./lib/complete-pr.mjs";
import { createCompletionRecorder } from "./lib/completion-recorder.mjs";
import { GitHubClient } from "./lib/github-client.mjs";
import { LocalGit } from "./lib/local-git.mjs";
import { recoverMergedPullRequest } from "./lib/merged-recovery.mjs";
import { buildStopReport } from "./lib/stop-report.mjs";

const USAGE = [
  "Usage: node complete-pr.mjs <owner/repository> <pull-request-number>",
  "--pushed-head <verified-head-sha> | [--recover-merged [--dry-run]]",
  "(--handoff-file <handoff.md> [--children <n,...>] | --ordinary | --no-linked-issue)",
  // biome-ignore lint/security/noSecrets: This is a usage string, not a secret.
  "[--repo-dir <checkout>] [--squash --squash-title <title> --squash-body <body> --exclude-ancestor <sha>]\n",
].join(" ");

// The checkout guard runs first, so a wrong directory stops before any GitHub request.
function run(invocation) {
  const { dryRun, noLinkedIssue, pullNumber, pushedHead, recoverMerged, repoDir, repository } = invocation;
  // Read before --repo-dir changes directory, so a relative handoff path resolves from the caller.
  const completion = createCompletionRecorder(invocation);
  if (repoDir) {
    process.chdir(repoDir);
  }
  const localGit = new LocalGit();
  requireRepositoryCheckout(repository, localGit, process.cwd());
  const client = new GitHubClient(repository, pullNumber);
  if (recoverMerged) {
    return recoverMergedPullRequest(client, { completion, dryRun, localGit, noLinkedIssue });
  }
  const { squash, squashTitle, squashBody, excludeAncestor } = invocation;
  return completePullRequest(client, {
    completion,
    localGit,
    noLinkedIssue,
    pushedHead,
    squash,
    squashTitle,
    squashBody,
    excludeAncestor,
  });
}

function reportFailure(error) {
  let code = "";
  if (error.code) {
    code = ` [${error.code}]`;
  }
  process.stderr.write(`complete-pr failed${code}: ${error.message}\n`);
  process.stdout.write(`${JSON.stringify(buildStopReport(error), null, 2)}\n`);
  process.exitCode = 1;
}

const request = parseArguments(process.argv.slice(2));
if (request) {
  try {
    process.stdout.write(`${JSON.stringify(await run(request), null, 2)}\n`);
  } catch (error) {
    reportFailure(error);
  }
} else {
  process.stderr.write(USAGE);
  process.exitCode = 2;
}
