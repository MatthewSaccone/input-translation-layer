"""Test the fixed readiness worker groups without invoking research workloads."""
import multiprocessing as mp
import time

import check_demo as demo
import pytest


@pytest.mark.parametrize('target,indices', [(demo._backend_checks, slice(0, 3)),
                                             (demo._workspace_checks, slice(3, 8))])
def test_fixed_worker_group(monkeypatch, target, indices):
    seen = []
    monkeypatch.setattr(demo, 'probe', lambda check: seen.append(check.path))
    receiver, sender = mp.Pipe(duplex=False)
    try:
        target(False, sender)
        expected = demo.checks()[indices]
        assert demo._read_worker(receiver, len(expected), time.monotonic()+1) == [None]*len(expected)
        assert seen == [check.path for check in expected]
    finally:
        receiver.close()
        sender.close()


@pytest.mark.parametrize('payload', [[], [None, None], [42], ['x'*121]])
def test_invalid_worker_report(payload):
    receiver, sender = mp.Pipe(duplex=False)
    try:
        sender.send(payload)
        assert demo._read_worker(receiver, 1, time.monotonic()+1) == [
            'Background check did not return a valid report']
    finally:
        sender.close()
        receiver.close()


def test_timeout_and_worker_exit():
    receiver, sender = mp.Pipe(duplex=False)
    try:
        assert demo._read_worker(receiver, 2, time.monotonic()) == ['Background check timed out']*2
        sender.close()
        assert demo._read_worker(receiver, 2, time.monotonic()+1) == [
            'Background check did not return a valid report']*2
    finally:
        sender.close()
        receiver.close()


def test_background_reports_failure_and_exit_status(monkeypatch, capsys):
    monkeypatch.setattr(demo, 'background_checks', lambda offline: [None]*7 + ['Background check timed out'])
    assert demo.main(['--background']) == 1
    assert '7/8 local HTTP checks passed' in capsys.readouterr().out


def test_background_success(monkeypatch, capsys):
    monkeypatch.setattr(demo, 'background_checks', lambda offline: [None]*8 if offline else ['wrong mode']*8)
    assert demo.main(['--background', '--offline']) == 0
    assert '8/8 local HTTP checks passed' in capsys.readouterr().out
