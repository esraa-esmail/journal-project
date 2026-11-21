from pathlib import Path
import re

matches = list(Path('src').rglob('DayPage.tsx'))
if len(matches) != 1:
    raise SystemExit('Expected exactly one DayPage.tsx inside src, found ' + str(len(matches)))
path = matches[0]

raw = path.read_bytes().decode('utf-8')
crlf = '\r\n' in raw
text = raw.replace('\r\n', '\n')

FACES = {'Happy': '😄', 'Calm': '😌', 'Okay': '🙂', 'Tired': '😴', 'Heavy': '😢'}
changed = 0
for name, face in FACES.items():
    text, n = re.subn(r"(name: '" + name + r"', icon: ')[^']*(')", lambda m: m.group(1) + face + m.group(2), text, count=1)
    changed += n
if changed != 5:
    raise SystemExit('Could not find all five mood cards (found ' + str(changed) + ').')

backup = path.with_name('DayPage.before-faces.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes((text.replace('\n', '\r\n') if crlf else text).encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
