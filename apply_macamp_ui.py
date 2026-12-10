"""Adds the MAC-AMP settings card to ModelSettings.jsx, its test to package.json and the
vendor/key entries to .gitignore.
Safe to run twice. Stops without changing anything if an expected line is not found."""
import pathlib, sys
def edit(path, pairs):
    p = pathlib.Path(path); b = p.read_bytes(); crlf = b'\r\n' in b; t = b.decode('utf-8').replace('\r\n', '\n')
    for marker, old, new in pairs:
        if marker in t:
            print('already applied:', path, '-', marker); continue
        if t.count(old) != 1:
            sys.exit(f'STOP: expected line not found exactly once in {path}: {old[:60]!r}. Nothing was changed there.')
        t = t.replace(old, new)
    p.write_bytes((t.replace('\n', '\r\n') if crlf else t).encode('utf-8')); print('ok:', path)
edit('workbench/src/ModelSettings.jsx', [
 ("MacAmpConnection.js", "import {OwnerResourceInventory} from './OwnerResourceInventory.jsx';\n",
  "import {OwnerResourceInventory} from './OwnerResourceInventory.jsx';\nimport {MacAmpConnection} from './MacAmpConnection.js';\n"),
 ("<MacAmpConnection/>", "    {reviewOnly&&(import.meta.env.VITE_HULAB_OWNER==='true'?<OwnerResourceInventory/>:<LocalReviewSummary/>)}\n",
  "    {reviewOnly&&(import.meta.env.VITE_HULAB_OWNER==='true'?<OwnerResourceInventory/>:<LocalReviewSummary/>)}\n    {reviewOnly&&import.meta.env.VITE_HULAB_OWNER==='true'&&<MacAmpConnection/>}\n"),
])
edit('workbench/package.json', [
 ("owner-macamp.test.mjs", "tests/owner-turns.test.mjs && node --test --test-name-pattern",
  "tests/owner-turns.test.mjs tests/owner-macamp.test.mjs && node --test --test-name-pattern"),
])

def ignore(lines):
    p = pathlib.Path('.gitignore')
    b = p.read_bytes() if p.exists() else b''
    nl = '\r\n' if b'\r\n' in b else '\n'
    text = b.decode('utf-8')
    have = {l.strip() for l in text.splitlines()}
    add = [l for l in lines if l not in have]
    if not add:
        print('already applied: .gitignore'); return
    if text and not text.endswith(('\n', '\r')):
        text += nl
    p.write_bytes((text + nl.join(['# MAC-AMP copy and its saved OpenAI key (never commit)'] + add) + nl).encode('utf-8'))
    print('ok: .gitignore')
ignore(['vendor/', 'config/openai-api-key.txt'])
