"""Versioned, metadata-only result representation for standalone experiments.

A directory observation is not a job status. Saved observations are retained
separately from the current scan; neither implies scientific validity.
"""
from core.standalone_runs import inventory
from core.conversation_observations import observation_token

FORMATS = {
    'molecules.sdf': ('SDF', 'structure_file'),
    'molecules.smi': ('SMILES', 'structure_text'),
    'molecules_grid.png': ('PNG', 'visualization_file'),
    'samples.json': ('JSON', 'structured_data'),
    'samples.xyz': ('XYZ', 'coordinate_file'),
}


def observation(run, kind):
    if run is None:
        return None
    return {
        'kind': kind,
        'inventory_status': run['inventory_status'],
        'artifact_count': run['artifact_count'],
        'expected_count': run['expected_count'],
        'total_bytes': run['total_bytes'],
        'artifacts': [dict(name=a['name'], format=FORMATS[a['name']][0],
                           category=FORMATS[a['name']][1],
                           size_bytes=a['size_bytes'], status=a['status'])
                      for a in run['artifacts'] if a['name'] in FORMATS],
    }


def results_view(records):
    """Join two bounded observations from the same configured source, read only."""
    live = inventory(records.directory)
    saved = records.list()
    current_by_id = {r['run_id']: r for r in live['runs']}
    saved_by_id = {r['run_id']: r for r in saved['records']}
    combined = []
    for run_id in sorted(current_by_id.keys() | saved_by_id.keys(), reverse=True):
        current = current_by_id.get(run_id)
        previous = saved_by_id.get(run_id)
        if current is not None:
            state = 'observed_in_current_scan'
        elif live['status'] == 'ok' and not live['truncated']:
            state = 'not_observed_in_current_scan'
        else:
            state = 'current_availability_unknown'
        combined.append({
            'run_id': run_id,
            'algorithm_id': 'rl_diffusion',
            'origin': 'standalone_directory',
            'directory_timestamp_utc': (current or previous)['directory_timestamp_utc'],
            'availability': state,
            'execution_status': 'not_tracked',
            'scientific_validation': 'not_assessed',
            'configuration_status': 'not_recorded',
            'current_inventory': observation(current, 'current_scan'),
            'saved_inventory': observation(previous, 'saved_observation'),
            'first_observed_at': previous['first_observed_at'] if previous else None,
            'last_observed_at': previous['last_observed_at'] if previous else None,
            'saved_reference_token': observation_token(records.scope, run_id, previous['last_observed_at']) if previous else None,
        })
    return {'schema_version': '1.0', 'source': 'standalone_metadata',
            'live_status': live['status'], 'saved_status': saved['status'],
            'truncated': live['truncated'] or saved['truncated'],
            'records': combined, 'execution_enabled': False,
            'scientific_validation': 'not_assessed'}
