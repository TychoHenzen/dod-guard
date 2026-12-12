import { lineAt } from "../offsets.mjs";

const STATIC_OR_CONST = /\bconst\b|(?<!')\bstatic\b/;
// `override` (C#, Kotlin), `@Override` (Java), or a C# explicit interface
// implementation, whose head ends with the interface name and a dot.
const OVERRIDE_HEAD = /\boverride\b|@Override\b|\.\s*$/;
const OVERRIDABLE_HEAD = /\b(?:virtual|abstract)\b/;
const PUBLIC_HEAD = /\bpublic\b/;

export const MODULE_SCOPED_LANGS = new Set(["ts", "rs"]);
export const EXPORT_KEYWORD = /\b(export|pub)\b/;
export const IMPLICIT_CALLERS = new Set([
  "main",
  "constructor",
  "default",
  "setup",
  "teardown",
]);

// The head runs back to the previous `;`, `{` or `}` only, so a `static`
// on the member above no longer counts for this one.
export function isStatic(fn) {
  return STATIC_OR_CONST.test(fn.head ?? "");
}

/**
 * Whether a base type or an interface fixed this member's signature: its
 * author cannot drop a parameter, return a value instead, or make it a free
 * function. C++ writes `override` after the parameters.
 */
export function overridesContract(fn, code) {
  if (OVERRIDE_HEAD.test(fn.head ?? "")) return true;
  if (fn.paramsEnd === undefined) return false;
  return /\boverride\b/.test(code.slice(fn.paramsEnd, fn.start));
}

/** Whether inner is a local function declared inside outer's body. */
export function encloses(outer, inner) {
  return (
    outer !== inner && outer.start < inner.headerStart && inner.end <= outer.end
  );
}

/** The names a string interpolation reads on the lines of fn's body. */
export function interpolationsInFn(fn, context) {
  const end = lineAt(context.starts, fn.end);
  return context.interpolations.filter(
    (id) => id.line >= fn.line && id.line <= end,
  );
}

/** A `virtual` or `abstract` member exists to be overridden. */
export function isOverridable(fn) {
  return OVERRIDABLE_HEAD.test(fn.head ?? "");
}

/** C# makes an implicit interface member public, and nothing less. */
export function isPublic(fn) {
  return PUBLIC_HEAD.test(fn.head ?? "");
}
