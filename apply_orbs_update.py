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
if 'function ZoneOrb(' in text:
    raise SystemExit('Already patched.')
if 'function HintFinger(' not in text:
    raise SystemExit('Run apply_blob_circle.py and apply_layout_update.py first.')

REGION = r'''type BlobProps = { spec: BlobSpec; index: number; active: boolean; dragging: boolean; onDown: (event: ThreeEvent<PointerEvent>) => void; onClick: (event: ThreeEvent<MouseEvent>) => void };

function Blob({ spec, index, active, dragging, onDown, onClick }: BlobProps) {
    const mesh = useRef<THREE.Mesh>(null);
    const material = useRef<THREE.MeshStandardMaterial>(null);
    const [hover, setHover] = useState(false);
    const geometry = useMemo(() => blobGeometry(index * 1.9), [index]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const colors = useMemo(() => ({ base: new THREE.Color(BLOB_BASE), active: new THREE.Color(BLOB_ACTIVE), glowOn: new THREE.Color('#c03070'), glowOff: new THREE.Color('#000000') }), []);
    const born = useRef(-1);
    const grow = useRef(1);
    const target = { x: spec.x * WORLD, y: -spec.y * WORLD, r: Math.max(.35, spec.r * WORLD * BLOB_SWELL) };
    const current = useRef<{ x: number; y: number; r: number } | null>(null);
    if (!current.current) current.current = { ...target };

    useFrame((state, delta) => {
        const m = mesh.current, mat = material.current, c = current.current;
        if (!m || !mat || !c) return;
        const k = Math.min(1, delta * 5);
        c.x += (target.x - c.x) * k; c.y += (target.y - c.y) * k; c.r += (target.r - c.r) * k;
        const t = state.clock.elapsedTime;
        if (born.current < 0) born.current = t;
        const age = Math.min(1, Math.max(0, (t - born.current - index * .03) / .7));
        const pop = age === 0 ? 0 : 1 + 2.2 * Math.pow(age - 1, 3) + 1.2 * Math.pow(age - 1, 2);
        const goal = (active ? 1.07 : hover ? 1.04 : 1) * (dragging ? .88 : 1);
        grow.current += (goal - grow.current) * Math.min(1, delta * 9);
        const breathe = 1 + Math.sin(t * 1.1 + index * 1.7) * .022;
        const s = c.r * pop * breathe * grow.current;
        m.scale.set(s, s * (1 + Math.sin(t * 1.3 + index) * .014), s * .82);
        m.position.set(c.x + Math.sin(t * .7 + index * 2.1) * .035, c.y + Math.cos(t * .6 + index * 1.3) * .035, (index % 3) * .05);
        m.rotation.z = Math.sin(t * .5 + index) * .05;
        mat.color.lerp(active ? colors.active : colors.base, Math.min(1, delta * 8));
        mat.emissive.lerp(active ? colors.glowOn : colors.glowOff, Math.min(1, delta * 8));
        mat.emissiveIntensity = active ? .25 : 0;
    });

    return <mesh
        ref={mesh}
        geometry={geometry}
        onPointerDown={(event) => { event.stopPropagation(); onDown(event); }}
        onClick={onClick}
        onPointerOver={(event) => { event.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = 'auto'; }}
    >
        <meshStandardMaterial ref={material} color={BLOB_BASE} roughness={.92} metalness={0} />
    </mesh>;
}

function HintFinger() {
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
    const slotsRef = useRef<(string | null)[]>([]);
    // Every thought keeps its own slot, so when one leaves the others stay exactly where they are.
    const slotIds = useMemo(() => {
        const ids = notes.map((note) => note.id);
        let slots = slotsRef.current.map((id) => (id && ids.includes(id) ? id : null));
        for (const id of ids.filter((item) => !slots.includes(item))) {
            const free = slots.indexOf(null);
            if (free === -1) { slots = ids.slice(); break; }
            slots[free] = id;
        }
        if (!ids.length || ids.length < slots.length * .35) slots = ids.slice();
        slotsRef.current = slots;
        return slots;
    }, [notes]);
    const blobs = useMemo(() => layoutBlobs(slotIds.length), [slotIds.length]);
    const noteById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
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
            {slotIds.map((id, slot) => id && blobs[slot] && <Blob
                key={id}
                spec={blobs[slot]}
                index={slot}
                active={selected.includes(id)}
                dragging={dragId === id}
                onDown={(event) => handleDown(id, event)}
                onClick={(event) => { event.stopPropagation(); if (didDrag.current) { didDrag.current = false; return; } onPick(id); }}
            />)}
        </Canvas>
        <div className="pointer-events-none absolute inset-0">
            {slotIds.map((id, slot) => {
                const note = id ? noteById.get(id) : undefined;
                const blob = blobs[slot];
                if (!id || !note || !blob) return null;
                const active = selected.includes(id);
                const radius = Math.max(.35, blob.r * WORLD * BLOB_SWELL);
                const halfAtFront = Math.tan((FOV / 2) * Math.PI / 180) * (CAM_Z - radius * .82);
                const left = 50 + (blob.x * WORLD) / halfAtFront * 50;
                const top = 50 + (blob.y * WORLD) / halfAtFront * 50;
                const font = Math.min(4, Math.max(2.5, blob.r * WORLD * 2.7 * (halfH / halfAtFront)));
                const body = note.body.length > 70 ? `${note.body.slice(0, 70)}…` : note.body;
                return <div key={id} dir="auto" className="absolute text-center font-bold leading-tight [overflow-wrap:anywhere]" style={{ left: `${left}%`, top: `${top}%`, width: `${blob.r * 66}%`, transform: 'translate(-50%,-50%)', fontSize: `${font}cqw`, color: active ? '#fff' : '#5a3040', opacity: dragId === id ? .4 : 1, textShadow: active ? '0 1px 2px rgba(120,20,60,.5)' : '0 1px 1px rgba(255,255,255,.55)', transition: 'color .2s, left .5s, top .5s' }}>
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

type ZoneInfo = (typeof ZONES)[number];

function OrbSphere({ over, pulseKey }: { over: boolean; pulseKey: number }) {
    const mesh = useRef<THREE.Mesh>(null);
    const material = useRef<THREE.MeshStandardMaterial>(null);
    const colors = useMemo(() => ({ base: new THREE.Color('#f6e0e8'), over: new THREE.Color('#f5a9c8') }), []);
    const pulse = useRef({ key: pulseKey, start: -1 });
    const grow = useRef(1);

    useFrame((state, delta) => {
        const m = mesh.current, mat = material.current;
        if (!m || !mat) return;
        const t = state.clock.elapsedTime;
        if (pulse.current.key !== pulseKey) { pulse.current.key = pulseKey; pulse.current.start = t; }
        let bump = 1;
        if (pulse.current.start >= 0) {
            const a = (t - pulse.current.start) / .75;
            if (a < 1) bump = 1 + .34 * Math.sin(a * Math.PI) * (1 - a * .25);
        }
        grow.current += ((over ? 1.12 : 1) - grow.current) * Math.min(1, delta * 10);
        m.scale.setScalar(grow.current * bump * (1 + Math.sin(t * 1.4) * .012));
        m.position.y = Math.sin(t * 1.1) * .03;
        mat.color.lerp(over ? colors.over : colors.base, Math.min(1, delta * 10));
    });

    return <mesh ref={mesh}>
        <sphereGeometry args={[1.22, 40, 30]} />
        <meshStandardMaterial ref={material} color="#f6e0e8" roughness={.9} metalness={0} />
    </mesh>;
}

type ZoneOrbProps = { zone: ZoneInfo; over: boolean; pulseKey: number; setRef: (el: HTMLDivElement | null) => void; onClick: () => void };

function ZoneOrb({ zone, over, pulseKey, setRef, onClick }: ZoneOrbProps) {
    return <div
        ref={setRef}
        role="button"
        tabIndex={0}
        title={zone.hint}
        onClick={onClick}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick(); } }}
        className="relative size-[4.5rem] cursor-pointer select-none transition-transform duration-200 hover:-translate-y-0.5 sm:size-24"
        style={{ filter: 'drop-shadow(0 8px 10px rgba(60,25,40,.35))' }}
    >
        <Canvas className="!absolute inset-0" dpr={[1, 1.5]} camera={{ position: [0, 0, 5], fov: 30 }} gl={{ antialias: true, alpha: true }}>
            <hemisphereLight args={['#ffffff', '#f0a0c0', 2.2]} />
            <directionalLight position={[-2, 3, 4]} intensity={1.6} color="#ffffff" />
            <OrbSphere over={over} pulseKey={pulseKey} />
        </Canvas>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <span key={pulseKey} style={{ animation: pulseKey ? 'bdOrbPop .75s ease-out' : undefined }}>
                <span className="block text-xl sm:text-2xl">{zone.icon}</span>
                <strong className="block text-xs font-medium text-[#6b2c46] sm:text-sm">{zone.title}</strong>
            </span>
        </div>
    </div>;
}
'''

