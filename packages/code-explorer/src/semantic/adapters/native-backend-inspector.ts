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
  return async (language, executableBasename, entrypointBasenames = []) => {
    for (const root of roots) {
      // biome-ignore lint/performance/noAwaitInLoops: roots are tried in order and the first match wins, so a later root is never probed.
      const candidate = await inspectBackendCandidate({
        language,
        root,
        projectRoot,
        executableBasename,
        entrypointBasenames,
        roots,
      });
      if (candidate) return candidate;
    }
    return undefined;
  };
}
