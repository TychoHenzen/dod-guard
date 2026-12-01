"""Shared setup for the readability gate tests: it puts hooks/ on the import
path, points the gate's state and log at a temporary directory, and captures
what a hook prints. Run the tests with
`python -m unittest discover plugins/readability-gate/tests`."""
import contextlib
import io
import os
import sys
import tempfile
from unittest import mock

HOOKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hooks')
sys.path.insert(0, HOOKS)
import gate_state  # noqa: E402


def started(test, patcher):
    """Start a mock.patch patcher, stop it when the test ends, and return
    what it put in place."""
    value = patcher.start()
    test.addCleanup(patcher.stop)
    return value


def use_temp_state(test):
    """Point the gate's state files and log at a directory the test owns."""
    tmp = tempfile.TemporaryDirectory()
    test.addCleanup(tmp.cleanup)
    log_path = os.path.join(tmp.name, 'gate.log')
    started(test, mock.patch.object(gate_state, 'STATE_DIR', tmp.name))
    started(test, mock.patch.object(gate_state, 'LOG_PATH', log_path))


def printed(function, *args):
    """What function prints when called with args, stripped."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        function(*args)
    return out.getvalue().strip()
