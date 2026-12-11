import { encloses, interpolationsInFn, isStatic } from "./state-support.mjs";
import { undeclaredFieldUses } from "./underscore-fields.mjs";

// ASSUMPTION: members are PascalCase and locals camelCase, as the .NET naming
// guidelines ask, so a bare PascalCase write is a member, not a local. A
// `_camelCase` field is found separately, by its underscore.
const BARE_CALL = /(?<![.:\w$])(?<!\bnew\s*)([A-Z]\w*)\s*(?:<[^<>()]*>)?\s*\(/g;
const BARE_WRITE =
  /(?<![.:\w$])([A-Z]\w*)\s*(?:(?:[-+*/%&|^]|\?\?|<<|>>)?=(?![=>])|\+\+|--)/g;
const STATEMENT_START = /(?:^|[;{})]|=>|\belse)$/;
const BASE_ACCESS = /\bbase\s*[.[]/;
const OPENERS = "([{";
const CLOSERS = ")]}";

const depthStep = (ch) =>
  (OPENERS.includes(ch) ? 1 : 0) - (CLOSERS.includes(ch) ? 1 : 0);

// The first `;` or `,` outside brackets, or the closer that leaves them. An
// expression body ends without one, so the end of the text is "".
function stopAfter(body, from) {
  let depth = 0;
  for (let i = from; i < body.length; i++) {
    depth += depthStep(body[i]);
    if (depth < 0 || (depth === 0 && ";,".includes(body[i]))) return body[i];
  }
  return "";
}

// `Visible = false;` is a statement. `{ Limit = n }` and `{ A = 1, B = 2 }`
// are object or with initializers, which set the new value's members.
function isStatement(body, match) {
  const before = body.slice(0, match.index).trimEnd();
  if (!STATEMENT_START.test(before)) return false;
  const stop = stopAfter(body, match.index + match[0].length);
  return stop === ";" || stop === "";
}

function bareMembers(body) {
  const calls = [...body.matchAll(BARE_CALL)].map((m) => m[1]);
  const writes = [...body.matchAll(BARE_WRITE)]
    .filter((m) => isStatement(body, m))
    .map((m) => m[1]);
  return [...calls, ...writes];
}

// Names a bare use resolves to without reaching the instance: the method
// itself, its local functions, and every static member the file declares.
function resolvedNames(fn, functions) {
  const names = new Set([fn.name]);
  for (const other of functions) {
    if (encloses(fn, other) || isStatic(other)) names.add(other.name);
  }
  return names;
}

/**
 * Whether a C# member reaches its base class's members through the implicit
 * this. The base class is usually in another file or a library such as
 * Godot, so a bare call or write of a name this file does not declare as
 * static or local is taken as inherited state, and so is any read, call or
 * write of an undeclared `_camelCase` name.
 */
export function reachesInherited(fn, owner, context) {
  if (context.file.lang !== "cs") return false;
  if (BASE_ACCESS.test(fn.body)) return true;
  if (!owner.derives) return false;
  const known = resolvedNames(fn, context.functions);
  const fields = undeclaredFieldUses(fn, interpolationsInFn(fn, context));
  return [...bareMembers(fn.body), ...fields].some((name) => !known.has(name));
}
