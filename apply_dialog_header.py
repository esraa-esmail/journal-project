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
if 'aria-label="Back"' not in text:
    raise SystemExit('Run apply_dialog_polish.py first.')

start_marker = '<div className="flex items-start justify-between gap-3">\n                            <div className="flex min-w-0 items-center gap-3">'
end_marker = '\n\n                        <div className="mt-4 max-h-28'
s = text.find(start_marker)
e = text.find(end_marker, s)
if s == -1 or e == -1:
    raise SystemExit('Could not find the dialog header.')

header = '''<div className="flex flex-col items-start">
                            <span className="rounded-full bg-white/90 px-3 py-0.5 shadow-sm"><span className={labelClass}>{activeNotes.length} thought{activeNotes.length === 1 ? '' : 's'}</span></span>
                            <h3 className={`${handClass} mt-1.5 text-[2.5rem] leading-tight sm:text-[3rem]`}>{pendingTitle}</h3>
                        </div>'''
text = text[:s] + header + text[e:]

for line in ('                const look = ZONE_LOOK[pending];\n', '                const PendingIcon = look.Icon;\n'):
    if line not in text:
        raise SystemExit('Could not find: ' + line.strip())
    text = text.replace(line, '', 1)

backup = path.with_suffix('.before-dialog-header.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
