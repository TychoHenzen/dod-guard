// Scope explicit proof to the one reviewed issue; do not admit unrelated repairs.
import { bodyOnlyClose } from "./closure-body-only.mjs";
import { addHold, admitClose } from "./closure-holds.mjs";
import { statusRepairs } from "./closure-plan-repairs.mjs";

function planBodyOnly(context, evidence) {
  const result = bodyOnlyClose(context, evidence);
  if (context.holds.some((hold) => hold.issue === null))
    result.error = "body-only closure refused: global snapshot hold";
  if (result.error) {
    addHold(context, result.number, [result.error]);
    return [];
  }
  if (result.close) admitClose(context, result.close);
  return statusRepairs(context).filter((entry) => entry.issue === result.number);
}

export { planBodyOnly };
