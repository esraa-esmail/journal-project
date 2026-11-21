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
if 'CONFIRM_BG' not in text:
    raise SystemExit('Run apply_dialog_update.py first.')
if "aria-label=\"Back\"" in text:
    raise SystemExit('Already patched.')

DIALOG = r'''{pending && (() => {
                const look = ZONE_LOOK[pending];
                const PendingIcon = look.Icon;
                const sectionLabel = 'mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#8a3a58] [text-shadow:0_1px_0_rgba(255,255,255,.85)]';
                const input = 'h-12 w-full rounded-2xl border-2 border-white bg-white/95 px-4 text-sm font-semibold text-[#4a2335] shadow-[0_4px_12px_rgba(150,60,95,.18)] outline-none transition focus:border-[#f08ab3] focus:ring-4 focus:ring-[#f08ab3]/25';
                const sheetBg: CSSProperties = CONFIRM_BG ? { backgroundImage: `url(${CONFIRM_BG})`, backgroundSize: 'cover', backgroundPosition: 'center' } : bgStyle;
                return <div className="fixed inset-0 z-[320] grid place-items-center overflow-y-auto bg-[#3a222c]/60 p-4 backdrop-blur-sm" onPointerDown={(event) => { if (event.target === event.currentTarget && !saving) { setPending(null); setMessage(''); } }}>
                    <section onPointerDown={(event) => event.stopPropagation()} className="relative w-full max-w-md overflow-hidden rounded-[32px] border-[3px] border-white/90 bg-[#f7c9da] p-5 text-[#4a2335] shadow-[0_26px_70px_rgba(40,15,30,.5)] sm:p-6" style={{ ...sheetBg, animation: 'bdDialogIn .35s cubic-bezier(.2,.9,.3,1.2)' }}>
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                                <span className="grid size-12 shrink-0 place-items-center rounded-full text-white shadow-[0_8px_16px_rgba(60,25,40,.3)]" style={{ background: look.base }}><PendingIcon className="size-6" strokeWidth={2.3} /></span>
                                <div className="flex min-w-0 flex-col items-start">
                                    <span className="rounded-full bg-white/90 px-3 py-0.5 shadow-sm"><span className={labelClass}>{activeNotes.length} thought{activeNotes.length === 1 ? '' : 's'}</span></span>
                                    <h3 className={`${handClass} mt-1 text-[1.6rem] leading-tight`}>{pendingTitle}</h3>
                                </div>
                            </div>
                            <button onClick={() => { setPending(null); setMessage(''); }} aria-label="Back" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/90 text-[#68424d] shadow-[0_4px_12px_rgba(58,34,44,.2)] transition hover:bg-white"><X className="size-4" /></button>
                        </div>

                        <div className="mt-4 max-h-28 space-y-1.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{activeNotes.map((item) => <p key={item.id} dir="auto" className="rounded-2xl bg-white/95 px-4 py-2.5 text-sm shadow-[0_4px_12px_rgba(150,60,95,.15)]">{item.body}</p>)}</div>

                        {(pending === 'task' || pending === 'date') && <label className="mt-4 block"><span className={sectionLabel}><CalendarDays className="size-3.5" />Choose the day</span><input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className={input} /></label>}
                        {pending === 'goal' && <label className="mt-4 block"><span className={sectionLabel}><CalendarDays className="size-3.5" />Choose the month</span><input type="month" value={targetMonth} onChange={(event) => setTargetMonth(event.target.value)} className={input} /></label>}
                        {(pending === 'task' || pending === 'goal') && <label className="mt-4 block"><span className={sectionLabel}><Sparkles className="size-3.5" />Choose category</span>{loadingCategories ? <span className="flex h-12 items-center gap-2 rounded-2xl border-2 border-white bg-white/95 px-4 text-sm font-semibold"><Loader2 className="size-4 animate-spin" />Loading this month’s categories…</span> : <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={input}><option value="">{categories.length ? 'Select category' : 'No categories found'}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>}</label>}
                        {pending === 'date' && <p className="mt-3 flex items-center gap-2 rounded-2xl bg-white/90 px-3 py-2 text-xs text-[#7a4a5c] shadow-sm"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#fff0f5] text-[#c96f91]"><CalendarDays className="size-4" /></span>This will appear on the month, week, and day for the chosen date.</p>}
                        {message && <p className="mt-3 rounded-2xl bg-white/95 px-3 py-2 text-center text-xs font-bold text-[#b0303f]">{message}</p>}

                        <button disabled={saving || loadingCategories} onClick={() => void resolveThoughts()} className="mx-auto mt-5 flex h-11 items-center justify-center gap-2 rounded-full px-8 text-sm font-bold text-white shadow-[0_8px_18px_rgba(200,60,110,.4)] transition hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-60" style={{ background: pending === 'delete' ? 'linear-gradient(180deg,#f0788a,#d4455f)' : 'linear-gradient(180deg,#ff9db9,#ee5f93)' }}>
                            {saving ? <Loader2 className="size-4 animate-spin" /> : pending === 'delete' ? <Trash2 className="size-4" /> : <Sparkles className="size-4" />}
                            {pending === 'delete' ? 'Delete' : 'Save'}
                        </button>
                    </section>
                </div>;
            })()}
'''

s = text.find('{pending && (() => {')
e = text.find('})()}', s)
if s == -1 or e == -1:
    raise SystemExit('Could not find the dialog.')
text = text[:s] + DIALOG.strip() + text[e + len('})()}'):]

backup = path.with_suffix('.before-dialog-polish.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
