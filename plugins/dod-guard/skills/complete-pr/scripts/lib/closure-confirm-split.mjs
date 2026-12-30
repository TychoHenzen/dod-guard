// Read the actual nested split and its Project status again before the outer close.
import { namedOriginals } from "../../../../lib/supersedes-record.mjs";
import { readComments, readIssue } from "./closure-github.mjs";
import { parseCompletionRecord, recordComments } from "./closure-records.mjs";
import { ClosureStop } from "./closure-stop.mjs";
import { projectItemMatchesRepository } from "./project-item-readback.mjs";
import { projectItemReads, readProjectItemStatus } from "./project-item-reads.mjs";
import { blockingSleep } from "./project-item-single-read.mjs";
import { resolveStatusTarget } from "./project-status-write.mjs";

function confirmsReplacement(api, issue, original) {
  return issue?.state === "closed" && namedOriginals(issue.body, api.repository).includes(original);
}

function sameRecord(comments, split) {
  const records = recordComments(comments, "closure");
  const direct = parseCompletionRecord(comments);
  return records.length === 1 && records[0].body === split.closureBody && !direct.error && !direct.record;
}

function sameClosure(api, split) {
  const live = readIssue(api, split.root);
  return (
    confirmsReplacement(api, live, split.original) &&
    live.state_reason === "completed" &&
    sameRecord(readComments(api, split.root), split)
  );
}

function stillDone(api, reads, split) {
  const item = reads.resolveTarget(split.itemId);
  return (
    item !== null &&
    projectItemMatchesRepository(
      item,
      { number: split.root, repository: api.repository },
      "nested split Project readback",
    ) &&
    readProjectItemStatus(item, split.itemId, api.restStatusFieldId) === "Done"
  );
}

function confirmSplit(api, reads, { issue, split }) {
  const same = sameClosure(api, split) && stillDone(api, reads, split);
  if (!same || split.replacements.some((child) => !confirmsReplacement(api, readIssue(api, child), split.root))) {
    throw new ClosureStop(
      `nested root #${split.root} no longer verifies (closure, Project status or replacement changed)`,
      { issue, root: split.root },
    );
  }
}

function confirmSplits(api, close) {
  const splits = close.splits ?? [];
  if (splits.length === 0) {
    return;
  }
  const { owner, number: projectNumber, statusFieldId, doneOptionId } = api.project;
  const { restStatusFieldId } = resolveStatusTarget({
    commandRunner: api.runner,
    owner,
    projectNumber,
    statusFieldId,
    statusOptionId: doneOptionId,
    expectedStatus: "Done",
  });
  const reads = projectItemReads({
    owner,
    projectNumber,
    statusFieldId: restStatusFieldId,
    itemIds: splits.map(({ itemId }) => itemId),
    commandRunner: api.runner,
    sleep: blockingSleep,
  });
  for (const split of splits) {
    confirmSplit({ ...api, restStatusFieldId }, reads, { issue: close.issue, split });
  }
}

export { confirmSplits };
