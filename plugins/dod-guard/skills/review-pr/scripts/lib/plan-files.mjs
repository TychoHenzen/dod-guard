// biome-ignore lint/correctness/noNodejsModules: This skill helper runs under Node.js.
import { writeFileSync } from "node:fs";
import { readJsonFile } from "../../../../lib/read-text.mjs";

function planArray(path) {
  const plan = readJsonFile(path);
  if (!Array.isArray(plan)) {
    throw new Error(`The review plan in ${path} must be a JSON array`);
  }
  return plan;
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export { planArray, writeJson };
