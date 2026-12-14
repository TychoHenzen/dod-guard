// The handoff rule of resume-state.mjs: what the newest handoff by the author says about the branch tip. Pure: the
// post-push proof reaches it only through the optional `proveHandoff` reader its caller hands it, which it calls only
// once a handoff names the tip.
//   live-handoff:  the proof passes, or it reports only failing or unproven rows, so submit-draft-pr owns the issue and
//                  routes any fix.
//   stale-handoff: the proof reports a line that names a planned row or a row or lens bound to another head, so the
//                  handoff was written against another issue body or head, and next-ticket rebuilds it at the tip.
import { isBy, isHandoff } from "../../../lib/comment-rules.mjs";
import { readHandoffMatrix } from "../../../lib/handoff-matrix.mjs";
import { latest } from "../../../lib/step-plan-comments.mjs";
import { isTipPrefix } from "./resume-state-replaced.mjs";

// The two kinds of post-push line that "Structured-work convergence" in submit-draft-pr calls a stale handoff: the
// handoff's rows disagree with the issue body's planned rows, or a row or lens was observed at another head.
const STALE_LINES = [/\bplanned row\b/u, /\bis bound to .+, expected \S+$/u];

const isStaleLine = (line) => STALE_LINES.some((pattern) => pattern.test(line));

function namesTip(handoff, tip) {
  const head = readHandoffMatrix(handoff.body).headSha;
  return typeof head === "string" && isTipPrefix(head, tip);
}

// One stale line is enough: a row planned after the push also brings lines such as "missing passing acceptance row
// for AC-6", which the rebuild clears with it. A failing row the rebuild copies is reported again once the rebuilt
// handoff names every planned row at the tip, and that report routes the fix.
function isStale(proof) {
  return proof.outcome === "actionable remainder" && proof.remainder.some(isStaleLine);
}

function liveReason(named, proof) {
  if (proof.outcome === "verified") {
    return `${named} and passes the post-push proof`;
  }
  return `${named}, and the post-push proof reports ${proof.outcome}: ${proof.remainder[0]}`;
}

function newestOwnHandoff(comments, login) {
  return latest(comments.filter((comment) => isHandoff(comment) && isBy(comment, login)));
}

// `proveHandoff(text)` runs the post-push proof on a handoff's text at the tip and returns {outcome, remainder}. A
// caller that holds no issue body passes none and reads a handoff that names the tip as live-handoff: the pbi
// workflow's assess and handoff steps, in their own repository, call classify that way and run the proof themselves.
function handoffState({ comments, login, tip, proveHandoff }) {
  const handoff = newestOwnHandoff(comments, login);
  if (handoff === undefined || !namesTip(handoff, tip)) {
    return;
  }
  const named = `handoff comment ${handoff.id} names the branch tip ${tip}`;
  if (proveHandoff === undefined) {
    return { state: "live-handoff", reason: named };
  }
  const proof = proveHandoff(handoff.body);
  if (!isStale(proof)) {
    return { state: "live-handoff", reason: liveReason(named, proof) };
  }
  const reason = `${named}, but the post-push proof shows it was written against another issue body or head`;
  return { state: "stale-handoff", reason, remainder: proof.remainder };
}

export { handoffState };
