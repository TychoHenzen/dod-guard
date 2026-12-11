import { lineIndex } from "./offsets.mjs";
import { stampSymbols } from "./finding-symbol.mjs";
import { findNestedTypes } from "./parse-nested-types.mjs";
import { findTypes } from "./parse-types.mjs";
import { findFunctions } from "./parse.mjs";
import { checkComments } from "./rules-comments.mjs";
import { ownerSpans } from "./rules-file-owners.mjs";
import { classSpans } from "./rules-file-spans.mjs";
import { checkFunction } from "./rules-file-state.mjs";
import { checkTypes } from "./rules-file-checks.mjs";
import { checkTuples } from "./rules-file-tuples.mjs";
import { checkLines } from "./rules-file-line-check.mjs";
import { checkPartialTypes } from "./rules-file-partial.mjs";
import { findRustTestRegions, inTestRegion } from "./rules-file-rust-tests.mjs";
import { strip } from "./strip.mjs";

export { inTestRegion };

// Spans serve the type-level and naming rules, which read each top-level type
// once. Owners add the nested types, so a method meets its own type.
function typeLayout(code, file, starts) {
  const types = findTypes(code, file.lang, starts);
  const spans = file.lang === "py" ? [] : classSpans(code, types, file.lang);
  const nested = findNestedTypes(code, file.lang, starts);
  const owners = ownerSpans({ code, spans, nested, lang: file.lang });
  return { types, spans, owners };
}

/**
 * `widthFor` is optional: a caller without a scan root gets the fixed
 * line-length thresholds. `view` is optional too: a caller without a
 * checkout has no partial siblings to read.
 */
export function scanFile(file, config, { widthFor, view } = {}) {
  const stripped = strip(file.source, file.lang);
  const { code, comments, interpolations } = stripped;
  const starts = lineIndex(code);
  const functions = findFunctions(stripped, file.lang, file.source);
  const { types, spans, owners } = typeLayout(code, file, starts);
  const testRegions = file.lang === "rs" ? findRustTestRegions(code) : [];
  const out = [];
  checkLines({ file, config, out, widthFor });
  checkTypes({ file, config, types, code, starts, spans, out });
  checkPartialTypes({ file, view, config, code, types, out });
  checkTuples({ file, config, code, starts, out });
  checkComments({ file, config, comments, codeLines: code.split("\n"), out });
  const context = { file, starts, owners, code, interpolations, functions };
  for (const fn of functions) {
    if (inTestRegion(testRegions, fn.headerStart)) continue;
    checkFunction({ file, config, fn, context, out });
  }
  return {
    violations: stampSymbols(out, functions, starts),
    code,
    comments,
    starts,
    functions,
    types,
    testRegions,
    interpolations,
  };
}
