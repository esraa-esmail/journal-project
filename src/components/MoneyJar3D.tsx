import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Float, Lightformer } from '@react-three/drei';
import * as THREE from 'three';

const money = (value: number, currency: string) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (p: number) => p * p * (3 - 2 * p);

/* ------------------------------------------------------------------ */
/* Dimensions (scene units). The jar is ~2.6 wide and ~3.5 tall.        */
/* ------------------------------------------------------------------ */
const MAX_COINS = 112; // a full jar: 16 layers of 7 coins, up to the shoulder of the jar
const PER_LAYER = 7;
const LAYER_DY = 0.165;
const COIN_R = 0.38;
const COIN_H = 0.085;
const FLOOR_Y = -1.58 + COIN_H / 2; // top of the jar floor, where the first coin rests
const MOUTH_Y = 1.84; // top of the jar neck
const LID_Y = 1.82;
const FALL_SECONDS = 0.85;
const TAKE_SECONDS = 0.8;

// side profile of the jar (radius, height) that is spun around the Y axis
const JAR_PROFILE: Array<[number, number]> = [
    [0, -1.66], [0.55, -1.66], [0.9, -1.62], [1.12, -1.52], [1.24, -1.34], [1.29, -1.1], [1.3, -0.6], [1.3, 0.5],
    [1.28, 0.9], [1.2, 1.18], [1.06, 1.36], [0.97, 1.48], [0.95, 1.65], [0.99, 1.72], [1.0, 1.82], [0.94, 1.84],
];
const LID_PROFILE: Array<[number, number]> = [[0, 0], [0.98, 0], [1.08, 0.02], [1.1, 0.1], [1.08, 0.22], [1.0, 0.27], [0, 0.28]];

// pink-purple at the bottom, pink in the middle, teal at the top, like the 2D picture
const GLASS_STOPS = ['#a070de', '#ee8fd2', '#8fb4ee', '#6fd6e0'].map(c => new THREE.Color(c));
function glassColor(y: number, target: THREE.Color) {
    const t = clamp01((y + 1.7) / 3.55) * (GLASS_STOPS.length - 1);
    const i = Math.min(Math.floor(t), GLASS_STOPS.length - 2);
    return target.lerpColors(GLASS_STOPS[i], GLASS_STOPS[i + 1], t - i);
}

/* ------------------------------------------------------------------ */
/* The pile: coin number N is always in the same place, so adding       */
/* money only adds coins on top.                                        */
/* ------------------------------------------------------------------ */
type CoinRest = { x: number; y: number; z: number; rx: number; ry: number; rz: number; spin: number; sway: number };
const COINS: CoinRest[] = (() => {
    let seed = 11;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    // how far from the middle a coin may lie at this height, so it stays inside the glass (the jar narrows near the top)
    const limitR = (y: number) => (y < 0.4 ? 0.82 : Math.max(0.5, 0.82 - (y - 0.4) * 0.5));
    return Array.from({ length: MAX_COINS + 1 }, (_, i) => { // +1 spare coin for small changes
        const layer = Math.floor(i / PER_LAYER);
        const k = i % PER_LAYER;
        const baseY = FLOOR_Y + layer * LAYER_DY;
        const angle = (k / PER_LAYER) * Math.PI * 2 + layer * 0.9 + (rnd() - 0.5) * 0.7;
        const r = limitR(baseY) * (0.15 + 0.85 * Math.sqrt(rnd()));
        const tilt = layer > 0 && rnd() < 0.35 ? 0.7 : 0.35;
        return {
            x: Math.cos(angle) * r,
            z: Math.sin(angle) * r,
            y: baseY + (1 - r / 0.85) * 0.04 + rnd() * 0.03,
            rx: (rnd() - 0.5) * 2 * tilt,
            rz: (rnd() - 0.5) * 2 * tilt,
            ry: rnd() * Math.PI * 2,
            spin: (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 4),
            sway: (rnd() - 0.5) * 0.7,
        };
    });
})();

/* shared coin parts */
const COIN_BODY = new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_H, 48);
const COIN_RING = new THREE.TorusGeometry(COIN_R * 0.8, 0.014, 8, 48);
const COIN_MAT = new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 0.95, roughness: 0.28 });
const RING_MAT = new THREE.MeshStandardMaterial({ color: '#ffe28a', metalness: 0.9, roughness: 0.2 });

