// A snapshot makes a few hundred GitHub reads in a row, each through a fresh gh process, and one failed
// read fails the whole snapshot. A read that failed for a reason that passes on its own is asked again
// after a pause. Only reads come through here, so asking again never repeats a write.
import { messageOf } from "./snapshot-failure.mjs";

// ASSUMPTION: gh words these failures the way it did in the failed Archon runs of November and December
// 2026: "net/http: TLS handshake timeout", "unexpected EOF", "gh: Server Error (HTTP 502)",
// "HTTP 504: 504 Gateway Timeout", "error connecting to api.github.com" when it cannot open a connection
// at all, and GraphQL's "Something went wrong while executing your query on <time>", which GitHub
// returns with HTTP 200 when its own backend times out. Any other failure, an HTTP 500 included, counts
// at once.
const TRANSIENT = [
  /TLS handshake timeout/u,
  /unexpected EOF/u,
  /\bHTTP 50[234]\b/u,
  /error connecting to api\.github\.com/u,
  /Something went wrong while executing your query/u,
];

const FIRST_PAUSE_MS = 2000;
const SECOND_PAUSE_MS = 8000;

// Two more tries: the first after 2 seconds, the second after 8 more.
export const RETRY_PAUSES_MS = [FIRST_PAUSE_MS, SECOND_PAUSE_MS];

export function isTransientFailure(error) {
  const message = messageOf(error);
  return TRANSIENT.some((pattern) => pattern.test(message));
}

// The snapshot's reads are synchronous, so the pause blocks the thread instead of yielding.
export function sleep(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)), 0, 0, milliseconds);
}

// Runs the read, and after each transient failure waits the next pause and runs it again. The last try's
// failure is thrown as it is, so the message still names the read that failed.
export function retryTransient(read, { pauses = RETRY_PAUSES_MS, pause = sleep } = {}) {
  for (const milliseconds of pauses) {
    try {
      return read();
    } catch (error) {
      if (!isTransientFailure(error)) {
        throw error;
      }
      pause(milliseconds);
    }
  }
  return read();
}
