"""Reads a Claude Code transcript the way the owner lived it: which turn is
running, what the owner last typed, which final message they have read, and
the question box under this turn's final message."""
import json
from dataclasses import dataclass

from gate_box import question_box
from gate_entries import assistant_text, entry_text, starts_turn


@dataclass
class Seen:
    """What the owner has seen when a turn ends.

    turn is the uuid of the entry that started the turn. In a dispatcher run
    the owner types once and events start every later turn, so the key must
    come from the event, not from the owner's message. request is what the
    owner last typed, and by_event is True when an event started this turn.
    last_read is the final message the owner last replied to: finals that
    ended event-started turns may never have been opened. box is the
    question box shown under this turn's final message, if any."""
    turn: str = ''
    request: str = ''
    by_event: bool = False
    last_read: str = ''
    box: str = ''

    def start_turn(self, entry, last_text):
        """Record a user entry that starts a turn. last_text is the final
        message of the turn that just ended; a typed reply means it was read."""
        typed = entry_text(entry)
        self.turn = entry.get('uuid', '')
        self.by_event = not typed
        self.box = ''
        if typed:
            self.request = typed
            self.last_read = last_text or self.last_read


def parse_line(line):
    try:
        return json.loads(line)
    except ValueError:
        return None


def read_entries(transcript_path):
    """The entries of a JSONL transcript; a missing file reads empty."""
    try:
        with open(transcript_path, encoding='utf-8', errors='replace') as f:
            yield from (e for e in map(parse_line, f) if isinstance(e, dict))
    except OSError:
        return


def read_transcript(transcript_path):
    seen, last_text = Seen(), ''
    for entry in read_entries(transcript_path):
        seen.box = question_box(entry) or seen.box
        text = assistant_text(entry)
        if text:
            last_text = text
        elif starts_turn(entry):
            seen.start_turn(entry, last_text)
            last_text = ''
    return seen
