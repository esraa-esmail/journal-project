import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import postcardImage from './future-postcard.png';
import letterScroll from './letter-scroll.png';

export type FutureLetter = { id: string; text: string; openAt: string; createdAt: string };

const pad = (value: number) => String(value).padStart(2, '0');
const toKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const prettyDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// The picture is 736 x 1307. Everything on top of it is placed in percentages of the picture, so it stays glued to the postcard at any size.
const STAGE_WIDTH = 'min(100vw, calc(100vh * 736 / 1307))';
const CARD = { cx: 48.2, cy: 50.1, tilt: -15 };

type Phase = 'write' | 'roll' | 'tie' | 'fly';

// The "write to your future self" window: the postcard on the pink table is the page. Write on it, pick the opening day,
// and on Save the letter turns into a tied scroll that flies into the Future Messages button.
export function FutureLetterWindow({ onSave, onClose }: { onSave: (letter: FutureLetter) => void; onClose: () => void }) {
    const today = useMemo(() => toKey(new Date()), []);
    const [text, setText] = useState('');
    const [openAt, setOpenAt] = useState('');
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [view, setView] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
    const [focused, setFocused] = useState(false);
    const [phase, setPhase] = useState<Phase>('write');
    const saving = phase !== 'write';

    // lets the menu know this window is open (so it hides, whatever page opened it) and when it is gone
    useEffect(() => {
        window.dispatchEvent(new Event('future-letter-opened'));
        return () => { window.dispatchEvent(new Event('future-letter-closed')); };
    }, []);

    const stageRef = useRef<HTMLDivElement>(null);
    const writingRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLImageElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);
    const [scrollBox, setScrollBox] = useState<{ cx: number; cy: number; width: number } | null>(null);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && phase === 'write') { if (calendarOpen) setCalendarOpen(false); else onClose(); } };
        window.addEventListener('keydown', onKey);
        return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); };
    }, [onClose, phase, calendarOpen]);

    const canSave = text.trim().length > 0 && !!openAt && !saving;

    const monthDays = useMemo(() => {
        const year = view.getFullYear(), month = view.getMonth();
        return { first: new Date(year, month, 1).getDay(), count: new Date(year, month + 1, 0).getDate(), year, month };
    }, [view]);

    const pickPeriod = (months: number) => {
        const date = new Date();
        date.setMonth(date.getMonth() + months);
        setOpenAt(toKey(date));
        setView(new Date(date.getFullYear(), date.getMonth(), 1));
        setCalendarOpen(false);
    };

    // waits (briefly) until the Future Messages button is on screen and has stopped moving, e.g. while the phone menu slides out
    const readTarget = async () => {
        let last: DOMRect | null = null;
        for (let i = 0; i < 16; i++) {
            const el = document.querySelector('[data-future-btn]') as HTMLElement | null;
            const r = el?.getBoundingClientRect() ?? null;
            const visible = !!r && r.right > 0 && r.left < window.innerWidth;
            if (r && visible && last && Math.abs(r.left - last.left) < 1 && Math.abs(r.top - last.top) < 1) return r;
            last = r;
            await wait(50);
        }
        return last && last.right > 0 && last.left < window.innerWidth ? last : null;
    };

    async function save() {
        if (!canSave) return;
        const letter: FutureLetter = { id: crypto.randomUUID(), text: text.trim(), openAt, createdAt: new Date().toISOString() };
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const stage = stageRef.current;
        if (reduce || !stage || !stage.animate) { onSave(letter); onClose(); window.dispatchEvent(new Event('future-letter-arrived')); return; }

        // tells the menu (phone) to slide out now, hidden behind this window, so it is ready when the letter flies
        window.dispatchEvent(new Event('future-letter-saving'));
        const rect = stage.getBoundingClientRect();
        const cx = rect.left + rect.width * CARD.cx / 100;
        const cy = rect.top + rect.height * CARD.cy / 100;
        const width = rect.width * 0.72;
        setScrollBox({ cx, cy, width });
        onSave(letter);

        // 1. the written words fade and the letter turns into a scroll
        setPhase('roll');
        const base = `translate(-50%,-50%) rotate(${CARD.tilt}deg)`;
        // the paper curls up from the top into a thin roll
        writingRef.current?.animate(
            [
                { transform: `${base} scale(1,1)`, transformOrigin: '50% 100%', opacity: 1 },
                { transform: `${base} scale(.96,.55)`, transformOrigin: '50% 100%', opacity: 1, offset: .55 },
                { transform: `${base} scale(.8,.07)`, transformOrigin: '50% 100%', opacity: 1, offset: .9 },
                { transform: `${base} scale(.8,.05)`, transformOrigin: '50% 100%', opacity: 0 },
            ],
            { duration: 750, easing: 'cubic-bezier(.5,0,.4,1)', fill: 'forwards' },
        );
        await wait(620);
        const scroll = scrollRef.current;
        scroll?.animate([{ opacity: 0, transform: 'scale(.55,.4) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1.04) rotate(-8deg)', offset: .65 }, { opacity: 1, transform: 'scale(1) rotate(-8deg)' }], { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' });
        await wait(600);

        // 2. the rope pulls tight
        setPhase('tie');
        scroll?.animate(
            [{ transform: 'scale(1,1) rotate(-8deg)' }, { transform: 'scale(1.09,.9) rotate(-8deg)', offset: .35 }, { transform: 'scale(.97,1.04) rotate(-8deg)', offset: .7 }, { transform: 'scale(1,1) rotate(-8deg)' }],
            { duration: 520, easing: 'ease-in-out', fill: 'forwards' },
        );
        await wait(620);

        // 3. it flies into the Future Messages button
        const box = await readTarget();
        const onScreen = !!box;
        setPhase('fly');
        const tx = onScreen && box ? box.left + 34 : 34;
        const ty = onScreen && box ? box.top + box.height / 2 : 34;
        const dx = tx - cx, dy = ty - cy;
        const endScale = 46 / width;
        stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-in', fill: 'forwards' });
        backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1000, easing: 'ease-in', fill: 'forwards' });
        const flight = scroll?.animate(
            [
                { transform: 'translate(0,0) scale(1) rotate(-8deg)', opacity: 1, offset: 0 },
                { transform: `translate(${dx * 0.3}px,${dy * 0.3 - 110}px) scale(${Math.max(endScale * 2.4, .35)}) rotate(-12deg)`, opacity: 1, offset: .4 },
                { transform: `translate(${dx}px,${dy}px) scale(${endScale}) rotate(-18deg)`, opacity: 1, offset: .92 },
                { transform: `translate(${dx}px,${dy}px) scale(${endScale * .7}) rotate(-18deg)`, opacity: 0, offset: 1 },
            ],
            { duration: 1000, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' },
        );
        if (flight) await flight.finished.catch(() => undefined); else await wait(1000);
        window.dispatchEvent(new Event('future-letter-arrived'));
        await wait(120);
        onClose();
    }

    const close = () => { if (!saving) onClose(); };
    const stop = (event: React.PointerEvent) => event.stopPropagation();
    const sw = 'var(--sw)';

    return createPortal(
        <div className="fixed inset-0 z-[2147483000]" role="dialog" aria-modal="true" aria-label="Write a message to your future self">
            {/* the same picture, blurred, fills the space around it on wide screens */}
            <div ref={backdropRef} onPointerDown={close} style={{ backgroundColor: '#f1c9d8', backgroundImage: `url(${postcardImage})`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(16px) saturate(1.05)', transform: 'scale(1.1)' }} className="absolute inset-0" />

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div ref={stageRef} onPointerDown={close} style={{ width: STAGE_WIDTH, aspectRatio: '736 / 1307', ['--sw' as string]: STAGE_WIDTH }} className="fl-stage pointer-events-auto relative">
                    <img src={postcardImage} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full select-none" />

                    {/* the postcard: tapping it keeps the window open, tapping anywhere else closes it */}
                    <div onPointerDown={stop} className="absolute" style={{ left: `${CARD.cx}%`, top: `${CARD.cy}%`, width: '88%', height: '35%', transform: `translate(-50%,-50%) rotate(${CARD.tilt}deg)` }} />

                    <div ref={writingRef} onPointerDown={stop} className="absolute flex flex-col" style={{ left: '51.4%', top: '50.2%', width: '53%', height: '19%', transform: `translate(-50%,-50%) rotate(${CARD.tilt}deg)` }}>
                        <div className="flex shrink-0 items-center" style={{ gap: `calc(${sw} * .02)` }}>
                            <button type="button" aria-label="Choose the opening day" onClick={() => setCalendarOpen((value) => !value)} className="fl-cal grid shrink-0 place-items-center rounded-full border-0 bg-[#8a5a2b]/90 p-0 text-[#fff3dc] shadow-[0_4px_8px_rgba(60,30,10,.3)]" style={{ width: `calc(${sw} * .07)`, height: `calc(${sw} * .07)` }}><CalendarDays style={{ width: '52%', height: '52%' }} /></button>
                            <span className="fl-hand whitespace-nowrap leading-tight text-[#5a3a18]" style={{ fontSize: `calc(${sw} * .044)` }}>{openAt ? `Opens on ${prettyDate(openAt)}` : 'Pick the day it opens'}</span>
                        </div>
                        <textarea
                            value={text}
                            disabled={saving}
                            onChange={(event) => setText(event.target.value)}
                            placeholder={focused ? '' : 'Leave a few words for your future self…'}
                            onFocus={() => setFocused(true)}
                            onBlur={() => setFocused(false)}
                            aria-label="Your message"
                            style={{ fontSize: `calc(${sw} * .05)`, lineHeight: 1.15, marginTop: `calc(${sw} * .012)` }}
                            className="fl-hand fl-ta min-h-0 w-full flex-1 resize-none border-0 bg-transparent p-0 text-center text-[#6f4c4f] outline-none"
                        />
                    </div>

                    {calendarOpen && (
                        <div onPointerDown={stop} className="fl-pop absolute z-20 rounded-2xl bg-[#fff6ee] p-3 text-[#4a2f12] shadow-[0_18px_40px_rgba(90,40,50,.45)]" style={{ left: '50%', top: '52%', width: 'min(300px, 82vw)', transform: 'translate(-50%,-50%)' }}>
                            <div className="flex items-center justify-between">
                                <button type="button" aria-label="Previous month" onClick={() => setView(new Date(monthDays.year, monthDays.month - 1, 1))} className="grid size-7 place-items-center rounded-full border-0 bg-[#f3d7df] text-[#7a4455]"><ChevronLeft className="size-4" /></button>
                                <strong className="fl-hand text-[19px]">{new Date(monthDays.year, monthDays.month, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</strong>
                                <button type="button" aria-label="Next month" onClick={() => setView(new Date(monthDays.year, monthDays.month + 1, 1))} className="grid size-7 place-items-center rounded-full border-0 bg-[#f3d7df] text-[#7a4455]"><ChevronRight className="size-4" /></button>
                            </div>
                            <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[10px] font-extrabold text-[#b0707f]">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => <span key={index}>{label}</span>)}</div>
                            <div className="mt-1 grid grid-cols-7 gap-1">
                                {Array.from({ length: monthDays.first }, (_, index) => <span key={`b${index}`} />)}
                                {Array.from({ length: monthDays.count }, (_, index) => {
                                    const key = toKey(new Date(monthDays.year, monthDays.month, index + 1));
                                    const disabled = key < today;
                                    const selected = key === openAt;
                                    return <button key={key} type="button" disabled={disabled} onClick={() => { setOpenAt(key); setCalendarOpen(false); }} className={`aspect-square rounded-full border-0 p-0 text-[12px] font-semibold ${selected ? 'bg-[#c9708f] text-white' : 'bg-transparent hover:bg-[#f3d7df]'} ${disabled ? 'opacity-30' : 'cursor-pointer'}`}>{index + 1}</button>;
                                })}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {[['1 month', 1], ['3 months', 3], ['6 months', 6], ['1 year', 12]].map(([label, months]) => <button key={label} type="button" onClick={() => pickPeriod(months as number)} className="rounded-full border-0 bg-[#f3d7df] px-2.5 py-1 text-[11px] font-bold text-[#7a4455]">{label}</button>)}
                            </div>
                        </div>
                    )}

                    <button type="button" disabled={!canSave} onClick={(event) => { event.stopPropagation(); void save(); }} onPointerDown={stop} className={`fl-save absolute rounded-full border-0 font-bold tracking-wide text-white shadow-[0_10px_20px_rgba(120,50,75,.4)] ${canSave ? 'bg-gradient-to-r from-[#d17d9a] to-[#a95a77]' : 'bg-[#b98a98]/70'}`} style={{ left: '50%', bottom: '2.2%', transform: 'translateX(-50%)', padding: `calc(${sw} * .02) calc(${sw} * .1)`, fontSize: `calc(${sw} * .045)` }}>Save It</button>
                </div>
            </div>

            {scrollBox && (
                <img
                    ref={scrollRef}
                    src={letterScroll}
                    alt=""
                    draggable={false}
                    style={{ position: 'fixed', left: scrollBox.cx, top: scrollBox.cy, width: scrollBox.width, marginLeft: -scrollBox.width / 2, marginTop: -(scrollBox.width * 425 / 843) / 2, opacity: 0, pointerEvents: 'none' }}
                    className="drop-shadow-[0_16px_20px_rgba(90,40,50,.4)]"
                />
            )}

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap');
                .fl-hand{font-family:'Caveat','Segoe Script',cursive;font-weight:600}
                .fl-ta::placeholder{color:#8f6a6d;opacity:1}
                .fl-ta{caret-color:#8a6466}
                .fl-stage{animation:flStageIn .6s cubic-bezier(.2,.8,.2,1) both}
                .fl-save{transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,opacity .4s ease}
                .fl-save:not(:disabled):hover{transform:translateX(-50%) translateY(-3px) scale(1.05) !important}
                .fl-save:disabled{cursor:not-allowed}
                .fl-cal{transition:transform .25s cubic-bezier(.2,.8,.2,1)}
                .fl-cal:hover{transform:scale(1.12) rotate(-6deg)}
                .fl-pop{animation:flPop .3s cubic-bezier(.2,.8,.2,1) both}
                @keyframes flStageIn{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
                @keyframes flPop{from{opacity:0;transform:translate(-50%,-48%) scale(.92)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
                @media (prefers-reduced-motion:reduce){.fl-stage,.fl-pop{animation:none}}
            `}</style>
        </div>,
        document.body,
    );
}