type Motion = { kind: 'fill' | 'spend'; from: number; to: number; id: number; ghost?: boolean };

/* ------------------------------------------------------------------ */
/* One coin: rests in the pile, falls in through the mouth, or rises out */
/* ------------------------------------------------------------------ */
function Coin({ rest, mode, delay, motionId, ghost = false }: { rest: CoinRest; mode: 'rest' | 'in' | 'out'; delay: number; motionId: number; ghost?: boolean }) {
    const group = useRef<THREE.Group>(null);
    const start = useRef<number | null>(null);
    useEffect(() => { start.current = null; }, [mode, motionId]);

    useFrame(({ clock }) => {
        const g = group.current;
        if (!g) return;
        let x = rest.x, y = rest.y, z = rest.z, scale = 1, visible = true;
        let rx = rest.rx, ry = rest.ry, rz = rest.rz;

        if (mode !== 'rest') {
            if (start.current === null) start.current = clock.elapsedTime + delay;
            const t = clock.elapsedTime - start.current;
            if (mode === 'in') {
                if (t < 0) visible = false;
                else {
                    const p = clamp01(t / FALL_SECONDS);
                    const gravity = p * p;
                    y = THREE.MathUtils.lerp(MOUTH_Y + 1.7, rest.y, gravity);
                    x = THREE.MathUtils.lerp(rest.sway, rest.x, p);
                    z = THREE.MathUtils.lerp(0, rest.z, p);
                    rx += (1 - gravity) * rest.spin;
                    ry += (1 - gravity) * rest.spin * 0.5;
                    if (t > FALL_SECONDS) { const b = t - FALL_SECONDS; y += Math.abs(Math.sin(b * 16)) * 0.07 * Math.exp(-b * 7); }
                }
            } else if (t > 0) {
                const p = clamp01(t / TAKE_SECONDS);
                const e = 1 - (1 - p) * (1 - p);
                y = THREE.MathUtils.lerp(rest.y, MOUTH_Y + 1.8, e);
                x = THREE.MathUtils.lerp(rest.x, 0.25, e);
                z = THREE.MathUtils.lerp(rest.z, 0, e);
                ry += p * 6;
                scale = 1 - smooth(clamp01((p - 0.6) / 0.4));
                visible = p < 1;
            } else if (ghost) {
                visible = false;
            }
        }
        g.visible = visible;
        g.position.set(x, y, z);
        g.rotation.set(rx, ry, rz);
        g.scale.setScalar(scale);
    });

    return (
        <group ref={group} position={[rest.x, rest.y, rest.z]}>
            <mesh geometry={COIN_BODY} material={COIN_MAT} dispose={null} />
            <mesh geometry={COIN_RING} material={RING_MAT} position={[0, COIN_H / 2 + 0.003, 0]} rotation={[Math.PI / 2, 0, 0]} dispose={null} />
            <mesh geometry={COIN_RING} material={RING_MAT} position={[0, -COIN_H / 2 - 0.003, 0]} rotation={[Math.PI / 2, 0, 0]} dispose={null} />
        </group>
    );
}

