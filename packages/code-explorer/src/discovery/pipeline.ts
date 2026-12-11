import type { ProjectRoot } from "../semantic/api/public-api.js";
import {
  type ClassificationConfigStatus,
  loadClassificationConfig,
} from "./classification.js";
import type { DiscoveryPipeline } from "./discovery-pipeline.js";
import type { FileCandidate } from "./discovery-search-candidates.js";
import { collectPipelineFiles } from "./pipeline-files.js";
import { createPipelineSearch } from "./pipeline-search.js";

export type { DiscoveryFilters } from "./discovery-filters.js";
export type { DiscoveryPipeline } from "./discovery-pipeline.js";
export type { DiscoveryResult } from "./discovery-result.js";
export type { DiscoverySearchResponse } from "./discovery-search-response.js";

/** Loads classification once for this project generation and filters before
 * matching or limiting. The files are collected on the first search, once per
 * pipeline: collecting reads every source file under the root, and a server
 * builds its pipeline before it can answer initialize.
 */
export function createDiscoveryPipeline(root: ProjectRoot): DiscoveryPipeline {
  const loaded = loadClassificationConfig(root.canonicalPath);
  let collected: readonly FileCandidate[] | undefined;
  const search = createPipelineSearch({
    root,
    config: loaded.config,
    candidates: () => {
      collected ??= collectPipelineFiles(root, loaded.config);
      return collected;
    },
  });
  return {
    status: (): ClassificationConfigStatus => loaded.status,
    search: search.search,
    searchResult: search.searchResult,
  };
}
