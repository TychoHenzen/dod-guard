import assert from "node:assert/strict";
import { test } from "node:test";
import { parseKnowledgeHttpCliOptions as parse } from "../src/http.js";

test("E1: a port written after a space is used", () => {
  assert.equal(parse(["--port", "8001"], {}).port, 8001);
});

test("E2: host, path and health path also accept a space", () => {
  const args = ["--health-path", "/alive", "--path", "/tools", "--host", "localhost", "--port", "8001"];
  assert.deepEqual(parse(args, {}), { host: "localhost", port: 8001, path: "/tools", healthPath: "/alive" });
});

test("E3: an unknown argument names itself and shows --port=N", () => {
  assert.throws(
    () => parse(["--prot=8000"], {}),
    (error: Error) => error.message.includes("--prot=8000") && error.message.includes("--port=N"),
  );
  assert.throws(() => parse(["8000"], {}), /unknown HTTP argument 8000/);
  assert.throws(() => parse(["--port=8000", "--bogus"], {}), /--bogus/);
});

test("E4: a port option with no number is refused", () => {
  for (const args of [["--port"], ["--port="], ["--port", "--host=localhost"], ["--host=localhost", "--port"]]) {
    assert.throws(() => parse(args, {}), /--port has no value; write --port=N/, args.join(" "));
  }
});

test("E4: a missing value is refused for every option", () => {
  for (const name of ["--host", "--path", "--health-path"]) {
    for (const args of [[name], [`${name}=`], [name, "--port=1"]]) {
      assert.throws(() => parse(args, {}), new RegExp(`${name} has no value`));
    }
  }
});

test("Keeps: --port=N, MCP_HOST_PORT and argument over environment", () => {
  assert.equal(parse(["--port=8123"], {}).port, 8123);
  assert.equal(parse([], { MCP_HOST_PORT: "8124" }).port, 8124);
  assert.equal(parse(["--port", "8125"], { MCP_HOST_PORT: "8124" }).port, 8125);
  assert.equal(parse([], {}).port, 21_721);
});
