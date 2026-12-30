#!/usr/bin/env node
// The one closing authority for delivered and superseded issues. `plan` reads a
// saved snapshot and writes nothing; `apply` re-plans the same snapshot and
// performs the planned closes; `record` writes the completion evidence a later
// plan verifies. standards/project-workflow.md defines both records.
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { COMMANDS } from "./lib/closure-commands.mjs";

const USAGE = `usage: closure.mjs plan --snapshot=<file.json> [--hierarchy=<issue>] [--body-evidence=<file.json>]
       closure.mjs apply --snapshot=<file.json> [--hierarchy=<issue>] [--body-evidence=<file.json>]
       closure.mjs record --repository=<owner/name> --result=<complete-pr.json>
                          --handoff-file=<handoff-comment.md> [--children=<n,...>]
       closure.mjs record-legacy --repository=<owner/name> --pull=<n> --issue=<n>
       closure.mjs record-ordinary --repository=<owner/name> --pull=<n> --issue=<n>
       closure.mjs annotate --snapshot=<file.json> [--output=<file.json>]
       closure.mjs snapshot --repository=<owner/name> --output=<file.json>

The snapshot is the closure snapshot that standards/project-workflow.md defines,
built by the snapshot subcommand. Records are matched by repository and number,
so a record from another repository never takes part in a decision. On every
issue it carries children, parent, body, state_reason, and comments
([{id, body}]), and for apply a project object {owner, number, statusFieldId,
doneOptionId}. plan prints the closes, status
repairs, holds, unverified-closed reports, and deliveries; apply performs each
close as read, comment, close, readback, Project Done, and it also sets Done on
each status repair. --hierarchy asks to close that issue as a pure hierarchy
record (not_planned). annotate prints the snapshot with activeCheckpoint and
trustedHeadSha taken from the completion records, the same values
select-next.mjs derives itself.
With --output the annotated snapshot goes to that file and stdout holds a
one-object summary; without it the snapshot prints to stdout.
record reads the acceptance matrix from the json block under ## Acceptance
matrix in the handoff comment file; --children= with no value means no extra
children.
--body-evidence names an independently reviewed body-only evidence JSON; plan and
apply restrict the operation to one issue, require the exact live body/proof,
and verify the issue closed as completed before setting Project Done. It is not
a fallback for an empty branch. See standards/project-workflow.md.
record-legacy records PR, head and merge only, for a closed ticket delivered before
the structured handoff existed. It refuses any ticket that has a structured handoff,
and any ticket or pull request that does not verify, and it writes nothing on a refusal.
record-ordinary records the same fields for a closed ordinary-path ticket, under the same
refusals. It also refuses a pull request whose ## Convergence does not declare the
ordinary path, or whose ## Acceptance criteria checklist lacks a checked copy of every
criterion in the issue's own checklist, and an issue that has sub-issues.
snapshot builds that closure snapshot for one repository from GitHub REST GET
requests and the one read-only GraphQL read that resolves the explicitly linked
Project, as linked-project.mjs does. It stops when the items list is shorter or
longer than the Project's own item count. The command removes any earlier output
first and writes the new one in one step, so a failed read leaves no file at
that path. Each REST read goes out with the ETag GitHub last answered for it, and
a 304 Not Modified answer, which the rate limit does not charge, reuses the stored
answer it confirms; the summary's requests object counts charged and notModified
reads, and passedThrough the calls that are not REST reads. A snapshot that
fails part way prints the same requests object in the state of its failure
line, so a caller can count the reads it made before it stopped. The store
lives in the folder DOD_GUARD_GITHUB_CACHE names, or else as
dod-guard/github-etags under LOCALAPPDATA, XDG_CACHE_HOME or ~/.cache, in that
order. DOD_GUARD_GITHUB_CACHE=off turns the store off, so every read goes to
GitHub without an ETag and is charged. Before it builds the snapshot, the
command asks GitHub for every page the last snapshot of the repository read,
eight at a time, and the build then reads each page GitHub confirmed or
replaced from the store without asking again. The store keeps that list of
pages per repository.`;

function outputOf(command, rest, runner) {
  const run = COMMANDS[command];
  const args = parseArgs(rest);
  return run && args ? run(args, runner) : false;
}

function failureLine(command, error) {
  const state = error.state ? ` ${JSON.stringify(error.state)}` : "";
  return `closure ${command} failed: ${error.message}${state}\n`;
}

function runCli(argv, { runner, stdout = process.stdout, stderr = process.stderr } = {}) {
  const [command, ...rest] = argv;
  try {
    const output = outputOf(command, rest, runner);
    if (!output) {
      stderr.write(`${USAGE}\n`);
      return 2;
    }
    stdout.write(`${JSON.stringify(output, null, 2)}\n`);
    return 0;
  } catch (error) {
    stderr.write(failureLine(command, error));
    return 1;
  }
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) process.exitCode = runCli(process.argv.slice(2));

export { runCli };
