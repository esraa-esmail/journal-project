from pathlib import Path
import re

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
if 'function DragBlob(' in text:
    raise SystemExit('Already patched.')
if 'function ZoneOrb(' not in text:
    raise SystemExit('Run apply_orbs_update.py first.')

ZONES_CODE = r'''type ZoneInfo = (typeof ZONES)[number];

const ZONE_LOOK: Record<ActionType, { base: string; over: string; Icon: typeof Flame }> = {
    task: { base: '#f4866a', over: '#ffb39c', Icon: Flame },
    date: { base: '#6ea6ea', over: '#a6cbf6', Icon: CalendarDays },
    goal: { base: '#b48ae4', over: '#d3bbf4', Icon: Sparkles },
    keep: { base: '#f0b348', over: '#f8d68c', Icon: Archive },
    delete: { base: '#58c79c', over: '#93e2c3', Icon: Leaf },
};

function OrbSphere({ base, over, hot, pulseKey }: { base: string; over: string; hot: boolean; pulseKey: number }) {
    const mesh = useRef<THREE.Mesh>(null);
    const material = useRef<THREE.MeshStandardMaterial>(null);
    const colors = useMemo(() => ({ base: new THREE.Color(base), over: new THREE.Color(over) }), [base, over]);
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
        grow.current += ((hot ? 1.12 : 1) - grow.current) * Math.min(1, delta * 10);
        m.scale.setScalar(grow.current * bump * (1 + Math.sin(t * 1.4) * .012));
        m.position.y = Math.sin(t * 1.1) * .03;
        mat.color.lerp(hot ? colors.over : colors.base, Math.min(1, delta * 10));
    });

    return <mesh ref={mesh}>
        <sphereGeometry args={[1.22, 40, 30]} />
        <meshStandardMaterial ref={material} color={base} roughness={.85} metalness={0} />
    </mesh>;
}

type ZoneOrbProps = { zone: ZoneInfo; over: boolean; pulseKey: number; setRef: (el: HTMLDivElement | null) => void; onClick: () => void };

function ZoneOrb({ zone, over, pulseKey, setRef, onClick }: ZoneOrbProps) {
    const look = ZONE_LOOK[zone.id];
    const Icon = look.Icon;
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
            <hemisphereLight args={['#ffffff', '#f0a0c0', 1.9]} />
            <directionalLight position={[-2, 3, 4]} intensity={1.3} color="#ffffff" />
            <OrbSphere base={look.base} over={look.over} hot={over} pulseKey={pulseKey} />
        </Canvas>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <span key={pulseKey} className="flex flex-col items-center gap-0.5" style={{ animation: pulseKey ? 'bdOrbPop .75s ease-out' : undefined, color: '#fff', filter: 'drop-shadow(0 1px 1px rgba(60,20,40,.35))' }}>
                <Icon className="size-6 sm:size-7" strokeWidth={2.3} />
                <strong className="block text-xs font-semibold sm:text-sm">{zone.title}</strong>
            </span>
        </div>
    </div>;
}

function DragBlobMesh({ seed }: { seed: number }) {
    const mesh = useRef<THREE.Mesh>(null);
    const geometry = useMemo(() => blobGeometry(seed), [seed]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useFrame((state) => {
        const m = mesh.current;
        if (!m) return;
        const t = state.clock.elapsedTime;
        const s = 1.12 * (1 + Math.sin(t * 6) * .03);
        m.scale.set(s * (1 + Math.sin(t * 5) * .04), s * (1 - Math.sin(t * 5) * .04), s * .82);
        m.rotation.z = Math.sin(t * 3) * .08;
    });
    return <mesh ref={mesh} geometry={geometry}>
        <meshStandardMaterial color={BLOB_ACTIVE} emissive="#c03070" emissiveIntensity={.22} roughness={.9} metalness={0} />
    </mesh>;
}

// The thought you drag is the same soft 3D blob, following the pointer.
function DragBlob({ spec, extra }: { spec: GhostSpec; extra: number }) {
    return <div className="relative" style={{ width: spec.px, height: spec.px, filter: 'drop-shadow(0 14px 18px rgba(60,25,40,.4))' }}>
        <Canvas className="!absolute inset-0" dpr={[1, 1.5]} camera={{ position: [0, 0, 5], fov: 30 }} gl={{ antialias: true, alpha: true }}>
            <hemisphereLight args={['#fff2f6', '#f0689f', 2.4]} />
            <directionalLight position={[-2, 3, 4]} intensity={1.8} color="#ffffff" />
            <DragBlobMesh seed={spec.seed} />
        </Canvas>
        <div dir="auto" className="pointer-events-none absolute inset-0 grid place-items-center p-[18%] text-center font-bold leading-tight text-white [overflow-wrap:anywhere]" style={{ fontSize: Math.max(11, spec.px * .12), textShadow: '0 1px 2px rgba(120,20,60,.55)' }}>
            <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{spec.label}</span>
        </div>
        {extra > 0 && <b className="absolute -right-1 -top-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-[#c03070] shadow">+{extra}</b>}
    </div>;
}
'''

