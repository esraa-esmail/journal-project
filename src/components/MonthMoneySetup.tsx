import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useJournalYear } from '../lib/journalYear';
import { MoneyJar3D, formatMoney } from './MoneyJar3D';
import moneyBackdrop from './week-modal-bg.jpg';

type Commitment = { id: string; title: string; amount: number };
type ExpenseAmount = { amount: number | string };

const isValidAmount = (value: number) => Number.isFinite(value) && value >= 0;

// round to 2 decimals so sums of decimal amounts don't show 0.30000000000000004
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

// first day of the following month, e.g. 2026-12-01 -> 2027-01-01
function nextMonthKey(key: string) {
    const [year, month] = key.split('-').map(Number);
    return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

// Supabase returns at most 1000 rows per request, so read the month in pages instead of silently truncating the total.
async function sumExpenses(from: string, to: string) {
    const PAGE = 1000;
    let total = 0;
    for (let offset = 0; ; offset += PAGE) {
        const { data, error } = await supabase.from('daily_expenses').select('amount').gte('expense_date', from).lt('expense_date', to).order('expense_date').order('id').range(offset, offset + PAGE - 1);
        if (error) throw error;
        const rows = (data ?? []) as ExpenseAmount[];
        total += rows.reduce((sum, item) => sum + Number(item.amount), 0);
        if (rows.length < PAGE) break;
    }
    return cents(total);
}

// the real error goes to the console; the person sees a short, friendly message
function errorText(error: unknown) {
    console.error('[MonthMoneySetup]', error);
    return 'Something went wrong, please try again.';
}

// uneven outlines, so the bubbles look hand-made like the thoughts screen
const BLOBS = ['30px 22px 32px 24px', '24px 32px 22px 30px', '28px 24px 30px 34px', '34px 26px 24px 30px'];

// one look for every field on this page: white, small, with a clear but small shadow
// the white pill that holds a number input and its save button (available amount, savings goal)
const PILL = 'mt-2 flex min-w-0 items-center rounded-full bg-white p-1.5 pl-4 border border-[#ecd5db] shadow-[0_8px_20px_rgba(150,60,90,.22)] focus-within:ring-2 focus-within:ring-[#e6a0b8]/70';

const FIELD = 'h-10 min-w-0 rounded-xl border border-[#e6ccd2] bg-white/95 px-3 text-sm text-[#4f343d] outline-none shadow-[0_3px_8px_rgba(94,55,70,.2)] transition placeholder:text-[#b99ba3] focus:border-[#b87a8b] focus:ring-2 focus:ring-[#c9989e]/40';


// The money screen: a card on the dimmed, blurred page, with the available amount, the savings goal and the fixed commitments.
export function MonthMoneySetup({ month, onClose }: { month: string; onClose: () => void }) {
    const monthKey = `${month.slice(0, 7)}-01`;
    // a past year is view only
    const { isArchive } = useJournalYear();
    const [amount, setAmount] = useState('');
    const [savedAmount, setSavedAmount] = useState(0);
    const [goal, setGoal] = useState('');
    const [planExists, setPlanExists] = useState(false);
    const [savingGoal, setSavingGoal] = useState(false);
    const goalDirty = useRef(false);
    const [currency, setCurrency] = useState('EGP');
    const [commitments, setCommitments] = useState<Commitment[]>([]);
    const [expensesTotal, setExpensesTotal] = useState(0);
    const [hasCommitments, setHasCommitments] = useState(false);
    const [title, setTitle] = useState('');
    const [fixedAmount, setFixedAmount] = useState('');
    const [savingPlan, setSavingPlan] = useState(false);
    const [savingCommitment, setSavingCommitment] = useState(false);
    const [message, setMessage] = useState('');
    const [loaded, setLoaded] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const loadId = useRef(0);
    const hydratedMonth = useRef<string | null>(null);
    const amountDirty = useRef(false);
    const removing = useRef(new Set<string>());
    const messageTimer = useRef<number | undefined>(undefined);

    const showMessage = useCallback((text: string, autoClear = true) => {
        window.clearTimeout(messageTimer.current);
        setMessage(text);
        if (text && autoClear) messageTimer.current = window.setTimeout(() => setMessage(''), 3000);
    }, []);
    useEffect(() => () => window.clearTimeout(messageTimer.current), []);

    // the display font is loaded once, not re-imported by an inline <style> every time the screen opens
    useEffect(() => {
        const id = 'ms-chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id; link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&display=swap';
        document.head.appendChild(link);
    }, []);

    const notify = useCallback((type: 'fill' | 'spend') => {
        // `source` lets this component ignore its own event instead of reloading (and overwriting what the person is typing)
        window.dispatchEvent(new CustomEvent('money-plan-updated', { detail: { type, month: monthKey, source: 'setup' } }));
    }, [monthKey]);

    const load = useCallback(async () => {
        const id = ++loadId.current; // a newer load makes any older, slower response ignored
        if (hydratedMonth.current !== monthKey) setLoaded(false);
        try {
            const [planFirst, commitmentsRes, spent] = await Promise.all([
                supabase.from('monthly_money_plans').select('starting_amount,currency,savings_goal').eq('plan_month', monthKey).maybeSingle(),
                supabase.from('monthly_money_commitments').select('id,title,amount').eq('plan_month', monthKey).order('position').order('created_at'),
                sumExpenses(monthKey, nextMonthKey(monthKey)),
            ]);
            // before the savings-goal column exists, read the plan without it
            const planRes = planFirst.error ? await supabase.from('monthly_money_plans').select('starting_amount,currency').eq('plan_month', monthKey).maybeSingle() : planFirst;
            if (planRes.error) throw planRes.error;
            if (commitmentsRes.error) throw commitmentsRes.error;
            if (id !== loadId.current) return;
            const plan = planRes.data as { starting_amount?: number | string; currency?: string; savings_goal?: number | string } | null;
            const starting = Number(plan?.starting_amount ?? 0);
            const next = ((commitmentsRes.data ?? []) as Commitment[]).map(item => ({ ...item, amount: Number(item.amount) }));
            const firstForMonth = hydratedMonth.current !== monthKey;
            hydratedMonth.current = monthKey;
            if (firstForMonth) { amountDirty.current = false; goalDirty.current = false; }
            setPlanExists(!!plan);
            if (!goalDirty.current) setGoal(plan?.savings_goal ? String(Number(plan.savings_goal)) : '');
            if (!amountDirty.current) setAmount(plan ? String(starting) : '');
            setSavedAmount(starting);
            setCurrency(plan?.currency ?? 'EGP');
            setCommitments(next);
            // a later refresh never closes a form the person is filling in
            setHasCommitments(current => (firstForMonth ? next.length > 0 : current || next.length > 0));
            setExpensesTotal(spent);
            setLoadError(false);
            setLoaded(true);
        } catch (error) {
            if (id !== loadId.current) return;
            // not marked as loaded: saving stays disabled so a failed read can never be overwritten with zeros
            setLoadError(true);
            showMessage(errorText(error), false);
        }
    }, [monthKey, showMessage]);

    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        const refresh = (event: Event) => {
            if ((event as CustomEvent).detail?.source === 'setup') return;
            void load();
        };
        window.addEventListener('money-plan-updated', refresh);
        return () => window.removeEventListener('money-plan-updated', refresh);
    }, [load]);

    // while the money screen is open: the page behind it does not scroll, Esc closes it, Tab stays inside it,
    // and focus goes back to where it was when it closes
    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        const previousFocus = document.activeElement as HTMLElement | null;
        document.body.style.overflow = 'hidden';
        // focus the card without letting the browser scroll it into view, and always open at the very top
        cardRef.current?.focus({ preventScroll: true });
        scrollRef.current?.scrollTo({ top: 0 });
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') { onCloseRef.current?.(); return; }
            if (event.key !== 'Tab') return;
            const card = cardRef.current;
            if (!card) return;
            const focusable = Array.from(card.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'));
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;
            if (event.shiftKey && (active === first || active === card)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
        };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
            previousFocus?.focus?.();
        };
    }, []);

    // A tap outside the card closes the screen. It is judged on release (pointerup) and only if the finger/mouse barely moved,
    // so starting a scroll on the dimmed area does not close it. Caught on the window in the capture phase, and the click that
    // follows is swallowed so nothing underneath gets it.
    useEffect(() => {
        let start: { x: number; y: number } | null = null;
        const isOutside = (target: EventTarget | null) => {
            const card = cardRef.current;
            return !!card && !card.contains(target as Node);
        };
        const onDown = (event: PointerEvent) => {
            start = event.button === 0 && isOutside(event.target) ? { x: event.clientX, y: event.clientY } : null;
        };
        const onUp = (event: PointerEvent) => {
            if (!start) return;
            const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8;
            start = null;
            if (moved || !isOutside(event.target)) return;
            const swallow = (clickEvent: Event) => { clickEvent.stopPropagation(); clickEvent.preventDefault(); };
            window.addEventListener('click', swallow, true);
            window.setTimeout(() => window.removeEventListener('click', swallow, true), 400);
            onCloseRef.current?.();
        };
        const onCancel = () => { start = null; };
        window.addEventListener('pointerdown', onDown, true);
        window.addEventListener('pointerup', onUp, true);
        window.addEventListener('pointercancel', onCancel, true);
        return () => {
            window.removeEventListener('pointerdown', onDown, true);
            window.removeEventListener('pointerup', onUp, true);
            window.removeEventListener('pointercancel', onCancel, true);
        };
    }, []);

    const commitmentsTotal = useMemo(() => cents(commitments.reduce((sum, item) => sum + Number(item.amount), 0)), [commitments]);
    const remaining = cents(savedAmount - commitmentsTotal - expensesTotal);

    async function savePlan() {
        if (isArchive || savingPlan || !loaded) return;
        if (amount.trim() === '') { showMessage('Enter the available amount first', false); return; }
        const value = Number(amount);
        if (!isValidAmount(value)) { showMessage('Enter a valid amount', false); return; }
        const rounded = cents(value);
        setSavingPlan(true); showMessage('');
        try {
            const { error } = await supabase.rpc('save_month_money_plan', { target_month: monthKey, target_amount: rounded, target_currency: currency });
            if (error) throw error;
            amountDirty.current = false;
            setSavedAmount(rounded); setAmount(String(rounded));
            setPlanExists(true);
            showMessage('Saved ✓');
            notify('fill');
        } catch (error) {
            showMessage(errorText(error), false);
        } finally {
            setSavingPlan(false);
        }
    }

    // how much the person wants to keep this month: the overview shows a sticker when what is left reaches it
    async function saveGoal() {
        if (isArchive || savingGoal || !loaded) return;
        if (!planExists) { showMessage('Save the available amount first', false); return; }
        const value = goal.trim() === '' ? 0 : Number(goal);
        if (!isValidAmount(value)) { showMessage('Enter a valid amount', false); return; }
        const rounded = cents(value);
        setSavingGoal(true); showMessage('');
        try {
            const { data, error } = await supabase.from('monthly_money_plans').update({ savings_goal: rounded }).eq('plan_month', monthKey).select('plan_month');
            if (error) throw error;
            // an update that matched no row must not look like a success
            if (!data || data.length === 0) throw new Error('The plan row was not updated');
            goalDirty.current = false;
            setGoal(rounded ? String(rounded) : '');
            showMessage('Saved ✓');
            notify('fill');
        } catch (error) {
            showMessage(errorText(error), false);
        } finally {
            setSavingGoal(false);
        }
    }

    async function saveCommitment() {
        const value = cents(Number(fixedAmount));
        if (isArchive || savingCommitment || !loaded || !title.trim() || !Number.isFinite(value) || value <= 0) return;
        setSavingCommitment(true); showMessage('');
        const savedTitle = title.trim();
        try {
            const { data, error } = await supabase.rpc('add_month_money_commitment', { target_month: monthKey, target_title: savedTitle, target_amount: value });
            if (error) throw error;
            setCommitments(current => [...current, { id: String(data), title: savedTitle, amount: value }]);
            setTitle(''); setFixedAmount('');
            showMessage('Saved ✓');
            notify('spend');
        } catch (error) {
            showMessage(errorText(error), false);
        } finally {
            setSavingCommitment(false);
        }
    }

    async function removeCommitment(item: Commitment) {
        if (isArchive || removing.current.has(item.id)) return; // ignore double taps
        removing.current.add(item.id);
        const index = commitments.findIndex(value => value.id === item.id);
        setCommitments(current => current.filter(value => value.id !== item.id));
        try {
            const { error } = await supabase.rpc('delete_month_money_commitment', { target_id: item.id });
            if (error) throw error;
            notify('fill');
        } catch (error) {
            // put back only this item, not a stale copy of the whole list
            setCommitments(current => {
                if (current.some(value => value.id === item.id)) return current;
                const copy = [...current];
                copy.splice(Math.min(Math.max(index, 0), copy.length), 0, item);
                return copy;
            });
            showMessage(errorText(error), false);
        } finally {
            removing.current.delete(item.id);
        }
    }

    const monthLabel = new Date(`${monthKey}T12:00:00`).toLocaleDateString('en', { month: 'long' });

    const screen = (
        // The whole money screen lives here: a see-through dimmed, blurred layer over the page below (like the Thoughts modal),
        // and the plan sits on a card whose background is the pink picture. Pressing anywhere outside the card closes it. No visible scrollbar.
        <div ref={scrollRef} className="money-fade fixed inset-0 z-[2147483000] overflow-y-auto overscroll-contain bg-[#3a222c]/50 backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <div className="relative flex min-h-full items-center justify-center px-4 py-3">
                <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="money-setup-title" className="money-card outline-none w-full max-w-[580px] rounded-[32px] border border-white/70 bg-[#fbe9ee] bg-cover bg-center bg-no-repeat p-5 shadow-[0_24px_70px_rgba(40,15,25,.45)]" style={{ backgroundImage: `url(${moneyBackdrop})` }}>
                    <section className="money-setup relative mx-auto w-full min-w-0 pb-4 text-[#5a3441]">
                        <style>{`
                @keyframes moneyRise { 0% { opacity: 0; transform: translateY(34px) scale(.9); } 100% { opacity: 1; transform: none; } }
                @keyframes moneyCard { 0% { opacity: 0; transform: translateY(40px) scale(.94); } 100% { opacity: 1; transform: none; } }
                @keyframes moneyFade { from { opacity: 0; } to { opacity: 1; } }
                .money-rise { animation: moneyRise .7s cubic-bezier(.34,1.45,.64,1) both; }
                .money-card { animation: moneyCard .5s cubic-bezier(.22,.8,.25,1) both; }
                .money-fade { animation: moneyFade .35s ease-out both; }
                @media (prefers-reduced-motion: reduce) { .money-rise, .money-card, .money-fade { animation: none!important; } }

                .money-setup { container-type: inline-size; box-sizing: border-box; width: 100%; max-width: 100%; }
                .money-setup *, .money-setup *::before, .money-setup *::after { box-sizing: border-box; }
                .ms-pink { font-family: 'Chewy','Segoe Script',cursive; font-weight: 400; color: #b5527a; text-shadow: 0 2px 0 rgba(255,255,255,.9), 0 5px 10px rgba(181,82,122,.22); margin: 0; line-height: 1; }
                .ms-title { font-size: clamp(1.7rem, 7cqi, 2.4rem); }
                .ms-light { color: #5a3441; text-shadow: 0 1px 0 rgba(255,255,255,.75); }

                /* soft pink "thought" bubbles with an uneven outline */
                .ms-bubble { background: linear-gradient(180deg,#e8d6db 0%,#e3cbd3 55%,#df7aa0 100%); color: #4a2f38; border-radius: var(--blob, 28px);
                    box-shadow: inset 0 3px 5px rgba(255,255,255,.55), inset 0 -6px 10px rgba(214,70,120,.4), 0 6px 12px rgba(150,60,90,.28); }
                /* round gradient buttons, like Do / Plan / Dream */
                .ms-orb { display: grid; place-items: center; border-radius: 9999px; color: #fff; border: 0; cursor: pointer;
                    box-shadow: inset 0 3px 6px rgba(255,255,255,.35), inset 0 -8px 12px rgba(0,0,0,.18), 0 8px 16px rgba(120,50,80,.32); transition: transform .15s; }
                .ms-orb:hover { transform: scale(1.06); }
                .ms-orb:disabled { opacity: .45; cursor: default; transform: none; }
                .ms-orb-purple { background: linear-gradient(180deg,#c79be0,#8e44a8); }
                .ms-orb-green { background: linear-gradient(180deg,#7fcaa8,#3d8f73); }
                .ms-orb-red { background: linear-gradient(180deg,#e69a7c,#c8453c); }

                .ms-top { display: grid; grid-template-columns: minmax(0,1fr); gap: .5rem; align-items: center; min-width: 0; }
                .ms-stats { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .6rem; min-width: 0; }
                .ms-form { display: grid; grid-template-columns: minmax(0,1fr) 48px; gap: .5rem; min-width: 0; align-items: center; }
                .ms-form > :first-child { grid-column: 1 / -1; }
                .ms-list { display: grid; grid-template-columns: minmax(0,1fr); gap: .5rem; min-width: 0; }
                @container (max-width: 339px) { .ms-stats { grid-template-columns: minmax(0,1fr); } }
                @container (min-width: 420px) { .ms-stats { grid-template-columns: repeat(3, minmax(0,1fr)); } }
                @container (min-width: 480px) { .ms-list { grid-template-columns: repeat(2, minmax(0,1fr)); } }
                @container (min-width: 700px) { .ms-list { grid-template-columns: repeat(3, minmax(0,1fr)); } }
                @container (min-width: 520px) {
                    .ms-top { grid-template-columns: 150px minmax(0,1fr); gap: 1rem; }
                    .ms-form { grid-template-columns: minmax(0,1fr) 150px 48px; }
                    .ms-form > :first-child { grid-column: auto; }
                }
            `}</style>

                        <button type="button" onClick={onClose} className="ms-orb ms-orb-red absolute right-0 top-0 z-20 size-10" aria-label="Close money tracker"><X className="size-5" /></button>

                        <header className="money-rise pr-12" style={{ animationDelay: '250ms' }}>
                            <h2 id="money-setup-title" className="ms-pink ms-title">{monthLabel} Money Plan</h2>
                            <p className="ms-light m-0 mt-1.5 text-[13px] font-bold">Set what you have, then add your fixed bills</p>
                        </header>

                        <div className="ms-top mt-2">
                            <div className="money-rise relative mx-auto w-full max-w-[150px]" style={{ animationDelay: '380ms' }}>
                                <MoneyJar3D remaining={remaining} available={savedAmount} currency={currency} loading={!loaded} size={140} dropOnLoad />
                            </div>

                            <div className="money-rise min-w-0" style={{ animationDelay: '500ms' }}>
                                <label htmlFor="money-setup-amount" className="ms-light block text-sm font-bold">Available this month</label>
                                <div className={PILL}>
                                    <input id="money-setup-amount" readOnly={isArchive} type="number" min="0" inputMode="decimal" value={amount} onChange={event => { amountDirty.current = true; setAmount(event.target.value); }} onKeyDown={event => { if (event.key === 'Enter') void savePlan(); }} className="h-10 min-w-0 flex-1 bg-transparent text-lg font-bold tabular-nums text-[#493038] outline-none" aria-label="Available amount" />
                                    <span className="px-2 text-xs font-bold text-[#9b6171]">{currency}</span>
                                    {!isArchive && <button type="button" onClick={() => void savePlan()} disabled={savingPlan || !loaded} className="ms-orb ms-orb-purple size-10 shrink-0" aria-label="Save available amount">{savingPlan ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-5" />}</button>}
                                </div>

                                <label htmlFor="money-setup-goal" className="ms-light mt-3 block text-sm font-bold">How much do you want to save this month?</label>
                                <div className={PILL}>
                                    <input id="money-setup-goal" readOnly={isArchive} type="number" min="0" inputMode="decimal" value={goal} onChange={event => { goalDirty.current = true; setGoal(event.target.value); }} onKeyDown={event => { if (event.key === 'Enter') void saveGoal(); }} placeholder="Savings goal" className="h-10 min-w-0 flex-1 bg-transparent text-lg font-bold tabular-nums text-[#493038] outline-none placeholder:text-[#b99ba3]" aria-label="Savings goal" />
                                    <span className="px-2 text-xs font-bold text-[#9b6171]">{currency}</span>
                                    {!isArchive && <button type="button" onClick={() => void saveGoal()} disabled={savingGoal || !loaded} className="ms-orb ms-orb-green size-10 shrink-0" aria-label="Save savings goal">{savingGoal ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-5" />}</button>}
                                </div>

                                <div className="ms-stats mt-3">
                                    {[['Spent', expensesTotal], ['Committed', commitmentsTotal], ['Remaining', remaining]].map(([label, value], index) => <div key={String(label)} className="ms-bubble money-rise grid min-h-[54px] min-w-0 place-content-center px-3 py-2 text-center" style={{ '--blob': BLOBS[index % BLOBS.length], animationDelay: `${650 + index * 120}ms` } as CSSProperties}><span className="block text-[10px] font-bold uppercase tracking-wide text-[#8c5b6a]">{label}</span><b className={`block min-w-0 truncate text-sm tabular-nums ${label === 'Remaining' && remaining < 0 ? 'text-[#c2284f]' : 'text-[#4a2f38]'}`}>{formatMoney(Number(value), currency)}</b></div>)}
                                </div>
                            </div>
                        </div>

                        <section className="money-rise mt-3 min-w-0" style={{ animationDelay: '900ms' }}>
                            <div className="flex items-center justify-between gap-3">
                                <div><h3 className="ms-pink text-[1.6rem]">Fixed commitments</h3><p className="ms-light m-0 mt-1 text-xs font-bold">{commitments.length ? `${commitments.length} saved · ${formatMoney(commitmentsTotal, currency)}` : 'Add bills you pay every month'}</p></div>
                                {!isArchive && <button type="button" onClick={() => setHasCommitments(true)} className="ms-orb ms-orb-purple size-14 shrink-0 content-center text-[11px] font-bold" aria-label="Add commitment"><Plus className="size-5" />Add</button>}
                            </div>

                            {!isArchive && hasCommitments && <div className="ms-form money-rise mt-2">
                                <input value={title} onChange={event => setTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void saveCommitment(); }} placeholder="Commitment name" aria-label="Commitment name" className={FIELD} />
                                <input type="number" min="0" inputMode="decimal" value={fixedAmount} onChange={event => setFixedAmount(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void saveCommitment(); }} placeholder="Amount" aria-label="Commitment amount" className={FIELD} />
                                <button type="button" onClick={() => void saveCommitment()} disabled={savingCommitment || !loaded || !title.trim() || !(Number(fixedAmount) > 0)} className="ms-orb ms-orb-green size-12" aria-label="Save commitment">{savingCommitment ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-5" />}</button>
                            </div>}

                            <div className="ms-list mt-2">
                                {commitments.map((item, index) => <div key={item.id} className="ms-bubble money-rise flex min-h-[46px] min-w-0 items-center gap-2 px-3.5 py-1.5 text-xs" style={{ '--blob': BLOBS[index % BLOBS.length], animationDelay: `${index * 80}ms` } as CSSProperties}><span className="min-w-0 flex-1 break-words text-[13px] font-bold">{item.title}</span><b className="max-w-[42%] shrink-0 truncate tabular-nums">{formatMoney(item.amount, currency)}</b>{!isArchive && <button type="button" onClick={() => void removeCommitment(item)} className="grid size-8 shrink-0 place-items-center rounded-full text-[#a43b48] transition hover:bg-white/50" aria-label={`Delete ${item.title}`}><Trash2 className="size-4" /></button>}</div>)}
                                {!commitments.length && <p className="ms-light m-0 py-3 text-center text-xs font-bold italic">No fixed commitments yet.</p>}
                            </div>
                        </section>

                        {message && <p className="ms-light mt-2 text-center text-xs font-bold" role="status">{message}{loadError && <button type="button" onClick={() => void load()} className="ml-2 underline">Retry</button>}</p>}
                    </section>
                </div>
            </div>
        </div>
    );
    // Portal: the screen is mounted directly on <body>, so no button/bar of the page below can sit above it.
    return typeof document === 'undefined' ? screen : createPortal(screen, document.body);
}

// Everything the month page needs to know about the money screen, in one place:
// whether it is open, how to open/close it, and the screen itself to render.
// `onLeave` runs after it closes (the page uses it to go back to where the person came from).
export function useMoneyPanel(month: string, onLeave?: () => void) {
    const [isOpen, setIsOpen] = useState(false);
    const open = () => setIsOpen(true);
    const close = () => { setIsOpen(false); onLeave?.(); };
    const panel = isOpen ? <MonthMoneySetup month={month} onClose={close} /> : null;
    return { isOpen, open, close, panel };
}