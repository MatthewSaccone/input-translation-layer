"""Offline validation of externally reported outcome metadata.

Syntax and consistency only. This module does not authenticate the reporter,
verify a computation, resolve references, mutate jobs or invoke any runtime.
"""
from datetime import datetime
import re


class OutcomeValidationError(ValueError):
    """A report is malformed or internally inconsistent."""


_FIELDS = frozenset({'schema_version', 'request_id', 'status', 'started_at',
                     'completed_at', 'result_reference', 'error'})
_STATUSES = frozenset({'queued', 'running', 'completed', 'failed',
                       'cancelled', 'unavailable'})
_ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]{0,127}')
_CODE = re.compile(r'[A-Z][A-Z0-9_]{0,63}')
_TIMESTAMP = re.compile(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)', re.ASCII)


def _matches(value, pattern):
    return type(value) is str and pattern.fullmatch(value) is not None


def _timestamp(value):
    if value is None:
        return None
    if not _matches(value, _TIMESTAMP):
        raise OutcomeValidationError('Expected an offset-aware ISO 8601 timestamp.')
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        raise OutcomeValidationError('Invalid timestamp.') from None


def validate_reported_outcome(report, *, expected_request_id):
    """Reject invalid report metadata; return None on syntactic success.

    Expected identity comes from the caller, not the report. Even a valid
    report is an unverified external claim, not evidence of execution.
    """
    if type(report) is not dict or report.keys() != _FIELDS:
        raise OutcomeValidationError('Unexpected report fields.')
    if type(report['schema_version']) is not str or report['schema_version'] != '1.0':
        raise OutcomeValidationError('Unsupported schema version.')
    if not _matches(expected_request_id, _ID) or not _matches(report['request_id'], _ID) or report['request_id'] != expected_request_id:
        raise OutcomeValidationError('Request identity mismatch or invalid identifier.')
    status = report['status']
    if type(status) is not str or status not in _STATUSES:
        raise OutcomeValidationError('Unsupported reported status.')
    started = _timestamp(report['started_at'])
    finished = _timestamp(report['completed_at'])
    if started is not None and finished is not None and finished < started:
        raise OutcomeValidationError('Completion precedes start.')
    if status in {'queued', 'running'}:
        if finished is not None or (status == 'queued') != (started is None):
            raise OutcomeValidationError('Inconsistent pending timestamps.')
    elif finished is None or (status == 'completed' and started is None):
        raise OutcomeValidationError('Missing terminal timestamp.')
    reference = report['result_reference']
    if status == 'completed':
        if not _matches(reference, _ID):
            raise OutcomeValidationError('Completed report requires an opaque result reference.')
    elif reference is not None:
        raise OutcomeValidationError('Non-completed report cannot include a result reference.')
    error = report['error']
    if status in {'failed', 'unavailable'}:
        if type(error) is not dict or error.keys() != {'code', 'message'}:
            raise OutcomeValidationError('Failure report requires an error object.')
        message = error['message']
        if not _matches(error['code'], _CODE) or type(message) is not str or not 1 <= len(message) <= 300 or not message.strip() or not message.isprintable():
            raise OutcomeValidationError('Invalid error metadata.')
    elif error is not None:
        raise OutcomeValidationError('Unexpected error object.')
