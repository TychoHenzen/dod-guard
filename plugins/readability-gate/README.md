# readability-gate

Hooks that check that what Claude writes reads the way a person would say it.
Before Claude stops, a Stop hook checks that the final message answers the
owner in plain spoken English, stands on its own, and does not stop to ask
permission for work the owner already asked for. The owner reads only that
message, often as a phone notification. Before Claude writes a Markdown file,
posts a GitHub issue or pull request body, or sends a prompt to a subagent, a
PreToolUse hook checks that text for sentences no person would write.

## What the owner has read

The owner has read their own request and the one final message they last
replied to. Nothing else counts as read: not text from earlier in the same
turn, and not the final messages of turns that a task notification or other
event started, since the owner may never have opened those.

## What it checks

One reader model (`claude -p` with Sonnet) plays the owner, who wants to
understand the message on the first read and wants it written the way a person
would talk to them. It gets the owner's request, the message they last replied
to, the names of their installed plugins and skills, the new message, and the
question box that the desktop app shows under it, taken from the turn's
`wrap_up` call. It writes four sections: what it understood, up to six
problems, the message the owner wanted, and a verdict. Each problem line starts
with its kind. The problems it looks for come from
[talk-normal](https://github.com/hexiecs/talk-normal), plus references the
owner has never seen, agreement given without a reason, and stalling:

- **Answer.** What the owner asked for is in the first sentence or two, and is
  given rather than pointed at.
- **Unread references.** A number, file, check, script or label that the
  message uses as if the owner knew it.
- **Unnatural.** A sentence that no person would say out loud to a colleague:
  a thing doing what a person does, no one named where someone acts, a goal
  written as if it already happened, a label and a colon standing in for a
  sentence, an "it" or "that" the owner has to work out from elsewhere,
  shorthand made up during the work, or missing joining words. A long
  sentence is fine when it reads naturally.
- **Not needed.** Anything the owner did not ask about and does not need to
  act on now. Claude's own process (searches, failed tools, retries, notes for
  itself or for a hook), counts and file names nobody asked for, a point made
  twice.
- **Voice.** It sounds like a report, a form or a legal document.
- **Decisions.** A decision that does not say what each choice does and which
  one Claude recommends.
- **Padding.** Filler, restating the question, "not X, but Y" frames, summary
  labels, offer menus at the end, bullets used as decoration.
- **Easy agreement.** Agreeing with a claim the owner made, or reversing an
  earlier answer, without the fact or argument that changed Claude's mind.
  Praise that names nothing specific. This alone does not fail a message,
  because the reader cannot see the evidence from earlier in the turn. One
  case does fail: see below.
- **Stalling.** The message or the question box stops to ask permission for
  something the request already covers or that is its obvious next step:
  whether to continue, commit, fix what Claude broke or found in the code it
  was changing, run a review or fix its findings, merge, or carry on with a
  plan the owner already approved.

The wanted message answers what the owner asked, then stops. It is written in
complete, natural sentences that name who did what and keep the words that
connect the ideas. It says whether an instruction is done and what came of it,
answers a question directly, gives in full anything the owner asked to see,
and says what happened if Claude kept working on its own. Then it adds only
what the owner must do or decide now, with Claude's recommendation. It asks a
question only when Claude cannot go on without the answer, and never asks
whether to continue. It leaves out everything else, even when true:
other work, decisions raised before the request, caveats about what was not
tested, background, and how Claude found things. The owner can ask for those.

Two things stay even when the owner did not ask for them. One is a
correction, a disagreement, or a warning that what they asked for will not
work, with its reason. The other is the reason Claude gives when it agrees
with the owner's claim or reverses an earlier answer. Before this rule, the
reader cut that reason as something the owner did not ask about: on a message
that agreed and said why, all 3 test runs kept only "Done" and the change. A
bare agreement is the one the owner cannot check. When Claude gives no
reason, the wanted message has a note asking what changed its mind.

The wanted message uses only facts from the real message. Where the owner
needs something the message does not give, such as a recommendation, the
reader writes a note in square brackets instead of making it up. A note asks
for a fact, never for permission to go on: when notes could ask whether to
proceed, Claude turned them into real questions, and 75 of 105 drafts in one
24-hour period held a question such as "Should I continue?".

Text in a code block is material for somewhere else, so only its purpose is
checked, not its wording.

## When a message fails

Code decides, in `hooks/gate_verdict.py`. A message fails when either is true:

- The reader's verdict is FAIL. The verdict covers only whether the owner can
  act on the message: the answer is missing or buried, it relies on something
  the owner cannot place, it asks for a decision the owner cannot make, it
  stops to ask permission for something the request already covers, or it
  takes back or contradicts a warning from the message the owner replied to
  with no reason from Claude or the owner. Without that last case, a message
  that gave in to pushback passed in 2 of 2 test runs, and the reader's
  question about the dropped warning never reached the owner. With it, that
  message failed in 3 of 3 runs. An agreement that gave its reason, a risk the
  owner accepted, and a turn that moved on to the next task each passed in 3 of
  3. An earlier wording, "drops a warning", failed that last turn in 2 of 3
  runs.
