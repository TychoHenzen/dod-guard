import { resolve } from "node:path";
import { resultFor, writeResult } from "./quality-scan-output.mjs";
import { sortViolations, summarize } from "./lib/report.mjs";
import { createWidthResolver } from "./lib/formatter-width.mjs";
import { scanFile } from "./lib/rules-file.mjs";
import {
  checkDuplication,
  checkCommentReferences,
  checkEnvironment,
  checkReachability,
  checkWildcardImports,
} from "./lib/rules-project.mjs";
import {
  LAYER_RULES,
  checkPackageLayers,
} from "./lib/rules-package-layers.mjs";
import { createCheckoutView } from "./lib/checkout-view.mjs";
import { collectManifests } from "./lib/manifests.mjs";
import { collectFiles, loadFiles } from "./lib/walk.mjs";

// The width resolver is built per scan, so a Biome config fixed between runs
// is read fresh on the next one.
function scanEachFile({ files, config, view, settingsRoot }) {
  const widthFor = createWidthResolver(view.root, settingsRoot);
  const scans = new Map();
  let violations = [];
  for (const file of files) {
    const result = scanFile(file, config, { widthFor, view });
    scans.set(file.rel, result);
    violations = violations.concat(result.violations);
  }
  return { scans, violations };
}

// The layer rules walk the whole checkout, so a scan that names other rules
// skips the walk.
function layerFindings({ rules, ...context }) {
  const wanted = !rules || LAYER_RULES.some((rule) => rules.includes(rule));
  return wanted ? checkPackageLayers(context) : [];
}

// Rules that read across files, or the checkout around them.
function checkProject(context) {
  const { view, files, scans, config, manifests } = context;
  return [
    ...checkReachability({ files, scans, config, manifests }),
    ...checkWildcardImports({ files, scans, config }),
    ...checkCommentReferences({ view, files, scans, config }),
    ...checkDuplication(files, config),
    ...checkEnvironment(view, config),
    ...layerFindings(context),
  ];
}

const withRules = (violations, rules) =>
  rules ? violations.filter(({ rule }) => rules.includes(rule)) : violations;

export function scan(options, config) {
  const { root } = options;
  const targets = options.paths.map((path) => resolve(root, path));
  const view = createCheckoutView(root, targets);
  const files = loadFiles(
    collectFiles(targets, view, options.excludes),
    options.testPaths,
  );
  // Collect manifests from the repository root because a narrowed source
  // target must still see scenes and project files that reference its
  // exported types.
  const manifests = collectManifests(view, options.excludes);
  const settingsRoot = options.settingsRoot ?? root;
  const perFile = scanEachFile({ files, config, view, settingsRoot });
  const found = perFile.violations.concat(
    checkProject({
      view,
      files,
      scans: perFile.scans,
      config,
      manifests,
      rules: options.rules,
      excludes: options.excludes,
    }),
  );
  return { files, violations: withRules(found, options.rules) };
}
export function run(options, config) {
  const { files, violations } = scan(options, config);
  const sorted = sortViolations(violations);
  const summary = summarize(sorted);
  const result = resultFor({
    options,
    files,
    sorted,
    summary,
  });
  writeResult(options, result);
  return 0;
}