def must(cond, msg):
    if not cond:
        raise SystemExit(msg)

# 1) blobs (stable slots + smooth moves), finger, board, and the 3D zone orbs
a = text.find('type BlobProps')
b = text.find('function BrainDumpCard(')
must(a != -1 and b != -1, 'Could not find the blob block.')
text = text[:a] + REGION.strip() + '\n\n' + text[b:]

# 2) hint: show every time until the user drags once
a = text.find('    const [hintSeen')
end_marker = '    }, [dragId, selected.length]);\n'
b = text.find(end_marker, a)
must(a != -1 and b != -1, 'Could not find the hint state.')
new_state = """    const [dragged, setDragged] = useState(false);
    const [pulse, setPulse] = useState<{ id: ActionType; key: number } | null>(null);
    useEffect(() => { if (dragId) setDragged(true); }, [dragId]);
    useEffect(() => { if (open && stage === 'mind') setDragged(false); }, [open, stage]);
"""
text = text[:a] + new_state + text[b + len(end_marker):]
old = 'const showHint = !hintSeen && !pending;'
must(old in text, 'Could not find showHint.')
text = text.replace(old, 'const showHint = !dragged && !pending && selected.length === 0;')

# 3) pulse the orb when a thought goes in
old = 'setDragId(null); setSelected(ids); setPending(action);'
must(old in text, 'Could not find startAction.')
text = text.replace(old, 'setDragId(null); setSelected(ids); setPending(action); setPulse({ id: action, key: Date.now() });', 1)
old = '        setSelected([]);\n        setPending(null);\n        setSaving(false);'
must(old in text, 'Could not find the save success block.')
text = text.replace(old, '        setSelected([]);\n        setPulse({ id: pending, key: Date.now() });\n        setPending(null);\n        setSaving(false);', 1)

