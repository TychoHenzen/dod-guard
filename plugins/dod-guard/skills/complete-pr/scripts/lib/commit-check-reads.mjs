import { errorMessage, ghJsonPages, ghJsonPagesData, readNamed } from "./gh-runner.mjs";

const HTTP_TRANSIENT_SERVER_ERROR = /HTTP 5\d{2}/;

function readExactHeadCheckRuns(endpoint, commandRunner) {
  return readNamed("exact-head check runs", endpoint, () => {
    try {
      return ghJsonPages(endpoint, "check_runs", commandRunner);
    } catch (error) {
      if (!HTTP_TRANSIENT_SERVER_ERROR.test(errorMessage(error))) {
        throw error;
      }
      return ghJsonPages(endpoint, "check_runs", commandRunner);
    }
  });
}

function pageStatuses(page) {
  if (Array.isArray(page?.statuses)) {
    return page.statuses;
  }
  return [];
}

function readCommitStatuses(repository, headSha, commandRunner) {
  const statusEndpoint = `repos/${repository}/commits/${headSha}/status?per_page=100`;
  const statusPages = readNamed("commit statuses", statusEndpoint, () =>
    ghJsonPagesData(statusEndpoint, commandRunner),
  );
  const statusSha = statusPages.map((page) => page?.sha).find(Boolean) ?? null;
  return statusPages.flatMap((page) =>
    pageStatuses(page).map((status) => ({ ...status, sha: status.sha ?? statusSha })),
  );
}

export { readCommitStatuses, readExactHeadCheckRuns };
