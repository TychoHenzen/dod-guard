"""The PreToolUse check on prose that Claude is about to send.

Before Claude writes a Markdown file, posts an issue or pull request body, or
sends a prompt to a subagent (gate_prose.py), a reader model (prompts/
prose.md) looks for sentences no person would write. The call is denied once
per text per turn, with each problem sentence and how a person would write
it, and the same text goes through on the next try.
"""
import json
import time

from gate_prose import prose_of
from gate_reader import ask_reader, load_prompt
from gate_state import load_state, log, save_state
from gate_text import sections, verdicts
from gate_transcript import read_transcript

PROSE_INPUT = 'WHAT THIS IS: %s\n\nTHE TEXT:\n%s'


def prose_problems(reply):
    """The problem sentences when the prose reader's verdict is FAIL, or ''
    when it passes. Raises when the reply has no problems or no verdict."""
    problems = sections(reply).get('PROBLEMS')
    found = verdicts(reply)
    if not problems or not found:
        raise RuntimeError('prose review is incomplete: %r' % reply[:200])
    if found[-1].upper() != 'FAIL' or '|' not in problems:
        return ''
    return problems


def review_prose(prose):
    """The problem sentences the prose reader found in a Prose, or '' when
    every sentence reads naturally."""
    reply = ask_reader(PROSE_INPUT % (prose.kind, prose.text), prompt='prose')
    return prose_problems(reply)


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
