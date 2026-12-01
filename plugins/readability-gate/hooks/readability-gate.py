#!/usr/bin/env python3
"""Stop and PreToolUse hooks: check that what Claude writes reads the way a
person would say it, and that the final message of a turn answers the owner
without stopping to ask about work they already asked for.

The owner reads almost only the last assistant message of each turn, often as
a phone notification. A reader model plays the owner (gate_reader.py, rules in
prompts/reader.md) and writes the message the owner wanted. The message fails
when the owner cannot act on it, or when that draft is much shorter because
the message holds material the owner does not need (gate_verdict.py). A
failing message goes back once, with the draft as the target.

Before Claude writes a Markdown file, posts an issue or pull request body, or
sends a prompt to a subagent (gate_prose.py), a second reader (prompts/
prose.md) looks for sentences no person would write. The call is stopped once
per text per turn, with the problem sentences and how a person would write
them. At session start the writing rules go into Claude's context
(prompts/guide.md). Fails open on any error. Set READABILITY_GATE=off to
skip. See README.md.
"""
import json
import os
import sys
import time

from gate_prose import prose_of
from gate_reader import TOKEN_PATH, load_prompt, review, review_prose
from gate_state import load_state, log, save_state
from gate_transcript import read_transcript

MIN_CHARS = 80
# A second block mostly brought new nitpicks instead of a better message, and
# each one costs the owner another wait.
MAX_BLOCKS_PER_TURN = 1


def feedback(result):
    text = load_prompt('feedback').replace('{wanted}', result.wanted)
    return text.replace('{notes}', result.notes)


def gate(message, session_id, seen):
    """Block the stop at most MAX_BLOCKS_PER_TURN times when the reader's
    review fails the message."""
    state = load_state(session_id, seen.turn)
    if state['blocks'] >= MAX_BLOCKS_PER_TURN:
        return
    tag = '%s turn=%s' % (session_id[:8], seen.turn[:8])
    started = time.time()
    result = review(message, seen)
    if not result.reason:
        log('passed %s in %.1fs, %s'
            % (tag, time.time() - started, result.size))
        return
    state['blocks'] += 1
    save_state(session_id, state)
    log('blocked %s #%d, %s, %s: %s'
        % (tag, state['blocks'], result.reason, result.size,
           result.notes.replace('\n', ' | ')[:500]))
    print(json.dumps({'decision': 'block', 'reason': feedback(result)}))


def handle_stop(data):
    message = (data.get('last_assistant_message') or '').strip()
    session_id = data.get('session_id', '')
    transcript = data.get('transcript_path', '')
    if len(message) >= MIN_CHARS and session_id and transcript:
        gate(message, session_id, read_transcript(transcript))


def deny(reason):
    decision = dict(hookEventName='PreToolUse', permissionDecision='deny',
                    permissionDecisionReason=reason)
    print(json.dumps({'hookSpecificOutput': decision}))


def check_prose(prose, session_id, turn):
    """Stop the call once per text per turn when the prose reader finds
    sentences a person would not write."""
    state = load_state(session_id, turn, kind='prose')
    if prose.target in state['denied']:
        return
    tag = '%s turn=%s %s' % (session_id[:8], turn[:8], prose.target[-60:])
    started = time.time()
    problems = review_prose(prose)
    if not problems:
        log('prose passed %s in %.1fs' % (tag, time.time() - started))
        return
    state['denied'].append(prose.target)
    save_state(session_id, state, kind='prose')
    log('prose denied %s: %s' % (tag, problems.replace('\n', ' | ')[:500]))
    deny(load_prompt('prose_feedback').replace('{kind}', prose.kind)
         .replace('{problems}', problems))


def handle_pre_tool_use(data):
    prose = prose_of(data.get('tool_name', ''), data.get('tool_input') or {})
    session_id = data.get('session_id', '')
    if prose is None or not session_id:
        return
    # A subagent's calls share the session's turn, so its own name is part
    # of the key that limits each text to one denial.
    if data.get('agent_id'):
        prose.target = '%s @%s' % (prose.target, data['agent_id'])
    turn = read_transcript(data.get('transcript_path', '')).turn
    check_prose(prose, session_id, turn)


def handle_session_start(_data):
    """Put the writing rules in Claude's context before the first draft:
    talk-normal works this way, a prompt read before writing."""
    context = dict(
        hookEventName='SessionStart', additionalContext=load_prompt('guide'))
    print(json.dumps({'hookSpecificOutput': context}))


HANDLERS = {'SessionStart': handle_session_start, 'Stop': handle_stop,
            'PreToolUse': handle_pre_tool_use}


def fail_open(error, event):
    log('error in %s: %r' % (event, error))
    # ASSUMPTION: a broken prose check should not print a notice on every
    # tool call. The log keeps the error, and the Stop check shows the same
    # cause, such as a missing token, once at the end of the turn.
    if event == 'PreToolUse':
        return
    # Failing open silently made a dead gate look like a passing one.
    hint = ''
    if not os.path.exists(TOKEN_PATH):
        hint = ' Fix: run `claude setup-token` and save the token in %s.' % (
            TOKEN_PATH)
    notice = 'Readability check did not run: %s%s' % (error, hint)
    print(json.dumps({'systemMessage': notice}))


def main():
    if os.environ.get('READABILITY_GATE', '').lower() == 'off':
        return
    event = ''
    try:
        data = json.loads(sys.stdin.read().lstrip(chr(0xFEFF)))
        event = data.get('hook_event_name', '')
        handler = HANDLERS.get(event)
        if handler:
            handler(data)
    except Exception as e:  # fail open: never trap the session on a gate error
        fail_open(e, event)


if __name__ == '__main__':
    main()
