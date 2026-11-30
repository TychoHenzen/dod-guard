// Lists, writes and clears the refine requests on one issue: the comments the queue classifier reads to send a
// refined root back to refinement. Every write reads the comments back, so a write that did not land exits
// non-zero instead of reporting success.

import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { refineRequests, renderRefineRequest } from "../../../lib/refine-request-record.mjs";
import { ghJsonArrayPages, runGh } from "../../complete-pr/scripts/lib/gh-runner.mjs";
import { optionsOf, usageProblem } from "./refine-request-flags.mjs";

const USAGE = `usage: refine-request.mjs --action=list --repository=<owner/name> --issue=<number>
       refine-request.mjs --action=request --repository=<owner/name> --issue=<number> --reason=<one line>
       refine-request.mjs --action=clear --repository=<owner/name> --issue=<number> --comments=<id>[,<id>...]

list prints the refine requests on the issue and writes nothing. request posts
one "## Refine again" comment with the reason, unless one with that reason is
already there. clear deletes the named refine request comments and never a
comment that is not a refine request. Each action prints the requests it read
back as JSON. Exit 0 means the readback shows the requested state, 1 means it
does not or GitHub refused, 2 means the arguments are missing or invalid.`;

function readRequests({ repository, issue }, run) {
  return refineRequests(ghJsonArrayPages(`repos/${repository}/issues/${issue}/comments?per_page=100`, run));
}

function postRequest({ repository, issue, reason }, run) {
  const body = renderRefineRequest({ reason });
  run(["api", "--method", "POST", `repos/${repository}/issues/${issue}/comments`, "-f", `body=${body}`], [0]);
}

function deleteRequests({ repository }, requests, run) {
  for (const { commentId } of requests) {
    run(["api", "--method", "DELETE", `repos/${repository}/issues/comments/${commentId}`], [0]);
  }
}

const hasReason = (requests, reason) => requests.some((request) => request.reason === reason);
const named = (requests, comments) => requests.filter(({ commentId }) => comments.includes(commentId));

// Each write acts only on what the read before it found, so a rerun on a settled issue writes nothing. Clear
// picks its targets from the refine requests that read found, so a named id of any other comment is never deleted.
const ACTIONS = {
  request: {
    write(options, before, run) {
      if (!hasReason(before, options.reason)) {
        postRequest(options, run);
      }
    },
    landed: (options, after) => hasReason(after, options.reason),
    missing: "a refine request with that reason",
  },
  clear: {
    write(options, before, run) {
      deleteRequests(options, named(before, options.comments), run);
    },
    landed: (options, after) => named(after, options.comments).length === 0,
    missing: "the named refine requests cleared",
  },
};

function refineRequestIssue(options, run = runGh) {
  const before = readRequests(options, run);
  if (options.action === "list") {
    return { ok: true, problem: null, requests: before };
  }
  const action = ACTIONS[options.action];
  action.write(options, before, run);
  const requests = readRequests(options, run);
  const landed = action.landed(options, requests);
  const problem = landed ? null : `readback does not show ${action.missing} on issue #${options.issue}`;
  return { ok: problem === null, problem, requests };
}

function main(argv) {
  const args = parseArgs(argv);
  const problem = usageProblem(args);
  if (problem) {
    process.stderr.write(`${problem}\n${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  const options = optionsOf(args);
  try {
    const result = refineRequestIssue(options);
    process.stdout.write(`${JSON.stringify({ ...options, ...result }, null, 2)}\n`);
    process.exitCode = result.ok ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}

export { refineRequestIssue };
