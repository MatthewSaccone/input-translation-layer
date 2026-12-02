"""Read-only registry of supported review contracts and integration observations.

This registry reports capabilities; it does not register executable plugins or
alter validation. Runtime observations are not authorization to execute.
"""
from core.validator import SUPPORTED_OPERATIONS, ALLOWED_PARAMETERS, ALLOWED_INPUTS, REQUIRED_INPUTS
from core.interface_review import native_scope
from core.mac_amp_connection import MacAmpConnection
from core.rl_diffusion_bundle import RlDiffusionBundle

# Explicit descriptors for known integrations, not runtime-loaded code.
_DESCRIPTORS = {
    'mac_amp': ('MAC-AMP', 'Ready2Use', 'local_service_readiness', 'native_interface_unverified'),
    'rl_diffusion': ('RL-Diffusion', 'Undergraduate inference demo', 'local_bundle_inventory', 'native_contract_mismatch'),
}


def registry_view(store, mac_amp=None, rl_diffusion=None):
    """Report current contract metadata and fresh, independently scoped checks."""
    with store._connection() as db:
        counts = {(r['algorithm_id'], r['input_field']): r['n'] for r in db.execute(
            'SELECT algorithm_id, input_field, COUNT(*) AS n FROM resources GROUP BY algorithm_id, input_field')}
    records = []
    for algorithm_id, operations in sorted(SUPPORTED_OPERATIONS.items()):
        name, package, method, compatibility = _DESCRIPTORS.get(algorithm_id, (
            algorithm_id, 'Not registered', 'none', 'not_assessed'))
        if algorithm_id == 'mac_amp':
            observed = (mac_amp or MacAmpConnection()).status()
            fields = ('status', 'native_ready', 'preview', 'missing_count')
        elif algorithm_id == 'rl_diffusion':
            observed = (rl_diffusion or RlDiffusionBundle()).status()
            fields = ('status', 'native_ready', 'private_environment_present', 'verified_count',
                      'expected_count', 'different_count', 'unavailable_count')
        else:
            observed, fields = {'status': 'not_configured', 'native_ready': None}, ('status', 'native_ready')
        contracts = []
        for operation in sorted(operations):
            key = (algorithm_id, operation)
            allowed = sorted(ALLOWED_INPUTS[key])
            contracts.append({'operation': operation,
                              'parameters': sorted(ALLOWED_PARAMETERS[key]),
                              'required_inputs': sorted(REQUIRED_INPUTS[key]),
                              'allowed_inputs': allowed,
                              'resource_metadata_counts': {role: counts.get((algorithm_id, role), 0) for role in allowed}})
        records.append({'algorithm_id': algorithm_id, 'name': name, 'reference_package': package,
                        'integration_method': method, 'compatibility': compatibility,
                        'review_contracts': contracts, 'native_scope': native_scope(algorithm_id, operations),
                        'runtime_observation': {field: observed.get(field) for field in fields},
                        'resource_compatibility': 'not_assessed', 'execution_enabled': False})
    return {'schema_version': '1.0', 'mode': 'review_only', 'algorithms': records,
            'execution_enabled': False}
