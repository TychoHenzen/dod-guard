import assert from "node:assert/strict";
import test from "node:test";
import { readCiWorkflowRunJobCount } from "./ci-workflow.mjs";
import { okResponse } from "./github-client.test-support.mjs";

const TOTAL_COUNT_PATTERN = /total_count/;
const JOBS_RUN = 12;
const JOB_COUNT = 3;

// The reader asks for one job per page, so GitHub lists at most the first job while total_count counts them all.
function jobsResponse(totalCount) {
  const jobs = [{ id: 1 }].slice(0, totalCount);
  // biome-ignore lint/style/useNamingConvention: object keys mirror the GitHub REST field names.
  return okResponse(JSON.stringify({ total_count: totalCount, jobs }));
}

test("reads the job count of one run from total_count, not from the jobs it lists", () => {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    return jobsResponse(JOB_COUNT);
  };

  assert.equal(readCiWorkflowRunJobCount("owner/repo", JOBS_RUN, runner), JOB_COUNT);
  assert.deepEqual(calls, [["api", `repos/owner/repo/actions/runs/${JOBS_RUN}/jobs?per_page=1`]]);
});

test("reads a count of zero for a run that started no job", () => {
  const runner = () => jobsResponse(0);

  assert.equal(readCiWorkflowRunJobCount("owner/repo", JOBS_RUN, runner), 0);
});

test("fails closed when the jobs response has no job count or the run has no integer id", () => {
  const noCount = () => okResponse(JSON.stringify({ jobs: [] }));
  const neverCalled = () => assert.fail("no read may start without a run id");

  assert.throws(() => readCiWorkflowRunJobCount("owner/repo", JOBS_RUN, noCount), {
    code: "github_response_shape",
    message: TOTAL_COUNT_PATTERN,
  });
  for (const runId of [undefined, null, "7", Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readCiWorkflowRunJobCount("owner/repo", runId, neverCalled), {
      code: "github_response_shape",
    });
  }
});
