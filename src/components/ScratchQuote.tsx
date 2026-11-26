import { Component, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import { Shape } from 'three';

type Props = { quote: string; day: string };
type Phase = 'cover' | 'typing' | 'done';
type Point = { x: number; y: number };

const BRUSH = 46; // scratch brush width in px
const REVEAL_AT = 0.5; // reveal everything after half of the cover is scratched
const COLS = 24;
const ROWS = 8;
const storageKey = (day: string) => `scratch-quote:${day}`;

function wasRevealed(day: string) {
  try { return localStorage.getItem(storageKey(day)) === '1'; } catch { return false; }
}
function rememberRevealed(day: string) {
  try { localStorage.setItem(storageKey(day), '1'); } catch { /* storage is blocked */ }
}

/* ---------- 3D shapes ---------- */
function polygon(points: [number, number][]) {
  const s = new Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
const STAR = polygon(Array.from({ length: 10 }, (_, i): [number, number] => {
  const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + (i * Math.PI) / 5;
  return [Math.cos(a) * r, Math.sin(a) * r];
}));
const HEART = (() => {
  const s = new Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-0.35, -0.55, -1, -0.15, -1, 0.35);
  s.bezierCurveTo(-1, 0.95, -0.25, 1.05, 0, 0.5);
  s.bezierCurveTo(0.25, 1.05, 1, 0.95, 1, 0.35);
  s.bezierCurveTo(1, -0.15, 0.35, -0.55, 0, -0.9);
  return s;
})();
const PUFFY = { depth: 0.28, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.08, bevelSegments: 5, curveSegments: 18 };

function Puffy({ shape, color, size }: { shape: Shape; color: string; size: number }) {
  return <mesh scale={size}>
    <extrudeGeometry args={[shape, PUFFY]} />
    <meshStandardMaterial color={color} roughness={0.35} metalness={0.05} />
  </mesh>;
}

function Charm({ x, y, size, color, shape, still }: { x: number; y: number; size: number; color: string; shape: Shape; still: boolean }) {
  return <group position={[x, y, 20]}>
    <Float speed={still ? 0 : 2.4} rotationIntensity={still ? 0 : 1.1} floatIntensity={still ? 0 : 1} floatingRange={[-5, 5]}>
      <Puffy shape={shape} color={color} size={size} />
    </Float>
  </group>;
}

function Scene({ celebrate, still }: { celebrate: boolean; still: boolean }) {
  const { width, height } = useThree(s => s.viewport);
  const w = width / 2, h = height / 2;
  return <>
    <ambientLight intensity={1.7} />
    <directionalLight position={[-120, 180, 300]} intensity={1.8} />
    <Charm x={w - 22} y={h - 30} size={11} color="#f7a8c4" shape={STAR} still={still} />
    <Charm x={-w + 22} y={-h + 28} size={10} color="#ef86ab" shape={HEART} still={still} />
    {celebrate && <>
      <Charm x={-w + 18} y={h - 46} size={8} color="#ffc4d8" shape={STAR} still={still} />
      <Charm x={w - 20} y={-h + 38} size={13} color="#e9719c" shape={HEART} still={still} />
      <Charm x={w - 16} y={4} size={6} color="#ffd36e" shape={STAR} still={still} />
      <Charm x={-w + 15} y={-6} size={6} color="#f7a8c4" shape={HEART} still={still} />
    </>}
  </>;
}

// if 3D fails on a device, the card keeps working without it
class Safe3D extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

/* ---------- the scratch layer ---------- */
function paintCover(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#f6b3cb');
  g.addColorStop(0.5, '#ffd6e4');
  g.addColorStop(1, '#f1a4c1');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 8;
  for (let x = -h; x < w; x += 26) {
    ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 60; i++) {
    ctx.beginPath();
    ctx.arc((i * 97) % w, (i * 53) % h, i % 3 ? 1.2 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
function erase(ctx: CanvasRenderingContext2D, a: Point, b: Point, w: number, h: number) {
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = BRUSH;
  ctx.beginPath();
  ctx.moveTo(a.x * w, a.y * h);
  ctx.lineTo(b.x * w + 0.1, b.y * h);
  ctx.stroke();
}

function Card({ quote, day }: Props) {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [phase, setPhase] = useState<Phase>(() => (wasRevealed(day) ? 'done' : 'cover'));
  const [started, setStarted] = useState(false);
  const [typed, setTyped] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[Point, Point][]>([]);
  const cells = useRef(new Set<number>());
  const last = useRef<Point | null>(null);

  // draw the cover, and redraw it (with the scratches) if the card changes size
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let oldW = 0, oldH = 0;
    const draw = () => {
      const w = canvas.offsetWidth, h = canvas.offsetHeight;
      if (!w || !h || (w === oldW && h === oldH)) return;
      oldW = w; oldH = h;
      const ratio = Math.min(2.5, (window.devicePixelRatio || 1) * 1.3);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintCover(ctx, w, h);
      strokes.current.forEach(([a, b]) => erase(ctx, a, b, w, h));
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // type the quote letter by letter
  useEffect(() => {
    if (phase !== 'typing') return;
    let count = 0, timer = 0;
    const wait = window.setTimeout(() => {
      timer = window.setInterval(() => {
        count += 1;
        setTyped(count);
        if (count >= quote.length) { window.clearInterval(timer); setPhase('done'); }
      }, 55);
    }, 500);
    return () => { window.clearTimeout(wait); window.clearInterval(timer); };
  }, [phase, quote]);

  function reveal() {
    last.current = null;
    rememberRevealed(day);
    setStarted(true);
    setPhase(still ? 'done' : 'typing');
  }

  // positions are saved as 0..1 so they stay correct with page zoom
  function pointFrom(e: ReactPointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function scratch(a: Point, b: Point) {
    const canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.offsetWidth, h = canvas.offsetHeight;
    strokes.current.push([a, b]);
    erase(ctx, a, b, w, h);
    const steps = Math.max(1, Math.ceil(Math.hypot((b.x - a.x) * w, (b.y - a.y) * h) / 8));
    for (let s = 0; s <= steps; s++) {
      const px = (a.x + ((b.x - a.x) * s) / steps) * w;
      const py = (a.y + ((b.y - a.y) * s) / steps) * h;
      for (let i = 0; i < COLS * ROWS; i++) {
        const cx = (((i % COLS) + 0.5) / COLS) * w;
        const cy = ((Math.floor(i / COLS) + 0.5) / ROWS) * h;
        if (Math.hypot(cx - px, cy - py) <= BRUSH / 2) cells.current.add(i);
      }
    }
    if (cells.current.size / (COLS * ROWS) >= REVEAL_AT) reveal();
  }
  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (phase !== 'cover' || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointFrom(e);
    last.current = p;
    setStarted(true);
    scratch(p, p);
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (phase !== 'cover' || !last.current) return;
    const p = pointFrom(e), from = last.current;
    last.current = p;
    scratch(from, p);
  }
  const up = () => { last.current = null; };

  const visible = phase === 'done' ? quote.length : typed;
  let index = 0;

  return <div className="sq-wrap">
    <style>{`
      .sq-wrap{position:relative;width:min(100%,560px);margin:0 auto;padding:18px 26px;container-type:inline-size}
      .sq-card{position:relative;transform:rotate(-1.8deg)}
      .sq-back{position:absolute;inset:0;border-radius:24px;background:#f8cddb;transform:rotate(3.2deg);box-shadow:0 8px 18px rgba(150,60,90,.14)}
      .sq-paper{position:relative;display:grid;place-items:center;min-height:152px;padding:34px 40px;border-radius:24px;background:linear-gradient(145deg,#fffdfd,#ffeaf2);box-shadow:0 16px 30px rgba(171,74,110,.22),inset 0 0 0 1px #fff}
      .sq-paper::after{content:'';position:absolute;inset:8px;border:2px dashed #f0b3c8;border-radius:18px;pointer-events:none}
      .sq-tape{position:absolute;z-index:4;top:-11px;left:50%;width:92px;height:23px;transform:translateX(-50%) rotate(-3deg);border-radius:3px;background:repeating-linear-gradient(45deg,rgba(242,153,185,.88) 0 7px,rgba(255,213,228,.9) 7px 14px);box-shadow:0 3px 6px rgba(150,60,90,.18);pointer-events:none}
      .sq-mark{position:absolute;font-family:var(--wk-heading-font);font-size:3.4rem;line-height:1;color:#f2b0c8;pointer-events:none}
      .sq-text{margin:0;text-align:center;font-family:var(--wk-heading-font);font-size:clamp(1.15rem,3.6vw,1.65rem);letter-spacing:.04em;line-height:1.45;color:#c96f91;text-wrap:balance}
      @container (max-width:360px){.sq-paper{padding:34px 18px}.sq-text{font-size:1.25rem}}
      .sq-ripple,.sq-finger{position:absolute;z-index:5;left:50%;top:50%;pointer-events:none}
      .sq-ripple{width:clamp(30px,9cqw,50px);aspect-ratio:1;margin-left:-22cqw;border:3px solid rgba(255,255,255,.85);border-radius:999px;animation:sqRipple 3.6s ease-out infinite}
      .sq-finger{width:clamp(54px,16cqw,86px);filter:drop-shadow(0 5px 6px rgba(110,30,70,.35));animation:sqFinger 3.6s ease-in-out infinite}
      @keyframes sqFinger{0%{opacity:0;transform:translate(calc(-36% - 22cqw),-18%) scale(1.1)}12%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(1)}22%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(.86)}38%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(.86)}54%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(.86)}72%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(.86)}84%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(1)}94%,100%{opacity:0;transform:translate(calc(-36% + 22cqw),-18%) scale(1)}}
      @keyframes sqRipple{0%,18%{opacity:0;transform:translate(-50%,-50%) scale(.3)}24%{opacity:.9;transform:translate(-50%,-50%) scale(.6)}42%,100%{opacity:0;transform:translate(-50%,-50%) scale(1.7)}}
      @media (prefers-reduced-motion:reduce){.sq-finger{animation:none;transform:translate(-36%,-18%)}.sq-ripple{display:none}}
      .sq-word{display:inline-block;white-space:nowrap;margin:0 .14em}
      .sq-char{display:inline-block;opacity:0;transform:translateY(6px) scale(.6);transition:opacity .18s,transform .3s cubic-bezier(.34,1.6,.64,1)}
      .sq-char.on{opacity:1;transform:none}
      .sq-cover{position:absolute;z-index:2;inset:8px;width:calc(100% - 16px);height:calc(100% - 16px);border-radius:18px;cursor:grab;touch-action:none;transition:opacity .55s,transform .55s}
      .sq-cover:active{cursor:grabbing}
      .sq-cover.gone{opacity:0;transform:scale(1.04);pointer-events:none}
      .sq-shine{position:absolute;z-index:3;inset:8px;overflow:hidden;border-radius:18px;pointer-events:none}
      .sq-shine::before{content:'';position:absolute;top:0;bottom:0;left:-40%;width:30%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);animation:sqShine 2.8s ease-in-out infinite}
      .sq-hint{position:absolute;z-index:3;left:50%;top:18%;transform:translateX(-50%);white-space:nowrap;padding:3px 16px;border-radius:999px;background:rgba(255,255,255,.9);font-family:var(--wk-heading-font);font-size:1.05rem;color:#b4537a;box-shadow:0 5px 12px rgba(150,60,90,.18);pointer-events:none}
      .sq-3d{position:absolute;z-index:5;inset:0;pointer-events:none}
      .sq-skip{position:absolute;z-index:6;bottom:0;left:50%;transform:translateX(-50%);opacity:0;pointer-events:none;white-space:nowrap;border-radius:999px;background:#fff;padding:4px 12px;font-size:12px;color:#8f4f69}
      .sq-skip:focus-visible{opacity:1}
      @keyframes sqShine{0%,35%{left:-40%}80%,100%{left:130%}}
      @media (prefers-reduced-motion:reduce){.sq-shine::before{animation:none;display:none}.sq-char,.sq-cover{transition:none}}
    `}</style>
    <div className="sq-card">
      <div className="sq-back" aria-hidden="true" />
      <div className="sq-paper">
        <span className="sq-mark" style={{ left: 16, top: 12 }} aria-hidden="true">“</span>
        <span className="sq-mark" style={{ right: 18, bottom: -4 }} aria-hidden="true">”</span>
        <p className="sq-text" aria-hidden="true">
          {quote.split(' ').map((word, w) => {
            const start = index;
            index += word.length + 1;
            return <span key={w}><span className="sq-word">{Array.from(word).map((ch, i) => <span key={i} className={`sq-char ${start + i < visible ? 'on' : ''}`}>{ch}</span>)}</span>{' '}</span>;
          })}
        </p>
        <span className="sr-only" aria-live="polite">{phase === 'cover' ? '' : quote}</span>
        {phase !== 'done' && <canvas ref={canvasRef} className={`sq-cover ${phase === 'typing' ? 'gone' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true" />}
        {phase === 'cover' && !started && <>
          <div className="sq-shine" aria-hidden="true" />
          <div className="sq-hint" aria-hidden="true">Scratch me ✨</div>
          <span className="sq-ripple" aria-hidden="true" />
          <div className="sq-finger" aria-hidden="true">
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
        </>}
      </div>
      <div className="sq-tape" aria-hidden="true" />
    </div>
    <div className="sq-3d" aria-hidden="true">
      <Safe3D>
        {/* offsetSize keeps the 3D layer the right size inside the zoomed page */}
        <Canvas orthographic flat dpr={[1, 2]} camera={{ position: [0, 0, 500], zoom: 1 }} resize={{ offsetSize: true }} frameloop={still ? 'demand' : 'always'} gl={{ alpha: true, antialias: true }} style={{ pointerEvents: 'none' }}>
          <Scene celebrate={phase !== 'cover'} still={still} />
        </Canvas>
      </Safe3D>
    </div>
    {phase === 'cover' && <button type="button" className="sq-skip" onClick={reveal}>Reveal today's quote</button>}
  </div>;
}

// a new day gives a fresh card
export default function ScratchQuote({ quote, day }: Props) {
  return <Card key={`${day}|${quote}`} quote={quote} day={day} />;
}
