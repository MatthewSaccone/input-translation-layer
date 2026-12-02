"""Read-only inventory of the supplied RL-Diffusion demonstration bundle.

No imports from the research package, model loading, subprocesses, or execution.
The directory is chosen only by the backend operator, not by HTTP clients.
"""
from dataclasses import dataclass
from pathlib import Path
from hashlib import sha256

# Fingerprints identify the supplied source snapshot, not scientific validity.
MANIFEST = {
    'edm_inference/__init__.py': (50, '11b7eb6a1393fea296f7c860ecf8879c93a46028331b4d5408df78365a829fe7'),
    'edm_inference/bond_lengths.py': (5086, 'fea3df75150508e29303a10114821fffae4429b6c735a23462cfce018d42f474'),
    'edm_inference/diffusion.py': (11251, 'b4299ebb8c3d8ed196964d1a00c13a22a8edfcf928f10b324b93ee9c4b0b6b11'),
    'edm_inference/dynamics.py': (5268, '24ffe4df8eb7a7ab5ccaaa5e271af7a6e490be50c2f8b8a7497d743a7915cb92'),
    'edm_inference/egnn.py': (12012, 'ea93a4b448254377f6b556a4f826f7a5b2e6791d6d6a31715d1b51586946883a'),
    'edm_inference/tensor_utils.py': (3588, '5b9744936e839b897238117c5aa5f9db2b09fd7c8733baa7b4c2aed81e8efc0b'),
    'generate.py': (16037, 'ebc7fc2e49a14239af6cff7b7d5a90898d9e7d0e0e59d3e64619764a5e698035'),
    'inference_progress.py': (1644, 'd9e040443029d263d6f218d7c367dfab7b8a2db70754289491599f8d0a3c425d'),
    'model/conditioning.npz': (32573, 'da7e584449c22864af299fda7a031a8a015aeb73d4a9da86af5516ab804ea4ed'),
    'model/config.json': (2686, '2867dbaf24610ac26dfd98b7edb752d8e6e77c8429f528582249c642d77a2962'),
    'model/generative_model_ema_206.npy': (21443769, 'dd365aaf0ba9daa51b166964aeadb1ca8cc39127e26ddb4d8fe10307f1e0560a'),
    'notebook_helpers.py': (4729, '8a58f55b4d71b93363733a0fe5032c3f20759e788033b127560116f4c7d95c68'),
    'requirements.txt': (217, '206540e607b55dac304084c9ce9082a9f10d36222d60f687ca8129e10932acb3'),
    'setup_demo.py': (6041, '1228cc56033302b1bf9c6111840f7a63805a890205cf84ba3b3fb88f04b74702'),
    'visualize.py': (3843, 'ce800ee93a05cf70b95232f9ffcc145b7fda214637cd92bd6b9218e719b96449'),
}


def _contained_file(root: Path, name: str) -> Path | None:
    candidate = root / name
    # Do not follow links to files outside the operator-selected bundle.
    resolved = candidate.resolve(strict=True)
    if not resolved.is_relative_to(root) or not resolved.is_file():
        return None
    return resolved


def _matches(root: Path, name: str, size: int, digest: str) -> str:
    try:
        file = _contained_file(root, name)
        if file is None:
            return "unavailable"
        if file.stat().st_size != size:
            return "different"
        h = sha256()
        remaining = size
        with file.open("rb") as stream:
            while remaining:
                chunk = stream.read(min(remaining, 1024 * 1024))
                if not chunk:
                    return "different"
                h.update(chunk)
                remaining -= len(chunk)
            if stream.read(1):
                return "different"
        return "verified" if h.hexdigest() == digest else "different"
    except (OSError, RuntimeError, ValueError):
        return "unavailable"


@dataclass(frozen=True)
class RlDiffusionBundle:
    directory: Path | None = None

    def status(self):
        result = {"algorithm_id": "rl_diffusion", "status": "not_configured",
                  "verified_count": 0, "different_count": 0, "unavailable_count": 0,
                  "expected_count": len(MANIFEST), "private_environment_present": None,
                  "native_ready": None, "execution_enabled": False}
        if self.directory is None:
            return result
        try:
            root = self.directory.resolve(strict=True)
            if not root.is_dir():
                raise ValueError("Not a directory")
        except (OSError, RuntimeError, ValueError):
            result.update(status="directory_unavailable", unavailable_count=len(MANIFEST))
            return result
        for name, (size, digest) in MANIFEST.items():
            state = _matches(root, name, size, digest)
            result[state + "_count"] += 1
        def exists(name):
            try:
                return _contained_file(root, name) is not None
            except (OSError, RuntimeError, ValueError):
                return False
        result["private_environment_present"] = any(exists(name) for name in (
            ".venv/Scripts/python.exe", ".venv_gpu/Scripts/python.exe",
            ".venv/bin/python", ".venv_gpu/bin/python"))
        result["status"] = "bundle_verified" if result["verified_count"] == len(MANIFEST) else "bundle_incomplete_or_modified"
        return result
