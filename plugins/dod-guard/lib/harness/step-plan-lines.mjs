// Reads a one-task step plan from its record lines, for tests of how a File or Proxy check line is read.
import { parseStepPlans } from "../step-plan-parse.mjs";

const plansOf = (...lines) => parseStepPlans(["## Step plan: T1", "Commit: fix: a (#1)", ...lines].join("\n"));
const filesOf = (...lines) => plansOf(...lines)[0].files;
const errorsOf = (...lines) => plansOf(...lines)[0].errors;
const withResult = (plan, result) => ({ ...plan, proxies: plan.proxies.map((proxy) => ({ ...proxy, result })) });

export { errorsOf, filesOf, plansOf, withResult };
