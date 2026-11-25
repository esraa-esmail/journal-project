import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Loader2, Plus, ReceiptText, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { MoneyJar3D } from './MoneyJar3D';

type Expense = { id: string; expense_date: string; amount: number; note: string | null; created_at: string };
const money = (value: number, currency: string) => `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
// built from local parts: toISOString() moves the date back a day in time zones ahead of UTC (e.g. Egypt)
const monthEnd = (date: string) => { const [year, month] = date.slice(0, 7).split('-').map(Number); return `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`; };


export function MoneyTrackerCard({ date }: { date: string }) {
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
        else { setExpenses(current => [data as Expense, ...current]); setAmount(''); setNote(''); }
        setSaving(false);
    }
    async function removeExpense(expense: Expense) {
        const previous = expenses; setExpenses(current => current.filter(item => item.id !== expense.id));
        const { error: deleteError } = await supabase.from('daily_expenses').delete().eq('id', expense.id);
        if (deleteError) { setExpenses(previous); setError(deleteError.message); }
    }

    const jar = <MoneyJar3D remaining={remaining} available={available} currency={currency} loading={loading} />;

    if (isCompact) return <section className="relative overflow-hidden rounded-[28px] border border-[#e4c4c2] bg-[#fffaf3] p-4 shadow-[0_16px_38px_rgba(94,37,48,.14)]"><button type="button" onClick={() => setIsCompact(false)} className="block w-full" aria-label="Open money tracker">{jar}<div className="mt-2 flex items-center justify-center gap-4 text-xs font-bold text-[#754653]"><span>Today {money(todaySpent, currency)}</span><span>Month {money(monthOutflow, currency)}</span></div></button></section>;

    return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#3e2028]/45 p-3 backdrop-blur-sm sm:p-6" onPointerDown={event => { if (event.target === event.currentTarget) setIsCompact(true); }} role="dialog" aria-modal="true" aria-label="Money tracker">

        <section className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-[32px] border border-[#e8c9c6] bg-[#fffaf3] shadow-[0_25px_80px_rgba(45,20,27,.28)]">
            <button type="button" onClick={() => setIsCompact(true)} className="absolute right-4 top-4 z-20 grid size-9 place-items-center rounded-full bg-white/75 text-[#8d3a49] shadow-md" aria-label="Close money tracker"><X className="size-4" /></button>
            <div className="p-4 sm:p-6"><div className="grid items-center gap-4 sm:grid-cols-[240px_1fr]">{jar}<div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#a06470]">Money jar</p><h2 className="font-serif text-3xl italic text-[#652b38]">Watch what remains</h2><div className="mt-3 flex flex-wrap gap-3 text-xs font-bold text-[#79505a]"><span>Today: {money(todaySpent, currency)}</span><span>Fixed: {money(commitmentsTotal, currency)}</span><span>Month: {money(monthOutflow, currency)}</span></div></div></div>
                <div className="mt-4 grid gap-2 rounded-[22px] bg-[#f9ebe6]/80 p-3 sm:grid-cols-[6.5rem_1fr_2.75rem]"><input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addExpense(); }} placeholder="Amount" className="h-10 rounded-xl border-0 bg-white px-3 text-sm outline-none" /><input value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void addExpense(); }} placeholder="Spent on..." className="h-10 rounded-xl border-0 bg-white px-3 text-sm outline-none" /><button type="button" onClick={() => void addExpense()} disabled={saving || !note.trim() || Number(amount) <= 0} className="grid size-10 place-items-center rounded-full bg-[#7e3342] text-white shadow-md disabled:opacity-35" aria-label="Add expense">{saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}</button></div>
                {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
                <div className="mt-4 overflow-hidden rounded-[22px] bg-white/60"><button type="button" onClick={() => setShowToday(v => !v)} className="flex w-full items-center gap-3 px-4 py-3 text-left"><ReceiptText className="size-5 text-[#963547]" /><span className="flex-1 text-sm font-bold text-[#63333d]">Today's spending · {todayExpenses.length}</span><ChevronDown className={`size-4 transition ${showToday ? 'rotate-180' : ''}`} /></button><div className={`grid transition-[grid-template-rows] ${showToday ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}><div className="overflow-hidden"><div className="space-y-2 border-t border-[#ead5d1] p-3">{todayExpenses.length === 0 ? <p className="py-4 text-center text-xs text-[#a4777e]">No spending recorded today.</p> : todayExpenses.map(expense => <ExpenseRow key={expense.id} expense={expense} currency={currency} onDelete={removeExpense} />)}</div></div></div></div>
                {earlierExpenses.length > 0 && <p className="mt-3 text-center text-xs font-semibold text-[#79505a]">Earlier this month: {money(earlierExpenses.reduce((s, i) => s + Number(i.amount), 0), currency)}</p>}
            </div>
        </section>
    </div>;
}

function ExpenseRow({ expense, currency, onDelete }: { expense: Expense; currency: string; onDelete: (expense: Expense) => void }) {
    return <div className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2 shadow-sm"><span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#60313b]">{expense.note || 'Expense'}</span><strong className="text-sm text-[#7f2637]">{money(expense.amount, currency)}</strong><button type="button" onClick={() => void onDelete(expense)} className="grid size-8 place-items-center rounded-full text-[#c05a67] hover:bg-[#fde9e8]" aria-label="Delete expense"><Trash2 className="size-4" /></button></div>;
}
