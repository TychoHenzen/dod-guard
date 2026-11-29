// Picks the next queue item from a Project snapshot the caller already read.
// The caller fetches with its own GitHub connector (see
// standards/github-request-discipline.md) and saves the result as JSON; this
// script classifies it through the shared queue classifier, so it makes no
// provider calls and no mutations.
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { localDate } from "../../../lib/friction-log.mjs";
import { classifyQueue } from "../../../lib/queue-classifier.mjs";
import { unlinkedPullRequestsOf, unlinkedReason } from "../../../lib/queue-unlinked-pulls.mjs";
import { readJsonFile } from "../../../lib/read-text.mjs";
import { annotateSnapshot } from "../../complete-pr/scripts/lib/closure-delivery.mjs";
import { USAGE } from "./select-next-usage.mjs";

const EMPTY_SNAPSHOT = { items: [], issues: [], pullRequests: [] };

function groupSummary({ rootIssueNumber, decision }) {
  return { rootIssueNumber, kind: decision.kind, reasons: decision.reasons };
}

const HELD_KINDS = new Set(["hold", "needs-refinement"]);

// A null selection with held work or missing evidence is not an exhausted queue. An unlinked open
// pull request keeps an empty queue from reading as exhausted.
function queueStateOf({ groups, selected, missingEvidence }, unlinked) {
  if (selected) return "ready";
  const heldGroup = groups.some(({ decision }) => HELD_KINDS.has(decision.kind));
  const held = missingEvidence.length > 0 || unlinked.length > 0 || heldGroup;
  return held ? "held" : "exhausted";
}

function selectNext(input, today) {
  // The closure plan reads the completion records itself, so the selector does too. Annotating is
  // idempotent, so an input the caller already annotated gives the same result.
  const snapshot = annotateSnapshot({ ...EMPTY_SNAPSHOT, ...input });
  const queue = classifyQueue(snapshot, { today });
  const { groups, selected, counts, missingEvidence } = queue;
  const unlinked = unlinkedPullRequestsOf(input);
  return {
    queueState: queueStateOf(queue, unlinked),
    selected: selected && {
      rootIssueNumber: selected.rootIssueNumber,
      status: selected.decision.status,
      issueNumbers: selected.records.map(({ issueNumber }) => issueNumber),
    },
    groups: groups.map(groupSummary),
    counts,
    missingEvidence,
    unlinkedPullRequests: unlinked.map((pull) => ({ ...pull, reason: unlinkedReason(pull) })),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args?.snapshot || args.snapshot === "true") {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  const snapshot = readJsonFile(args.snapshot);
  // The only clock read. The classifier takes the date as data, so it stays a pure function.
  const today = snapshot?.today ?? localDate(new Date());
  const result = selectNext(snapshot, today);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

const invoked = process.argv[1] && pathToFileURL(process.argv[1]).href;
if (import.meta.url === invoked) main();
