// Reads the temporary pull refs and judges whether they, with the pull request, name the synchronized head.
// A `reading` is one poll's { expectedHead, observed }, where observed holds the identities seen so far.
import { CompletionError, stop } from "./completion-error.mjs";

function causeText(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function convergenceProviderError(error, operation, { expectedHead, observed }) {
  const cause = causeText(error);
  const { branchSha, pullHeadSha, pullNumber, pullRequestSha } = observed;
  return new CompletionError(
    "head_convergence_provider_error",
    `Failed to read ${operation} while converging pull request #${pullNumber} ` +
      `on expected synchronized SHA ${expectedHead}: ${cause}. ` +
      `Observed source branch ${branchSha}, PR API head ${pullRequestSha}, ` +
      `and refs/pull/${pullNumber}/head ${pullHeadSha}.`,
    { cause: error },
  );
}

async function readTemporaryRefs(client, reading) {
  try {
    return await client.getPullRequestRefs(reading.observed.pullNumber);
  } catch (error) {
    throw convergenceProviderError(error, "temporary pull-request refs", reading);
  }
}

function readMergeCommit(client, mergeRef, reading) {
  try {
    return client.getCommit(mergeRef.sha);
  } catch (error) {
    const operation = `synthetic merge ref refs/pull/${reading.observed.pullNumber}/merge at ${mergeRef.sha}`;
    throw convergenceProviderError(error, operation, reading);
  }
}

function requireMergeRefParent(client, mergeRef, reading) {
  if (!mergeRef) {
    return true;
  }
  const commit = readMergeCommit(client, mergeRef, reading);
  return Array.isArray(commit?.parents) && commit.parents.includes(reading.expectedHead);
}

// GitHub recomputes refs/pull/<n>/merge after it moves the head, so right after a
// branch update a converged head may still show the old merge ref.
function isMergeRefMismatchFinal({ awaitMergeRef, identitiesConverged, isFinalAttempt }) {
  return isFinalAttempt || (identitiesConverged && !awaitMergeRef);
}

function judgeConvergence(client, { awaitMergeRef, isFinalAttempt, pullRequest, reading, refs }) {
  const { expectedHead, observed } = reading;
  const mergeRef = refs.find((ref) => ref.kind === "merge");
  const identitiesConverged = pullRequest.headSha === expectedHead && observed.pullHeadSha === expectedHead;
  const mergeParentConverged = requireMergeRefParent(client, mergeRef, reading);
  if (!mergeParentConverged && isMergeRefMismatchFinal({ awaitMergeRef, identitiesConverged, isFinalAttempt })) {
    stop(
      "head_merge_ref_mismatch",
      `refs/pull/${observed.pullNumber}/merge at ${mergeRef.sha} does not identify ${expectedHead} as a source parent.`,
    );
  }
  return identitiesConverged && mergeParentConverged;
}

export { judgeConvergence, readTemporaryRefs };