- The wanted message is at least 60 words and at least 30% shorter, and the
  reader listed a problem of the kind "Not needed" or "Padding". Words inside
  code blocks are not counted.

The length rule exists because a reader asked for a holistic verdict passed
long, report-style messages while listing three or four real problems in
them. It used to apply whenever the reader listed any problem. The reader's
draft was then told to use "two to four short spoken sentences", so most
messages over about 80 words failed and were replaced with a draft cut by 60
to 75 percent, which read like a telegram. Now the rule applies only when the
reader has found material the owner does not need, so it cuts content rather
than compressing sentences.

## What happens on a failure

The hook blocks the stop once per turn. The reason holds the reader's notes and
its wanted message. When the reader says Claude stopped to ask permission for
something the request already covers, Claude does that work instead, and then
sends the draft with what it did in place of the question. Otherwise Claude
sends that draft as its message, with four changes only: it fixes any fact the
draft got wrong, replaces each note in square brackets with the fact it asks
for, drops any question or recommendation it does not mean, and rewrites any
sentence a person would not say. It adds nothing else. The rewrite is not
checked again, so a turn costs at most one extra wait.

## The prose check

Before Claude writes or edits a Markdown file, posts a body with `gh issue` or
`gh pr` (`create`, `edit` or `comment` with `--body` or `-b`), or sends a prompt
to a subagent, a PreToolUse hook gives the new text to a second reader, with
`prompts/prose.md` as its instructions. That reader judges only whether the
sentences read the way a person would write them, not the content or the
length. It lists each problem sentence, what is wrong with it, and how a person
would write it. When it fails the text, the hook denies the call with that list
(`prompts/prose_feedback.md`), and Claude rewrites the text and makes the call
again.

- For an edit, the reader gets each changed paragraph as it will read after
  the edit, with the paragraph before it, because a vague "it" or "that" can
  only be judged against what it points back to.
- Code blocks are folded into a marker, and text under 25 words is not read.
- Each text is denied at most once per turn, counted by file path, by `gh`
  command, or by subagent, so a call never loops. A subagent's own calls are
  counted apart from the main session's.
- The check fails open without a notice, because a broken check would
  otherwise print one on every tool call. The Stop check reports the same
  cause, such as a missing token, at the end of the turn.

Text that the final message check never saw is where most of the clipped
writing came from: game design prompts, issue bodies and agent prompts were
written to files or sent to subagents without any check.

## At session start

A SessionStart hook adds a short version of the same rules to Claude's context
on startup, resume, clear and compaction. This is how talk-normal itself works:
a prompt read before writing. The guide covers everything Claude writes for a
person or an agent to read, not only the last message, and it says when to ask
the owner and when to keep working. The guide states only what to do, with no
examples of what to avoid, because talk-normal found that a quoted bad example
gets copied. Its one example is the owner's own rewrite of a sentence they
complained about.

