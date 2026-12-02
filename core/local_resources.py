"""Fixed read-only file inventory, separate from logical review registrations."""
from pathlib import Path
from core import rl_diffusion_bundle as bundle
from core.validator import ALLOWED_INPUTS

# From the supplied Ready2Use archive; size evidence alone is not verification.
MAC_FILES = {
    'mac_amp_app/server.py': ('service_source', None),
    'checkpoints/pretrained/pytorch_model.bin': ('checkpoint', 340569639),
}


def _root(directory):
    if directory is None:
        return None
    try:
        root = Path(directory).resolve(strict=True)
        return root if root.is_dir() else None
    except (OSError, RuntimeError, ValueError):
        return None


def _size(root, name):
    if root is None:
        return None
    try:
        path = bundle._contained_file(root, name)
        return path.stat().st_size if path is not None else None
    except (OSError, RuntimeError, ValueError):
        return None


def _package_state(directory, root):
    return 'not_configured' if directory is None else 'directory_unavailable' if root is None else 'observed'


def resources_view(store, mac_directory=None, rl_directory=None):
    mac_root, rl_root = _root(mac_directory), _root(rl_directory)
    mac_files = []
    for name, (role, expected) in MAC_FILES.items():
        size = _size(mac_root, name)
        status = ('unavailable' if size is None else 'empty' if size == 0 else
                  'matches_lfs_pointer_size' if expected and size == 134 else
                  'size_matches_only' if expected and size == expected else
                  'size_differs' if expected else 'present')
        mac_files.append({'name': name, 'role': role, 'size_bytes': size,
                          'expected_bytes': expected, 'status': status})
    rl_files = []
    for name, (size, digest) in sorted(bundle.MANIFEST.items()):
        status = bundle._matches(rl_root, name, size, digest) if rl_root else 'unavailable'
        role = 'model_asset' if name.startswith('model/') else 'package_file'
        rl_files.append({'name': name, 'role': role, 'size_bytes': _size(rl_root, name),
                         'expected_bytes': size, 'status': status})
    with store._connection() as db:
        counts = {(r['algorithm_id'], r['input_field']): r['n'] for r in db.execute(
            'SELECT algorithm_id, input_field, COUNT(*) AS n FROM resources GROUP BY algorithm_id, input_field')}
    packages = []
    for algorithm, directory, root, files in (
        ('mac_amp', mac_directory, mac_root, mac_files), ('rl_diffusion', rl_directory, rl_root, rl_files)):
        roles = sorted({role for (aid, _), allowed in ALLOWED_INPUTS.items() if aid == algorithm for role in allowed})
        packages.append({'algorithm_id': algorithm, 'directory_status': _package_state(directory, root),
                         'files': files, 'logical_registrations': {role: counts.get((algorithm, role), 0) for role in roles},
                         'resource_compatibility': 'not_assessed'})
    return {'schema_version': '1.0', 'packages': packages, 'execution_enabled': False}
