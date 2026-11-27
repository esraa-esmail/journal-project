import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type Props = { quote: string; day: string; theme?: 'cream' | 'gingham'; texture?: string };
type Phase = 'cover' | 'typing' | 'done';
type Point = { x: number; y: number };

const BRUSH = 26; // widest scratch brush in px
const brushFor = (w: number) => Math.min(BRUSH, w * 0.13); // thin enough to see your own scribble
const REVEAL_AT = 0.6; // reveal everything after 60% of the round bubble is scratched
const COLS = 24;
const ROWS = 24;
// only the cells inside the round bubble count (the corners of the square cover can't be touched)
const inBubble = (i: number) => Math.hypot(((i % COLS) + 0.5) / COLS - 0.5, (Math.floor(i / COLS) + 0.5) / ROWS - 0.5) <= 0.5;
const BUBBLE_CELLS = Array.from({ length: COLS * ROWS }, (_, i) => i).filter(inBubble).length;
const storageKey = (day: string) => `scratch-quote:v2:${day}`; // change v2 to cover every quote again

function wasRevealed(day: string) {
  try { return localStorage.getItem(storageKey(day)) === '1'; } catch { return false; }
}
function rememberRevealed(day: string) {
  try { localStorage.setItem(storageKey(day), '1'); } catch { /* storage is blocked */ }
}

