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
if 'function Blob(' in text:
    raise SystemExit('Already patched.')
for name in ('noteDown', 'noteMove', 'noteUp', 'didDrag'):
    if name not in text:
        raise SystemExit('Missing ' + name + ' in the file; send me the current file.')

BLOCK = r'''type Pt = [number, number];
type BlobSpec = { x: number; y: number; r: number };

const polyArea = (p: Pt[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]); }, 0) / 2;
const polyCentroid = (p: Pt[]): Pt => {
    const a = polyArea(p);
    if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    let x = 0, y = 0;
    p.forEach((u, i) => { const v = p[(i + 1) % p.length], k = u[0] * v[1] - v[0] * u[1]; x += (u[0] + v[0]) * k; y += (u[1] + v[1]) * k; });
    return [x / (6 * a), y / (6 * a)];
};
const clipPlane = (poly: Pt[], ox: number, oy: number, nx: number, ny: number): Pt[] => {
    const out: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const sp = (p[0] - ox) * nx + (p[1] - oy) * ny, sq = (q[0] - ox) * nx + (q[1] - oy) * ny;
        if (sp >= 0) out.push(p);
        if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    return out;
};

const blobCache = new Map<number, BlobSpec[]>();
// Splits a unit circle into `count` even pieces (Voronoi + relaxation). Each piece becomes one soft 3D blob.
const layoutBlobs = (count: number): BlobSpec[] => {
    const hit = blobCache.get(count);
    if (hit) return hit;
    const circle: Pt[] = Array.from({ length: 96 }, (_, i) => [Math.cos(i / 96 * Math.PI * 2), Math.sin(i / 96 * Math.PI * 2)]);
    let result: BlobSpec[];
    if (count === 1) result = [{ x: 0, y: 0, r: 1 }];
    else {
        const golden = Math.PI * (3 - Math.sqrt(5));
        let seeds: Pt[] = Array.from({ length: count }, (_, i) => { const r = Math.sqrt((i + .5) / count) * .94, a = i * golden; return [Math.cos(a) * r, Math.sin(a) * r]; });
        const voronoi = () => seeds.map((s, i) => seeds.reduce((poly, o, j) => j === i ? poly : clipPlane(poly, (s[0] + o[0]) / 2, (s[1] + o[1]) / 2, s[0] - o[0], s[1] - o[1]), circle));
        for (let pass = 0; pass < 3; pass++) seeds = voronoi().map((poly, i) => poly.length > 2 ? polyCentroid(poly) : seeds[i]);
        result = voronoi().map((poly, i) => {
            if (poly.length < 3) return { x: seeds[i][0], y: seeds[i][1], r: .3 };
            const c = polyCentroid(poly);
            let r = Infinity;
            for (let k = 0; k < poly.length; k++) {
                const p = poly[k], q = poly[(k + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], len = Math.hypot(ex, ey) || 1;
                r = Math.min(r, Math.abs((c[0] - p[0]) * ey - (c[1] - p[1]) * ex) / len);
            }
            return { x: c[0], y: c[1], r: Number.isFinite(r) ? r : .3 };
        });
    }
    if (blobCache.size > 40) blobCache.clear();
    blobCache.set(count, result);
    return result;
};

const WORLD = 3, CAM_Z = 13.6, FOV = 28;
const BLOB_BASE = '#dcc0c7', BLOB_ACTIVE = '#f08ab3';

const blobGeometry = (seed: number) => {
    const geometry = new THREE.SphereGeometry(1, 36, 26);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const d = 1 + .07 * Math.sin(2.3 * x + seed) * Math.sin(2.1 * y + seed * 1.7) * Math.sin(2.5 * z + seed * 2.3) + .05 * Math.sin(3.1 * x + y * 1.3 + seed);
        pos.setXYZ(i, x * d, y * d, z * d);
    }
    pos.needsUpdate = true;
    return geometry;
};

type BlobProps = { spec: BlobSpec; index: number; active: boolean; dragging: boolean; onDown: (event: ThreeEvent<PointerEvent>) => void; onClick: (event: ThreeEvent<MouseEvent>) => void };

function Blob({ spec, index, active, dragging, onDown, onClick }: BlobProps) {
    const mesh = useRef<THREE.Mesh>(null);
    const material = useRef<THREE.MeshStandardMaterial>(null);
    const [hover, setHover] = useState(false);
    const geometry = useMemo(() => blobGeometry(index * 1.9), [index]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const colors = useMemo(() => ({ base: new THREE.Color(BLOB_BASE), active: new THREE.Color(BLOB_ACTIVE), glowOn: new THREE.Color('#c03070'), glowOff: new THREE.Color('#000000') }), []);
    const born = useRef(-1);
    const grow = useRef(1);
    const radius = Math.max(.35, spec.r * WORLD * 1.13);
    const bx = spec.x * WORLD, by = -spec.y * WORLD;

    useFrame((state, delta) => {
        const m = mesh.current, mat = material.current;
        if (!m || !mat) return;
        const t = state.clock.elapsedTime;
        if (born.current < 0) born.current = t;
        const age = Math.min(1, Math.max(0, (t - born.current - index * .03) / .7));
        const pop = age === 0 ? 0 : 1 + 2.2 * Math.pow(age - 1, 3) + 1.2 * Math.pow(age - 1, 2);
        const target = (active ? 1.07 : hover ? 1.04 : 1) * (dragging ? .88 : 1);
        grow.current += (target - grow.current) * Math.min(1, delta * 9);
        const breathe = 1 + Math.sin(t * 1.1 + index * 1.7) * .022;
        const s = radius * pop * breathe * grow.current;
        m.scale.set(s, s * (1 + Math.sin(t * 1.3 + index) * .014), s * .82);
        m.position.set(bx + Math.sin(t * .7 + index * 2.1) * .035, by + Math.cos(t * .6 + index * 1.3) * .035, (index % 3) * .05);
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

type BoardProps = {
    notes: Note[];
    selected: string[];
    dragId: string | null;
    didDrag: { current: boolean };
    onPick: (id: string) => void;
    onDown: (event: ReactPointerEvent<HTMLDivElement>, id: string) => void;
    onMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

function ThoughtsBoard({ notes, selected, dragId, didDrag, onPick, onDown, onMove, onUp }: BoardProps) {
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
        className="relative mx-auto mt-1 aspect-square w-[min(88vw,60dvh,600px)] select-none [container-type:inline-size]"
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
                const radius = Math.max(.35, blob.r * WORLD * 1.13);
                const halfAtFront = Math.tan((FOV / 2) * Math.PI / 180) * (CAM_Z - radius * .82);
                const left = 50 + (blob.x * WORLD) / halfAtFront * 50;
                const top = 50 + (blob.y * WORLD) / halfAtFront * 50;
                const font = Math.min(3.8, Math.max(2.4, blob.r * WORLD * 2.6 * (halfH / halfAtFront)));
                const body = note.body.length > 70 ? `${note.body.slice(0, 70)}…` : note.body;
                return <div key={note.id} dir="auto" className="absolute text-center font-bold leading-tight [overflow-wrap:anywhere]" style={{ left: `${left}%`, top: `${top}%`, width: `${blob.r * 63}%`, transform: 'translate(-50%,-50%)', fontSize: `${font}cqw`, color: active ? '#fff' : '#5a3040', opacity: dragId === note.id ? .4 : 1, textShadow: active ? '0 1px 2px rgba(120,20,60,.5)' : '0 1px 1px rgba(255,255,255,.55)', transition: 'color .2s' }}>
                    <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {active && <Check className="mx-auto mb-0.5" style={{ width: `${font * 1.1}cqw`, height: `${font * 1.1}cqw` }} />}{body}
                    </span>
                </div>;
            })}
        </div>
    </div>;
}
'''

