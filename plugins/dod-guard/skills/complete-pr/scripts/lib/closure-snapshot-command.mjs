// The closure.mjs snapshot subcommand: it builds the snapshot, writes it, and reports what GitHub charged
// for the reads, also when the build fails part way.
import { rmSync } from "node:fs";
import { REPOSITORY_NAME } from "../../../../lib/repository-identity.mjs";
import { given } from "./closure-options.mjs";
import { buildClosureSnapshot, writeClosureSnapshot } from "./closure-snapshot.mjs";
import { snapshotRunner } from "./snapshot-conditional.mjs";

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

// The snapshot reads pass the exit codes they can read, such as the 1 of an HTTP 404; apply and
// record pass none, so any non-zero exit throws. The snapshot's own reads are conditional
// (snapshot-conditional.mjs), and the summary says what GitHub charged for them. A runner the caller
// passes is used as it is. The command's own runner first confirms the pages the last snapshot of the
// repository read, several at a time, and saves the pages this one read once the snapshot is written.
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

export { snapshot };
