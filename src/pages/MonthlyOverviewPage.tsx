import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
    BarChart3,
    CheckCircle2,
    ChevronDown,
    Image as ImageIcon,
    ImagePlus,
    Loader2,
    Sparkles,
    Target,
    Trash2,
    Trophy,
    WalletCards,
    ArrowUpRight,
    Heart,
    X,
} from 'lucide-react';
import weekBackground from './week-background.png';
import moneySticker from './money-sticker.png';
import moneyBag from './money-bag.png';
import trophyImg from './trophy.png';
import sparklesImg from './sparkles.png';
import { supabase } from '../lib/supabase';

type Goal = { id: string; text: string; done: boolean };
type Category = { id: string; name: string; color: string; goals: Goal[] };
type Achievement = { entry_date: string; win_text: string; sweet_text: string };
type MemoryRow = {
    id: string;
    moment_date: string;
    caption: string | null;
    storage_path: string;
};
type Memory = MemoryRow & { imageUrl: string };
type MonthExpense = { expense_date: string; amount: number | string };
type MoneyPlan = { starting: number; currency: string; goal: number; committed: number };
type Overview = {
    monthLabel: string;
    isFinished: boolean;
    categories: Category[];
    bestDay: { date: string; completed: number; total: number } | null;
    bestTask: { title: string; completed: number; total: number } | null;
    reflection: string;
};

const HABIT_COLORS = ['#c93d68', '#e56f1f', '#c99a0a', '#3f9650', '#1f8f8a', '#2f6fc2', '#6f45bd', '#b13a98', '#d2552f', '#6f8a2f'];

// 10 hand-picked deep colours, then endless extra colours spread around the colour wheel so no habit ever repeats a colour
const habitColor = (index: number) => index < HABIT_COLORS.length ? HABIT_COLORS[index] : `hsl(${Math.round((index * 137.508) % 360)}, 62%, 42%)`;

type HabitRow = { id: string; name: string; category: string; color: string; planned: Map<number, boolean> };

function polar(cx: number, cy: number, radius: number, angle: number) {
    const rad = (angle * Math.PI) / 180;
    return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)] as const;
}
function sector(cx: number, cy: number, inner: number, outer: number, from: number, to: number) {
    const [x1, y1] = polar(cx, cy, outer, from);
    const [x2, y2] = polar(cx, cy, outer, to);
    const [x3, y3] = polar(cx, cy, inner, to);
    const [x4, y4] = polar(cx, cy, inner, from);
    return `M${x1.toFixed(2)},${y1.toFixed(2)}A${outer},${outer} 0 0 1 ${x2.toFixed(2)},${y2.toFixed(2)}L${x3.toFixed(2)},${y3.toFixed(2)}A${inner},${inner} 0 0 0 ${x4.toFixed(2)},${y4.toFixed(2)}Z`;
}

// What the habit did over the month: days kept, longest streak, and the pauses (2+ planned days in a row missed) with the day it came back.
function habitStats(habit: HabitRow, today: number) {
    const planned = [...habit.planned.keys()].sort((a, b) => a - b);
    const due = planned.filter((day) => day <= today);
    const done = planned.filter((day) => habit.planned.get(day));
    let best = 0, streak = 0;
    const pauses: Array<{ from: number; to: number; back: number | null }> = [];
    let run: number[] = [];
    due.forEach((day) => {
        if (habit.planned.get(day)) {
            streak += 1; best = Math.max(best, streak);
            if (run.length >= 2) pauses.push({ from: run[0], to: run[run.length - 1], back: day });
            run = [];
        } else { streak = 0; run.push(day); }
    });
    if (run.length >= 2) pauses.push({ from: run[0], to: run[run.length - 1], back: null });
    return { planned: planned.length, due: due.length, done: done.length, best, pauses };
}

