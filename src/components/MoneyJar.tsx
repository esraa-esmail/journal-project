import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import JAR_BODY from './money-jar-body.png';
import JAR_LID from './money-jar-lid.png';

const money = (value: number, currency: string) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;

// the jar picture is laid out in a 372 x 550 box (picture units); everything below is placed with these helpers
const ART = { x0: 70, y0: -60, w: 372, h: 550 };
const px = (x: number) => `${(((x - ART.x0) / ART.w) * 100).toFixed(3)}%`;
const py = (y: number) => `${(((y - ART.y0) / ART.h) * 100).toFixed(3)}%`;
const pw = (w: number) => `${((w / ART.w) * 100).toFixed(3)}%`;
const ph = (h: number) => `${((h / ART.h) * 100).toFixed(3)}%`;

// The coins: golden discs poured into the jar one by one. Each one settles on top of the others (more or less
// in the middle, so the heap is a little mound) and lies at its own angle. Coin number 12 is always in the same
// place, so adding money only adds coins on top.
const MAX_COINS = 22;
const COIN_RX = 40; // half the drawn width, in picture units
const PACK_R = 28; // radius used to place coins: smaller than the drawn coin, so coins overlap like in a real pile
const PILE: Array<{ x: number; y: number; rotate: number; squash: number; size: number }> = (() => {
    let seed = 5;
    const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const wallLeft = 126;
    const wallRight = 386;
    const floor = 464;
    const placed: Array<{ x: number; y: number }> = [];
    return Array.from({ length: MAX_COINS }, () => {
        const candidates: Array<{ x: number; y: number; score: number }> = [];
        for (let x = wallLeft + PACK_R; x <= wallRight - PACK_R; x += 4) {
            let y = floor - PACK_R;
            for (const other of placed) {
                const dx = Math.abs(x - other.x);
                if (dx < 2 * PACK_R) y = Math.min(y, other.y - Math.sqrt(4 * PACK_R * PACK_R - dx * dx));
            }
            candidates.push({ x, y, score: y - Math.abs(x - 256) * 0.35 });
        }
        candidates.sort((first, second) => second.score - first.score);
        const spot = candidates[Math.floor(random() * 3)];
        placed.push(spot);
        const upright = random() < 0.1;
        return {
            x: spot.x + (random() - 0.5) * 6,
            y: spot.y + (random() - 0.5) * 6,
            rotate: upright ? (random() < 0.5 ? -1 : 1) * (55 + random() * 25) : -80 + random() * 160,
            squash: upright ? 0.38 + random() * 0.08 : 0.66 + random() * 0.26,
            size: 0.96 + random() * 0.1,
        };
    });
})();

type Motion = { kind: 'fill' | 'spend'; from: number; to: number };

/**
 * The money jar. Pass what is left and what was available; the jar does the rest:
 * money in  -> the lid opens, the coins pour in one after another like a waterfall, the lid closes
 * money out -> the lid opens, the coins are taken out one by one, the lid closes
 * Set `loading` while the numbers are still being fetched so nothing animates on the first load.
 * `size` is the widest the jar may be, in pixels. `compact` shows the amount as plain small text under the jar (no box), for small jars.
 */
