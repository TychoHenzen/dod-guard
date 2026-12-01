import { encloses, isStatic } from "./state-support.mjs";

// Spans are top-level types only, so a nested type's methods belong to the
// outer type.
export function enclosingClass(spans, fn) {
  return (
    spans.find((span) => fn.headerStart > span.open && fn.end < span.close) ??
    null
  );
}

// C#, Java and C++ resolve a bare call to a sibling instance method through
// the implicit this, so `A() ?? B()` is not a free function there. TypeScript
// and Rust need an explicit receiver, so a bare call is not a call on this
// type.
const IMPLICIT_THIS = new Set(["cs", "java", "cpp"]);

// A name may hold `$` (Java), and a call may carry type arguments:
// `Gen<int>()`.
function bareCall(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![.\\w$])${escaped}\\s*(?:<[^<>()]*>)?\\s*\\(`);
}

export function callsSiblingMethod(fn, owner, context) {
  if (!IMPLICIT_THIS.has(context.file.lang)) return false;
  // Another instance method of the same type, not a local function of fn.
  const isSibling = (other) =>
    other.name !== fn.name &&
    !isStatic(other) &&
    !encloses(fn, other) &&
    enclosingClass(context.spans, other) === owner;
  return context.functions.some(
    (other) => isSibling(other) && bareCall(other.name).test(fn.body),
  );
}
