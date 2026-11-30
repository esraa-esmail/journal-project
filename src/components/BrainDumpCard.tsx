import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { Archive, Brain, CalendarDays, Check, Flame, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

type Note = { id: string; body: string; status: string };
type ActionType = 'task' | 'date' | 'goal' | 'keep' | 'delete';
type Category = { id: string; name: string };
type Props = {
    open: boolean;
    setOpen: (open: boolean) => void;
    text: string;
    setText: (value: string) => void;
    notes: Note[];
    onFinish: () => Promise<void> | void;
    onChanged: () => Promise<void> | void;
    day: string;
    paperClass: string;
    labelClass: string;
    handClass: string;
    cardStyle?: CSSProperties;
    modalBg?: string;
    questionImg?: string;
    writeBg?: string;
    arrowImg?: string;
};

const ZONES: Array<{ id: ActionType; icon: string; title: string; hint: string }> = [
    { id: 'task', icon: '🔥', title: 'Do', hint: 'Task on a day' },
    { id: 'date', icon: '📅', title: 'Plan', hint: 'Put it on calendar' },
    { id: 'goal', icon: '✨', title: 'Dream', hint: 'Goal in a month' },
    { id: 'delete', icon: '🗑️', title: 'Delete', hint: 'Delete the thought' },
];

// Same fixed categories as the month page (pages/year/CategoryGrid.tsx). Keep both lists identical.
const DEFAULT_CATEGORIES = [
    {
        name: 'Health',
        image_key: 'health',
        accent_color: '#a86a69',
        prompt: 'What would make your body feel more alive this month?',
        is_custom: false,
        position: 0,
    },
    {
        name: 'Faith',
        image_key: 'worship',
        accent_color: '#86607e',
        prompt: 'What would help your worship feel more consistent this month?',
        is_custom: false,
        position: 1,
    },
    {
        name: 'Relationships',
        image_key: 'money',
        accent_color: '#a87535',
        prompt: 'Who would you love to give more time and care to this month?',
        is_custom: false,
        position: 2,
    },
    {
        name: 'Self',
        image_key: 'self-care',
        accent_color: '#b46a80',
        prompt: 'What does taking care of yourself look like day to day?',
        is_custom: false,
        position: 3,
    },
    {
        name: 'Learning & Career',
        image_key: 'career',
        accent_color: '#a96048',
        prompt: 'What would you love to learn or build this month?',
        is_custom: false,
        position: 4,
    },
    {
        name: 'Wishlist',
        image_key: 'star',
        accent_color: '#8b6e63',
        prompt: 'What would you love to have or experience this month?',
        is_custom: false,
        position: 5,
    },
];

type Pt = [number, number];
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

const WORLD = 3, CAM_Z = 12.9, FOV = 28, BLOB_SWELL = 1.18;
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
        const goal = (active ? 1.07 : hover ? 1.04 : 1) * (dragging ? .12 : 1);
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

type GhostSpec = { seed: number; px: number; label: string };

type BoardProps = {
    notes: Note[];
    selected: string[];
    dragId: string | null;
    didDrag: { current: boolean };
    showHint: boolean;
    onGhost: (spec: GhostSpec | null) => void;
    onPick: (id: string) => void;
    onDown: (event: ReactPointerEvent<HTMLDivElement>, id: string) => void;
    onMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

function ThoughtsBoard({ notes, selected, dragId, didDrag, showHint, onGhost, onPick, onDown, onMove, onUp }: BoardProps) {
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

    useEffect(() => {
        const note = dragId ? noteById.get(dragId) : undefined;
        const slot = dragId ? slotIds.indexOf(dragId) : -1;
        const blob = slot >= 0 ? blobs[slot] : undefined;
        if (!note || !blob || !wrap.current) { onGhost(null); return; }
        const radius = Math.max(.35, blob.r * WORLD * BLOB_SWELL);
        const halfAtFront = Math.tan((FOV / 2) * Math.PI / 180) * (CAM_Z - radius * .82);
        onGhost({ seed: slot * 1.9, px: Math.max(72, radius / halfAtFront * wrap.current.clientWidth * 1.08), label: note.body.length > 40 ? `${note.body.slice(0, 40)}…` : note.body });
    }, [dragId]); // eslint-disable-line react-hooks/exhaustive-deps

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
                return <div key={id} dir="auto" className="absolute text-center font-bold leading-tight [overflow-wrap:anywhere]" style={{ left: `${left}%`, top: `${top}%`, width: `${blob.r * 66}%`, transform: 'translate(-50%,-50%)', fontSize: `${font}cqw`, color: active ? '#fff' : '#5a3040', opacity: dragId === id ? 0 : 1, textShadow: active ? '0 1px 2px rgba(120,20,60,.5)' : '0 1px 1px rgba(255,255,255,.55)', transition: 'color .2s, left .5s, top .5s' }}>
                    <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {active && <Check className="mx-auto mb-0.5" style={{ width: `${font * 1.1}cqw`, height: `${font * 1.1}cqw` }} />}{body}
                    </span>
                </div>;
            })}
        </div>
        {showHint && <HintFinger />}
    </div>;
}

