import type { PackageLayer } from "#quality-guard-layer-declaration";

export interface QualityConfig {
  pathGroups: Record<string, string[]>;
  directTypeLimit: number;
  genericBuckets: string[];
  generatedPaths: string[];
  excludePaths: string[];
  // The scanner script reads the next two, not this package; they are parsed
  // here so both readers accept and reject the same file.
  registeredAttributes: string[];
  packageLayers: PackageLayer[];
  testPaths: string[];
  lowLevelPathGroups: string[];
  fluentMarkers: string[];
  history: { maxFirstParentCommits: number };
}

export const DEFAULT_CONFIG: QualityConfig = {
  pathGroups: {},
  directTypeLimit: 12,
  genericBuckets: ["utils", "common", "helpers", "shared", "misc"],
  generatedPaths: [],
  excludePaths: [],
  registeredAttributes: [],
  packageLayers: [],
  testPaths: [],
  lowLevelPathGroups: [],
  fluentMarkers: ["builder", "fluent", "pipeline", "query"],
  history: { maxFirstParentCommits: 200 },
};
