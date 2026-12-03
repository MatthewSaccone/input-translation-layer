import pytest
from core.reported_outcome import OutcomeValidationError, validate_reported_outcome

START = '2026-12-02T19:00:00Z'
END = '2026-12-02T19:00:30Z'
ERROR = {'code': 'RESOURCE_UNAVAILABLE', 'message': 'A required resource is unavailable.'}


def report(status='completed', **overrides):
    return dict(schema_version='1.0', request_id='example-request-001', status=status,
                started_at=START, completed_at=END, result_reference='example-result-001',
                error=None) | overrides


def validate(value):
    return validate_reported_outcome(value, expected_request_id='example-request-001')


@pytest.mark.parametrize('value', [
    report(),
    report('queued', started_at=None, completed_at=None, result_reference=None),
    report('running', completed_at=None, result_reference=None),
    report('failed', result_reference=None, error=ERROR),
    report('cancelled', started_at=None, result_reference=None),
    report('unavailable', started_at=None, result_reference=None, error=ERROR),
    report(completed_at='2026-12-02T14:00:30-05:00'),
])
def test_accepts_consistent_metadata_without_claiming_verification(value):
    assert validate(value) is None


@pytest.mark.parametrize('value', [
    report(extra='unexpected'), report(schema_version=1), report(request_id='different'),
    report(status=[]), report(status='completed_mock'), report(result_reference='../file'),
    report(result_reference=None), report(started_at=None), report(completed_at=None),
    report(completed_at='2026-12-02T18:59:59Z'),
    report(completed_at='2026-12-02T19:00:30'),
    report(completed_at='2026-02-30T19:00:30Z'),
    report(completed_at='2026-12-02T19:00:30+00:99'),
    report('queued', result_reference=None, completed_at=None),
    report('running', result_reference=None),
    report('failed', result_reference=None),
    report('failed', result_reference=None, error={'code': 'BAD', 'message': '\n'}),
    report('failed', result_reference=None, error={'code': 'BAD', 'message': 'x'*301}),
    report('unavailable', error=ERROR), report(error=ERROR),
    None, [],
])
def test_rejects_inconsistent_metadata(value):
    with pytest.raises(OutcomeValidationError):
        validate(value)


def test_rejects_missing_field():
    value = report()
    del value['error']
    with pytest.raises(OutcomeValidationError):
        validate(value)
