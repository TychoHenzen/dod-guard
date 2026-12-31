import { requireCap } from "../../../../lib/github-text.mjs";
import { anchoredThreads } from "./anchor-findings.mjs";
import { fileMarker, findingMarker, widestLabelled } from "./visible-ids.mjs";

// Each field is clipped before the body is built, so the check only fires when
// a template changes. It measures the comment with the GH-<id> the label step
// adds after the post, so the edited comment fits too.
function inlineComments(blocking) {
  return blocking.map(({ anchored, body }) => {
    requireCap("reviewComment", widestLabelled(body), `The inline comment on ${anchored.path}:${anchored.line}`);
    return { ...anchored, body };
  });
}

const onLine = ({ anchored }) => anchored.subject !== "file";

// A thread on a whole file goes out as its own comment after the review, with a marker that ties it to this head.
function fileComments(blocking, headSha) {
  return blocking.map(({ anchored, body }) => {
    const marked = `${body.trimEnd()}\n\n${fileMarker(headSha)}`;
    requireCap("reviewComment", widestLabelled(marked), `The whole-file comment on ${anchored.path}`);
    return { commit_id: headSha, path: anchored.path, subject_type: "file", body: marked };
  });
}

function numberedThreads(checked, threads, headSha) {
  return anchoredThreads(checked, threads).map((thread, index) => ({
    ...thread,
    body: `${thread.body.trimEnd()}\n\n${findingMarker(headSha, index + 1)}`,
  }));
}

export function threadComments(checked, threads, headSha) {
  const placed = numberedThreads(checked, threads, headSha);
  return {
    comments: inlineComments(placed.filter(onLine)),
    wholeFile: fileComments(
      placed.filter((thread) => !onLine(thread)),
      headSha,
    ),
  };
}
