"""Offline and optional local chat preview providers; no model execution or file access."""
from __future__ import annotations

import httpx
from llm.interpreter import ExtractedIntent, MacAmpSettings
from llm.prompts import SYSTEM_INSTRUCTIONS, build_user_input

EXAMPLES = (
    "Generate 20 small molecules",
    "Generate antimicrobial peptides targeting E. coli, batch size 16",
    "Generate some candidates",
)


class FixtureIntentProvider:
    """Exact, labelled examples; never pretend to interpret arbitrary text."""
    mode = "offline_fixture"

    def extract(self, prompt, specs):
        fields = dict(algorithm_id=None, operation=None, target_organism=None,
                      n_samples=None, save_to_xyz=None, conditioning=None,
                      qed_direction=None, sas_direction=None, affinity_direction=None)
        if prompt.strip() == EXAMPLES[0]:
            fields.update(algorithm_id="rl_diffusion", operation="sample", n_samples=20)
        elif prompt.strip() == EXAMPLES[1]:
            fields.update(algorithm_id="mac_amp", operation="peptide_generation",
                          target_organism="E. coli", mac_amp_settings=MacAmpSettings(batch_size=16))
        elif prompt.strip() == EXAMPLES[2]:
            fields.update(ambiguities=["Specify which candidate type and operation you want."])
        else:
            raise ValueError("Offline fixture mode accepts only the listed examples. Start with an enabled LLM provider to interpret other prompts.")
        return ExtractedIntent(**fields)


class OllamaIntentProvider:
    """Optional local Ollama structured extraction. No cloud fallback."""
    mode = "local_ollama"

    def __init__(self, model: str):
        # Local model names only; do not accept URL or cloud-suffixed model names.
        import re
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}", model) or "://" in model or "cloud" in model.casefold():
            raise ValueError("Supply an installed local Ollama model name, not a URL or cloud model")
        self.model = model

    def extract(self, prompt, specs):
        # Check the local installed model list, never pull a model automatically.
        try:
            with httpx.Client(trust_env=False, follow_redirects=False, timeout=90) as client:
                tags = client.get("http://127.0.0.1:11434/api/tags")
                tags.raise_for_status()
                matches = [m for m in tags.json()["models"] if m.get("name") in (self.model, self.model + ":latest")]
                if not matches or any(m.get("remote_host") or m.get("remote_model") for m in matches):
                    raise ValueError("The requested model must already be installed locally in Ollama.")
                reply = client.post("http://127.0.0.1:11434/api/chat", json={
                    "model": self.model, "stream": False,
                    "format": ExtractedIntent.model_json_schema(),
                    "options": {"temperature": 0},
                    "messages": [{"role": "system", "content": SYSTEM_INSTRUCTIONS},
                                 {"role": "user", "content": build_user_input(prompt, specs)}],
                })
                reply.raise_for_status()
                return ExtractedIntent.model_validate_json(reply.json()["message"]["content"])
        except (httpx.HTTPError, KeyError, TypeError) as exc:
            raise RuntimeError("Local Ollama is unavailable or returned an invalid response.") from exc
        except ValueError as exc:
            raise ValueError("Local Ollama could not produce a valid structured intent. Check the installed model and local service.") from exc
