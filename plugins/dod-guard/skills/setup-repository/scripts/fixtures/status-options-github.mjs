// A fake GitHub for the status-options command tests: the linked-Project
// read, the Project fields read, and the one Status options write, with the
// options a write leaves behind. Biome skips fixtures/, so lines wrap by hand.
import { isLinkedProjectRead } from "../../../../lib/linked-project-read.mjs";
import {
  linkedProjectNode,
  linkedProjectsReply,
} from "../../../complete-pr/scripts/lib/closure-snapshot.test-support.mjs";
import { runGh } from "../../../complete-pr/scripts/lib/gh-runner.mjs";
import {
  failed,
  ok,
} from "../../../complete-pr/scripts/lib/fixtures/rest-shapes.mjs";
import { runCli } from "../status-options.mjs";

const DEFAULTS = [
  ["t1", "Todo"],
  ["p1", "In Progress"],
  ["d1", "Done"],
];
const FIELD_ID = "PVTSSF_status";
const REPOSITORY = "TychoHenzen/write-off";
const FIELDS_SUFFIX = "/fields?per_page=100";
const WRITE_OK = ok({
  data: { updateProjectV2Field: { projectV2Field: { id: FIELD_ID } } },
});

const titleField = {
  id: 1,
  node_id: "PVTF_title",
  name: "Title",
  data_type: "title",
};

function statusField(options) {
  return {
    id: 7,
    node_id: FIELD_ID,
    name: "Status",
    data_type: "single_select",
    options: options.map(([id, raw]) => ({ id, name: { raw, html: raw } })),
  };
}

function replyTo(state, args) {
  if (isLinkedProjectRead(args)) return linkedProjectsReply([state.project]);
  if (!String(args.at(-1)).endsWith(FIELDS_SUFFIX)) return failed("no route");
  state.fieldReads += 1;
  if (state.failFields) return failed("gh: HTTP 502");
  return ok([[titleField, statusField(state.options)]]);
}

function applyWrite(state, request) {
  const sent = JSON.parse(request.input).variables.options;
  state.options = sent.map(({ id, name }, index) => [
    state.keepIds && id !== undefined ? id : `new${index}`,
    name,
  ]);
}

function fakeGitHub(overrides = {}) {
  const state = {
    options: DEFAULTS,
    project: linkedProjectNode(15),
    keepIds: true,
    writeApplies: true,
    writeResult: WRITE_OK,
    failFields: false,
    fieldReads: 0,
    writes: [],
    ...overrides,
  };
  const read = (args, accepted = [0]) =>
    runGh(args, accepted, () => replyTo(state, args));
  const write = (request) => {
    state.writes.push(request);
    if (state.writeApplies) applyWrite(state, request);
    return state.writeResult;
  };
  return { state, read, write };
}

function runAgainst(argv, github) {
  let out = "";
  let err = "";
  const stdout = { write: (text) => void (out += text) };
  const stderr = { write: (text) => void (err += text) };
  const code = runCli(argv, {
    read: github.read,
    write: github.write,
    stdout,
    stderr,
  });
  return { code, report: out ? JSON.parse(out) : null, stderr: err };
}

const sync = (github) => runAgainst([`--repository=${REPOSITORY}`], github);

export { DEFAULTS, FIELD_ID, fakeGitHub, REPOSITORY, runAgainst, sync };
