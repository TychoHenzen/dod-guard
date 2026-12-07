// A fake GitHub behind a fake gh for the conditional-read tests. It answers `gh api --include` the way
// the live gh 2.x did on 2026-12-07: the status line and headers, a blank line, then the body; exit 1
// with "gh: HTTP 304" for a 304 and "gh: Not Found (HTTP 404)" for a 404. Pages link to each other
// through Link headers with a page= query, as GitHub's do.
// biome-ignore lint/correctness/noNodejsModules: The fake computes ETags as content hashes, as GitHub does.
import { createHash } from "node:crypto";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { mkdtempSync, rmSync } from "node:fs";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { tmpdir } from "node:os";
// biome-ignore lint/correctness/noNodejsModules: Each test keeps its store in its own temporary folder.
import { join } from "node:path";
import { conditionalRunner } from "./snapshot-conditional.mjs";

const HOST = "https://api.github.com/";
const PAGE_QUERY = /^(.*)[?&]page=(\d+)$/u;
const etagOf = (body) => `W/"${createHash("sha256").update(body).digest("hex")}"`;
const passedThrough = () => ({ status: 0, stdout: "passed through", stderr: "" });

function included(status, text, headers, body) {
  const lines = [`HTTP/2.0 ${status} ${text}`, ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)];
  return `${lines.join("\n")}\n\n${body}`;
}

function failureReply(status, text) {
  return {
    status: 1,
    stdout: included(status, text, {}, `{"message":"${text}"}`),
    stderr: `gh: ${text} (HTTP ${status})`,
  };
}

// The route and page index a requested URL names: a bare endpoint is page 1.
function locate(url) {
  const path = url.startsWith(HOST) ? url.slice(HOST.length) : url;
  const match = PAGE_QUERY.exec(path);
  return match === null
    ? { endpoint: path, index: 0 }
    : { endpoint: match[1], index: Number.parseInt(match[2], 10) - 1 };
}

// A page of a `pages` route, or the one `value`, answered 304 when the request's ETag still matches.
// A 304 carries the ETag but no Link header, as GitHub's does.
function pageAnswer(route, { endpoint, index }, condition) {
  const body = JSON.stringify(Array.isArray(route.pages) ? (route.pages[index] ?? []) : route.value);
  const etag = etagOf(body);
  if (condition === etag) {
    return { status: 1, stdout: included(304, "Not Modified", { Etag: etag.slice(2) }, ""), stderr: "gh: HTTP 304" };
  }
  const more = Array.isArray(route.pages) && index + 1 < route.pages.length;
  const link = more
    ? { Link: `<${HOST}${endpoint}${endpoint.includes("?") ? "&" : "?"}page=${index + 2}>; rel="next"` }
    : {};
  return { status: 0, stdout: included(200, "OK", { Etag: etag, ...link }, body), stderr: "" };
}

function routeReply(route, at, condition) {
  if (route === undefined) {
    return failureReply(404, "Not Found");
  }
  if (route.failure) {
    return { status: route.failure.status, stdout: "", stderr: route.failure.stderr };
  }
  return route.failPages?.includes(at.index) ? failureReply(400, "Bad Request") : pageAnswer(route, at, condition);
}

// routes: { [endpoint]: { pages: [...], failPages?: [index] } | { value } | { failure: { status, stderr } } }.
// A failure route answers with no HTTP head at all, as a gh that never reached GitHub does. A call that is
// not `gh api --include` goes to `passThrough`.
export function fakeGitHub(routes, { passThrough = passedThrough } = {}) {
  const calls = [];
  const spawn = (command, args) => {
    calls.push(args);
    if (command !== "gh") {
      throw new Error(`unexpected command ${command}`);
    }
    if (args[0] !== "api" || args[1] !== "--include") {
      return passThrough(args);
    }
    const condition = args[2] === "--header" ? args[3].replace(/^If-None-Match: /u, "") : null;
    const at = locate(args.at(-1));
    return routeReply(routes[at.endpoint], at, condition);
  };
  return { spawn, calls };
}

export function storeFolder(t) {
  const directory = mkdtempSync(join(tmpdir(), "etag-store-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

// A fake GitHub and a fresh conditional runner over one store per call, as each snapshot gets.
export function conditionalSetup(t, routes, options) {
  const directory = storeFolder(t);
  const github = fakeGitHub(routes, options);
  return { directory, github, runner: () => conditionalRunner({ directory, spawn: github.spawn }) };
}
