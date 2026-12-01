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

// Another instance method of the same type, not a local function of fn.
function isSibling({ fn, other, owner, spans }) {
  if (other.name === fn.name || isStatic(other)) return false;
  return !encloses(fn, other) && enclosingClass(spans, other) === owner;
}

export function callsSiblingMethod(fn, owner, context) {
  if (!IMPLICIT_THIS.has(context.file.lang)) return false;
  const { spans } = context;
  return context.functions.some(
    (other) =>
      isSibling({ fn, other, owner, spans }) &&
      bareCall(other.name).test(fn.body),
  );
}
