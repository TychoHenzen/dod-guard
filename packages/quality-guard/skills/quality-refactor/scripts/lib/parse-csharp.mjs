import { declaresMethod } from "./parse-csharp-head.mjs";
import {
  HEADER_ASSIGNED,
  HEADER_DIRECT,
  scanPasses,
} from "./parse-functions.mjs";

// A directive owns its whole line. `#region Text (more)` is not a call.
const DIRECTIVE = /^[ \t]*#[^\n]*/gm;
const TYPE_DECLARATION =
  /\b(?:class|struct|record|interface)\s+(?:(?:struct|class)\s+)?([A-Za-z_]\w*)/g;

function blankDirectives(code) {
  return code.replace(DIRECTIVE, (line) => " ".repeat(line.length));
}

function declaredTypeNames(code) {
  return new Set([...code.matchAll(TYPE_DECLARATION)].map((m) => m[1]));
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
