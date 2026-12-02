"""Local metadata preferences only. No package provisioning or execution."""
import json
from pathlib import Path
import tempfile
import os

MODES = frozenset({'auto', 'managed_local', 'legacy_existing'})
RELATIVE_FILE = 'data/package-locations.json'


def load_preferences(root: Path, valid_ids=None):
    root = root.resolve()
    path = root / RELATIVE_FILE
    try:
        if path.parent.resolve() != path.parent or path.resolve() != path:
            raise ValueError('Redirected preferences')
        if not path.exists():
            return {}
        with path.open('rb') as stream:
            raw = stream.read(16385)
        if len(raw) > 16384:
            raise ValueError('Oversize preferences')
        data = json.loads(raw)
        if not isinstance(data, dict) or set(data) != {'schema_version', 'locations'} or data['schema_version'] != '1.0':
            raise ValueError('Invalid preferences')
        loc = data['locations']
        if not isinstance(loc, dict) or len(loc) > 100:
            raise ValueError('Invalid locations')
        from core.integration_manager import _ID, _RESERVED, LEGACY
        for aid, mode in loc.items():
            if not _ID.fullmatch(aid) or aid in _RESERVED or not isinstance(mode, str) or mode not in MODES:
                raise ValueError('Invalid location preference')
            if valid_ids is not None and aid not in valid_ids:
                raise ValueError('Unknown package declaration')
            if mode == 'legacy_existing' and aid not in LEGACY:
                raise ValueError('No legacy location for package')
        return loc
    except (ValueError, OSError, RuntimeError, RecursionError) as exc:
        raise ValueError('Invalid local package location preferences; inspect data/package-locations.json') from exc


def set_preference(root, aid, mode):
    from core.integration_manager import load_declarations, managed_directory, LEGACY
    root = root.resolve()
    ids = {d.algorithm_id for d in load_declarations(root)}
    if aid not in ids or mode not in MODES or (mode == 'legacy_existing' and aid not in LEGACY):
        raise ValueError('Invalid package or location mode')
    old = load_preferences(root, ids)
    # Reject redirected managed storage before accepting a managed selection.
    if mode == 'managed_local':
        managed_directory(root, aid)
    if mode == 'auto':
        old.pop(aid, None)
    else:
        old[aid] = mode
    path = root / RELATIVE_FILE
    if path.parent.resolve() != path.parent or path.resolve() != path:
        raise ValueError('Redirected preferences directory')
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as stream:
            tmp = Path(stream.name)
            json.dump({'schema_version': '1.0', 'locations': old}, stream, indent=2, sort_keys=True)
            stream.write('\n')
        os.replace(tmp, path)
    finally:
        if tmp is not None and tmp.exists():
            tmp.unlink()
    return old
