import { declaresMethod } from "./parse-csharp-head.mjs";
import {
  HEADER_ASSIGNED,
  HEADER_DIRECT,
  scanPasses,
} from "./parse-functions.mjs";
import { CS_TYPE } from "./parse-csharp-type.mjs";

// A directive owns its whole line. `#region Text (more)` is not a call. The
// space before `#` includes the byte order mark that may open a file.
const DIRECTIVE = /^[^\S\n]*#[^\n]*/gm;

function declaredTypeNames(code) {
  return new Set([...code.matchAll(CS_TYPE)].map((m) => m[2]));
}

// Spaces rather than removal, so an offset found in the result still points
// at the same place in the source.
export function blankDirectives(code) {
  return code.replace(DIRECTIVE, (line) => " ".repeat(line.length));
}

/**
 * C# functions. A direct header counts only when the text before it reads
 * as a declaration (see parse-csharp-head.mjs), so an object creation, a
 * `with` or `switch` expression, or an `is { }` pattern after a call is not
 * a method, and neither is the parameter list of a record or a class with a
 * primary constructor.
 */
export function csFunctions(code, starts) {
  const blanked = blankDirectives(code);
  const typeNames = declaredTypeNames(blanked);
  const declares = (nameStart, name) =>
    declaresMethod({ code: blanked, nameStart, name, typeNames });
  return scanPasses(blanked, starts, [
    { pattern: HEADER_ASSIGNED },
    { pattern: HEADER_DIRECT, options: { declares } },
  ]);
}
