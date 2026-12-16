import assert from "node:assert/strict";
import test from "node:test";
import { isTransientFailure, retryTransient, sleep } from "./snapshot-retry.mjs";

// guardedRunner's own retries are tested in snapshot-runner.test.mjs.

test("only the failure texts seen from gh on a passing network or GitHub fault count as transient", () => {
  const transient = [
    'Get "https://api.github.com/repos/owner/repo": net/http: TLS handshake timeout',
    "unexpected EOF",
    "read tcp 10.0.0.2:57842->140.82.121.5:443: wsarecv: An existing connection was forcibly closed by the remote host.",
    "read tcp 10.0.0.2:57842->140.82.121.5:443: read: connection reset by peer",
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