/* ---------- the scratch layer ---------- */
function paintCover(ctx: CanvasRenderingContext2D, w: number, h: number, theme: 'cream' | 'gingham', tex?: HTMLImageElement | null) {
  ctx.globalCompositeOperation = 'source-over';
  if (theme === 'gingham' && tex) {
    // your gingham picture (a tile of 6 x 3 checks); one check = 35.7% of the bubble width, same size as on the list shape
    const tw = w * 0.357 * 6, th = w * 0.36 * 3;
    ctx.fillStyle = '#fbe3e3';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += th) for (let x = 0; x < w; x += tw) ctx.drawImage(tex, x, y, tw + 0.5, th + 0.5);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#fef3ed');
  g.addColorStop(1, '#fcede4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
function erase(ctx: CanvasRenderingContext2D, a: Point, b: Point, w: number, h: number) {
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = brushFor(w);
  ctx.beginPath();
  ctx.moveTo(a.x * w, a.y * h);
  ctx.lineTo(b.x * w + 0.1, b.y * h);
  ctx.stroke();
}

function Card({ quote, day, theme = 'cream', texture }: Props) {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [phase, setPhase] = useState<Phase>(() => (wasRevealed(day) ? 'done' : 'cover'));
  const [started, setStarted] = useState(false);
  const [typed, setTyped] = useState(0);
  const [byHand, setByHand] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[Point, Point][]>([]);
  const cells = useRef(new Set<number>());
  const last = useRef<Point | null>(null);
  const redraw = useRef<() => void>(() => { });
  const tex = useRef<HTMLImageElement | null>(null);
  // load the check picture, then paint the cover again with it
  useEffect(() => {
    if (theme !== 'gingham' || !texture) return;
    const img = new Image();
    img.onload = () => { tex.current = img; redraw.current(); };
    img.src = texture;
  }, [theme, texture]);

  // draw the cover, and redraw it (with the scratches) if the card changes size
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let oldW = 0, oldH = 0;
    const draw = (force = false) => {
      const w = canvas.offsetWidth, h = canvas.offsetHeight;
      if (!w || !h || (!force && w === oldW && h === oldH)) return;
      oldW = w; oldH = h;
      const ratio = Math.min(2.5, (window.devicePixelRatio || 1) * 1.3);
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintCover(ctx, w, h, theme, tex.current);
      strokes.current.forEach(([a, b]) => erase(ctx, a, b, w, h));
    };
    redraw.current = () => draw(true);
    draw();
    const observer = new ResizeObserver(() => draw());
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
    }, byHand ? 1400 : 500); // wait until the scribble has faded
    return () => { window.clearTimeout(wait); window.clearInterval(timer); };
  }, [phase, quote, byHand]);

  function reveal(scratched = false) {
    setByHand(scratched);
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
        if (inBubble(i) && Math.hypot(cx - px, cy - py) <= brushFor(w) / 2) cells.current.add(i);
      }
    }
    if (cells.current.size / BUBBLE_CELLS >= REVEAL_AT) reveal(true);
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
      .sq-wrap{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;position:relative;width:min(100%,560px);margin:0 auto;padding:18px 26px;container-type:inline-size}
      .sq-card{position:relative;animation:sqFloat 6s ease-in-out infinite}
      @keyframes sqFloat{0%,100%{transform:translate(0,0)}30%{transform:translate(2px,-7px)}65%{transform:translate(-2px,-3px)}}
      @keyframes sqMorph{0%,100%{border-radius:62% 38% 52% 48% / 44% 60% 40% 56%}33%{border-radius:50% 50% 58% 42% / 54% 46% 54% 46%}66%{border-radius:56% 44% 46% 54% / 40% 58% 42% 60%}}
      .sq-paper{position:relative;display:grid;place-items:center;overflow:hidden;aspect-ratio:1/1.12;padding:17% 15%;border-radius:62% 38% 52% 48% / 44% 60% 40% 56%;animation:sqMorph 9s ease-in-out infinite;background:radial-gradient(circle at 30% 22%,#fff 0%,#ffeaf2 55%,#ffd3e3 100%);box-shadow:0 14px 26px rgba(171,74,110,.25),inset 0 0 0 3px rgba(255,255,255,.85),inset 0 -14px 24px rgba(201,111,145,.22)}
      .sq-under{position:absolute;z-index:0;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(circle at 30% 22%,#ffe9f1 0%,#fbc9d9 55%,#f4a9c1 100%);transition:opacity .6s}
      .sq-under.off{opacity:0}
      .sq-gloss{position:absolute;z-index:4;left:16%;top:9%;width:36%;height:15%;border-radius:50%;background:rgba(255,255,255,.8);transform:rotate(-28deg);filter:blur(1.5px);pointer-events:none}
      .sq-text{position:relative;z-index:1;margin:0;text-align:center;font-family:var(--wk-heading-font);font-size:clamp(.8rem,8.2cqw,1.55rem);letter-spacing:.02em;line-height:1.35;color:#a43f72;text-wrap:balance}
      .sq-ripple,.sq-finger{position:absolute;z-index:5;left:50%;top:50%;pointer-events:none}
      .sq-ripple{width:clamp(30px,9cqw,50px);aspect-ratio:1;margin-left:-22cqw;border:3px solid rgba(255,255,255,.85);border-radius:999px;animation:sqRipple 3.6s ease-out infinite}
      .sq-finger{width:clamp(54px,16cqw,86px);filter:drop-shadow(0 5px 6px rgba(110,30,70,.35));animation:sqFinger 3.6s ease-in-out infinite}
      @keyframes sqFinger{0%{opacity:0;transform:translate(calc(-36% - 22cqw),-18%) scale(1.1)}12%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(1)}22%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(.86)}38%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(.86)}54%{opacity:1;transform:translate(calc(-36% - 22cqw),-18%) scale(.86)}72%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(.86)}84%{opacity:1;transform:translate(calc(-36% + 22cqw),-18%) scale(1)}94%,100%{opacity:0;transform:translate(calc(-36% + 22cqw),-18%) scale(1)}}
      @keyframes sqRipple{0%,18%{opacity:0;transform:translate(-50%,-50%) scale(.3)}24%{opacity:.9;transform:translate(-50%,-50%) scale(.6)}42%,100%{opacity:0;transform:translate(-50%,-50%) scale(1.7)}}
      @media (prefers-reduced-motion:reduce){.sq-finger{animation:none;transform:translate(-36%,-18%)}.sq-ripple{display:none}}
      .sq-word{display:inline-block;white-space:nowrap;margin:0 .14em}
      .sq-char{display:inline-block;opacity:0;transform:translateY(6px) scale(.6);transition:opacity .18s,transform .3s cubic-bezier(.34,1.6,.64,1)}
      .sq-char.on{opacity:1;transform:none}
      .sq-cover{position:absolute;z-index:2;inset:0;width:100%;height:100%;cursor:grab;touch-action:none;transition:opacity .55s,transform .55s}
      .sq-cover:active{cursor:grabbing}
      .sq-cover.gone{opacity:0;transform:scale(1.04);pointer-events:none}
      .sq-cover.linger{transition-delay:.8s}
      .sq-shine{position:absolute;z-index:3;inset:0;overflow:hidden;pointer-events:none}
      .sq-shine::before{content:'';position:absolute;top:0;bottom:0;left:-40%;width:30%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.65),transparent);animation:sqShine 2.8s ease-in-out infinite}
      .sq-skip{position:absolute;z-index:6;bottom:0;left:50%;transform:translateX(-50%);opacity:0;pointer-events:none;white-space:nowrap;border-radius:999px;background:#fff;padding:4px 12px;font-size:12px;color:#8f4f69}
      .sq-skip:focus-visible{opacity:1}
      @keyframes sqShine{0%,35%{left:-40%}80%,100%{left:130%}}
      .sq-wrap{width:100%;padding:0}
      .sq-card,.sq-paper{animation:none}
      .sq-paper{width:91%;margin:5.7% auto 0;aspect-ratio:1/1.19;padding:12% 7%;border-radius:55% 45% 47% 53% / 50% 48% 52% 50%;box-shadow:0 5px 12px rgba(171,74,110,.20),inset 0 0 0 2px rgba(255,255,255,.85),inset 0 -10px 18px rgba(201,111,145,.20)}
      .sq-text{font-size:clamp(.68rem,11cqw,2.1rem);line-height:1.2}
      .sq-finger{top:37%;width:clamp(32px,25cqw,70px)}
      .sq-ripple{top:37%}
      .sq-label{position:absolute;z-index:4;left:50%;top:56%;transform:translateX(-50%);white-space:nowrap;pointer-events:none;text-align:center;font-family:'Nunito',sans-serif;font-weight:700;font-size:clamp(10px,10cqw,20px);line-height:1.2;color:#5c1a30}
      @media (prefers-reduced-motion:reduce){.sq-shine::before{animation:none;display:none}.sq-char,.sq-cover{transition:none}.sq-card,.sq-paper{animation:none}}
    `}</style>
    <div className="sq-card">
      <div className="sq-paper">
        <span className={`sq-under ${phase === 'done' ? 'off' : ''}`} aria-hidden="true" />
        <span className="sq-gloss" aria-hidden="true" />
        <p className="sq-text" aria-hidden="true">
          {quote.split(' ').map((word, w) => {
            const start = index;
            index += word.length + 1;
            return <span key={w}><span className="sq-word">{Array.from(word).map((ch, i) => <span key={i} className={`sq-char ${start + i < visible ? 'on' : ''}`}>{ch}</span>)}</span>{' '}</span>;
          })}
        </p>
        <span className="sr-only" aria-live="polite">{phase === 'cover' ? '' : quote}</span>
        {phase !== 'done' && <canvas ref={canvasRef} className={`sq-cover ${phase === 'typing' ? (byHand ? 'gone linger' : 'gone') : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true" />}
        {phase === 'cover' && !started && <>
          <div className="sq-shine" aria-hidden="true" />
          <span className="sq-label" aria-hidden="true">Daily<br />surprise</span>
          <span className="sq-ripple" aria-hidden="true" />
          <div className="sq-finger" aria-hidden="true">
            <svg viewBox="0 0 100 100" className="block w-full overflow-visible">
              <path d="M50 8 C30 -6 38 -22 50 -12 C62 -22 70 -6 50 8Z" fill="#ec5a78" transform="translate(0,-2)" />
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
    </div>
    {phase === 'cover' && <button type="button" className="sq-skip" onClick={() => reveal()}>Reveal today's quote</button>}
  </div>;
}

// a new day gives a fresh card
export default function ScratchQuote({ quote, day, theme, texture }: Props) {
  return <Card key={`${day}|${quote}`} quote={quote} day={day} theme={theme} texture={texture} />;
}
