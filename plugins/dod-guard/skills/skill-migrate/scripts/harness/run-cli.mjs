import { execFileSync } from "node:child_process";

// One CLI run took about 13 s in a full local run of test:dod-guard-skills on Windows, while the same case ran in
// well under a second alone. The limit is about twice that, so a loaded machine finishes and only a hung run stops.
const CLI_TIMEOUT_MS = 30_000;

// A run the time limit killed has no exit status and no output, so it is reported here by name. Left alone, the
// caller reads its empty output as JSON and fails with "Unexpected end of JSON input", which hides the cause.
function runScript(script, args, timeout = CLI_TIMEOUT_MS) {
  try {
    const stdout = execFileSync("node", [script, ...args], { encoding: "utf8", timeout });
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    if (error.code === "ETIMEDOUT") {
      throw new Error(`${script} timed out after ${timeout} ms and was killed (args: ${args.join(" ")})`, {
        cause: error,
      });
    }
    const { status: code, stdout = "", stderr = "" } = error;
    return { code, stdout, stderr };
  }
}

export { CLI_TIMEOUT_MS, runScript };
