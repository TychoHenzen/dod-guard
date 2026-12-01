"""question_box: the question and buttons that the desktop app shows under
the final message, read from the turn's wrap_up call."""
import json
import unittest

import support  # noqa: F401  (puts hooks/ on the import path)
from gate_box import question_box


def box_of(params, name='mcp__ccd_turn__wrap_up', sidechain=False):
    """The question box of an assistant entry holding one tool call."""
    call = {'type': 'tool_use', 'name': name, 'input': params}
    return question_box({'type': 'assistant', 'isSidechain': sidechain,
                         'message': {'role': 'assistant', 'content': [call]}})


class QuestionBoxTest(unittest.TestCase):
    def test_the_question_is_read_with_its_buttons(self):
        actions = [{'label': 'Fix all'}, {'action': 'commit'}]
        self.assertEqual(box_of({'ask': 'Fix it?', 'actions': actions}),
                         'Fix it? Buttons: "Fix all", "commit"')

    def test_buttons_sent_as_a_json_string_are_read(self):
        actions = json.dumps([{'label': 'Yes'}])
        self.assertEqual(box_of({'ask': 'Go on?', 'actions': actions}),
                         'Go on? Buttons: "Yes"')

    def test_unreadable_buttons_leave_the_question_alone(self):
        self.assertEqual(box_of({'ask': 'Go on?', 'actions': '[oops'}),
                         'Go on?')

    def test_a_wrap_up_without_a_question_shows_no_box(self):
        self.assertEqual(box_of({'recap': 'Done.', 'actions': []}), '')

    def test_other_tools_and_subagents_show_no_box(self):
        self.assertEqual(box_of({'ask': 'Go on?'}, name='Bash'), '')
        self.assertEqual(box_of({'ask': 'Go on?'}, sidechain=True), '')


if __name__ == '__main__':
    unittest.main()
