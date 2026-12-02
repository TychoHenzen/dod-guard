// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import fs from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This shipped command runs in Node.
import process from "node:process";

const PID_LINE = /^\d+$/;

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

// One pid per newline-ended line: the launcher's claim, then the supervisor. The last whole line names
// the owner; a tail with no newline yet is an append in progress and is skipped.
function recordedPid(pidFile) {
  const lines = readText(pidFile).split("\n");
  lines.pop();
  const last = lines.at(-1) ?? "";
  const pid = Number.parseInt(last, 10);
  if (PID_LINE.test(last) && pid > 0) {
    return pid;
  }
  return null;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but belongs to another user, so it is still alive.
    return error.code === "EPERM";
  }
}

function livePid(pidFile) {
  const pid = recordedPid(pidFile);
  if (pid !== null && isAlive(pid)) {
    return pid;
  }
  return null;
}

export { livePid, printJson, readText, recordedPid };
