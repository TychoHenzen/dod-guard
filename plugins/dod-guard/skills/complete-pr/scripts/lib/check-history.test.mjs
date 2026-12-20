// biome-ignore-all lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
import assert from "node:assert/strict";
import test from "node:test";
import { checksRunBefore, createCheckHistory } from "./check-history.mjs";

const WINDOW = 20;
const START_OF = /sha=c(\d+)/u;
const COMMIT_OF = /commits\/(c\d+)\//u;
const SMALL_BUDGET = 7;
const SHARED_BUDGET = 10;

const reply = (value) => ({ stderr: "", status: 0, stdout: JSON.stringify(value) });

// A base branch of `length` commits named c0 (newest) to c<length-1>. Only the commit named in `ranOn`
// carries a check run, named "quality-guard". `calls` records every endpoint the scan reads.
function branchRunner({ length, ranOn = null }) {
  const calls = [];
  const runner = (args) => {
    const endpoint = args.find((value) => typeof value === "string" && value.startsWith("repos/"));
    calls.push(endpoint);
    if (endpoint.includes("/commits?sha=")) {
      const start = Number(START_OF.exec(endpoint)[1]);
      const shas = Array.from({ length: Math.min(WINDOW, length - start) }, (_, index) => ({
        sha: `c${start + index}`,
      }));
      return reply(shas);
    }
    if (endpoint.includes("/check-runs?")) {
      const [, sha] = COMMIT_OF.exec(endpoint);
      const run = { app: { id: 15_368 }, head_sha: sha, name: "quality-guard" };
      return reply({ check_runs: [run].filter(() => sha === ranOn) });
    }
    return reply({ statuses: [] });
  };
  return { calls, runner };
}

test("two pull requests whose windows overlap read each shared commit once", () => {
  const { calls, runner } = branchRunner({ length: 40 });
  const history = createCheckHistory();
  checksRunBefore("owner/repo", { baseSha: "c0", names: ["quality-guard"], history }, runner);
  const afterFirst = calls.length;
  checksRunBefore("owner/repo", { baseSha: "c0", names: ["quality-guard"], history }, runner);
  assert.equal(calls.length, afterFirst);
});

test("a scan that spends the shared budget keeps every unseen check as already running", () => {
  const { calls, runner } = branchRunner({ length: 20 });
  const history = createCheckHistory(SMALL_BUDGET);
  const seen = checksRunBefore("owner/repo", { baseSha: "c0", names: ["quality-guard"], history }, runner);
  assert.deepEqual([...seen], ["quality-guard"]);
  assert.ok(calls.length <= SMALL_BUDGET, `made ${calls.length} reads on a budget of ${SMALL_BUDGET}`);
});

test("the budget is shared, so a later pull request cannot read past what an earlier one spent", () => {
  const { calls, runner } = branchRunner({ length: 60 });
  const history = createCheckHistory(SHARED_BUDGET);
  checksRunBefore("owner/repo", { baseSha: "c0", names: ["quality-guard"], history }, runner);
  checksRunBefore("owner/repo", { baseSha: "c20", names: ["quality-guard"], history }, runner);
  checksRunBefore("owner/repo", { baseSha: "c40", names: ["quality-guard"], history }, runner);
  assert.ok(calls.length <= SHARED_BUDGET, `made ${calls.length} reads on a budget of ${SHARED_BUDGET}`);
});

test("a scan inside the budget that finds nothing still reports the check as not yet existing", () => {
  const { runner } = branchRunner({ length: 3 });
  const seen = checksRunBefore("owner/repo", { baseSha: "c0", names: ["quality-guard"] }, runner);
  assert.deepEqual([...seen], []);
});
