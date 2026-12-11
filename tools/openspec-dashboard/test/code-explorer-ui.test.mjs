import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { launchCodeExplorer, setDashboardCapability } from "../public/api.mjs";
import { takeDashboardCapability } from "../public/capability.mjs";
import { createCodeExplorerAction, selectedCodeExplorerAction } from "../public/code-explorer-action.mjs";

const registry = {
  registry_revision: "a".repeat(64),
  projects: [
    { id: 0, name: "readable", readable: true },
    { id: 1, name: "missing", readable: false },
  ],
};
test("keeps the fragment capability only in tab-scoped storage across a reload", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const replaced = [];
  const capability = "a".repeat(64);
  assert.equal(
    takeDashboardCapability(
      { hash: `#${capability}`, pathname: "/", search: "" },
      { replaceState: (...args) => replaced.push(args) },
      storage,
    ),
    capability,
  );
  assert.equal(takeDashboardCapability({ hash: "", pathname: "/", search: "" }, { replaceState() {} }, storage), capability);
  assert.equal(replaced.length, 1);
});
test("preserves a structured launch API error code", async (context) => {
  const original = globalThis.fetch;
  context.after(() => {
    globalThis.fetch = original;
  });
  globalThis.fetch = async () => ({
    ok: false,
    statusText: "Forbidden",
    json: async () => ({ code: "invalid_dashboard_capability", message: "invalid_dashboard_capability" }),
  });
  setDashboardCapability("a".repeat(64));
  await assert.rejects(
    launchCodeExplorer({ index: 0, registryRevision: "b".repeat(64) }),
    (error) => error.message === "invalid_dashboard_capability",
  );
});
test("replaces a stale tab capability with the current dashboard process capability", async (context) => {
  const original = globalThis.fetch;
  context.after(() => {
    globalThis.fetch = original;
  });
  let current = "c".repeat(64);
  const requests = [];
  globalThis.fetch = async (path, options) => {
    requests.push([path, options]);
    return {
      ok: true,
      json: async () => path === "/api/browser-capability" ? { capability: current } : { state: "open" },
    };
  };
  setDashboardCapability("a".repeat(64));
  await launchCodeExplorer({ index: 0, registryRevision: "b".repeat(64) });
  assert.equal(requests[1][1].headers["x-openspec-dashboard-capability"], current);
  current = "d".repeat(64);
  await launchCodeExplorer({ index: 0, registryRevision: "b".repeat(64) });
  assert.equal(requests[3][1].headers["x-openspec-dashboard-capability"], current);
});
test("retries once when the dashboard restarts between capability read and launch", async (context) => {
  const original = globalThis.fetch;
  context.after(() => {
    globalThis.fetch = original;
  });
  const first = "a".repeat(64);
  const replacement = "b".repeat(64);
  let request = 0;
  globalThis.fetch = async (path, options) => {
    request += 1;
    if (path === "/api/browser-capability") {
      return { ok: true, json: async () => ({ capability: request === 1 ? first : replacement }) };
    }
    if (request === 2) {
      return {
        ok: false,
        statusText: "Forbidden",
        json: async () => ({ code: "invalid_dashboard_capability" }),
      };
    }
    assert.equal(options.headers["x-openspec-dashboard-capability"], replacement);
    return { ok: true, json: async () => ({ state: "open" }) };
  };
  assert.deepEqual(await launchCodeExplorer({ index: 0, registryRevision: "c".repeat(64) }), { state: "open" });
  assert.equal(request, 4);
});
test("enables Code Explorer for the selected readable registry entry", () => {
  assert.deepEqual(selectedCodeExplorerAction({ ...registry, active: 0 }), {
    disabled: false,
    index: 0,
    registryRevision: "a".repeat(64),
  });
});
test("disables Code Explorer for a selected missing entry without requesting launch", async () => {
  let requests = 0;
  const controller = createCodeExplorerAction({ request: async () => { requests += 1; } });
  controller.setRegistry({ ...registry, active: 1 });
  assert.equal(controller.renderState().disabled, true);
  await controller.launch();
  assert.equal(requests, 0);
});
test("captures the current selected index and revision when clicked", async () => {
  let request;
  const controller = createCodeExplorerAction({ windowPort: windowPort(), request: async (snapshot) => { request = snapshot; } });
  controller.setRegistry({ ...registry, active: 0 });
  controller.setRegistry({ ...registry, projects: [...registry.projects.slice(0, 1), { id: 1, name: "other", readable: true }], active: 1 });
  await controller.launch();
  assert.deepEqual(request, { index: 1, registryRevision: "a".repeat(64) });
});
test("closes the unused placeholder and renders fresh idle state after a stale response", async () => {
  const port = windowPort();
  const rendered = [];
  const fresh = { registry_revision: "b".repeat(64), projects: [{ id: 0, name: "fresh", readable: true }], active: 0 };
  const controller = createCodeExplorerAction({
    request: async () => ({ code: "stale_project_registry" }),
    reload: async () => fresh,
    render: (next) => rendered.push(next),
    windowPort: port,
  });
  controller.setRegistry({ ...registry, active: 0 });
  await controller.launch();
  assert.equal(port.opened[0].closed, true);
  assert.deepEqual(controller.renderState(), { disabled: false, index: 0, registryRevision: "b".repeat(64), state: "idle" });
  assert.deepEqual(rendered.at(-1), controller.renderState());
});
test("disables Code Explorer when no project is registered", () => {
  assert.deepEqual(selectedCodeExplorerAction({ projects: [], registry_revision: "a".repeat(64), active: 0 }), {
    disabled: true,
    index: null,
    registryRevision: "a".repeat(64),
  });
});

