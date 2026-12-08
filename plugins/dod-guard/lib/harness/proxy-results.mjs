// A fixture of source, installed, generated and report files, and the result of one "alpha" proxy check over a
// fixture repository, read at its main ref and from its checkout.
import { gitTree } from "../step-plan-git.mjs";
import { searchPlans, searchPlansIn } from "../step-plan-search.mjs";

const PROXY_FILES = Object.freeze({
  "lib/a.mjs": "alpha\n",
  "lib/b.mjs": "beta alpha\n",
  "other/d.mjs": "alpha\n",
  "node_modules/x/c.mjs": "alpha\n",
  "dist/bundle.js": "alpha\n",
  ".quality/report.json": "alpha\n",
  "coverage/lcov.info": "alpha\n",
});

function resultOf(search, scope) {
  const plan = { task: "T1", files: [], errors: [], moves: [], proxies: [{ pattern: "alpha", scope }] };
  return search([plan])[0].proxies[0].result;
}

const overRef = (root, scope) => resultOf((plans) => searchPlansIn(plans, gitTree(root, "main")), scope);
const overCheckout = (root, scope) => resultOf((plans) => searchPlans(plans, root), scope);

export { overCheckout, overRef, PROXY_FILES };
