"""The prose check before a tool call: one denial per text per turn, with
the problems in the reason. The reader is replaced by a stub, so no model is
called."""
import json
import unittest
from unittest import mock

import support
import gate_prose_check

PROSE = 'You can play a 7-day run end-to-end with no crashes or softlocks. ' * 4
PROBLEMS = '"A run plays end to end" | a run plays nothing | You can play it'


class CheckProseTest(unittest.TestCase):
    def setUp(self):
        support.use_temp_state(self)
        stub = mock.Mock(return_value=PROBLEMS)
        self.review = support.started(
            self, mock.patch.object(gate_prose_check, 'review_prose', stub))

    def call(self, target='a.md', agent=''):
        data = {'hook_event_name': 'PreToolUse', 'session_id': 's1',
                'tool_name': 'Write', 'transcript_path': 'none.jsonl',
                'tool_input': {'file_path': target, 'content': PROSE}}
        if agent:
            data['agent_id'] = agent
        return support.printed(gate_prose_check.handle_pre_tool_use, data)

    def test_a_failing_text_is_denied_with_the_problems(self):
        out = json.loads(self.call())['hookSpecificOutput']
        self.assertEqual(out['permissionDecision'], 'deny')
        self.assertIn(PROBLEMS, out['permissionDecisionReason'])
        self.assertIn('a.md', out['permissionDecisionReason'])

    def test_the_same_text_goes_through_on_the_next_try(self):
        self.call()
        self.assertEqual(self.call(), '')
        self.review.assert_called_once()

    def test_another_file_or_another_agent_is_checked_again(self):
        self.call()
        self.assertIn('deny', self.call(target='b.md'))
        self.assertIn('deny', self.call(agent='agent7'))

    def test_a_passing_text_goes_through(self):
        self.review.return_value = ''
        self.assertEqual(self.call(), '')


if __name__ == '__main__':
    unittest.main()
