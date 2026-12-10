// The merge loop around a structured pull request for the description tests: the recorder the helper
// builds from --handoff-file, a gh runner that holds the description, and a client that merges.
// biome-ignore-all lint/correctness/noNodejsModules: temp files are part of the test harness
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { completePullRequest } from "../complete-pr.mjs";
import { FixtureClient, immediateOptions, pull } from "../complete-pr.test-support.mjs";
import { createCompletionRecorder } from "../completion-recorder.mjs";
import { ISSUE_BODY, ISSUE_NUMBER, MERGED_HEAD, matrixRows } from "./described-pull.mjs";

const PATCH_BODY = "body=";
const ISSUE_PATH = /issues\/(\d+)$/;
const RUN_PATH = /actions\/runs\/(\d+)$/;
// One folder per test file holds every handoff file it writes. The test run fails on any temp
// folder left behind, so the folder is removed once the file's tests finish.
const handoffDirectory = mkdtempSync(join(tmpdir(), "described-merge-"));
let handoffCount = 0;

after(() => {
  rmSync(handoffDirectory, { force: true, recursive: true });
});

// A gh runner for the pull request, its issue and its workflow runs. state.body is the stored
// description, and write replaces the update, so a test can refuse it or change what is stored.
// state.runReads lists the run ids read, in order.
export function describedRunner({ body, issues = { [ISSUE_NUMBER]: ISSUE_BODY }, runs = {}, write }) {
  const state = { body, runReads: [], writes: 0 };
  const store = (text) => {
    state.body = text;
  };
  const respond = (data) => ({ status: 0, stdout: JSON.stringify(data), stderr: "" });
  const runner = (args) => {
    const sent = args.find((arg) => arg.startsWith(PATCH_BODY));
    if (sent !== undefined) {
      state.writes += 1;
      (write ?? store)(sent.slice(PATCH_BODY.length), store);
      return respond({});
    }
    const issue = ISSUE_PATH.exec(args.at(-1));
    if (issue) {
      return respond({ body: issues[issue[1]] });
    }
    const run = RUN_PATH.exec(args.at(-1));
    if (run) {
      state.runReads.push(run[1]);
      const found = runs[run[1]] ?? {};
      if (found instanceof Error) {
        return { status: 1, stdout: "", stderr: found.message };
      }
      return respond(found);
    }
    return respond({ body: state.body });
  };
  return { runner, state };
}

// The structured recorder, with the completion record it would post after the merge stubbed out.
export function structuredCompletion({ head = MERGED_HEAD, rows = matrixRows(), children = [], runner }) {
  handoffCount += 1;
  const path = join(handoffDirectory, `handoff-${handoffCount}.md`);
  const matrix = JSON.stringify({ headSha: head, rows });
  writeFileSync(path, `## Implementation handoff\n\n## Acceptance matrix\n\n\`\`\`json\n${matrix}\n\`\`\`\n`, "utf8");
  const request = { children, handoffFile: path, ordinary: false, repository: "owner/repo" };
  return { ...createCompletionRecorder(request, runner), record: () => ({ records: [] }) };
}

// A client whose pull request sits at the merged head and merges once asked; mergedBody is the
// description at that moment.
export class MergingClient extends FixtureClient {
  constructor(state) {
    const ready = () => pull({ headSha: MERGED_HEAD, isDraft: false });
    const merged = { ...ready(), mergeCommitSha: "merge-1", state: "MERGED" };
    super({ pulls: [ready(), ready(), ready(), merged], refs: [{ sha: MERGED_HEAD }, null] });
    this.state = state;
    this.mergedBody = null;
  }

  mergePullRequest(number, headSha) {
    super.mergePullRequest(number, headSha);
    this.mergedBody = this.state.body;
  }

  merges() {
    return this.calls.filter(([call]) => call === "mergePullRequest").length;
  }
}

// One run's parts: a client, the structured recorder over a runner holding body, and the runner's
// state. completion and runner carry the overrides for structuredCompletion and describedRunner.
export function describedMerge(body, { completion = {}, runner = {} } = {}) {
  const held = describedRunner({ body, ...runner });
  const recorder = structuredCompletion({ runner: held.runner, ...completion });
  return { client: new MergingClient(held.state), completion: recorder, state: held.state };
}

// Runs the merge loop and returns the description the merge saw.
export async function mergeWith(completion, client) {
  const options = { ...immediateOptions, completion, pushedHead: MERGED_HEAD };
  await completePullRequest(client, options);
  return client.mergedBody;
}
