import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { BackendFileIdentity } from "../backend-launch/types.js";
import type { Language } from "../contracts/contract.js";
import { BACKEND_START_TIMEOUT_MS } from "../direct-lsp/direct-lsp-protocol.js";

export async function probeVersion(
  language: Language,
  executable: string,
  entrypoints: readonly BackendFileIdentity[],
): Promise<string | undefined> {
  if (language === "csharp")
    return peFileVersion(executable) ?? (await commandVersion(executable));
  if (language === "python")
    return pyrightPackageVersion(entrypoints[0]?.canonical_path);
  return await commandVersion(executable);
}

// The probe can wait the whole backend start timeout, so it runs as an async
// child: a synchronous one would stop the server answering any tool call.
function commandVersion(executable: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      executable,
      ["--version"],
      {
        encoding: "utf8",
        shell: false,
        timeout: BACKEND_START_TIMEOUT_MS,
        windowsHide: true,
      },
      (error, stdout, stderr) =>
        resolve(error ? undefined : firstVersion(`${stdout}\n${stderr}`)),
    );
  });
}

function peFileVersion(path: string): string | undefined {
  const source = readFileSync(path).toString("utf16le");
  const version =
    /ProductVersion\0(v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/.exec(
      source,
    )?.[1];
  return (
    version?.replace(/^v/, "") ??
    firstVersion(source.match(/FileVersion[\s\S]{0,160}/)?.[0] ?? "")
  );
}

function pyrightPackageVersion(
  entrypoint: string | undefined,
): string | undefined {
  if (!entrypoint) return undefined;
  try {
    const parseJson = JSON.parse;
    const packageJson = parseJson(
      readFileSync(join(dirname(entrypoint), "package.json"), "utf8"),
    ) as {
      version?: unknown;
    };
    return typeof packageJson.version === "string" &&
      /^\d+\.\d+\.\d+$/.test(packageJson.version)
      ? packageJson.version
      : undefined;
  } catch {
    return undefined;
  }
}

function firstVersion(output: string): string | undefined {
  return output.match(
    /(?:^|[^0-9])v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/,
  )?.[1];
}
