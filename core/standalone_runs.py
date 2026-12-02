"""Metadata-only inventory of existing standalone demo outputs.

No scientific artifact contents are opened, parsed, copied, or served. The
operator-selected bundle is the only root; the HTTP client supplies no paths.
An inventory with five non-empty files is not evidence of scientific validity.
"""
from datetime import datetime, timezone
from pathlib import Path
import re
import stat

ARTIFACT_NAMES = ('molecules.sdf', 'molecules.smi', 'molecules_grid.png',
                  'samples.json', 'samples.xyz')
RUN_PATTERN = re.compile(r'[0-9]{8}T[0-9]{6}_[0-9]{6}Z')
MAX_RUNS = 50
MAX_ENTRIES = 5000


def _plain_path(path: Path, *, directory: bool) -> bool:
    """Reject symbolic links/junctions and non-regular files."""
    try:
        if path.resolve(strict=True) != path or path.is_symlink():
            return False
        mode = path.lstat().st_mode
        return stat.S_ISDIR(mode) if directory else stat.S_ISREG(mode)
    except (OSError, RuntimeError, ValueError):
        return False


def _run_time(name: str) -> str | None:
    if not RUN_PATTERN.fullmatch(name):
        return None
    try:
        return datetime.strptime(name, '%Y%m%dT%H%M%S_%fZ').replace(tzinfo=timezone.utc).isoformat()
    except ValueError:
        return None


def inventory(directory: Path | None) -> dict:
    result = {'algorithm_id': 'rl_diffusion', 'source': 'standalone_directory_inventory',
              'status': 'not_configured', 'runs': [], 'truncated': False,
              'execution_enabled': False, 'scientific_validation': 'not_assessed'}
    if directory is None:
        return result
    try:
        root = directory.resolve(strict=True)
        if not root.is_dir():
            raise ValueError('Not a directory')
        generated = root / 'generated'
        if not generated.exists() and not generated.is_symlink():
            result['status'] = 'no_runs_directory'
            return result
        if not _plain_path(generated, directory=True):
            raise ValueError('Invalid output directory')
        candidates = []
        for index, entry in enumerate(generated.iterdir()):
            if index >= MAX_ENTRIES:
                result['status'] = 'scan_limit_exceeded'
                result['truncated'] = True
                return result
            created = _run_time(entry.name)
            if created is not None and _plain_path(entry, directory=True):
                candidates.append((entry, created))
        candidates.sort(key=lambda item: item[0].name, reverse=True)
        result['truncated'] = len(candidates) > MAX_RUNS
        runs = []
        for entry, created in candidates[:MAX_RUNS]:
            artifacts = []
            for name in ARTIFACT_NAMES:
                path = entry / name
                size = None
                if _plain_path(path, directory=False):
                    try:
                        metadata = path.lstat()
                        if stat.S_ISREG(metadata.st_mode):
                            size = metadata.st_size
                    except OSError:
                        pass
                artifacts.append({'name': name, 'size_bytes': size,
                                  'status': 'unavailable' if size is None else 'empty' if size == 0 else 'present'})
            present = sum(item['status'] == 'present' for item in artifacts)
            runs.append({'run_id': entry.name, 'directory_timestamp_utc': created,
                         'artifact_count': present, 'expected_count': len(ARTIFACT_NAMES),
                         'total_bytes': sum(a['size_bytes'] or 0 for a in artifacts),
                         'inventory_status': 'all_expected_files_present' if present == len(ARTIFACT_NAMES) else 'incomplete_inventory',
                         'artifacts': artifacts})
        result.update(status='ok', runs=runs)
    except (OSError, RuntimeError, ValueError):
        result.update(status='directory_unavailable', runs=[])
    return result