type ZoneInfo = (typeof ZONES)[number];

const ZONE_LOOK: Record<ActionType, { base: string; over: string; Icon: typeof Flame }> = {
    task: { base: '#f4866a', over: '#ffb39c', Icon: Flame },
    date: { base: '#6ea6ea', over: '#a6cbf6', Icon: CalendarDays },
    goal: { base: '#b48ae4', over: '#d3bbf4', Icon: Sparkles },
    keep: { base: '#f0b348', over: '#f8d68c', Icon: Archive },
    delete: { base: '#58c79c', over: '#93e2c3', Icon: Trash2 },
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

// Finds day-todo-bg.png anywhere under src, so no import path is needed.
const CONFIRM_BG_FILES = import.meta.glob('/src/**/day-todo-bg.png', { eager: true }) as Record<string, string | { default: string }>;
const CONFIRM_BG_FILE = Object.values(CONFIRM_BG_FILES)[0];
const CONFIRM_BG: string | undefined = typeof CONFIRM_BG_FILE === 'string' ? CONFIRM_BG_FILE : CONFIRM_BG_FILE?.default;

const dialogHint: Record<ActionType, string> = {
    task: 'Add this to your to-do list for the day you choose.',
    date: 'Add this to your calendar.',
    goal: 'Add this to your goals for the month you choose.',
    keep: 'Move this to your memory bank.',
    delete: 'This thought will be deleted.',
};

function BrainDumpCard({ open, setOpen, text, setText, notes, onFinish, onChanged, day, paperClass, labelClass, handClass, cardStyle, modalBg, questionImg, writeBg, arrowImg }: Props) {
    const [stage, setStage] = useState<'write' | 'mind'>('write');
    const [selected, setSelected] = useState<string[]>([]);
    const [dragId, setDragId] = useState<string | null>(null);
    const [overZone, setOverZone] = useState<ActionType | null>(null);
    const [pending, setPending] = useState<ActionType | null>(null);
    const [targetDate, setTargetDate] = useState(day);
    const [targetMonth, setTargetMonth] = useState(day.slice(0, 7));
    const [categoryId, setCategoryId] = useState('');
    const [categories, setCategories] = useState<Category[]>([]);
    const [loadingCategories, setLoadingCategories] = useState(false);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [writeSaved, setWriteSaved] = useState(false);
    const [hidden, setHidden] = useState<string[]>([]);
    const [dragged, setDragged] = useState(false);
    const [ghost, setGhost] = useState<GhostSpec | null>(null);
    const [pulse, setPulse] = useState<{ id: ActionType; key: number } | null>(null);
    useEffect(() => { if (dragId) setDragged(true); }, [dragId]);
    useEffect(() => { if (open && stage === 'mind') setDragged(false); }, [open, stage]);

    const looseNotes = useMemo(() => notes.filter((note) => note.status === 'note' && !hidden.includes(note.id)), [notes, hidden]);
    const activeNotes = looseNotes.filter((note) => selected.includes(note.id));
    const showHint = !dragged && !pending && selected.length === 0;

    useEffect(() => {
        if (pending === 'goal') void loadMonthCategories(targetMonth);
        if (pending === 'task') void loadMonthCategories(targetDate.slice(0, 7));
    }, [pending, targetMonth, targetDate]);

    const close = () => {
        setOpen(false); setStage('write'); setSelected([]); setDragId(null); setPending(null); setMessage('');
    };

    const finishWriting = async () => {
        if (!text.trim()) return;
        setWriteSaved(false);
        await onFinish();
        setOpen(true);
        setStage('write');
        setWriteSaved(true);
        window.setTimeout(() => setWriteSaved(false), 1800);
    };

    const chooseNode = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

    const startAction = (action: ActionType, ids: string[]) => {
        if (!ids.length) { setMessage('Choose a thought first.'); return; }
        setDragId(null); setSelected(ids); setPending(action); setPulse({ id: action, key: Date.now() }); setMessage(''); setCategoryId('');
    };

    async function loadMonthCategories(month: string) {
        setLoadingCategories(true); setMessage(''); setCategoryId('');
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { setMessage('Please sign in again.'); setLoadingCategories(false); return; }
        const planMonth = `${month}-01`;
        let { data: plan, error: planError } = await supabase.from('monthly_plans').select('id').eq('user_id', user.id).eq('plan_month', planMonth).maybeSingle();
        if (!plan && !planError) {
            const created = await supabase.from('monthly_plans').upsert({ user_id: user.id, plan_month: planMonth, updated_at: new Date().toISOString() }, { onConflict: 'user_id,plan_month' }).select('id').single();
            plan = created.data; planError = created.error;
        }
        if (planError || !plan) { setMessage(planError?.message ?? 'Could not open that month.'); setLoadingCategories(false); return; }
        let result = await supabase.from('monthly_categories').select('id,name').eq('monthly_plan_id', plan.id).order('position');
        if (!result.error && (!result.data || result.data.length === 0)) {
            result = await supabase.from('monthly_categories').insert(DEFAULT_CATEGORIES.map((category) => ({ monthly_plan_id: plan!.id, user_id: user.id, ...category }))).select('id,name').order('position');
        }
        if (result.error) setMessage(result.error.message);
        setCategories((result.data ?? []) as Category[]);
        setLoadingCategories(false);
    }

    async function resolveThoughts() {
        const items = looseNotes.filter((note) => selected.includes(note.id));
        if (!pending || !items.length) return;
        if ((pending === 'task' || pending === 'goal') && !categoryId) { setMessage('Choose a category first.'); return; }
        setSaving(true); setMessage('');
        for (const item of items) {
            let error: { message: string } | null = null;
            if (pending === 'delete') {
                const res = await supabase.rpc('delete_brain_dump_item', { target_item: item.id }); error = res.error;
            } else if (pending === 'keep') {
                const res = await supabase.rpc('keep_brain_dump_item', { target_item: item.id }); error = res.error;
            } else {
                const res = await supabase.rpc('convert_brain_dump', {
                    target_item: item.id,
                    target_type: pending,
                    target_date: pending === 'goal' ? `${targetMonth}-01` : targetDate,
                    target_category: pending === 'task' || pending === 'goal' ? categoryId : null,
                    target_priority: 'medium',
                });
                error = res.error;
            }
            if (error) { setMessage(error.message); setSaving(false); return; }
        }
        setHidden((current) => [...current, ...items.map((item) => item.id)]);
        setSelected([]);
        setPulse({ id: pending, key: Date.now() });
        setPending(null);
        setSaving(false);
        setStage('mind');
        setOpen(true);
    }

    const pendingTitle = pending === 'task' ? 'Turn into a task' : pending === 'date' ? 'Add to calendar' : pending === 'goal' ? 'Grow into a monthly goal' : pending === 'keep' ? 'Move to Memory Bank' : 'Delete these thoughts';

    // ---- dragging a thought onto one of the circles (same feel as re-ordering the to-do list) ----
    const modalRef = useRef<HTMLElement>(null);
    const zoneRefs = useRef(new Map<ActionType, HTMLElement>());
    const ghostRef = useRef<HTMLDivElement>(null);
    const press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
    const drag = useRef({ id: '', ids: [] as string[], y: 0 });
    const didDrag = useRef(false);
    const clearPress = () => { if (press.current) window.clearTimeout(press.current.timer); press.current = null; };
    const zoneAt = (x: number, y: number): ActionType | null => {
        for (const [id, el] of zoneRefs.current) { const r = el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return id; }
        return null;
    };
    const placeGhost = (x: number, y: number) => { if (ghostRef.current) ghostRef.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%)`; };
    const beginDrag = (el: HTMLElement, pointerId: number, id: string, x: number, y: number) => {
        const ids = selected.includes(id) && selected.length ? selected : [id];
        drag.current = { id, ids, y }; didDrag.current = true;
        try { el.setPointerCapture(pointerId); } catch { /* pointer already gone */ }
        setDragId(id); navigator.vibrate?.(12);
        requestAnimationFrame(() => placeGhost(x, y));
    };
    const noteDown = (event: ReactPointerEvent<HTMLDivElement>, id: string) => {
        didDrag.current = false; clearPress();
        const el = event.currentTarget, pointerId = event.pointerId, x = event.clientX, y = event.clientY;
        if (event.pointerType === 'mouse') { if (event.button !== 0) return; press.current = { id, x, y, timer: 0 }; }
        else press.current = { id, x, y, timer: window.setTimeout(() => { press.current = null; beginDrag(el, pointerId, id, x, y); }, 220) };
    };
    const noteMove = (event: ReactPointerEvent<HTMLDivElement>) => {
        if (dragId) {
            drag.current.y = event.clientY; placeGhost(event.clientX, event.clientY);
            const zone = zoneAt(event.clientX, event.clientY); if (zone !== overZone) setOverZone(zone);
            return;
        }
        const pr = press.current; if (!pr) return;
        const dist = Math.hypot(event.clientX - pr.x, event.clientY - pr.y);
        if (event.pointerType === 'mouse') { if (dist > 4) { clearPress(); beginDrag(event.currentTarget, event.pointerId, pr.id, event.clientX, event.clientY); } }
        else if (dist > 8) clearPress();
    };
    const noteUp = (event: ReactPointerEvent<HTMLDivElement>) => {
        clearPress();
        if (!dragId) return;
        const zone = zoneAt(event.clientX, event.clientY), ids = drag.current.ids;
        setDragId(null); setOverZone(null);
        if (zone) startAction(zone, ids);
    };
    useEffect(() => {
        if (!dragId) return;
        const stop = (event: TouchEvent) => event.preventDefault();
        document.addEventListener('touchmove', stop, { passive: false });
        let raf = 0;
        const tick = () => { // the board scrolls by itself near the top / bottom edge, like the to-do list
            const sc = modalRef.current;
            if (sc) { const r = sc.getBoundingClientRect(), y = drag.current.y, edge = 80; const speed = y < r.top + edge ? -Math.min(16, (r.top + edge - y) / 5) : y > r.bottom - edge ? Math.min(16, (y - (r.bottom - edge)) / 5) : 0; if (speed) sc.scrollTop += speed; }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => { document.removeEventListener('touchmove', stop); cancelAnimationFrame(raf); };
    }, [dragId]);

    const bgStyle: CSSProperties = modalBg ? { backgroundImage: `linear-gradient(rgba(240,170,196,.55), rgba(236,150,182,.4)), url(${modalBg})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {};
    const whitePill = 'flex items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-[#6b2c46] shadow-[0_8px_20px_rgba(60,25,40,.3)] transition hover:-translate-y-0.5 hover:bg-[#fff3f6] disabled:opacity-50';
    const dragNote = looseNotes.find((note) => note.id === dragId);

    return <>
        <section className={`${paperClass} flex flex-col items-center text-center lg:col-span-5`} style={cardStyle}>
            <Brain className="size-7 text-[#c96f91]" />
            <h2 className={`${handClass} mt-1 text-3xl`}>Overthinking??</h2>
            <p className="mt-1 max-w-sm text-sm font-medium leading-6 text-[#7a4a5c] [text-wrap:balance]">Write what's on your mind, then turn it into a note, task, goal or date.</p>
            <div className="mt-5 flex w-full flex-wrap justify-center gap-3">
                <button type="button" onClick={() => { setOpen(true); setStage('write'); }} className={`h-11 ${whitePill}`}>+ Add thoughts</button>
                <button type="button" onClick={() => { setOpen(true); setStage('mind'); }} className={`h-11 ${whitePill}`}>View saved thoughts ({looseNotes.length})</button>
            </div>
        </section>

        {open && createPortal(<div className="fixed inset-0 z-[300] grid place-items-center overflow-hidden bg-[#3a222c]/70 p-3 backdrop-blur-sm" onPointerDown={(event) => { if (event.target === event.currentTarget) close(); }} style={{ ['--wk-heading-font' as string]: "'Chewy', 'Segoe Script', cursive", fontFamily: "'Roboto', system-ui, sans-serif" }}>
            <style>{`@keyframes bdFinger { 0% { opacity: 0; transform: translate(-36%,-18%) scale(1.1) } 12% { opacity: 1; transform: translate(-36%,-18%) scale(1) } 22%,34% { opacity: 1; transform: translate(-36%,-18%) scale(.86) } 72% { opacity: 1; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(.86) } 84% { opacity: 1; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(1) } 94%,100% { opacity: 0; transform: translate(calc(-36% + var(--dx)), calc(-18% + var(--dy))) scale(1) } } @keyframes bdRipple { 0%,18% { opacity: 0; transform: translate(-50%,-50%) scale(.3) } 24% { opacity: .9; transform: translate(-50%,-50%) scale(.6) } 42%,100% { opacity: 0; transform: translate(-50%,-50%) scale(1.7) } } @keyframes bdHintPulse { 0%,100% { transform: translateX(-50%) scale(1) } 50% { transform: translateX(-50%) scale(1.04) } } @keyframes bdOrbPop { 0% { transform: scale(1) } 35% { transform: scale(1.35) } 70% { transform: scale(.94) } 100% { transform: scale(1) } } @keyframes bdDialogIn { from { opacity: 0; transform: scale(.9) translateY(12px) } to { opacity: 1; transform: none } } @keyframes bdNudge { 0%,100% { transform: translate(0,0) } 45% { transform: translate(2.2cqw,-.9cqw) } 60% { transform: translate(2.2cqw,-.9cqw) } } @keyframes bdShine { 0% { background-position: 130% 0 } 60%,100% { background-position: -30% 0 } } @keyframes bdFloat { 0%,100% { transform: translateY(0) rotate(-3deg) } 50% { transform: translateY(-6px) rotate(3deg) } } @keyframes bdGo { 0%,100% { transform: translateX(0) } 50% { transform: translateX(10px) } } @keyframes bdArrow { 0%,100% { transform: translateY(-4px); opacity: .45 } 50% { transform: translateY(6px); opacity: 1 } }`}</style>
            {stage === 'write' ? <div className="relative w-[min(96vw,92dvh,920px)] -translate-x-[3vw] sm:translate-x-0 [container-type:inline-size]" style={{ aspectRatio: '1 / 1' }} onPointerDown={(event) => event.stopPropagation()}>
                <img src={writeBg} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full select-none" />
                <h2 className="absolute m-0 flex items-center justify-center whitespace-nowrap text-center font-normal" style={{ left: '37.5%', top: '17.6%', width: '51.5%', height: '9.2%', fontFamily: 'var(--wk-heading-font)', fontSize: '3.7cqw', lineHeight: 1, color: '#bd5570', textShadow: '0 .06em 0 rgba(255,255,255,.85), 0 .14em .2em rgba(190,85,112,.28)' }}>A Space for Your Thoughts</h2>
                <p className="absolute m-0 flex items-center justify-center rounded-full border-2 border-white/80 text-center [text-wrap:balance]" style={{ left: '43.2%', top: '26.4%', width: '42.2%', height: '7.6%', padding: '0 5.5cqw 0 2cqw', background: 'linear-gradient(180deg,#fff0f4,#fbdbe5)', boxShadow: '0 0 0 3px rgba(255,200,218,.55), 0 6px 14px rgba(190,85,112,.25)', fontFamily: 'var(--wk-heading-font)', fontSize: '1.9cqw', lineHeight: 1.25, color: '#a8405f' }}>Write down your ideas, thoughts, and feelings. Let your mind breathe<span className="absolute" style={{ right: '2.4cqw', top: '50%', transform: 'translateY(-50%)', fontSize: '2.4cqw', color: '#ee7fa3' }}>♥</span></p>
                <textarea autoFocus value={text} onChange={(event) => { setText(event.target.value); setWriteSaved(false); }} placeholder={'Call the doctor\nFinish the design\nA new project idea\nBuy a notebook'} className="absolute resize-none bg-transparent text-[#2e1822] outline-none placeholder:text-[#9a8a92]" style={{ left: '20%', top: '46.4%', width: '60.6%', height: '22.2%', padding: '1.4cqw 2cqw', fontSize: '2.6cqw', lineHeight: 1.75, transform: 'rotate(.9deg)', transformOrigin: 'center' }} />
                {writeSaved && <p className="absolute left-[20%] top-[40%] w-[60%] text-center font-bold text-[#4f7a5c]" style={{ fontSize: '2.6cqw' }}>Saved ✓ You can keep writing.</p>}
                <button disabled={!text.trim()} onClick={() => void finishWriting()} aria-label="Save thought" className={`absolute rounded-full transition hover:shadow-[0_0_0_3px_rgba(255,255,255,.7),0_0_22px_rgba(255,255,255,.8)] ${text.trim() ? '' : 'bg-white/35'}`} style={{ left: '18.8%', top: '70.2%', width: '62.2%', height: '6.9%', transform: 'rotate(.5deg)' }} />
                <button type="button" aria-label="See your thoughts" onClick={async () => { if (text.trim()) await onFinish(); setStage('mind'); }} className="absolute cursor-pointer" style={{ left: '51.04%', top: '75.36%', width: '48.96%', height: '22.33%' }}>
                    {arrowImg && <img src={arrowImg} alt="" draggable={false} className="size-full select-none" style={{ animation: 'bdNudge 1.25s cubic-bezier(.45,0,.25,1) infinite' }} />}
                </button>
            </div> : <section ref={modalRef} onPointerDown={(event) => event.stopPropagation()} className="relative flex max-h-full w-fit max-w-full flex-col items-center gap-2 overflow-hidden text-white sm:gap-3">
                <button onClick={close} aria-label="Close" className="fixed right-4 top-4 z-10 grid size-9 shrink-0 place-items-center rounded-full bg-white/80 text-[#68424d] shadow-[0_4px_12px_rgba(58,34,44,.25)] transition hover:bg-white"><X className="size-4" /></button>
                <div className="flex w-full items-center gap-3 self-start sm:gap-4">
                    {questionImg && <img src={questionImg} alt="" className="size-14 shrink-0 object-contain sm:size-[4.5rem]" style={{ animation: 'bdFloat 3.2s ease-in-out infinite', filter: 'drop-shadow(0 6px 8px rgba(80,38,52,.3))' }} />}
                    <div className="min-w-0">
                        <div className="inline-block px-1"><h2 className={`${handClass} text-[1.6rem] sm:text-[2.2rem]`}>Your thoughts</h2></div>
                        <p className="mt-0.5 block text-[11px] font-semibold sm:text-xs" style={{ color: 'rgba(255,255,255,.9)' }}>Tap a thought, or hold and drag it to a circle</p>
                    </div>
                </div>
                {message && <p className="absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-2xl bg-white/90 px-4 py-2 text-center text-sm font-semibold text-[#9d2d39]">{message}</p>}

                <div className="flex min-h-0 flex-col items-center justify-center gap-2 lg:flex-row lg:gap-8">
                    {looseNotes.length ? <ThoughtsBoard notes={looseNotes} selected={selected} dragId={dragId} didDrag={didDrag} showHint={showHint} onGhost={setGhost} onPick={chooseNode} onDown={noteDown} onMove={noteMove} onUp={noteUp} /> : <div className="grid min-h-40 place-items-center"><div className="text-center"><Sparkles className="mx-auto size-8 text-[#ffc2d6]" /><p className={`${handClass} mt-2 text-2xl`}>Your board is clear</p><button type="button" onClick={() => setStage('write')} className={`mx-auto mt-4 h-11 ${whitePill}`}>Write a thought</button></div></div>}

                    <div className="flex flex-wrap justify-center gap-2 sm:gap-3 lg:flex-col lg:flex-nowrap">{ZONES.map((zone) => <ZoneOrb key={zone.id} zone={zone} over={overZone === zone.id} pulseKey={pulse?.id === zone.id ? pulse.key : 0} setRef={(el) => { if (el) zoneRefs.current.set(zone.id, el); else zoneRefs.current.delete(zone.id); }} onClick={() => startAction(zone.id, selected)} />)}</div>
                </div>

                <div className="flex h-10 items-center justify-center">
                    {selected.length > 0 && <div className="flex w-fit items-center gap-2 rounded-full bg-white/85 px-4 py-2 text-xs font-bold text-[#713047] shadow-sm"><Check className="size-4" />{selected.length} selected</div>}
                </div>
            </section>}

            {dragId && dragNote && <div ref={ghostRef} className="pointer-events-none fixed left-0 top-0 z-[400]">{ghost && <DragBlob spec={ghost} extra={drag.current.ids.length - 1} />}</div>}

            {pending && (() => {
                const sectionLabel = 'mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#8a3a58] [text-shadow:0_1px_0_rgba(255,255,255,.85)]';
                const input = 'h-12 w-full rounded-2xl border-2 border-white bg-white/95 px-4 text-sm font-semibold text-[#4a2335] shadow-[0_4px_12px_rgba(150,60,95,.18)] outline-none transition focus:border-[#f08ab3] focus:ring-4 focus:ring-[#f08ab3]/25';
                const sheetBg: CSSProperties = CONFIRM_BG ? { backgroundImage: `url(${CONFIRM_BG})`, backgroundSize: 'cover', backgroundPosition: 'center' } : bgStyle;
                return <div className="fixed inset-0 z-[320] grid place-items-center overflow-y-auto bg-[#3a222c]/60 p-4 backdrop-blur-sm" onPointerDown={(event) => { if (event.target === event.currentTarget && !saving) { setPending(null); setMessage(''); } }}>
                    <section onPointerDown={(event) => event.stopPropagation()} className="relative w-full max-w-md overflow-hidden rounded-[32px] border-[3px] border-white/90 bg-[#f7c9da] p-5 text-[#4a2335] shadow-[0_26px_70px_rgba(40,15,30,.5)] sm:p-6" style={{ ...sheetBg, animation: 'bdDialogIn .35s cubic-bezier(.2,.9,.3,1.2)' }}>
                        <div className="flex flex-col items-start">
                            <h3 className={`${handClass} text-[2.5rem] leading-tight sm:text-[3rem]`}>{pendingTitle}</h3>
                            <p className="mt-1 text-sm font-semibold text-[#7a3350] [text-shadow:0_1px_0_rgba(255,255,255,.85)]">{dialogHint[pending]}</p>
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
        </div>, document.body)}
    </>;
}

export { BrainDumpCard };
export default BrainDumpCard;

