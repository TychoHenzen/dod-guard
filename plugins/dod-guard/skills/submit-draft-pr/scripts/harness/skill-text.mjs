// Reads step 2 of "Early preflight checkpoint" in submit-draft-pr, which the checkpoint tests hold to its wording.
import { readFileSync } from "node:fs";

const SECTION_BREAK = /\r?\n## /u;
const LINE_BREAK = /\r?\n/u;
const WHITESPACE = /\s+/gu;
const CHECKPOINT = "Early preflight checkpoint";

// The path is written as a test beside it would write it, from the scripts folder that holds this harness folder.
function readSkill(relativeToScripts) {
  return readFileSync(new URL(relativeToScripts, new URL("../", import.meta.url)), "utf8");
}

// One section of a skill as written, or "" when no section has the heading.
function sectionOf(markdown, heading) {
  return markdown.split(SECTION_BREAK).find((part) => part.split(LINE_BREAK)[0].trim() === heading) ?? "";
}

// Step 2 of the checkpoint with its whitespace collapsed, or "" when the section has no such list item.
function stepTwo(markdown) {
  const item = sectionOf(markdown, CHECKPOINT)
    .split(LINE_BREAK)
    .find((line) => line.startsWith("2. "));
  return (item ?? "").replace(WHITESPACE, " ");
}

// The fragments the text lacks, so a failing test names each one.
function missing(text, fragments) {
  return fragments.filter((fragment) => !text.includes(fragment));
}

// A long sentence built from parts, so no source line passes the width limit.
function sentence(...parts) {
  return parts.join(" ");
}

export { missing, readSkill, sectionOf, sentence, stepTwo, WHITESPACE };
