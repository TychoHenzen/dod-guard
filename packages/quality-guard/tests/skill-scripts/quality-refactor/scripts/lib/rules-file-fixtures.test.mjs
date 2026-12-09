import { buildConfig } from "#quality-guard-config";
import { scanFile } from "#quality-guard-rules-file";

export function rustFile(rel, code) {
  return {
    rel,
    lang: "rs",
    isTest: false,
    source: code,
    lines: code.split("\n"),
  };
}

export function csFile(rel, code) {
  return {
    rel,
    lang: "cs",
    isTest: false,
    source: code,
    lines: code.split("\n"),
  };
}

export function tsFile(rel, code) {
  return {
    rel,
    lang: "ts",
    isTest: false,
    source: code,
    lines: code.split("\n"),
  };
}

export function scanViolations(file) {
  return scanFile(file, buildConfig()).violations;
}

export function tupleViolations(file) {
  return scanViolations(file).filter(
    (violation) => violation.rule === "unnamed-tuple",
  );
}

/** The method name of each stateless-method finding in the file. */
export function statelessNames(file) {
  return scanViolations(file)
    .filter((violation) => violation.rule === "stateless-method")
    .map((violation) => violation.message.split("(")[0]);
}

export function parsedNames(file) {
  return scanFile(file, buildConfig()).functions.map((fn) => fn.name);
}

export function statelessViolations(code) {
  return scanViolations(rustFile("src/lib.rs", code)).filter(
    (violation) => violation.rule === "stateless-method",
  );
}

export function complexityFor(code) {
  const config = buildConfig();
  config.thresholds = {
    ...config.thresholds,
    complexity: { medium: 0, high: 0 },
  };
  const found = scanFile(rustFile("src/lib.rs", code), config).violations;
  return found.find((violation) => violation.rule === "complexity").metric;
}
