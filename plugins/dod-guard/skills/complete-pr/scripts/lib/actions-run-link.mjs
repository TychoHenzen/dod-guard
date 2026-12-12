// Ties the check run of a GitHub Actions job to the workflow run it belongs to.

// ASSUMPTION: GitHub Actions links each job's check run to .../actions/runs/<run id>/job/<job id>.
const ACTIONS_RUN_LINK = /\/actions\/runs\/(\d+)\/job\//u;

// The workflow run id as a string, or null for a check run that no GitHub Actions run produced.
function actionsRunId(checkRun) {
  if (checkRun?.app?.slug !== "github-actions") {
    return null;
  }
  return ACTIONS_RUN_LINK.exec(checkRun.details_url ?? "")?.[1] ?? null;
}

export { actionsRunId };
