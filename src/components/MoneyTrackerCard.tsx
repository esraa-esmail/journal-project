import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Loader2, Plus, ReceiptText, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { MoneyJar3D } from './MoneyJar3D';
import moneyBackdrop from './week-modal-bg.jpg';

type Expense = { id: string; expense_date: string; amount: number; note: string | null; created_at: string };
const money = (value: number, currency: string) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
// built from local parts: toISOString() moves the date back a day in time zones ahead of UTC (e.g. Egypt)
const monthEnd = (date: string) => { const [year, month] = date.slice(0, 7).split('-').map(Number); return `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`; };

// the line under the jar on the page; the words ride one slow, soft wave that travels from word to word
const CAPTION = "Track today's money";

// same look as the Month Money Plan screen: uneven "thought bubble" outlines and one field style
const BLOBS = ['30px 22px 32px 24px', '24px 32px 22px 30px', '28px 24px 30px 34px', '34px 26px 24px 30px'];
const FIELD = 'h-10 min-w-0 rounded-xl border border-[#e6ccd2] bg-white/95 px-3 text-sm text-[#4f343d] outline-none shadow-[0_3px_8px_rgba(94,55,70,.2)] transition placeholder:text-[#b99ba3] focus:border-[#b87a8b] focus:ring-2 focus:ring-[#c9989e]/40';

