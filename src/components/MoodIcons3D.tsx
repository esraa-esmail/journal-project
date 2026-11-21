import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

export type IconKind = 'sun' | 'leaf' | 'face' | 'cloud' | 'rain' | 'cherry' | 'bead';
type Slot = { x: number; y: number; s: number };

const MOOD_KINDS: IconKind[] = ['sun', 'leaf', 'face', 'cloud', 'rain'];

function Mat({ color, rough = .55 }: { color: string; rough?: number }) {
    return <meshStandardMaterial color={color} roughness={rough} metalness={0} />;
}

function Sun() {
    return <group>
        <mesh><sphereGeometry args={[.52, 28, 20]} /><Mat color="#ffc93c" /></mesh>
        {Array.from({ length: 8 }, (_, i) => {
            const a = i / 8 * Math.PI * 2;
            return <mesh key={i} position={[Math.cos(a) * .8, Math.sin(a) * .8, 0]} rotation={[0, 0, a - Math.PI / 2]}>
                <coneGeometry args={[.12, .3, 12]} /><Mat color="#ff9f2e" />
            </mesh>;
        })}
    </group>;
}

function Leaf() {
    const geometry = useMemo(() => {
        const shape = new THREE.Shape();
        shape.moveTo(0, -.8);
        shape.bezierCurveTo(.7, -.35, .62, .45, 0, .85);
        shape.bezierCurveTo(-.62, .45, -.7, -.35, 0, -.8);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: .14, bevelEnabled: true, bevelThickness: .08, bevelSize: .08, bevelSegments: 3, curveSegments: 18 });
        geo.center();
        return geo;
    }, []);
    return <group rotation={[0, 0, .5]}>
        <mesh geometry={geometry}><Mat color="#6fcf7a" rough={.6} /></mesh>
        <mesh position={[0, 0, .2]}><boxGeometry args={[.05, 1.35, .03]} /><Mat color="#3f9b52" /></mesh>
        <mesh position={[0, -.92, 0]}><cylinderGeometry args={[.05, .06, .3, 8]} /><Mat color="#3f9b52" /></mesh>
    </group>;
}

function Face() {
    return <group>
        <mesh><sphereGeometry args={[.78, 32, 24]} /><Mat color="#ffb8a2" rough={.5} /></mesh>
        <mesh position={[-.27, .14, .66]}><sphereGeometry args={[.09, 12, 10]} /><Mat color="#4a2335" /></mesh>
        <mesh position={[.27, .14, .66]}><sphereGeometry args={[.09, 12, 10]} /><Mat color="#4a2335" /></mesh>
        <mesh position={[0, -.06, .66]} rotation={[0, 0, Math.PI]}><torusGeometry args={[.25, .05, 10, 20, Math.PI]} /><Mat color="#4a2335" /></mesh>
        <mesh position={[-.5, -.1, .52]} scale={[1, .6, .5]}><sphereGeometry args={[.14, 12, 10]} /><Mat color="#ff7f9d" /></mesh>
        <mesh position={[.5, -.1, .52]} scale={[1, .6, .5]}><sphereGeometry args={[.14, 12, 10]} /><Mat color="#ff7f9d" /></mesh>
    </group>;
}

function CloudParts({ color }: { color: string }) {
    return <group>
        <mesh position={[-.48, -.08, 0]}><sphereGeometry args={[.4, 22, 16]} /><Mat color={color} rough={.7} /></mesh>
        <mesh position={[-.02, .16, 0]}><sphereGeometry args={[.52, 22, 16]} /><Mat color={color} rough={.7} /></mesh>
        <mesh position={[.5, -.06, 0]}><sphereGeometry args={[.38, 22, 16]} /><Mat color={color} rough={.7} /></mesh>
        <mesh position={[0, -.26, 0]} scale={[1.55, .5, .7]}><sphereGeometry args={[.6, 22, 14]} /><Mat color={color} rough={.7} /></mesh>
    </group>;
}

function Cloud() {
    return <CloudParts color="#efe9f7" />;
}

function Drop({ index }: { index: number }) {
    const g = useRef<THREE.Group>(null);
    useFrame((state) => {
        const m = g.current;
        if (!m) return;
        const p = (state.clock.elapsedTime * .9 + index * .34) % 1;
        m.position.y = -.3 - p * .85;
        m.scale.setScalar(p > .8 ? 1 - (p - .8) * 5 : 1);
    });
    return <group ref={g} position={[(index - 1) * .5, -.3, .1]}>
        <mesh><sphereGeometry args={[.11, 12, 10]} /><Mat color="#5fa2ff" rough={.3} /></mesh>
        <mesh position={[0, .15, 0]}><coneGeometry args={[.085, .2, 10]} /><Mat color="#5fa2ff" rough={.3} /></mesh>
    </group>;
}

function Rain() {
    return <group>
        <group position={[0, .35, 0]} scale={.85}><CloudParts color="#aeb2dc" /></group>
        {[0, 1, 2].map((i) => <Drop key={i} index={i} />)}
    </group>;
}

