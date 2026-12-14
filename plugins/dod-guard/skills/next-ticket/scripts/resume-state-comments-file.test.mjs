// The comments file resume-state reads. Windows PowerShell 5.1 `>` writes it as UTF-16 with a byte-order mark, so
// the command reads it through the shared text reader that handoff-proof.mjs uses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { handoff, TIP, TIP_DATE } from "./testing/resume-fixtures.mjs";
import { runResume } from "./testing/resume-repo.mjs";

const FAKE_TIP = { tip: TIP, tipDate: TIP_DATE, ahead: 3 };
const run = (t, raw) => runResume(t, { raw, tip: FAKE_TIP });

test("a comments file marked as UTF-16 or UTF-8 gives the result the unmarked file gives", (t) => {
  const text = JSON.stringify([handoff(1, TIP)]);
  const unmarked = run(t, text);
  assert.equal(JSON.parse(unmarked.out).state, "live-handoff", unmarked.out);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  const utf8 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
  for (const raw of [utf16, utf8]) {
    const marked = run(t, raw);
    assert.equal(marked.code, 0, marked.err);
    assert.equal(marked.out, unmarked.out);
  }
});

test("a comments file that is not UTF-8 text is refused by name", (t) => {
  const refused = run(t, Buffer.from([0x5b, 0xe9, 0x5d]));
  assert.equal(refused.code, 2);
  assert.match(refused.err, /^--comments-file \S+ is not UTF-8 text/);
});
