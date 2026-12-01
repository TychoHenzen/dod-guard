"""The question box that the desktop app shows under the final message. It
comes from the turn's wrap_up call, and most questions that stall a turn are
asked there rather than in the message."""
import json

from gate_entries import content_of, is_main_assistant_entry, parts_of


def parsed_actions(actions):
    """A wrap_up call's actions, which may arrive as a JSON string."""
    if not isinstance(actions, str):
        return actions
    try:
        return json.loads(actions)
    except ValueError:
        return []


def label_of(action):
    if not isinstance(action, dict):
        return ''
    return action.get('label') or action.get('action') or ''


def button_labels(actions):
    actions = parsed_actions(actions)
    if not isinstance(actions, list):
        return []
    return [label for label in map(label_of, actions) if label]


def tool_calls(entry):
    """The tool calls in a main-thread assistant entry."""
    content = content_of(entry)
    if not is_main_assistant_entry(entry) or not isinstance(content, list):
        return []
    return parts_of(content, 'tool_use')


def wrap_up_inputs(entry):
    """The input of each wrap_up call in the entry."""
    return [call.get('input') or {} for call in tool_calls(entry)
            if call.get('name', '').endswith('wrap_up')]


def box_text(params):
    """The question with its buttons, as 'Go on? Buttons: "Yes", "No"'."""
    ask = str(params.get('ask') or '').strip()
    labels = button_labels(params.get('actions'))
    if not ask or not labels:
        return ask
    buttons = ', '.join('"%s"' % label for label in labels)
    return '%s Buttons: %s' % (ask, buttons)


def question_box(entry):
    """The question box an entry shows, with its buttons; '' when the entry
    shows none."""
    return next(filter(None, map(box_text, wrap_up_inputs(entry))), '')
