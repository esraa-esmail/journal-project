from pathlib import Path

matches = list(Path('src').rglob('DayPage.tsx'))
if len(matches) != 1:
    raise SystemExit('Expected exactly one DayPage.tsx inside src, found ' + str(len(matches)))
path = matches[0]

raw = path.read_bytes().decode('utf-8')
crlf = '\r\n' in raw
text = raw.replace('\r\n', '\n')
if 'block sm:inline">{date.toLocaleDateString' in text:
    raise SystemExit('Already patched.')

def swap(old, new):
    global text
    if old not in text:
        raise SystemExit('Could not find: ' + old[:80])
    text = text.replace(old, new, 1)

# date title: day name on top and "Nov 20" under it on phones (one line on wide screens), month with a capital letter
swap("const dateLabel = <>{date.toLocaleDateString('en', { weekday: 'short' })}<span style={{ margin: '0 .25em', fontSize: '.78em' }}>,</span>{date.toLocaleDateString('en', { month: 'short' })} <span style={numStyle}>{date.getDate()}</span></>;",
     "const dateLabel = <><span className=\"block sm:inline\">{date.toLocaleDateString('en', { weekday: 'short' }).toLowerCase()}</span><span className=\"hidden sm:inline\" style={{ margin: '0 .25em', fontSize: '.78em' }}>,</span><span className=\"block sm:inline\">{date.toLocaleDateString('en', { month: 'short' })} <span style={numStyle}>{date.getDate()}</span></span></>;")
swap("textTransform: 'lowercase'", "textTransform: 'none'")
swap("const numStyle = { margin: '0 .04em', fontSize: '.78em' } as const;", "const numStyle = { margin: '0 .04em', fontSize: '.9em' } as const;")
# bigger title, less wasted room
swap("maxPx = wide ? 34 : 30", "maxPx = wide ? 40 : 28")
swap("group.clientWidth - 2 * 28 - 16)", "group.clientWidth - 2 * 28 - 8)")

backup = path.with_name('DayPage.before-title.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes((text.replace('\n', '\r\n') if crlf else text).encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
