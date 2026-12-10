// A pull request in TychoHenzen/dod-guard whose description closes its own #12 and TychoHenzen/other#84, for the
// tests of which issues the merge helper records completion on. Issue #1413.
// biome-ignore-all lint/correctness/noNodejsModules: temp files are part of the test harness
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { HEAD, MERGE, PULL } from "../closure-legacy.fake-gh.mjs";
import { recordComments } from "../closure-records.mjs";
import { FixtureClient, pull } from "../complete-pr.test-support.mjs";
import { createCompletionRecorder } from "../completion-recorder.mjs";
import { readLinkedIssues } from "../linked-issues.mjs";
import { fakeGitHub } from "./closure-fake-github.mjs";

// One folder per test file holds every handoff file it writes. The test run fails on any temp folder left
// behind, so the folder is removed once the file's tests finish.
const directory = mkdtempSync(join(tmpdir(), "cross-repository-merge-"));
let handoffCount = 0;

after(() => {
  rmSync(directory, { force: true, recursive: true });
});

const readyPull = (repository) => pull({ headRepository: repository, headSha: HEAD, isDraft: false, number: PULL });
const mergedPull = (repository) => ({ ...readyPull(repository), mergeCommitSha: MERGE, state: "MERGED" });

const OWN = "TychoHenzen/dod-guard";
const OTHER = "TychoHenzen/other";
const OWN_ISSUE = 12;
// The other repository's issue, and the unrelated issue of the same number in the own repository.
const SHARED_NUMBER = 84;

const reply = (data) => ({ status: 0, stderr: "", stdout: JSON.stringify(data) });

// Answers the linked-issue reads of a pull request whose description is body: each issue of its own repository
// reads closed. A read of any other repository fails as gh fails on a repository the run cannot read, so a passing
// test shows that another repository's issue was never read and its state never decided anything.
function closingRunner(repository, body) {
  const pullEndpoint = `repos/${repository}/pulls/${PULL}`;
  return (args) => {
    const endpoint = args.at(-1);
    if (endpoint === pullEndpoint) {
      return reply({ body });
    }
    if (endpoint === `${pullEndpoint}/commits?per_page=100`) {
      return reply([[]]);
    }
    if (endpoint.startsWith(`repos/${repository}/issues/`)) {
      return reply({ state: "closed", url: "issue" });
    }
    return { status: 1, stderr: "gh: Not Found (HTTP 404)", stdout: "" };
  };
}

// A client in repository whose pull request description is body. It merges at HEAD as MERGE, or has already merged.
// It reads the description with the real linked-issue reader, so each test starts from the closing references
// rather than from issues already sorted by repository.
function mergingClient(repository, body, { alreadyMerged = false } = {}) {
  const pulls = [mergedPull(repository)];
  if (!alreadyMerged) {
    // Open ready reads until the merge, as in the pre-mutation gate's rerun case.
    pulls.unshift(readyPull(repository), readyPull(repository), readyPull(repository));
  }
  const refs = [{ sha: HEAD }, null];
  const client = new FixtureClient({
    clientRepository: repository,
    pulls,
    refs,
    repository: { nameWithOwner: repository },
  });
  const runner = closingRunner(repository, body);
  client.getLinkedIssues = (pullNumber) => readLinkedIssues(repository, pullNumber, runner);
  return client;
}

// The own repository holds #12 and an unrelated #84, so a record written on #84 by number alone would land.
function ownRepository() {
  const issue = (number) => ({ number, comments: [] });
  return fakeGitHub({ items: [], issues: [issue(OWN_ISSUE), issue(SHARED_NUMBER)], pullRequests: [] });
}

// The structured route's record step, built from a handoff file as --handoff-file builds it. The checks it runs
// before the merge are left out: they read the description, which these tests do not hold.
function structuredRecord(runner) {
  handoffCount += 1;
  const path = join(directory, `handoff-${handoffCount}.md`);
  const rows = JSON.stringify([{ id: "AC-01", status: "pass" }]);
  writeFileSync(path, `## Implementation handoff\n\n## Acceptance matrix\n\n\`\`\`json\n${rows}\n\`\`\`\n`, "utf8");
  const request = { children: [], handoffFile: path, ordinary: false, repository: OWN };
  return { record: createCompletionRecorder(request, runner).record };
}

const records = (github, number) => recordComments(github.state.issues.get(number).comments, "completion");

const commentWrites = (github, number) =>
  github.calls.filter((args) => args.includes("POST") && args.includes(`repos/${OWN}/issues/${number}/comments`));

export { commentWrites, mergingClient, OTHER, OWN, OWN_ISSUE, ownRepository, records, SHARED_NUMBER, structuredRecord };
