import { DirectLspError } from "./direct-lsp-error.js";
import {
  BACKEND_START_TIMEOUT_MS,
  isInitializeResult,
} from "./direct-lsp-protocol.js";
import type { RestartProcess } from "./direct-lsp-restart-process.js";
import { sendRequest } from "./direct-lsp-runtime-request.js";
import type { DirectLspRuntimeState } from "./direct-lsp-runtime-state.js";

export async function initializeRuntime(input: {
  state: DirectLspRuntimeState;
  expectedEpoch: number;
  onRestart?: RestartProcess;
}): Promise<void> {
  const result = await sendRequest({
    state: input.state,
    method: "initialize",
    params: initializeParams(input.state),
    timeout: BACKEND_START_TIMEOUT_MS,
    expectedEpoch: input.expectedEpoch,
    onRestart: input.onRestart,
  });
  if (!(input.state.current(input.expectedEpoch) && isInitializeResult(result)))
    throw new DirectLspError("backend_failed");
  input.state.setServerCapabilities(result.capabilities);
  await checkAfterInitialize(input.state, input.expectedEpoch);
  input.state.send(
    { jsonrpc: "2.0", method: "initialized", params: {} },
    input.expectedEpoch,
  );
  sendPythonConfiguration(input.state, input.expectedEpoch);
  input.state.setState("ready");
}

function initializeParams(
  state: DirectLspRuntimeState,
): Record<string, unknown> {
  return {
    processId: process.pid,
    rootUri: state.options.root_uri,
    capabilities: state.capabilities,
    initializationOptions: state.initializationOptions,
  };
}

async function checkAfterInitialize(
  state: DirectLspRuntimeState,
  expectedEpoch: number,
): Promise<void> {
  const confirmation = await state.options.afterInitialize?.();
  // A crash or shutdown can land while the confirmation is read, and its
  // verdict then belongs to a process that is gone.
  if (!state.current(expectedEpoch)) {
    throw new DirectLspError("backend_failed");
  }
  if (confirmation?.status !== "unavailable") return;
  state.setState("unavailable");
  state.killProcess();
  throw new Error(confirmation.code);
}

function sendPythonConfiguration(
  state: DirectLspRuntimeState,
  expectedEpoch: number,
): void {
  if (state.options.language !== "python") return;
  state.send(
    {
      jsonrpc: "2.0",
      method: "workspace/didChangeConfiguration",
      params: pythonConfigurationSettings(),
    },
    expectedEpoch,
  );
}

function pythonConfigurationSettings(): Record<string, unknown> {
  return {
    settings: { python: pythonSettings() },
  };
}

function pythonSettings(): Record<string, unknown> {
  return {
    analysis: {
      diagnosticMode: "workspace",
      indexing: true,
      useLibraryCodeForTypes: false,
    },
  };
}
