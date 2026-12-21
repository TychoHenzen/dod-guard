// Reads the named records under an issue body's `## Implementation notes`
// (`### <name>` subsections, standards/project-workflow.md) into the input
// that the next-ticket convergence proof evaluates, and the pending CI lines
// under `## Verification` that the handoff names. Every function is pure;
// reading the issue from GitHub belongs to the callers.
import { lines, markdownSection } from "./acceptance-criteria.mjs";
import { lensHeadRemainder } from "./lens-head-remainder.mjs";
import { misplacedPendingCiRemainder, pendingCiEntries } from "./pending-ci-lines.mjs";
import { acceptanceIdRemainder, requirementIdRemainder } from "./record-id-remainders.mjs";
import { JSON_RECORDS, jsonRecord, TEXT_RECORDS, textRecord } from "./record-readers.mjs";

// The refinement proof runs before push, so the input has no observed matrix
// or head. Linked children live outside the body, so callers supply them.
function evaluatorInput(records) {
  const list = (name) => records[name] ?? [];
  return {
    records,
    tasks: list("task-list"),
    children: [],
    reviewLenses: list("lens-ownership"),
    acceptance: list("acceptance-evidence"),
    plannedAcceptanceMatrix: list("planned-acceptance-matrix"),
  };
}

// Reads all seven records in the order of their tables; every unreadable one
// adds an error and leaves null.
function readRecords(notes, errors) {
  const records = {};
  for (const name of TEXT_RECORDS) records[name] = textRecord(notes, name, errors);
  for (const name of JSON_RECORDS) records[name] = jsonRecord(notes, name, errors);
  return records;
}

// Returns { input, errors, remainder, requirementRemainder, lensHeadRemainder,
// pendingCi, misplacedPendingCiRemainder }: the evaluateConvergence input, one
// error per record that cannot be read, one remainder entry per
// acceptance-evidence id that disagrees with the Acceptance criteria checkboxes,
// one requirementRemainder entry per requirement-id disagreement, one
// lensHeadRemainder entry per head that a lens-ownership entry stores, one
// pendingCi entry per pending CI line under Verification, and one
// misplacedPendingCiRemainder entry per such line outside it. The refinement proof
// alone applies requirementRemainder, lensHeadRemainder and
// misplacedPendingCiRemainder.
function parseIssueBodyRecords(body) {
  const text = lines(body);
  const notes = markdownSection(text, "Implementation notes");
  const errors = notes.trim() ? [] : ["body has no ## Implementation notes section"];
  const records = readRecords(notes, errors);
  const acceptance = records["acceptance-evidence"];
  return {
    input: evaluatorInput(records),
    errors,
    remainder: acceptance ? acceptanceIdRemainder(text, acceptance) : [],
    requirementRemainder: records.requirements ? requirementIdRemainder(text, records.requirements) : [],
    lensHeadRemainder: lensHeadRemainder(records["lens-ownership"]),
    pendingCi: pendingCiEntries(text),
    misplacedPendingCiRemainder: misplacedPendingCiRemainder(text),
  };
}

export { parseIssueBodyRecords };
