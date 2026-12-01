"""The Stop check: one block per turn, with the reader's notes and draft in
the reason. The reader is replaced by a stub, so no model is called."""
import json
import unittest
from unittest import mock

import support
import gate_stop
from gate_transcript import Seen
from gate_verdict import Review

NOTES = 'PROBLEMS:\n"task 8.2" | never said what it is'
DRAFT = 'I fixed the bug. Nothing is pushed yet.'
FAILED = Review(notes=NOTES, wanted=DRAFT, reason='too long',
                size='200 -> 9 words')
PASSED = Review(notes='', wanted=DRAFT, reason='', size='9 -> 9 words')


class GateTest(unittest.TestCase):
    def setUp(self):
        support.use_temp_state(self)
        stub = mock.Mock(return_value=FAILED)
        self.review = support.started(
            self, mock.patch.object(gate_stop, 'review', stub))

    def run_gate(self, turn):
        seen = Seen(turn, 'request')
        return support.printed(gate_stop.gate, 'x' * 100, 'session1', seen)

    def test_a_failed_message_is_blocked_with_the_notes_and_draft(self):
        reply = json.loads(self.run_gate('t1'))
        self.assertEqual(reply['decision'], 'block')
        self.assertIn(NOTES, reply['reason'])
        self.assertIn(DRAFT, reply['reason'])
        self.assertNotIn('{notes}', reply['reason'])
        self.assertNotIn('{wanted}', reply['reason'])

    def test_the_rewrite_in_the_same_turn_is_not_checked_again(self):
        self.run_gate('t1')
        self.assertEqual(self.run_gate('t1'), '')
        self.review.assert_called_once()

    def test_a_new_turn_can_be_blocked_again(self):
        self.run_gate('t1')
        self.assertIn('"block"', self.run_gate('t2'))

    def test_a_passing_message_is_let_through(self):
        self.review.return_value = PASSED
        self.assertEqual(self.run_gate('t1'), '')


if __name__ == '__main__':
    unittest.main()
