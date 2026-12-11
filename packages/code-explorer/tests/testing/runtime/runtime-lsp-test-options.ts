import type { LspProcess } from "../../../src/semantic/direct-lsp/direct-lsp.js";
import type { RuntimeLspBackendOptions } from "../../../src/semantic/runtime/runtime-lsp-backend.js";
import {
  readyPreparation,
  runtimeRoot,
  unavailableCapabilities,
} from "./runtime-lsp-test-fixtures.js";

export function runtimeOptions(
  process: LspProcess,
  overrides: Partial<RuntimeLspBackendOptions> = {},
): RuntimeLspBackendOptions {
  return {
    language: "rust",
    root: runtimeRoot,
    root_uri: "file:///project",
    revision: { generation: 0, manifest_sha256: "x" },
    symbols: new Map(),
    capabilities: unavailableCapabilities,
    toBackendUri: () => "file:///project/a.rs",
    fromBackendUri: () => "a.rs",
    prepare: async () => readyPreparation(),
    confirmInitialized: async () => ({ status: "ready" }),
    spawn: () => process,
    ...overrides,
  };
}

export function policyFailureOptions(onPrepare: () => void) {
  return {
    prepare: () => {
      onPrepare();
      return Promise.resolve(readyPreparation());
    },
    confirmInitialized: async () => ({
      status: "unavailable" as const,
      code: "backend_identity_changed" as const,
      terminate: true as const,
    }),
  };
}
