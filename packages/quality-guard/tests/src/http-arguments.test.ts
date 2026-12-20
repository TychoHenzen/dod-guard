import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHttpCliOptions } from "../../src/http.js";

test("E1: a port written after a space is used", () => {
  assert.equal(parseHttpCliOptions(["--port", "8000"], {}).port, 8000);
});

test("E2: host, path and health path also accept a space", () => {
  const args = ["--port=8000", "--host", "localhost", "--path", "/tools"];
  assert.deepEqual(
    parseHttpCliOptions([...args, "--health-path", "/alive"], {}),
    {
      host: "localhost",
      port: 8000,
      path: "/tools",
      healthPath: "/alive",
    },
  );
});

test("E3: an unknown argument names itself and shows --port=N", () => {
  assert.throws(
    () => parseHttpCliOptions(["--prot=8000"], {}),
    (error: Error) =>
      error.message.includes("--prot=8000") &&
      error.message.includes("--port=N"),
  );
  assert.throws(
    () => parseHttpCliOptions(["8000"], {}),
    /unknown HTTP argument 8000/,
  );
  assert.throws(
    () => parseHttpCliOptions(["--port=8000", "--bogus"], {}),
    /--bogus/,
  );
});

test("E4: a port option with no number is refused", () => {
  const withoutNumber = [
    ["--port"],
    ["--port="],
    ["--port", "--host=localhost"],
    ["--host=localhost", "--port"],
  ];
  for (const args of withoutNumber) {
    assert.throws(
      () => parseHttpCliOptions(args, {}),
      /--port has no value; write --port=N/,
      args.join(" "),
    );
  }
});

test("E4: a missing value is refused for every option", () => {
  for (const name of ["--host", "--path", "--health-path"]) {
    for (const args of [[name], [`${name}=`], [name, "--port=1"]]) {
      assert.throws(
        () => parseHttpCliOptions(args, {}),
        new RegExp(`${name} has no value`),
      );
    }
  }
});

test("Keeps: --port=N, MCP_HOST_PORT and argument over environment", () => {
  assert.equal(parseHttpCliOptions(["--port=8123"], {}).port, 8123);
  assert.equal(parseHttpCliOptions([], { MCP_HOST_PORT: "8124" }).port, 8124);
  const spaced = parseHttpCliOptions(["--port", "8125"], {
    MCP_HOST_PORT: "8124",
  });
  assert.equal(spaced.port, 8125);
  assert.equal(parseHttpCliOptions([], {}).port, 21_720);
});
