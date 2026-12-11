import assert from "node:assert/strict";
import { it } from "node:test";
import {
  createNativeBackendInspector,
} from "../../src/semantic/adapters/native-backend-inspector.js";

it("does not authorize a backend from a \
project or ambient-PATH-like executable", async () => {
  const inspector = createNativeBackendInspector(
    [process.cwd()],
    process.cwd(),
  );
  assert.equal(
    await inspector("rust", process.platform === "win32" ? "node.exe" : "node"),
    undefined,
  );
});

it("resolves Roslyn from the pinned dotnet tool-store payload \
only", async () => {
  if (process.platform !== "win32") return;
  const root = `${process.env.USERPROFILE}\\.dotnet\\tools`;
  const identity = await createNativeBackendInspector([root])(
    "csharp",
    "roslyn-language-server.exe",
  );
  assert.ok(
    identity?.canonical_path?.includes(
      "\\.store\\roslyn-language-server\\5.13.0-1.26514.10\\",
    ),
  );
  assert.equal(
    identity?.canonical_path?.endsWith("\\roslyn-language-server.cmd"),
    false,
  );
});