// The habit wheel: every ring is one habit (from the habits planned in the weekly planner), every spoke is a day of the month.
function HabitWheel({ monthKey, monthName, year }: { monthKey: string; monthName: string; year: string }) {
    const [habits, setHabits] = useState<HabitRow[] | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    // how many rings the person wants to see: remembered on this device until they change it
    const [count, setCount] = useState<number | null>(() => {
        try { const saved = window.localStorage.getItem('overview-wheel-rings'); return saved ? Number(saved) : null; } catch { return null; }
    });
    const chooseCount = (next: number) => {
        setCount(next);
        setSelected(null);
        try { window.localStorage.setItem('overview-wheel-rings', String(next)); } catch { /* storage unavailable: it just won't be remembered */ }
    };
    const [loadError, setLoadError] = useState('');

    const first = `${monthKey.slice(0, 7)}-01`;
    const [yy, mm] = first.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const isCurrent = todayKey().slice(0, 7) === first.slice(0, 7);
    const today = todayKey().slice(0, 7) < first.slice(0, 7) ? 0 : isCurrent ? Number(todayKey().slice(8, 10)) : daysInMonth;

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            // same lookups the other pages use: the user's plan for this month, its categories, then the habit goals
            const { data: auth } = await supabase.auth.getUser();
            if (!auth.user) { setHabits([]); return; }
            const { data: plan, error: planError } = await supabase.from('monthly_plans').select('id').eq('user_id', auth.user.id).eq('plan_month', first).limit(1).maybeSingle();
            if (cancelled) return;
            if (planError) { setLoadError(planError.message); setHabits([]); return; }
            if (!plan) { setHabits([]); return; }
            const { data: categoryRows, error: categoryError } = await supabase.from('monthly_categories').select('id, name').eq('monthly_plan_id', plan.id).order('position');
            if (cancelled) return;
            if (categoryError) { setLoadError(categoryError.message); setHabits([]); return; }
            const categoryIds = (categoryRows ?? []).map((row) => row.id);
            if (categoryIds.length === 0) { setHabits([]); return; }
            const { data: goalRows, error: goalError } = await supabase.from('monthly_goals').select('id, category_id, goal_text, item_type').in('category_id', categoryIds).eq('item_type', 'habit').order('position');
            if (cancelled) return;
            if (goalError) { setLoadError(goalError.message); setHabits([]); return; }
            const found = [...(goalRows ?? [])].sort((x, y) => (categoryIds.indexOf(x.category_id) - categoryIds.indexOf(y.category_id))).map((goal) => ({ id: goal.id as string, name: goal.goal_text as string, category: (categoryRows ?? []).find((row) => row.id === goal.category_id)?.name ?? '' }));
            if (found.length === 0) { setHabits([]); return; }
            const next = new Date(yy, mm, 1);
            const nextKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
            const { data: rows, error: rowsError } = await supabase
                .from('habit_occurrences')
                .select('monthly_goal_id, occurrence_date, done')
                .in('monthly_goal_id', found.map((habit) => habit.id))
                .gte('occurrence_date', first)
                .lt('occurrence_date', nextKey);
            if (cancelled) return;
            if (rowsError) setLoadError(rowsError.message);
            setHabits(found.map((habit, index) => {
                const planned = new Map<number, boolean>();
                (rows ?? []).filter((row) => row.monthly_goal_id === habit.id).forEach((row) => planned.set(Number(String(row.occurrence_date).slice(8, 10)), !!row.done));
                return { ...habit, color: habitColor(index), planned };
            }));
        })();
        return () => { cancelled = true; };
    }, [first, yy, mm]);

    // one wheel with every habit of every category, one ring each
    const all = habits ?? [];
    const BASE_RINGS = 10;
    // starts with up to 10 rings; "+" adds the next habit as one more (thinner) ring, "-" takes one away, and the choice is remembered
    const shown = all.length === 0 ? 0 : Math.max(1, Math.min(all.length, count ?? Math.min(all.length, BASE_RINGS)));
    const rings = all.slice(0, shown);
    const chosen = rings.find((habit) => habit.id === selected) ?? null;

    if (habits === null) return null;
    if (habits.length === 0) {
        return (
            <section style={{ '--i': 4 } as React.CSSProperties} className="ov-in mt-8 rounded-[30px] bg-gradient-to-br from-[#fffafa] to-[#f9e6ea] p-6 text-center shadow-[0_2px_3px_rgba(150,60,90,.22),0_14px_26px_rgba(150,60,90,.22),0_30px_48px_-14px_rgba(150,60,90,.38)]">
                <p className="mt-2 text-sm text-[#7d6068]">Add a habit from a bubble and its ring appears here. Its days fill in as you plan and tick it in your weeks.</p>
                {loadError && <p className="mt-2 text-xs font-semibold text-red-800">Could not load habits: {loadError}</p>}
            </section>
        );
    }

    const size = 400, cx = 200, cy = 200, outer = 170;
    // the wheel is made to fit the habits of this category: few habits = a few comfortable rings, more habits = thinner rings
    const hole = rings.length > 8 ? 56 : 62;
    const thickness = Math.min(20, (outer - hole) / Math.max(rings.length, 1));
    const labelSize = Math.min(12, Math.max(4.5, thickness * 0.62));
    const start = -90, sweep = 270, step = sweep / daysInMonth;
    const fmt = (day: number) => `${monthName.slice(0, 3)} ${day}`;
    const stats = chosen ? habitStats(chosen, today) : null;
    const kept = (() => {
        let planned = 0, done = 0;
        rings.forEach((habit) => { const s = habitStats(habit, today); planned += s.due; done += habit.planned.size ? [...habit.planned.entries()].filter(([day, ok]) => day <= today && ok).length : 0; });
        return planned ? Math.round((done * 100) / planned) : 0;
    })();

    return (
        <section style={{ '--i': 4 } as React.CSSProperties} className="ov-in mt-1 flex min-h-0 flex-1 flex-col justify-center px-0 pb-1 pt-0 lg:mt-0 lg:min-w-0 lg:self-stretch">
            <div className="flex min-h-[230px] flex-1 items-center justify-center [container-type:size]">
                <div className="relative" style={{ width: 'min(100cqw, 100cqh, 720px)', height: 'min(100cqw, 100cqh, 720px)' }}>
                    <svg viewBox={`0 0 ${size} ${size}`} className="block h-full w-full" style={{ filter: 'drop-shadow(0 3px 3px rgba(110,35,65,.40)) drop-shadow(0 14px 16px rgba(110,35,65,.45)) drop-shadow(0 28px 26px rgba(110,35,65,.30))' }} role="img" aria-label={`Habit wheel for ${monthName} ${year}`}>
                        {rings.map((habit, ring) => {
                            const r2 = outer - ring * thickness - 1, r1 = r2 - thickness + 2;
                            return Array.from({ length: daysInMonth }, (_, index) => {
                                const day = index + 1;
                                const state = habit.planned.has(day) ? (habit.planned.get(day) ? 'done' : day <= today ? 'missed' : 'upcoming') : 'none';
                                const a1 = start + index * step;
                                return (
                                    <path
                                        key={`${habit.id}-${day}`}
                                        d={sector(cx, cy, r1, r2, a1 + 0.25, a1 + step - 0.25)}
                                        fill={state === 'done' ? habit.color : '#ffffff'}
                                        fillOpacity={1}
                                        stroke={state === 'done' ? 'none' : '#1a1a1a'}
                                        strokeOpacity={0.85}
                                        strokeWidth={0.5}
                                        onClick={() => setSelected(habit.id === selected ? null : habit.id)}
                                        style={{ cursor: 'pointer', opacity: selected && selected !== habit.id ? 0.35 : 1, transition: 'opacity .2s' }}
                                    />
                                );
                            });
                        })}
                        {rings.map((habit, ring) => {
                            const mid = outer - ring * thickness - thickness / 2;
                            const label = habit.name.length > 22 ? `${habit.name.slice(0, 21)}…` : habit.name;
                            return (
                                <text key={`label-${habit.id}`} x={cx - 7} y={cy - mid + labelSize * 0.35} textAnchor="end" fontSize={labelSize} fontWeight={selected === habit.id ? 800 : 700} fill="#000" fontFamily="Roboto, system-ui, sans-serif" onClick={() => setSelected(habit.id === selected ? null : habit.id)} style={{ cursor: 'pointer' }}>{label}</text>
                            );
                        })}
                        {[1, 5, 10, 15, 20, 25, 30].filter((day) => day <= daysInMonth).map((day) => {
                            const [x, y] = polar(cx, cy, outer + 9, start + (day - 0.5) * step);
                            return <text key={day} x={x} y={y + 3} textAnchor="middle" fontSize="8.5" fill="#9b7a80" fontFamily="Roboto, system-ui, sans-serif">{day}</text>;
                        })}
                        <text x={cx} y={cy - 18} textAnchor="middle" fontSize={monthName.length >= 9 ? 25 : 30} fill="#000" stroke="#000" strokeWidth=".6" style={{ fontFamily: "'Allura','Brittany Signature','Segoe Script',cursive" }}>{monthName}</text>
                        <text x={cx} y={cy - 2} textAnchor="middle" fontSize="10" fontWeight="500" fill="#000" fontFamily="Roboto, system-ui, sans-serif">{year}</text>
                        <text x={cx} y={cy + 26} textAnchor="middle" fontSize="24" fontWeight="800" fill="#b24f66" fontFamily="Roboto, system-ui, sans-serif">{kept}%</text>
                        <text x={cx} y={cy + 38} textAnchor="middle" fontSize="7.5" fontWeight="700" letterSpacing=".12em" fill="#9b6171" fontFamily="Roboto, system-ui, sans-serif">HABITS KEPT</text>
                    </svg>
                    {all.length > 1 && (
                        <div className="absolute left-[9%] top-[41%] flex items-center gap-1">
                            <button type="button" aria-label="Show one less habit" disabled={shown <= 1} onClick={() => chooseCount(shown - 1)} className="grid size-5 place-items-center rounded-full bg-gradient-to-br from-[#f9d3de] to-[#e48aa5] text-sm font-bold leading-none text-[#7a2e48] shadow-[0_2px_3px_rgba(150,60,90,.25),0_6px_12px_rgba(150,60,90,.3)] disabled:opacity-40">−</button>
                            <span className="min-w-[30px] text-center text-[9px] font-bold text-[#8f4a62]">{shown}/{all.length}</span>
                            <button type="button" aria-label="Show one more habit" disabled={shown >= all.length} onClick={() => chooseCount(shown + 1)} className="grid size-5 place-items-center rounded-full bg-gradient-to-br from-[#f9d3de] to-[#e48aa5] text-sm font-bold leading-none text-[#7a2e48] shadow-[0_2px_3px_rgba(150,60,90,.25),0_6px_12px_rgba(150,60,90,.3)] disabled:opacity-40">+</button>
                        </div>
                    )}
                </div>
            </div>

            {loadError && <p className="mx-3 mt-2 text-center text-xs font-semibold text-red-800">Could not load habit days: {loadError}</p>}

            {chosen && stats && (
                <div className="mx-3 mt-2 shrink-0 rounded-2xl bg-white/85 p-3 shadow-[0_2px_3px_rgba(150,60,90,.15),0_10px_22px_rgba(150,60,90,.18)]">
                    <div className="flex items-center justify-between gap-3">
                        <b className="min-w-0 break-words" style={{ color: '#6b3f4a' }}>{chosen.name}</b>
                        <span className="shrink-0 text-xs font-semibold text-[#8f6c70]">{stats.done}/{stats.planned} days</span>
                    </div>
                    <p className="mt-1 text-xs text-[#7d6068]">Longest streak: {stats.best} {stats.best === 1 ? 'day' : 'days'}</p>
                    {stats.pauses.length === 0 ? (
                        <p className="mt-1 text-xs text-[#7d6068]">{stats.due === 0 ? 'Not started yet.' : 'No long breaks so far.'}</p>
                    ) : stats.pauses.map((pause) => (
                        <p key={pause.from} className="mt-1 text-xs text-[#7d6068]">Paused {fmt(pause.from)}–{pause.to}{pause.back ? ` · back on ${fmt(pause.back)}` : ' · not back yet'}</p>
                    ))}
                </div>
            )}
        </section>
    );
}

function DateBadge({ date, className = '', showWeekday = true }: { date: string; className?: string; showWeekday?: boolean }) {
    const d = new Date(`${date}T12:00:00`);
    const day = d.getDate();
    const month = d.toLocaleDateString('en', { month: 'short' });
    const weekday = d.toLocaleDateString('en', { weekday: 'long' });
    return (
        <div className={`date-badge-wrap flex items-center gap-3 ${className}`}>
            <span className="date-badge relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#9b6171] to-[#744653] text-white shadow-[0_10px_24px_rgba(116,70,83,.35)] ring-4 ring-[#fffaf8]">
                <span className="date-badge-shine" />
                <span className="relative flex flex-col items-center leading-none">
                    <span className="date-num text-[28px]">{day}</span>
                    <span className="date-num-month mt-1 text-[10px] uppercase tracking-[0.2em]">{month}</span>
                </span>
            </span>
            {showWeekday && <span className="date-badge-text date-day text-2xl">{weekday}</span>}
        </div>
    );
}

function todayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function monthBounds(monthKey: string) {
    const [year, month] = monthKey.slice(0, 7).split('-').map(Number);
    return {
        first: `${year}-${String(month).padStart(2, '0')}-01`,
        next: `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, '0')}-01`,
    };
}

export function MonthlyOverviewButton({ monthKey, openSignal = 0, hideTrigger = false, onOpened, onClosed }: { monthKey: string; openSignal?: number; hideTrigger?: boolean; onOpened?: () => void; onClosed?: () => void }) {
    const [open, setOpen] = useState(false);

    // Only a NEW signal opens it: `onOpened` is a fresh function on every parent render and must not retrigger this.
    const onOpenedRef = useRef(onOpened);
    onOpenedRef.current = onOpened;
    const onClosedRef = useRef(onClosed);
    onClosedRef.current = onClosed;
    const handledSignal = useRef(0);
    useEffect(() => {
        if (openSignal > 0 && openSignal !== handledSignal.current) {
            handledSignal.current = openSignal;
            setOpen(true);
            onOpenedRef.current?.();
        }
    }, [openSignal]);

    return (
        <>
            {!hideTrigger && <button
                type="button"
                onClick={() => setOpen(true)}
                title="Month overview"
                aria-label="Open month overview"
                className="grid size-11 place-items-center rounded-full border border-white/80 bg-white/85 text-[#744653] shadow-md transition hover:-translate-y-0.5 hover:bg-white"
            >
                <BarChart3 className="size-5" />
            </button>}
            {open && <MonthlyOverviewModal monthKey={monthKey} onClose={() => { setOpen(false); onClosedRef.current?.(); }} />}
        </>
    );
}

