import { isAbsolute } from "node:path";
import type { BackendIdentity } from "../backend-launch/backend-identity.js";
import type { Language } from "../contracts/contract.js";
import { inspectBackendCandidate } from "./native-backend-candidate.js";
import { isWithin } from "./native-backend-file.js";

/**
 * Inspects fixed server-owned roots. Ambient PATH cannot authorize a backend.
 */
export function createNativeBackendInspector(
  commandRoots: readonly string[],
  projectRoot?: string,
): (
  language: Language,
  executableBasename: string,
  entrypointBasenames?: readonly string[],
) => Promise<BackendIdentity | undefined> {
  const roots = commandRoots.filter(
    (root) => isAbsolute(root) && !(projectRoot && isWithin(projectRoot, root)),
  );
  return (language, executableBasename, entrypointBasenames = []) =>
    firstCandidate(roots, (root) =>
      inspectBackendCandidate({
        language,
        root,
        projectRoot,
        executableBasename,
        entrypointBasenames,
        roots,
      }),
    );
}

// Roots are tried in order and the first match wins, so the executable under
// a later root is never run for its version.
async function firstCandidate(
  roots: readonly string[],
  inspectRoot: (root: string) => Promise<BackendIdentity | undefined>,
): Promise<BackendIdentity | undefined> {
  for (const root of roots) {
    // biome-ignore lint/performance/noAwaitInLoops: the first root wins
    const candidate = await inspectRoot(root);
    if (candidate) return candidate;
  }
  return undefined;
}
