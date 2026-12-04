// Runs the proxy checks of parsed step plans over a checkout. Reading files is the only side effect.
// biome-ignore-all lint/correctness/noNodejsModules: next-ticket runs this module under Node.js to read a checkout
import { readFileSync } from "node:fs";
import path from "node:path";
import { filesUnder } from "./step-plan-walk.mjs";

// A tree lists the files under a scope and reads one of them. The checkout on
// disk is one tree; step-plan-git.mjs offers a ref of a git repository as another.
function fsTree(root) {
  return {
    filesUnder: (scope) => filesUnder(root, scope),
    read: (file) => readFileSync(path.join(root, file), "utf8"),
  };
}

function checkFile(regex, tree, file) {
  try {
    return { file, hit: regex.test(tree.read(file)) };
  } catch (error) {
    return { file, problem: `cannot read ${file}: ${error.code ?? error.message}` };
  }
}

function searchOne(proxy, tree) {
  const regex = new RegExp(proxy.pattern, "mu");
  const { files, problems } = tree.filesUnder(proxy.scope);
  const checks = files.map((file) => checkFile(regex, tree, file));
  // Sorted because directory order differs between file systems and the hits are compared as a list.
  const hits = checks
    .filter((check) => check.hit)
    .map((check) => check.file)
    .sort();
  const unread = checks.flatMap((check) => check.problem ?? []);
  return { searched: files.length, hits, problems: [...problems, ...unread] };
}

function searchPlansIn(plans, tree) {
  return plans.map((plan) => ({
    ...plan,
    proxies: plan.proxies.map((proxy) => ({ ...proxy, result: searchOne(proxy, tree) })),
  }));
}

function searchPlans(plans, root) {
  return searchPlansIn(plans, fsTree(root));
}

export { searchPlans, searchPlansIn };
