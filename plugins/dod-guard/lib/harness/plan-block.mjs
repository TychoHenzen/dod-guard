// What the refinement proof says about a step plan whose only fenced block holds the given lines.
import { parseStepPlans } from "../step-plan-parse.mjs";
import { proxyRemainder } from "../step-plan-proxy.mjs";

const FENCE = "```";
const REFUSAL = "the worker never commits, so drop the step and put the message on the plan's Commit line";

// The proof's problems for a plan that has no other fault than what its one fenced block holds.
const remainder = (tag, lines) =>
  proxyRemainder(
    parseStepPlans(
      ["## Step plan: T1", "File: a.mjs", "Commit: fix: a (#1)", `${FENCE}${tag}`, ...lines, FENCE].join("\n"),
    ),
  );

// The problem the proof gives for a git add, commit or push that stands on `line`.
const refused = (write, line) => `step plan T1 runs git ${write}; ${REFUSAL}: ${line.trim()}`;

// Pairs each case with the problems found, so a failed comparison names the lines.
const verdicts = (tag, cases) => cases.map((lines) => [lines, remainder(tag, lines)]);
const accepted = (cases) => cases.map((lines) => [lines, []]);

export { accepted, refused, remainder, verdicts };