function deferred() {
  let resolve;
  const promise = new Promise((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function windowPort() {
  const opened = [];
  return {
    opened,
    openBlank() {
      const handle = {
        closed: false,
        close() {
          this.closed = true;
        },
        location: { replace: (url) => { handle.url = url; } },
      };
      opened.push(handle);
      return handle;
    },
  };
}
test("opens a blank tab before requesting, then navigates only its captured handle", async () => {
  const calls = [];
  const port = windowPort();
  const controller = createCodeExplorerAction({
    windowPort: port,
    request: async (snapshot) => {
      calls.push({ type: "request", snapshot });
      return { state: "open", url: "http://127.0.0.1:4410/" };
    },
  });
  controller.setRegistry({ ...registry, active: 0 });
  const launch = controller.launch();
  assert.equal(port.opened.length, 1);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].snapshot, { index: 0, registryRevision: "a".repeat(64) });
  await launch;
  assert.equal(port.opened[0].url, "http://127.0.0.1:4410/");
  assert.equal(controller.renderState().state, "open");
});
test("closes an unused placeholder and retains a stable failure for retry", async () => {
  const port = windowPort();
  const controller = createCodeExplorerAction({ windowPort: port, request: async () => ({ code: "code_explorer_start_failed" }) });
  controller.setRegistry({ ...registry, active: 0 });
  await controller.launch();
  assert.equal(port.opened[0].closed, true);
  assert.deepEqual(controller.renderState(), {
    disabled: false,
    index: 0,
    registryRevision: "a".repeat(64),
    state: "failed",
    code: "code_explorer_start_failed",
  });
});

test("keeps a server error redacted when the request rejects", async () => {
  const controller = createCodeExplorerAction({
    windowPort: windowPort(),
    request: async () => {
      throw new Error("C:/projects/one TOKEN=secret");
    },
  });
  controller.setRegistry({ ...registry, active: 0 });
  await controller.launch();
  assert.equal(controller.renderState().code, "code_explorer_start_failed");
});
test("reports a blocked browser tab without requesting launch", async () => {
  let requests = 0;
  const controller = createCodeExplorerAction({ windowPort: { openBlank: () => null }, request: async () => { requests += 1; } });
  controller.setRegistry({ ...registry, active: 0 });
  await controller.launch();
  assert.equal(requests, 0);
  assert.equal(controller.renderState().code, "browser_tab_blocked");
});
test("leaves an embedded runtime reusable when its placeholder closes during startup", async () => {
  const pending = deferred();
  const port = windowPort();
  const controller = createCodeExplorerAction({ windowPort: port, request: () => pending.promise });
  controller.setRegistry({ ...registry, active: 0 });
  const launch = controller.launch();
  port.opened[0].closed = true;
  pending.resolve({ state: "open", url: "http://127.0.0.1:4410/" });
  await launch;
  assert.equal(controller.renderState().code, "browser_tab_closed");
  await controller.launch();
  assert.equal(port.opened.length, 2);
});
test("suppresses a duplicate click while the selected snapshot is starting", async () => {
  const pending = deferred();
  const port = windowPort();
  let requests = 0;
  const controller = createCodeExplorerAction({ windowPort: port, request: () => { requests += 1; return pending.promise; } });
  controller.setRegistry({ ...registry, active: 0 });
  void controller.launch();
  await controller.launch();
  assert.equal(requests, 1);
  assert.equal(port.opened.length, 1);
  pending.resolve({ code: "code_explorer_start_failed" });
});
test("never rebinds a late result to a new selection", async () => {
  const pending = deferred();
  const port = windowPort();
  const controller = createCodeExplorerAction({ windowPort: port, request: () => pending.promise });
  controller.setRegistry({ ...registry, active: 0 });
  const launch = controller.launch();
  controller.setRegistry({ ...registry, projects: [registry.projects[0], { ...registry.projects[1], readable: true }], active: 1 });
  pending.resolve({ state: "open", url: "http://127.0.0.1:4411/" });
  await launch;
  assert.equal(port.opened[0].url, "http://127.0.0.1:4411/");
  assert.equal(controller.renderState().index, 1);
  assert.equal(controller.renderState().state, "idle");
});
test("starts a later request so the server can replace a stale embedded runtime", async () => {
  const port = windowPort();
  const results = [
    { state: "open", url: "http://127.0.0.1:4410/", reused: false },
    { state: "open", url: "http://127.0.0.1:4411/", reused: false },
  ];
  const controller = createCodeExplorerAction({ windowPort: port, request: async () => results.shift() });
  controller.setRegistry({ ...registry, active: 0 });
  await controller.launch();
  await controller.launch();
  assert.equal(port.opened[1].url, "http://127.0.0.1:4411/");
});
test("launch action leaves registered-project fixture content unchanged", async () => {
  const root = await mkdtemp(join(tmpdir(), "openspec-dashboard-ui-"));
  try {
    const projectFile = join(root, "tasks.md");
    await writeFile(projectFile, "- [ ] unchanged\n");
    const digest = async () =>
      createHash("sha256").update(await readFile(projectFile)).digest("hex");
    const before = await digest();
    const controller = createCodeExplorerAction({
      windowPort: windowPort(),
      request: async () => ({ state: "open", url: "http://127.0.0.1:4410/" }),
    });
    const [readable, missing] = registry.projects;
    const projects = [{ ...readable, path: root }, missing];
    controller.setRegistry({ ...registry, active: 0, projects });
    await controller.launch();
    assert.equal(await digest(), before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
