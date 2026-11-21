from pathlib import Path

path = Path('src/components/BrainDumpCard.tsx')
if not path.exists():
    matches = list(Path('src').rglob('BrainDumpCard.tsx'))
    if len(matches) == 1:
        path = matches[0]
    elif not matches:
        raise SystemExit('BrainDumpCard.tsx was not found inside src')
    else:
        raise SystemExit('More than one BrainDumpCard.tsx was found: ' + ', '.join(map(str, matches)))

raw = path.read_bytes().decode('utf-8')
text = raw.replace('\r\n', '\n')
if "title: 'Keep'" not in text:
    raise SystemExit('Already patched (or the zones are not in this file yet).')

def swap(old, new):
    global text
    if old not in text:
        raise SystemExit('Could not find: ' + old[:60])
    text = text.replace(old, new, 1)

# remove "Keep"; "Let go" becomes "Delete" with a trash icon
swap("    { id: 'keep', icon: '🗂️', title: 'Keep', hint: 'Memory bank' },\n", '')
swap("{ id: 'delete', icon: '🍃', title: 'Let go', hint: 'Delete the thought' }", "{ id: 'delete', icon: '🗑️', title: 'Delete', hint: 'Delete the thought' }")
swap("Icon: Leaf }", "Icon: Trash2 }")
swap("Flame, Leaf, Loader2", "Flame, Loader2")
swap("'Let these thoughts go'", "'Delete these thoughts'")

backup = path.with_suffix('.before-zones-update.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
