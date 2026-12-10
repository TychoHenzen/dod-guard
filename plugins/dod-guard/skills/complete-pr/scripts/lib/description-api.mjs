// The GitHub REST calls the structured route makes just before the merge, for the pending CI gate
// and the description correction, over the gh runner the completion recorder already holds. The
// merge loop's own client stays out of it: both steps are the structured route's concern alone.
import { ghJson } from "./gh-runner.mjs";

function descriptionApi(repository, runner) {
  const data = (path) => ghJson(["api", `repos/${repository}/${path}`], [0], runner).data;
  const read = (path) => data(path)?.body ?? "";
  return {
    readIssueBody: (number) => read(`issues/${number}`),
    readPullBody: (number) => read(`pulls/${number}`),
    readRun: (runId) => data(`actions/runs/${runId}`),
    // -f sends the text as it is, where -F would read a leading "@" as a file name.
    writePullBody: (number, body) => {
      const target = `repos/${repository}/pulls/${number}`;
      ghJson(["api", "--method", "PATCH", target, "-f", `body=${body}`], [0], runner);
    },
  };
}

export { descriptionApi };