function Cherry() {
    const stems = useMemo(() => [
        new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.32, -.05, 0), new THREE.Vector3(-.2, .55, 0), new THREE.Vector3(.08, .85, 0)), 14, .045, 6),
        new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(.34, -.12, 0), new THREE.Vector3(.3, .5, 0), new THREE.Vector3(.08, .85, 0)), 14, .045, 6),
    ], []);
    return <group position={[0, -.1, 0]}>
        <mesh position={[-.34, -.34, 0]}><sphereGeometry args={[.4, 28, 20]} /><Mat color="#e4384f" rough={.3} /></mesh>
        <mesh position={[.36, -.42, 0]}><sphereGeometry args={[.37, 28, 20]} /><Mat color="#e4384f" rough={.3} /></mesh>
        {stems.map((geo, i) => <mesh key={i} geometry={geo}><Mat color="#4f9b4a" /></mesh>)}
        <mesh position={[.3, .86, 0]} rotation={[0, 0, .45]} scale={[.42, .16, .1]}><sphereGeometry args={[1, 16, 12]} /><Mat color="#6fcf7a" /></mesh>
    </group>;
}

function Bead() {
    return <mesh scale={.4}><sphereGeometry args={[1, 20, 16]} /><Mat color="#efc9c4" rough={.6} /></mesh>;
}

const SHAPES: Record<IconKind, () => ReactNode> = {
    sun: () => <Sun />, leaf: () => <Leaf />, face: () => <Face />, cloud: () => <Cloud />, rain: () => <Rain />, cherry: () => <Cherry />, bead: () => <Bead />,
};

type IconProps = { kind: IconKind; slot: Slot; fit: number; index: number; selected: boolean; hovered: boolean };

function Icon({ kind, slot, fit, index, selected, hovered }: IconProps) {
    const group = useRef<THREE.Group>(null);
    const size = useThree((state) => state.size);
    const motion = useRef({ k: 1, bump: -1, wasSelected: selected });

    useFrame((state, delta) => {
        const g = group.current, m = motion.current;
        if (!g) return;
        const t = state.clock.elapsedTime;
        if (selected && !m.wasSelected) m.bump = t;
        m.wasSelected = selected;
        m.k += ((selected ? 1.2 : hovered ? 1.1 : 1) - m.k) * Math.min(1, delta * 10);
        let bump = 1;
        if (m.bump >= 0) { const a = (t - m.bump) / .6; if (a < 1) bump = 1 + .35 * Math.sin(a * Math.PI); }
        g.scale.setScalar(slot.s * fit * .5 * m.k * bump);
        g.position.set(slot.x - size.width / 2, size.height / 2 - slot.y + Math.sin(t * 1.4 + index * 1.3) * slot.s * .04, 0);
        g.rotation.y = Math.sin(t * (selected ? 2.4 : 1) + index) * (selected ? .8 : .45);
        g.rotation.x = -.15 + Math.sin(t * .8 + index) * .06;
    });

    return <group ref={group}>{SHAPES[kind]()}</group>;
}

type Props = { mode: 'mood' | 'energy'; kinds?: IconKind[]; selected: number; hover: number };

// Draws small animated 3D icons over the buttons of its parent. Every button/placeholder with data-icon-slot gets one icon.
export function MoodIcons3D({ mode, kinds, selected, hover }: Props) {
    const wrap = useRef<HTMLDivElement>(null);
    const [slots, setSlots] = useState<Slot[]>([]);
    const list = kinds ?? MOOD_KINDS;
    const fit = mode === 'energy' ? .78 : .95;

    const measure = useCallback(() => {
        const el = wrap.current, parent = el?.parentElement;
        if (!el || !parent) return;
        const base = el.getBoundingClientRect();
        const next = Array.from(parent.querySelectorAll<HTMLElement>('[data-icon-slot]')).map((node) => {
            const r = node.getBoundingClientRect();
            return { x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2, s: Math.min(r.width, r.height) };
        });
        setSlots((prev) => prev.length === next.length && prev.every((p, i) => Math.abs(p.x - next[i].x) < .5 && Math.abs(p.y - next[i].y) < .5 && Math.abs(p.s - next[i].s) < .5) ? prev : next);
    }, []);

    useLayoutEffect(() => {
        measure();
        const parent = wrap.current?.parentElement;
        const observer = parent ? new ResizeObserver(measure) : null;
        if (parent) observer?.observe(parent);
        window.addEventListener('resize', measure);
        const timers = [250, 900].map((ms) => window.setTimeout(measure, ms));
        return () => { observer?.disconnect(); window.removeEventListener('resize', measure); timers.forEach(window.clearTimeout); };
    }, [measure]);

    return <div ref={wrap} aria-hidden="true" className="pointer-events-none absolute inset-0">
        <Canvas orthographic camera={{ position: [0, 0, 100], zoom: 1, near: .1, far: 1000 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }} style={{ position: 'absolute', inset: 0 }}>
            <hemisphereLight args={['#ffffff', '#f2b5c6', 2]} />
            <directionalLight position={[-2, 3, 5]} intensity={1.7} color="#ffffff" />
            {slots.map((slot, i) => list[i] && <Icon key={i} kind={list[i]} slot={slot} fit={fit} index={i} selected={selected === i} hovered={hover === i} />)}
        </Canvas>
    </div>;
}
