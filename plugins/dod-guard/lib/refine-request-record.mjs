// The refine request asks that a refined issue be refined again before delivery. The queue classifier reads it,
// and refine-backlog-item's refine-request.mjs writes and clears it, so both use this one definition. Every
// function is pure.
import { recordField, recordPrefix, trustedRecords } from "./comment-record.mjs";

const REFINE_REQUEST_KIND = Object.freeze({ heading: "## Refine again", marker: "<!-- dod-guard-refine-again -->" });

function refineRequests(comments) {
  return trustedRecords(comments, REFINE_REQUEST_KIND).map(({ commentId, body }) => ({
    commentId,
    reason: recordField(body, /^Reason: (.+)$/mu),
  }));
}

function renderRefineRequest({ reason }) {
  return [recordPrefix(REFINE_REQUEST_KIND), "", `Reason: ${reason}`].join("\n");
}

export { refineRequests, renderRefineRequest };
