// Builds the post-push and finalization input from a saved issue body and
// implementation handoff. A body or handoff that cannot be read returns
// { failure } before any evaluation runs. Lens entries stay as stored: the
// matrix rows a lens cites bind it to the head, so no head is added here.
import { joinPlannedRows, readHandoffMatrix } from "./handoff-matrix.mjs";
import { parseIssueBodyRecords } from "./issue-body-records.mjs";

// The observed rows, joined to their planned rows by id, and the pushed head
// replace the planned matrix; a row the join cannot place is a remainder entry.
function postPushInput({ body, handoff, headSha, children }) {
  const parsed = parseIssueBodyRecords(body);
  if (parsed.errors.length > 0) {
    return { failure: { outcome: "parse error", remainder: parsed.errors } };
  }
  const matrix = readHandoffMatrix(handoff);
  if (matrix.error) {
    return { failure: { outcome: "parse error", remainder: [matrix.error] } };
  }
  const joined = joinPlannedRows(matrix, parsed.input.plannedAcceptanceMatrix);
  const input = { ...parsed.input, plannedAcceptanceMatrix: null, acceptanceMatrix: joined.rows, headSha, children };
  return { parsed, input, joinRemainder: joined.problems };
}

export { postPushInput };
