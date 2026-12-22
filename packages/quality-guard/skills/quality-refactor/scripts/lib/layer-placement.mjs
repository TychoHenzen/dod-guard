// Finds the layer of a package and compares the two ends of a dependency.

const isPattern = (entry) => entry.includes("*");

function matchesPattern(pattern, name) {
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`).test(name);
}

// An exact name wins over a pattern, so one package can leave its group.
function levelOf(layers, name) {
  const exact = layers.findIndex((layer) => layer.packages.includes(name));
  if (exact !== -1) { return exact; }
  return layers.findIndex((layer) =>
    layer.packages.some(
      (entry) => isPattern(entry) && matchesPattern(entry, name),
    ),
  );
}

/**
 * Judges packages against `{ settled, proposed }`: the declaration the merge
 * base holds and the one the scanned checkout holds. The settled one decides
 * every dependency whose two ends it places, so a pull request cannot move a
 * package to excuse a dependency it adds. The proposed one decides the rest,
 * so a pull request can add a package and place it in one step.
 */
export function createPlacement({ settled, proposed }) {
  const declarations = [settled, proposed];
  const current = proposed.length > 0 ? proposed : settled;
  const place = (layers, name) => {
    const level = levelOf(layers, name);
    return level === -1 ? null : { level, layer: layers[level].name };
  };
  const placeEdge = (from, to) =>
    declarations
      .map((layers) => ({ from: place(layers, from), to: place(layers, to) }))
      .find((ends) => ends.from !== null && ends.to !== null);
  return {
    declared: declarations.some((layers) => layers.length > 0),
    names: current
      .flatMap((layer) => layer.packages)
      .filter((entry) => !isPattern(entry)),
    isPlaced: (name) => levelOf(current, name) !== -1,
    placeEdge,
  };
}