text = re.sub(r"import [^\n]*from '(@react-three/fiber|@react-three/drei|three)';\n", '', text)
anchor = "import { createPortal } from 'react-dom';\n"
if anchor not in text:
    raise SystemExit('Could not find the react-dom import.')
text = text.replace(anchor, anchor + "import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';\nimport * as THREE from 'three';\n", 1)

starts = [i for i in (text.find('type BubbleLayout'), text.find('type Pt = [number, number];')) if i != -1]
end = text.find('function BrainDumpCard(')
if not starts or end == -1:
    raise SystemExit('Could not find the bubbles block.')
text = text[:min(starts)] + BLOCK.strip() + '\n\n' + text[end:]

board = '<ThoughtsBoard notes={looseNotes} selected={selected} dragId={dragId} didDrag={didDrag} onPick={chooseNode} onDown={noteDown} onMove={noteMove} onUp={noteUp} />'
m = re.search(r'<div className="relative mx-auto -mt-1[^>]*>\s*<Thoughts3D[^>]*/>\s*</div>', text)
if m:
    text = text[:m.start()] + board + text[m.end():]
elif '<ThoughtsBoard ' in text:
    text = re.sub(r'<ThoughtsBoard [^>]*/>', board, text, count=1)
else:
    raise SystemExit('Could not find where the bubbles are rendered.')

backup = path.with_suffix('.before-blob-circle.tsx')
backup.write_bytes(raw.encode('utf-8'))
path.write_bytes(text.replace('\n', '\r\n').encode('utf-8'))
print(f'Fixed: {path}')
print(f'Backup: {backup}')
