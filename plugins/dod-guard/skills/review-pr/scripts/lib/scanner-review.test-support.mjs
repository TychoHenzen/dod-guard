import { scannerCandidates } from "./finding-ids.mjs";
import { buildReview } from "./review-findings.mjs";
import { complete, findingsFixture } from "./review-pr.test-support.mjs";
import { slotsByLens } from "./review-slots.mjs";
import { parseChangedLines } from "./unified-diff.mjs";

const { HEAD, PBI, question, hunk } = findingsFixture;

// A diff that only deletes two lines, so the file gets no added line.
const removalHunk = (file) => [
  `diff --git a/${file} b/${file}`,
  `--- a/${file}`,
  `+++ b/${file}`,
  "@@ -3,2 +3,0 @@",
  "-x",
  "-y",
];

function fileHunk(file, line, removed) {
  if (removed.includes(file)) {
    return removalHunk(file);
  }
  return hunk(file, line);
}

// One added line per file, one scanner check question per file slot listing
// that file's S ids, and the four lenses spread over the first file slot and the
// criterion so no judge idles.
// Files listed in `removed` only delete lines, so they get no added line and
// no `file:` plan slot; the slot generator gives a kept file a slot only for
// added lines.
// `ask`, when given, writes each file's scanner question text, so a test can size the plan block.
function scannerReview({ files, line, violations, rule, removed = [], ask = null }) {
  const diff = files.flatMap((file) => fileHunk(file, line, removed)).join("\n");
  const candidates = scannerCandidates({ violations }, parseChangedLines(diff));
  const idsOf = (file) => candidates.filter((item) => item.file === file).map(({ id }) => id);
  // A slot holds two questions at most, so the first file slot also carries the
  // reliability lens and the criterion slot the other two.
  const slot = (file, index) => {
    const base = question(`Q${index + 1}`, "review-pr-hygiene");
    const asked = { ...base, question: ask?.(file) ?? base.question, files: [file] };
    const questions = [{ ...asked, scanner: idsOf(file) }];
    if (index === 0) {
      questions.push({ ...question("C3", "review-pr-reliability"), files: [file] });
    }
    return { slot: `file:${file}`, questions };
  };
  const criterion = [question("C1", "review-pr-feature"), question("C2", "review-pr-design")];
  const withLines = files.filter((file) => !removed.includes(file));
  const plan = [...withLines.map(slot), { slot: "criterion:1", questions: criterion }];
  const results = complete([], slotsByLens(plan));
  // A file whose findings the base already had has no S id, so it gets no ruling.
  const scanner = files.map((file, index) => rule(idsOf(file), index)).filter(({ ids }) => ids.length > 0);
  const inputs = { headSha: HEAD, scan: { violations }, diff, plan, pbi: PBI, subIssues: [] };
  return buildReview({ ...inputs, results, merge: { groups: [], scanner } });
}

export { scannerReview };
