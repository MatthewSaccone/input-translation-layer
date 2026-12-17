import pytest


@pytest.fixture(autouse=True)
def _default_ssh_key(tmp_path, monkeypatch):
    """Tests never touch the real ~/.ssh; a blank key field resolves to this fake key."""
    home = tmp_path / 'sshhome'
    (home / '.ssh').mkdir(parents=True)
    (home / '.ssh' / 'id_ed25519').write_text('fake')
    monkeypatch.setattr('pathlib.Path.home', lambda: home)
