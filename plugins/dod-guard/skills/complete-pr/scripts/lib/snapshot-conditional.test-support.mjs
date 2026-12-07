// A fake GitHub behind a fake gh for the conditional-read tests. It answers `gh api --include` the way
// the live gh 2.x did on 2026-12-07: the status line and headers, a blank line, then the body; exit 1
// with "gh: HTTP 304" for a 304 and "gh: Not Found (HTTP 404)" for a 404. Each route is a list of pages
// or one object; pages link to each other through Link headers with a page= query, as GitHub's do. A
// route that is a failure reply answers as that failure, with no HTTP head at all.
// biome-ignore lint/correctness/noNodejsModules: The fake computes ETags as content hashes, as GitHub does.
import { createHash } from "node:crypto";

const HOST = "https://api.github.com/";

const etagOf = (body) => `W/"${createHash("sha256").update(body).digest("hex")}"`;

function head(status, text, headers) {
  return [`HTTP/2.0 ${status} ${text}`, ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`)].join(
    "\n",
  );
}

function pageUrl(endpoint, page) {
  return `${HOST}${endpoint}${endpoint.includes("?") ? "&" : "?"}page=${page}`;
}

// The route and page index a requested URL names: a bare endpoint is page 1.
function locate(url) {
  const path = url.startsWith(HOST) ? url.slice(HOST.length) : url;
  const match = /^(.*)[?&]page=(\d+)$/u.exec(path);
  return match ? { endpoint: match[1], index: Number(match[2]) - 1 } : { endpoint: path, index: 0 };
}

function pageReply(route, endpoint, index) {
  if (!Array.isArray(route.pages)) {
    return { body: JSON.stringify(route.value), headers: {} };
  }
  const body = JSON.stringify(route.pages[index] ?? []);
  const next = index + 1 < route.pages.length ? { Link: `<${pageUrl(endpoint, index + 2)}>; rel="next"` } : {};
  return { body, headers: next };
}

// routes: { [endpoint]: { pages: [...], failPages?: [index] } | { value } | { failure: { status, stderr } } }.
// A call that is not `gh api --include` goes to `passThrough`, which answers "passed through" by default.
export function fakeGitHub(routes, { passThrough = () => ({ status: 0, stdout: "passed through", stderr: "" }) } = {}) {
  const calls = [];
  const spawn = (command, args) => {
    calls.push(args);
    if (command !== "gh") {
      throw new Error(`unexpected command ${command}`);
    }
    if (args[0] !== "api" || args[1] !== "--include") {
      return passThrough(args);
    }
    const url = args.at(-1);
    const condition = args[2] === "--header" ? args[3].replace(/^If-None-Match: /u, "") : null;
    const { endpoint, index } = locate(url);
    const route = routes[endpoint];
    if (route === undefined) {
      return {
        status: 1,
        stdout: `${head(404, "Not Found", {})}\n\n{"message":"Not Found"}`,
        stderr: "gh: Not Found (HTTP 404)",
      };
    }
    if (route.failure) {
      return { status: route.failure.status, stdout: "", stderr: route.failure.stderr };
    }
    if (route.failPages?.includes(index)) {
      const stdout = `${head(400, "Bad Request", {})}\n\n{"message":"Bad Request"}`;
      return { status: 1, stdout, stderr: "gh: Bad Request (HTTP 400)" };
    }
    const { body, headers } = pageReply(route, endpoint, index);
    const etag = etagOf(body);
    if (condition !== null && condition === etag) {
      // A 304 carries the ETag but no Link header, as GitHub's does.
      return { status: 1, stdout: `${head(304, "Not Modified", { Etag: etag.slice(2) })}\n\n`, stderr: "gh: HTTP 304" };
    }
    return { status: 0, stdout: `${head(200, "OK", { Etag: etag, ...headers })}\n\n${body}`, stderr: "" };
  };
  return { spawn, calls };
}

// The closure snapshot fixture's routes (closure-snapshot.test-support.mjs) as fake GitHub routes: a
// slurped reply becomes its pages, any other reply one object, and a failed reply that failure.
export function githubRoutes(fixtureRoutes) {
  const routes = {};
  for (const [endpoint, reply] of Object.entries(fixtureRoutes)) {
    if (reply.status !== 0) {
      routes[endpoint] = { failure: { status: reply.status, stderr: reply.stderr } };
      continue;
    }
    const value = JSON.parse(reply.stdout);
    routes[endpoint] = Array.isArray(value) ? { pages: value } : { value };
  }
  return routes;
}
