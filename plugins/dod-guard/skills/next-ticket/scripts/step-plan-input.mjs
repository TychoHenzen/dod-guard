// Reads the --plans file of handoff-proof.mjs refinement and runs its proxy checks over the checkout at --root.
import { readStepPlans } from "../../../lib/step-plan-parse.mjs";
import { searchPlans } from "../../../lib/step-plan-search.mjs";
import { readText, UsageError } from "./handoff-proof-files.mjs";

const NO_HEADING = "--plans file holds no '## Step plan: <task-id>' heading";
const ROOT_WITHOUT_PLANS = "--root only applies with --plans";
const PLANS_WITHOUT_ROOT = "--plans needs --root=<dir>, the checkout the plans' paths resolve in";

// A run with no --plans file has no plan set, so --root has nothing to apply to.
function withoutPlans(root) {
  if (root !== undefined) {
    throw new UsageError(ROOT_WITHOUT_PLANS);
  }
}

// Returns { plans, unreadable }: the parsed plans with each proxy's search result, and the heading lines no plan
// is read from. Returns undefined when no --plans file was given, so the proof judges no plan and no missing one.
// A file whose only heading is an unreadable one still reaches the proof, which names that line.
function readPlans({ plans: file, root }) {
  if (file === undefined) {
    return withoutPlans(root);
  }
  if (root === undefined) {
    throw new UsageError(PLANS_WITHOUT_ROOT);
  }
  const { plans, unreadable } = readStepPlans(readText(file, "plans"));
  if (plans.length === 0 && unreadable.length === 0) {
    throw new UsageError(NO_HEADING);
  }
  return { plans: searchPlans(plans, root), unreadable };
}

export { readPlans };
