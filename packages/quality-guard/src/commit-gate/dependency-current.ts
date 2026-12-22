import type { QualityConfig } from "./config.js";
import { findCycles } from "./dependency-cycles.js";
import { graph } from "./dependency-graph.js";

/** Import loops between files. Package layers are the scanner's own rules. */
export function analyzeCurrentCycles(
  files: Array<{ path: string; imports: string[] }>,
  config: QualityConfig,
) {
  return findCycles(graph(files, config)).map((cycle) => ({
    kind: "cycle" as const,
    cycle,
  }));
}
