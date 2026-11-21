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
if 'function HintFinger(' in text:
    raise SystemExit('Already patched.')
if 'function ThoughtsBoard(' not in text or 'function Blob(' not in text:
    raise SystemExit('Run apply_blob_circle.py first (the 3D blobs are not in this file yet).')

BOARD = r'''function HintFinger() {
    return <>
        <span aria-hidden="true" className="pointer-events-none absolute z-10 rounded-full border-[3px] border-white/85" style={{ left: '50%', top: '42%', width: '10cqw', height: '10cqw', animation: 'bdRipple 3.6s ease-out infinite' }} />
        <div aria-hidden="true" className="pointer-events-none absolute z-10 [--dx:0cqw] [--dy:26cqw] lg:[--dx:30cqw] lg:[--dy:0cqw]" style={{ left: '50%', top: '42%', width: '17cqw', animation: 'bdFinger 3.6s ease-in-out infinite', filter: 'drop-shadow(0 .8cqw 1cqw rgba(110,30,70,.35))' }}>
            <svg viewBox="0 0 100 100" className="block w-full overflow-visible">
                <g stroke="#ff6f8c" strokeWidth="5" strokeLinecap="round">
                    <line x1="14" y1="30" x2="24" y2="34" /><line x1="22" y1="12" x2="29" y2="21" /><line x1="40" y1="5" x2="41" y2="15" /><line x1="58" y1="14" x2="52" y2="22" />
                </g>
                <g transform="rotate(-16 50 54)">
                    <g fill="#ff6f8c" stroke="#ff6f8c" strokeWidth="9" strokeLinejoin="round">
                        <rect x="36" y="18" width="15" height="46" rx="7.5" />
                        <rect x="34" y="44" width="46" height="38" rx="17" />
                        <ellipse cx="33" cy="66" rx="12" ry="8.5" transform="rotate(32 33 66)" />
                    </g>
                    <g fill="#ff97ad">
                        <rect x="36" y="18" width="15" height="46" rx="7.5" />
                        <rect x="34" y="44" width="46" height="38" rx="17" />
                        <ellipse cx="33" cy="66" rx="12" ry="8.5" transform="rotate(32 33 66)" />
                    </g>
                    <g stroke="#ff6f8c" strokeWidth="4" strokeLinecap="round"><line x1="55" y1="48" x2="57" y2="58" /><line x1="66" y1="48" x2="68" y2="58" /></g>
                </g>
            </svg>
        </div>
    </>;
}

type BoardProps = {
    notes: Note[];
    selected: string[];
    dragId: string | null;
    didDrag: { current: boolean };
    showHint: boolean;
    onPick: (id: string) => void;
    onDown: (event: ReactPointerEvent<HTMLDivElement>, id: string) => void;
    onMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

function ThoughtsBoard({ notes, selected, dragId, didDrag, showHint, onPick, onDown, onMove, onUp }: BoardProps) {
    const wrap = useRef<HTMLDivElement>(null);
    const blobs = useMemo(() => layoutBlobs(notes.length), [notes.length]);
    const halfH = Math.tan((FOV / 2) * Math.PI / 180) * CAM_Z;

    const handleDown = (id: string, event: ThreeEvent<PointerEvent>) => {
        const el = wrap.current, native = event.nativeEvent;
        if (!el) return;
        onDown({ currentTarget: el, pointerId: native.pointerId, clientX: native.clientX, clientY: native.clientY, pointerType: native.pointerType, button: native.button } as unknown as ReactPointerEvent<HTMLDivElement>, id);
    };

    return <div
        ref={wrap}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="relative aspect-square w-[min(92vw,calc(100dvh-400px),620px)] min-w-[240px] shrink-0 select-none [container-type:inline-size] lg:w-[min(56vw,calc(100dvh-200px),780px)]"
        style={{ touchAction: 'pan-y' }}
    >
        <Canvas className="!absolute inset-0" dpr={[1, 1.5]} camera={{ position: [0, 0, CAM_Z], fov: FOV }} gl={{ antialias: true, alpha: true }}>
            <hemisphereLight args={['#fff2f6', '#f0689f', 2.4]} />
            <directionalLight position={[-4, 6, 9]} intensity={1.8} color="#ffffff" />
            {notes.map((note, index) => blobs[index] && <Blob
                key={note.id}
                spec={blobs[index]}
                index={index}
                active={selected.includes(note.id)}
                dragging={dragId === note.id}
                onDown={(event) => handleDown(note.id, event)}
                onClick={(event) => { event.stopPropagation(); if (didDrag.current) { didDrag.current = false; return; } onPick(note.id); }}
            />)}
        </Canvas>
        <div className="pointer-events-none absolute inset-0">
            {notes.map((note, index) => {
                const blob = blobs[index];
                if (!blob) return null;
                const active = selected.includes(note.id);
                const radius = Math.max(.35, blob.r * WORLD * BLOB_SWELL);
                const halfAtFront = Math.tan((FOV / 2) * Math.PI / 180) * (CAM_Z - radius * .82);
                const left = 50 + (blob.x * WORLD) / halfAtFront * 50;
                const top = 50 + (blob.y * WORLD) / halfAtFront * 50;
                const font = Math.min(4, Math.max(2.5, blob.r * WORLD * 2.7 * (halfH / halfAtFront)));
                const body = note.body.length > 70 ? `${note.body.slice(0, 70)}…` : note.body;
                return <div key={note.id} dir="auto" className="absolute text-center font-bold leading-tight [overflow-wrap:anywhere]" style={{ left: `${left}%`, top: `${top}%`, width: `${blob.r * 66}%`, transform: 'translate(-50%,-50%)', fontSize: `${font}cqw`, color: active ? '#fff' : '#5a3040', opacity: dragId === note.id ? .4 : 1, textShadow: active ? '0 1px 2px rgba(120,20,60,.5)' : '0 1px 1px rgba(255,255,255,.55)', transition: 'color .2s' }}>
                    <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {active && <Check className="mx-auto mb-0.5" style={{ width: `${font * 1.1}cqw`, height: `${font * 1.1}cqw` }} />}{body}
                    </span>
                </div>;
            })}
        </div>
        {showHint && <>
            <HintFinger />
            <p className="pointer-events-none absolute -bottom-[2%] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/95 px-4 py-1.5 font-bold text-[#a8405f] shadow-[0_6px_16px_rgba(60,25,40,.35)]" style={{ fontSize: 'clamp(11px, 2.7cqw, 15px)', animation: 'bdHintPulse 1.8s ease-in-out infinite' }}>Hold a thought, then drag it to a circle</p>
        </>}
    </div>;
}
'''
MIND = r'''<section ref={modalRef} onPointerDown={(event) => event.stopPropagation()} className="relative flex max-h-full w-fit max-w-full flex-col items-center gap-2 overflow-hidden text-white sm:gap-3">
                <button onClick={close} aria-label="Close" className="fixed right-4 top-4 z-10 grid size-9 shrink-0 place-items-center rounded-full bg-white/80 text-[#68424d] shadow-[0_4px_12px_rgba(58,34,44,.25)] transition hover:bg-white"><X className="size-4" /></button>
                <div className="flex w-full items-center gap-3 self-start sm:gap-4">
                    {questionImg && <img src={questionImg} alt="" className="size-14 shrink-0 object-contain sm:size-[4.5rem]" style={{ animation: 'bdFloat 3.2s ease-in-out infinite', filter: 'drop-shadow(0 6px 8px rgba(80,38,52,.3))' }} />}
                    <div className="min-w-0">
                        <div className="inline-block px-1"><h2 className={`${handClass} text-[1.6rem] sm:text-[2.2rem]`}>Your thoughts</h2></div>
                        <p className="mt-0.5 block text-[11px] font-semibold text-white/85 sm:text-xs">Tap a thought, or hold and drag it to a circle</p>
                    </div>
                </div>
                {message && <p className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-2xl bg-white/90 px-4 py-2 text-center text-sm font-semibold text-[#9d2d39]">{message}</p>}

                <div className="flex min-h-0 flex-col items-center justify-center gap-2 lg:flex-row lg:gap-8">
                    {looseNotes.length ? <ThoughtsBoard notes={looseNotes} selected={selected} dragId={dragId} didDrag={didDrag} showHint={showHint} onPick={chooseNode} onDown={noteDown} onMove={noteMove} onUp={noteUp} /> : <div className="grid min-h-40 place-items-center"><div className="text-center"><Sparkles className="mx-auto size-8 text-[#ffc2d6]" /><p className={`${handClass} mt-2 text-2xl`}>Your board is clear</p><button type="button" onClick={() => setStage('write')} className={`mx-auto mt-4 h-11 ${whitePill}`}>Write a thought</button></div></div>}

                    {looseNotes.length > 0 && <div className="flex flex-col items-center text-[#ffc2d6] lg:-rotate-90" aria-hidden="true"><ArrowDown className="size-6" style={{ animation: 'bdArrow 1.3s ease-in-out infinite' }} /><ArrowDown className="-mt-3 size-6" style={{ animation: 'bdArrow 1.3s ease-in-out .25s infinite' }} /></div>}
                    <div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-col lg:flex-nowrap">{ZONES.map((zone) => <div key={zone.id} ref={(el) => { if (el) zoneRefs.current.set(zone.id, el); else zoneRefs.current.delete(zone.id); }} role="button" tabIndex={0} title={zone.hint} onClick={() => startAction(zone.id, selected)} className={`grid size-[4.5rem] cursor-pointer place-items-center rounded-full text-center shadow-[0_8px_18px_rgba(60,25,40,.3)] transition sm:size-24 ${overZone === zone.id ? 'scale-110 border-[3px] border-[#d9779b] bg-[#f7c8dc]' : 'bg-white hover:-translate-y-0.5'}`}><span><span className="block text-xl sm:text-2xl">{zone.icon}</span><strong className="block text-xs font-medium text-[#6b2c46] sm:text-sm">{zone.title}</strong></span></div>)}</div>
                </div>

                <div className="flex items-center justify-center gap-3">
                    <button onClick={() => setStage('write')} className={`h-10 text-xs ${whitePill}`}>Write another thought</button>
                    {selected.length > 0 && <div className="flex w-fit items-center gap-2 rounded-full bg-white/85 px-4 py-2 text-xs font-bold text-[#713047] shadow-sm"><Check className="size-4" />{selected.length} selected</div>}
                </div>
            </section>
'''

