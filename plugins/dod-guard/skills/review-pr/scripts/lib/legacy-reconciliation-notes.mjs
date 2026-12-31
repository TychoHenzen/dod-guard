import { clip, shownPath } from "./finding-text.mjs";

const HEADLINE_SHOWN = 200;
const DEFERRED = "### Deferred findings";
const MINOR = "### Minor notes";
const PATTERNS = {
  [DEFERRED]: /^- MAJOR `[^`]+:\d+` .+$/u,
  [MINOR]: /^- `[^`]+:\d+` .+$/u,
};
const INTRO = {
  [DEFERRED]: /^Every BLOCKER gets a thread; the worst MAJOR findings fill the rest up to \d+\. No reply needed\.$/u,
  [MINOR]: /^These do not block the merge and need no reply\.$/u,
};
export const notePath = (note) => note.match(/^- (?:MAJOR )?`(.+):\d+` /u)?.[1];
export const noteSeverity = (note) => (note.startsWith("- MAJOR ") ? "MAJOR" : "MINOR");
export const rootSeverity = (body) => String(body ?? "").match(/^\*\*(BLOCKER|MAJOR|MINOR)\*\* /u)?.[1];

function sectionNotes(lines, heading) {
  const content = lines.filter(Boolean);
  if (!INTRO[heading].test(content[0] ?? "")) return null;
  const notes = content.slice(1);
  return notes.length && notes.every((line) => PATTERNS[heading].test(line)) ? notes : null;
}
function validHeading(heading, seen) {
  return Object.hasOwn(PATTERNS, heading) && !seen.has(heading) && !(heading === DEFERRED && seen.has(MINOR));
}
function noteSections(body) {
  const main = body.split("\n<details>")[0];
  const chunks = main.split(/\n(?=### )/u).slice(1);
  const seen = new Set(),
    sections = [];
  for (const chunk of chunks) {
    const [heading, ...lines] = chunk.split("\n");
    if (!validHeading(heading, seen)) return null;
    seen.add(heading);
    const notes = sectionNotes(lines, heading);
    if (!notes) return null;
    sections.push(...notes);
  }
  return sections;
}
export function notesFor(body, severities, threaded) {
  const notes = noteSections(body);
  if (!(notes && severities)) return [];
  const minor = notes.filter((note) => noteSeverity(note) === "MINOR").length;
  const expectedMajor = severities.BLOCKER + severities.MAJOR - threaded;
  return minor === severities.MINOR && notes.length - minor === expectedMajor ? notes : [];
}
export function noteMatches(note, finding) {
  const severity = finding.severity;
  const lead = severity === "MAJOR" ? "MAJOR " : "";
  const location = `\`${shownPath(finding.sourcePath)}:${finding.sourceLine}\``;
  const expected = `- ${lead}${location} ${clip(finding.headline, HEADLINE_SHOWN)}`;
  return [
    severity === noteSeverity(note),
    note === expected,
    finding.sourcePath === finding.path,
    notePath(note) === finding.path,
    rootSeverity(finding.body) === severity,
    rootSeverity(finding.recoveryBody) === severity,
  ].every(Boolean);
}
