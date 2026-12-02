"""Declarative local package metadata and read-only directory resolution.
No downloads, imports from packages, installers, shell commands or execution.
"""
from dataclasses import dataclass
import json
from pathlib import Path
import re
from core.location_preferences import load_preferences

LEGACY = {'mac_amp': 'macamp-ready2use-main', 'rl_diffusion': 'a_undergraduate'}
MAX_MANIFEST_BYTES = 65536
MAX_PACKAGES = 100
_ID = re.compile(r'[a-z][a-z0-9_]{0,63}\Z')
_RESERVED = {'con', 'prn', 'aux', 'nul', *(f'com{i}' for i in range(1,10)), *(f'lpt{i}' for i in range(1,10))}

@dataclass(frozen=True)
class Declaration:
    algorithm_id: str
    name: str
    reference_release: str


def load_declarations(root: Path) -> tuple[Declaration, ...]:
    """Strict local manifest, with no command, path or executable fields."""
    file = root / 'integrations/manifest.json'
    try:
        with file.open('rb') as stream:
            raw = stream.read(MAX_MANIFEST_BYTES + 1)
        if len(raw) > MAX_MANIFEST_BYTES:
            raise ValueError('Manifest exceeds size limit')
        data = json.loads(raw)
        if not isinstance(data, dict) or set(data) != {'schema_version', 'packages'} or data['schema_version'] != '1.0':
            raise ValueError('Unsupported manifest schema')
        items = data['packages']
        if not isinstance(items, list) or len(items) > MAX_PACKAGES:
            raise ValueError('Invalid package list')
        seen = set()
        records = []
        for item in items:
            if not isinstance(item, dict) or set(item) != {'algorithm_id','name','reference_release'}:
                raise ValueError('Invalid package fields')
            aid = item['algorithm_id']
            if not isinstance(aid, str) or not _ID.fullmatch(aid) or aid in _RESERVED or aid in seen:
                raise ValueError('Invalid or duplicate algorithm ID')
            for field in ('name','reference_release'):
                val = item[field]
                if not isinstance(val, str) or not val.strip() or len(val)>160 or any(ord(c)<32 for c in val):
                    raise ValueError('Invalid package label')
            records.append(Declaration(**item)); seen.add(aid)
        if not set(LEGACY).issubset(seen):
            raise ValueError('Required existing declarations are missing')
        return tuple(records)
    except (OSError, ValueError, TypeError, RecursionError) as exc:
        raise ValueError('Invalid local integration manifest; check integrations/manifest.json') from exc


def _present(path):
    try:
        return path.is_dir()
    except (OSError, ValueError):
        return False


def managed_directory(root: Path, aid: str) -> Path:
    if not _ID.fullmatch(aid) or aid in _RESERVED:
        raise ValueError('Invalid algorithm ID')
    root = root.resolve()
    base = root / 'algorithms'
    path = base / aid
    # Do not follow managed directory links or junctions outside the designated tree.
    if base.resolve() != base or path.resolve() != path:
        raise ValueError('Managed algorithm directory must not be redirected')
    return path


def resolve_directory(root: Path, aid: str, override: Path | None = None) -> tuple[Path, str]:
    root = root.resolve()
    if override is not None:
        return Path(override).resolve(), 'operator_selected'
    preference = load_preferences(root).get(aid, 'auto')
    if preference == 'managed_local':
        return managed_directory(root, aid), 'managed_local'
    if aid in LEGACY:
        legacy = root.parent / LEGACY[aid]
        # Legacy first preserves directory-scoped experiment history on upgrades.
        if preference == 'legacy_existing' or _present(legacy):
            return legacy, 'legacy_existing'
    return managed_directory(root, aid), 'managed_local'


def package_catalog(root: Path, declarations, selected=None):
    """Public metadata only: no absolute locations, file contents or secrets."""
    selected = selected or {}
    records = []
    preferences = load_preferences(root, {d.algorithm_id for d in declarations})
    for item in declarations:
        aid = item.algorithm_id
        try:
            path, source = selected[aid] if aid in selected else resolve_directory(root, aid)
            status = 'directory_present' if _present(path) else 'directory_unavailable'
        except (OSError, ValueError, RuntimeError):
            status, source = 'directory_rejected', 'managed_local'
        records.append({'algorithm_id': aid, 'name': item.name, 'reference_release': item.reference_release,
                        'location_mode': source, 'location_preference': preferences.get(aid, 'auto'), 'directory_status': status,
                        'review_adapter_registered': aid in LEGACY,
                        'compatibility': 'not_assessed', 'execution_enabled': False})
    return records