# 4) the zones become 3D orbs
s = text.find('<div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-col lg:flex-nowrap">{ZONES.map(')
e = text.find('\n', s)
must(s != -1 and e != -1, 'Could not find the zones row.')
zones = '<div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-col lg:flex-nowrap">{ZONES.map((zone) => <ZoneOrb key={zone.id} zone={zone} over={overZone === zone.id} pulseKey={pulse?.id === zone.id ? pulse.key : 0} setRef={(el) => { if (el) zoneRefs.current.set(zone.id, el); else zoneRefs.current.delete(zone.id); }} onClick={() => startAction(zone.id, selected)} />)}</div>'
text = text[:s] + zones + text[e:]

# 5) keyframes + readable subtitle
must('@keyframes bdNudge' in text, 'Could not find the keyframes.')
text = text.replace('@keyframes bdNudge', '@keyframes bdOrbPop { 0% { transform: scale(1) } 35% { transform: scale(1.35) } 70% { transform: scale(.94) } 100% { transform: scale(1) } } @keyframes bdNudge', 1)
old = '<p className="mt-0.5 block text-[11px] font-semibold text-white/85 sm:text-xs">'
if old in text:
    text = text.replace(old, '<p className="mt-0.5 block text-[11px] font-semibold sm:text-xs" style={{ color: \'rgba(255,255,255,.9)\' }}>', 1)

backup = path.with_suffix('.before-orbs-update.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
