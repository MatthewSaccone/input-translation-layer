"""Start the mock-review HTTP API on IPv4 loopback only."""
import argparse
import os
from pathlib import Path

import uvicorn

from core.review_api import create_app
from core.location_preferences import load_preferences
from core.integration_manager import load_declarations, resolve_directory, package_catalog
from core.mac_amp_connection import MacAmpConnection
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.chat_preview import OllamaIntentProvider
from llm.interpreter import OpenAIIntentProvider


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=Path("data/review-jobs.sqlite3"))
    parser.add_argument("--port", type=int, default=8765)
    providers = parser.add_mutually_exclusive_group()
    providers.add_argument("--openai", action="store_true", help="Use the approved OpenAI API for interpretation")
    providers.add_argument("--ollama-model", help="Optional legacy local model; default uses labelled offline examples")
    parser.add_argument("--openai-model", help="Override OPENAI_MODEL when using --openai")
    parser.add_argument("--mac-amp-port", type=int, default=8766, help="Port of independently launched local MAC-AMP service")
    parser.add_argument("--rl-diffusion-dir", type=Path, help="Operator-selected RL-Diffusion demo bundle directory (read-only inventory)")
    parser.add_argument("--mac-amp-dir", type=Path, help="Operator-selected Ready2Use directory (read-only inventory)")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    if args.openai_model and not args.openai:
        parser.error("--openai-model requires --openai")
    root = Path(__file__).resolve().parent
    try:
        declarations = load_declarations(root)
        load_preferences(root, {d.algorithm_id for d in declarations})
        selected = {}
        for aid, override in (('mac_amp', args.mac_amp_dir), ('rl_diffusion', args.rl_diffusion_dir)):
            path, mode = resolve_directory(root, aid, override)
            if override is not None:
                try:
                    default, default_mode = resolve_directory(root, aid)
                    if path == default.resolve():
                        mode = default_mode
                except (ValueError, OSError, RuntimeError):
                    pass
            selected[aid] = (path, mode)
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))
    if args.openai:
        # Load credentials on the user’s machine only, never expose them to the UI.
        from dotenv import load_dotenv
        load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env", override=False)
        if not os.getenv("OPENAI_API_KEY", "").strip():
            parser.error("OPENAI_API_KEY is missing; configure it locally before starting --openai")
        provider = OpenAIIntentProvider(args.openai_model)
    else:
        provider = OllamaIntentProvider(args.ollama_model) if args.ollama_model else None
    if args.mac_amp_port == args.port:
        parser.error("MAC-AMP must use a different port from this API")
    try:
        mac_amp = MacAmpConnection(args.mac_amp_port, os.getenv("MAC_AMP_ACCESS_TOKEN", ""))
    except ValueError as exc:
        parser.error(str(exc))
    uvicorn.run(create_app(args.database, port=args.port, chat_provider=provider, mac_amp_connection=mac_amp, rl_diffusion_bundle=RlDiffusionBundle(selected['rl_diffusion'][0]), mac_amp_directory=selected['mac_amp'][0], package_catalog_provider=lambda: package_catalog(root, declarations, selected)), host="127.0.0.1",
                port=args.port, proxy_headers=False, server_header=False)


if __name__ == "__main__":
    main()
