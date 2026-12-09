// Writes the ## Convergence block of a pull request description for the head being merged, in the
// form "Create or update the draft" in skills/submit-draft-pr/SKILL.md gives it. Pure.
import { markedLines } from "../../../../lib/acceptance-criteria.mjs";
import { sectionBounds } from "./description-sections.mjs";

const HEADING = "## Convergence";
const HEAD_CLAIM = /\(head ([0-9a-f]{7,40})\)/gi;
const HEAD_SUFFIX = /\s*\(head [^()]*\)\s*$/;
const BLOCK_ITEM = /^- (?:Handoff|Preflight checkpoint|Checks at|Remainder)\b/;
const REMAINDER_ENTRY = /^(?:- |[ \t]+\S)/;

function headClaims(text) {
  return [...text.matchAll(HEAD_CLAIM)].map((match) => match[1].toLowerCase());
}

function namesHead(line, headSha) {
  return headClaims(line).some((claim) => headSha.startsWith(claim));
}

// The older heads the block names: the commits the description's checks ran on.
function staleHeads(body, headSha) {
  const marked = markedLines(body);
  const bounds = sectionBounds(marked, HEADING);
  if (bounds === null) {
    return [];
  }
  const block = marked.slice(bounds.start, bounds.end).map((line) => line.text);
  return headClaims(block.join("\n")).filter((claim) => !headSha.startsWith(claim));
}

function isOwnLine({ fenced, text }, inRemainder) {
  if (fenced) {
    return false;
  }
  return BLOCK_ITEM.test(text) || (inRemainder && REMAINDER_ENTRY.test(text));
}

// The positions of the block's own lines. The lines listed under a remainder belong to it.
function blockLines(marked, bounds) {
  const found = [];
  let inRemainder = false;
  for (let at = bounds.start + 1; at < bounds.end; at += 1) {
    const own = isOwnLine(marked[at], inRemainder);
    if (own) {
      found.push(at);
    }
    inRemainder = own && (inRemainder || marked[at].text.startsWith("- Remainder"));
  }
  return found;
}

function handoffItem(old, headSha, issueNumber) {
  const line = old.find((item) => item.startsWith("- Handoff"));
  if (line && namesHead(line, headSha)) {
    return line;
  }
  const link = line?.replace(HEAD_SUFFIX, "") ?? `- Handoff: the implementation handoff comment on #${issueNumber}`;
  return `${link} (head ${headSha})`;
}

function preflightItem(old, headSha) {
  const line = old.find((item) => item.startsWith("- Preflight checkpoint"));
  if (line && namesHead(line, headSha)) {
    return line;
  }
  return `- Preflight checkpoint: same handoff record (head ${headSha})`;
}

// Every required context passed, so the remainder is none. A checks line from an earlier correction
// is kept only while it names the head.
function blockItems(old, { headSha, issueNumber, checks }) {
  const kept = old.find((item) => item.startsWith(`- Checks at ${headSha}`));
  const items = [handoffItem(old, headSha, issueNumber), preflightItem(old, headSha), checks ?? kept];
  return [...items.filter(Boolean), "- Remainder: none"];
}

// facts: { headSha, issueNumber, checks }. Text around the block, such as a closing keyword, stays.
function bindConvergence(body, facts) {
  const marked = markedLines(body);
  const bounds = sectionBounds(marked, HEADING);
  if (bounds === null) {
    return `${body.trimEnd()}\n\n${HEADING}\n${blockItems([], facts).join("\n")}\n`;
  }
  const found = blockLines(marked, bounds);
  const out = marked.map((line) => line.text).filter((_, at) => !found.includes(at));
  const items = blockItems(
    found.map((at) => marked[at].text),
    facts,
  );
  out.splice(found[0] ?? bounds.start + 1, 0, ...items);
  return out.join("\n");
}

export { bindConvergence, staleHeads };
