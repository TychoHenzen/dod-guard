// Reads a run-detached state directory for the pid-file tests: the pid file itself, and what a run that
// never wrote exit-code left behind.
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import fs from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import path from "node:path";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import process from "node:process";

const STDERR_PREVIEW_CHARS = 300;

function readPid(pidFile) {
  try {
    return fs.readFileSync(pidFile, "utf8");
  } catch (error) {
    return `unreadable ${error.code}`;
  }
}

function readStderrPreview(stateDir) {
  try {
    return fs.readFileSync(path.join(stateDir, "stderr.log"), "utf8").slice(0, STDERR_PREVIEW_CHARS);
  } catch {
    return "";
  }
}

// The pid file's second line is the supervisor's pid; a missing file or a line that is not a pid reads as none.
function supervisorPid(stateDir) {
  const pid = Number.parseInt(readPid(path.join(stateDir, "pid")).split("\n")[1], 10);
  if (Number.isInteger(pid) && pid > 0) {
    return pid;
  }
  return null;
}

// EPERM means the process exists and belongs to someone else, so it is alive.
function liveness(pid) {
  try {
    process.kill(pid, 0);
    return "alive";
  } catch (error) {
    if (error.code === "EPERM") {
      return "alive";
    }
    return "dead";
  }
}

function presence(file) {
  if (fs.existsSync(file)) {
    return "present";
  }
  return "absent";
}

// Names what a run that never wrote exit-code left behind, so a failure shows which of the launcher,
// the rename or the supervisor stalled.
function describeStall(stateDir) {
  const tmp = presence(path.join(stateDir, "exit-code.tmp"));
  const stderr = JSON.stringify(readStderrPreview(stateDir));
  const pid = supervisorPid(stateDir);
  let supervisor = "none";
  if (pid !== null) {
    supervisor = `${pid} ${liveness(pid)}`;
  }
  return `exit-code.tmp ${tmp}; stderr.log ${stderr}; supervisor pid ${supervisor}`;
}

export { describeStall, readPid };