/* ------------------------------------------------------------------ */
/* The whole scene                                                       */
/* ------------------------------------------------------------------ */
function JarScene({ shown, motion, lidOpen, stagger }: { shown: number; motion: Motion | null; lidOpen: boolean; stagger: number }) {
    const tilt = useRef<THREE.Group>(null);
    const lid = useRef<THREE.Group>(null);
    const open = useRef(0);

    const bodyGeometry = useMemo(() => {
        const geometry = new THREE.LatheGeometry(JAR_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 72);
        const position = geometry.getAttribute('position');
        const colors = new Float32Array(position.count * 3);
        const tmp = new THREE.Color();
        for (let i = 0; i < position.count; i++) { glassColor(position.getY(i), tmp); colors.set([tmp.r, tmp.g, tmp.b], i * 3); }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return geometry;
    }, []);
    const lidGeometry = useMemo(() => new THREE.LatheGeometry(LID_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 64), []);
    useEffect(() => () => { bodyGeometry.dispose(); lidGeometry.dispose(); }, [bodyGeometry, lidGeometry]);

    useFrame(({ pointer }, delta) => {
        if (tilt.current) {
            tilt.current.rotation.y = THREE.MathUtils.damp(tilt.current.rotation.y, pointer.x * 0.55, 3, delta);
            tilt.current.rotation.x = THREE.MathUtils.damp(tilt.current.rotation.x, -pointer.y * 0.12, 3, delta);
        }
        open.current = THREE.MathUtils.damp(open.current, lidOpen ? 1 : 0, 6, delta);
        if (lid.current) {
            const e = open.current;
            lid.current.position.set(e * 0.8, LID_Y + e * 1.1, 0);
            lid.current.rotation.z = -e * 0.5;
        }
    });

    return (
        <>
            <ambientLight intensity={0.55} />
            <directionalLight position={[3, 5, 4]} intensity={1.7} color="#fff4ea" />
            <Environment resolution={256}>
                <mesh scale={30}><sphereGeometry args={[1, 16, 16]} /><meshBasicMaterial color="#d9b8d8" side={THREE.BackSide} /></mesh>
                <Lightformer form="rect" intensity={3.5} color="#ffffff" position={[-4, 1, 3]} rotation={[0, Math.PI / 3, 0]} scale={[1.2, 6, 1]} />
                <Lightformer form="rect" intensity={2.2} color="#ffd6ea" position={[4, 2, 2]} rotation={[0, -Math.PI / 3, 0]} scale={[1, 5, 1]} />
                <Lightformer form="rect" intensity={2} color="#ffffff" position={[0, 6, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[6, 3, 1]} />
            </Environment>

            <group position={[0, -0.65, 0]}>
                <ContactShadows position={[0, -1.72, 0]} opacity={0.35} scale={6} blur={2.6} far={2.5} resolution={256} color="#46222b" />
                <Float speed={1.4} rotationIntensity={0.12} floatIntensity={0.3} floatingRange={[-0.05, 0.05]}>
                    <group ref={tilt}>
                        {/* coins first (opaque), glass after (transparent) so the coins show through */}
                        {COINS.slice(0, shown).map((rest, index) => {
                            const arriving = motion?.kind === 'fill' && index >= motion.from && index < motion.to;
                            const leaving = motion?.kind === 'spend' && index >= motion.to && index < motion.from;
                            const order = arriving ? index - motion!.from : leaving ? motion!.from - 1 - index : 0;
                            return <Coin key={index} rest={rest} mode={arriving ? 'in' : leaving ? 'out' : 'rest'} delay={0.45 + (order * stagger) / 1000} motionId={motion?.id ?? 0} ghost={leaving && !!motion?.ghost} />;
                        })}

                        <mesh geometry={bodyGeometry} renderOrder={2}>
                            <meshPhysicalMaterial vertexColors transparent opacity={0.46} side={THREE.DoubleSide} depthWrite={false} roughness={0.05} metalness={0} clearcoat={1} clearcoatRoughness={0.04} envMapIntensity={1} />
                        </mesh>
                        <mesh position={[0, 1.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
                            <torusGeometry args={[0.99, 0.035, 12, 64]} />
                            <meshStandardMaterial color="#6b4ba6" metalness={0.3} roughness={0.4} />
                        </mesh>

                        <group ref={lid} position={[0, LID_Y, 0]}>
                            <mesh geometry={lidGeometry}>
                                <meshPhysicalMaterial color="#f6b3d0" roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} />
                            </mesh>
                        </group>
                    </group>
                </Float>
            </group>
        </>
    );
}

/**
 * 3D money jar (same props as the 2D MoneyJar, so it can replace it).
 * money in  -> the lid lifts, coins fall in one after another, the lid closes
 * money out -> the lid lifts, coins rise out one by one, the lid closes
 * `size` is the width of the 3D picture in pixels (it is as tall as 1.2 x its width).
 * Moving the mouse over it turns the jar a little.
 * `showLabel={false}` hides the "remaining" label under the jar (for screens that already show that number).
 */
export function MoneyJar3D({ remaining, available, currency, loading = false, size = 200, compact = false, dropOnLoad = false, showLabel = true }: { remaining: number; available: number; currency: string; loading?: boolean; size?: number; compact?: boolean; dropOnLoad?: boolean; showLabel?: boolean }) {
    const [motion, setMotion] = useState<Motion | null>(null);
    const [lidOpen, setLidOpen] = useState(false);
    const timers = useRef<number[]>([]);
    const previous = useRef<{ remaining: number; coins: number } | null>(null);
    const counter = useRef(0);

    const isOverBudget = remaining < 0;
    const fillPercent = available > 0 ? Math.min(Math.max((Math.max(remaining, 0) / available) * 100, 0), 100) : 0;
    const coinCount = available > 0 && fillPercent > 0 ? Math.max(3, Math.round((fillPercent / 100) * MAX_COINS)) : 0;

    const play = useCallback((kind: 'fill' | 'spend', from: number, to: number) => {
        timers.current.forEach(timer => window.clearTimeout(timer));
        // The coin count is a percentage of what is left (1 coin ~ 1% of the month), so a small change keeps the same
        // count. Then one coin still falls in (money added) or flies out (money spent), so every change is visible.
        let ghost = false;
        if (from === to && to > 0) {
            if (kind === 'fill') from = to - 1;
            else { from = to + 1; ghost = true; }
        }
        const moving = Math.abs(to - from);
        const stagger = Math.max(12, Math.min(70, 1300 / Math.max(moving, 1)));
        const total = 450 + moving * stagger + 950;
        timers.current = [window.setTimeout(() => setLidOpen(false), total), window.setTimeout(() => setMotion(null), total + 650)];
        counter.current += 1;
        setMotion({ kind, from, to, id: counter.current, ghost });
        setLidOpen(true);
    }, []);
    useEffect(() => () => timers.current.forEach(timer => window.clearTimeout(timer)), []);

    useEffect(() => {
        if (loading) return;
        const last = previous.current;
        previous.current = { remaining, coins: coinCount };
        if (last && last.remaining !== remaining) play(remaining > last.remaining ? 'fill' : 'spend', last.coins, coinCount);
        else if (!last && dropOnLoad && coinCount > 0) play('fill', 0, coinCount);
    }, [loading, remaining, coinCount, dropOnLoad, play]);

    // while coins are being taken out they stay in the jar until they have left it
    const shown = motion?.kind === 'spend' ? Math.max(motion.from, coinCount) : coinCount;
    const moving = motion ? Math.abs(motion.to - motion.from) : 0;
    const stagger = Math.max(12, Math.min(70, 1300 / Math.max(moving, 1)));
    const labelTone = isOverBudget ? 'text-[#c2415e]' : 'text-[#63333d]';

    return (
        <>
            <style>{`
                .mj3{position:relative;margin:auto;width:min(${size}px,100%)}
                .mj3-stage{position:relative;width:100%;aspect-ratio:5/6}
                .mj3-empty{position:absolute;left:0;right:0;bottom:26%;text-align:center;color:#7c5f93;font:800 11px system-ui;letter-spacing:.08em;text-transform:uppercase;pointer-events:none}
                .mj3-label{display:flex;width:fit-content;min-width:120px;margin:0 auto;flex-direction:column;align-items:center;border-radius:14px;background:#fff8f3e8;padding:6px 12px;box-shadow:0 8px 20px rgba(70,34,43,.14)}
                .mj3-label b{font-size:15px}
                .mj3-label span{font-size:10px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#9b6171}
                .mj3-label-compact{min-width:0;padding:0;border-radius:0;background:none;box-shadow:none}
                .mj3-label-compact b{font-size:13px}.mj3-label-compact span{font-size:8px}
            `}</style>
            <div className="mj3" aria-label={`${Math.round(fillPercent)} percent of money remaining`}>
                <div className="mj3-stage">
                    <Canvas camera={{ position: [0, 1.2, 10], fov: 30 }} dpr={[1, 1.75]} gl={{ alpha: true, antialias: true }} style={{ background: 'transparent' }}>
                        <JarScene shown={shown} motion={motion} lidOpen={lidOpen} stagger={stagger} />
                    </Canvas>
                    {!loading && available === 0 && <span className="mj3-empty">Start your jar</span>}
                </div>
                {showLabel && <div className={`mj3-label ${compact ? 'mj3-label-compact' : ''}`}><b className={labelTone}>{money(Math.max(remaining, 0), currency)}</b><span className={isOverBudget ? 'text-[#c2415e]' : ''}>{isOverBudget ? `${money(Math.abs(remaining), currency)} over` : 'remaining'}</span></div>}
            </div>
        </>
    );
}
