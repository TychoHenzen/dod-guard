// Waits until the pull request API, the source branch, and the temporary pull refs name one head.
import { stop } from "./completion-error.mjs";
import { readHeadConvergenceAttempt } from "./head-convergence-attempt.mjs";

function stopOnConvergenceTimeout(initialPullRequest, trustedHead, lastObserved) {
  const { branchSha = "<missing>", pullHeadSha = "<missing>", pullRequestSha = "<missing>" } = lastObserved ?? {};
  stop(
    "head_convergence_timeout",
    `Pull request #${initialPullRequest.number} did not converge on ${trustedHead} after the bounded wait; ` +
      `observed source branch ${branchSha}, PR API head ${pullRequestSha}, ` +
      `and refs/pull/${initialPullRequest.number}/head ${pullHeadSha}.`,
  );
}

async function waitForHeadConvergence(
  client,
  { repository, initialPullRequest, options, expectedHead = null, allowMerged = false, awaitMergeRef = false },
) {
  let trustedHead = expectedHead;
  let lastObserved = null;
  for (let attempt = 0; attempt < options.headPollLimit; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Each convergence poll depends on the preceding provider state.
    const result = await readHeadConvergenceAttempt(client, {
      allowMerged,
      attempt,
      awaitMergeRef,
      initialPullRequest,
      repository,
      trustedHead,
      isFinalAttempt: attempt + 1 === options.headPollLimit,
    });
    trustedHead ||= result.sourceHead;
    lastObserved = result.observed;
    if (result.converged) {
      return result.pullRequest;
    }
    if (attempt + 1 < options.headPollLimit) {
      await client.wait(options.pollMs);
    }
  }

  stopOnConvergenceTimeout(initialPullRequest, trustedHead, lastObserved);
}

export { waitForHeadConvergence };
