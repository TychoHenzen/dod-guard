// Reads one C# type as written in a declaration: `int`, `List<int>[]`,
// `(int Slot, int Index)?`, `global::System.Int32*`. A keyword that cannot
// start a type (`return`, `await`, `new`, `class`, ...) ends the read, so a
// statement that happens to precede a call is never taken for a type.
import { matchBracket } from "./offsets.mjs";

// A C# type declaration: kind, then name. `record struct Fluid` names Fluid.
// In `where T : class where U : struct` the `class` is a constraint, and the
// `where` after it starts the next clause, not a type's name.
export const CS_TYPE = new RegExp(
  String.raw`\b(class|interface|struct|enum|record)\s+` +
    String.raw`(?:(?:struct|class)\s+)?(?!where\b)([A-Za-z_]\w*)`,
  "g",
);

const TYPE_MODIFIERS = new Set([
  "public", "private", "protected", "internal", "static", "sealed",
  "abstract", "partial", "readonly", "ref", "unsafe", "new", "file",
]);

const SPACE = /\s/;
const WORD_CHAR = /\w/;

function spaceBefore(code, from) {
  let i = from;
  while (i >= 0 && SPACE.test(code[i])) {
    i -= 1;
  }
  return i;
}

// The offset before the `[` of the attribute list that ends at `close`, or
// `close` itself when no `[` matches. An attribute argument may hold brackets
// and braces of its own, as in `[Marker(new[] { 1 })]`.
function beforeAttribute(code, close) {
  let depth = 0;
  for (let i = close; i >= 0; i -= 1) {
    depth += (code[i] === "]") - (code[i] === "[");
    if (depth === 0) {
      return i - 1;
    }
  }
  return close;
}

function beforeModifier(code, end) {
  let start = end;
  while (start >= 0 && WORD_CHAR.test(code[start])) {
    start -= 1;
  }
  if (TYPE_MODIFIERS.has(code.slice(start + 1, end + 1))) {
    return start;
  }
  return end;
}

/**
 * Whether the type keyword at `offset` starts a declaration: only modifiers
 * and attributes stand between it and the previous member boundary. That is
 * not so for `class` after `where T :` or for `record` as a variable name.
 */
export function startsDeclaration(code, offset) {
  let i = spaceBefore(code, offset - 1);
  while (i >= 0) {
    let read = beforeModifier;
    if (code[i] === "]") {
      read = beforeAttribute;
    }
    const before = read(code, i);
    if (before === i) {
      break;
    }
    i = spaceBefore(code, before);
  }
  return i < 0 || ";{}".includes(code[i]);
}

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

// `[]` or `[,]` is an array rank; `[0]` is an index, not part of a type.
function rankEnd(text, open) {
  const close = matchBracket(text, open, "[]");
  if (close === -1) return null;
  return /^[\s,]*$/.test(text.slice(open + 1, close)) ? close + 1 : null;
}

function nextSuffix(text, i) {
  const j = skipSpace(text, i);
  if ("?*".includes(text[j] ?? "_")) return j + 1;
  return text[j] === "[" ? rankEnd(text, j) : null;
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
