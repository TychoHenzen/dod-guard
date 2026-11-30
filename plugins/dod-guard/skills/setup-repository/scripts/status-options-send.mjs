// Sends the one Status options write through gh. The command injects this, so its tests never start gh.
// biome-ignore lint/correctness/noNodejsModules: This adapter invokes the local GitHub CLI from Node.
import { spawnSync } from "node:child_process";
import { isStatusOptionsWrite, statusOptionsWriteRequest } from "../../../lib/status-options-write.mjs";

function sendWrite(request) {
  const options = { input: request.input, encoding: "utf8", windowsHide: true };
  const result = spawnSync("gh", request.args, options);
  if (result.error) throw result.error;
  return result;
}

function failureText(result) {
  if (result.status === 0) return null;
  return result.stderr?.trim() || result.stdout?.trim() || `gh exited ${result.status}`;
}

// Returns null when the write succeeded, else why it did not. Never retries: the readback decides.
function attemptWrite(plan, write) {
  const request = statusOptionsWriteRequest(plan.fieldId, plan.options);
  if (!isStatusOptionsWrite(request)) {
    throw new Error("the planned write is not the documented status options write");
  }
  try {
    return failureText(write(request));
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export { attemptWrite, sendWrite };
