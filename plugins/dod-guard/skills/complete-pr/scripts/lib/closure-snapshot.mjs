// The closure snapshot that standards/project-workflow.md defines, built from
// GitHub REST GET requests plus two read-only GraphQL reads that REST cannot
// answer: the linked Project, and the Project's archived items. Every read goes
// through one injected runner in gh-runner's convention, so the tests answer the
// same calls from fixtures. The shaping functions take data already read and return
// snapshot records; nothing here writes to GitHub.
import { renameSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";
import { sameRepository } from "./project-reads.mjs";
import { archivedKeys } from "./snapshot-archived.mjs";
import { branchRecords, readOpenPulls } from "./snapshot-branches.mjs";
import { readPages } from "./snapshot-failure.mjs";
import { projectFields } from "./snapshot-fields.mjs";
import { issueRecord } from "./snapshot-issues.mjs";
import { requireCompleteItems } from "./snapshot-item-count.mjs";
import { shapeItems } from "./snapshot-items.mjs";
import { itemsEndpoint, projectRecord, readRepository, snapshotProject } from "./snapshot-project.mjs";
import { pullRequestRecords } from "./snapshot-pulls.mjs";
import { guardedRunner } from "./snapshot-runner.mjs";
import { followSubIssues } from "./snapshot-subissues.mjs";
import { unlinkedPullRequests } from "./snapshot-unlinked-pulls.mjs";

const JSON_INDENT = 2;

// ASSUMPTION: the Project item's content carries the issue fields the snapshot keeps, so no
// per-issue read is made for a Project item.
function projectIssueRecords(targets, repository, read) {
  return targets
    .filter(({ item }) => item.contentType === "Issue")
    .map(({ content }) => issueRecord(content, repository, read));
}

// Builds the snapshot for one repository. Every read goes through the runner and nothing is written.
export function buildClosureSnapshot({ repository, runner }) {
  const read = guardedRunner(runner);
  const repo = readRepository(read, repository);
  const { basePath, project } = snapshotProject(read, repo.fullName);
  const fields = projectFields(read, basePath, project.number);
  const endpoint = itemsEndpoint(basePath, project.number, fields.fieldIds);
  const rows = readPages(read, endpoint);
  requireCompleteItems(rows, project, endpoint);
  const shaped = shapeItems(rows, fields.fieldIds, endpoint);
  const targets = shaped.filter(({ item }) => sameRepository(item.repository, repo.fullName));
  const projectIssues = projectIssueRecords(targets, repo.fullName, read);
  const issues = followSubIssues({ issues: projectIssues, repository: repo.fullName, read });
  const openPulls = readOpenPulls(read, repo.fullName);
  const pullRequests = pullRequestRecords(targets, { repository: repo.fullName, read, endpoint });
  const context = { basePath, project, fieldIds: fields.fieldIds, issues, pullRequests, read };
  const archived = archivedKeys({ ...context, repository: repo.fullName });
  return {
    repository: repo.fullName,
    defaultBranch: repo.defaultBranch,
    project: projectRecord(repo.fullName, project, fields),
    items: shaped.map(({ item }) => item),
    issues,
    pullRequests,
    branches: branchRecords(read, repo.fullName, openPulls),
    unlinkedPullRequests: unlinkedPullRequests(openPulls, targets, repo.fullName),
    ...archived,
  };
}

// Writes the snapshot through a sibling partial file that is renamed onto the output, and a failed
// write removes that partial file. The CLI removes any earlier output before the read starts.
export function writeClosureSnapshot(output, snapshot) {
  const partial = `${output}.partial-${process.pid}`;
  try {
    writeFileSync(partial, `${JSON.stringify(snapshot, null, JSON_INDENT)}\n`);
    renameSync(partial, output);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}
