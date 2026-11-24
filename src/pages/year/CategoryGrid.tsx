import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent } from 'react';

import { Check, ChevronLeft, ChevronRight, Menu, Move, Plus, Target, Repeat2, X } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Rnd } from 'react-rnd';
import { supabase } from '../../lib/supabase';
import { MonthlyOverviewButton } from '../MonthlyOverviewPage';
import { useMoneyPanel } from '../../components/MonthMoneySetup';
import { SharedSidebar } from '../../components/SharedSidebar';
import { MonthCalendar } from '../../components/MonthCalendar';
import { AddButton } from '../../components/AddButton';
import { ContinueButton } from '../../components/ContinueButton';
import paperBackground from './image.png';
import brainMind from './Designer (4).png';
import speechBubble1 from './speech-bubble-1.png';
import speechBubble3 from './speech-bubble-3.png';
import speechBubble5 from './speech-bubble-5.png';

type Goal = {
    id: string;
    text: string;
    done: boolean;
    position: number;
    usedWeeks: number;
};

type CategoryImageKey =
    | 'health'
    | 'career'
    | 'worship'
    | 'self-care'
    | 'money'
    | 'book'
    | 'star'
    | 'leaf'
    | 'new';

type Category = {
    id: string;
    name: string;
    image: CategoryImageKey;
    accentColor: string;
    prompt: string;
    goals: Goal[];
    isCustom: boolean;
    position: number;
};

type BubbleLayout = { left: number; top: number; width: number; rotation?: number };

type CategoryRow = {
    id: string;
    name: string;
    image_key: CategoryImageKey;
    accent_color: string;
    prompt: string;
    is_custom: boolean;
    position: number;
};

type GoalRow = { id: string; category_id: string; goal_text: string; is_done: boolean; position: number };

type YearCache = {
    savedAt: number;
    journalId: string | null;
    userId: string | null;
    categories: Category[];
};

const CATEGORY_IMAGES: Record<CategoryImageKey, string> = {
    health: '/screen.png',
    career: '/career-and-work.png',
    worship: '/screen copy.png',
    'self-care': '/screen copy 2.png',
    money: '/screen copy 3.png',
    book: '/career-and-work.png',
    star: '/screen copy 3.png',
    leaf: '/screen.png',
    new: '/screen.png',
};

// one place for the page-heading look: change the colour here (or per page) without touching the font
const PAGE_HEADING_FONT = "'Chewy', 'Segoe Script', cursive";
const PAGE_HEADING_COLOR = '#a8667f'; // month name only
const HOME_HEADING_COLOR = '#c96f91'; // exactly the Home card headings; used for the bubble names

const BACKGROUND_IMAGE = '/year-planner-background.png';

// the speech bubbles a category can wear; `tail` is the side its tail points to in the picture itself
const SPEECH_BUBBLES: Array<{ src: string; tail: 'left' | 'right' }> = [
    { src: speechBubble1, tail: 'left' },
    { src: speechBubble3, tail: 'right' },
    { src: speechBubble5, tail: 'left' },
];

// the same pastel colours as the little thought bubbles around the brain: blue, orange, pink, lilac.
// The pictures are pink, so each colour is a CSS filter on top of them.
// Tuned against the thought bubbles around the brain: near-white soft fills (cream, lavender, blush) with a darker, muted outline.
const BUBBLE_COLORS = {
    blue: 'hue-rotate(-92deg) saturate(.42) brightness(1.1) contrast(.88)',
    orange: 'hue-rotate(30deg) saturate(.48) brightness(1.1) contrast(.9)',
    pink: 'saturate(.5) brightness(1.08) contrast(.9)',
    lilac: 'hue-rotate(-58deg) saturate(.38) brightness(1.12) contrast(.88)',
};
// the soft tint laid over each bubble's picture (multiplied), on top of the filters above
const BUBBLE_TINTS: Record<keyof typeof BUBBLE_COLORS, string> = {
    blue: '#eef7fc',
    orange: '#fff5e8',
    pink: '#fff1f5',
    lilac: '#f4effb',
};
// colours by place in the grid, so neighbours (side by side and one above the other) never match
const BUBBLE_COLOR_ORDER: Array<keyof typeof BUBBLE_COLORS> = ['blue', 'orange', 'pink', 'lilac', 'orange', 'blue'];

// every category gets one of them by chance, but always the same one for the same category
function bubbleSkinIndex(id: string) {
    let hash = 0;
    for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return hash % SPEECH_BUBBLES.length;
}

const IMAGE_OPTIONS: CategoryImageKey[] = [
    'health',
    'career',
    'worship',
    'self-care',
    'money',
    'book',
    'star',
    'leaf',
];

// the six categories every month starts with, in this order
const DEFAULT_CATEGORIES = [
    {
        name: 'Health',
        image_key: 'health' as CategoryImageKey,
        accent_color: '#a86a69',
        prompt: 'What would make your body feel more alive this month?',
        is_custom: false,
        position: 0,
    },
    {
        name: 'Faith',
        image_key: 'worship' as CategoryImageKey,
        accent_color: '#86607e',
        prompt: 'What would help your worship feel more consistent this month?',
        is_custom: false,
        position: 1,
    },
    {
        name: 'Relationships',
        image_key: 'money' as CategoryImageKey,
        accent_color: '#a87535',
        prompt: 'Who would you love to give more time and care to this month?',
        is_custom: false,
        position: 2,
    },
    {
        name: 'Self',
        image_key: 'self-care' as CategoryImageKey,
        accent_color: '#b46a80',
        prompt: 'What does taking care of yourself look like day to day?',
        is_custom: false,
        position: 3,
    },
    {
        name: 'Learning & Career',
        image_key: 'career' as CategoryImageKey,
        accent_color: '#a96048',
        prompt: 'What would you love to learn or build this month?',
        is_custom: false,
        position: 4,
    },
    {
        name: 'Wishlist',
        image_key: 'star' as CategoryImageKey,
        accent_color: '#8b6e63',
        prompt: 'What would you love to have or experience this month?',
        is_custom: false,
        position: 5,
    },
];

function normalizeCategoryName(name: string) {
    const normalizedNames: Record<string, string> = {
        'Health and energy': 'Health',
        'Career and work': 'Career',
        Worship: 'Faith',
        'Self-care': 'Self',
        Money: 'Relationships',
    };
    return normalizedNames[name] ?? name;
}

function readYearCache(cacheKey: string): YearCache | null {
    try {
        const cachedValue = localStorage.getItem(cacheKey);

        if (!cachedValue) {
            return null;
        }

        const cache = JSON.parse(cachedValue) as YearCache;
        if (!Array.isArray(cache.categories)) {
            return null;
        }
        return {
            ...cache,
            categories: cache.categories.map((category) => ({
                ...category,
                name: normalizeCategoryName(category.name),
                goals: (category.goals ?? []).map((goal) => ({ ...goal, usedWeeks: goal.usedWeeks ?? 0 })),
            })),
        };
    } catch {
        localStorage.removeItem(cacheKey);
        return null;
    }
}

function statusLabel(goals: Goal[]) {
    if (goals.length === 0) return 'Not started';
    const done = goals.filter((goal) => goal.done).length;
    return `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} • ${Math.round((done / goals.length) * 100)}% completed`;
}

function progressPercent(goals: Goal[]) {
    if (goals.length === 0) return 0;
    return Math.round(
        (goals.filter((goal) => goal.done).length / goals.length) * 100,
    );
}

function EditIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </svg>
    );
}

function TrashIcon() {
    return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" />
        </svg>
    );
}

type CategoryGridProps = {
    goToVisionBoard: () => void;
};

