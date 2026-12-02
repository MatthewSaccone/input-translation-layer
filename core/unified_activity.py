"""Unified read-only history; mock jobs and observations retain distinct semantics."""
from datetime import datetime, timezone
from core.experiment_results import results_view

MOCK_LIMIT = 100


def _date_key(value):
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(timezone.utc)
    except (AttributeError, ValueError, TypeError):
        return datetime.min.replace(tzinfo=timezone.utc)


def activity_view(store, experiments):
    standalone = results_view(experiments)
    # Fetch summaries only, not prompt contents, resource references, or outputs.
    with store._connection() as db:
        rows = db.execute('''SELECT job_id, algorithm_id, operation, status, created_at, updated_at
                            FROM jobs ORDER BY updated_at DESC, job_id DESC LIMIT ?''',
                          (MOCK_LIMIT + 1,)).fetchall()
    mock_truncated = len(rows) > MOCK_LIMIT
    records = []
    for r in rows[:MOCK_LIMIT]:
        records.append({'record_id': 'mock:' + r['job_id'], 'source_id': r['job_id'],
                        'kind': 'mock_review', 'algorithm_id': r['algorithm_id'],
                        'operation': r['operation'], 'status': r['status'],
                        'timestamp': r['updated_at'], 'timestamp_kind': 'job_updated_at',
                        'created_at': r['created_at'], 'artifact_count': None,
                        'artifact_observation': None, 'scientific_validation': 'not_applicable',
                        'scientific_output': False})
    for r in standalone['records']:
        observed = r['current_inventory'] or r['saved_inventory']
        records.append({'record_id': 'standalone:' + r['run_id'], 'source_id': r['run_id'],
                        'kind': 'standalone_observation', 'algorithm_id': r['algorithm_id'],
                        'operation': None, 'status': r['availability'],
                        'timestamp': r['directory_timestamp_utc'], 'timestamp_kind': 'directory_timestamp_utc',
                        'created_at': None, 'artifact_count': observed['artifact_count'] if observed else None,
                        'artifact_observation': observed['kind'] if observed else None,
                        'scientific_validation': 'not_assessed', 'scientific_output': None})
    records.sort(key=lambda r: (_date_key(r['timestamp']), r['record_id']), reverse=True)
    return {'schema_version': '1.0', 'records': records,
            'mock_truncated': mock_truncated, 'standalone_truncated': standalone['truncated'],
            'standalone_live_status': standalone['live_status'], 'standalone_saved_status': standalone['saved_status'],
            'execution_enabled': False}