export function MoneyJar({ remaining, available, currency, loading = false, size = 200, compact = false }: { remaining: number; available: number; currency: string; loading?: boolean; size?: number; compact?: boolean }) {
    const gradientId = `jarMouth${useId().replace(/:/g, '')}`;
    const [motion, setMotion] = useState<Motion | null>(null);
    const [lidOpen, setLidOpen] = useState(false);
    const timers = useRef<number[]>([]);
    const previous = useRef<{ remaining: number; coins: number } | null>(null);

    const isOverBudget = remaining < 0;
    const fillPercent = available > 0 ? Math.min(Math.max((Math.max(remaining, 0) / available) * 100, 0), 100) : 0;
    const coinCount = available > 0 && fillPercent > 0 ? Math.max(3, Math.round((fillPercent / 100) * MAX_COINS)) : 0;

    const play = useCallback((kind: 'fill' | 'spend', from: number, to: number) => {
        timers.current.forEach(timer => window.clearTimeout(timer));
        const moving = Math.abs(to - from);
        const stagger = Math.max(18, Math.min(70, 1300 / Math.max(moving, 1)));
        const total = 450 + moving * stagger + 950;
        timers.current = [window.setTimeout(() => setLidOpen(false), total), window.setTimeout(() => setMotion(null), total + 650)];
        setMotion({ kind, from, to });
        setLidOpen(true);
    }, []);
    useEffect(() => () => timers.current.forEach(timer => window.clearTimeout(timer)), []);

    useEffect(() => {
        if (loading) return;
        const last = previous.current;
        previous.current = { remaining, coins: coinCount };
        if (last && last.remaining !== remaining) play(remaining > last.remaining ? 'fill' : 'spend', last.coins, coinCount);
    }, [loading, remaining, coinCount, play]);

    // while coins are being taken out they stay in the jar until they have left it
    const shown = motion?.kind === 'spend' ? Math.max(motion.from, coinCount) : coinCount;
    const moving = motion ? Math.abs(motion.to - motion.from) : 0;
    const stagger = Math.max(18, Math.min(70, 1300 / Math.max(moving, 1)));
    const labelTone = isOverBudget ? 'text-[#c2415e]' : 'text-[#63333d]';

    return (
        <>
            <style>{`
                .money-jar-wrap{position:relative;width:min(var(--jar-size,200px),56vw);margin:auto}
                .jar-art{position:relative;width:100%;aspect-ratio:${ART.w}/${ART.h};filter:drop-shadow(0 14px 12px rgba(70,34,43,.22))}
                .jar-art>*{position:absolute}
                .jar-body,.jar-lid{user-select:none;-webkit-user-drag:none;pointer-events:none}
                .jar-mouth{z-index:1}
                .jar-pile{inset:0;z-index:2;pointer-events:none}
                .jar-coin{position:absolute;display:block;height:auto;aspect-ratio:100/112;overflow:visible;filter:drop-shadow(0 2px 2px rgba(80,50,10,.45));transform-origin:50% 44.6%;transform:translate(-50%,-44.6%) rotate(var(--r,0deg)) scaleY(var(--s,1))}
                .jar-empty{left:0;right:0;text-align:center;color:#7c5f93;font:800 clamp(9px,2.6vw,12px) system-ui;letter-spacing:.08em;text-transform:uppercase;z-index:2}
                .jar-lid{z-index:4;transform-origin:0% 100%;transition:transform .5s cubic-bezier(.3,.9,.3,1.15)}
                .lid-open .jar-lid{transform:translate(34%,-62%) rotate(13deg)}
                .coin-in{opacity:0;animation:coinFall .8s cubic-bezier(.3,.1,.6,1) both;animation-delay:var(--delay)}
                .coin-out{animation:coinTake .85s cubic-bezier(.4,0,.7,.4) both;animation-delay:var(--delay)}
                .jar-label{display:flex;width:fit-content;min-width:120px;margin:8px auto 0;flex-direction:column;align-items:center;border-radius:14px;background:#fff8f3e8;padding:6px 12px;box-shadow:0 8px 20px rgba(70,34,43,.14)}
                .jar-label-compact{min-width:0;margin-top:4px;padding:0;border-radius:0;background:none;box-shadow:none;text-shadow:0 1px 0 rgba(255,255,255,.75)}.jar-label-compact b{font-size:13px!important}.jar-label-compact span{font-size:8px!important;letter-spacing:.1em}
                .jar-label b{font-size:15px}.jar-label span{font-size:10px;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#9b6171}
                @keyframes coinFall{0%{opacity:0;left:var(--sx);top:var(--sy);transform:translate(-50%,-44.6%) rotate(0) scaleY(1)}10%{opacity:1}42%{left:var(--mx);top:var(--my)}100%{opacity:1;left:var(--fx);top:var(--fy);transform:translate(-50%,-44.6%) rotate(var(--r)) scaleY(var(--s))}}
                @keyframes coinTake{0%{opacity:1;left:var(--fx);top:var(--fy)}40%{opacity:1;left:var(--mx);top:var(--my)}100%{opacity:0;left:var(--ox);top:var(--oy);transform:translate(-50%,-44.6%) rotate(calc(var(--r)*3)) scaleY(1)}}
                @media(prefers-reduced-motion:reduce){.jar-lid{transition:none}.coin-in,.coin-out{animation:none!important;opacity:1}}
            `}</style>
            <div className={`money-jar-wrap ${motion ? `is-${motion.kind}` : ''} ${lidOpen ? 'lid-open' : ''}`} style={{ '--jar-size': `${size}px` } as CSSProperties} aria-label={`${Math.round(fillPercent)} percent of money remaining`}>
                <div className="jar-art">
                    <img className="jar-body" src={JAR_BODY} alt="" draggable={false} style={{ left: px(103), top: py(82), width: pw(307), height: ph(400) }} />
                    <svg className="jar-mouth" viewBox="0 0 200 26" style={{ left: px(156), top: py(73), width: pw(200), height: ph(26) }} aria-hidden="true">
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bfe9ee" /><stop offset="1" stopColor="#c7b4e6" /></linearGradient>
                            <radialGradient id={`${gradientId}Face`} cx="34%" cy="28%" r="78%"><stop offset="0" stopColor="#fff6c2" /><stop offset=".32" stopColor="#f8d874" /><stop offset=".7" stopColor="#e2ad3c" /><stop offset="1" stopColor="#bd7f1d" /></radialGradient>
                            <linearGradient id={`${gradientId}Edge`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c8912a" /><stop offset="1" stopColor="#8a5410" /></linearGradient>
                        </defs>
                        <ellipse cx="100" cy="13" rx="99" ry="12" fill={`url(#${gradientId})`} stroke="#3b2a6b" strokeWidth="2" />
                        <ellipse cx="100" cy="15" rx="84" ry="8" fill="#6d56a6" opacity=".28" />
                    </svg>
                    <div className="jar-pile">
                        {PILE.slice(0, shown).map((coin, index) => {
                            const arriving = motion?.kind === 'fill' && index >= motion.from && index < motion.to;
                            const leaving = motion?.kind === 'spend' && index >= motion.to && index < motion.from;
                            const order = arriving ? index - motion.from : leaving ? motion.from - 1 - index : 0;
                            const sway = ((index * 37) % 41) - 20;
                            const style = {
                                left: px(coin.x), top: py(coin.y),
                                '--r': `${coin.rotate.toFixed(1)}deg`, '--s': coin.squash.toFixed(2),
                                '--fx': px(coin.x), '--fy': py(coin.y),
                                '--sx': px(246 + sway), '--sy': py(-30 - (index % 4) * 16),
                                '--mx': px(256 + sway * 0.4), '--my': py(100),
                                '--ox': px(400 + (index % 3) * 10), '--oy': py(-60 - (index % 4) * 14),
                                '--delay': `${(450 + order * stagger).toFixed(0)}ms`,
                                width: pw(2 * COIN_RX * coin.size),
                                zIndex: Math.round(coin.y),
                            } as CSSProperties;
                            return (
                                <svg key={index} className={`jar-coin ${arriving ? 'coin-in' : ''} ${leaving ? 'coin-out' : ''}`} viewBox="0 0 100 112" style={style} aria-hidden="true">
                                    <ellipse cx="50" cy="59" rx="49" ry="49" fill={`url(#${gradientId}Edge)`} />
                                    <circle cx="50" cy="50" r="49" fill={`url(#${gradientId}Face)`} stroke="#9a6414" strokeWidth="1.2" />
                                    <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,248,205,.85)" strokeWidth="3" />
                                    <circle cx="50" cy="50" r="35.5" fill="none" stroke="rgba(150,96,22,.45)" strokeWidth="2" />
                                    <path d="M20 36 A33 33 0 0 1 48 17" fill="none" stroke="rgba(255,255,255,.85)" strokeWidth="5" strokeLinecap="round" />
                                    <path d="M62 82 A33 33 0 0 0 82 62" fill="none" stroke="rgba(255,244,190,.6)" strokeWidth="3" strokeLinecap="round" />
                                </svg>
                            );
                        })}
                    </div>
                    {!loading && available === 0 && <span className="jar-empty" style={{ top: py(380) }}>Start your jar</span>}
                    <img className="jar-lid" src={JAR_LID} alt="" draggable={false} style={{ left: px(133), top: py(27), width: pw(243), height: ph(66) }} />
                </div>
                <div className={`jar-label ${compact ? 'jar-label-compact' : ''}`}><b className={labelTone}>{money(Math.max(remaining, 0), currency)}</b><span className={isOverBudget ? 'text-[#c2415e]' : ''}>{isOverBudget ? `${money(Math.abs(remaining), currency)} over` : 'remaining'}</span></div>
            </div>
        </>
    );
}
