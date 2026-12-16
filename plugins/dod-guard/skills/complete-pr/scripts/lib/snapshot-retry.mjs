// A snapshot makes a few hundred GitHub reads in a row, each through a fresh gh process, and one failed
// read fails the whole snapshot. A read that failed for a reason that passes on its own is asked again
// after a pause. Only reads come through here, so asking again never repeats a write.
import { messageOf } from "./snapshot-failure.mjs";

// ASSUMPTION: gh words passing failures as it did in the failed Archon runs of November and December 2026.
// GitHub answers "Something went wrong while executing your query" with HTTP 200 when its own backend times
// out, and gh says "error connecting to api.github.com" when it cannot connect at all. Any other failure,
// an HTTP 500 included, counts at once.
const TRANSIENT = [
  /TLS handshake timeout/u,
  /unexpected EOF/u,
  /forcibly closed by the remote host/u,
  /connection reset by peer/u,
  /\bHTTP 50[234]\b/u,
  /error connecting to api\.github\.com/u,
  /Something went wrong while executing your query/u,
];

// Four more tries over about 100 seconds. Ten seconds of tries did not outlast the network drops of
// 14 and 15 December 2026, which ended two Archon builds after 6.7 and 2.1 hours of work.
const PAUSE_SECONDS = [2, 8, 30, 60];
const MS_PER_SECOND = 1000;
export const RETRY_PAUSES_MS = PAUSE_SECONDS.map((seconds) => seconds * MS_PER_SECOND);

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
