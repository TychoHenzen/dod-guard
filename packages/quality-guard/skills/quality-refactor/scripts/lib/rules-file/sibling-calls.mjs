import { encloses, isStatic } from "./state-support.mjs";

// Owners run outermost first, so the last one around a member is its own
// type: a C# nested type cannot reach an enclosing instance by bare name.
export function enclosingClass(owners, fn) {
  return (
    owners.findLast(
      (owner) => fn.headerStart > owner.open && fn.end < owner.close,
    ) ?? null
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
function isSibling({ fn, other, owner, owners }) {
  if (other.name === fn.name || isStatic(other)) return false;
  return !encloses(fn, other) && enclosingClass(owners, other) === owner;
}

export function callsSiblingMethod(fn, owner, context) {
  if (!IMPLICIT_THIS.has(context.file.lang)) return false;
  const { owners } = context;
  return context.functions.some(
    (other) =>
      isSibling({ fn, other, owner, owners }) &&
      bareCall(other.name).test(fn.body),
  );
}
