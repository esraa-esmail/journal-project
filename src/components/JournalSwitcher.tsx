import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { setJournalYear, useJournalYear } from '../lib/journalYear';

// Where the user's writing lives: [table, date column]. Row Level Security returns only their own rows.
const SOURCES = [
    ['monthly_plans', 'plan_month'],
    ['daily_entries', 'entry_date'],
    ['weekly_tasks', 'task_date'],
    ['monthly_memories', 'memory_date'],
    ['moments', 'moment_date'],
    ['daily_expenses', 'expense_date'],
] as const;

// opening a month already saves a row for it, so a month only counts once its planning is finished
const writtenIn = (table: (typeof SOURCES)[number][0], column: string) => {
    const query = supabase.from(table).select(column);
    return table === 'monthly_plans' ? query.eq('is_planned', true) : query;
};

async function loadPastYears(currentYear: number): Promise<number[]> {
    // 1) the oldest year that has anything in it
    const oldest = await Promise.all(SOURCES.map(async ([table, column]) => {
        const { data, error } = await writtenIn(table, column).order(column, { ascending: true }).limit(1);
        if (error) throw error;
        const row = (data as unknown as Array<Record<string, string>> | null)?.[0];
        return row ? Number(row[column].slice(0, 4)) : currentYear;
    }));
    const first = Math.min(currentYear, ...oldest);
    const candidates = Array.from({ length: currentYear - first }, (_, index) => currentYear - 1 - index);

    // 2) keep only the years the user really used
    const used = await Promise.all(candidates.map(async (year) => {
        const found = await Promise.all(SOURCES.map(async ([table, column]) => {
            const { data, error } = await writtenIn(table, column)
                .gte(column, `${year}-01-01`).lte(column, `${year}-12-31`).limit(1);
            if (error) throw error;
            return (data?.length ?? 0) > 0;
        }));
        return found.some(Boolean);
    }));
    return candidates.filter((_, index) => used[index]);
}

export function JournalSwitcher() {
    const { year, currentYear, isArchive } = useJournalYear();
    const [open, setOpen] = useState(false);
    const [pastYears, setPastYears] = useState<number[]>([]);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

    const toggle = async () => {
        if (open) { setOpen(false); return; }
        setOpen(true);
        setStatus('loading');
        try {
            setPastYears(await loadPastYears(currentYear));
            setStatus('ready');
        } catch (error) {
            console.error('Failed to load journal years:', error);
            setStatus('error');
        }
    };

    const choose = (value: number) => { setJournalYear(value); setOpen(false); };

    return (
        <div className="relative min-w-0 flex-1">
            <button type="button" onClick={() => void toggle()} aria-expanded={open} className="group flex items-center gap-2.5 text-left">
                <strong className="whitespace-nowrap font-serif text-[23px] font-normal italic text-[#815368]">My Journal</strong>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full border transition-all duration-300 ${open ? 'border-transparent bg-gradient-to-br from-[#dd89a8] to-[#c8678c] text-white shadow-[0_5px_12px_rgba(190,91,130,.35)]' : 'border-[#eeb9cc] bg-white text-[#c8678c] shadow-[0_3px_8px_rgba(190,91,130,.18)] group-hover:border-[#dd89a8]'}`}>
                    <ChevronDown strokeWidth={2.75} className={`size-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
                </span>
            </button>

            {open && <div className="journal-menu absolute left-1 top-full z-20 mt-2 w-[118px] rounded-2xl border border-[#f6d3df] bg-white p-1.5 shadow-[0_10px_26px_rgba(81,38,52,.13)]">
                <div className="max-h-[30dvh] space-y-0.5 overflow-y-auto">
                    {[currentYear, ...pastYears].map((value) => {
                        const selected = value === year;
                        return <button type="button" key={value} onClick={() => choose(value)} aria-current={selected ? 'true' : undefined}
                            className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left font-serif text-[16px] italic transition-colors duration-200 ${selected ? 'bg-[#fbe9f0] text-[#b4567c]' : 'text-[#8f6b7a] hover:bg-[#fdf4f7]'}`}>
                            <span>{value}</span>
                            {selected && <span aria-hidden="true" className="size-1.5 rounded-full bg-[#d36f96]" />}
                        </button>;
                    })}
                </div>
                {status === 'loading' && <p className="py-1 text-center text-[10px] text-[#b27b91]">Loading…</p>}
                {status === 'error' && <p className="py-1 text-center text-[10px] text-[#a8506f]">Couldn't load. Try again.</p>}
            </div>}

            {isArchive && <button type="button" onClick={() => choose(currentYear)} className="mt-1.5 block whitespace-nowrap rounded-full border border-[#eeb9cc] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#a8587a] hover:bg-[#fbeaf0]">
                {year} · Back to {currentYear}
            </button>}

            <style>{`
                @keyframes journalMenuIn{from{opacity:0;transform:translateY(-6px) scale(.97)}to{opacity:1;transform:none}}
                .journal-menu{transform-origin:top left;animation:journalMenuIn .22s ease-out}
            `}</style>
        </div>
    );
}