import { stop } from "./completion-error.mjs";

// GitHub can keep showing a branch for a moment after it accepted the delete. The look right after the delete is
// followed by up to CONFIRM_WAITS more looks, each after CONFIRM_WAIT_MS, so a branch still there after the last one
// is a delete that did not take. These are starting values: the reported case was gone on the very next read.
const CONFIRM_WAIT_MS = 2000;
const CONFIRM_WAITS = 5;

function requireTrustedHead(branch, target) {
  const { branchName, trustedHead } = target;
  if (branch !== null && branch.sha !== trustedHead) {
    stop(
      "branch_ref_changed",
      `Remote branch ${branchName} points to ${branch.sha}, not merged head ${trustedHead}; it was not deleted.`,
    );
  }
}

async function inspectTrustedBranch(client, target) {
  const branch = await client.getBranchRef(target.branchName);
  requireTrustedHead(branch, target);
  return branch;
}

// Returns the error the delete raised, or null when GitHub accepted it.
async function requestDelete(client, branchName) {
  try {
    await client.deleteBranchRef(branchName);
  } catch (error) {
    return error;
  }
  return null;
}

// A delete that threw gets one look, because there is no accepted delete for GitHub to still be catching up on.
function waitsAfter(deleteError) {
  if (deleteError) {
    return 0;
  }
  return CONFIRM_WAITS;
}

// Looks until the branch is gone or points at another commit, and waits only while it still shows the trusted head.
async function readBranchAfterDelete(client, target, waits) {
  let remaining = await client.getBranchRef(target.branchName);
  for (let waited = 0; waited < waits && remaining !== null && remaining.sha === target.trustedHead; waited += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Each look follows the wait after the previous one.
    await client.wait(CONFIRM_WAIT_MS);
    remaining = await client.getBranchRef(target.branchName);
  }
  return remaining;
}

async function deleteTrustedBranch(client, target) {
  if ((await inspectTrustedBranch(client, target)) === null) {
    return "already_absent";
  }
  const deleteError = await requestDelete(client, target.branchName);
  const remaining = await readBranchAfterDelete(client, target, waitsAfter(deleteError));
  if (remaining === null) {
    return "deleted";
  }
  requireTrustedHead(remaining, target);
  if (deleteError) {
    throw deleteError;
  }
  stop("branch_delete_unconfirmed", `Remote branch ${target.branchName} still exists after deletion.`);
}

async function cleanupTrustedBranch(client, cleanup) {
  const { branchName, defaultBranch, dryRun = false, localGit, trustedHead } = cleanup;
  const target = { branchName, trustedHead };
  if (dryRun) {
    const branch = await inspectTrustedBranch(client, target);
    let remote = "would_delete";
    if (branch === null) {
      remote = "already_absent";
    }
    return {
      branch: remote,
      local: localGit?.cleanupBranch(branchName, defaultBranch, { dryRun }) ?? null,
    };
  }
  return {
    branch: await deleteTrustedBranch(client, target),
    local: localGit?.cleanupBranch(branchName, defaultBranch, { dryRun }) ?? null,
  };
}

export { cleanupTrustedBranch };
