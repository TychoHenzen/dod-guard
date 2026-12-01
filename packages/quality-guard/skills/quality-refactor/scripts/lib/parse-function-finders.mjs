import {
  HEADER_ASSIGNED,
  HEADER_DIRECT,
  scanPasses,
} from "./parse-functions.mjs";

const HEADER_RUST = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^<>()]*>)?\s*\(/g;
const HEADER_GO =
  /\bfunc\s+(?:\([^()]*\)\s+)?([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*\(/g;

const passesOf = (patterns, options) =>
  patterns.map((pattern) => ({ pattern, options }));

export function braceLanguageFunctions(code, starts) {
  return scanPasses(code, starts, passesOf([HEADER_ASSIGNED, HEADER_DIRECT]));
}

// `source` is the raw text behind `code`, needed to see the quoted literals
// that strip blanked out of the code.
export function tsFunctions(code, starts, source) {
  const options = { returnTypeAnnotation: true, source };
  const passes = passesOf([HEADER_ASSIGNED, HEADER_DIRECT], options);
  return scanPasses(code, starts, passes);
}

export function rustFunctions(code, starts) {
  return scanPasses(code, starts, passesOf([HEADER_RUST]));
}

export function goFunctions(code, starts) {
  return scanPasses(code, starts, passesOf([HEADER_GO]));
}
