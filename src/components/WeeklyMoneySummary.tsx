import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import moneyBag from './week-money.png';

type Props = { start: string; end: string };
type Expense = { id: string; amount: number | string; expense_date: string };


const money = (value: number, currency: string) =>
    `${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;

export function WeeklyMoneySummary({ start, end }: Props) {
    const [currency, setCurrency] = useState('EGP');
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async (showLoader = true) => {
        if (showLoader) setLoading(true);
        setError('');

        const { data: auth } = await supabase.auth.getUser();
        const user = auth.user;

        if (!user) {
            setError('Please sign in again.');
            setLoading(false);
            return;
        }

        const planMonth = `${start.slice(0, 7)}-01`;

        const [planResult, expenseResult] = await Promise.all([
            supabase
                .from('monthly_money_plans')
                .select('currency')
                .eq('user_id', user.id)
                .eq('plan_month', planMonth)
                .maybeSingle(),
            supabase
                .from('daily_expenses')
                .select('id,amount,expense_date')
                .eq('user_id', user.id)
                .gte('expense_date', start)
                .lte('expense_date', end)
                .order('expense_date', { ascending: false }),
        ]);

        const requestError = planResult.error || expenseResult.error;
        if (requestError) {
            setError(requestError.message);
            setLoading(false);
            return;
        }
        setCurrency(planResult.data?.currency ?? 'EGP');
        setExpenses((expenseResult.data ?? []) as Expense[]);
        setLoading(false);
    }, [start, end]);

    useEffect(() => {
        void load();

        let channel: ReturnType<typeof supabase.channel> | null = null;
        let disposed = false;

        void supabase.auth.getUser().then(({ data: auth }) => {
            if (!auth.user || disposed) return;

            channel = supabase
                .channel(`weekly-money-${auth.user.id}-${start}-${end}`)
                .on(
                    'postgres_changes',
                    {
                        event: '*',
                        schema: 'public',
                        table: 'daily_expenses',
                        filter: `user_id=eq.${auth.user.id}`,
                    },
                    () => void load(false),
                )
                .subscribe();
        });

        const refresh = () => void load(false);
        const refreshWhenVisible = () => {
            if (document.visibilityState === 'visible') void load(false);
        };

        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refreshWhenVisible);

        return () => {
            disposed = true;
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refreshWhenVisible);
            if (channel) void supabase.removeChannel(channel);
        };
    }, [load, start, end]);

    const spent = useMemo(
        () => expenses.reduce((sum, row) => sum + Number(row.amount || 0), 0),
        [expenses],
    );

    return (
        <section aria-label="Money this week">
            <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="wk-h text-[1.9rem]">Money this week</h2>
                    {loading && <Loader2 className="size-4 animate-spin text-[#744653]" />}
                </div>
                <div className="flex items-center justify-end gap-2">
                    <p className="m-0 text-[1.4rem] font-bold leading-tight text-[#8d2f40]">{money(spent, currency)}</p>
                    <img src={moneyBag} alt="" className="h-9 w-auto shrink-0 select-none" draggable={false} />
                </div>
            </div>
            {error && <p className="mt-3 rounded-xl bg-red-100/90 px-3 py-2 text-xs font-semibold text-red-900">{error}</p>}
        </section>
    );
}