def must(cond, msg):
    if not cond:
        raise SystemExit(msg)

# 1) bigger circle in the frame + bigger blobs
old = 'const WORLD = 3, CAM_Z = 13.6, FOV = 28;'
must(old in text, 'Could not find the camera constants.')
text = text.replace(old, 'const WORLD = 3, CAM_Z = 12.9, FOV = 28, BLOB_SWELL = 1.18;')
text = text.replace('WORLD * 1.13', 'WORLD * BLOB_SWELL')

# 2) new ThoughtsBoard (+ finger hint)
a = text.find('type BoardProps')
b = text.find('function BrainDumpCard(')
must(a != -1 and b != -1, 'Could not find the board block.')
text = text[:a] + BOARD.strip() + '\n\n' + text[b:]

# 3) hint state
anchor = "    const [hidden, setHidden] = useState<string[]>([]);\n"
must(anchor in text, 'Could not find the hidden state.')
hint_state = anchor + '''    const [hintSeen, setHintSeen] = useState(() => { try { return window.localStorage.getItem('braindump-drag-hint') === '1'; } catch { return false; } });
    useEffect(() => {
        if (!dragId && !selected.length) return;
        setHintSeen(true);
        try { window.localStorage.setItem('braindump-drag-hint', '1'); } catch { /* storage unavailable */ }
    }, [dragId, selected.length]);
'''
text = text.replace(anchor, hint_state, 1)
anchor2 = "    const activeNotes = looseNotes.filter((note) => selected.includes(note.id));\n"
must(anchor2 in text, 'Could not find activeNotes.')
text = text.replace(anchor2, anchor2 + '    const showHint = !hintSeen && !pending;\n', 1)

