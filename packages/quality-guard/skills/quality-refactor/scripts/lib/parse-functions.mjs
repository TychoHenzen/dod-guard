import { boundaryBefore, lineAt, matchBracket } from "./offsets.mjs";
import { bodyStart, isCallable, splitParams } from "./parse-expressions.mjs";
import { findExpressionEnd } from "./parse-expression-end.mjs";

// A header starts at a whole identifier. After an expression body the scan
// resumes one character into it, and `=> Shift(x)` must not yield `hift`.
export const HEADER_DIRECT =
  /(?<![\w$])([A-Za-z_$][\w$]*)\s*(?:<[^<>()]*>)?\s*\(/g;
export const HEADER_ASSIGNED = new RegExp(
  String.raw`(?<![\w$])([A-Za-z_$][\w$]*)\s*(?::[^=;{}()]*)?=\s*` +
    String.raw`(?:async\s+)?(?:function\s*)?\(`,
  "g",
);
const SPACE = /\s/;

function bodyEnd(code, body) {
  return body.kind === "block"
    ? matchBracket(code, body.offset, "{}")
    : findExpressionEnd(code, body.offset);
}

// A call in a ternary's true branch is followed by the ternary's ":", not a
// return type.
// ASSUMPTION: an untyped optional class property with no semicolon ("x?" on
// its own line) also puts "?" before the next member's header, so that member
// takes the plain body path. Accepted: TypeScript code nearly always types or
// terminates such a property.
function precededByTernary(code, headerStart) {
  let i = headerStart - 1;
  while (i >= 0 && SPACE.test(code[i])) {
    i -= 1;
  }
  return i >= 0 && code[i] === "?";
}

// Only the ts path reads return types, so only it can mistake a ternary
// colon for one.
function bodyOptions(code, headerStart, options) {
  if (options?.returnTypeAnnotation && precededByTernary(code, headerStart)) {
    return {};
  }
  return options;
}

// `options.declares` lets a language refuse a header from the text before it.
function declared({ name, headerStart, options }) {
  return isCallable(name) && options?.declares?.(headerStart, name) !== false;
}

function extractAt({ code, starts, name, openParen, headerStart, options }) {
  if (!declared({ name, headerStart, options })) return null;
  const closeParen = matchBracket(code, openParen, "()");
  if (closeParen === -1) return null;
  const at = bodyOptions(code, headerStart, options);
  const body = bodyStart(code, closeParen + 1, at);
  if (body === null) return null;
  const end = bodyEnd(code, body);
  if (end === -1) return null;
  return {
    name,
    line: lineAt(starts, headerStart),
    params: splitParams(code.slice(openParen + 1, closeParen)),
    head: code.slice(boundaryBefore(code, headerStart), headerStart),
    headerStart,
    paramsEnd: closeParen,
    start: body.offset,
    end,
    body: code.slice(body.offset, end + 1),
  };
}

function scanHeaders({ code, starts, pattern, found, options }) {
  pattern.lastIndex = 0;
  let match = pattern.exec(code);
  while (match !== null) {
    const openParen = match.index + match[0].length - 1;
    const fn = extractAt({
      code,
      starts,
      name: match[1],
      openParen,
      headerStart: match.index,
      options,
    });
    if (fn !== null) {
      found.set(fn.start, fn);
      pattern.lastIndex = fn.start + 1;
    }
    match = pattern.exec(code);
  }
}

/** Each pass is `{ pattern, options }`; a later pass wins a shared body. */
export function scanPasses(code, starts, passes) {
  const found = new Map();
  for (const { pattern, options } of passes) {
    scanHeaders({ code, starts, pattern, found, options });
  }
  return [...found.values()].sort((left, right) => left.start - right.start);
}
