import { typeSpans } from "./rules-file-spans.mjs";

const holds = (outer, inner) =>
  outer.open < inner.open && inner.close < outer.close;

function takeFields(owner, outer) {
  for (const name of outer.fields) owner.fields.add(name);
}

// ASSUMPTION: a nested type's methods are judged against the nested type, yet
// a name an enclosing type declares still counts as its state. The scan reads
// names as text, so an outer static, or an outer instance reached through a
// reference, looks the same as the nested type's own field. Judging by the
// innermost type must not make a method that reads one a new finding.
function takeEnclosingFields(owners) {
  for (const owner of owners) {
    for (const outer of owners.filter((o) => holds(o, owner))) {
      takeFields(owner, outer);
    }
  }
}

/**
 * The types that own a method, outermost first. A nested type owns its own
 * methods, so its base list and primary-constructor parameters apply to them
 * and not the enclosing type's. Without nested types the owners are the spans.
 */
export function ownerSpans({ code, spans, nested, lang }) {
  if (nested.length === 0) return spans;
  const inner = typeSpans(code, nested, lang).spans;
  const owners = [...spans, ...inner].sort((a, b) => a.open - b.open);
  takeEnclosingFields(owners);
  return owners;
}
