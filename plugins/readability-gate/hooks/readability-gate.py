#!/usr/bin/env python3
"""The readability gate's hook entry point. It checks that what Claude
writes reads the way a person would say it, and that the final message of a
turn answers the owner without stopping to ask about work they already asked
for. Each hook event goes to the check that owns it:

- SessionStart puts the writing rules (prompts/guide.md) in Claude's context.
- PreToolUse reads the prose a tool call is about to send
  (gate_prose_check.py).
- Stop reads the final message of the turn (gate_stop.py).

Every check fails open. Set READABILITY_GATE=off to skip them all. See
README.md.
"""
import json
import os
import sys

from gate_prose_check import handle_pre_tool_use
from gate_reader import TOKEN_PATH, load_prompt
from gate_state import log
from gate_stop import handle_stop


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
