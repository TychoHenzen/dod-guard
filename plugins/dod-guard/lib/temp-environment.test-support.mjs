import process from "node:process";

// The temp-location variables a test copies into an env it builds from
// scratch. npm test points them at a per-run temp root
// (scripts/ci/run-with-temp-root.mjs), and a child that loses them writes its
// temp files outside that root, where the leftover check cannot see them.
const TEMP_VARIABLES = ["TEMP", "TMP", "TMPDIR"];

export function tempEnvironment(env = process.env) {
  return Object.fromEntries(TEMP_VARIABLES.filter((name) => env[name] !== undefined).map((name) => [name, env[name]]));
}