# 4) keyframes
kf = '@keyframes bdFinger { 0% { opacity: 0; transform: translate(-36%,-18%) scale(1.1) } 12% { opacity: 1; transform: translate(-36%,-18%) scale(1) } 22%,34% { opacity: 1; transform: translate(-36%,-18%) scale(.86) } 72% { opacity: 1; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(.86) } 84% { opacity: 1; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(1) } 94%,100% { opacity: 0; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(1) } } @keyframes bdRipple { 0%,18% { opacity: 0; transform: translate(-50%,-50%) scale(.3) } 24% { opacity: .9; transform: translate(-50%,-50%) scale(.6) } 42%,100% { opacity: 0; transform: translate(-50%,-50%) scale(1.7) } } @keyframes bdHintPulse { 0%,100% { transform: translateX(-50%) scale(1) } 50% { transform: translateX(-50%) scale(1.04) } } '
must('@keyframes bdNudge' in text, 'Could not find the keyframes.')
text = text.replace('@keyframes bdNudge', kf + '@keyframes bdNudge', 1)

# 5) the "Your thoughts" section: no big card, no scrolling
s = text.find('<section ref={modalRef}')
e = text.find('</section>}', s)
must(s != -1 and e != -1, 'Could not find the thoughts section.')
text = text[:s] + MIND.strip() + '}' + text[e + len('</section>}'):]

backup = path.with_suffix('.before-layout-update.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
