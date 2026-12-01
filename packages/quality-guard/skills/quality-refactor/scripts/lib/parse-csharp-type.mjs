// Reads one C# type as written in a declaration: `int`, `List<int>[]`,
// `(int Slot, int Index)?`, `global::System.Int32*`. A keyword that cannot
// start a type (`return`, `await`, `new`, `class`, ...) ends the read, so a
// statement that happens to precede a call is never taken for a type.
import { matchBracket } from "./offsets.mjs";

const NAME = /[A-Za-z_]\w*/y;
const NOT_A_TYPE = new Set([
  "as", "base", "break", "case", "catch", "checked", "class", "const",
  "continue", "default", "delegate", "do", "else", "enum", "event", "false",
  "finally", "fixed", "for", "foreach", "goto", "if", "in", "interface",
  "is", "lock", "namespace", "null", "operator", "out", "params", "return",
  "sizeof", "stackalloc", "struct", "switch", "this", "throw", "true", "try",
  "typeof", "unchecked", "using", "while", "await", "yield", "var", "when",
  "and", "or", "not", "with", "nameof", "record", "where",
]);

export function skipSpace(text, from) {
  let i = from;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

function nameAt(text, i) {
  NAME.lastIndex = i;
  return NAME.exec(text)?.[0] ?? null;
}

function bracketEnd(text, open, pair) {
  const close = matchBracket(text, open, pair);
  return close === -1 ? -1 : close + 1;
}

function firstToken(text, i) {
  if (text[i] === "(") return bracketEnd(text, i, "()");
  const name = nameAt(text, i);
  if (name === null || NOT_A_TYPE.has(name)) return -1;
  return i + name.length;
}

function separatorEnd(text, j) {
  if (text.startsWith("::", j)) return j + 2;
  return text[j] === "." ? j + 1 : -1;
}

// Generic arguments or one more `.Name` / `::Name`. A dot with no name after
// it is left for the caller: it ends an explicit interface implementation.
function nextSegment(text, i) {
  const j = skipSpace(text, i);
  if (text[j] === "<") return bracketEnd(text, j, "<>");
  const after = separatorEnd(text, j);
  if (after === -1) return null;
  const start = skipSpace(text, after);
  const name = nameAt(text, start);
  return name === null ? null : start + name.length;
}

function nextSuffix(text, i) {
  const j = skipSpace(text, i);
  if (text[j] === "?" || text[j] === "*") return j + 1;
  if (text[j] !== "[") return null;
  const close = matchBracket(text, j, "[]");
  const rank = close === -1 ? "x" : text.slice(j + 1, close);
  return /^[\s,]*$/.test(rank) ? close + 1 : null;
}

function readWhile(text, from, step) {
  let i = from;
  for (let next = step(text, i); next !== null; next = step(text, i)) {
    if (next === -1) return -1;
    i = next;
  }
  return i;
}

/** End offset of the type that starts at `from`, or -1 when none does. */
export function readType(text, from) {
  const first = firstToken(text, skipSpace(text, from));
  if (first === -1) return -1;
  const end = readWhile(text, first, nextSegment);
  return end === -1 ? -1 : readWhile(text, end, nextSuffix);
}
