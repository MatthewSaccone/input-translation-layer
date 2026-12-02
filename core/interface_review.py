"""Static compatibility review, not a native execution or parameter mapping API."""
from core.validator import ALLOWED_PARAMETERS, REQUIRED_INPUTS, SUPPORTED_OPERATIONS, RL_TRAINING_UNSUPPORTED
from core.standalone_runs import ARTIFACT_NAMES


def rl_diffusion_interface_review():
    """Describe current review contracts alongside the supplied demo's scope.

    The supplied demo was inspected as source. No native commands, model
    loading, parameter conversion, or execution readiness checks occur here.
    """
    return {
        'algorithm_id': 'rl_diffusion',
        'reference_package': 'a_undergraduate_share.zip',
        'reference_scope': 'standalone_inference_demo',
        'review_operations': sorted(SUPPORTED_OPERATIONS['rl_diffusion']),
        'unsupported_operations': [{'operation': 'train', 'reason': RL_TRAINING_UNSUPPORTED}],
        'expected_artifact_names': list(ARTIFACT_NAMES),
        'resource_compatibility': 'not_assessed',
        'scientific_validation': 'not_assessed',
        'review_parameters': sorted(ALLOWED_PARAMETERS[('rl_diffusion', 'sample')]),
        'required_review_inputs': sorted(REQUIRED_INPUTS[('rl_diffusion', 'sample')]),
        'native_execution_compatible': False,
        'execution_enabled': False,
        'findings': [
            {'area': 'Operation scope', 'status': 'restricted',
             'detail': RL_TRAINING_UNSUPPORTED},
            {'area': 'Request semantics', 'status': 'requires_review',
             'detail': 'The generic review request and the supplied inference interface differ. Existing request validation does not establish native compatibility.'},
            {'area': 'Resource identity', 'status': 'requires_review',
             'detail': 'Registered review resource metadata does not prove compatibility with the bundled checkpoint.'},
            {'area': 'Property interpretation', 'status': 'requires_review',
             'detail': 'Requested property objectives are not evidence of independently evaluated properties. The demo does not include a fresh docking evaluation pipeline.'},
            {'area': 'Output metadata', 'status': 'inventory_supported',
             'detail': 'The five expected artifact formats can be inventoried; scientific contents and validity are not assessed.'},
        ],
    }


def native_scope(algorithm_id, operations):
    """Operation-level compatibility only; never construct native requests."""
    if algorithm_id == 'rl_diffusion':
        scope, known = 'standalone_inference_demo', {'sample': 'conceptual_overlap_mapping_unverified', 'train': 'not_provided_by_demo'}
    elif algorithm_id == 'mac_amp':
        scope, known = 'independent_authenticated_service', {'peptide_generation': 'native_contract_unverified'}
    else:
        scope, known = 'unregistered', {}
    return {'scope': scope, 'operations': [{'review_operation': op,
            'compatibility': known.get(op, 'not_assessed')} for op in sorted(operations)],
            'unsupported_operations': ['train'] if algorithm_id == 'rl_diffusion' else [],
            'native_mapping_available': False}
