import { blankDirectives } from "./parse-csharp.mjs";
import { CS_TYPE } from "./parse-csharp-type.mjs";
import { collectTypes } from "./parse-types.mjs";

const MODIFIERS = new RegExp(
  String.raw`^(?:\s|\[[^\]]*\]|\b(?:public|private|protected|internal|static|` +
    String.raw`sealed|abstract|partial|readonly|ref|unsafe|new|file)\b)*$`,
);

// `class` after `where T :` and `record` as a loop variable are not types:
// a declaration has only modifiers and attributes between the previous
// member boundary and its keyword.
function startsDeclaration(code, offset) {
  const boundary = Math.max(
    code.lastIndexOf(";", offset),
    code.lastIndexOf("{", offset),
    code.lastIndexOf("}", offset),
  );
  return MODIFIERS.test(code.slice(boundary + 1, offset));
}

/**
 * C# types declared inside another type, which findTypes leaves out because
 * the type-level rules measure top-level types. Their methods still need
 * their own type to be judged against. A `#region` or `#if` line before a
 * type is not part of its declaration, so directive lines are blanked first.
 */
export function findNestedTypes(code, lang, starts) {
  if (lang !== "cs") return [];
  const blanked = blankDirectives(code);
  const keep = (depth, offset) =>
    depth > 0 && startsDeclaration(blanked, offset);
  return collectTypes({ code: blanked, lang, starts, pattern: CS_TYPE, keep });
}
