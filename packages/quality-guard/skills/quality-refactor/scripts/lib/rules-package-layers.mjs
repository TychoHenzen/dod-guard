// Judges the package graph against the repository's packageLayers setting. A
// repository without the setting gets no finding here, because layers computed
// from the graph would fit any graph that has no loop.

import { join } from "node:path";
import { CONFIG_FILE } from "./exclusion-config.mjs";
import { edgeFindings } from "./layer-edges.mjs";
import { createPlacement } from "./layer-placement.mjs";
import { collectPackages } from "./package-graph.mjs";
import { undeclaredImports } from "./package-imports.mjs";
import { lineMatching, literal } from "./package-text.mjs";
import { push } from "./violations.mjs";

export const LAYER_RULES = [
  "layer-direction",
  "layer-cycle",
  "layer-undeclared",
  "package-bypass",
];

function unplacedPackages(packages, placement) {
  return packages
    .filter(({ name }) => !placement.isPlaced(name))
    .map(({ name, rel, line }) => ({
      rel,
      line,
      rule: "layer-undeclared",
      message: `package ${name} is in no layer of packageLayers`,
    }));
}

function unresolvedLinks(packages) {
  return packages.flatMap(({ name, rel, links }) =>
    links
      .filter(({ unresolved }) => unresolved !== undefined)
      .map(({ unresolved, line }) => ({
        rel,
        line,
        rule: "layer-undeclared",
        message:
          `package ${name} references ${unresolved}, ` +
          "which the scan cannot resolve to a project",
      })),
  );
}

const sharedLinks = (shared) =>
  shared.map(({ rel, line, include }) => ({
    rel,
    line,
    rule: "layer-undeclared",
    message:
      `a shared build file adds a reference to ${include}; ` +
      "declare it in each project that needs it",
  }));

// A name that fits no package is a typo or a language the scan cannot read, and
// either one would leave a layer unchecked in silence.
function unknownNames({ view, packages, placement }) {
  const text = view.read(join(view.root, CONFIG_FILE)) ?? "";
  const known = new Set(packages.map(({ name }) => name));
  return placement.names
    .filter((name) => !known.has(name) && text.includes(`"${name}"`))
    .map((name) => ({
      rel: CONFIG_FILE,
      line: lineMatching(text, new RegExp(`"${literal(name)}"`)),
      rule: "layer-undeclared",
      message: `packageLayers names ${name}, but no package has that name`,
    }));
}

function bypassFindings(context) {
  return undeclaredImports(context).map(({ file, from, to, target, line }) => ({
    rel: file.rel,
    line,
    rule: "package-bypass",
    message:
      `${from.name} imports ${target} from ${to.name} ` +
      "without a dependency in its package.json",
  }));
}

export function checkPackageLayers({ view, files, scans, config, excludes }) {
  const placement = createPlacement(config.packageLayers);
  if (!placement.declared) { return []; }
  const { packages, shared } = collectPackages(view, excludes);
  const out = [];
  for (const { rel, ...finding } of [
    ...unplacedPackages(packages, placement),
    ...unresolvedLinks(packages),
    ...sharedLinks(shared),
    ...unknownNames({ view, packages, placement }),
    ...edgeFindings(packages, placement),
    ...bypassFindings({ files, scans, packages }),
  ]) {
    const severity = config.presence[finding.rule];
    push({ out, file: { rel }, severity, metric: 1, ...finding });
  }
  return out;
}
