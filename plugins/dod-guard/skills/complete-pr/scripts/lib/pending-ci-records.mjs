// Reads the runs a structured pull request description records for the checks its issues list as
// pending exact-head CI. "Pending exact-head CI" in skills/submit-draft-pr/SKILL.md copies each such
// line of an issue's Verification into the description and ends it with
// `run <run-id> passed at <head sha>`, so a description line belongs to the check its text starts
// with. It also says whether a run is the kind the check asks for. Pure; pending-ci-gate.mjs reads
// the runs from GitHub.
import { markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { pendingCiText } from "../../../../lib/pending-ci-lines.mjs";

const RUN_RECORD = /\brun (\d+) passed at `?([0-9a-f]{7,40})`?/giu;
const SPACES = /\s+/gu;
// ASSUMPTION: the copy may drop the closing punctuation of the issue's line, as in
// "build-test, plugin-config, run 1 passed at <sha>" for the check "build-test, plugin-config.".
const CLOSING_PUNCTUATION = /[\s.,;:]+$/u;
// ASSUMPTION: a check names its workflow by file name and asks for a manual run with the word
// "dispatch", as in "ci.yml full=true dispatch on the branch head", because "Pending exact-head CI" in
// skills/submit-draft-pr/SKILL.md dispatches for a line that asks for one. A check that names neither
// takes a passing run of any workflow. GitHub's run carries no dispatch inputs, so full=true goes unread.
const WORKFLOW_FILE = /\b[\w.-]+\.ya?ml\b/u;
const DISPATCH = /\b(?:workflow_)?dispatch/iu;

function comparable(text) {
  return text.replace(SPACES, " ").replace(CLOSING_PUNCTUATION, "");
}

// The longest check the line starts with, so a check whose text begins another's never takes the
// other's line.
function checkOf(line, checks) {
  const text = line.replace(SPACES, " ");
  const matching = checks.filter((check) => text.startsWith(comparable(check)));
  return matching.sort((one, other) => other.length - one.length)[0];
}

function runsOf(line) {
  return [...line.matchAll(RUN_RECORD)].map(([, runId, headSha]) => ({ runId, headSha: headSha.toLowerCase() }));
}

// The copied text of a description line and the check it copies, or null. A fenced line is quoted
// text, not a record.
function copyOf({ fenced, text }, checks) {
  const line = pendingCiText(text);
  if (fenced || line === undefined) {
    return null;
  }
  const check = checkOf(line, checks);
  if (check === undefined) {
    return null;
  }
  return { check, line };
}

// Returns one { check, described, runs } per check, in check order: described says whether a
// description line copies it, and runs holds each { runId, headSha } its lines record.
function recordedRuns(description, checks) {
  const found = new Map(checks.map((check) => [check, { check, described: false, runs: [] }]));
  const copies = markedLines(description).map((marked) => copyOf(marked, checks));
  for (const { check, line } of copies.filter(Boolean)) {
    const entry = found.get(check);
    entry.described = true;
    entry.runs.push(...runsOf(line));
  }
  return [...found.values()];
}

// The records that name the head, in full or by a prefix of at least seven characters.
function runsAtHead(runs, headSha) {
  return runs.filter((run) => headSha.toLowerCase().startsWith(run.headSha));
}

// Why a run GitHub returned is not the kind of run the check asks for, or null: a run of another
// workflow, or one that something other than a dispatch started, such as the pull request's own run
// of the same file.
function runKindProblem(check, run, runId) {
  const workflow = WORKFLOW_FILE.exec(check)?.[0];
  if (workflow !== undefined && run.path?.split("/").at(-1) !== workflow) {
    return `run ${runId} is a run of ${run.path ?? "an unknown workflow"}, not of ${workflow}`;
  }
  if (DISPATCH.test(check) && run.event !== "workflow_dispatch") {
    return `run ${runId} was started by ${run.event ?? "an unknown event"}, not by a workflow_dispatch`;
  }
  return null;
}

export { recordedRuns, runKindProblem, runsAtHead };
