// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import assert from "node:assert/strict";
// biome-ignore lint/correctness/noNodejsModules: This file runs with Node's test runner.
import test from "node:test";
import { isTransientFailure, RETRY_PAUSES_MS, retryTransient, sleep } from "./snapshot-retry.mjs";
import { guardedRunner } from "./snapshot-runner.mjs";

const ENDPOINT = "repos/owner/repo/issues/7/comments?per_page=100";
const ARGS = ["api", ENDPOINT];
const SUCCESS = { status: 0, stdout: "[]", stderr: "" };
const TLS_TIMEOUT = `Get "https://api.github.com/${ENDPOINT}": net/http: TLS handshake timeout`;
const ALL_TRIES = RETRY_PAUSES_MS.length + 1;

function failed(stderr) {
  return { status: 1, stdout: "", stderr };
}

// A gh runner that gives the replies in order, and a pause that records each wait instead of sleeping.
function scripted(...replies) {
  const calls = [];
  const pauses = [];
  const runner = (args) => {
    calls.push(args);
    const reply = replies[calls.length - 1];
    if (reply instanceof Error) {
      throw reply;
    }
    return reply;
  };
  const read = guardedRunner(runner, { pause: (milliseconds) => pauses.push(milliseconds) });
  return { calls, pauses, read };
}

test("a read that timed out in the TLS handshake is asked again and its answer is returned", () => {
  const { calls, pauses, read } = scripted(failed(TLS_TIMEOUT), SUCCESS);

  assert.equal(read(ARGS), SUCCESS);
  assert.equal(calls.length, 2);
  assert.deepEqual(pauses, [RETRY_PAUSES_MS[0]]);
});

test("a gh that throws on a dropped connection is asked again too", () => {
  const dropped = new Error(`Get "https://api.github.com/${ENDPOINT}": unexpected EOF`);
  const { calls, read } = scripted(dropped, SUCCESS);

  assert.equal(read(ARGS), SUCCESS);
  assert.equal(calls.length, 2);
});

test("a read that keeps failing is tried three times and then fails, naming its endpoint once", () => {
  const busy = failed("gh: Server Error (HTTP 502)");
  const { calls, pauses, read } = scripted(busy, busy, busy);

  assert.throws(
    () => read(ARGS),
    (error) => {
      assert.equal(error.message, `closure snapshot read failed: ${ENDPOINT}: gh: Server Error (HTTP 502)`);
      return true;
    },
  );
  assert.equal(calls.length, ALL_TRIES);
  assert.deepEqual(pauses, RETRY_PAUSES_MS);
});

test("a failure that does not pass on its own fails at once, without a pause", () => {
  for (const stderr of ["gh: Server Error (HTTP 500)", "gh: Bad credentials (HTTP 401)", "gh: Not Found (HTTP 404)"]) {
    const { calls, pauses, read } = scripted(failed(stderr), SUCCESS);

    assert.throws(
      () => read(ARGS),
      (error) => error.message.endsWith(stderr),
    );
    assert.equal(calls.length, 1, stderr);
    assert.deepEqual(pauses, [], stderr);
  }
});

test("an answer that needed a second try is remembered like any other", () => {
  const { calls, read } = scripted(failed(TLS_TIMEOUT), SUCCESS);

  read(ARGS);
  read(ARGS);

  assert.equal(calls.length, 2);
});

test("only the failure texts seen from gh on a passing network or GitHub fault count as transient", () => {
  const transient = [
    TLS_TIMEOUT,
    "unexpected EOF",
    "gh: Server Error (HTTP 502)",
    "gh: Something went wrong (HTTP 503)",
    "HTTP 504: 504 Gateway Timeout (https://api.github.com/graphql)",
    "error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com",
    "gh: Something went wrong while executing your query on 2026-12-06T12:14:14Z. Please include " +
      "`F179:2E7443:182AAFC3:22D36C60:6B155195` when reporting this issue.",
  ];
  const lasting = [
    "gh: Server Error (HTTP 500)",
    "HTTP 5021",
    "gh: Not Found (HTTP 404)",
    "did not return JSON",
    "gh: Something went wrong (HTTP 500)",
    "error connecting to api.github.example.com",
  ];

  for (const message of transient) {
    assert.equal(isTransientFailure(new Error(message)), true, message);
  }
  for (const message of lasting) {
    assert.equal(isTransientFailure(new Error(message)), false, message);
  }
});

test("retryTransient waits each pause in turn and stops at the first answer", () => {
  const givenPauses = [1, 2];
  const waits = [];
  let tries = 0;
  const answer = retryTransient(
    () => {
      tries += 1;
      if (tries <= givenPauses.length) {
        throw new Error("unexpected EOF");
      }
      return "answer";
    },
    { pauses: givenPauses, pause: (milliseconds) => waits.push(milliseconds) },
  );

  assert.equal(answer, "answer");
  assert.deepEqual(waits, givenPauses);
});

test("sleep blocks for about the time it is given", () => {
  const asked = 50;
  const timerSlack = 5;
  const started = performance.now();

  sleep(asked);

  assert.ok(performance.now() - started >= asked - timerSlack);
});
