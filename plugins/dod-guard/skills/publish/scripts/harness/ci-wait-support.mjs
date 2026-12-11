import { main } from "../ci-wait.mjs";

export const SHA = "a".repeat(40);
export const REPOSITORY = "TychoHenzen/dod-guard";
export const NOW = Date.parse("2026-11-11T21:11:41Z");
const MINUTE = 60_000;

export function checks(list) {
  return JSON.stringify({ check_runs: list });
}

export function checkRun(id, status, conclusion = null) {
  return { id, name: "build-test", status, conclusion };
}

export const minutesAgo = (minutes) => new Date(NOW - minutes * MINUTE).toISOString().replace(".000Z", "Z");

// One first-attempt workflow run at SHA, created `age` minutes before NOW.
export function workflowRun(id, status, age) {
  const createdAt = minutesAgo(age);
  return { id, name: "CI", status, head_sha: SHA, created_at: createdAt, run_started_at: createdAt };
}

// The second attempt of a queued run created `age` minutes before NOW and
// restarted `restartAge` minutes before NOW. A rerun keeps created_at.
export function restartedRun(id, age, restartAge) {
  return { ...workflowRun(id, "queued", age), run_attempt: 2, run_started_at: minutesAgo(restartAge) };
}

export function runs(list) {
  return JSON.stringify({ workflow_runs: list });
}

export function fakeGh(responses) {
  const calls = [];
  async function gh(args) {
    calls.push(args);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  }
  return { gh, calls };
}

// Runs ci-wait's main against canned gh responses with a fixed clock.
export async function runMain(responses, argv) {
  const { gh, calls } = fakeGh(responses);
  const printed = [];
  const sleeps = [];
  const io = { gh, now: () => NOW, sleep: async (ms) => sleeps.push(ms), print: (line) => printed.push(line) };
  const code = await main(argv, io);
  return { code, printed, calls, sleeps };
}
