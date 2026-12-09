// The three GitHub REST calls the description correction makes, over the gh runner the completion
// recorder already holds. The merge loop's own client stays out of it: the description is the
// structured route's concern alone.
import { ghJson } from "./gh-runner.mjs";

function descriptionApi(repository, runner) {
  const read = (path) => ghJson(["api", `repos/${repository}/${path}`], [0], runner).data?.body ?? "";
  return {
    readIssueBody: (number) => read(`issues/${number}`),
    readPullBody: (number) => read(`pulls/${number}`),
    // -f sends the text as it is, where -F would read a leading "@" as a file name.
    writePullBody: (number, body) => {
      const target = `repos/${repository}/pulls/${number}`;
      ghJson(["api", "--method", "PATCH", target, "-f", `body=${body}`], [0], runner);
    },
  };
}

export { descriptionApi };
