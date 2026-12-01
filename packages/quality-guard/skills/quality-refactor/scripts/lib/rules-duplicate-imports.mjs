const OPEN_IMPORT = /^\s*(?:import|export)\b[^;{}]*\{[^;{}]*$/;
const CLOSE_IMPORT = /^\s*\}\s*from\s*(["'])[^"']*\1\s*;?\s*$/;

// ASSUMPTION: a formatter wraps one specifier per line and closes with
// `} from "..."`; any other first brace line leaves the opener as code.
function wrappedImportEnd(lines, start) {
  if (!OPEN_IMPORT.test(lines[start])) return -1;
  const end = lines.findIndex((line, i) => i > start && line.includes("}"));
  return end !== -1 && CLOSE_IMPORT.test(lines[end]) ? end : -1;
}

// IMPORT_LINE only blanks a statement that fits on one line.
export function blankWrappedImports(lines) {
  const out = [...lines];
  for (let start = 0; start < lines.length; start += 1) {
    const end = wrappedImportEnd(lines, start);
    if (end !== -1) out.fill("", start, end + 1);
  }
  return out;
}
