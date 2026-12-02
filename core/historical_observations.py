"""Read-only saved metadata from other source locations; never rekey or merge records."""
import json
from core.experiment_results import observation

LIMIT = 50


def previous_observations(records):
    with records.store._connection() as db:
        rows = db.execute('''SELECT e.source_key, e.run_id, e.first_observed_at,
            e.last_observed_at, e.metadata_json, n.revision, n.label, n.note, n.updated_at
            FROM standalone_experiment_records AS e
            LEFT JOIN standalone_review_notes AS n
              ON e.source_key = n.source_key AND e.run_id = n.run_id
            WHERE e.source_key != ? OR ? IS NULL
            ORDER BY e.source_key, e.run_id DESC LIMIT ?''',
            (records.scope, records.scope, LIMIT+1)).fetchall()
    groups = {}
    for row in rows[:LIMIT]:
        key = row['source_key']
        if key not in groups:
            groups[key] = {'collection_number': len(groups)+1, 'records': []}
        saved = json.loads(row['metadata_json'])
        groups[key]['records'].append({
            'run_id': row['run_id'], 'directory_timestamp_utc': saved['directory_timestamp_utc'],
            'first_observed_at': row['first_observed_at'], 'last_observed_at': row['last_observed_at'],
            'saved_inventory': observation(saved, 'saved_observation'),
            'current_inventory': None, 'availability': 'other_location_not_scanned',
            'scientific_validation': 'not_assessed',
            'administrative_review': None if row['revision'] is None else {
                'revision': row['revision'], 'label': row['label'], 'note': row['note'],
                'updated_at': row['updated_at']},
        })
    return {'collections': list(groups.values()), 'truncated': len(rows)>LIMIT,
            'read_only': True, 'execution_enabled': False}
