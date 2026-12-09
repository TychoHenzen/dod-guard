// Brings a structured pull request's description up to date just before the merge: reads it and the
// issue that holds the criteria, writes only when they disagree with the handoff at the head, and
// reads the write back. Any failure stops with description_not_corrected, before the merge.
import { capProblem } from "../../../../lib/github-text.mjs";
import { sameRepository } from "../../../../lib/repository-identity.mjs";
import { stop } from "./completion-error.mjs";
import { correctedDescription, issueCriteria } from "./description-text.mjs";
import { errorMessage } from "./gh-runner.mjs";
import { closingReferences } from "./linked-issues.mjs";

const STOP_CODE = "description_not_corrected";
const RECOVERY = "Nothing merged. Fix the named cause, then run the helper again.";

function refuse(pullNumber, reason) {
  stop(STOP_CODE, `The description of pull request #${pullNumber} could not be corrected: ${reason}`, RECOVERY);
}

function comparable(text) {
  return String(text).replace(/\r\n/g, "\n").trimEnd();
}

// The issues the description closes that are not finalized children: one of them holds the criteria.
function parentCandidates({ repository, children }, body) {
  const own = closingReferences(body, repository).filter((ref) => sameRepository(ref.repository, repository));
  return [...new Set(own.map((ref) => ref.number))].filter((number) => !children.includes(number));
}

// With several candidates, the parent is the one whose every criterion has a matrix row.
function chooseParent(candidates, rows) {
  const proven = new Set(rows.map((row) => row.contract));
  let pool = candidates.filter(({ criteria }) => criteria.every(({ label }) => proven.has(label)));
  if (candidates.length === 1) {
    pool = candidates;
  }
  const matches = pool.filter(({ criteria }) => criteria.length > 0);
  if (matches.length === 1) {
    return matches[0];
  }
  return null;
}

function writeAndReadBack(api, pullNumber, body) {
  api.writePullBody(pullNumber, body);
  if (comparable(api.readPullBody(pullNumber)) !== comparable(body)) {
    refuse(pullNumber, "the description read back differs from the one written.");
  }
}

// Rows bound to another head prove nothing about this one, so a stale matrix stops here rather than
// uncheck every criterion of a description that may be right.
function correct({ api, repository, children, handoff, merge }) {
  const { checks, headSha, pullNumber } = merge;
  if (handoff.headSha !== headSha) {
    refuse(pullNumber, `the handoff matrix is for ${handoff.headSha}, not the head ${headSha}.`);
  }
  const current = api.readPullBody(pullNumber);
  const numbers = parentCandidates({ repository, children }, current);
  const read = numbers.map((number) => ({ number, criteria: issueCriteria(api.readIssueBody(number)) }));
  const parent = chooseParent(read, handoff.rows);
  if (parent === null) {
    refuse(pullNumber, "it closes no one issue whose acceptance criteria the handoff matrix proves.");
  }
  const facts = { checks, criteria: parent.criteria, headSha, issueNumber: parent.number, rows: handoff.rows };
  const body = correctedDescription(current, facts);
  if (body === null) {
    return;
  }
  const tooLong = capProblem("prBody", body, "the corrected description");
  if (tooLong !== null) {
    refuse(pullNumber, tooLong);
  }
  writeAndReadBack(api, pullNumber, body);
}

function syncDescription(request) {
  try {
    correct(request);
  } catch (error) {
    if (error.code === STOP_CODE) {
      throw error;
    }
    refuse(request.merge.pullNumber, errorMessage(error));
  }
}

export { syncDescription };
