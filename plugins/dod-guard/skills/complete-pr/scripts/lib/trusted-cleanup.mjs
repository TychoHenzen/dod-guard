import { stop } from "./completion-error.mjs";

async function inspectTrustedBranch(client, branchName, trustedHead) {
  const branch = await client.getBranchRef(branchName);
  if (branch !== null && branch.sha !== trustedHead) {
    stop(
      "branch_ref_changed",
      `Remote branch ${branchName} points to ${branch.sha}, not merged head ${trustedHead}; it was not deleted.`,
    );
  }
  return branch;
}

// GitHub can keep showing a branch for a moment after it accepted the delete. The look right after the delete is
// followed by up to CONFIRM_WAITS more looks, each after CONFIRM_WAIT_MS, so a branch still there after the last one
// is a delete that did not take. These are starting values: the reported case was gone on the very next read.
const CONFIRM_WAIT_MS = 2000;
const CONFIRM_WAITS = 5;

// Looks until the branch is gone or points at another commit, and waits only while it still shows the trusted head.
async function readBranchAfterDelete(client, branchName, trustedHead, waits) {
  let remaining = await client.getBranchRef(branchName);
  for (let waited = 0; waited < waits && remaining !== null && remaining.sha === trustedHead; waited += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: Each look follows the wait after the previous one and decides whether another wait is needed.
    await client.wait(CONFIRM_WAIT_MS);
    remaining = await client.getBranchRef(branchName);
  }
  return remaining;
}

async function deleteTrustedBranch(client, branchName, trustedHead) {
  const branch = await inspectTrustedBranch(client, branchName, trustedHead);
  if (branch === null) {
    return "already_absent";
  }
  let deleteError;
  let waits = CONFIRM_WAITS;
  try {
    await client.deleteBranchRef(branchName);
  } catch (error) {
    deleteError = error;
    // A delete that threw gets one look, because there is no accepted delete for GitHub to still be catching up on.
    waits = 0;
  }
  const remaining = await readBranchAfterDelete(client, branchName, trustedHead, waits);
  if (remaining === null) {
    return "deleted";
  }
  if (remaining.sha !== trustedHead) {
    stop(
      "branch_ref_changed",
      `Remote branch ${branchName} points to ${remaining.sha}, not merged head ${trustedHead}; it was not deleted.`,
    );
  }
  if (deleteError) {
    throw deleteError;
  }
  stop("branch_delete_unconfirmed", `Remote branch ${branchName} still exists after deletion.`);
}

async function cleanupTrustedBranch(client, cleanup) {
  const { branchName, defaultBranch, dryRun = false, localGit, trustedHead } = cleanup;
  if (dryRun) {
    const branch = await inspectTrustedBranch(client, branchName, trustedHead);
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
    branch: await deleteTrustedBranch(client, branchName, trustedHead),
    local: localGit?.cleanupBranch(branchName, defaultBranch, { dryRun }) ?? null,
  };
}

export { cleanupTrustedBranch };
