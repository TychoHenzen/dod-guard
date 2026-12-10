// Reads the base record of a `## Preflight checkpoint` section: the three labeled prose lines that
// step 2 of "Early preflight checkpoint" in skills/submit-draft-pr/SKILL.md writes above the rows'
// json block, as "- Base ref: master". Rows without them do not say which base they were taken
// against. Pure; lib/preflight-checkpoint.mjs reads the rows.
import { markedLines } from "./acceptance-criteria.mjs";

// A line counts only with a value, and the base SHA's value must name a commit, so a blank or
// wordy line stays missing.
const BASE_RECORD = [
  { label: "base ref", value: /\S/u },
  { label: "base SHA", value: /\b[0-9a-f]{7,40}\b/iu },
  { label: "mergeability", value: /\S/u },
];
const LABELED_LINE = /^\s*(?:[-*]\s+)?([^:]+?)\s*:\s*(.*)$/u;

// The section's lines between its heading and its first fenced line.
function linesAboveBlock(section) {
  const below = markedLines(section).slice(1);
  const fence = below.findIndex((line) => line.fenced);
  if (fence < 0) {
    return below;
  }
  return below.slice(0, fence);
}

// The first value each label has above the block, by its label in lower case.
function labeledValues(section) {
  const values = new Map();
  for (const { text } of linesAboveBlock(section)) {
    const [, label, value] = LABELED_LINE.exec(text) ?? [];
    const key = label?.toLowerCase();
    if (key !== undefined && !values.has(key)) {
      values.set(key, value);
    }
  }
  return values;
}

// Names each base record line the section lacks, in the order submit-draft-pr writes them.
function baseRecordRemainder(section) {
  const values = labeledValues(section);
  const missing = BASE_RECORD.filter(({ label, value }) => !value.test(values.get(label.toLowerCase()) ?? ""));
  return missing.map(({ label }) => `the ## Preflight checkpoint section has no ${label} line above its json block`);
}

export { baseRecordRemainder };