export function CategoryGrid({ goToVisionBoard }: CategoryGridProps) {
    const navigate = useNavigate();
    const location = useLocation();
    const [params] = useSearchParams();
    const requiredPlanning = params.get('planning') === 'required';
    const requestedMonth = params.get('month');
    const returnTo = params.get('return');
    const requestedDay = returnTo?.match(/date=(\d{4}-\d{2}-\d{2})/)?.[1] ?? `${requestedMonth ?? new Date().toISOString().slice(0, 7)}-01`;
    const monthSwipeStartX = useRef<number | null>(null);
    const [calendarCursor, setCalendarCursor] = useState(
        () => requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
            ? new Date(`${requestedMonth}-01T12:00:00`)
            : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
    const currentYear = calendarCursor.getFullYear();
    const selectedMonthKey = `${currentYear}-${String(calendarCursor.getMonth() + 1).padStart(2, '0')}-01`;
    const currentMonthLabel = calendarCursor.toLocaleDateString('en', { month: 'long', year: 'numeric' });
    const cacheKey = `month-plan-cache-${selectedMonthKey}`;
    const cachedMonth = readYearCache(cacheKey);

    const [journalId, setJournalId] = useState<string | null>(cachedMonth?.journalId ?? null);
    const [userId, setUserId] = useState<string | null>(cachedMonth?.userId ?? null);
    const [categories, setCategories] = useState<Category[]>(cachedMonth?.categories ?? []);
    const [loadingMonth, setLoadingMonth] = useState(!cachedMonth);
    const [openId, setOpenId] = useState<string | null>(null);
    const bubbleLayoutKey = `category-bubble-layout-v11-${selectedMonthKey}`;
    const [bubbleLayouts, setBubbleLayouts] = useState<Record<string, BubbleLayout>>(() => {
        try { return JSON.parse(localStorage.getItem(bubbleLayoutKey) ?? '{}') as Record<string, BubbleLayout>; }
        catch { return {}; }
    });
    // set from the moment a second finger lands until a moment after the last one lifts, so <Rnd> never mistakes a pinch for a drag or a tap
    const pinchLock = useRef(false);
    const brainPinchLock = useRef(false);
    const dragStartPoint = useRef<{ x: number; y: number } | null>(null);
    const brainLayoutKey = `mind-brain-layout-v1-${selectedMonthKey}`;
    const [brainLayout, setBrainLayout] = useState<BubbleLayout>(() => {
        try { return JSON.parse(localStorage.getItem(brainLayoutKey) ?? '{"left":35,"top":51,"width":30,"rotation":0}') as BubbleLayout; }
        catch { return { left: 35, top: 51, width: 30, rotation: 0 }; }
    });
    const bubbleRotateState = useRef<{ id: string; centerX: number; centerY: number; startAngle: number; originalRotation: number; base: BubbleLayout } | null>(null);
    const brainRotateState = useRef<{ centerX: number; centerY: number; startAngle: number; originalRotation: number } | null>(null);
    // two-finger gestures: which fingers are down, and the starting numbers of the current pinch
    const bubblePointers = useRef(new Map<number, { x: number; y: number }>());
    const bubbleGestureId = useRef<string | null>(null);
    const bubblePinch = useRef<{ id: string; d0: number; lastAngle: number; totalAngle: number; w0: number; rot0: number; cx: number; cy: number; base: BubbleLayout } | null>(null);
    const brainPointers = useRef(new Map<number, { x: number; y: number }>());
    const brainPinch = useRef<{ d0: number; lastAngle: number; totalAngle: number; w0: number; rot0: number; cxPct: number; cyPct: number } | null>(null);
    const [draggingBrain, setDraggingBrain] = useState(false);
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
    const [editingGoal, setEditingGoal] = useState<{
        categoryId: string;
        goalId: string;
        text: string;
    } | null>(null);
    const [error, setError] = useState('');
    const [panelPos, setPanelPos] = useState<{ left: number; top: number; width: number; maxHeight: number; side: 'left' | 'right' } | null>(null);
    const [panelColor, setPanelColor] = useState('');
    const [spotlight, setSpotlight] = useState<{ x: number; y: number; rx: number; ry: number } | null>(null);
    const [quickAdd, setQuickAdd] = useState<{ step: 'choose' | 'form'; categoryId: string; left: number; top?: number; bottom?: number; width: number; text: string; itemType: 'goal' | 'habit'; scheduleType: 'daily' | 'specific_days' | 'times_per_week'; times: number; weekdays: number[]; color: string } | null>(null);
    const quickInputRef = useRef<HTMLInputElement>(null);
    const goalsDialogRef = useRef<HTMLElement>(null);
    const lastBubbleFocusRef = useRef<HTMLElement | null>(null);
    const [goalPendingDelete, setGoalPendingDelete] = useState<{ categoryId: string; goalId: string; text: string } | null>(null);
    const [flyers, setFlyers] = useState<Array<{ key: number; text: string; x: number; y: number; dx: number; dy: number }>>([]);
    const [receivingId, setReceivingId] = useState<string | null>(null);
    const flyerKey = useRef(0);
    const [calendarOpen, setCalendarOpen] = useState(false);
    const money = useMoneyPanel(selectedMonthKey, leavePanel);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [overviewSignal, setOverviewSignal] = useState(0);
    // Same shell as the Vision Board page: the board area is measured so the fixed Continue button sits under its centre,
    // and the docked sidebar width is reserved on large screens. Identical numbers on both pages = buttons never jump.
    const layoutRef = useRef<HTMLDivElement>(null);
    const [continueLeft, setContinueLeft] = useState<number | null>(null);
    const [sidebarInset, setSidebarInset] = useState(0);

    // the month title uses the same Chewy font as the Home card headings: load it as soon as this page opens
    useEffect(() => {
        const id = 'chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&display=swap';
        document.head.appendChild(link);
    }, []);

    // the calendar still uses Allura / Roboto
    useEffect(() => {
        const id = 'allura-roboto-fonts';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Allura&display=swap';
        document.head.appendChild(link);
    }, []);

    useEffect(() => {
        const layout = layoutRef.current;
        if (!layout) return;
        const update = () => {
            const rect = layout.getBoundingClientRect();
            setContinueLeft(Math.round(rect.left + rect.width / 2));
            if (window.innerWidth >= 1024) {
                const sidebar = document.querySelector('.vision-sidebar') as HTMLElement | null;
                const sidebarRect = sidebar?.getBoundingClientRect();
                const docked = sidebarRect && sidebarRect.width > 0 && sidebarRect.left <= 1;
                setSidebarInset(docked ? Math.round(sidebarRect.right) : 268);
            } else {
                setSidebarInset(0);
            }
        };
        update();
        const frame = window.requestAnimationFrame(update);
        const observer = new ResizeObserver(update);
        observer.observe(layout);
        window.addEventListener('orientationchange', update);
        window.addEventListener('resize', update);
        return () => {
            window.cancelAnimationFrame(frame);
            observer.disconnect();
            window.removeEventListener('orientationchange', update);
            window.removeEventListener('resize', update);
        };
    }, []);

    const writeMonthCache = useCallback(
        (nextCategories: Category[], nextJournalId: string | null, nextUserId: string | null) => {
            const cache: YearCache = {
                savedAt: Date.now(),
                journalId: nextJournalId,
                userId: nextUserId,
                categories: nextCategories,
            };
            localStorage.setItem(cacheKey, JSON.stringify(cache));
        },
        [cacheKey],
    );

    const updateCategories = useCallback(
        (updater: (current: Category[]) => Category[]) => {
            setCategories((current) => {
                const next = updater(current);
                writeMonthCache(next, journalId, userId);
                return next;
            });
        },
        [journalId, userId, writeMonthCache],
    );

    const loadYear = useCallback(async () => {
        setError('');
        setLoadingMonth(categories.length === 0);

        const {
            data: { session },
            error: sessionError,
        } = await supabase.auth.getSession();
        const user = session?.user;

        if (sessionError || !user) {
            setError('Your session has expired. Please log in again.');
            return;
        }

        const { data: journal, error: journalError } = await supabase
            .from('monthly_plans')
            .upsert(
                {
                    user_id: user.id,
                    plan_month: selectedMonthKey,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id,plan_month' },
            )
            .select('id')
            .single();

        if (journalError || !journal) {
            setError(journalError?.message ?? 'Could not load the journal.');
            return;
        }

        let { data: categoryRows, error: categoryError } = await supabase
            .from('monthly_categories')
            .select('id, name, image_key, accent_color, prompt, is_custom, position')
            .eq('monthly_plan_id', journal.id)
            .order('position', { ascending: true });

        if (categoryError) {
            setError(categoryError.message);
            return;
        }

        // One-time clean-up of this month: the old categories (including the leftover "New category" ones) are removed
        // together with their goals, and the new six are created below. It only runs while the month still has no
        // "Wishlist" / "Learning & Career" category, and it never runs twice for the same month on this device.
        const migrationKey = `month-categories-v2-${selectedMonthKey}`;
        const hasNewSet = (categoryRows ?? []).some((category) => category.name === 'Wishlist' || category.name === 'Learning & Career');
        if (categoryRows && categoryRows.length > 0 && !hasNewSet && !localStorage.getItem(migrationKey)) {
            const oldCategoryIds = categoryRows.map((category) => category.id);
            // the weekly steps point at these categories, so they have to go first or the database refuses the delete
            const { error: stepsError } = await supabase.from('weekly_step_assignments').delete().in('category_id', oldCategoryIds);
            if (stepsError) {
                setError(stepsError.message);
                return;
            }
            // weekly_tasks_category_id_fkey: tasks keep existing but stop pointing at the categories that are about to go
            const { error: tasksError } = await supabase.from('weekly_tasks').update({ category_id: null }).in('category_id', oldCategoryIds);
            if (tasksError) {
                setError(tasksError.message);
                return;
            }
            const { data: oldGoals } = await supabase.from('monthly_goals').select('id').in('category_id', oldCategoryIds);
            const oldGoalIds = (oldGoals ?? []).map((goal) => goal.id);
            if (oldGoalIds.length > 0) {
                await supabase.from('weekly_goal_selections').delete().in('monthly_goal_id', oldGoalIds);
                await supabase.from('monthly_goals').delete().in('id', oldGoalIds);
            }
            const { error: cleanupError } = await supabase.from('monthly_categories').delete().in('id', oldCategoryIds);
            if (cleanupError) {
                setError(cleanupError.message);
                return;
            }
            categoryRows = [];
        }

        if (!categoryRows || categoryRows.length === 0) {
            const { data: insertedCategories, error: insertError } =
                await supabase
                    .from('monthly_categories')
                    .upsert(
                        DEFAULT_CATEGORIES.map((category) => ({
                            monthly_plan_id: journal.id,
                            user_id: user.id,
                            ...category,
                        })),
                        { onConflict: 'monthly_plan_id,position' },
                    )
                    .select('id, name, image_key, accent_color, prompt, is_custom, position');

            if (insertError) {
                setError(insertError.message);
                return;
            }

            categoryRows = insertedCategories;
        }
        localStorage.setItem(migrationKey, '1');

        const rows = ((categoryRows ?? []) as CategoryRow[]).sort((a, b) => a.position - b.position);
        const legacyRows = rows.filter((category) => normalizeCategoryName(category.name) !== category.name);
        if (legacyRows.length > 0) {
            const renameResults = await Promise.all(
                legacyRows.map((category) =>
                    supabase
                        .from('monthly_categories')
                        .update({ name: normalizeCategoryName(category.name), updated_at: new Date().toISOString() })
                        .eq('id', category.id),
                ),
            );
            const renameFailure = renameResults.find((result) => result.error);
            if (renameFailure?.error) setError(renameFailure.error.message);
        }
        const categoryIds = rows.map((category) => category.id);
        let goalRows: GoalRow[] = [];

        if (categoryIds.length > 0) {
            const { data: goalsData, error: goalsError } = await supabase
                .from('monthly_goals')
                .select('id, category_id, goal_text, is_done, position')
                .in('category_id', categoryIds)
                .order('position', { ascending: true });

            if (goalsError) {
                setError(goalsError.message);
                return;
            }

            goalRows = (goalsData ?? []) as GoalRow[];
        }

        const goalIds = goalRows.map((goal) => goal.id);
        let usageRows: Array<{ monthly_goal_id: string; weekly_plan_id: string }> = [];
        if (goalIds.length > 0) {
            const { data: usageData, error: usageError } = await supabase
                .from('weekly_goal_selections')
                .select('monthly_goal_id, weekly_plan_id')
                .eq('user_id', user.id)
                .in('monthly_goal_id', goalIds);
            if (usageError) { setError(usageError.message); return; }
            usageRows = usageData ?? [];
        }

        const loadedCategories: Category[] = rows.map((category) => ({
            id: category.id,
            name: normalizeCategoryName(category.name),
            image: category.image_key,
            accentColor: category.accent_color,
            prompt: category.prompt,
            isCustom: category.is_custom,
            position: category.position,
            goals: goalRows
                .filter((goal) => goal.category_id === category.id)
                .map((goal) => ({
                    id: goal.id,
                    text: goal.goal_text,
                    done: goal.is_done,
                    position: goal.position,
                    usedWeeks: new Set(usageRows.filter((usage) => usage.monthly_goal_id === goal.id).map((usage) => usage.weekly_plan_id)).size,
                })),
        }));

        setUserId(user.id);
        setJournalId(journal.id);
        setCategories(loadedCategories);
        writeMonthCache(loadedCategories, journal.id, user.id);
        setLoadingMonth(false);
    }, [selectedMonthKey, writeMonthCache]);

    useEffect(() => {
        const cached = readYearCache(cacheKey);
        setOpenId(null);
        setDrafts({});
        setJournalId(cached?.journalId ?? null);
        setUserId(cached?.userId ?? null);
        setCategories(cached?.categories ?? []);
        setLoadingMonth(!cached);
        void loadYear();
    }, [cacheKey, loadYear]);

    async function continueFromMonthPlanning() {
        if (!requiredPlanning) {
            goToVisionBoard();
            return;
        }
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { setError('Please sign in again.'); return; }
        const { error: monthFinishError } = await supabase
            .from('monthly_plans')
            .update({ is_planned: true, planned_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq('user_id', user.id)
            .eq('plan_month', `${requestedMonth ?? selectedMonthKey.slice(0, 7)}-01`);
        if (monthFinishError) { setError(monthFinishError.message); return; }

        const { data: weekPlan, error: weekError } = await supabase
            .from('weekly_plans')
            .select('id,is_planned,week_start,week_end')
            .eq('user_id', user.id)
            .lte('week_start', requestedDay)
            .gte('week_end', requestedDay)
            .order('week_start', { ascending: false })
            .limit(1)
            .maybeSingle();
        if (weekError) { setError(weekError.message); return; }
        const dayTarget = returnTo || `/day?date=${requestedDay}`;
        if (weekPlan?.is_planned) {
            navigate(dayTarget, { replace: true });
            return;
        }
        navigate(`/week?date=${requestedDay}&planning=required&return=${encodeURIComponent(dayTarget)}`, { replace: true });
    }
    useEffect(() => {
        localStorage.setItem(bubbleLayoutKey, JSON.stringify(bubbleLayouts));
    }, [bubbleLayoutKey, bubbleLayouts]);
    useEffect(() => {
        localStorage.setItem(brainLayoutKey, JSON.stringify(brainLayout));
    }, [brainLayoutKey, brainLayout]);
    useEffect(() => {
        if (!openId) return;
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenId(null); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [openId]);

    // A bubble's left/top are fractions (0-100) of the free space left over after the bubble itself, so 0 = flush with one edge and
    // 100 = flush with the other on every screen shape. The strip above each bubble (for its progress bar) is reserved at the top.
    const bubbleLeftCss = (layout: BubbleLayout) => `calc((100% - var(--u) * ${layout.width / 100}) * ${layout.left / 100})`;
    const bubbleTopCss = (layout: BubbleLayout) => `calc((100% - var(--u) * ${layout.width / 118}) * ${layout.top / 100})`;
    const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null);
    const [boardSize, setBoardSize] = useState({ w: 360, h: 700 });
    useEffect(() => {
        if (!boardEl) return;
        const measure = () => setBoardSize({ w: boardEl.clientWidth || 360, h: boardEl.clientHeight || 700 });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(boardEl);
        return () => observer.disconnect();
    }, [boardEl]);

    function defaultBubbleLayout(index: number): BubbleLayout {
        const slot = thoughtBubblePositions[index % thoughtBubblePositions.length];
        return { left: parseFloat(slot.left), top: parseFloat(slot.top), width: parseFloat(slot.width) };
    }

    function bubbleLayout(id: string, index: number): BubbleLayout {
        return bubbleLayouts[id] ?? defaultBubbleLayout(index);
    }

    // the speech bubble is flipped sideways so its tail points towards the brain; turning it by hand overrides nothing but the angle
    function bubbleAutoRotation(_id: string, _index: number) {
        return 0;
    }
    function bubbleTailTransform(id: string, index: number) {
        const layout = bubbleLayout(id, index);
        const { w, h } = boardSize;
        const unit = Math.min(w, h * 0.9);
        const bubbleW = (layout.width / 100) * unit;
        const centerX = (layout.left / 100) * (w - bubbleW) + bubbleW / 2;
        const brainX = ((brainLayout.left + brainLayout.width / 2) / 100) * w;
        const wanted: 'left' | 'right' = centerX < brainX ? 'right' : 'left';
        const flip = SPEECH_BUBBLES[bubbleSkinIndex(id)].tail !== wanted ? ' scaleX(-1)' : '';
        return `rotate(${layout.rotation ?? 0}deg)${flip}`;
    }

    async function moveCategoryToSlot(categoryId: string, targetIndex: number) {
        const ordered = [...categories].sort((a, b) => a.position - b.position);
        const fromIndex = ordered.findIndex((item) => item.id === categoryId);
        if (fromIndex < 0 || fromIndex === targetIndex) return;
        const [moved] = ordered.splice(fromIndex, 1);
        ordered.splice(Math.max(0, Math.min(targetIndex, ordered.length)), 0, moved);
        const next = ordered.map((item, index) => ({ ...item, position: index }));
        updateCategories(() => next);
        const results = await Promise.all(next.map((item) =>
            supabase.from('monthly_categories').update({ position: item.position, updated_at: new Date().toISOString() }).eq('id', item.id),
        ));
        const failed = results.find((result) => result.error);
        if (failed?.error) { setError(failed.error.message); void loadYear(); }
    }
    // ---- moving and resizing: the very same <Rnd> the vision board uses ----
    // A bubble's saved layout stays in its old units (left/top = share of the free space, width = share of the board unit),
    // so everything saved before keeps working; these two helpers translate between that and the pixels <Rnd> wants.
    const BUBBLE_ASPECT = 1.18;
    const boardUnit = Math.min(boardSize.w, boardSize.h * 0.9);
    function bubbleBox(layout: BubbleLayout) {
        const width = (layout.width / 100) * boardUnit;
        const height = width / BUBBLE_ASPECT;
        return {
            width,
            height,
            x: (layout.left / 100) * Math.max(0, boardSize.w - width),
            y: (layout.top / 100) * Math.max(0, boardSize.h - height),
        };
    }
    function commitBubbleBox(id: string, index: number, box: { x: number; y: number; width: number }) {
        const height = box.width / BUBBLE_ASPECT;
        const freeW = boardSize.w - box.width, freeH = boardSize.h - height;
        const left = freeW > 1 ? Math.max(0, Math.min(100, (box.x / freeW) * 100)) : 0;
        const top = freeH > 1 ? Math.max(0, Math.min(100, (box.y / freeH) * 100)) : 0;
        const width = Math.max(12, (box.width / boardUnit) * 100);
        // `...current` keeps the rotation: moving or resizing never touches the angle
        setBubbleLayouts((previous) => ({ ...previous, [id]: { ...(previous[id] ?? bubbleLayout(id, index)), left, top, width } }));
    }
    function bubbleDragStart(id: string, box: { x: number; y: number }) {
        if (pinchLock.current) return;
        dragStartPoint.current = { x: box.x, y: box.y };
        setDraggingId(id);
    }
    // a second finger cancels the one-finger drag, the pinch takes over
    function bubbleDragGuard() {
        return pinchLock.current ? false : undefined;
    }
    function bubbleDragStop(id: string, index: number, point: { x: number; y: number }, width: number) {
        const start = dragStartPoint.current;
        dragStartPoint.current = null;
        if (pinchLock.current) return;
        setDraggingId(null);
        if (start && Math.hypot(point.x - start.x, point.y - start.y) <= 4) {
            // pressed and let go without moving: that is a tap, open its goals
            openGoalPanel(id);
            return;
        }
        commitBubbleBox(id, index, { x: point.x, y: point.y, width });
    }

    // ---- touch gestures on a bubble ----
    // One finger drags it (that is <Rnd>'s job). Two fingers on it: spreading or pinching resizes it, twisting rotates it, all around its own centre.
    function turnBy(from: number, to: number) {
        let delta = to - from;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        return delta;
    }
    function bubblePointerDown(event: ReactPointerEvent<HTMLElement>, id: string, index: number) {
        if (event.pointerType !== 'touch' || openId === id) return;
        const excluded = (event.target as HTMLElement).closest('input, [contenteditable="true"], [data-category-action], .bubble-rotate-handle');
        if (bubblePointers.current.size === 0) {
            if (excluded) return;
            bubbleGestureId.current = id;
        } else if (bubbleGestureId.current !== id) {
            return;
        }
        bubblePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
        if (bubblePointers.current.size === 2) startBubblePinch(id, index);
    }
    function startBubblePinch(id: string, index: number) {
        if (!boardEl) return;
        const [a, b] = [...bubblePointers.current.values()];
        const layout = bubbleLayout(id, index);
        const W = boardEl.clientWidth, H = boardEl.clientHeight;
        const unit = Math.min(W, H * 0.9), room = 0;
        const w0 = (layout.width / 100) * unit, h0 = w0 / 1.18;
        const automatic = bubbleAutoRotation(id, index);
        const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        bubblePinch.current = {
            id,
            d0: Math.max(24, Math.hypot(b.x - a.x, b.y - a.y)),
            lastAngle: angle,
            totalAngle: 0,
            w0: layout.width,
            rot0: layout.rotation ?? automatic,
            cx: (layout.left / 100) * (W - w0) + w0 / 2,
            cy: room + (layout.top / 100) * (H - h0 - room) + h0 / 2,
            base: layout,
        };
        pinchLock.current = true;
        dragStartPoint.current = null;
        setDraggingId(id);
    }
    function bubblePointerMove(event: ReactPointerEvent<HTMLElement>) {
        if (bubblePointers.current.has(event.pointerId)) bubblePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pinch = bubblePinch.current;
        if (pinch && bubblePointers.current.size >= 2 && boardEl) {
            const [a, b] = [...bubblePointers.current.values()];
            const W = boardEl.clientWidth, H = boardEl.clientHeight;
            const unit = Math.min(W, H * 0.9), room = 0;
            const distance = Math.hypot(b.x - a.x, b.y - a.y);
            const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
            pinch.totalAngle += turnBy(pinch.lastAngle, angle);
            pinch.lastAngle = angle;
            const maxWidth = Math.min((W / unit) * 100, (((H - room) * 1.18) / unit) * 100);
            const width = Math.max(12, Math.min(maxWidth, pinch.w0 * (distance / pinch.d0)));
            const w1 = (width / 100) * unit, h1 = w1 / 1.18;
            const left = W - w1 > 1 ? Math.max(0, Math.min(100, ((pinch.cx - w1 / 2) / (W - w1)) * 100)) : 0;
            const top = H - h1 - room > 1 ? Math.max(0, Math.min(100, ((pinch.cy - h1 / 2 - room) / (H - h1 - room)) * 100)) : 0;
            const rotation = pinch.rot0 + pinch.totalAngle;
            setBubbleLayouts((previous) => ({ ...previous, [pinch.id]: { ...(previous[pinch.id] ?? pinch.base), width, left, top, rotation } }));
        }
    }
    function bubblePointerEnd(event: ReactPointerEvent<HTMLElement>) {
        if (!bubblePointers.current.has(event.pointerId)) return;
        bubblePointers.current.delete(event.pointerId);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (bubblePinch.current && bubblePointers.current.size < 2) {
            bubblePinch.current = null;
            setDraggingId(null);
        }
        if (bubblePointers.current.size === 0) {
            bubbleGestureId.current = null;
            // <Rnd> hears the finger lift a moment after we do; keep ignoring it until then
            window.setTimeout(() => { pinchLock.current = false; }, 90);
        }
    }
    function bubblePointerCancel() {
        bubblePointers.current.clear();
        bubblePinch.current = null;
        bubbleGestureId.current = null;
        dragStartPoint.current = null;
        setDraggingId(null);
        window.setTimeout(() => { pinchLock.current = false; }, 90);
    }

    function startBubbleRotate(event: ReactPointerEvent<HTMLButtonElement>, id: string, index: number) {
        event.preventDefault(); event.stopPropagation();
        const element = event.currentTarget.closest('.mind-bubble') as HTMLElement | null; if (!element) return;
        const rect = element.getBoundingClientRect(), centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        const startAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI;
        const layout = bubbleLayout(id, index);
        const automatic = bubbleAutoRotation(id, index);
        bubbleRotateState.current = { id, centerX, centerY, startAngle, originalRotation: layout.rotation ?? automatic, base: layout };
        event.currentTarget.setPointerCapture(event.pointerId);
    }
    function rotateBubble(event: ReactPointerEvent<HTMLButtonElement>) {
        const state = bubbleRotateState.current; if (!state) return;
        const angle = Math.atan2(event.clientY - state.centerY, event.clientX - state.centerX) * 180 / Math.PI;
        setBubbleLayouts(previous => ({ ...previous, [state.id]: { ...(previous[state.id] ?? state.base), rotation: state.originalRotation + angle - state.startAngle } }));
    }
    function finishBubbleRotate(event: ReactPointerEvent<HTMLButtonElement>) { bubbleRotateState.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }
    function startBrainRotate(event: ReactPointerEvent<HTMLButtonElement>) {
        event.preventDefault(); event.stopPropagation();
        const element = event.currentTarget.closest('.mind-brain') as HTMLElement | null; if (!element) return;
        const rect = element.getBoundingClientRect(), centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        brainRotateState.current = { centerX, centerY, startAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI, originalRotation: brainLayout.rotation ?? 0 };
        event.currentTarget.setPointerCapture(event.pointerId);
    }
    function rotateBrain(event: ReactPointerEvent<HTMLButtonElement>) { const state = brainRotateState.current; if (!state) return; const angle = Math.atan2(event.clientY - state.centerY, event.clientX - state.centerX) * 180 / Math.PI; setBrainLayout(current => ({ ...current, rotation: state.originalRotation + angle - state.startAngle })); }
    function finishBrainRotate(event: ReactPointerEvent<HTMLButtonElement>) { brainRotateState.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }

    // ---- the brain moves and resizes with <Rnd> too ----
    const BRAIN_ASPECT = 1.18;
    const brainBox = {
        width: (brainLayout.width / 100) * boardSize.w,
        height: (brainLayout.width / 100) * boardSize.w / BRAIN_ASPECT,
        x: (brainLayout.left / 100) * boardSize.w,
        y: (brainLayout.top / 100) * boardSize.h,
    };
    // the brain is free: any size, any place (at least half of it stays on the board so it can't get lost)
    function commitBrainBox(box: { x: number; y: number; width: number }) {
        const width = Math.max(8, Math.min(140, (box.width / boardSize.w) * 100));
        const heightPct = ((width / 100) * boardSize.w / BRAIN_ASPECT / boardSize.h) * 100;
        const left = Math.max(-width / 2, Math.min(100 - width / 2, (box.x / boardSize.w) * 100));
        const top = Math.max(-heightPct / 2, Math.min(100 - heightPct / 2, (box.y / boardSize.h) * 100));
        // rotation is carried over untouched
        setBrainLayout((current) => ({ ...current, left, top, width }));
    }
    function brainDragGuard() {
        return brainPinchLock.current ? false : undefined;
    }
    // ---- touch gestures on the brain: one finger moves it (<Rnd>), two fingers pinch to resize and twist to rotate ----
    function brainPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
        if (event.pointerType !== 'touch') return;
        if (brainPointers.current.size === 0 && (event.target as HTMLElement).closest('[data-brain-rotate]')) return;
        brainPointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
        if (brainPointers.current.size === 2 && boardEl) {
            const [a, b] = [...brainPointers.current.values()];
            const W = boardEl.clientWidth, H = boardEl.clientHeight;
            const heightPct = ((brainLayout.width / 100) * W / 1.18 / H) * 100;
            brainPinch.current = {
                d0: Math.max(24, Math.hypot(b.x - a.x, b.y - a.y)),
                lastAngle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI,
                totalAngle: 0,
                w0: brainLayout.width,
                rot0: brainLayout.rotation ?? 0,
                cxPct: brainLayout.left + brainLayout.width / 2,
                cyPct: brainLayout.top + heightPct / 2,
            };
            brainPinchLock.current = true;
            setDraggingBrain(true);
        }
    }
    function brainPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
        if (brainPointers.current.has(event.pointerId)) brainPointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pinch = brainPinch.current;
        if (pinch && brainPointers.current.size >= 2 && boardEl) {
            const [a, b] = [...brainPointers.current.values()];
            const W = boardEl.clientWidth, H = boardEl.clientHeight;
            const distance = Math.hypot(b.x - a.x, b.y - a.y);
            const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
            pinch.totalAngle += turnBy(pinch.lastAngle, angle);
            pinch.lastAngle = angle;
            const width = Math.max(8, Math.min(140, pinch.w0 * (distance / pinch.d0)));
            const heightPct = ((width / 100) * W / 1.18 / H) * 100;
            const left = Math.max(-width / 2, Math.min(100 - width / 2, pinch.cxPct - width / 2));
            const top = Math.max(-heightPct / 2, Math.min(100 - heightPct / 2, pinch.cyPct - heightPct / 2));
            setBrainLayout((current) => ({ ...current, width, left, top, rotation: pinch.rot0 + pinch.totalAngle }));
        }
    }
    function brainPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
        if (!brainPointers.current.has(event.pointerId)) return;
        brainPointers.current.delete(event.pointerId);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (brainPinch.current && brainPointers.current.size < 2) {
            brainPinch.current = null;
            setDraggingBrain(false);
        }
        if (brainPointers.current.size === 0) window.setTimeout(() => { brainPinchLock.current = false; }, 90);
    }
    function brainPointerCancel() {
        brainPointers.current.clear();
        brainPinch.current = null;
        setDraggingBrain(false);
        window.setTimeout(() => { brainPinchLock.current = false; }, 90);
    }

    // the dim layer outside the board leaves the board itself open (the board has its own dim layer under the chosen bubble)
    function spotStyle(): CSSProperties {
        const r = boardEl?.getBoundingClientRect();
        const w = Math.max(0, r?.width ?? 0), h = Math.max(0, r?.height ?? 0);
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><rect width='${w}' height='${h}' rx='31' ry='31'/></svg>`;
        return { '--hx': `${r?.left ?? 0}px`, '--hy': `${r?.top ?? 0}px`, '--hw': `${w}px`, '--hh': `${h}px`, '--hole': `url("data:image/svg+xml,${encodeURIComponent(svg)}")` } as CSSProperties;
    }

    function bubbleElement(id: string) {
        return document.querySelector(`[data-bubble-id="${id}"]`) as HTMLElement | null;
    }

    // the colour you actually SEE on a bubble: its picture with the colour filter, then the soft tint multiplied on top
    function bubbleFillColor(id: string): string | null {
        try {
            const bubble = bubbleElement(id);
            const img = bubble?.querySelector('img.mind-bubble-image') as HTMLImageElement | null;
            if (!bubble || !img || !img.naturalWidth) return null;
            const fx = getComputedStyle(bubble).getPropertyValue('--bubble-fx').trim();
            const tint = getComputedStyle(bubble).getPropertyValue('--bubble-color').trim();
            const tintOpacity = Number(getComputedStyle(bubble.querySelector('.mind-bubble-tint') as Element).opacity) || 0;
            const size = 64;
            const canvas = document.createElement('canvas');
            canvas.width = size; canvas.height = size;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return null;
            if (!('filter' in ctx)) return null;
            ctx.filter = fx || 'none';
            ctx.drawImage(img, 0, 0, size, size);
            const x0 = Math.round(size * 0.3), y0 = Math.round(size * 0.3), w = Math.round(size * 0.4), h = Math.round(size * 0.3);
            const { data } = ctx.getImageData(x0, y0, w, h);
            let r = 0, g = 0, b = 0, n = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 200) continue;
                r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
            }
            if (!n) return null;
            r /= n; g /= n; b /= n;
            const swatch = document.createElement('canvas').getContext('2d');
            if (swatch) {
                swatch.fillStyle = tint; const hex = swatch.fillStyle as string; const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex); if (m) {
                    const t = [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
                    r = r * (1 - tintOpacity) + r * (t[0] / 255) * tintOpacity;
                    g = g * (1 - tintOpacity) + g * (t[1] / 255) * tintOpacity;
                    b = b * (1 - tintOpacity) + b * (t[2] / 255) * tintOpacity;
                }
            }
            return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
        } catch {
            return null;
        }
    }

    // tapping a bubble: a small goals list opens right beside it and the rest of the screen is dimmed
    function openGoalPanel(id: string) {
        const vw = window.innerWidth, vh = window.innerHeight;
        const rect = bubbleElement(id)?.getBoundingClientRect();
        // the goals list always stays inside the categories frame, it never reaches the Continue / Add buttons
        const frame = document.querySelector('.planner-frame')?.getBoundingClientRect();
        const bounds = { left: frame ? frame.left : 0, right: frame ? frame.right : vw, top: frame ? frame.top : 0, bottom: frame ? frame.bottom : vh };
        const pad = 8;
        const desiredHeight = Math.min(520, bounds.bottom - bounds.top - pad * 2);
        setPanelColor(bubbleFillColor(id) ?? '');
        setSpotlight(null); // the goals list just appears beside the bubble, nothing is dimmed
        if (!rect) {
            setPanelPos({ left: bounds.left + pad, top: bounds.top + pad, width: Math.min(bounds.right - bounds.left - pad * 2, 330), maxHeight: desiredHeight, side: 'right' });
            setOpenId(id);
            return;
        }
        const side: 'left' | 'right' = bounds.right - rect.right >= rect.left - bounds.left ? 'right' : 'left';
        const room = (side === 'right' ? bounds.right - rect.right : rect.left - bounds.left) - 12;
        const width = Math.min(330, Math.max(240, room), bounds.right - bounds.left - pad * 2);
        const rawLeft = side === 'right' ? rect.right + 6 : rect.left - width - 6;
        const left = Math.max(bounds.left + pad, Math.min(bounds.right - width - pad, rawLeft));
        // start beside the bubble, but slide up when the list would run past the bottom of the frame
        const top = Math.max(bounds.top + pad, Math.min(rect.top, bounds.bottom - pad - desiredHeight));
        setPanelPos({ left, top, width, maxHeight: Math.max(160, Math.min(desiredHeight, bounds.bottom - pad - top)), side });
        setOpenId(id);
    }

    // the "+" on a bubble: a small one-line box under it to type a goal into
    function openQuickAdd(id: string) {
        const vw = window.innerWidth, vh = window.innerHeight;
        const bubble = bubbleElement(id);
        const rect = bubble?.getBoundingClientRect();
        const renderedColor = bubble ? getComputedStyle(bubble).getPropertyValue('--bubble-color').trim() : '';
        const color = bubbleFillColor(id) || renderedColor || categories.find((category) => category.id === id)?.accentColor || '#e8b9c5';
        if (rect) setSpotlight({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, rx: rect.width / 2 + 6, ry: rect.height / 2 + 6 });
        const mobile = vw < 640;
        const width = mobile ? Math.min(250, vw - 32) : Math.min(224, vw - 16);
        const left = mobile ? Math.max(8, (vw - width) / 2) : rect ? Math.max(8, Math.min(vw - width - 8, rect.left + rect.width / 2 - width / 2)) : 8;
        // right under the bubble, or right above it when the bubble sits low on the screen
        const spaceBelow = rect ? vh - rect.bottom : vh - 100;
        const spaceAbove = rect ? rect.top : 100;
        const placeAbove = !!rect && spaceBelow < 270 && spaceAbove > spaceBelow;
        const top = rect && !placeAbove ? rect.bottom + 4 : undefined;
        const bottom = rect && placeAbove ? vh - rect.top + 4 : undefined;
        setQuickAdd({ step: 'choose', categoryId: id, left, top: top ?? (rect ? undefined : 100), bottom, width, text: '', itemType: 'goal', scheduleType: 'daily', times: 3, weekdays: [], color });
    }

    // the typed goal lifts off the input, flies to its bubble and disappears into it
    function submitQuickGoal() {
        if (!quickAdd) return;
        const text = quickAdd.text.trim();
        if (!text) return;
        const input = quickInputRef.current?.getBoundingClientRect();
        const target = bubbleElement(quickAdd.categoryId)?.getBoundingClientRect();
        if (input && target) {
            const x = input.left + input.width / 2;
            const y = input.top + input.height / 2;
            const key = ++flyerKey.current;
            const categoryId = quickAdd.categoryId;
            setFlyers((current) => [...current, { key, text, x, y, dx: target.left + target.width / 2 - x, dy: target.top + target.height / 2 - y }]);
            window.setTimeout(() => {
                setFlyers((current) => current.filter((flyer) => flyer.key !== key));
                setReceivingId(categoryId);
                window.setTimeout(() => setReceivingId((current) => (current === categoryId ? null : current)), 450);
            }, 780);
        }
        void saveGoal(quickAdd.categoryId, text, quickAdd);
        setQuickAdd((current) => current ? { ...current, text: '' } : current);
        quickInputRef.current?.focus();
    }

    async function saveGoal(categoryId: string, textOverride?: string, config?: { itemType: 'goal' | 'habit'; scheduleType: 'daily' | 'specific_days' | 'times_per_week'; times: number; weekdays: number[] }) {
        const text = (textOverride ?? drafts[categoryId] ?? '').trim();
        const category = categories.find((item) => item.id === categoryId);
        if (!text || !category || !userId) return;

        const { data, error: insertError } = await supabase
            .from('monthly_goals')
            .insert({
                category_id: categoryId,
                user_id: userId,
                goal_text: text,
                is_done: false,
                position: category.goals.length,
                item_type: config?.itemType ?? 'goal',
                habit_schedule_type: config?.itemType === 'habit' ? config.scheduleType : null,
                habit_times_per_week: config?.itemType === 'habit' && config.scheduleType === 'times_per_week' ? config.times : null,
                habit_weekdays: config?.itemType === 'habit' && config.scheduleType === 'specific_days' ? config.weekdays : [],
            })
            .select('id, goal_text, is_done, position')
            .single();

        if (insertError) {
            setError(insertError.message);
            return;
        }

        updateCategories((current) =>
            current.map((item) =>
                item.id === categoryId
                    ? {
                        ...item,
                        goals: [
                            ...item.goals,
                            {
                                id: data.id,
                                text: data.goal_text,
                                done: data.is_done,
                                position: data.position,
                                usedWeeks: 0,
                            },
                        ],
                    }
                    : item,
            ),
        );
        setDrafts((current) => ({ ...current, [categoryId]: '' }));
    }

    async function toggleGoal(categoryId: string, goalId: string) {
        const goal = categories
            .find((item) => item.id === categoryId)
            ?.goals.find((item) => item.id === goalId);
        if (!goal) return;

        const nextDone = !goal.done;
        updateCategories((current) =>
            current.map((category) =>
                category.id === categoryId
                    ? {
                        ...category,
                        goals: category.goals.map((item) =>
                            item.id === goalId
                                ? { ...item, done: nextDone }
                                : item,
                        ),
                    }
                    : category,
            ),
        );

        const { error: updateError } = await supabase
            .from('monthly_goals')
            .update({
                is_done: nextDone,
                updated_at: new Date().toISOString(),
            })
            .eq('id', goalId);

        if (updateError) {
            setError(updateError.message);
            void loadYear();
        }
    }

    function startGoalEdit(categoryId: string, goal: Goal) {
        setEditingGoal({ categoryId, goalId: goal.id, text: goal.text });
    }

    async function saveGoalEdit() {
        if (!editingGoal) return;
        const currentEdit = editingGoal;
        const text = currentEdit.text.trim();
        setEditingGoal(null);
        if (!text) return;

        updateCategories((current) =>
            current.map((category) =>
                category.id === currentEdit.categoryId
                    ? {
                        ...category,
                        goals: category.goals.map((goal) =>
                            goal.id === currentEdit.goalId
                                ? { ...goal, text }
                                : goal,
                        ),
                    }
                    : category,
            ),
        );

        const { error: updateError } = await supabase
            .from('monthly_goals')
            .update({
                goal_text: text,
                updated_at: new Date().toISOString(),
            })
            .eq('id', currentEdit.goalId);

        if (updateError) {
            setError(updateError.message);
            void loadYear();
        }
    }

    async function removeGoal(categoryId: string, goalId: string) {
        const previous = categories;
        updateCategories((current) =>
            current.map((category) =>
                category.id === categoryId
                    ? {
                        ...category,
                        goals: category.goals.filter(
                            (goal) => goal.id !== goalId,
                        ),
                    }
                    : category,
            ),
        );

        const { error: deleteError } = await supabase
            .from('monthly_goals')
            .delete()
            .eq('id', goalId);

        if (deleteError) {
            setCategories(previous);
            writeMonthCache(previous, journalId, userId);
            setError(deleteError.message);
        }
    }

    async function renameCategory(id: string, newName: string) {
        const cleanName = newName.trim();
        const category = categories.find((item) => item.id === id);
        if (!category || !cleanName || cleanName === category.name) return;

        updateCategories((current) =>
            current.map((item) =>
                item.id === id ? { ...item, name: cleanName } : item,
            ),
        );

        const { error: updateError } = await supabase
            .from('monthly_categories')
            .update({
                name: cleanName,
                updated_at: new Date().toISOString(),
            })
            .eq('id', id);

        if (updateError) {
            setError(updateError.message);
            void loadYear();
        }
    }

    async function removeCategory(id: string) {
        const previous = categories;
        updateCategories((current) =>
            current.filter((category) => category.id !== id),
        );

        // weekly steps that use this category must be removed first, otherwise the delete is refused
        await supabase.from('weekly_step_assignments').delete().eq('category_id', id);
        // weekly_tasks_category_id_fkey: keep the weekly tasks, just detach them from this category
        const { error: detachError } = await supabase.from('weekly_tasks').update({ category_id: null }).eq('category_id', id);
        if (detachError) {
            setCategories(previous);
            writeMonthCache(previous, journalId, userId);
            setError(detachError.message);
            return;
        }
        const { error: deleteError } = await supabase
            .from('monthly_categories')
            .delete()
            .eq('id', id);

        if (deleteError) {
            setCategories(previous);
            writeMonthCache(previous, journalId, userId);
            setError(deleteError.message);
            return;
        }

        setOpenId((current) => (current === id ? null : current));
        setDrafts((current) => {
            const next = { ...current };
            delete next[id];
            return next;
        });
        if (editingCategoryId === id) setEditingCategoryId(null);
        if (editingGoal?.categoryId === id) setEditingGoal(null);
    }

    // trash button on the bubble itself: asks first, because the goals inside go away with it
    function confirmRemoveCategory(category: Category) {
        const goalsNote = category.goals.length > 0 ? ` Its ${category.goals.length} ${category.goals.length === 1 ? 'goal' : 'goals'} will be deleted too.` : '';
        if (window.confirm(`Delete "${category.name}"?${goalsNote}`)) void removeCategory(category.id);
    }

    // pencil button on the bubble itself: puts the cursor in the bubble's name so it can be typed over
    function startCategoryRename(id: string) {
        const nameElement = document.getElementById(`bubble-name-${id}`);
        if (!nameElement) return;
        nameElement.focus();
        const selection = window.getSelection();
        if (selection) {
            const range = document.createRange();
            range.selectNodeContents(nameElement);
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }

    async function setCategoryImage(
        id: string,
        image: CategoryImageKey,
    ) {
        updateCategories((current) =>
            current.map((category) =>
                category.id === id ? { ...category, image } : category,
            ),
        );

        const { error: updateError } = await supabase
            .from('monthly_categories')
            .update({
                image_key: image,
                updated_at: new Date().toISOString(),
            })
            .eq('id', id);

        if (updateError) {
            setError(updateError.message);
            void loadYear();
        }
    }

    async function addCategory() {
        if (!journalId || !userId) return;

        const { data, error: insertError } = await supabase
            .from('monthly_categories')
            .insert({
                monthly_plan_id: journalId,
                user_id: userId,
                name: 'New category',
                image_key: 'new',
                accent_color: '#8b6e63',
                prompt: 'What would you love to focus on here this month?',
                is_custom: true,
                position: categories.length,
            })
            .select('id, name, image_key, accent_color, prompt, is_custom, position')
            .single();

        if (insertError) {
            setError(insertError.message);
            return;
        }

        const newCategory: Category = {
            id: data.id,
            name: data.name,
            image: data.image_key,
            accentColor: data.accent_color,
            prompt: data.prompt,
            goals: [],
            isCustom: data.is_custom,
            position: data.position,
        };

        setBubbleLayouts((previous) => ({ ...previous, [newCategory.id]: { left: 78, top: 8, width: 42 } }));
        updateCategories((current) => [...current, newCategory]);
        window.setTimeout(() => startCategoryRename(newCategory.id), 120);
    }

    function moveMonth(offset: number) {
        setCalendarCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
    }

    function startMonthSwipe(event: ReactPointerEvent<HTMLElement>) {
        monthSwipeStartX.current = event.clientX;
    }

    function finishMonthSwipe(event: ReactPointerEvent<HTMLElement>) {
        const start = monthSwipeStartX.current;
        monthSwipeStartX.current = null;
        if (start === null) return;
        const distance = event.clientX - start;
        if (Math.abs(distance) < 52) return;
        moveMonth(distance < 0 ? 1 : -1);
    }

    function openCalendar() {
        setCalendarOpen(true);
    }

    function openOverviewFromSidebar() {
        const previous = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1); const key = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
        setOverviewSignal(value => value + 1);
    }

    // The sidebar sends people from other pages here as /month#month-calendar, /month#monthly-overview or /month#money-tracker,
    // and also leaves the same request in sessionStorage, so it still works if the hash is lost on the way.
    const handledHashRef = useRef('');
    // when a panel was opened from another page's sidebar, closing it takes you back to that page
    const returnToRef = useRef<string | null>(null);
    function leavePanel() {
        const target = returnToRef.current;
        returnToRef.current = null;
        if (target && target !== `${location.pathname}${location.search}`) navigate(target, { replace: true });
    }
    useEffect(() => {
        let panel = '';
        if (location.hash === '#month-calendar') panel = 'month-calendar';
        else if (location.hash === '#monthly-overview') panel = 'monthly-overview';
        else if (location.hash === '#money-tracker') panel = 'money-tracker';
        let from = '';
        try {
            const pending = JSON.parse(sessionStorage.getItem('pending-month-panel') ?? 'null') as { panel?: string; at?: number; from?: string } | null;
            if (pending?.panel && typeof pending.at === 'number' && Date.now() - pending.at < 5000 && (!panel || panel === pending.panel)) {
                panel = pending.panel;
                from = pending.from ?? '';
            }
        } catch { /* storage unavailable */ }
        if (!panel) { handledHashRef.current = ''; return; }
        if (handledHashRef.current === panel) return;
        handledHashRef.current = panel;
        if (from && !from.startsWith('/month')) returnToRef.current = from;
        if (panel === 'month-calendar') openCalendar();
        else if (panel === 'monthly-overview') openOverviewFromSidebar();
        else if (panel === 'money-tracker') money.open();
        if (location.hash) navigate({ pathname: location.pathname, search: location.search }, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.hash]);

    // two tidy columns (left and right), three rows, all the same size
    const thoughtBubblePositions = [
        { left: '3%', top: '0%', width: '42%', color: '#f8dfe7', delay: '0ms', imageTransform: 'none', drift: '-5px' },
        { left: '97%', top: '0%', width: '42%', color: '#e6e0f3', delay: '90ms', imageTransform: 'none', drift: '-7px' },
        { left: '3%', top: '33%', width: '42%', color: '#dfece3', delay: '180ms', imageTransform: 'none', drift: '-4px' },
        { left: '97%', top: '33%', width: '42%', color: '#f3e1cf', delay: '270ms', imageTransform: 'none', drift: '-6px' },
        { left: '3%', top: '66%', width: '42%', color: '#f2d9dc', delay: '360ms', imageTransform: 'none', drift: '-5px' },
        { left: '97%', top: '66%', width: '42%', color: '#e4ecda', delay: '450ms', imageTransform: 'none', drift: '-4px' },
        { left: '50%', top: '100%', width: '42%', color: '#eadfd5', delay: '540ms', imageTransform: 'none', drift: '-6px' },
    ];
    useEffect(() => {
        if (!openId || !goalsDialogRef.current) return;
        const dialog = goalsDialogRef.current;
        const selector = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const items = () => Array.from(dialog.querySelectorAll<HTMLElement>(selector));
        window.requestAnimationFrame(() => (items()[0] ?? dialog).focus());
        const handle = (event: KeyboardEvent) => {
            if (event.key === 'Escape') { event.preventDefault(); setOpenId(null); return; }
            if (event.key !== 'Tab') return;
            const list = items(); if (!list.length) { event.preventDefault(); return; }
            const first = list[0], last = list[list.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', handle);
        return () => { document.removeEventListener('keydown', handle); window.requestAnimationFrame(() => lastBubbleFocusRef.current?.focus()); };
    }, [openId]);

    const openCategory = categories.find((category) => category.id === openId) ?? null;
    return (
        <main
            className="month-shell relative grid h-dvh w-full max-w-full max-h-dvh min-h-0 grid-rows-[minmax(0,1fr)] gap-[6px] overflow-hidden px-4 pb-0 pt-2 text-[#493038] sm:px-6"
            style={{
                ...(sidebarInset ? { paddingLeft: sidebarInset + 32 } : {}),
                backgroundColor: '#f8e8eb',
                backgroundImage: `url(${paperBackground})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
                backgroundAttachment: 'fixed',
            }}
        >
            <style>{`
                @keyframes monthPageTurn {
                    0% { opacity: 0; transform: perspective(1100px) rotateY(-13deg) translateX(44px) scale(.97); filter: blur(3px); }
                    58% { opacity: 1; transform: perspective(1100px) rotateY(2deg) translateX(-4px) scale(1.005); filter: blur(0); }
                    100% { opacity: 1; transform: none; filter: none; }
                }
                @keyframes inputFlyIn {
                    0% { opacity: 0; transform: translate3d(0, 80px, 0) scale(.4) rotate(-12deg); }
                    55% { opacity: 1; transform: translate3d(0, -16px, 0) scale(1.1) rotate(4deg); }
                    78% { opacity: 1; transform: translate3d(0, 5px, 0) scale(.97) rotate(-1deg); }
                    100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1) rotate(0); }
                }
                .month-shell{isolation:isolate;overflow:hidden!important}.month-title-group{height:44px;position:relative;left:-10px}.month-title-group>button{align-self:center}.month-title-text{font-size:1.25rem;line-height:1!important;top:.3em}@media(min-width:640px){.month-title-text{font-size:1.6rem}}.month-bottom-gap{padding-bottom:clamp(3.5rem,7.5vh,4.75rem)}.planner-frame{position:absolute;inset:0;width:100%;height:100%;min-height:0;border-radius:32px;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.2);overflow:hidden}.mind-map-board{position:absolute;inset:0;height:100%;background:transparent;isolation:isolate;container-type:size;--u:min(100cqw,90cqh)}.bubble-resize-handle{position:absolute!important;right:0!important;bottom:0!important;z-index:40!important;width:42%!important;height:42%!important;min-width:64px!important;min-height:64px!important;max-width:110px!important;max-height:110px!important;padding:0!important;border:0!important;background:transparent!important;opacity:.001!important;cursor:nwse-resize!important;touch-action:none!important;pointer-events:auto!important;overflow:visible!important}.mind-bubble.is-dragging{animation:none!important}.mind-bubble{position:absolute;display:grid;place-items:center;aspect-ratio:1.18/1;isolation:isolate;cursor:grab;touch-action:none;animation:bubbleFloatIn .7s cubic-bezier(.18,.85,.25,1) both,bubbleDrift 5.8s 1s ease-in-out infinite}.mind-bubble-image{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:contain;pointer-events:none;transform:var(--bubble-image-transform);filter:none}.mind-bubble-tint{position:absolute;inset:0;z-index:-1;background:var(--bubble-color);opacity:.72;mix-blend-mode:multiply;pointer-events:none;transform:var(--bubble-image-transform);transform-origin:center;-webkit-mask-image:var(--bubble-mask);mask-image:var(--bubble-mask);-webkit-mask-size:contain;mask-size:contain;-webkit-mask-position:center;mask-position:center;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.mind-bubble>button,.mind-bubble>.bubble-content{position:relative;z-index:2;width:74%;max-height:62%;overflow:hidden}.mind-bubble>.bubble-resize-handle{position:absolute!important;width:42%!important;height:42%!important;max-height:110px!important;overflow:visible!important}.mind-bubble:hover{z-index:18}.mind-bubble.is-dragging{z-index:60;opacity:.9;animation:none}.mind-bubble-expanded{position:fixed!important;left:50%!important;top:50%!important;width:min(94vw,820px)!important;height:min(82vh,680px)!important;z-index:70!important;transform:translate(-50%,-50%)!important;animation:bubbleExpand .48s cubic-bezier(.2,.84,.24,1) both!important;cursor:default!important}.mind-bubble-expanded .mind-bubble-image{width:100%;height:100%;object-fit:fill;transform:none!important}.mind-bubble-expanded .mind-bubble-tint{inset:0;border-radius:0;transform:none!important;-webkit-mask-size:100% 100%;mask-size:100% 100%;opacity:.6}.mind-bubble-expanded>button{opacity:0;pointer-events:none}@keyframes bubbleExpand{from{opacity:.72;transform:translate(-50%,-50%) scale(.18)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}.category-focus{animation:categoryGrow .38s cubic-bezier(.2,.85,.28,1) both}@keyframes categoryGrow{from{opacity:.55;transform:translateY(18vh) scale(.45)}to{opacity:1;transform:translateY(0) scale(1)}}.mind-brain{position:absolute;left:50%;bottom:2%;z-index:3;width:calc(var(--u) * .41);max-width:none;transform:translateX(-50%);pointer-events:none;filter:drop-shadow(0 17px 24px rgba(81,46,58,.14));animation:brainRise .9s .15s ease both,brainFloat 4.2s 1.05s ease-in-out infinite}.mind-brain img{display:block;width:100%;height:auto;object-fit:contain}@keyframes bubbleFloatIn{from{opacity:0;transform:translateY(34px) scale(.72)}to{opacity:1;transform:translateY(0) scale(1)}}@keyframes bubbleDrift{0%,100%{margin-top:0}50%{margin-top:var(--bubble-drift)}}@keyframes brainRise{from{opacity:0;transform:translate(-50%,35px) scale(.9)}to{opacity:1;transform:translate(-50%,0) scale(1)}}@keyframes brainFloat{0%,100%{transform:translate(-50%,0) rotate(-.7deg)}50%{transform:translate(-50%,-8px) rotate(.7deg)}}@media(max-width:639px){.mind-bubble button{min-height:0!important;padding:.45rem .3rem!important}.mind-bubble .bubble-resize-handle{min-width:64px!important;min-height:64px!important;max-width:96px!important;max-height:96px!important;padding:0!important}.mind-bubble p{font-size:clamp(.48rem,1.65cqw,.78rem)!important}}.mind-bubble{min-height:0!important}.mind-bubble>.bubble-face{min-height:0!important;padding:calc(var(--u) * .0216) calc(var(--u) * .0144)!important}.mind-bubble .bubble-name{font-size:calc(var(--u) * .0295)!important;line-height:1.05!important}.mind-bubble .bubble-status{font-size:calc(var(--u) * .0225)!important;margin-top:calc(var(--u) * .006)!important}.mind-bubble .bubble-progress{height:calc(var(--u) * .018)!important;margin-top:calc(var(--u) * .024)!important}.bubble-resize-handle{position:absolute!important;right:0!important;bottom:0!important;z-index:40!important;width:42%!important;height:42%!important;min-width:64px!important;min-height:64px!important;max-width:110px!important;max-height:110px!important;padding:0!important;border:0!important;background:transparent!important;opacity:.001!important;cursor:nwse-resize!important;touch-action:none!important;pointer-events:auto!important;overflow:visible!important}.mind-bubble.is-dragging{animation:none!important}.mind-bubble{position:absolute;display:grid;place-items:center;aspect-ratio:1.18/1;isolation:isolate;cursor:grab;touch-action:none;animation:bubbleFloatIn .7s cubic-bezier(.18,.85,.25,1) both,bubbleDrift 5.8s 1s ease-in-out infinite}.mind-bubble-image{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:contain;pointer-events:none;transform:var(--bubble-image-transform);filter:none}.mind-bubble-tint{position:absolute;inset:0;z-index:-1;background:var(--bubble-color);opacity:.72;mix-blend-mode:multiply;pointer-events:none;transform:var(--bubble-image-transform);transform-origin:center;-webkit-mask-image:var(--bubble-mask);mask-image:var(--bubble-mask);-webkit-mask-size:contain;mask-size:contain;-webkit-mask-position:center;mask-position:center;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}.mind-bubble>button,.mind-bubble>.bubble-content{position:relative;z-index:2;width:74%;max-height:62%;overflow:hidden}.mind-bubble>.bubble-resize-handle{position:absolute!important;width:42%!important;height:42%!important;max-height:110px!important;overflow:visible!important}.mind-bubble:hover{z-index:18}.mind-bubble.is-dragging{z-index:60;opacity:.9;animation:none}.mind-bubble-expanded{position:fixed!important;left:50%!important;top:50%!important;width:min(94vw,820px)!important;height:min(82vh,680px)!important;z-index:70!important;transform:translate(-50%,-50%)!important;animation:bubbleExpand .48s cubic-bezier(.2,.84,.24,1) both!important;cursor:default!important}.mind-bubble-expanded .mind-bubble-image{width:100%;height:100%;object-fit:fill;transform:none!important}.mind-bubble-expanded .mind-bubble-tint{inset:0;border-radius:0;transform:none!important;-webkit-mask-size:100% 100%;mask-size:100% 100%;opacity:.6}.mind-bubble-expanded>button{opacity:0;pointer-events:none}@keyframes bubbleExpand{from{opacity:.72;transform:translate(-50%,-50%) scale(.18)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}.category-focus{animation:categoryGrow .38s cubic-bezier(.2,.85,.28,1) both}@keyframes categoryGrow{from{opacity:.55;transform:translateY(18vh) scale(.45)}to{opacity:1;transform:translateY(0) scale(1)}}.mind-brain{position:absolute;left:50%;bottom:2%;z-index:3;width:calc(var(--u) * .41);max-width:none;transform:translateX(-50%);pointer-events:none;filter:drop-shadow(0 17px 24px rgba(81,46,58,.14));animation:brainRise .9s .15s ease both,brainFloat 4.2s 1.05s ease-in-out infinite}.mind-brain img{display:block;width:100%;height:auto;object-fit:contain}@keyframes bubbleFloatIn{from{opacity:0;transform:translateY(34px) scale(.72)}to{opacity:1;transform:translateY(0) scale(1)}}@keyframes bubbleDrift{0%,100%{margin-top:0}50%{margin-top:var(--bubble-drift)}}@keyframes brainRise{from{opacity:0;transform:translate(-50%,35px) scale(.9)}to{opacity:1;transform:translate(-50%,0) scale(1)}}@keyframes brainFloat{0%,100%{transform:translate(-50%,0) rotate(-.7deg)}50%{transform:translate(-50%,-8px) rotate(.7deg)}}@media(max-width:639px){.mind-bubble{min-height:0!important}.mind-bubble button{min-height:0!important;padding:.45rem .3rem!important}.mind-bubble .bubble-resize-handle{min-width:64px!important;min-height:64px!important;max-width:96px!important;max-height:96px!important;padding:0!important}.mind-bubble [contenteditable]{font-size:clamp(.62rem,2.9cqw,1rem)!important;line-height:1.05!important}.mind-bubble p{font-size:clamp(.48rem,1.65cqw,.78rem)!important}.mind-brain{width:41%;max-width:none;bottom:2%}}.mind-brain.mind-brain-custom{bottom:auto;width:var(--brain-width);left:var(--brain-left);top:var(--brain-top);transform:none;animation:none;pointer-events:auto;cursor:grab;touch-action:none}.mind-brain.mind-brain-custom.is-dragging{cursor:grabbing;z-index:55}.brain-resize-handle{position:absolute;right:0;bottom:0;z-index:60;width:34%;height:34%;min-width:54px;min-height:54px;border:0;background:transparent;opacity:.01;cursor:nwse-resize;touch-action:none}.mind-brain.mind-brain-custom img{pointer-events:none;user-select:none;transform:rotate(var(--brain-rotation));transform-origin:center}.bubble-rotate-handle,.brain-rotate-handle{position:absolute;left:0;top:0;z-index:62;width:32%;height:32%;min-width:52px;min-height:52px;border:0;background:transparent;opacity:.01;cursor:grab;touch-action:none}.bubble-rotate-handle:active,.brain-rotate-handle:active{cursor:grabbing}
                .mind-bubble{user-select:none;-webkit-user-select:none;filter:drop-shadow(0 5px 4px rgba(71,42,49,.38)) drop-shadow(0 18px 16px rgba(71,42,49,.42));will-change:left,top,width}
                .mind-bubble.is-dragging,.mind-bubble:has(.bubble-resize-handle:active),.mind-bubble:has(.bubble-rotate-handle:active){animation:none!important;filter:drop-shadow(0 8px 6px rgba(71,42,49,.42)) drop-shadow(0 24px 20px rgba(71,42,49,.46))}
                .mind-bubble:hover,.mind-bubble:has(.bubble-resize-handle:active),.mind-bubble:has(.bubble-rotate-handle:active){animation-play-state:paused!important}
                .mind-brain.mind-brain-custom{user-select:none;-webkit-user-select:none;filter:drop-shadow(0 6px 5px rgba(110,50,69,.36)) drop-shadow(0 20px 18px rgba(110,50,69,.4));will-change:left,top,width}
                .mind-brain.mind-brain-custom img{animation:brainCustomFloat 4s ease-in-out infinite;will-change:transform}
                .mind-brain.mind-brain-custom:hover img,.mind-brain.mind-brain-custom.is-dragging img,.mind-brain.mind-brain-custom:has(button:active) img{animation-play-state:paused!important}
                @keyframes bubbleSoftFloat{0%,100%{translate:0 0}50%{translate:0 -9px}}
                @keyframes brainCustomFloat{0%,100%{transform:rotate(var(--brain-rotation)) translateY(0)}50%{transform:rotate(var(--brain-rotation)) translateY(-10px)}}
                .mind-bubble .bubble-resize-handle,.mind-bubble .bubble-rotate-handle,.mind-brain .brain-resize-handle,.mind-brain .brain-rotate-handle{position:absolute!important;width:38px!important;height:38px!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;padding:0!important;border:2px solid #fff!important;border-radius:50%!important;background-color:rgba(201,111,145,.94)!important;background-repeat:no-repeat!important;background-position:center!important;background-size:20px 20px!important;box-shadow:0 3px 10px rgba(86,45,58,.38)!important;opacity:0!important;pointer-events:none!important;transition:opacity .18s ease,transform .15s ease;touch-action:none!important;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;z-index:62!important;overflow:visible!important}
                .mind-bubble .bubble-resize-handle,.mind-brain .brain-resize-handle{right:9%!important;bottom:7%!important;left:auto!important;top:auto!important;cursor:nwse-resize!important;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'/></svg>")!important}
                .mind-bubble .bubble-rotate-handle,.mind-brain .brain-rotate-handle{left:9%!important;top:7%!important;right:auto!important;bottom:auto!important;cursor:grab!important;background-color:rgba(143,120,159,.94)!important;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'/></svg>")!important}
                .mind-brain .brain-resize-handle{right:3%!important;bottom:3%!important}.mind-brain .brain-rotate-handle{left:3%!important;top:3%!important}
                .mind-bubble .bubble-resize-handle,.mind-bubble .bubble-rotate-handle,.mind-brain .brain-resize-handle,.mind-brain .brain-rotate-handle{width:30px!important;height:30px!important;border:0!important;background-color:rgba(255,250,250,.95)!important;background-size:16px 16px!important;box-shadow:0 3px 10px rgba(91,39,52,.28)!important}
                .mind-bubble .bubble-resize-handle,.mind-brain .brain-resize-handle{background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23744653' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'/></svg>")!important}
                .mind-bubble .bubble-rotate-handle,.mind-brain .brain-rotate-handle{background-color:rgba(255,250,250,.95)!important;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23744653' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'/></svg>")!important}
                .mind-bubble:hover .bubble-resize-handle,.mind-bubble:hover .bubble-rotate-handle,.mind-brain:hover .brain-resize-handle,.mind-brain:hover .brain-rotate-handle,.mind-bubble.is-dragging .bubble-resize-handle,.mind-bubble.is-dragging .bubble-rotate-handle{opacity:1!important;pointer-events:auto!important}
                .mind-bubble .bubble-resize-handle:hover,.mind-bubble .bubble-rotate-handle:hover,.mind-brain .brain-resize-handle:hover,.mind-brain .brain-rotate-handle:hover{background-color:#fff!important;transform:scale(1.12)}
                .mind-bubble .bubble-resize-handle:active,.mind-bubble .bubble-rotate-handle:active,.mind-brain .brain-resize-handle:active,.mind-brain .brain-rotate-handle:active{transform:scale(1.18)}
                .mind-bubble-expanded .bubble-resize-handle,.mind-bubble-expanded .bubble-rotate-handle{display:none!important}
                .mind-bubble.mind-bubble-expanded{filter:drop-shadow(0 14px 28px rgba(71,42,49,.26))!important;opacity:1!important}
                .planner-frame:has(.mind-bubble-expanded){background:rgba(58,34,44,.16)}
                .planner-frame:has(.mind-bubble-expanded) .mind-bubble:not(.mind-bubble-expanded),.planner-frame:has(.mind-bubble-expanded) .mind-brain{opacity:.28;filter:blur(3px);pointer-events:none}
                .goal-scroll{scrollbar-width:thin;scrollbar-color:#c99aab transparent}
                .bubble-actions{gap:4px}.bubble-actions button{width:28px;height:28px}
                .goal-side-backdrop{background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
                .goal-side{position:absolute;display:flex;flex-direction:column;overflow:hidden;border-radius:28px;border:0;box-shadow:0 34px 90px rgba(35,18,24,.78),0 12px 34px rgba(58,34,44,.58),inset 0 1px 0 rgba(255,255,255,.36);animation:goalSideIn .26s cubic-bezier(.2,.85,.28,1) both}
                .goal-side[data-side=right]{--side-from:-14px;transform-origin:left center}
                .goal-side[data-side=left]{--side-from:14px;transform-origin:right center}
                .goal-side .goal-line{padding:5px 0!important}
                .goal-quick{position:absolute;display:flex;align-items:center;gap:6px;padding:6px;border-radius:999px;background:rgba(255,250,250,.97);box-shadow:0 10px 30px rgba(58,34,44,.38);animation:quickPop .22s cubic-bezier(.2,.85,.28,1) both}
                .goal-flyer{position:fixed;z-index:2147483002;max-width:180px;padding:5px 12px;border-radius:999px;background:#fffafa;color:#533b3d;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 16px rgba(91,39,52,.3);pointer-events:none;transform:translate(-50%,-50%);animation:goalFly .75s cubic-bezier(.5,0,.75,.45) forwards}
                .mind-bubble.is-receiving .mind-bubble-image,.mind-bubble.is-receiving .mind-bubble-tint{animation:bubbleGulp .42s ease}
                @keyframes sideFade{from{opacity:0}to{opacity:1}}
                @keyframes goalSideIn{from{opacity:0;transform:translateX(var(--side-from,-14px)) scale(.92)}to{opacity:1;transform:none}}
                @keyframes quickPop{from{opacity:0;transform:translateY(-6px) scale(.88)}to{opacity:1;transform:none}}
                @keyframes goalFly{0%{opacity:1;transform:translate(-50%,-50%) scale(1)}15%{opacity:1;transform:translate(-50%,-50%) translateY(-10px) scale(1.04)}70%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) translate(var(--fly-x),var(--fly-y)) scale(.1)}}
                @keyframes bubbleGulp{0%,100%{scale:1}40%{scale:1.07}}
                @media (prefers-reduced-motion: reduce){.goal-flyer{display:none}}
                /* ---- <Rnd> frames: the same mover/resizer as the vision board; the picture and its angle live inside the frame ---- */
                .mind-rnd{touch-action:none}
                .mind-rnd-bubble:hover{z-index:18!important}
                .mind-rnd-bubble>.mind-bubble{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;aspect-ratio:auto!important;margin:0!important;container-type:inline-size;will-change:auto}
                .mind-rnd-brain>.mind-brain.mind-brain-custom{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important;will-change:auto}
                .mind-rnd-brain>.mind-brain.mind-brain-custom img{width:100%;height:100%;object-fit:contain}
                .rnd-dot{display:block;width:30px;height:30px;border-radius:50%;background:rgba(255,250,250,.95) center/16px 16px no-repeat url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23744653' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'/></svg>");box-shadow:0 3px 10px rgba(91,39,52,.28);transition:transform .15s ease}
                .rnd-resize-handle{z-index:62!important;opacity:0;pointer-events:none;transition:opacity .18s ease;touch-action:none;cursor:nwse-resize!important}
                .mind-rnd:hover .rnd-resize-handle,.mind-rnd:has(.is-dragging) .rnd-resize-handle,.rnd-resize-handle:active{opacity:1;pointer-events:auto}
                .rnd-resize-handle:hover .rnd-dot{background-color:#fff;transform:scale(1.12)}
                @media(hover:none),(pointer:coarse){.rnd-resize-handle{display:none!important}}
                .goal-line,.goal-line:hover{background:transparent!important;box-shadow:none!important;border-radius:0!important;border:0!important;border-bottom:1px solid rgba(201,163,173,.35)!important;padding:3px 0!important;margin:0!important}
                .goal-line:last-child{border-bottom:0!important}
                .goal-list{gap:0!important}
                .gesture-hint{display:none}
                @media(hover:none),(pointer:coarse){
                    .mind-bubble .bubble-resize-handle,.mind-bubble .bubble-rotate-handle,.mind-brain .brain-resize-handle,.mind-brain .brain-rotate-handle{display:none!important}
                    .mind-bubble,.mind-brain.mind-brain-custom{touch-action:none!important}
                    .gesture-hint{display:block;position:absolute;left:50%;bottom:10px;z-index:80;transform:translateX(-50%);padding:7px 15px;border-radius:999px;background:rgba(255,250,250,.94);color:#744653;font-size:11.5px;font-weight:600;white-space:nowrap;box-shadow:0 4px 14px rgba(91,39,52,.24);pointer-events:none;animation:gestureHintFade 8s ease forwards}
                }
                @keyframes gestureHintFade{0%,70%{opacity:1}100%{opacity:0;visibility:hidden}}
                .mind-bubble .bubble-name{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere;text-wrap:balance}.bubble-progress-top{position:absolute;left:22%;right:22%;top:auto;bottom:calc(100% - 6%);z-index:3;height:calc(var(--u) * .017);min-height:6px;border-radius:999px;background:rgba(255,255,255,.78);box-shadow:inset 0 0 0 1px rgba(100,52,72,.2),0 1px 3px rgba(100,52,72,.15);overflow:hidden;pointer-events:none}.bubble-progress-top>span{display:block;height:100%;border-radius:999px;transition:width .5s ease}.mind-bubble-expanded .bubble-progress-top{display:none}.bubble-actions{position:absolute;top:4%;right:4%;z-index:45;display:flex;gap:6px;opacity:0;transition:opacity .2s ease;pointer-events:none}.mind-bubble:hover .bubble-actions,.mind-bubble:focus-within .bubble-actions{opacity:1;pointer-events:auto}.bubble-actions button{display:grid;place-items:center;width:30px;height:30px;border:0;border-radius:50%;background:rgba(255,250,250,.95);color:#744653;box-shadow:0 3px 10px rgba(91,39,52,.28);cursor:pointer;transition:transform .15s ease,background .15s ease}.bubble-actions button:hover{transform:scale(1.12);background:#fff}.bubble-actions button.bubble-action-delete{color:#a64550}.mind-bubble-expanded .bubble-actions{display:none}@media(hover:none){.bubble-actions{opacity:1;pointer-events:auto}}
                @media (max-width:639px) {
                    .month-shell { padding:6px 8px; }
                    .vision-header { flex-wrap:nowrap; gap:8px; padding:2px 4px; }
                    .vision-header > div:last-child { width:auto; margin-left:auto; flex:none; }
                }
                /* ---- bubble content: everything sits inside the speech bubble, centred, scaled by that bubble's own width (--b) ---- */
                .mind-bubble{filter:drop-shadow(0 2px 2px rgba(71,42,49,.2)) drop-shadow(0 9px 9px rgba(71,42,49,.2))!important}
                .mind-bubble.is-dragging,.mind-bubble:has(.bubble-resize-handle:active),.mind-bubble:has(.bubble-rotate-handle:active){filter:drop-shadow(0 4px 4px rgba(71,42,49,.24)) drop-shadow(0 16px 14px rgba(71,42,49,.26))!important}
                .mind-bubble>.bubble-face{position:relative;z-index:2;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--b)*.014);width:62%!important;height:auto!important;max-height:none!important;min-height:0!important;overflow:visible!important;padding:0!important;text-align:center}
                .mind-bubble .bubble-face .bubble-name{display:block;width:100%;font-size:max(8px,calc(var(--b)*.074))!important;line-height:1.1!important;font-weight:700;text-align:center;white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:break-word;word-break:normal}
                .mind-bubble .bubble-face .bubble-count{margin:0!important;font-size:max(7px,calc(var(--b)*.048))!important;line-height:1.1!important;font-weight:600;color:#8f6c70}
                .bubble-meter{display:flex;align-items:center;justify-content:center;gap:calc(var(--b)*.012);width:58%}
                .bubble-meter-track{flex:1;height:max(3px,calc(var(--b)*.017));border-radius:999px;background:rgba(143,108,112,.2);overflow:hidden}
                .bubble-meter-track>span{display:block;height:100%;border-radius:999px;transition:width .5s ease}
                .bubble-meter-label{min-width:2.2em;text-align:left;font-size:max(6px,calc(var(--b)*.034));font-weight:700;color:#8f6c70}
                .mind-bubble .bubble-actions{position:static!important;inset:auto!important;display:flex;gap:calc(var(--b)*.028);margin-top:calc(var(--b)*.01);opacity:1!important;pointer-events:auto!important}
                .mind-bubble .bubble-actions button{width:max(17px,calc(var(--b)*.1))!important;height:max(17px,calc(var(--b)*.1))!important;min-height:0!important;padding:0!important;background:rgba(255,250,250,.95)!important;box-shadow:0 1px 4px rgba(91,39,52,.28)!important}
                .mind-bubble .bubble-actions svg{width:56%!important;height:56%!important}
                .mind-bubble .mind-bubble-image{filter:var(--bubble-fx,none) drop-shadow(0 calc(var(--b)*.014) calc(var(--b)*.02) rgba(78,38,54,.42)) drop-shadow(0 calc(var(--b)*.035) calc(var(--b)*.07) rgba(78,38,54,.26))!important}.mind-bubble .mind-bubble-tint{opacity:1!important;mix-blend-mode:multiply}
                .mind-bubble .bubble-face .bubble-name{font-family:'Chewy','Segoe Script',cursive!important;font-weight:400!important;letter-spacing:.04em;font-size:max(11px,calc(var(--b)*.1))!important;color:${HOME_HEADING_COLOR}!important}
                .mind-bubble .bubble-face .bubble-name,.mind-bubble .bubble-face .bubble-name *,.mind-bubble .bubble-face [contenteditable]{font-family:'Chewy','Segoe Script',cursive!important;font-weight:400!important;font-style:normal!important;color:${HOME_HEADING_COLOR}!important}
                .mind-bubble .bubble-face .bubble-name *{font-size:inherit!important;letter-spacing:inherit!important}
                .mind-bubble.is-complete .bubble-name,.mind-bubble.is-complete .bubble-count,.mind-bubble.is-complete .bubble-meter{opacity:.5}
                .bubble-stamp{position:absolute;left:50%;top:47%;z-index:6;display:flex;align-items:center;justify-content:center;gap:calc(var(--b)*.014);padding:calc(var(--b)*.02) calc(var(--b)*.05);border:max(2px,calc(var(--b)*.014)) solid var(--stamp-color,#a64550);border-radius:calc(var(--b)*.04);box-shadow:inset 0 0 0 max(1px,calc(var(--b)*.005)) var(--stamp-color,#a64550);background:rgba(255,250,250,.35);color:var(--stamp-color,#a64550);font-size:max(10px,calc(var(--b)*.105));font-weight:900;letter-spacing:.08em;line-height:1;text-transform:uppercase;white-space:nowrap;transform:translate(-50%,-50%) rotate(-12deg);pointer-events:none;animation:stampIn .55s cubic-bezier(.2,.9,.3,1.2) both}
                .bubble-stamp svg{width:1em;height:1em;flex:none}
                @keyframes stampIn{0%{opacity:0;transform:translate(-50%,-50%) rotate(-12deg) scale(2.6)}60%{opacity:1;transform:translate(-50%,-50%) rotate(-12deg) scale(.9)}100%{opacity:.92;transform:translate(-50%,-50%) rotate(-12deg) scale(1)}}
                /* final bubble polish: edge alignment, softer colour and a readable shadow */
                .mind-bubble{filter:drop-shadow(0 5px 5px rgba(69,38,49,.30)) drop-shadow(0 16px 18px rgba(69,38,49,.28))!important}
                .mind-bubble .mind-bubble-image{filter:var(--bubble-fx,none) drop-shadow(0 4px 4px rgba(69,38,49,.34)) drop-shadow(0 14px 16px rgba(69,38,49,.24))!important}
                .mind-bubble .mind-bubble-tint{opacity:.38!important;mix-blend-mode:multiply!important}
                .mind-bubble.is-dragging{filter:drop-shadow(0 7px 7px rgba(69,38,49,.36)) drop-shadow(0 22px 22px rgba(69,38,49,.32))!important}
                @media (prefers-reduced-motion: reduce) {
                    .month-page-turn, .month-input-fly { animation: none !important; }
                }

                .mind-bubble:focus-visible,.goal-side-panel button:focus-visible,.goal-side-panel input:focus-visible{outline:3px solid #744653;outline-offset:3px}
                .bubble-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
                .goal-side-panel [title="Edit goal"],.goal-side-panel [title="Delete goal"]{min-width:44px;min-height:44px}
                @media(max-width:420px){.goal-side-panel{left:12px!important;right:12px!important;bottom:max(12px,env(safe-area-inset-bottom))!important;top:auto!important;width:auto!important;max-height:72dvh!important}}
                @media(max-height:620px) and (orientation:landscape){.goal-side-panel{max-height:82dvh!important}}
                @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}

                .touch-drag-handle{position:absolute;left:50%;top:-11px;z-index:55;display:none;width:42px;height:42px;translate:-50% 0;place-items:center;border:2px solid rgba(255,255,255,.92);border-radius:50%;background:rgba(116,70,83,.94);color:white;box-shadow:0 9px 24px rgba(58,34,44,.48);touch-action:none;cursor:grab}
                .touch-drag-handle:active{cursor:grabbing;scale:.94}
                .bubble-actions button{border-radius:50%!important;box-shadow:0 8px 20px rgba(58,34,44,.38)!important}
                @media(pointer:coarse){.touch-drag-handle{display:grid}.mind-rnd-bubble{touch-action:none!important}.mind-bubble{touch-action:none!important}}

                .bubble-spotlight-overlay{position:fixed;inset:0;z-index:0;background:rgba(36,20,26,.78);mask-image:linear-gradient(#000,#000),var(--hole);-webkit-mask-image:linear-gradient(#000,#000),var(--hole);mask-size:100% 100%,var(--hw) var(--hh);-webkit-mask-size:100% 100%,var(--hw) var(--hh);mask-position:0 0,var(--hx) var(--hy);-webkit-mask-position:0 0,var(--hx) var(--hy);mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat;mask-composite:exclude;-webkit-mask-composite:xor;pointer-events:none}
                .board-spot-dim{position:absolute;inset:0;z-index:5000;background:rgba(36,20,26,.78);pointer-events:none}
                .quick-add-card{z-index:2}

                @media(max-width:420px){.goal-side{left:12px!important;right:12px!important;width:auto!important}.goal-side h3{font-size:20px!important}.goal-side .goal-row{min-height:58px}}
            `}</style>
            <section className="relative mx-auto flex min-h-0 w-full max-w-[620px] overflow-visible flex-col gap-[6px] month-bottom-gap lg:max-w-[1020px]">
                <header className="vision-header relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-3 sm:px-7 sm:py-4 lg:min-h-[56px] lg:px-4 lg:py-2">
                    <div className="flex items-center"><button type="button" onClick={() => setSidebarOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-[#f5c4d5] bg-[#fffafa] text-[#c96f91] shadow-sm lg:hidden" aria-label="Open sidebar"><Menu className="size-5" /></button></div>
                    <div
                        className="month-title-group flex items-center justify-center gap-1 sm:gap-3"
                        onPointerDown={startMonthSwipe}
                        onPointerUp={finishMonthSwipe}
                        onPointerCancel={() => { monthSwipeStartX.current = null; }}
                        aria-label="Change planning month"
                    >
                        <button type="button" onClick={() => moveMonth(-1)} aria-label="Previous month" className="grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronLeft className="size-4" /></button>
                        <div className="select-none text-center">
                            <h1
                                className="month-title-text relative m-0 whitespace-nowrap font-normal leading-none"
                                style={{ fontFamily: PAGE_HEADING_FONT, color: PAGE_HEADING_COLOR, letterSpacing: '.04em' }}
                            >
                                {currentMonthLabel.replace(/\s+\d{4}$/, '')}
                            </h1>
                        </div>
                        <button type="button" onClick={() => moveMonth(1)} aria-label="Next month" className="grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronRight className="size-4" /></button>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-2">
                        <AddButton onClick={() => void addCategory()} ariaLabel="Add category" className="vision-quick-add" />
                    </div>
                </header>

                <div ref={layoutRef} className="vision-layout relative block min-h-0 flex-1">
                    <SharedSidebar open={sidebarOpen} close={() => setSidebarOpen(false)} onOpenMonthCalendar={openCalendar} onOpenMonthlyOverview={openOverviewFromSidebar} onOpenMoneyTracker={money.open} activePage="month" activePanel={money.isOpen ? 'money-tracker' : calendarOpen ? 'month-calendar' : null} />
                    <section
                        key={selectedMonthKey}
                        className="planner-frame month-page-turn"
                        style={{
                            animation: 'monthPageTurn 820ms cubic-bezier(.22,.8,.25,1) both',
                            transformOrigin: 'left center',
                            boxShadow:
                                '0 18px 45px rgba(91,39,52,.12)',
                        }}
                    >

                        {error && (
                            <p
                                className="absolute inset-x-2 top-2 z-50 rounded-xl bg-red-100/90 px-3 py-2 text-xs font-semibold text-red-900"
                                role="alert"
                            >
                                {error}
                            </p>
                        )}

                        <div className="mind-map-board" ref={setBoardEl}>
                            {spotlight && (quickAdd?.categoryId ?? openId) && <><style>{`.mind-rnd:has([data-bubble-id="${quickAdd?.categoryId ?? openId}"]){z-index:6000!important}`}</style><span aria-hidden="true" className="board-spot-dim" /></>}
                            <p className="gesture-hint">Drag · pinch with two fingers to resize · twist to rotate</p>
                            <Rnd
                                className="mind-rnd mind-rnd-brain"
                                dragHandleClassName="mind-drag-surface"
                                cancel=".brain-rotate-handle"
                                size={{ width: Math.round(brainBox.width), height: Math.round(brainBox.height) }}
                                position={{ x: Math.round(brainBox.x), y: Math.round(brainBox.y) }}
                                lockAspectRatio={BRAIN_ASPECT}
                                minWidth={Math.round(boardSize.w * 0.08)}
                                maxWidth={Math.round(boardSize.w * 1.4)}
                                enableResizing={{ top: false, right: false, bottom: false, left: false, topLeft: false, topRight: false, bottomLeft: false, bottomRight: true }}
                                resizeHandleComponent={{ bottomRight: <span className="rnd-dot" /> }}
                                resizeHandleClasses={{ bottomRight: 'rnd-resize-handle' }}
                                resizeHandleStyles={{ bottomRight: { right: '3%', bottom: '3%', width: 30, height: 30 } }}
                                onDragStart={() => { if (!brainPinchLock.current) setDraggingBrain(true); }}
                                onDrag={brainDragGuard}
                                onDragStop={(_event, data) => {
                                    if (brainPinchLock.current) return;
                                    setDraggingBrain(false);
                                    commitBrainBox({ x: data.x, y: data.y, width: brainBox.width });
                                }}
                                onResizeStart={() => setDraggingBrain(true)}
                                onResizeStop={(_event, _direction, element, _delta, position) => {
                                    setDraggingBrain(false);
                                    commitBrainBox({ x: position.x, y: position.y, width: element.offsetWidth });
                                }}
                                style={{ zIndex: draggingBrain ? 55 : 3 }}
                            >
                                <div
                                    className={`mind-brain mind-brain-custom mind-drag-surface ${draggingBrain ? 'is-dragging' : ''}`}
                                    style={{ '--brain-rotation': `${brainLayout.rotation ?? 0}deg` } as CSSProperties}
                                    onPointerDown={brainPointerDown}
                                    onPointerMove={brainPointerMove}
                                    onPointerUp={brainPointerEnd}
                                    onPointerCancel={brainPointerCancel}
                                    aria-label="Move and resize brain image"
                                >
                                    <img src={brainMind} alt="" draggable={false} />
                                    <button type="button" data-brain-rotate className="brain-rotate-handle" title="Rotate" aria-label="Rotate brain image" onPointerDown={startBrainRotate} onPointerMove={rotateBrain} onPointerUp={finishBrainRotate} onPointerCancel={finishBrainRotate} />
                                </div>
                            </Rnd>
                            {loadingMonth && categories.length === 0 && <span className="sr-only" role="status" aria-live="polite">Loading categories…</span>}
                            {loadingMonth && categories.length === 0 && DEFAULT_CATEGORIES.map((category, index) => {
                                return (
                                    <div
                                        key={`month-loading-${category.position}`}
                                        aria-hidden="true"
                                        className="absolute animate-pulse rounded-[50%] bg-[#ead5d7]/70"
                                        style={{ left: bubbleLeftCss(defaultBubbleLayout(index)), top: bubbleTopCss(defaultBubbleLayout(index)), width: `calc(var(--u) * ${defaultBubbleLayout(index).width / 100})`, aspectRatio: '1.18 / 1' }}
                                    />
                                );
                            })}
                            {categories.map((category, categoryIndex) => {
                                const isOpen = openId === category.id;

                                const layout = bubbleLayout(category.id, categoryIndex);
                                const box = bubbleBox(layout);

                                return (
                                    <Rnd
                                        key={category.id}
                                        className="mind-rnd mind-rnd-bubble"
                                        bounds="parent"
                                        dragHandleClassName="mind-drag-surface"
                                        cancel="[data-category-action], [contenteditable], input, .bubble-rotate-handle"
                                        size={{ width: Math.round(box.width), height: Math.round(box.height) }}
                                        position={{ x: Math.round(box.x), y: Math.round(box.y) }}
                                        lockAspectRatio={BUBBLE_ASPECT}
                                        minWidth={Math.round(boardUnit * 0.12)}
                                        maxWidth={Math.round(Math.min(boardSize.w, boardSize.h * BUBBLE_ASPECT))}
                                        disableDragging={openId !== null}
                                        enableResizing={{ top: false, right: false, bottom: false, left: false, topLeft: false, topRight: false, bottomLeft: false, bottomRight: openId === null }}
                                        resizeHandleComponent={{ bottomRight: <span className="rnd-dot" /> }}
                                        resizeHandleClasses={{ bottomRight: 'rnd-resize-handle' }}
                                        resizeHandleStyles={{ bottomRight: { right: '9%', bottom: '7%', width: 30, height: 30 } }}
                                        onDragStart={() => bubbleDragStart(category.id, box)}
                                        onDrag={bubbleDragGuard}
                                        onDragStop={(_event, data) => bubbleDragStop(category.id, categoryIndex, { x: data.x, y: data.y }, box.width)}
                                        onResizeStart={() => setDraggingId(category.id)}
                                        onResizeStop={(_event, _direction, element, _delta, position) => {
                                            setDraggingId(null);
                                            commitBubbleBox(category.id, categoryIndex, { x: position.x, y: position.y, width: element.offsetWidth });
                                        }}
                                        style={{ zIndex: draggingId === category.id ? 60 : 10 }}
                                    >
                                        <article
                                            data-bubble-id={category.id}
                                            tabIndex={0}
                                            role="button"
                                            aria-haspopup="dialog"
                                            aria-expanded={openId === category.id}
                                            aria-label={`Open ${category.name} goals`}
                                            onFocus={(event) => { lastBubbleFocusRef.current = event.currentTarget; }}
                                            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); lastBubbleFocusRef.current = event.currentTarget; setOpenId(category.id); } }}
                                            className={`mind-bubble mind-drag-surface month-input-fly group min-h-[124px] ${receivingId === category.id ? 'is-receiving' : ''} ${category.goals.length > 0 && category.goals.every((goal) => goal.done) ? 'is-complete' : ''} ${draggingId === category.id ? 'is-dragging' : ''}`}
                                            onPointerDown={(event) => bubblePointerDown(event, category.id, categoryIndex)}
                                            onPointerMove={bubblePointerMove}
                                            onPointerUp={bubblePointerEnd}
                                            onPointerCancel={bubblePointerCancel}
                                            style={{
                                                animation: 'none',
                                                '--bubble-image-transform': bubbleTailTransform(category.id, categoryIndex),
                                                '--bubble-drift': thoughtBubblePositions[categoryIndex % thoughtBubblePositions.length].drift,
                                                '--b': '100cqw',
                                                '--bubble-fx': BUBBLE_COLORS[BUBBLE_COLOR_ORDER[categoryIndex % BUBBLE_COLOR_ORDER.length]],
                                                '--bubble-color': BUBBLE_TINTS[BUBBLE_COLOR_ORDER[categoryIndex % BUBBLE_COLOR_ORDER.length]],
                                                '--bubble-mask': `url("${SPEECH_BUBBLES[bubbleSkinIndex(category.id)].src}")`,
                                            } as CSSProperties}
                                        >
                                            <span aria-hidden="true" className="touch-drag-handle mind-drag-surface" title="Drag bubble"><Move className="size-4" /></span>
                                            <img src={SPEECH_BUBBLES[bubbleSkinIndex(category.id)].src} alt="" className="mind-bubble-image" aria-hidden="true" draggable={false} />
                                            <span className="mind-bubble-tint" aria-hidden="true" />
                                            <button type="button" data-category-action className="bubble-rotate-handle" title="Rotate" aria-label={`Rotate ${category.name}`} onPointerDown={(event) => startBubbleRotate(event, category.id, categoryIndex)} onPointerMove={rotateBubble} onPointerUp={finishBubbleRotate} onPointerCancel={finishBubbleRotate} />
                                            <div
                                                aria-expanded={isOpen}
                                                className="bubble-face"
                                            >
                                                <span
                                                    id={`bubble-name-${category.id}`}
                                                    contentEditable
                                                    suppressContentEditableWarning
                                                    onClick={(event) => event.stopPropagation()}
                                                    onPaste={(event) => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain').replace(/\s+/g, ' ')); }}
                                                    onFocus={() => setEditingCategoryId(category.id)}
                                                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
                                                    onBlur={(event: FormEvent<HTMLSpanElement>) => {
                                                        void renameCategory(
                                                            category.id,
                                                            event.currentTarget.textContent?.trim() ||
                                                            category.name,
                                                        );
                                                        setEditingCategoryId(null);
                                                    }}
                                                    className="bubble-name text-[#4d3838] outline-none focus:rounded focus:ring-2 focus:ring-[#c9989e]/50"
                                                >
                                                    {category.name}
                                                </span>
                                                <p className="bubble-count">
                                                    {category.goals.length === 0 ? 'No goals yet' : `${category.goals.length} ${category.goals.length === 1 ? 'goal' : 'goals'}`}
                                                </p>
                                                <div className="bubble-meter" role="progressbar" aria-label={`${progressPercent(category.goals)}% completed`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent(category.goals)}>
                                                    <span className="bubble-meter-track"><span style={{ width: `${progressPercent(category.goals)}%`, backgroundColor: category.accentColor }} /></span>
                                                    <span className="bubble-meter-label">{progressPercent(category.goals)}%</span>
                                                </div>
                                                <div className="bubble-actions" data-category-action>
                                                    <button type="button" title="Add goal" aria-label={`Add goal to ${category.name}`} onClick={(event) => { event.stopPropagation(); openQuickAdd(category.id); }}><Plus className="size-4" /></button>
                                                    <button type="button" title="Rename" aria-label={`Rename ${category.name}`} onClick={(event) => { event.stopPropagation(); startCategoryRename(category.id); }}><EditIcon /></button>
                                                    <button type="button" title="Delete" aria-label={`Delete ${category.name}`} className="bubble-action-delete" onClick={(event) => { event.stopPropagation(); confirmRemoveCategory(category); }}><TrashIcon /></button>
                                                </div>
                                            </div>
                                            {category.goals.length > 0 && category.goals.every((goal) => goal.done) && (
                                                <span className="bubble-stamp" style={{ '--stamp-color': category.accentColor } as CSSProperties}><Check strokeWidth={3} />Completed</span>
                                            )}
                                        </article>
                                    </Rnd>
                                );
                            })}
                        </div>
                    </section>
                </div>
            </section>

            <section className="continue-section fixed bottom-[calc(.65rem+env(safe-area-inset-bottom))] left-1/2 z-[65] flex -translate-x-1/2 justify-center lg:left-[calc(268px+(100vw-268px)/2)]" style={continueLeft !== null ? { left: continueLeft } : undefined}>
                <ContinueButton onClick={() => void continueFromMonthPlanning()} />
            </section>
            {money.panel}
            <MonthlyOverviewButton monthKey={selectedMonthKey} openSignal={overviewSignal} hideTrigger onOpened={() => undefined} onClosed={leavePanel} />
            <MonthCalendar
                open={calendarOpen}
                month={calendarCursor}
                onClose={() => setCalendarOpen(false)}
                onClosed={leavePanel}
                onChooseDate={() => { returnToRef.current = null; }} // picking a date means working on this page, so stay here
                onMoveMonth={moveMonth}
                onError={setError}
            />
            {openCategory && panelPos && (
                <div className="goal-side-backdrop fixed inset-0 z-[2147483000] bg-transparent backdrop-blur-none" onPointerDown={() => { setOpenId(null); setSpotlight(null); }}>
                    {spotlight && <span aria-hidden="true" className="bubble-spotlight-overlay" style={spotStyle()} />}
                    <aside
                        className="goal-side"
                        data-side={panelPos.side}
                        role="dialog"
                        aria-label={`${openCategory.name} goals`}
                        style={{ left: panelPos.left, top: panelPos.top, width: panelPos.width, maxHeight: panelPos.maxHeight, backgroundColor: panelColor || (bubbleElement(openCategory.id) ? getComputedStyle(bubbleElement(openCategory.id)!).getPropertyValue('--bubble-color').trim() || openCategory.accentColor : openCategory.accentColor), color: '#4d333b', boxShadow: '0 34px 90px rgba(35,18,24,.78), 0 12px 34px rgba(58,34,44,.58)' }}
                        onPointerDown={(event) => event.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-2 px-3 pb-1 pt-3">
                            <div className="min-w-0">
                                <h3 className="truncate font-serif text-[21px] italic leading-tight text-[#633844]">{openCategory.name}</h3>
                                <p className="mt-1 text-[13px] font-medium text-[#76545d]">{statusLabel(openCategory.goals)}</p>
                            </div>
                            <button type="button" onClick={() => setOpenId(null)} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 text-[#744653] shadow-[0_8px_20px_rgba(58,34,44,.32)]" aria-label="Close goals"><X className="size-3.5" /></button>
                        </div>
                        {openCategory.goals.length === 0 ? (
                            <p className="px-5 pb-6 pt-3 text-center font-serif text-base italic text-[#76545d]">“{openCategory.prompt}”</p>
                        ) : (
                            <ul className="goal-scroll goal-list flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
                                {openCategory.goals.map((goal) => {
                                    const isEditing = editingGoal?.categoryId === openCategory.id && editingGoal.goalId === goal.id;
                                    return (
                                        <li key={goal.id} className="goal-line flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => { void toggleGoal(openCategory.id, goal.id); }}
                                                aria-label={goal.done ? `Mark ${goal.text} as incomplete` : `Mark ${goal.text} as complete`}
                                                className="flex size-5 shrink-0 items-center justify-center rounded-full border focus:outline-none focus:ring-2 focus:ring-[#c9989e]"
                                                style={{ borderColor: openCategory.accentColor, backgroundColor: goal.done ? openCategory.accentColor : 'transparent' }}
                                            >
                                                {goal.done && (
                                                    <svg viewBox="0 0 24 24" className="h-4 w-4 text-white" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4L19 7" /></svg>
                                                )}
                                            </button>
                                            {isEditing && editingGoal ? (
                                                <input
                                                    autoFocus
                                                    value={editingGoal.text}
                                                    onChange={(event) => setEditingGoal({ ...editingGoal, text: event.target.value })}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter') void saveGoalEdit();
                                                        if (event.key === 'Escape') setEditingGoal(null);
                                                    }}
                                                    onBlur={() => { void saveGoalEdit(); }}
                                                    className="min-w-0 flex-1 rounded-lg border border-[#d8b8b8] bg-white px-2 py-1 text-[13px] text-[#533b3d] outline-none focus:ring-2 focus:ring-[#c9989e]/40"
                                                />
                                            ) : (
                                                <div className="min-w-0 flex-1 leading-tight">
                                                    <span className={`block break-words text-[16px] font-medium ${goal.done ? 'text-[#b29a98] line-through' : 'text-[#533b3d]'}`}>{goal.text}</span>
                                                    <span className={`mt-1 block text-[12px] ${goal.usedWeeks > 0 ? 'text-[#744653]' : 'text-[#a4878e]'}`}>
                                                        {goal.usedWeeks > 0 ? `used in ${goal.usedWeeks} ${goal.usedWeeks === 1 ? 'week' : 'weeks'}` : 'not planned yet'}
                                                    </span>
                                                </div>
                                            )}
                                            <button type="button" title="Edit goal" aria-label={`Edit ${goal.text}`} onClick={() => startGoalEdit(openCategory.id, goal)} className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#906e6b] transition hover:bg-white hover:text-[#633844] focus:outline-none focus:ring-2 focus:ring-[#c9989e]"><EditIcon /></button>
                                            <button type="button" title="Delete goal" aria-label={`Delete ${goal.text}`} onClick={() => setGoalPendingDelete({ categoryId: openCategory.id, goalId: goal.id, text: goal.text })} className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#ad7777] transition hover:bg-[#f8e4e3] hover:text-[#8d4448] focus:outline-none focus:ring-2 focus:ring-[#c9989e]"><TrashIcon /></button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </aside>
                </div>
            )}
            {goalPendingDelete && (
                <div className="fixed inset-0 z-[2147483001] grid place-items-center bg-[#3a222c]/55 p-4 backdrop-blur-sm" onPointerDown={() => setGoalPendingDelete(null)}>
                    <section role="alertdialog" aria-modal="true" aria-labelledby="delete-goal-title" aria-describedby="delete-goal-description" className="w-full max-w-sm rounded-[26px] bg-[#fffaf8] p-6 shadow-2xl" onPointerDown={(event) => event.stopPropagation()}>
                        <h2 id="delete-goal-title" className="text-xl font-bold text-[#553840]">Delete this goal?</h2>
                        <p id="delete-goal-description" className="mt-2 break-words text-sm text-[#765b62]">“{goalPendingDelete.text}” will be removed permanently.</p>
                        <div className="mt-6 flex justify-end gap-3"><button type="button" autoFocus onClick={() => setGoalPendingDelete(null)} className="min-h-11 rounded-full border border-[#d8b7bd] px-5">Cancel</button><button type="button" onClick={() => { const item = goalPendingDelete; setGoalPendingDelete(null); void removeGoal(item.categoryId, item.goalId); }} className="min-h-11 rounded-full bg-[#a64550] px-5 text-white">Delete</button></div>
                    </section>
                </div>
            )}
            {quickAdd && (
                <div className="fixed inset-0 z-[2147483000] overflow-y-auto bg-transparent p-3" onPointerDown={() => { setQuickAdd(null); setSpotlight(null); }}>
                    {spotlight && <span aria-hidden="true" className="bubble-spotlight-overlay" style={spotStyle()} />}
                    <form
                        className="quick-add-card absolute overflow-visible border-0 p-0"
                        style={{
                            left: quickAdd.left,
                            top: quickAdd.top,
                            bottom: quickAdd.bottom,
                            width: quickAdd.width,
                            backgroundColor: 'transparent',
                        }}
                        onPointerDown={(event) => event.stopPropagation()}
                        onSubmit={(event) => { event.preventDefault(); submitQuickGoal(); }}
                    >


                        {quickAdd.step === 'choose' && (
                            <div className="flex items-start justify-center gap-3">
                                {([['goal', Target], ['habit', Repeat2]] as const).map(([type, Icon]) => <button key={type} type="button" onClick={() => setQuickAdd((current) => current ? { ...current, itemType: type, step: 'form' } : current)} className="group flex min-w-16 flex-col items-center gap-1.5 text-xs font-bold capitalize text-white drop-shadow-[0_2px_6px_rgba(20,8,13,.85)] focus-visible:outline-none"><span className="grid size-12 place-items-center rounded-full border-2 border-white/80 transition duration-200 group-hover:-translate-y-1 group-active:scale-95 shadow-[0_18px_36px_rgba(20,8,13,.7),0_5px_12px_rgba(20,8,13,.4)]" style={{ backgroundColor: quickAdd.color, color: `color-mix(in srgb, ${quickAdd.color} 40%, #6b3f4b)` }}><Icon className="size-5" /></span><span>{type}</span></button>)}
                            </div>
                        )}
                        {quickAdd.step === 'form' && (<>
                            <button type="button" onClick={() => setQuickAdd((current) => current ? { ...current, step: 'choose' } : current)} className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-0.5 text-[10px] font-bold capitalize text-[#5b3a45] shadow-sm">‹ {quickAdd.itemType}</button>
                            <input ref={quickInputRef} autoFocus value={quickAdd.text} maxLength={240} onChange={(event) => setQuickAdd((current) => current ? { ...current, text: event.target.value } : current)} onKeyDown={(event) => { if (event.key === 'Escape') setQuickAdd(null); }} placeholder={quickAdd.itemType === 'habit' ? 'Habit name' : 'Goal name'} aria-label={quickAdd.itemType === 'habit' ? 'Habit name' : 'Goal name'} className="mt-2 w-full rounded-xl border-2 bg-white px-3 py-2 text-[13px] text-[#4d333b] outline-none focus:ring-2 focus:ring-white/70" style={{ borderColor: `color-mix(in srgb, ${quickAdd.color} 78%, #7b4553)`, boxShadow: '0 18px 40px rgba(20,8,13,.6)' }} />
                            {quickAdd.itemType === 'habit' && <>
                                <p className="mt-2 text-center text-[11px] font-semibold !text-white drop-shadow-[0_2px_6px_rgba(20,8,13,.85)]">How often?</p>
                                <div className="mt-1.5 flex flex-wrap justify-center gap-2">
                                    {([['daily', 'Daily'], ['specific_days', 'Days'], ['times_per_week', 'Times']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => setQuickAdd((current) => current ? { ...current, scheduleType: value } : current)} className={`grid size-[52px] place-items-center rounded-full border-2 px-1 text-center text-[10px] font-bold transition hover:-translate-y-0.5 ${quickAdd.scheduleType === value ? 'text-white shadow-[0_15px_34px_rgba(35,16,22,.58),0_4px_10px_rgba(58,34,44,.24)]' : 'border-white/50 bg-[#fffaf8]/70 text-[#745963] shadow-[0_7px_18px_rgba(58,34,44,.18)]'}`} style={quickAdd.scheduleType === value ? { backgroundColor: `color-mix(in srgb, ${quickAdd.color} 52%, #7b4553)`, borderColor: `color-mix(in srgb, ${quickAdd.color} 52%, #7b4553)` } : undefined}>{label}</button>)}
                                </div>
                                {quickAdd.scheduleType === 'specific_days' && <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => <button key={day} type="button" onClick={() => setQuickAdd((current) => current ? { ...current, weekdays: current.weekdays.includes(index) ? current.weekdays.filter((value) => value !== index) : [...current.weekdays, index] } : current)} className={`min-h-8 rounded-lg text-[10px] font-semibold ${quickAdd.weekdays.includes(index) ? 'text-white shadow-sm' : 'bg-[#fffaf8]/68 text-[#573842]'}`} style={quickAdd.weekdays.includes(index) ? { backgroundColor: `color-mix(in srgb, ${quickAdd.color} 52%, #7b4553)` } : undefined}>{day}</button>)}</div>}
                                {quickAdd.scheduleType === 'times_per_week' && <label className="mt-3 block text-xs font-semibold !text-white drop-shadow-[0_2px_6px_rgba(20,8,13,.85)]">Times per week<select value={quickAdd.times} onChange={(event) => setQuickAdd((current) => current ? { ...current, times: Number(event.target.value) } : current)} className="mt-1.5 min-h-9 w-full rounded-xl border-2 bg-white px-3 text-[13px] font-semibold text-[#4d333b]" style={{ borderColor: `color-mix(in srgb, ${quickAdd.color} 78%, #7b4553)` }}>{[1, 2, 3, 4, 5, 6, 7].map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
                            </>}
                            <button type="submit" disabled={!quickAdd.text.trim() || (quickAdd.itemType === 'habit' && quickAdd.scheduleType === 'specific_days' && quickAdd.weekdays.length === 0)} className="mt-3 flex min-h-8 w-[78%] mx-auto items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white shadow-[0_10px_24px_rgba(58,34,44,.38)] disabled:opacity-40" style={{ backgroundColor: `color-mix(in srgb, ${quickAdd.color} 52%, #7b4553)` }}><Plus className="size-4" />Add {quickAdd.itemType}</button>
                        </>)}
                    </form>
                </div>
            )}
            {flyers.map((flyer) => (
                <span key={flyer.key} className="goal-flyer" aria-hidden="true" style={{ left: flyer.x, top: flyer.y, '--fly-x': `${flyer.dx}px`, '--fly-y': `${flyer.dy}px` } as CSSProperties}>{flyer.text}</span>
            ))}
        </main>
    );
}
