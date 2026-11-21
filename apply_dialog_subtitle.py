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
if 'dialogHint' in text:
    raise SystemExit('Already patched.')

pill_start = text.find('<span className="rounded-full bg-white/90 px-3 py-0.5 shadow-sm"><span className={labelClass}>')
if pill_start == -1:
    raise SystemExit('Run apply_dialog_header.py first (the thought pill was not found).')
pill_end = text.find('\n', pill_start)
text = text[:pill_start].rstrip(' ') + text[pill_end + 1:]

old = '<h3 className={`${handClass} mt-1.5 text-[2.5rem] leading-tight sm:text-[3rem]`}>{pendingTitle}</h3>'
if old not in text:
    raise SystemExit('Could not find the dialog title.')
new = '''<h3 className={`${handClass} text-[2.5rem] leading-tight sm:text-[3rem]`}>{pendingTitle}</h3>
                            <p className="mt-1 text-sm font-semibold text-[#7a3350] [text-shadow:0_1px_0_rgba(255,255,255,.85)]">{dialogHint[pending]}</p>'''
text = text.replace(old, new, 1)

anchor = 'function BrainDumpCard('
hint_code = """const dialogHint: Record<ActionType, string> = {
    task: 'Add this to your to-do list for the day you choose.',
    date: 'Add this to your calendar.',
    goal: 'Add this to your goals for the month you choose.',
    keep: 'Move this to your memory bank.',
    delete: 'This thought will be deleted.',
};

"""
if anchor not in text:
    raise SystemExit('Could not find BrainDumpCard.')
text = text.replace(anchor, hint_code + anchor, 1)

backup = path.with_suffix('.before-dialog-subtitle.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