/** `cardBackground` is the same picture the other cards on the page use (the to-do list background). */
export function MoneyTrackerCard({ date, cardBackground }: { date: string; cardBackground?: string }) {
    const [starting, setStarting] = useState(0);
    const [currency, setCurrency] = useState('EGP');
    const [commitmentsTotal, setCommitmentsTotal] = useState(0);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [showToday, setShowToday] = useState(false);
    const [isCompact, setIsCompact] = useState(true);
    const [landed, setLanded] = useState<string | null>(null);
    const [coin, setCoin] = useState<{ key: number; amount: number } | null>(null);
    const [bump, setBump] = useState(false);
    // desktop gets a much bigger jar on the page; phones keep the same size
    const [isWide, setIsWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
    useEffect(() => {
        const query = window.matchMedia('(min-width: 1024px)');
        const update = () => setIsWide(query.matches);
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    const load = useCallback(async () => {
        setLoading(true); setError('');
        const { data: auth } = await supabase.auth.getUser();
        const user = auth.user;
        if (!user) { setError('Please sign in again.'); setLoading(false); return; }
        const first = monthStart(date); const last = monthEnd(date);
        const [summaryResult, expensesResult] = await Promise.all([
            supabase.rpc('get_money_tracker_summary', { target_date: date, week_start: null, week_end: null }),
            supabase.from('daily_expenses').select('id,expense_date,amount,note,created_at').eq('user_id', user.id).gte('expense_date', first).lte('expense_date', last).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
        ]);
        const requestError = summaryResult.error || expensesResult.error;
        if (requestError) setError(requestError.message);
        const summary = summaryResult.data ?? {};
        setStarting(Number(summary.starting_amount ?? 0));
        setCurrency(summary.currency ?? 'EGP');
        setCommitmentsTotal(Number(summary.commitments_total ?? 0));
        setExpenses((expensesResult.data ?? []) as Expense[]);
        setLoading(false);
    }, [date]);

    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        const refresh = () => void load();
        window.addEventListener('money-plan-updated', refresh);
        return () => window.removeEventListener('money-plan-updated', refresh);
    }, [load]);

    // the display font is shared with the Money Plan screen and loaded only once
    useEffect(() => {
        const id = 'ms-chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id; link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&display=swap';
        document.head.appendChild(link);
    }, []);

    // Escape closes the open screen
    useEffect(() => {
        if (isCompact) return;
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsCompact(true); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isCompact]);

    const available = Math.max(starting, 0);
    const todayExpenses = useMemo(() => expenses.filter(item => item.expense_date === date), [expenses, date]);
    const earlierExpenses = useMemo(() => expenses.filter(item => item.expense_date !== date), [expenses, date]);
    const todaySpent = useMemo(() => todayExpenses.reduce((sum, item) => sum + Number(item.amount), 0), [todayExpenses]);
    const monthSpent = useMemo(() => expenses.reduce((sum, item) => sum + Number(item.amount), 0), [expenses]);
    const monthOutflow = monthSpent + commitmentsTotal;
    const remaining = available - monthOutflow;

    async function addExpense() {
        const value = Number(amount); const cleanNote = note.trim();
        if (!cleanNote || value <= 0 || saving) return;
        setSaving(true); setError('');
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) { setError('Please sign in again.'); setSaving(false); return; }
        const { data, error: insertError } = await supabase.from('daily_expenses').insert({ user_id: auth.user.id, expense_date: date, amount: value, note: cleanNote }).select('id,expense_date,amount,note,created_at').single();
        if (insertError) setError(insertError.message);
        else {
            const row = data as Expense;
            setExpenses(current => [row, ...current]); setAmount(''); setNote('');
            // show the new line settling into today's list
            setShowToday(true); setLanded(row.id); window.setTimeout(() => setLanded(null), 1000);
            // a coin drops into the jar and the jar wobbles
            setCoin({ key: Date.now(), amount: value }); setBump(true); window.setTimeout(() => setBump(false), 900);
        }
        setSaving(false);
    }
    async function removeExpense(expense: Expense) {
        const previous = expenses; setExpenses(current => current.filter(item => item.id !== expense.id));
        const { error: deleteError } = await supabase.from('daily_expenses').delete().eq('id', expense.id);
        if (deleteError) { setExpenses(previous); setError(deleteError.message); }
    }

    const compact = (
        <section className="relative cursor-pointer overflow-hidden rounded-[22px] border border-white/70 bg-white/55 p-4 shadow-[0_10px_26px_rgba(91,39,52,.10)] lg:flex lg:flex-col lg:justify-center transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_rgba(91,39,52,.18)] sm:p-5" style={cardBackground ? { backgroundImage: `url(${cardBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
            <button type="button" onClick={() => setIsCompact(false)} className="block w-full" aria-label="Open daily money tracker">
                <span className="mtc-caption mb-1 block px-2 text-center" aria-hidden="true">{CAPTION.split(' ').map((word, index) => <span key={index} className="mtc-wave-word" style={{ animationDelay: `${-index * 0.45}s` }}>{word}</span>)}</span>
                <MoneyJar3D remaining={remaining} available={available} currency={currency} loading={loading} size={isWide ? 280 : 150} />
                <span className="mtc-hint" aria-hidden="true"><Plus className="size-5" /></span>
            </button>
            <style>{`
                @keyframes mtcWave { 0%, 100% { transform: translateY(2px); } 50% { transform: translateY(-3px); } }
                /* same font and colour as the other headings on the page (the page passes them in --wk-heading-font) */
                .mtc-caption { font-family: var(--wk-heading-font, 'Chewy','Segoe Script',cursive); font-weight: 400; letter-spacing: .04em; font-size: 1.7rem; line-height: 1.25; color: #c96f91; text-wrap: balance; }
                .mtc-wave-word { display: inline-block; margin: 0 .16em; will-change: transform; animation: mtcWave 3.6s cubic-bezier(.37,0,.63,1) infinite; }
                @keyframes mtcPing { 0% { transform: scale(1); opacity: .75; } 80%, 100% { transform: scale(1.9); opacity: 0; } }
                @keyframes mtcNudge { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
                /* a pulsing "+" in the corner tells a first-time visitor the card can be pressed to add spending */
                .mtc-hint { position: absolute; right: 12px; bottom: 12px; z-index: 5; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 9999px; color: #fff; background: linear-gradient(180deg,#e9a0bb,#c96f91); box-shadow: inset 0 3px 6px rgba(255,255,255,.35), inset 0 -6px 10px rgba(0,0,0,.12), 0 8px 16px rgba(150,60,90,.32); animation: mtcNudge 2s ease-in-out infinite; pointer-events: none; }
                .mtc-hint::after { content: ''; position: absolute; inset: 0; border-radius: 9999px; border: 2px solid #d9779b; animation: mtcPing 2s ease-out infinite; }
                @media (prefers-reduced-motion: reduce) { .mtc-wave-word, .mtc-hint, .mtc-hint::after { animation: none; } }
            `}</style>
        </section>
    );

    // today's total is the sum of the amounts written today (0 when nothing was written)
    const stats: Array<[string, number]> = [['Spent today', todaySpent], ['Remaining', remaining]];

    const screen = (
        // A see-through dimmed, blurred layer over the page, with the tracker on a card whose background is the pink picture.
        // Mounted on <body> so no button or bar of the page can sit above it. Pressing outside the card closes it.
        <div className="mtc-fade fixed inset-0 z-[2147483000] overflow-y-auto overscroll-contain bg-[#3a222c]/50 backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <div className="relative flex min-h-full items-center justify-center px-4 py-3" onPointerDown={event => { if (event.target === event.currentTarget) setIsCompact(true); }}>
                <div tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="money-tracker-title" className="mtc-card w-full max-w-[580px] rounded-[32px] border border-white/70 bg-[#fbe9ee] bg-cover bg-center bg-no-repeat p-5 shadow-[0_24px_70px_rgba(40,15,25,.45)] outline-none" style={{ backgroundImage: `url(${moneyBackdrop})` }}>
                    <section className="mtc relative mx-auto w-full min-w-0 pb-4 text-[#5a3441]">
                        <style>{`
                @keyframes mtcRise { 0% { opacity: 0; transform: translateY(34px) scale(.9); } 100% { opacity: 1; transform: none; } }
                @keyframes mtcCard { 0% { opacity: 0; transform: translateY(40px) scale(.94); } 100% { opacity: 1; transform: none; } }
                @keyframes mtcFade { from { opacity: 0; } to { opacity: 1; } }
                @keyframes mtcLand { 0% { opacity: 0; transform: translateY(-26px) scale(.9) rotate(-2deg); } 55% { opacity: 1; transform: translateY(3px) scale(1.04); } 100% { opacity: 1; transform: none; } }
                @keyframes mtcFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
                @keyframes mtcGlow { 0%, 100% { opacity: .35; transform: scale(.9); } 50% { opacity: .8; transform: scale(1.08); } }
                @keyframes mtcSpark { 0%, 100% { opacity: 0; transform: scale(.3) rotate(0deg); } 50% { opacity: 1; transform: scale(1) rotate(45deg); } }
                @keyframes mtcBump { 0% { transform: none; } 25% { transform: scale(1.07,.93); } 50% { transform: scale(.95,1.06) rotate(-2deg); } 75% { transform: scale(1.03,.98) rotate(1.5deg); } 100% { transform: none; } }
                @keyframes mtcCoin { 0% { opacity: 0; transform: translate(-50%,-34px) rotateY(0deg) scale(.8); } 15% { opacity: 1; } 70% { opacity: 1; transform: translate(-50%,64px) rotateY(540deg) scale(1); } 100% { opacity: 0; transform: translate(-50%,92px) rotateY(720deg) scale(.7); } }
                @keyframes mtcSpent { 0% { opacity: 0; transform: translate(-50%,0) scale(.8); } 20% { opacity: 1; transform: translate(-50%,-10px) scale(1.1); } 100% { opacity: 0; transform: translate(-50%,-52px) scale(1); } }
                .mtc-float { animation: mtcFloat 4s ease-in-out infinite; }
                .mtc-bump { animation: mtcBump .8s cubic-bezier(.34,1.4,.64,1); transform-origin: 50% 90%; }
                .mtc-glow { position: absolute; left: 6%; right: 6%; top: 16%; bottom: 10%; border-radius: 9999px; background: radial-gradient(closest-side, rgba(255,184,214,.9), rgba(255,184,214,0)); filter: blur(8px); animation: mtcGlow 3.6s ease-in-out infinite; pointer-events: none; }
                .mtc-spark { position: absolute; z-index: 2; width: 12px; height: 12px; background: #fff; clip-path: polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%); filter: drop-shadow(0 0 4px rgba(255,150,190,.9)); animation: mtcSpark 2.8s ease-in-out infinite; pointer-events: none; }
                .mtc-coin { position: absolute; z-index: 3; left: 50%; top: 4%; width: 24px; height: 24px; border-radius: 9999px; background: radial-gradient(circle at 35% 30%, #fff3b0, #f5c451 55%, #d99a20); border: 2px solid #e8b13a; box-shadow: 0 3px 6px rgba(150,90,20,.35); animation: mtcCoin 1s ease-in both; pointer-events: none; }
                .mtc-spent { position: absolute; z-index: 3; left: 50%; top: 0; white-space: nowrap; font-size: 13px; color: #c2284f; text-shadow: 0 1px 0 rgba(255,255,255,.9); animation: mtcSpent 1.3s ease-out both; pointer-events: none; }
                .mtc-rise { animation: mtcRise .7s cubic-bezier(.34,1.45,.64,1) both; }
                .mtc-card { animation: mtcCard .5s cubic-bezier(.22,.8,.25,1) both; }
                .mtc-fade { animation: mtcFade .35s ease-out both; }
                .mtc-land { animation: mtcLand .7s cubic-bezier(.34,1.4,.64,1) both; }
                @media (prefers-reduced-motion: reduce) { .mtc-rise, .mtc-card, .mtc-fade, .mtc-land, .mtc-float, .mtc-bump, .mtc-glow, .mtc-spark { animation: none!important; } .mtc-coin, .mtc-spent { display: none; } }

                .mtc { container-type: inline-size; box-sizing: border-box; width: 100%; max-width: 100%; }
                .mtc *, .mtc *::before, .mtc *::after { box-sizing: border-box; }
                .mtc-pink { font-family: 'Chewy','Segoe Script',cursive; font-weight: 400; color: #b5527a; text-shadow: 0 2px 0 rgba(255,255,255,.9), 0 5px 10px rgba(181,82,122,.22); margin: 0; line-height: 1; }
                .mtc-title { font-size: clamp(1.7rem, 7cqi, 2.4rem); }
                .mtc-light { color: #5a3441; text-shadow: 0 1px 0 rgba(255,255,255,.75); }

                /* soft pink "thought" bubbles with an uneven outline */
                .mtc-bubble { background: linear-gradient(180deg,#e8d6db 0%,#e3cbd3 55%,#df7aa0 100%); color: #4a2f38; border-radius: var(--blob, 28px);
                    box-shadow: inset 0 3px 5px rgba(255,255,255,.55), inset 0 -6px 10px rgba(214,70,120,.4), 0 6px 12px rgba(150,60,90,.28); }
                /* round gradient buttons */
                .mtc-orb { display: grid; place-items: center; border-radius: 9999px; color: #fff; border: 0; cursor: pointer;
                    box-shadow: inset 0 3px 6px rgba(255,255,255,.35), inset 0 -8px 12px rgba(0,0,0,.18), 0 8px 16px rgba(120,50,80,.32); transition: transform .15s; }
                .mtc-orb:hover { transform: scale(1.06); }
                .mtc-orb:disabled { opacity: .45; cursor: default; transform: none; }
                .mtc-orb-green { background: linear-gradient(180deg,#7fcaa8,#3d8f73); }
                .mtc-orb-red { background: linear-gradient(180deg,#e69a7c,#c8453c); }

                .mtc-top { display: grid; grid-template-columns: minmax(0,1fr); gap: .5rem; align-items: center; min-width: 0; }
                .mtc-stats { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .6rem; min-width: 0; }
                .mtc-form { display: grid; grid-template-columns: minmax(0,1fr) 48px; gap: .5rem; min-width: 0; align-items: center; }
                .mtc-form > :first-child { grid-column: 1 / -1; }
                .mtc-list { display: grid; grid-template-columns: minmax(0,1fr); gap: .5rem; min-width: 0; }
                @container (min-width: 480px) { .mtc-list { grid-template-columns: repeat(2, minmax(0,1fr)); } }
                @container (min-width: 520px) {
                    .mtc-top { grid-template-columns: 150px minmax(0,1fr); gap: 1rem; }
                    .mtc-form { grid-template-columns: 150px minmax(0,1fr) 48px; }
                    .mtc-form > :first-child { grid-column: auto; }
                }
            `}</style>

                        <button type="button" onClick={() => setIsCompact(true)} className="mtc-orb mtc-orb-red absolute right-0 top-0 z-20 size-10" aria-label="Close money tracker"><X className="size-5" /></button>

                        <header className="mtc-rise pr-12" style={{ animationDelay: '250ms' }}>
                            <h2 id="money-tracker-title" className="mtc-pink mtc-title">Daily Money Tracker</h2>
                            <p className="mtc-light m-0 mt-1.5 text-[13px] font-bold">What you spent, and what's left</p>
                        </header>

                        <div className="mtc-top mt-2">
                            <div className="mtc-rise relative mx-auto w-full max-w-[150px]" style={{ animationDelay: '380ms' }}>
                                <div className="mtc-glow" aria-hidden="true" />
                                <div className={`relative z-[1] ${bump ? 'mtc-bump' : ''}`}><div className="mtc-float"><MoneyJar3D remaining={remaining} available={available} currency={currency} loading={loading} size={140} /></div></div>
                                {[['6%', '18%', '0s'], ['86%', '30%', '.9s'], ['12%', '62%', '1.7s'], ['82%', '70%', '2.2s']].map(([left, top, delay]) => <i key={`${left}${top}`} className="mtc-spark" aria-hidden="true" style={{ left, top, animationDelay: delay }} />)}
                                {coin && <span key={`coin${coin.key}`} className="mtc-coin" aria-hidden="true" />}
                                {coin && <b key={`spent${coin.key}`} className="mtc-spent" aria-hidden="true">-{money(coin.amount, currency)}</b>}
                            </div>
                            <div className="mtc-rise min-w-0" style={{ animationDelay: '500ms' }}>
                                <div className="mtc-stats">
                                    {stats.map(([label, value], index) => <div key={label} className="mtc-bubble mtc-rise grid min-h-[54px] min-w-0 place-content-center px-3 py-2 text-center" style={{ '--blob': BLOBS[index % BLOBS.length], animationDelay: `${650 + index * 120}ms` } as CSSProperties}><span className="block text-[10px] font-bold uppercase tracking-wide text-[#8c5b6a]">{label}</span><b className={`block min-w-0 truncate text-sm tabular-nums ${label === 'Remaining' && remaining < 0 ? 'text-[#c2284f]' : 'text-[#4a2f38]'}`}>{money(value, currency)}</b></div>)}
                                </div>
                            </div>
                        </div>

                        <section className="mtc-rise mt-3 min-w-0" style={{ animationDelay: '900ms' }}>
                            <h3 className="mtc-pink text-[1.6rem]">New spending</h3>
                            <div className="mtc-form mt-2">
                                <input type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addExpense(); }} placeholder="Amount" aria-label="Expense amount" className={FIELD} />
                                <input value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addExpense(); }} placeholder="Spent on..." aria-label="Spent on" className={FIELD} />
                                <button type="button" onClick={() => void addExpense()} disabled={saving || !note.trim() || Number(amount) <= 0} className="mtc-orb mtc-orb-green size-12" aria-label="Add expense">{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-5" />}</button>
                            </div>
                            {error && <p className="mtc-light mt-2 text-center text-xs font-bold text-[#c2284f]" role="alert">{error}</p>}

                            <button type="button" onClick={() => setShowToday(v => !v)} aria-expanded={showToday} className="mtc-bubble mt-3 flex w-full items-center gap-3 px-4 py-2.5 text-left" style={{ '--blob': BLOBS[0] } as CSSProperties}>
                                <ReceiptText className="size-5 shrink-0 text-[#963547]" />
                                <span className="flex-1 text-sm font-bold">Today's spending · {todayExpenses.length}</span>
                                <ChevronDown className={`size-4 transition ${showToday ? 'rotate-180' : ''}`} />
                            </button>
                            <div className={`grid transition-[grid-template-rows] duration-300 ${showToday ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                                <div className="overflow-hidden">
                                    <div className="mtc-list pt-2">
                                        {todayExpenses.length === 0 ? <p className="mtc-light m-0 py-3 text-center text-xs font-bold italic">No spending recorded today.</p> : todayExpenses.map((expense, index) => <ExpenseRow key={expense.id} expense={expense} currency={currency} blob={BLOBS[index % BLOBS.length]} landed={landed === expense.id} onDelete={removeExpense} />)}
                                    </div>
                                </div>
                            </div>
                            {earlierExpenses.length > 0 && <p className="mtc-light m-0 mt-3 text-center text-xs font-bold">Earlier this month: {money(earlierExpenses.reduce((s, i) => s + Number(i.amount), 0), currency)}</p>}
                        </section>
                    </section>
                </div>
            </div>
        </div>
    );

    return <>
        {compact}
        {!isCompact && (typeof document === 'undefined' ? screen : createPortal(screen, document.body))}
    </>;
}

function ExpenseRow({ expense, currency, blob, landed, onDelete }: { expense: Expense; currency: string; blob: string; landed: boolean; onDelete: (expense: Expense) => void }) {
    return <div className={`mtc-bubble flex min-h-[46px] min-w-0 items-center gap-2 px-3.5 py-1.5 text-xs ${landed ? 'mtc-land' : 'mtc-rise'}`} style={{ '--blob': blob } as CSSProperties}><span className="min-w-0 flex-1 break-words text-[13px] font-bold">{expense.note || 'Expense'}</span><b className="max-w-[42%] shrink-0 truncate tabular-nums">{money(expense.amount, currency)}</b><button type="button" onClick={() => void onDelete(expense)} className="grid size-8 shrink-0 place-items-center rounded-full text-[#a43b48] transition hover:bg-white/50" aria-label="Delete expense"><Trash2 className="size-4" /></button></div>;
}
