#!/usr/bin/env node
// Adds the Backlog status to the linked Project's Status field and reads the options back.
// biome-ignore lint/correctness/noNodejsModules: This CLI reads its own process streams and path.
import process from "node:process";
// biome-ignore lint/correctness/noNodejsModules: This CLI compares its own file URL.
import { pathToFileURL } from "node:url";
import { parseArgs } from "../../../lib/args.mjs";
import { resolveLinkedProject } from "../../../lib/linked-project.mjs";
import { REPOSITORY_NAME } from "../../../lib/repository-identity.mjs";
import { runGh } from "../../complete-pr/scripts/lib/gh-runner.mjs";
import { buildProjectFieldsCommand } from "../../complete-pr/scripts/lib/project-status-commands.mjs";
import { parseArrayResponse } from "../../complete-pr/scripts/lib/project-status-fields.mjs";
import { listStatusOptions } from "../../complete-pr/scripts/lib/project-status-options.mjs";
import { planStatusOptions, readbackProblems } from "./status-options-plan.mjs";
import { attemptWrite, sendWrite } from "./status-options-send.mjs";

const USAGE = [
  "usage: status-options.mjs --repository=<owner/name>",
  "exit 0: the Status options hold the four workflow statuses, JSON on stdout",
  "exit 1: refused, nothing written, JSON on stdout",
  "exit 2: bad arguments or a failure, message on stderr",
].join("\n");

function repositoryOf(argv) {
  const args = parseArgs(argv);
  const keys = Object.keys(args ?? {});
  const named = keys.length === 1 && keys[0] === "repository";
  return named && REPOSITORY_NAME.test(args.repository) ? args.repository : null;
}

function readbackOf(project, plan, read) {
  const { ownerLogin: owner, number: projectNumber } = project;
  const options = listStatusOptions({ owner, projectNumber, statusFieldId: plan.fieldId, commandRunner: read });
  return { options, problems: readbackProblems(options, plan.keptIds) };
}

function verify(project, plan, io) {
  const failure = plan.action === "write" ? attemptWrite(plan, io.write) : null;
  const { options, problems } = readbackOf(project, plan, io.read);
  if (problems.length > 0) {
    const written = failure === null ? "" : `write failed: ${failure}; `;
    throw new Error(`${written}readback: ${problems.join("; ")}`);
  }
  return options;
}

function refusal(repository, reason) {
  return { code: 1, report: { outcome: "refused", repository, reason } };
}

function sync(repository, io) {
  const linked = resolveLinkedProject(repository, io.read);
  if (linked.outcome !== "resolved") return refusal(repository, `linked Project: ${linked.outcome}`);
  const [project] = linked.projects;
  const fields = parseArrayResponse(
    io.read(buildProjectFieldsCommand(project.ownerLogin, project.number)),
    "Project fields",
  );
  const plan = planStatusOptions(project, fields);
  if (plan.action === "refuse") return refusal(repository, plan.reason);
  const options = verify(project, plan, io);
  const { ownerLogin, number, title } = project;
  const outcome = plan.action === "write" ? "updated" : "unchanged";
  const report = { outcome, repository, project: { ownerLogin, number, title }, statusFieldId: plan.fieldId, options };
  return { code: 0, report };
}

function runCli(argv, io = {}) {
  const { read = runGh, write = sendWrite, stdout = process.stdout, stderr = process.stderr } = io;
  const repository = repositoryOf(argv);
  if (repository === null) return fail(stderr, USAGE);
  try {
    const { code, report } = sync(repository, { read, write });
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return code;
  } catch (error) {
    return fail(stderr, `status-options failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function fail(stderr, message) {
  stderr.write(`${message}\n`);
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCli(process.argv.slice(2));
}

export { runCli };
