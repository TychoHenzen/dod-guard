// The parked record: an issue comment that holds one queue root out of selection until its owner deletes
// the comment. The classifier reads it and goal-sdlc's park.mjs writes it, so both live on one definition.
// Every function is pure.
import { recordField, recordPrefix, trustedRecords } from "./comment-record.mjs";

const PARKED_KIND = Object.freeze({ heading: "## Parked", marker: "<!-- dod-guard-parked -->" });

// Every parked record among the comments, in comment order. A record whose field lines are missing still
// parks the issue, with the field read as "not stated", so a damaged record never silently releases it.
function parkedRecords(comments) {
  return trustedRecords(comments, PARKED_KIND).map(({ commentId, body }) => ({
    commentId,
    blocked: recordField(body, /^Blocked: (.+)$/mu),
    unblocksWhen: recordField(body, /^Unblocks when: (.+)$/mu),
  }));
}

function renderParkedRecord({ blocked, unblocksWhen }) {
  return [recordPrefix(PARKED_KIND), "", `Blocked: ${blocked}`, `Unblocks when: ${unblocksWhen}`].join("\n");
}

export { parkedRecords, renderParkedRecord };
