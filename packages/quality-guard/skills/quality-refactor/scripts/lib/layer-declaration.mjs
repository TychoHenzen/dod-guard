// The packageLayers setting: an ordered list of layers, bottom layer first,
// each naming the packages it holds. A package may depend on its own layer and
// on every layer below it.

export class LayerDeclarationError extends Error {}

const isText = (value) => typeof value === "string" && value.trim() !== "";

const isTextList = (value) =>
  Array.isArray(value) && value.length > 0 && value.every(isText);

function isLayer(value) {
  if (value === null || typeof value !== "object") { return false; }
  const keys = Object.keys(value).sort().join();
  return keys === "name,packages" && isText(value.name);
}

function firstRepeat(values) {
  return values.find((value, index) => values.indexOf(value) !== index);
}

function assertUnique(values, what) {
  const repeated = firstRepeat(values);
  if (repeated === undefined) { return; }
  throw new LayerDeclarationError(
    `packageLayers names the ${what} "${repeated}" twice`,
  );
}

/** Reads and checks the setting. Undefined reads as no declaration. */
export function parsePackageLayers(value) {
  if (value === undefined) { return []; }
  const valid =
    Array.isArray(value) &&
    value.every((layer) => isLayer(layer) && isTextList(layer.packages));
  if (!valid) {
    throw new LayerDeclarationError(
      "packageLayers must be an array, bottom layer first, of " +
        '{"name": "...", "packages": ["..."]}',
    );
  }
  assertUnique(
    value.map((layer) => layer.name),
    "layer",
  );
  assertUnique(
    value.flatMap((layer) => layer.packages),
    "package",
  );
  return value.map(({ name, packages }) => ({ name, packages: [...packages] }));
}
