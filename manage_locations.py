"""Inspect and select declared local package locations. No files are moved or installed."""
import argparse
import json
from pathlib import Path
from core.integration_manager import load_declarations, package_catalog
from core.location_preferences import MODES, set_preference


def main():
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest='action', required=True)
    actions.add_parser('list')
    select = actions.add_parser('select', help='Set a local preference for the next application start')
    select.add_argument('algorithm_id')
    select.add_argument('mode', choices=sorted(MODES))
    args = parser.parse_args()
    try:
        if args.action == 'select':
            set_preference(root, args.algorithm_id, args.mode)
        print(json.dumps(package_catalog(root, load_declarations(root)), indent=2))
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