def must(cond, msg):
    if not cond:
        raise SystemExit(msg)

# 1) icons are now vector (lucide); the down-arrow is gone
old = "import { ArrowDown, Brain, CalendarDays, Check, Loader2, Sparkles, Trash2, X } from 'lucide-react';"
must(old in text, 'Could not find the lucide import.')
text = text.replace(old, "import { Archive, Brain, CalendarDays, Check, Flame, Leaf, Loader2, Sparkles, Trash2, X } from 'lucide-react';")

# 2) remove the hint sentence (the finger stays)
text, n = re.subn(r'<>\s*<HintFinger />\s*<p .*?</p>\s*</>', '<HintFinger />', text, count=1, flags=re.S)
must(n == 1, 'Could not find the hint sentence.')

# 3) remove the arrow between the circle and the orbs
s = text.find('{looseNotes.length > 0 && <div className="flex flex-col items-center text-[#ffc2d6] lg:-rotate-90"')
must(s != -1, 'Could not find the arrow.')
e = text.find('\n', s)
text = text[:s].rstrip(' ') + text[e + 1:]

# 4) remove "Write another thought" (keep the selected counter, in a fixed-height row)
old = "<div className=\"flex items-center justify-center gap-3\">"
must(text.count(old) == 1, 'Could not find the footer row.')
text = text.replace(old, '<div className="flex h-10 items-center justify-center">')
s = text.find("<button onClick={() => setStage('write')} className={`h-10 text-xs ${whitePill}`}>Write another thought</button>")
must(s != -1, 'Could not find the Write another thought button.')
e = text.find('\n', s)
text = text[:s].rstrip(' ') + text[e + 1:]

# 5) the dragged thought keeps its own blob shape
text = text.replace('type BoardProps = {', 'type GhostSpec = { seed: number; px: number; label: string };\n\ntype BoardProps = {', 1)
text = text.replace('    showHint: boolean;\n', '    showHint: boolean;\n    onGhost: (spec: GhostSpec | null) => void;\n', 1)
old = 'function ThoughtsBoard({ notes, selected, dragId, didDrag, showHint, onPick, onDown, onMove, onUp }: BoardProps) {'
must(old in text, 'Could not find ThoughtsBoard.')
text = text.replace(old, 'function ThoughtsBoard({ notes, selected, dragId, didDrag, showHint, onGhost, onPick, onDown, onMove, onUp }: BoardProps) {')
old = '    const halfH = Math.tan((FOV / 2) * Math.PI / 180) * CAM_Z;\n'
must(text.count(old) == 1, 'Could not find halfH.')
effect = old + '''
    useEffect(() => {
        const note = dragId ? noteById.get(dragId) : undefined;
        const slot = dragId ? slotIds.indexOf(dragId) : -1;
        const blob = slot >= 0 ? blobs[slot] : undefined;
        if (!note || !blob || !wrap.current) { onGhost(null); return; }
        const radius = Math.max(.35, blob.r * WORLD * BLOB_SWELL);
        const halfAtFront = Math.tan((FOV / 2) * Math.PI / 180) * (CAM_Z - radius * .82);
        onGhost({ seed: slot * 1.9, px: Math.max(72, radius / halfAtFront * wrap.current.clientWidth * 1.08), label: note.body.length > 40 ? `${note.body.slice(0, 40)}…` : note.body });
    }, [dragId]); // eslint-disable-line react-hooks/exhaustive-deps
'''
text = text.replace(old, effect, 1)
old = '(dragging ? .88 : 1)'
must(old in text, 'Could not find the drag scale.')
text = text.replace(old, '(dragging ? .12 : 1)', 1)
old = 'opacity: dragId === id ? .4 : 1,'
must(old in text, 'Could not find the label opacity.')
text = text.replace(old, 'opacity: dragId === id ? 0 : 1,', 1)

# 6) new orbs (colors + vector icons) and the drag blob
a = text.find('type ZoneInfo')
b = text.find('function BrainDumpCard(')
must(a != -1 and b != -1, 'Could not find the orbs block.')
text = text[:a] + ZONES_CODE.strip() + '\n\n' + text[b:]

# 7) wire the ghost state and render
old = '    const [pulse, setPulse] = useState'
must(old in text, 'Could not find the pulse state.')
text = text.replace(old, '    const [ghost, setGhost] = useState<GhostSpec | null>(null);\n' + old, 1)
old = 'showHint={showHint} onPick={chooseNode}'
must(old in text, 'Could not find the board usage.')
text = text.replace(old, 'showHint={showHint} onGhost={setGhost} onPick={chooseNode}', 1)
s = text.find('{dragId && dragNote && <div ref={ghostRef}')
must(s != -1, 'Could not find the drag ghost.')
e = text.find('\n', s)
text = text[:s] + '{dragId && dragNote && <div ref={ghostRef} className="pointer-events-none fixed left-0 top-0 z-[400]">{ghost && <DragBlob spec={ghost} extra={drag.current.ids.length - 1} />}</div>}' + text[e:]

backup = path.with_suffix('.before-final-update.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
