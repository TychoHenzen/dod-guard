// The remote branch cleanup after a merge, for the tests of how long the helper keeps looking at a deleted branch:
// a fixture client that keeps each wait it was asked for, and the refs and waits the cases share.
import { FixtureClient } from "../complete-pr.test-support.mjs";

export const BRANCH = "codex/24-complete-pr";
export const STILL_THERE = { sha: "head-1" };
export const MOVED_ON = { sha: "head-9" };
export const LOCAL_CLEANUP = [[BRANCH, "master", { dryRun: false }]];
export const WAIT_MS = 2000;
export const ONE_WAIT = [WAIT_MS];
export const FIVE_WAITS = Array.from({ length: 5 }, () => WAIT_MS);
// The look before the delete, the look right after it, and one more after each wait.
export const LOOKS_WHEN_NEVER_GONE = 2 + FIVE_WAITS.length;

export class WaitRecordingClient extends FixtureClient {
  waitDurations = [];

  wait(milliseconds) {
    super.wait(milliseconds);
    this.waitDurations.push(milliseconds);
  }
}

export function cleanupOf(localGit) {
  return { branchName: BRANCH, defaultBranch: "master", localGit, trustedHead: "head-1" };
}
