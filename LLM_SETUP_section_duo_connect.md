## Connect: key resolution and clearer sign-in errors

- A blank "SSH key file" now resolves to the first of `~/.ssh/id_ed25519`, `id_ecdsa`, `id_rsa`. If none exists the panel says so. Before, a blank key skipped public-key login and went straight to the keyboard-interactive step; Alliance clusters require the key first, so Duo was never requested.
- `ssh.py` reports distinct, secret-free failures: unreadable key / wrong passphrase, key rejected by the cluster (no Duo is sent), no interactive step offered, Duo denied or timed out. There is still no password or Duo bypass and no silent fallback.
- `tests/conftest.py` gives every test a fake `~/.ssh` so tests never read the real one.
