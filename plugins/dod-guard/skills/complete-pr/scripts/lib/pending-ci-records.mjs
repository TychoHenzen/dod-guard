// Reads the runs a structured pull request description records for the checks its issues list as
// pending exact-head CI. "Pending exact-head CI" in skills/submit-draft-pr/SKILL.md copies each such
// line of an issue's Verification into the description and ends it with
// `run <run-id> passed at <head sha>`, so a description line belongs to the check its text starts
// with. Pure; pending-ci-gate.mjs reads the runs from GitHub.
import { markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { pendingCiText } from "../../../../lib/pending-ci-lines.mjs";

const RUN_RECORD = /\brun (\d+) passed at `?([0-9a-f]{7,40})`?/giu;
const SPACES = /\s+/gu;
// ASSUMPTION: the copy may drop the closing punctuation of the issue's line, as in
// "build-test, plugin-config, run 1 passed at <sha>" for the check "build-test, plugin-config.".
const CLOSING_PUNCTUATION = /[\s.,;:]+$/u;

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

export { recordedRuns, runsAtHead };