The guide has a second part, on answering the owner's claims, plans and
pushback. It covers every reply and decision in the turn, such as whether to
change the work after the owner pushes back, not only the last message.
Claude answers from the evidence. When the owner is right, it says so plainly
and gives the reason. When they are wrong, it says so in the first sentence. It
corrects a false premise before answering, and changes its position only for a
new fact or argument, which it names. Full agreement is a normal answer, so the
rules never ask for an objection that does not exist. In test runs with Opus,
the old and the new guide each ran 6 prompts twice. On the 3 prompts where the
owner was right, all 12 answers agreed plainly, and none added an objection.
On the 2 prompts that pushed back with no new evidence, all 8 answers held the
correct answer. On a false premise, all 4 answers corrected it, and only the
new guide named the premise first. The ideas come from the
core rules of [candor](https://github.com/itsryanlenk/candor), rewritten in the
guide's style. The Stop check changed with the guide, because the reader
used to cut the reason from a message that agreed with the owner. That left
the bare agreement the guide rules out.

## What it no longer does

Earlier versions tried other checks. Each one made messages worse:

- A rule to use short sentences with one point each, and a reader that
  flagged any sentence over about 20 words or with a clause inside another.
  Splitting each thought into one-point sentences dropped the words that
  connect ideas, such as "because" and "which means", so later sentences had
  to point back with a vague "it", "that" or "one". The owner found the
  result unreadable in documents and prompts as well as in final messages.
- An ASD-STE100 grammar audit. Its rewrites read like a translated manual.
- A reader that forgot every earlier turn, so each update re-explained
  everything from the start.
- A spaCy density check flagged stacked nouns, relative clauses without
  "that", and long dependencies. Over half of its noun-stack findings were
  tokenizer noise, such as `dod-guard` split into three words or a list number.
  Its fixes made messages stiffer rather than clearer.
- A repetition check counted the last three final messages as read and asked
  Claude to cut sentences that repeated them. It cut decision lists the owner
  had just asked to see again, and the rewrites pointed at "items 1 to 5 of my
  last report" instead.
- A reader verdict on the whole message, where padding failed only at three or
  more cases. It passed a 293-word report three times out of three. Its
  feedback asked Claude to keep every fact, so rewrites grew instead of
  shrinking.
- A wanted message that kept every decision and point of the draft in fewer
  words, with feedback that used it only as a shape and let Claude add back
  what the owner needed. Rewrites came back at 0.80 of the draft's length. The
  owner rated all 18 rewrites of six such drafts not good enough to send.

## Requirements

- Python 3 on `PATH` as `python`.
- The `claude` CLI on `PATH`. The reader check runs it in print mode.

## Sign-in for the reader check

The reader check runs `claude -p`, which needs a credential. The normal `/login`
session works, but it can expire when the desktop app and the CLI share it.
A token from `claude setup-token` lasts a year. Save it in
`~/.claude/readability-gate.token` and the hook passes it to the CLI as
`CLAUDE_CODE_OAUTH_TOKEN`.

## Turning it off

Set `READABILITY_GATE=off` in the environment to skip the check. The hook sets
it for its own `claude -p` call, and that call loads no settings or plugins, so
the reader is never checked itself.

## When something goes wrong

The hooks fail open. On any error in the Stop check, Claude stops normally, and
the hook shows "Readability check did not run: ..." with the reason. On any
error in the prose check, the tool call goes ahead. Every pass, block, denial
and error is logged in `~/.claude/hook-state/readability-gate.log`. The
per-session block count lives next to it in `<session id>.gate.json`, and the
texts the prose check has denied this turn in `<session id>.prose.json`.

## What ships

| Path | Role |
|------|------|
| `hooks/readability-gate.py` | Hook entry: sends each event to its check, adds the guide at session start, and fails open |
| `hooks/gate_stop.py` | The Stop check: reviews the final message and blocks it once per turn |
| `hooks/gate_prose_check.py` | The PreToolUse check: reviews the prose a call is about to send and denies it once per text per turn |
| `hooks/gate_prose.py` | Finds the prose a tool call is about to send: a Markdown write or edit, a `gh` body, a subagent prompt |
| `hooks/gate_edits.py` | Applies an Edit or MultiEdit to the file's text and cuts out the changed paragraphs |
| `hooks/gate_gh.py` | Reads the body out of a `gh issue` or `gh pr` command |
| `hooks/gate_transcript.py` | Reads the transcript: the current turn, the owner's request, the message they last replied to, the question box |
| `hooks/gate_entries.py` | Reads single transcript entries: which ones the owner typed and which ones start a turn |
| `hooks/gate_box.py` | Reads the question box from the turn's `wrap_up` call |
| `hooks/gate_state.py` | The log, the per-session block count and the texts denied this turn |
| `hooks/gate_input.py` | Builds the final message reader's input: the owner's tools, request, last-read message and question box |
| `hooks/gate_reader.py` | Runs the reader models |
| `hooks/gate_text.py` | Splits a reader's reply into its sections, and counts the words outside code blocks |
| `hooks/gate_verdict.py` | Decides whether the final message passes or fails |
| `prompts/reader.md` | The final message reader's instructions |
| `prompts/feedback.md` | What Claude is told on a failure; `{notes}` and `{wanted}` are replaced by the reader's notes and draft |
| `prompts/prose.md` | The prose reader's instructions |
| `prompts/prose_feedback.md` | What Claude is told when a call is denied; `{kind}` and `{problems}` are replaced |
| `prompts/guide.md` | The writing rules, when to ask the owner, and the rules for answering claims and pushback, added to context at session start |
| `tests/` | Tests for transcript reading, the question box, the reader input, the reply sections, the verdict, the block path, the prose check and the guide, with shared setup in `tests/support.py`; no model call |
| `.claude-plugin/plugin.json` | Plugin manifest; registers the SessionStart, PreToolUse and Stop hooks |

The prompts are plain text files so their wording can change without touching
the code.

Run the tests with `python -m unittest discover plugins/readability-gate/tests`.

No MCP server, no skills, no agents. Claude Code only: Codex has no matching
Stop hook for plugins, so this plugin has no Codex manifest.

## Install

1. Install the plugin from the `dod-guard-monorepo` marketplace.
2. If you ran this hook before as a script in `~/.claude/hooks/`, remove that
   entry from your `settings.json`. Two copies share one block count, so they
   would use up the rewrite in one round.
3. Start a new session. Claude Code loads plugin hooks at session start.