function MonthlyOverviewModal({ monthKey, onClose }: { monthKey: string; onClose: () => void }) {
    const [data, setData] = useState<Overview | null>(null);
    const [achievements, setAchievements] = useState<Achievement[]>([]);
    const [achievementsOpen, setAchievementsOpen] = useState(false);
    const [momentDate, setMomentDate] = useState('');
    const [momentsOpen, setMomentsOpen] = useState(false);
    const [moneyOpen, setMoneyOpen] = useState(false);
    const [monthExpenses, setMonthExpenses] = useState<MonthExpense[]>([]);
    const [memories, setMemories] = useState<Memory[]>([]);
    const [memoryDate, setMemoryDate] = useState(todayKey());
    const [caption, setCaption] = useState('');
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState('');
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [error, setError] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    async function signedMemories(rows: MemoryRow[]) {
        return Promise.all(
            rows.map(async (row) => {
                const { data: signed } = await supabase.storage
                    .from('moments')
                    .createSignedUrl(row.storage_path, 60 * 60);
                return { ...row, imageUrl: signed?.signedUrl ?? '' };
            }),
        );
    }

    async function loadOverview() {
        setError('');
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) {
            setError('Please sign in again.');
            return;
        }

        const { first, next } = monthBounds(monthKey);
        const [overviewResult, achievementsResult, memoriesResult, expensesResult] = await Promise.all([
            supabase.rpc('get_month_overview', { target_month: monthKey }),
            supabase
                .from('daily_entries')
                .select('entry_date,win_text,sweet_text')
                .eq('user_id', auth.user.id)
                .gte('entry_date', first)
                .lt('entry_date', next)
                .order('entry_date', { ascending: false }),
            supabase
                .from('moments')
                .select('id,moment_date,caption,storage_path')
                .eq('user_id', auth.user.id)
                .gte('moment_date', first)
                .lt('moment_date', next)
                .order('moment_date', { ascending: false }),
            supabase
                .from('daily_expenses')
                .select('expense_date,amount')
                .eq('user_id', auth.user.id)
                .gte('expense_date', first)
                .lt('expense_date', next)
                .order('expense_date', { ascending: true }),
        ]);

        const loadError = overviewResult.error || achievementsResult.error || memoriesResult.error || expensesResult.error;
        if (loadError) {
            setError(loadError.message);
            return;
        }

        const overview = overviewResult.data as Overview;
        setData(overview);
        setAchievements(
            ((achievementsResult.data ?? []) as Achievement[]).filter((item) => item.win_text?.trim()),
        );
        const entries = (achievementsResult.data ?? []) as Achievement[];
        const sweetTextByDate = new Map(entries.map((item) => [item.entry_date, item.sweet_text?.trim() ?? '']));
        const memoryRows = ((memoriesResult.data ?? []) as MemoryRow[]).map((memory) => ({
            ...memory,
            caption: memory.caption?.trim() || sweetTextByDate.get(memory.moment_date) || null,
        }));
        const withPhotos = await signedMemories(memoryRows);
        // days with only written words (no photo) are sweet moments too
        const wordsOnly: Memory[] = entries
            .filter((item) => item.sweet_text?.trim() && !withPhotos.some((memory) => memory.moment_date === item.entry_date && memory.caption === item.sweet_text.trim()))
            .map((item) => ({ id: `text-${item.entry_date}`, moment_date: item.entry_date, caption: item.sweet_text.trim(), storage_path: '', imageUrl: '' }));
        setMemories([...withPhotos, ...wordsOnly]);
        setMonthExpenses((expensesResult.data ?? []) as MonthExpense[]);
    }

    useEffect(() => {
        void loadOverview();
    }, [monthKey]);

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, []);

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    // the month's rating is given by the app, from how much of the month's goals got done
    const rating = useMemo(() => {
        const goals = data?.categories.flatMap((category) => category.goals) ?? [];
        if (goals.length === 0) return { hearts: 0, word: 'No goals yet' };
        const percent = (goals.filter((goal) => goal.done).length * 100) / goals.length;
        const hearts = percent >= 90 ? 5 : percent >= 70 ? 4 : percent >= 45 ? 3 : percent >= 20 ? 2 : 1;
        return { hearts, word: ['', 'Just getting started', 'Building up', 'Steady progress', 'A good month', 'An amazing month'][hearts] };
    }, [data]);
    // the same completion rate for the month before, to show how this month compares
    const [previous, setPrevious] = useState<{ label: string; percent: number } | null>(null);
    useEffect(() => {
        let cancelled = false;
        const [year, month] = monthKey.slice(0, 7).split('-').map(Number);
        const before = new Date(year, month - 2, 1);
        const key = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}-01`;
        void supabase
            .from('monthly_plans')
            .select('monthly_categories(monthly_goals(is_done))')
            .eq('plan_month', key)
            .maybeSingle()
            .then(({ data: plan, error: planError }) => {
                if (cancelled) return;
                if (planError || !plan) { setPrevious(null); return; }
                const goals = ((plan as { monthly_categories?: Array<{ monthly_goals?: Array<{ is_done: boolean }> }> }).monthly_categories ?? []).flatMap((category) => category.monthly_goals ?? []);
                setPrevious(goals.length ? { label: before.toLocaleDateString('en', { month: 'long' }), percent: Math.round((goals.filter((goal) => goal.is_done).length * 100) / goals.length) } : null);
            });
        return () => { cancelled = true; };
    }, [monthKey]);
    const totals = useMemo(() => {
        const goals = data?.categories.flatMap((category) => category.goals) ?? [];
        const completed = goals.filter((goal) => goal.done).length;
        return {
            total: goals.length,
            completed,
            open: goals.length - completed,
            score: goals.length ? Math.round((completed * 100) / goals.length) : 0,
        };
    }, [data]);

    const bestCategory = useMemo(
        () =>
            data?.categories
                .map((category) => ({
                    ...category,
                    score: category.goals.length
                        ? Math.round((category.goals.filter((goal) => goal.done).length * 100) / category.goals.length)
                        : 0,
                }))
                .filter((category) => category.goals.length)
                .sort((a, b) => b.score - a.score)[0] ?? null,
        [data],
    );

    function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0] ?? null;
        setError('');
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setError('Please choose an image file.');
            return;
        }
        if (file.size > 8 * 1024 * 1024) {
            setError('The image must be 8 MB or smaller.');
            return;
        }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setSelectedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
    }

    function resetPhotoForm() {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl('');
        setSelectedFile(null);
        setCaption('');
        setMemoryDate(todayKey());
        if (fileInputRef.current) fileInputRef.current.value = '';
    }

    async function addMemory() {
        if (!selectedFile) {
            setError('Choose a photo first.');
            return;
        }

        setUploading(true);
        setError('');
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) {
            setError('Please sign in again.');
            setUploading(false);
            return;
        }

        const extension = selectedFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const storagePath = `${auth.user.id}/${memoryDate}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from('moments').upload(storagePath, selectedFile, {
            cacheControl: '3600',
            upsert: false,
            contentType: selectedFile.type,
        });

        if (uploadError) {
            setError(uploadError.message);
            setUploading(false);
            return;
        }

        const { error: insertError } = await supabase.from('moments').insert({
            user_id: auth.user.id,
            moment_date: memoryDate,
            caption: caption.trim() || null,
            storage_path: storagePath,
        });

        if (insertError) {
            await supabase.storage.from('moments').remove([storagePath]);
            setError(insertError.message);
            setUploading(false);
            return;
        }

        resetPhotoForm();
        await loadOverview();
        setUploading(false);
    }

    async function deleteMemory(memory: Memory) {
        setDeletingId(memory.id);
        setError('');
        const { error: deleteError } = await supabase.from('moments').delete().eq('id', memory.id);
        if (deleteError) {
            setError(deleteError.message);
            setDeletingId(null);
            return;
        }
        const { error: storageError } = await supabase.storage.from('moments').remove([memory.storage_path]);
        if (storageError) setError('The memory was removed, but its image could not be cleaned up yet.');
        setMemories((current) => current.filter((item) => item.id !== memory.id));
        setDeletingId(null);
    }

    const spendingByDay = useMemo(() => {
        const [year, month] = monthKey.slice(0, 7).split('-').map(Number);
        const days = new Date(year, month, 0).getDate();
        const totals = new Map<number, number>();
        monthExpenses.forEach((row) => {
            const day = Number(row.expense_date.slice(8, 10));
            totals.set(day, (totals.get(day) ?? 0) + Number(row.amount || 0));
        });
        return Array.from({ length: days }, (_, index) => ({ day: index + 1, amount: totals.get(index + 1) ?? 0 }));
    }, [monthExpenses, monthKey]);
    const monthSpent = useMemo(() => monthExpenses.reduce((sum, row) => sum + Number(row.amount || 0), 0), [monthExpenses]);

    // the month's money plan: what was available, the fixed commitments and the savings goal
    const [money, setMoney] = useState<MoneyPlan | null>(null);
    useEffect(() => {
        let cancelled = false;
        const { first } = monthBounds(monthKey);
        const loadMoney = async () => {
            let planResult = await supabase.from('monthly_money_plans').select('starting_amount,currency,savings_goal').eq('plan_month', first).maybeSingle();
            // before the savings-goal column exists, read the plan without it
            if (planResult.error) planResult = await supabase.from('monthly_money_plans').select('starting_amount,currency').eq('plan_month', first).maybeSingle() as typeof planResult;
            const { data: commitments } = await supabase.from('monthly_money_commitments').select('amount').eq('plan_month', first);
            if (cancelled) return;
            const plan = planResult.data as { starting_amount?: number | string; currency?: string; savings_goal?: number | string } | null;
            setMoney({
                starting: Number(plan?.starting_amount ?? 0),
                currency: plan?.currency ?? 'EGP',
                goal: Number(plan?.savings_goal ?? 0),
                committed: (commitments ?? []).reduce((sum, row) => sum + Number(row.amount), 0),
            });
        };
        void loadMoney();
        window.addEventListener('money-plan-updated', loadMoney);
        return () => { cancelled = true; window.removeEventListener('money-plan-updated', loadMoney); };
    }, [monthKey]);

    return createPortal(
        <div className="fixed inset-0 z-[250] flex items-center justify-center overflow-hidden bg-[#3a222c]/55 px-2 py-2 backdrop-blur-sm sm:px-6 sm:py-5" onPointerDown={onClose}>
            <section onPointerDown={(event) => event.stopPropagation()} style={{ backgroundImage: `url(${weekBackground})`, backgroundSize: 'auto', backgroundPosition: 'center top' }} className="flex h-full w-full max-w-[520px] flex-col sm:max-w-[640px] lg:max-w-[1040px] overflow-y-auto [overflow-x:clip] overscroll-contain rounded-[30px] border border-white/80 bg-[#f7e4e8] px-5 pb-4 pt-3 text-[#4f343d] shadow-2xl sm:max-h-[900px] sm:px-8">
                <style>{`
                    @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Allura&display=swap');
                    .ov-month{font-family:'Allura','Brittany Signature','Segoe Script',cursive;font-weight:400;line-height:1;color:#000;-webkit-text-stroke:.028em currentColor;text-shadow:.02em 0 0 currentColor;letter-spacing:.04em}
                    .ov-month{display:block;transition:transform .35s cubic-bezier(.2,.8,.2,1),text-shadow .35s ease}
                    .ov-month:hover{transform:scale(1.05) rotate(-1.5deg);text-shadow:0 6px 14px rgba(178,79,102,.35)}
                    @keyframes ov-heart{0%{opacity:0;transform:scale(.2) rotate(-25deg)}70%{opacity:1;transform:scale(1.25) rotate(6deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
                    @keyframes ov-beat{0%,100%{transform:scale(1)}40%{transform:scale(1.28)}}
                    .ov-heart{animation:ov-heart .6s cubic-bezier(.34,1.56,.64,1) backwards;animation-delay:calc(var(--h,1) * 90ms + 350ms);transition:transform .2s ease}
                    .ov-heart:hover{animation:ov-beat .5s ease;transform:scale(1.25)}
                    .ov-chip{transition:transform .25s ease,box-shadow .25s ease}
                    .ov-chip:hover{transform:translateY(-2px) scale(1.06);box-shadow:0 6px 12px rgba(107,63,74,.2)}
                    @keyframes ov-in{0%{opacity:0;transform:translateX(-70px) scale(.8)}60%{opacity:1;transform:translateX(8px) scale(1.04)}100%{opacity:1;transform:translateX(0) scale(1)}}
                    .ov-in{animation:ov-in .7s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(var(--i, 0) * 120ms + 80ms)}
                    .ov-card.ov-balloon-btn{border:0;padding:0;-webkit-tap-highlight-color:transparent;transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,filter .25s ease}
                    .ov-card.ov-balloon-btn:hover,.ov-card.ov-balloon-btn:focus-visible{transform:translateY(-7px) scale(1.08);filter:brightness(1.06) saturate(1.08);box-shadow:inset -7px -10px 18px rgba(107,63,74,.30),inset 6px 6px 12px rgba(255,255,255,.5),0 20px 28px rgba(107,63,74,.38),0 40px 50px -14px rgba(107,63,74,.45);outline:none}
                    .ov-card.ov-balloon-btn:active{transform:translateY(-2px) scale(.97)}
                    @media (prefers-reduced-motion: reduce){.ov-in,.ov-heart{animation:none}}
                    .ov-card{position:relative;isolation:isolate;transition:transform .25s ease,box-shadow .25s ease}
                    .ov-card:hover{transform:translateY(-4px)}
                    .ov-card-peach{box-shadow:0 2px 3px rgba(190,110,50,.25),0 14px 26px rgba(190,110,50,.30),0 30px 48px -14px rgba(190,110,50,.45)}
                    .ov-card-sky{box-shadow:0 2px 3px rgba(60,110,160,.25),0 14px 26px rgba(60,110,160,.28),0 30px 48px -14px rgba(60,110,160,.42)}
                    .ov-card-gold{box-shadow:0 2px 3px rgba(160,125,20,.25),0 14px 26px rgba(160,125,20,.28),0 30px 48px -14px rgba(160,125,20,.42)}
                    .ov-balloon{background:radial-gradient(circle at 32% 26%,#fcebf1 0%,#ebc2d0 36%,#cd98ab 72%,#b47b92 100%);box-shadow:inset -7px -10px 18px rgba(107,63,74,.30),inset 6px 6px 12px rgba(255,255,255,.45),0 14px 22px rgba(107,63,74,.32),0 30px 40px -14px rgba(107,63,74,.42)}
                    .ov-balloon::before{content:'';position:absolute;left:19%;top:11%;width:27%;height:16%;border-radius:50%;background:rgba(255,255,255,.7);transform:rotate(-32deg);filter:blur(1.2px);pointer-events:none}
                    .ov-balloon::after{content:'';position:absolute;left:50%;bottom:-4.5%;width:10%;height:7%;transform:translateX(-50%);background:#b47b92;clip-path:polygon(50% 0,100% 100%,0 100%);pointer-events:none;z-index:-1}
                    .ov-balloon>*{position:relative;z-index:1}
                    .ov-card-dusty{box-shadow:0 2px 3px rgba(107,63,74,.28),0 14px 26px rgba(107,63,74,.30),0 30px 48px -14px rgba(107,63,74,.45)}
                    .ov-card-rose{box-shadow:0 2px 3px rgba(150,60,90,.25),0 14px 26px rgba(150,60,90,.30),0 30px 48px -14px rgba(150,60,90,.45)}
                    .ov-card-lilac{box-shadow:0 2px 3px rgba(100,70,150,.25),0 14px 26px rgba(100,70,150,.28),0 30px 48px -14px rgba(100,70,150,.42)}
                    .ov-card-sage{box-shadow:0 2px 3px rgba(70,120,90,.25),0 14px 26px rgba(70,120,90,.28),0 30px 48px -14px rgba(70,120,90,.42)}
                `}</style>
                <div style={{ '--i': 0 } as React.CSSProperties} className="ov-in relative w-full shrink-0 border-b border-[#d9b9c0] pb-2 text-center">
                    <div className="mx-auto flex w-full flex-col items-center justify-center">
                        <h2 style={{ margin: 0 }} className="ov-month mx-auto cursor-default text-[clamp(2.4rem,8vw,3.4rem)] sm:text-[3.6rem]">{(data?.monthLabel ?? 'Month overview').replace(/\s+\d{4}$/, '')}</h2>
                        {data && (
                            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1" title={`Month rating: ${rating.hearts} of 5`} aria-label={`Month rating ${rating.hearts} of 5`}>
                                <div className="flex gap-0.5">
                                    {[1, 2, 3, 4, 5].map((value) => (
                                        <Heart key={value} style={{ '--h': value } as React.CSSProperties} className={`ov-heart size-5 sm:size-6 ${value <= rating.hearts ? 'fill-[#d2506f] text-[#d2506f] drop-shadow-[0_3px_4px_rgba(178,79,102,.4)]' : 'text-[#d9b9c0]'}`} />
                                    ))}
                                </div>
                                <span className="text-[12px] font-bold text-[#6f4a57]" style={{ fontFamily: "'Roboto', system-ui, sans-serif" }}>{rating.word}</span>
                                {previous && (() => {
                                    const diff = totals.score - previous.percent;
                                    return (
                                        <span className={`ov-chip rounded-full px-2.5 py-0.5 text-[10px] font-bold ${diff > 0 ? 'bg-[#d9efe1] text-[#2f7a52]' : diff < 0 ? 'bg-[#f6d6dc] text-[#a2415c]' : 'bg-white/70 text-[#6f4a57]'}`} style={{ fontFamily: "'Roboto', system-ui, sans-serif" }}>
                                            {diff > 0 ? `▲ ${diff}%` : diff < 0 ? `▼ ${Math.abs(diff)}%` : 'Same'} vs {previous.label}
                                        </span>
                                    );
                                })()}
                            </div>
                        )}
                    </div>
                </div>

                {error && <p className="mt-4 rounded-xl bg-red-100 p-3 text-sm text-red-800">{error}</p>}

                {!data ? (
                    <p className="py-14 text-center">Preparing your monthly story...</p>
                ) : (
                    <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-6">
                        <div className="mx-auto mt-3 grid w-full max-w-[220px] shrink-0 grid-cols-3 gap-2 sm:max-w-[210px] lg:mt-0 lg:w-[104px] lg:max-w-none lg:grid-cols-1 lg:gap-4">
                            {([
                                { label: 'Completion', value: `${totals.score}%`, tone: 'dusty', icon: <BarChart3 className="size-3 sm:size-3.5" />, bg: 'from-[#efd2dd] to-[#c993a7]', chip: 'text-[#6b3f4a]', edge: 'border-[#6b3f4a]' },
                                { label: 'Goals', value: totals.total, tone: 'dusty', icon: <Target className="size-3 sm:size-3.5" />, bg: 'from-[#efd2dd] to-[#c993a7]', chip: 'text-[#6b3f4a]', edge: 'border-[#6b3f4a]' },
                                { label: 'Completed', value: totals.completed, tone: 'dusty', icon: <CheckCircle2 className="size-3 sm:size-3.5" />, bg: 'from-[#efd2dd] to-[#c993a7]', chip: 'text-[#6b3f4a]', edge: 'border-[#6b3f4a]' },
                            ] as const).map((card) => (
                                <div key={card.label} style={{ '--i': [1, 2, 3][(['Completion', 'Goals', 'Completed'] as string[]).indexOf(card.label)] } as React.CSSProperties} className="ov-card ov-balloon ov-in flex aspect-square min-w-0 flex-col items-center justify-center rounded-full text-center">
                                    <span className={card.chip}>{card.icon}</span>
                                    <strong className="mt-0.5 block font-serif text-[1.15rem] leading-none text-[#4a2832] sm:text-[1.6rem]">{card.value}</strong>
                                    <p className="mt-0.5 text-[7px] font-bold uppercase tracking-[.06em] text-[#5b3340] sm:text-[9.5px] sm:tracking-[.12em]">{card.label}</p>
                                </div>
                            ))}
                        </div>

                        <HabitWheel monthKey={monthKey} monthName={(data.monthLabel ?? '').replace(/\s+\d{4}$/, '')} year={(data.monthLabel ?? '').match(/\d{4}$/)?.[0] ?? ''} />


                        <div className="mx-auto mt-3 grid w-full max-w-[220px] shrink-0 grid-cols-3 gap-2 sm:max-w-[210px] lg:mt-0 lg:w-[104px] lg:max-w-none lg:grid-cols-1 lg:gap-4">
                            {([
                                { key: 'money', title: 'Money tracker', sub: `${monthSpent.toLocaleString()} EGP`, icon: <img src={moneyBag} alt="" draggable={false} className="size-[22px] object-contain" />, onClick: () => setMoneyOpen(true) },
                                { key: 'achievements', title: 'Achievements', sub: `${achievements.length} saved`, icon: <img src={trophyImg} alt="" draggable={false} className="h-[22px] w-auto object-contain" />, onClick: () => setAchievementsOpen(true) },
                                { key: 'moments', title: 'Sweet moments', sub: `${memories.length} saved`, icon: <img src={sparklesImg} alt="" draggable={false} className="h-[22px] w-auto object-contain" />, onClick: () => setMomentsOpen(true) },
                            ] as const).map((item, index) => (
                                <button key={item.key} type="button" onClick={item.onClick} aria-label={`${item.title}: ${item.sub}`} style={{ '--i': index + 5 } as React.CSSProperties} className="ov-card ov-balloon ov-in ov-balloon-btn flex aspect-square min-w-0 cursor-pointer flex-col items-center justify-center rounded-full px-1 text-center">
                                    <span className="text-[#6b3f4a]">{item.icon}</span>
                                    <b className="mt-0.5 block text-[7.5px] font-bold uppercase leading-[1.1] tracking-[.04em] text-[#4a2832] sm:text-[10px]">{item.title}</b>
                                    <small className="mt-0.5 block text-[7px] font-semibold leading-none text-[#6b3f4a] sm:text-[9px]">{item.sub}</small>
                                </button>
                            ))}
                        </div>

                        {moneyOpen && (
                            <DetailOverlay title="Money tracker" subtitle={`${monthSpent.toLocaleString()} ${money?.currency ?? 'EGP'} spent this month`} icon={<img src={moneyBag} alt="" draggable={false} className="size-full object-contain drop-shadow-[0_4px_4px_rgba(80,40,20,.3)]" />} bare tone="violet" onClose={() => setMoneyOpen(false)}>
                                <div className="dt-money mx-auto w-full max-w-[560px]">
                                    <MoneySummary spent={monthSpent} money={money} />
                                    <MoneyChart data={spendingByDay} />
                                </div>
                            </DetailOverlay>
                        )}

                        {achievementsOpen && (
                            <DetailOverlay title="Achievements" subtitle={`${achievements.length} saved this month`} icon={<img src={trophyImg} alt="" draggable={false} className="size-full object-contain drop-shadow-[0_4px_4px_rgba(80,40,20,.3)]" />} bare tone="rose" onClose={() => setAchievementsOpen(false)}>
                                {achievements.length === 0 ? <EmptyState text="No achievements recorded this month." /> : <AchievementsCalendar monthKey={monthKey} items={achievements} />}
                            </DetailOverlay>
                        )}

                        {momentsOpen && (
                            <DetailOverlay title="Sweet moments" dateLine={momentDate ? new Date(`${momentDate}T12:00:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''} subtitle={`${memories.length} saved this month`} icon={<img src={sparklesImg} alt="" draggable={false} className="size-full object-contain drop-shadow-[0_3px_3px_rgba(120,80,10,.35)]" />} bare tone="rose" onClose={() => setMomentsOpen(false)}>
                                {memories.length === 0 ? <EmptyState text="No sweet moments recorded this month." /> : <MomentsFilmstrip items={memories} onDate={setMomentDate} />}
                            </DetailOverlay>
                        )}
                    </div>
                )}
            </section>
        </div>,
        document.body,
    );
}

function DetailOverlay({ title, subtitle, icon, tone, bare = false, dateLine = '', onClose, children }: { title: string; subtitle: string; icon: React.ReactNode; tone: 'rose' | 'violet'; bare?: boolean; dateLine?: string; onClose: () => void; children: React.ReactNode }) {
    useEffect(() => {
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', closeOnEscape);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', closeOnEscape);
        };
    }, [onClose]);

    return createPortal(
        <div className="dtl-overlay fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-[#2d1820]/68 p-2 backdrop-blur-lg sm:p-5" role="dialog" aria-modal="true" aria-label={title} onPointerDown={onClose}>
            <div onPointerDown={(event) => event.stopPropagation()} style={{ backgroundImage: `url(${weekBackground})`, backgroundSize: 'auto', backgroundPosition: 'center top', height: 'auto', minHeight: 0, display: 'flex' }} className="dtl-panel relative flex max-h-full w-full max-w-[560px] flex-col overflow-y-auto overscroll-contain rounded-[30px] border border-white/80 bg-[#f7e4e8] shadow-[0_35px_120px_rgba(38,19,27,.5)] sm:max-w-[760px]">
                <div className="flex shrink-0 items-center gap-3 border-b border-[#d9b9c0] px-5 pb-2 pt-3 sm:px-7">
                    {bare ? <span className="grid size-[min(68px,10vh)] shrink-0 place-items-center">{icon}</span> : <span className="dt-balloon grid size-14 shrink-0 place-items-center rounded-full text-[#6b3f4a]">{icon}</span>}
                    <div className="min-w-0 flex-1"><h3 style={{ margin: 0 }} className={bare ? 'dt-title-serif' : 'dt-title text-[2.6rem] sm:text-[3.2rem]'}>{title}</h3>{dateLine && <p key={dateLine} className="ac-text mt-0.5 text-[13px] font-semibold tracking-wide text-[#8f5a6c] sm:text-[14px]">{dateLine}</p>}</div>
                </div>
                <div className="dtl-content px-4 pb-4 pt-2 sm:px-7">{children}</div>
            </div>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Allura&family=Dancing+Script:wght@600;700&family=Playfair+Display:wght@700;800&display=swap');
                .dt-title{font-family:'Allura','Brittany Signature','Segoe Script',cursive;font-weight:400;line-height:1;color:#000;-webkit-text-stroke:.028em currentColor;letter-spacing:.04em}
                .dt-balloon{position:relative;background:radial-gradient(circle at 32% 26%,#fcebf1 0%,#ebc2d0 36%,#cd98ab 72%,#b47b92 100%);box-shadow:inset -7px -10px 18px rgba(107,63,74,.30),inset 6px 6px 12px rgba(255,255,255,.45),0 14px 22px rgba(107,63,74,.32),0 26px 36px -14px rgba(107,63,74,.42)}
                .dt-balloon::before{content:'';position:absolute;left:19%;top:11%;width:27%;height:16%;border-radius:50%;background:rgba(255,255,255,.7);transform:rotate(-32deg);filter:blur(1.2px);pointer-events:none}
                .dt-title-serif{font-family:'Times New Roman',Times,Georgia,serif;font-style:italic;font-weight:400;line-height:1.05;color:#000;font-size:clamp(1.5rem,min(8.6vw,7.5vh),3.1rem)}
                .dt-num{font-family:'Times New Roman',Times,Georgia,serif;font-weight:700}
                .dt-money{font-family:Arial,Helvetica,sans-serif}
                .dt-balloon>*{position:relative;z-index:1}
                .dt-balloon.dt-gold{background:radial-gradient(circle at 32% 26%,#fffaea 0%,#f9e4ad 36%,#e6bd6c 72%,#c18d3f 100%);box-shadow:inset -7px -10px 18px rgba(110,70,20,.30),inset 6px 6px 12px rgba(255,255,255,.5),0 14px 22px rgba(110,70,20,.32),0 26px 36px -14px rgba(110,70,20,.42)}
                @keyframes acIn{0%{opacity:0;transform:translateX(-40px) scale(.7)}60%{opacity:1;transform:translateX(5px) scale(1.06)}100%{opacity:1;transform:translateX(0) scale(1)}}
                @keyframes acCard{0%{opacity:0;transform:translateX(-50px) scale(.94)}100%{opacity:1;transform:translateX(0) scale(1)}}
                .ac-in{animation:acIn .6s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(var(--i,0) * 28ms + 120ms)}
                .ac-text{animation:acText .8s cubic-bezier(.3,.7,.2,1) .3s backwards}
                @keyframes acLeave{0%{transform:rotateY(0);filter:brightness(1);box-shadow:0 0 0 rgba(0,0,0,0)}60%{filter:brightness(.82)}100%{transform:rotateY(-105deg);filter:brightness(.6);opacity:0;box-shadow:12px 0 30px rgba(0,0,0,.4)}}
                .ac-leave{transform-origin:left center;backface-visibility:hidden;animation:acLeave .95s cubic-bezier(.45,.05,.35,1) forwards}
                @keyframes acText{0%{opacity:0;transform:translateY(10px)}100%{opacity:1;transform:translateY(0)}}
                .ac-thumb{transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,filter .25s ease;box-shadow:0 4px 8px rgba(107,63,74,.28);filter:saturate(.85) brightness(.95)}
                .ac-thumb:hover{transform:translateY(-4px) scale(1.06)}
                .ac-thumb.ac-thumb-on{transform:translateY(-5px) scale(1.12);filter:none;box-shadow:0 0 0 3px #fff,0 0 0 5px #9b6171,0 14px 22px rgba(107,63,74,.45)}
                .ac-day{transition:transform .22s cubic-bezier(.2,.8,.2,1),box-shadow .22s ease,filter .22s ease}
                .ac-day:hover{transform:translateY(-3px) scale(1.14);filter:brightness(1.06)}
                .ac-day.ac-selected{transform:scale(1.14);box-shadow:0 0 0 3px #fff,0 0 0 5px #c18d3f,0 12px 20px rgba(110,70,20,.4)}
                @keyframes stickerPop{0%{opacity:0;transform:scale(.2) rotate(-25deg)}70%{opacity:1;transform:scale(1.12) rotate(12deg)}100%{opacity:1;transform:scale(1) rotate(8deg)}}
                .money-sticker{animation:stickerPop .7s cubic-bezier(.34,1.56,.64,1) .3s backwards}
                .date-num{font-family:'Playfair Display',Georgia,serif;font-weight:800;color:#ffe9b8;line-height:1}
                .date-num-month{font-family:'Playfair Display',Georgia,serif;font-weight:700;color:#f6dce2}
                .date-day{font-family:'Dancing Script','Brush Script MT',cursive;font-weight:700;color:#b0762f;line-height:1.1}
                @keyframes overlayFade{from{opacity:0}to{opacity:1}}
                @keyframes panelPop{0%{opacity:0;transform:translateY(36px) scale(.96)}100%{opacity:1;transform:translateY(0) scale(1)}}
                @keyframes contentRise{0%{opacity:0;transform:translateY(18px)}100%{opacity:1;transform:translateY(0)}}
                .dtl-overlay{animation:overlayFade .22s ease-out both}
                .dtl-panel{animation:panelPop .42s cubic-bezier(.16,1,.3,1) both;transform-origin:center top}
                .dtl-content{animation:contentRise .5s .1s cubic-bezier(.16,1,.3,1) both}
                .monthly-close{transition:transform .25s ease,background-color .25s ease,box-shadow .25s ease}
                @keyframes cardIn{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
                .detail-card{animation:cardIn .45s cubic-bezier(.16,1,.3,1) both}
                @keyframes badgePop{0%{opacity:0;transform:scale(.4) rotate(-14deg)}60%{opacity:1;transform:scale(1.12) rotate(4deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
                @keyframes badgeShine{0%{transform:translateX(-130%) skewX(-20deg)}60%,100%{transform:translateX(230%) skewX(-20deg)}}
                @keyframes dateTextIn{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:translateX(0)}}
                .date-badge{animation:badgePop .7s .25s cubic-bezier(.34,1.56,.64,1) both;transition:transform .3s ease}
                .date-badge-shine{position:absolute;inset:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent);animation:badgeShine 3.2s 1s ease-in-out infinite}
                .date-badge-text{animation:dateTextIn .5s .5s ease-out both}
                .detail-card:hover .date-badge{transform:rotate(-6deg) scale(1.08)}
                .monthly-close:hover{transform:rotate(90deg) scale(1.06);background:#f8e8ec;box-shadow:0 10px 25px rgba(116,70,83,.16)}
                @media (prefers-reduced-motion:reduce){.ac-leave{display:none}.ac-in,.ac-text,.ac-leave,.dtl-overlay,.dtl-panel,.dtl-content,.detail-card,.date-badge,.date-badge-shine,.date-badge-text{animation:none}.monthly-close{transition:none}}
            `}</style>
        </div>,
        document.body,
    );
}

// The top of the money window: what was spent, what is left of the month's money, and the sticker when the savings goal is reached.
function MoneySummary({ spent, money }: { spent: number; money: MoneyPlan | null }) {
    const currency = money?.currency ?? 'EGP';
    const hasPlan = !!money && money.starting > 0;
    const remaining = hasPlan && money ? money.starting - money.committed - spent : null;
    const goal = money?.goal ?? 0;
    const reached = remaining !== null && goal > 0 && remaining >= goal;
    const fmt = (value: number) => Math.round(value).toLocaleString();

    return (
        <>
            <div className={`mx-auto flex max-w-[340px] items-center justify-center gap-4 sm:gap-6 ${reached ? 'mt-12' : 'mt-3'}`}>
                <div className="dt-balloon dt-gold flex aspect-square w-[min(34%,16vh)] min-w-0 flex-col items-center justify-center rounded-full px-1 text-center">
                    <p className="text-[8px] font-bold uppercase leading-tight tracking-[.08em] text-[#6b4a1f] sm:text-[10px]">Spent</p>
                    <strong className="mt-0.5 block dt-num text-[1.25rem] leading-none text-[#4a2f12] sm:text-[1.8rem]">{fmt(spent)}</strong>
                    <span className="mt-0.5 text-[9px] font-bold text-[#7a5a28] sm:text-[11px]">{currency}</span>
                </div>
                <div className="relative w-[min(34%,16vh)] min-w-0">
                    <div className="dt-balloon dt-gold flex aspect-square w-full flex-col items-center justify-center rounded-full px-1 text-center">
                        <p className="text-[8px] font-bold uppercase leading-tight tracking-[.08em] text-[#6b4a1f] sm:text-[10px]">{remaining !== null && remaining < 0 ? 'Over by' : 'Remaining'}</p>
                        <strong className={`mt-0.5 block dt-num leading-none sm:text-[1.8rem] ${remaining === null ? 'text-[1.25rem] text-[#8f6c70]' : 'text-[1.25rem] text-[#4a2f12]'}`}>{remaining === null ? '—' : fmt(Math.abs(remaining))}</strong>
                        {remaining !== null && <span className="mt-0.5 text-[9px] font-bold text-[#7a5a28] sm:text-[11px]">{currency}</span>}
                    </div>
                    {reached && <img src={moneySticker} alt="Savings goal reached" className="money-sticker pointer-events-none absolute -right-[18%] -top-[48%] w-[62%] rotate-[8deg] drop-shadow-[0_8px_10px_rgba(150,60,90,.35)]" />}
                </div>
            </div>
            {hasPlan && goal > 0 && (
                <p className="mt-4 text-center text-xs font-semibold text-[#8f5a6c]">
                    {reached ? `You reached your savings goal of ${fmt(goal)} ${currency} 🎉` : `${fmt(goal - (remaining ?? 0))} ${currency} left to reach your savings goal of ${fmt(goal)}`}
                </p>
            )}
        </>
    );
}

// The month's daily spending: soft pink bars, the highest day in a deeper pink with its amount, and thin dashes on the days with no spending.
function MoneyChart({ data }: { data: Array<{ day: number; amount: number }> }) {
    const active = data.filter((item) => item.amount > 0).length;
    const maxValue = Math.max(...data.map((item) => item.amount), 0);
    const top = data.findIndex((item) => item.amount === maxValue && maxValue > 0);
    const width = 360, height = 150, left = 10, right = 10, topPad = 22, bottom = 20;
    const plotWidth = width - left - right, plotHeight = height - topPad - bottom;
    const slot = plotWidth / Math.max(data.length, 1);

    return (
        <div className="mt-3 rounded-[24px] bg-white/70 p-3 shadow-[0_2px_3px_rgba(150,60,90,.18),0_14px_26px_rgba(150,60,90,.2)] sm:p-4">
            <div className="flex items-end justify-between gap-3">
                <div>
                    <p className="text-[9px] font-extrabold uppercase tracking-[.18em] text-[#9b6171]">Daily spending</p>
                    <h4 className="dt-num text-[19px] leading-tight text-[#4a2f12]">Month flow</h4>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#8f4a62] shadow-[0_2px_6px_rgba(150,60,90,.2)]">{active} active {active === 1 ? 'day' : 'days'}</span>
            </div>
            <svg viewBox={`0 0 ${width} ${height}`} className="mt-1 block h-auto w-full" style={{ maxHeight: '26vh' }} role="img" aria-label="Daily spending bar chart">
                <defs>
                    <linearGradient id="mcBar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#e48aa5" /><stop offset="1" stopColor="#f6c0cf" /></linearGradient>
                    <linearGradient id="mcTop" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#a23c5c" /><stop offset="1" stopColor="#d2506f" /></linearGradient>
                </defs>
                {data.map((item, index) => {
                    const x = left + index * slot + 1.5;
                    const barWidth = slot - 3;
                    const barHeight = item.amount > 0 ? Math.max(6, (item.amount / maxValue) * plotHeight) : 0;
                    const y = topPad + plotHeight - barHeight;
                    return (
                        <g key={item.day}>
                            {item.amount > 0
                                ? <rect x={x} y={y} width={barWidth} height={barHeight} rx={3} fill={index === top ? 'url(#mcTop)' : 'url(#mcBar)'} />
                                : <rect x={x} y={topPad + plotHeight - 2} width={barWidth} height={2} rx={1} fill="#e8cdd5" />}
                            {index === top && <text x={x + barWidth / 2} y={y - 5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#7a2e48">{Math.round(item.amount).toLocaleString()}</text>}
                            {[1, 5, 10, 15, 20, 25, 30].includes(item.day) && <text x={x + barWidth / 2} y={height - 5} textAnchor="middle" fontSize="9" fill="#8f6c70">{item.day}</text>}
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}

// The month as a calendar: days with an entry are colored balloons; tapping one shows it in the card below, turning the page like a book.
type DayEntry = { date: string; node: React.ReactNode };
function MonthDayCalendar({ monthKey, entries, tone, cardClass, leaveBg }: { monthKey: string; entries: DayEntry[]; tone: 'gold' | 'rose'; cardClass: string; leaveBg: string }) {
    const [year, month] = monthKey.slice(0, 7).split('-').map(Number);
    const days = new Date(year, month, 0).getDate();
    const offset = new Date(year, month - 1, 1).getDay();
    const byDate = new Map(entries.map((item) => [item.date, item.node]));
    const [selected, setSelected] = useState<string>('');
    const [leaving, setLeaving] = useState<React.ReactNode>(null);
    const [flip, setFlip] = useState(0);
    const current = byDate.get(selected);
    // turning to another day: the old page flips away like a book page and the new one is revealed under it
    const choose = (date: string) => {
        if (date === selected) return;
        setLeaving(current ?? null);
        setFlip((value) => value + 1);
        setSelected(date);
    };
    const keyFor = (day: number) => `${monthKey.slice(0, 7)}-${String(day).padStart(2, '0')}`;

    return (
        <div className="mx-auto w-full max-w-[560px]">
            <div className="mx-auto mt-1 w-full" style={{ width: 'min(100%, 46vh)' }}>
                <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-extrabold uppercase text-[#9b6171]">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => <span key={index}>{label}</span>)}
                </div>
                <div className="mt-1.5 grid grid-cols-7 gap-1.5">
                    {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}
                    {Array.from({ length: days }, (_, index) => {
                        const day = index + 1;
                        const date = keyFor(day);
                        const has = byDate.has(date);
                        const isSelected = selected === date;
                        return has ? (
                            <button key={day} type="button" onClick={() => choose(date)} aria-label={`Entry on day ${day}`} style={{ '--i': index + 1 } as React.CSSProperties} className={`ac-in ac-day dt-balloon ${tone === 'gold' ? 'dt-gold' : ''} grid aspect-square cursor-pointer place-items-center rounded-full border-0 p-0 ${isSelected ? 'ac-selected' : ''}`}>
                                <span className="dt-num text-[13px] leading-none text-[#4a2f12] sm:text-[15px]">{day}</span>
                            </button>
                        ) : (
                            <span key={day} style={{ '--i': index + 1 } as React.CSSProperties} className="ac-in grid aspect-square place-items-center rounded-full bg-white/55 text-[11px] font-semibold text-[#b58a96] sm:text-[12px]">{day}</span>
                        );
                    })}
                </div>
            </div>
            <article className={`relative mx-auto mt-5 flex min-h-[120px] items-center justify-center overflow-hidden rounded-[22px] border-0 p-6 text-center [perspective:1100px] ${cardClass}`}>
                {current && <div key={selected} className="ac-text w-full">{current}</div>}
                {leaving !== null && (
                    <div key={flip} onAnimationEnd={() => setLeaving(null)} style={{ background: leaveBg }} className="ac-leave absolute inset-0 flex items-center justify-center p-6 text-center">
                        <div className="w-full">{leaving}</div>
                    </div>
                )}
            </article>
        </div>
    );
}

function AchievementsCalendar({ monthKey, items }: { monthKey: string; items: Achievement[] }) {
    const entries = items.map((item) => ({ date: item.entry_date, node: <p className="whitespace-pre-wrap text-sm font-medium leading-7 text-[#4f343d]">{item.win_text}</p> }));
    return <MonthDayCalendar monthKey={monthKey} entries={entries} tone="gold" leaveBg="#dcc1cb" cardClass="bg-[#ceaebb9d] shadow-[0_4px_6px_rgba(107,63,74,.30),0_18px_32px_rgba(107,63,74,.42),0_36px_60px_-12px_rgba(107,63,74,.5)]" />;
}

// Sweet moments: the chosen photo and its caption in a big card, and a film strip of small photos under it that slides sideways.
function MomentsFilmstrip({ items, onDate }: { items: Memory[]; onDate: (date: string) => void }) {
    const list = useMemo(() => [...items].sort((x, y) => x.moment_date.localeCompare(y.moment_date)), [items]);
    const [index, setIndex] = useState(0);
    const [leaving, setLeaving] = useState<Memory | null>(null);
    const [flip, setFlip] = useState(0);
    const stripRef = useRef<HTMLDivElement>(null);
    const drag = useRef({ down: false, x: 0, left: 0, moved: false });
    const safeIndex = Math.min(index, list.length - 1);
    const current = list[safeIndex];

    const choose = (next: number) => {
        if (next === safeIndex) return;
        setLeaving(current ?? null);
        setFlip((value) => value + 1);
        setIndex(next);
    };

    useEffect(() => { onDate(current?.moment_date ?? ''); }, [current?.moment_date]);

    useEffect(() => {
        const strip = stripRef.current;
        const thumb = strip?.children[safeIndex] as HTMLElement | undefined;
        if (strip && thumb) strip.scrollTo({ left: thumb.offsetLeft - strip.clientWidth / 2 + thumb.clientWidth / 2, behavior: 'smooth' });
    }, [safeIndex]);

    // every moment sits in the same fixed-size box, centered, so the card never changes size
    const content = (memory: Memory) => (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3">
            {memory.imageUrl && <div className="flex min-h-0 w-full flex-1 items-center justify-center"><img src={memory.imageUrl} alt="" className="max-h-full max-w-full rounded-2xl object-contain shadow-[0_8px_18px_rgba(107,63,74,.3)]" /></div>}
            {memory.caption && (memory.imageUrl
                ? <p className="line-clamp-3 shrink-0 whitespace-pre-wrap text-sm font-medium leading-6 text-[#4f343d]">{memory.caption}</p>
                : <p className="max-h-full overflow-y-auto whitespace-pre-wrap px-3 font-serif text-[1.05rem] italic leading-8 text-[#4f343d]">“{memory.caption}”</p>)}
        </div>
    );

    if (!current) return null;
    return (
        <div className="mx-auto w-full max-w-[560px]">
            <article className="relative mx-auto flex h-[min(46vh,340px)] items-center justify-center overflow-hidden rounded-[22px] border-0 bg-[#ceaebb9d] p-4 text-center shadow-[0_4px_6px_rgba(107,63,74,.30),0_18px_32px_rgba(107,63,74,.42),0_36px_60px_-12px_rgba(107,63,74,.5)] [perspective:1100px]">
                <div key={current.id} className="ac-text h-full w-full">{content(current)}</div>
                {leaving && (
                    <div key={flip} onAnimationEnd={() => setLeaving(null)} style={{ background: '#dcc1cb' }} className="ac-leave absolute inset-0 flex items-center justify-center p-4 text-center">{content(leaving)}</div>
                )}
            </article>
            <div
                ref={stripRef}
                onWheel={(event) => { if (stripRef.current) stripRef.current.scrollLeft += event.deltaY + event.deltaX; }}
                onPointerDown={(event) => { drag.current = { down: true, x: event.clientX, left: stripRef.current?.scrollLeft ?? 0, moved: false }; }}
                onPointerMove={(event) => {
                    if (!drag.current.down || !stripRef.current) return;
                    const delta = event.clientX - drag.current.x;
                    if (Math.abs(delta) > 5) drag.current.moved = true;
                    stripRef.current.scrollLeft = drag.current.left - delta;
                }}
                onPointerUp={() => { drag.current.down = false; }}
                onPointerLeave={() => { drag.current.down = false; }}
                className="mt-5 flex cursor-grab gap-3 overflow-x-auto px-1 pb-4 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {list.map((memory, i) => (
                    <button key={memory.id} type="button" onClick={() => { if (!drag.current.moved) choose(i); }} aria-label={`Moment ${i + 1}`} style={{ '--i': i } as React.CSSProperties} className={`ac-in ac-thumb relative size-[min(76px,11vh)] shrink-0 overflow-hidden rounded-2xl border-0 bg-white/60 p-0 ${i === safeIndex ? 'ac-thumb-on' : ''}`}>
                        {memory.imageUrl
                            ? <img src={memory.imageUrl} alt="" draggable={false} className="size-full object-cover" />
                            : <span className="grid size-full place-items-center bg-gradient-to-br from-[#f6dbe3] to-[#d9a9ba] p-1.5 font-serif text-[9px] italic leading-tight text-[#5b3340]"><span className="line-clamp-4">“{memory.caption}”</span></span>}
                        <span className="absolute bottom-0.5 right-1 text-[10px] font-extrabold text-white [text-shadow:0_1px_3px_rgba(0,0,0,.7)]">{Number(memory.moment_date.slice(8, 10))}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

function EmptyState({ text }: { text: string }) {
    return <p className="rounded-2xl border border-dashed border-[#dfcbd1] bg-white/75 px-5 py-12 text-center text-sm italic text-[#92747b]">{text}</p>;
}
