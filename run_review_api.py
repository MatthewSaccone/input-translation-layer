"""Start the mock-review HTTP API on IPv4 loopback only."""
import argparse
from pathlib import Path

import uvicorn

from core.review_api import create_app
from core.chat_preview import OllamaIntentProvider


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=Path("data/review-jobs.sqlite3"))
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--ollama-model", help="Optional installed local model; default uses labelled offline examples")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    provider = OllamaIntentProvider(args.ollama_model) if args.ollama_model else None
    uvicorn.run(create_app(args.database, port=args.port, chat_provider=provider), host="127.0.0.1",
                port=args.port, proxy_headers=False, server_header=False)


if __name__ == "__main__":
    main()
