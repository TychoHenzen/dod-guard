// What one line of a step plan means: a File, Proxy check or Commit line, or a command of a fenced shell block.
// The plan the line belongs to is the parser's to find; this module only reads the line into it. File and Proxy
// check lines are read by step-plan-records.mjs, which owns their grammar.
import { gitWriteOf } from "./step-plan-git-write.mjs";
import { movesOf } from "./step-plan-moves.mjs";
import { normalize, readRecord } from "./step-plan-records.mjs";

const REFUSAL = "the worker never commits, so drop the step and put the message on the plan's Commit line";
const COMMIT_LINE = /^\s*Commit:\s*(.*?)\s*$/u;

// An empty Commit line leaves commit "", which the proof reports as a missing one.
function setCommit(plan, message) {
  if (message === "") {
    return;
  }
  if (plan.commit !== "") {
    plan.errors.push(`step plan ${plan.task} has more than one Commit line`);
    return;
  }
  plan.commit = message;
}

function readFencedCommand(plan, line, fence) {
  const write = gitWriteOf(line, fence);
  if (write) {
    plan.errors.push(`step plan ${plan.task} runs git ${write}; ${REFUSAL}: ${line.trim()}`);
  }
  plan.moves.push(...movesOf(line, fence).map(({ from, to }) => ({ from: normalize(from), to: normalize(to) })));
}

// fence is null outside a fenced block, else the line's block: { shell, dialect, git } and what movesOf carries
// down it. git is the state of the git write reader, which splits the block's lines with the shell its tag names.
function readLine(plan, line, fence) {
  if (readRecord(plan, line)) {
    return;
  }
  if (fence === null) {
    const commit = COMMIT_LINE.exec(line);
    if (commit) {
      setCommit(plan, commit[1]);
    }
    return;
  }
  if (fence.shell) {
    readFencedCommand(plan, line, fence);
  }
}

export { readLine };
