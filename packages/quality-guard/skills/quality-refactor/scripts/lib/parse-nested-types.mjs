import { collectCsTypes } from "./parse-types.mjs";

const nested = (depth) => depth > 0;

/**
 * C# types declared inside another type, which findTypes leaves out because
 * the type-level rules measure top-level types. Their methods still need
 * their own type to be judged against.
 */
export function findNestedTypes(code, lang, starts) {
  if (lang !== "cs") {
    return [];
  }
  return collectCsTypes(code, starts, nested);
}
