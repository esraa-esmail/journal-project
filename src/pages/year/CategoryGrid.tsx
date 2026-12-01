import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent } from 'react';

import { Check, ChevronLeft, ChevronRight, Menu, Plus, Target, Repeat2, X } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Rnd } from 'react-rnd';
import { supabase } from '../../lib/supabase';
import { useJournalYear } from '../../lib/journalYear';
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

// one place for the page-heading look: change the colour here (or per page) without touching the font
const PAGE_HEADING_FONT = "'Chewy', 'Baloo Bhaijaan 2', 'Segoe Script', cursive";
const PAGE_HEADING_COLOR = '#a8667f'; // month name only
const HOME_HEADING_COLOR = '#c96f91'; // exactly the Home card headings; used for the bubble names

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

// The arrangement the page opens with (until the user changes it): the brain at the bottom middle, 3 bubbles on each side around it.
// Wide screens use the measurements of the approved design (an 820 x 636 drawing), scaled to the board as one piece.
const WIDE_DESIGN = {
    width: 820,
    height: 636,
    bubbleW: 214,
    brainW: 463,
    brainCenter: { x: 429, y: 439 },
    // centres of the bubbles: left, right, left, right, left, right
    bubbles: [[145, 90], [622, 92], [106, 285], [697, 231], [144, 493], [712, 479]],
};

function defaultBoard(board: { w: number; h: number }) {
    const { w, h } = board;
    if (w > h * 1.05) {
        // on large screens the frame goes 28px lower than the board, and the brain stands on the bottom of the frame
        const frameH = h + (window.innerWidth >= 1024 ? 28 : 0);
        const k = Math.min(w / WIDE_DESIGN.width, frameH / WIDE_DESIGN.height);
        const offsetX = (w - WIDE_DESIGN.width * k) / 2;
        const offsetY = (frameH - WIDE_DESIGN.height * k) / 2;
        const bubbleW = WIDE_DESIGN.bubbleW * k;
        return {
            bubbleW,
            brainW: WIDE_DESIGN.brainW * k,
            brainX: offsetX + WIDE_DESIGN.brainCenter.x * k,
            brainY: offsetY + WIDE_DESIGN.brainCenter.y * k,
            bubbles: WIDE_DESIGN.bubbles.map(([x, y]) => ({ x: offsetX + x * k - bubbleW / 2, y: offsetY + y * k - bubbleW / 1.18 / 2 })),
        };
    }
    // tall screens (phones, upright tablets): the same shape, narrower and taller
    const bubbleW = Math.min(w * 0.43, h * 0.25 * 1.18, 300);
    const bubbleH = bubbleW / 1.18;
    const brainW = Math.min(w * 0.82, h * 0.38 * 1.18);
    const brainH = brainW / 1.18;
    const step = Math.max(bubbleH * 0.9, Math.min(bubbleH * 1.25, (h - brainH * 0.8 - bubbleH) / 2));
    // a little air above, when the screen is taller than the whole group
    const startY = Math.max(0, (h - (2 * step + bubbleH * 0.8 + brainH)) / 2);
    const far = w - bubbleW;
    return {
        bubbleW,
        brainW,
        brainX: w / 2,
        brainY: h - brainH / 2 - startY,
        bubbles: [
            { x: w * 0.03, y: startY }, { x: far - w * 0.03, y: startY },
            { x: 0, y: startY + step }, { x: far, y: startY + step * 0.92 },
            { x: 0, y: startY + step * 2 }, { x: far, y: startY + step * 1.96 },
        ],
    };
}

function defaultBrainLayout(board: { w: number; h: number }): BubbleLayout {
    const { brainW, brainX, brainY } = defaultBoard(board);
    return { left: ((brainX - brainW / 2) / board.w) * 100, top: ((brainY - brainW / 1.18 / 2) / board.h) * 100, width: (brainW / board.w) * 100, rotation: 0 };
}

// a 7th bubble goes bottom middle, an 8th top middle
function defaultBubbleSlot(board: { w: number; h: number }, index: number): BubbleLayout {
    const { w, h } = board;
    const { bubbleW, bubbles } = defaultBoard(board);
    const bubbleH = bubbleW / 1.18;
    const slot = index % 8;
    const { x, y } = slot < 6 ? bubbles[slot] : { x: (w - bubbleW) / 2, y: slot === 6 ? h - bubbleH : 0 };
    const freeW = w - bubbleW;
    const freeH = h - bubbleH;
    return {
        left: freeW > 1 ? (x / freeW) * 100 : 0,
        top: freeH > 1 ? (y / freeH) * 100 : 0,
        width: (bubbleW / Math.min(w, h * 0.9)) * 100,
    };
}

// phones, tablets and desktops each keep their own saved arrangement
function screenKind() {
    return window.innerWidth < 640 ? 'phone' : window.innerWidth < 1024 ? 'tablet' : 'desktop';
}

function readSavedLayouts(bubbleKey: string, brainKey: string) {
    let bubbles: Record<string, BubbleLayout> = {};
    let brain: BubbleLayout | null = null;
    try {
        bubbles = JSON.parse(localStorage.getItem(bubbleKey) ?? '{}') as Record<string, BubbleLayout>;
        const rawBrain = localStorage.getItem(brainKey);
        brain = rawBrain ? (JSON.parse(rawBrain) as BubbleLayout) : null;
    } catch {
        // unreadable or blocked storage: the default arrangement is used
    }
    return { key: bubbleKey, bubbles, brain };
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
    // a year picked from My Journal that is not the current one is view only
    const { year: journalYear, isArchive } = useJournalYear();
    const requiredPlanning = !isArchive && params.get('planning') === 'required';
    const requestedMonth = params.get('month');
    const returnTo = params.get('return');
    const requestedDay = returnTo?.match(/date=(\d{4}-\d{2}-\d{2})/)?.[1] ?? `${requestedMonth ?? new Date().toISOString().slice(0, 7)}-01`;
    const monthSwipeStartX = useRef<number | null>(null);
    const [calendarCursor, setCalendarCursor] = useState(
        () => isArchive
            ? new Date(journalYear, 0, 1)
            : requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth)
                ? new Date(`${requestedMonth}-01T12:00:00`)
                : new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
    // switching year: a past year opens on January, going back opens the current month
    const [shownJournalYear, setShownJournalYear] = useState(journalYear);
    if (shownJournalYear !== journalYear) {
        setShownJournalYear(journalYear);
        const today = new Date();
        setCalendarCursor(isArchive ? new Date(journalYear, 0, 1) : new Date(today.getFullYear(), today.getMonth(), 1));
    }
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
    const [screen, setScreen] = useState(screenKind);
    useEffect(() => {
        const update = () => setScreen(screenKind());
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    const bubbleLayoutKey = `category-bubble-layout-v14-${screen}-${selectedMonthKey}`;
    const brainLayoutKey = `mind-brain-layout-v4-${screen}-${selectedMonthKey}`;
    const [savedLayouts, setSavedLayouts] = useState(() => readSavedLayouts(bubbleLayoutKey, brainLayoutKey));
    // another month or another kind of screen: load its own arrangement (never copy the previous one over it)
    if (savedLayouts.key !== bubbleLayoutKey) setSavedLayouts(readSavedLayouts(bubbleLayoutKey, brainLayoutKey));
    const bubbleLayouts = savedLayouts.bubbles;
    // null = the user never moved the brain, so the default (the middle) is used and nothing is saved
    const savedBrainLayout = savedLayouts.brain;
    const setBubbleLayouts = (update: (previous: Record<string, BubbleLayout>) => Record<string, BubbleLayout>) =>
        setSavedLayouts((current) => ({ ...current, bubbles: update(current.bubbles) }));
    const setSavedBrainLayout = (update: (previous: BubbleLayout | null) => BubbleLayout) =>
        setSavedLayouts((current) => ({ ...current, brain: update(current.brain) }));
    const dragStartPoint = useRef<{ x: number; y: number } | null>(null);
    // which bubble (or the brain, id '__brain') is selected: only the selected one shows its frame and its four resize dots, like an image on the Vision board
    const [selectedId, setSelectedId] = useState<string | null>(null);
    // a long press (about half a second, finger not moving) selects a bubble, like selecting a message in WhatsApp
    const LONG_PRESS_MS = 450;
    const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);
    const longPressFiredFor = useRef<string | null>(null);
    const bubbleRotateState = useRef<{ id: string; element: HTMLElement; centerX: number; centerY: number; startAngle: number; originalRotation: number; latest: number; base: BubbleLayout } | null>(null);
    const brainRotateState = useRef<{ element: HTMLElement; centerX: number; centerY: number; startAngle: number; originalRotation: number; latest: number } | null>(null);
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

    useEffect(() => {
        setSelectedId(null);
        setQuickAdd(null);
        setSpotlight(null);
        setEditingGoal(null);
        setGoalPendingDelete(null);
    }, [journalYear]);

    useEffect(() => {
        const blockMove = (event: TouchEvent) => {
            const target = event.target as HTMLElement | null;
            if (!target?.closest) return;
            // only the board area, the header and the Continue button are locked; panels, calendar, lists and inputs scroll as usual
            if (target.closest('.goal-scroll, .goal-side, .quick-add-card, input, textarea, select, [contenteditable]')) return;
            if (target.closest('.planner-frame, .vision-header, .continue-section')) event.preventDefault();
        };
        const blockGesture = (event: Event) => event.preventDefault();
        document.addEventListener('touchmove', blockMove, { passive: false });
        document.addEventListener('gesturestart', blockGesture);
        return () => {
            document.removeEventListener('touchmove', blockMove);
            document.removeEventListener('gesturestart', blockGesture);
        };
    }, []);

    // the month title uses the same Chewy font as the Home card headings: load it as soon as this page opens
    useEffect(() => {
        const id = 'chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&family=Baloo+Bhaijaan+2:wght@400;600&display=swap';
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

        // a past year only reads: looking at a month never creates it
        const { data: journal, error: journalError } = isArchive
            ? await supabase
                .from('monthly_plans')
                .select('id')
                .eq('user_id', user.id)
                .eq('plan_month', selectedMonthKey)
                .maybeSingle()
            : await supabase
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

        if (isArchive && !journalError && !journal) {
            setUserId(user.id);
            setJournalId(null);
            setCategories([]);
            writeMonthCache([], null, user.id);
            setLoadingMonth(false);
            return;
        }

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

        if (!isArchive && (!categoryRows || categoryRows.length === 0)) {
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

        const rows = ((categoryRows ?? []) as CategoryRow[]).sort((a, b) => a.position - b.position);
        const legacyRows = rows.filter((category) => normalizeCategoryName(category.name) !== category.name);
        if (!isArchive && legacyRows.length > 0) {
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
    }, [isArchive, selectedMonthKey, writeMonthCache]);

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
        // flipped to another month during required planning: go back to the required one, mark nothing
        if (requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && selectedMonthKey.slice(0, 7) !== requestedMonth) {
            setCalendarCursor(new Date(`${requestedMonth}-01T12:00:00`));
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
        if (savedLayouts.key !== bubbleLayoutKey) return;
        try {
            localStorage.setItem(bubbleLayoutKey, JSON.stringify(savedLayouts.bubbles));
            if (savedLayouts.brain) localStorage.setItem(brainLayoutKey, JSON.stringify(savedLayouts.brain));
        } catch {
            // storage is full or blocked: the page still works, the arrangement just is not remembered
        }
    }, [bubbleLayoutKey, brainLayoutKey, savedLayouts]);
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
    const brainLayout: BubbleLayout = savedBrainLayout ?? defaultBrainLayout(boardSize);
    function setBrainLayout(update: (current: BubbleLayout) => BubbleLayout) {
        setSavedBrainLayout((previous) => update(previous ?? defaultBrainLayout(boardSize)));
    }
    useEffect(() => {
        if (!boardEl) return;
        const measure = () => setBoardSize({ w: boardEl.clientWidth || 360, h: boardEl.clientHeight || 700 });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(boardEl);
        return () => observer.disconnect();
    }, [boardEl]);

    function defaultBubbleLayout(index: number): BubbleLayout {
        return defaultBubbleSlot(boardSize, index);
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
    function cancelLongPress() {
        if (!longPress.current) return;
        window.clearTimeout(longPress.current.timer);
        longPress.current = null;
    }
    function bubblePointerDown(event: ReactPointerEvent<HTMLElement>, id: string) {
        if (isArchive) return;
        if ((event.target as HTMLElement).closest('[data-category-action], [contenteditable], input, .bubble-rotate-handle')) return;
        // pressing another bubble drops the selection of the previous one
        if (selectedId && selectedId !== id) setSelectedId(null);
        cancelLongPress();
        longPress.current = {
            x: event.clientX,
            y: event.clientY,
            timer: window.setTimeout(() => {
                longPress.current = null;
                longPressFiredFor.current = id;
                setSelectedId(id);
                navigator.vibrate?.(15);
            }, LONG_PRESS_MS),
        };
    }
    function bubblePointerMove(event: ReactPointerEvent<HTMLElement>) {
        const press = longPress.current;
        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelLongPress();
    }
    function bubbleDragStart(id: string, box: { x: number; y: number }) {
        dragStartPoint.current = { x: box.x, y: box.y };
        setDraggingId(id);
    }
    function bubbleDragStop(id: string, index: number, point: { x: number; y: number }, width: number) {
        const start = dragStartPoint.current;
        dragStartPoint.current = null;
        cancelLongPress();
        setDraggingId(null);
        const justSelected = longPressFiredFor.current === id;
        longPressFiredFor.current = null;
        if (start && Math.hypot(point.x - start.x, point.y - start.y) <= 4) {
            // pressed and let go without moving: a short tap opens the goals, a long press only selects
            if (!justSelected) openGoalPanel(id);
            return;
        }
        commitBubbleBox(id, index, { x: point.x, y: point.y, width });
    }

    // Turning writes the angle straight onto the element while the finger moves (no React render, no saving),
    // and the final angle is saved once, when the finger lifts.
    function angleFrom(centerX: number, centerY: number, event: ReactPointerEvent<HTMLElement>) {
        return Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI;
    }
    function startBubbleRotate(event: ReactPointerEvent<HTMLButtonElement>, id: string, index: number) {
        event.preventDefault(); event.stopPropagation();
        const element = event.currentTarget.closest('.mind-bubble') as HTMLElement | null; if (!element) return;
        const rect = element.getBoundingClientRect(), centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        const layout = bubbleLayout(id, index);
        const originalRotation = layout.rotation ?? bubbleAutoRotation(id, index);
        bubbleRotateState.current = { id, element, centerX, centerY, startAngle: angleFrom(centerX, centerY, event), originalRotation, latest: originalRotation, base: layout };
        event.currentTarget.setPointerCapture(event.pointerId);
    }
    function rotateBubble(event: ReactPointerEvent<HTMLButtonElement>) {
        const state = bubbleRotateState.current; if (!state) return;
        state.latest = state.originalRotation + angleFrom(state.centerX, state.centerY, event) - state.startAngle;
        const current = state.element.style.getPropertyValue('--bubble-image-transform');
        state.element.style.setProperty('--bubble-image-transform', current.replace(/rotate\([^)]*\)/, `rotate(${state.latest}deg)`));
    }
    function finishBubbleRotate(event: ReactPointerEvent<HTMLButtonElement>) {
        const state = bubbleRotateState.current; bubbleRotateState.current = null;
        if (state) setBubbleLayouts((previous) => ({ ...previous, [state.id]: { ...(previous[state.id] ?? state.base), rotation: state.latest } }));
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }
    function startBrainRotate(event: ReactPointerEvent<HTMLButtonElement>) {
        event.preventDefault(); event.stopPropagation();
        const element = event.currentTarget.closest('.mind-brain') as HTMLElement | null; if (!element) return;
        const rect = element.getBoundingClientRect(), centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
        const originalRotation = brainLayout.rotation ?? 0;
        brainRotateState.current = { element, centerX, centerY, startAngle: angleFrom(centerX, centerY, event), originalRotation, latest: originalRotation };
        event.currentTarget.setPointerCapture(event.pointerId);
    }
    function rotateBrain(event: ReactPointerEvent<HTMLButtonElement>) {
        const state = brainRotateState.current; if (!state) return;
        state.latest = state.originalRotation + angleFrom(state.centerX, state.centerY, event) - state.startAngle;
        state.element.style.setProperty('--brain-rotation', `${state.latest}deg`);
    }
    function finishBrainRotate(event: ReactPointerEvent<HTMLButtonElement>) {
        const state = brainRotateState.current; brainRotateState.current = null;
        if (state) setBrainLayout((current) => ({ ...current, rotation: state.latest }));
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }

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
        quickInputRef.current?.focus({ preventScroll: true });
    }

    async function saveGoal(categoryId: string, textOverride?: string, config?: { itemType: 'goal' | 'habit'; scheduleType: 'daily' | 'specific_days' | 'times_per_week'; times: number; weekdays: number[] }) {
        if (isArchive) return;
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
        if (isArchive) return;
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
        if (isArchive) return;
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
        if (isArchive) return;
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
        if (isArchive) return;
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
        if (isArchive) return;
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
        nameElement.focus({ preventScroll: true });
        const selection = window.getSelection();
        if (selection) {
            const range = document.createRange();
            range.selectNodeContents(nameElement);
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }

    async function addCategory() {
        if (isArchive) return;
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

        updateCategories((current) => [...current, newCategory]);
        setSelectedId(newCategory.id);
        window.setTimeout(() => startCategoryRename(newCategory.id), 120);
    }

    function moveMonth(offset: number) {
        setCalendarCursor((current) => {
            const next = new Date(current.getFullYear(), current.getMonth() + offset, 1);
            return next.getFullYear() === current.getFullYear() ? next : current;
        });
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
    useEffect(() => {
        if (!openId || !goalsDialogRef.current) return;
        const dialog = goalsDialogRef.current;
        const selector = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const items = () => Array.from(dialog.querySelectorAll<HTMLElement>(selector));
        window.requestAnimationFrame(() => (items()[0] ?? dialog).focus({ preventScroll: true }));
        const handle = (event: KeyboardEvent) => {
            if (event.key === 'Escape') { event.preventDefault(); setOpenId(null); return; }
            if (event.key !== 'Tab') return;
            const list = items(); if (!list.length) { event.preventDefault(); return; }
            const first = list[0], last = list[list.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus({ preventScroll: true }); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus({ preventScroll: true }); }
        };
        document.addEventListener('keydown', handle);
        return () => { document.removeEventListener('keydown', handle); window.requestAnimationFrame(() => lastBubbleFocusRef.current?.focus({ preventScroll: true })); };
    }, [openId]);

    const openCategory = categories.find((category) => category.id === openId) ?? null;
    return (
        <main
            className="month-shell fixed inset-0 isolate grid h-dvh w-full min-h-0 grid-rows-[minmax(0,1fr)] gap-[6px] overflow-clip px-2 py-[6px] text-[#493038] sm:px-6 sm:py-2 lg:pb-[80px]"
            style={{
                ...(sidebarInset ? { paddingLeft: sidebarInset + 32 } : {}),
                backgroundColor: '#f8e8eb',
                backgroundImage: `url(${paperBackground})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
            }}
        >
            <style>{`
                /* ---------- page: never scrolls (same as the Vision board) ---------- */
                html, body, #root { height:100%; overflow:hidden !important; overscroll-behavior:none; } /* !important on purpose: beats the app's global styles, exactly like the Vision board */
                .vision-header { gap:8px; }
                @media (max-width:639px) { .vision-header { padding:2px 4px; } }
                .month-title-group { height:44px; position:relative; left:-10px; }
                .month-title-group > button { align-self:center; }
                .month-title-text { font-size:1.25rem; line-height:1; top:.3em; }
                @media (min-width:640px) { .month-title-text { font-size:1.6rem; } }

                /* ---------- the card the bubbles live on (same size as the Vision board card) ---------- */
                .planner-frame { position:absolute; inset:0; border-radius:32px; border:1px solid rgba(255,255,255,.7); background:rgba(255,255,255,.2); box-shadow:0 18px 45px rgba(91,39,52,.12); overflow:hidden; overflow:clip; transform-origin:left center; animation:monthPageTurn 820ms cubic-bezier(.22,.8,.25,1) both; }
                .planner-frame:has(.mind-bubble-expanded) { background:rgba(58,34,44,.16); }
                .mind-map-board { position:absolute; inset:0; isolation:isolate; container-type:size; --u:min(100cqw,90cqh); }
                @media (min-width:1024px) { .mind-map-board { bottom:28px; } }
                @media (pointer:coarse) { .planner-frame { animation:none; } }
                @keyframes monthPageTurn {
                    0% { opacity:0; transform:perspective(1100px) rotateY(-13deg) translateX(44px) scale(.97); filter:blur(3px); }
                    58% { opacity:1; transform:perspective(1100px) rotateY(2deg) translateX(-4px) scale(1.005); filter:blur(0); }
                    100% { opacity:1; transform:none; filter:none; }
                }

                /* ---------- moving / resizing frame (<Rnd>), shared by every bubble and the brain ---------- */
                .mind-rnd { touch-action:none; transition:none; will-change:transform; }
                .mind-rnd.is-selected::after { content:''; position:absolute; inset:0; z-index:61; border:2px dashed rgba(199,125,153,.95); border-radius:22px; pointer-events:none; }
                /* the four resize arrows (shown only while selected) */
                .rnd-resize-handle { z-index:62; opacity:0; pointer-events:none; touch-action:none; transition:opacity .18s ease; }
                .mind-rnd.is-selected .rnd-resize-handle { opacity:1; pointer-events:auto; }
                .rnd-dot { display:block; width:26px; height:26px; margin:5px; border-radius:50%; background:rgba(255,250,250,.95) center/15px 15px no-repeat url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23744653' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'/></svg>"); box-shadow:0 3px 10px rgba(91,39,52,.28); transition:transform .15s ease; }
                .rnd-resize-handle:hover .rnd-dot { background-color:#fff; transform:scale(1.12); }
                /* the rotate button (shown only while selected) */
                .bubble-rotate-handle, .brain-rotate-handle { position:absolute; left:50%; bottom:2%; z-index:62; width:36px; height:36px; margin-left:-18px; padding:0; border:0; border-radius:50%; background:rgba(255,250,250,.95) center/16px 16px no-repeat url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23744653' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'/></svg>"); box-shadow:0 3px 10px rgba(91,39,52,.28); opacity:0; pointer-events:none; cursor:grab; touch-action:none; transition:opacity .18s ease, transform .15s ease; }
                .bubble-rotate-handle:active, .brain-rotate-handle:active { cursor:grabbing; transform:scale(1.1); }
                .mind-rnd.is-selected .bubble-rotate-handle, .mind-rnd.is-selected .brain-rotate-handle { opacity:1; pointer-events:auto; }

                /* ---------- the bubble ---------- */
                .mind-bubble { position:absolute; inset:0; display:grid; place-items:center; isolation:isolate; container-type:inline-size; cursor:grab; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
                .mind-bubble:focus-visible { outline:3px solid #744653; outline-offset:3px; }
                .mind-bubble-image { position:absolute; inset:0; z-index:-2; width:100%; height:100%; object-fit:contain; pointer-events:none; transform:var(--bubble-image-transform); filter:var(--bubble-fx,none) drop-shadow(0 8px 10px rgba(69,38,49,.3)); }
                /* while moving there is no shadow to re-paint on every frame (that is what made phones crawl); it comes back when the finger lifts */
                .mind-bubble.is-dragging .mind-bubble-image { filter:var(--bubble-fx,none); }
                .mind-bubble.is-receiving .mind-bubble-image { animation:bubbleGulp .42s ease; }
                .mind-bubble.is-complete .bubble-name, .mind-bubble.is-complete .bubble-count, .mind-bubble.is-complete .bubble-meter { opacity:.5; }
                .bubble-face { position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:calc(var(--b) * .014); width:62%; text-align:center; }
                .bubble-name { display:block; width:100%; font-family:'Chewy','Baloo Bhaijaan 2','Segoe Script',cursive; font-weight:400; font-style:normal; letter-spacing:.04em; font-size:max(11px, calc(var(--b) * .1)); line-height:1.1; color:${HOME_HEADING_COLOR}; white-space:normal; overflow-wrap:anywhere; text-wrap:balance; }
                .bubble-count { margin:0; font-size:max(7px, calc(var(--b) * .048)); line-height:1.1; font-weight:600; color:#8f6c70; }
                .bubble-meter { display:flex; align-items:center; justify-content:center; gap:calc(var(--b) * .012); width:58%; }
                .bubble-meter-track { flex:1; height:max(3px, calc(var(--b) * .017)); border-radius:999px; background:rgba(143,108,112,.2); overflow:hidden; }
                .bubble-meter-track > span { display:block; height:100%; border-radius:999px; transition:width .5s ease; }
                .bubble-meter-label { min-width:2.2em; text-align:left; font-size:max(6px, calc(var(--b) * .034)); font-weight:700; color:#8f6c70; }
                .bubble-actions { display:flex; gap:calc(var(--b) * .028); margin-top:calc(var(--b) * .01); }
                .bubble-actions button { display:grid; place-items:center; width:max(17px, calc(var(--b) * .1)); height:max(17px, calc(var(--b) * .1)); min-height:0; padding:0; border:0; border-radius:50%; background:rgba(255,250,250,.95); color:#744653; box-shadow:0 1px 4px rgba(91,39,52,.28); cursor:pointer; transition:transform .15s ease; }
                .bubble-actions button:hover { transform:scale(1.12); }
                .bubble-actions .bubble-action-delete { color:#a64550; }
                .bubble-actions svg { width:56%; height:56%; }
                .bubble-stamp { position:absolute; left:50%; top:47%; z-index:6; display:flex; align-items:center; justify-content:center; gap:calc(var(--b) * .014); padding:calc(var(--b) * .02) calc(var(--b) * .05); border:max(2px, calc(var(--b) * .014)) solid var(--stamp-color,#a64550); border-radius:calc(var(--b) * .04); box-shadow:inset 0 0 0 max(1px, calc(var(--b) * .005)) var(--stamp-color,#a64550); background:rgba(255,250,250,.35); color:var(--stamp-color,#a64550); font-size:max(10px, calc(var(--b) * .105)); font-weight:900; letter-spacing:.08em; line-height:1; text-transform:uppercase; white-space:nowrap; transform:translate(-50%,-50%) rotate(-12deg); pointer-events:none; animation:stampIn .55s cubic-bezier(.2,.9,.3,1.2) both; }
                .bubble-stamp svg { width:1em; height:1em; flex:none; }
                @keyframes stampIn { 0% { opacity:0; transform:translate(-50%,-50%) rotate(-12deg) scale(2.6); } 60% { opacity:1; transform:translate(-50%,-50%) rotate(-12deg) scale(.9); } 100% { opacity:.92; transform:translate(-50%,-50%) rotate(-12deg) scale(1); } }
                @keyframes bubbleGulp { 0%,100% { scale:1; } 40% { scale:1.07; } }

                /* ---------- the brain ---------- */
                .mind-brain { position:absolute; inset:0; cursor:grab; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
                .mind-brain.is-dragging { cursor:grabbing; }
                .mind-brain img { display:block; width:100%; height:100%; object-fit:contain; pointer-events:none; transform:rotate(var(--brain-rotation)); transform-origin:center; filter:drop-shadow(0 12px 12px rgba(110,50,69,.38)); animation:brainFloat 4s ease-in-out infinite; will-change:transform; }
                .mind-brain.is-dragging img { filter:none; }
                .mind-brain.is-dragging img, .mind-rnd.is-selected .mind-brain img { animation:none; }
                @keyframes brainFloat { 0%,100% { transform:rotate(var(--brain-rotation)) translateY(0); } 50% { transform:rotate(var(--brain-rotation)) translateY(-10px); } }

                /* ---------- hint on touch screens ---------- */
                .gesture-hint { display:none; }
                @media (pointer:coarse) { .gesture-hint { display:block; position:absolute; left:50%; bottom:10px; z-index:80; transform:translateX(-50%); padding:7px 15px; border-radius:999px; background:rgba(255,250,250,.94); color:#744653; font-size:11.5px; font-weight:600; white-space:nowrap; box-shadow:0 4px 14px rgba(91,39,52,.24); pointer-events:none; animation:gestureHintFade 8s ease forwards; } }
                @keyframes gestureHintFade { 0%,70% { opacity:1; } 100% { opacity:0; visibility:hidden; } }

                /* ---------- goals list beside a tapped bubble, quick-add, flying goal ---------- */
                .goal-scroll { scrollbar-width:thin; scrollbar-color:#c99aab transparent; }
                .goal-side { position:absolute; display:flex; flex-direction:column; overflow:hidden; border-radius:28px; border:0; box-shadow:0 34px 90px rgba(35,18,24,.78), 0 12px 34px rgba(58,34,44,.58), inset 0 1px 0 rgba(255,255,255,.36); animation:goalSideIn .26s cubic-bezier(.2,.85,.28,1) both; }
                .goal-side[data-side=right] { --side-from:-14px; transform-origin:left center; }
                .goal-side[data-side=left] { --side-from:14px; transform-origin:right center; }
                .goal-side .goal-line { padding:5px 0 !important; }
                @media (max-width:420px) { .goal-side { left:12px !important; right:12px !important; width:auto !important; } .goal-side h3 { font-size:20px !important; } .goal-side .goal-row { min-height:58px; } }
                @keyframes goalSideIn { from { opacity:0; transform:translateX(var(--side-from,-14px)) scale(.92); } to { opacity:1; transform:none; } }
                .goal-line, .goal-line:hover { background:transparent !important; box-shadow:none !important; border-radius:0 !important; border:0 !important; border-bottom:1px solid rgba(201,163,173,.35) !important; padding:3px 0 !important; margin:0 !important; } /* overrides the Tailwind classes on the goal rows */
                .goal-line:last-child { border-bottom:0 !important; }
                .goal-list { gap:0 !important; }
                .goal-flyer { position:fixed; z-index:2147483002; max-width:180px; padding:5px 12px; border-radius:999px; background:#fffafa; color:#533b3d; font-size:12px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; box-shadow:0 6px 16px rgba(91,39,52,.3); pointer-events:none; transform:translate(-50%,-50%); animation:goalFly .75s cubic-bezier(.5,0,.75,.45) forwards; }
                @keyframes goalFly { 0% { opacity:1; transform:translate(-50%,-50%) scale(1); } 15% { opacity:1; transform:translate(-50%,-50%) translateY(-10px) scale(1.04); } 70% { opacity:1; } 100% { opacity:0; transform:translate(-50%,-50%) translate(var(--fly-x),var(--fly-y)) scale(.1); } }
                .bubble-spotlight-overlay { position:fixed; inset:0; z-index:0; background:rgba(36,20,26,.78); mask-image:linear-gradient(#000,#000),var(--hole); -webkit-mask-image:linear-gradient(#000,#000),var(--hole); mask-size:100% 100%,var(--hw) var(--hh); -webkit-mask-size:100% 100%,var(--hw) var(--hh); mask-position:0 0,var(--hx) var(--hy); -webkit-mask-position:0 0,var(--hx) var(--hy); mask-repeat:no-repeat; -webkit-mask-repeat:no-repeat; mask-composite:exclude; -webkit-mask-composite:xor; pointer-events:none; }
                .board-spot-dim { position:absolute; inset:0; z-index:5000; background:rgba(36,20,26,.78); pointer-events:none; }
                .quick-add-card { z-index:2; }

                @media (prefers-reduced-motion:reduce) { *, *::before, *::after { animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important; } }
            `}</style>
            <section className="relative mx-auto flex min-h-0 w-full max-w-[620px] overflow-visible flex-col gap-[6px] pb-[60px] lg:pb-0 lg:max-w-[1020px]">
                <header className="vision-header relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center sm:px-7 sm:py-4 lg:min-h-[62px] lg:px-4 lg:py-1">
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
                        {!isArchive && <AddButton onClick={() => void addCategory()} ariaLabel="Add category" className="vision-quick-add" />}
                    </div>
                </header>

                <div ref={layoutRef} className="vision-layout relative block min-h-0 flex-1">
                    <SharedSidebar open={sidebarOpen} close={() => setSidebarOpen(false)} onOpenMonthCalendar={openCalendar} onOpenMonthlyOverview={openOverviewFromSidebar} onOpenMoneyTracker={money.open} activePage="month" activePanel={money.isOpen ? 'money-tracker' : calendarOpen ? 'month-calendar' : null} />
                    <section
                        key={selectedMonthKey}
                        className="planner-frame"
                    >

                        {error && (
                            <p
                                className="absolute inset-x-2 top-2 z-50 rounded-xl bg-red-100/90 px-3 py-2 text-xs font-semibold text-red-900"
                                role="alert"
                            >
                                {error}
                            </p>
                        )}

                        <div className="mind-map-board" ref={setBoardEl} onPointerDown={(event) => { if (!(event.target as HTMLElement).closest('.mind-rnd')) setSelectedId(null); }}>
                            {spotlight && (quickAdd?.categoryId ?? openId) && <><style>{`.mind-rnd:has([data-bubble-id="${quickAdd?.categoryId ?? openId}"]){z-index:6000!important}`}</style><span aria-hidden="true" className="board-spot-dim" /></>}
                            {!isArchive && <p className="gesture-hint">Long-press a bubble to resize or rotate it</p>}
                            <Rnd
                                className={`mind-rnd ${selectedId === '__brain' ? 'is-selected' : ''}`}
                                dragHandleClassName="mind-drag-surface"
                                cancel=".brain-rotate-handle"
                                disableDragging={isArchive}
                                size={{ width: Math.round(brainBox.width), height: Math.round(brainBox.height) }}
                                position={{ x: Math.round(brainBox.x), y: Math.round(brainBox.y) }}
                                lockAspectRatio={BRAIN_ASPECT}
                                minWidth={Math.round(boardSize.w * 0.08)}
                                maxWidth={Math.round(boardSize.w * 1.4)}
                                enableResizing={selectedId === '__brain' ? { top: false, right: false, bottom: false, left: false, topLeft: true, topRight: true, bottomLeft: true, bottomRight: true } : false}
                                resizeHandleComponent={{ topLeft: <span className="rnd-dot" />, topRight: <span className="rnd-dot" />, bottomLeft: <span className="rnd-dot" />, bottomRight: <span className="rnd-dot" /> }}
                                resizeHandleClasses={{ topLeft: 'rnd-resize-handle', topRight: 'rnd-resize-handle', bottomLeft: 'rnd-resize-handle', bottomRight: 'rnd-resize-handle' }}
                                resizeHandleStyles={{ topLeft: { left: '3%', top: '3%', width: 36, height: 36 }, topRight: { right: '3%', top: '3%', width: 36, height: 36 }, bottomLeft: { left: '3%', bottom: '3%', width: 36, height: 36 }, bottomRight: { right: '3%', bottom: '3%', width: 36, height: 36 } }}
                                onDragStart={() => setDraggingBrain(true)}
                                onDragStop={(_event, data) => {
                                    setDraggingBrain(false);
                                    // a press without moving is not a change: nothing is saved
                                    if (Math.hypot(data.x - brainBox.x, data.y - brainBox.y) <= 4) return;
                                    commitBrainBox({ x: data.x, y: data.y, width: brainBox.width });
                                }}
                                onResizeStart={() => setDraggingBrain(true)}
                                onResizeStop={(_event, _direction, element, _delta, position) => {
                                    setDraggingBrain(false);
                                    commitBrainBox({ x: position.x, y: position.y, width: element.offsetWidth });
                                }}
                                style={{ zIndex: draggingBrain ? 55 : selectedId === '__brain' ? 4 : 3 }}
                            >
                                <div
                                    className={`mind-brain mind-drag-surface ${draggingBrain ? 'is-dragging' : ''}`}
                                    style={{ '--brain-rotation': `${brainLayout.rotation ?? 0}deg` } as CSSProperties}
                                    onPointerDown={() => { if (!isArchive) setSelectedId('__brain'); }}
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
                                        className={`mind-rnd ${selectedId === category.id ? 'is-selected' : ''}`}
                                        dragHandleClassName="mind-drag-surface"
                                        cancel="[data-category-action], [contenteditable], input, .bubble-rotate-handle"
                                        size={{ width: Math.round(box.width), height: Math.round(box.height) }}
                                        position={{ x: Math.round(box.x), y: Math.round(box.y) }}
                                        lockAspectRatio={BUBBLE_ASPECT}
                                        minWidth={Math.round(boardUnit * 0.12)}
                                        maxWidth={Math.round(Math.min(boardSize.w, boardSize.h * BUBBLE_ASPECT))}
                                        disableDragging={isArchive || openId !== null}
                                        enableResizing={selectedId === category.id && openId === null ? { top: false, right: false, bottom: false, left: false, topLeft: true, topRight: true, bottomLeft: true, bottomRight: true } : false}
                                        resizeHandleComponent={{ topLeft: <span className="rnd-dot" />, topRight: <span className="rnd-dot" />, bottomLeft: <span className="rnd-dot" />, bottomRight: <span className="rnd-dot" /> }}
                                        resizeHandleClasses={{ topLeft: 'rnd-resize-handle', topRight: 'rnd-resize-handle', bottomLeft: 'rnd-resize-handle', bottomRight: 'rnd-resize-handle' }}
                                        resizeHandleStyles={{ topLeft: { left: '9%', top: '7%', width: 36, height: 36 }, topRight: { right: '9%', top: '7%', width: 36, height: 36 }, bottomLeft: { left: '9%', bottom: '7%', width: 36, height: 36 }, bottomRight: { right: '9%', bottom: '7%', width: 36, height: 36 } }}
                                        onDragStart={() => bubbleDragStart(category.id, box)}
                                        onDragStop={(_event, data) => bubbleDragStop(category.id, categoryIndex, { x: data.x, y: data.y }, box.width)}
                                        onResizeStart={() => setDraggingId(category.id)}
                                        onResizeStop={(_event, _direction, element, _delta, position) => {
                                            setDraggingId(null);
                                            commitBubbleBox(category.id, categoryIndex, { x: position.x, y: position.y, width: element.offsetWidth });
                                        }}
                                        style={{ zIndex: draggingId === category.id ? 60 : selectedId === category.id ? 20 : 10 }}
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
                                            className={`mind-bubble mind-drag-surface ${receivingId === category.id ? 'is-receiving' : ''} ${category.goals.length > 0 && category.goals.every((goal) => goal.done) ? 'is-complete' : ''} ${draggingId === category.id ? 'is-dragging' : ''}`}
                                            onClick={isArchive ? () => openGoalPanel(category.id) : undefined}
                                            onPointerDown={(event) => bubblePointerDown(event, category.id)}
                                            onPointerMove={bubblePointerMove}
                                            onPointerUp={cancelLongPress}
                                            onPointerCancel={cancelLongPress}
                                            onContextMenu={(event) => event.preventDefault()}
                                            style={{
                                                '--bubble-image-transform': bubbleTailTransform(category.id, categoryIndex),
                                                '--b': '100cqw',
                                                '--bubble-fx': BUBBLE_COLORS[BUBBLE_COLOR_ORDER[categoryIndex % BUBBLE_COLOR_ORDER.length]],
                                                '--bubble-color': BUBBLE_TINTS[BUBBLE_COLOR_ORDER[categoryIndex % BUBBLE_COLOR_ORDER.length]],
                                            } as CSSProperties}
                                        >
                                            <img src={SPEECH_BUBBLES[bubbleSkinIndex(category.id)].src} alt="" className="mind-bubble-image" aria-hidden="true" draggable={false} />
                                            <button type="button" data-category-action className="bubble-rotate-handle" title="Rotate" aria-label={`Rotate ${category.name}`} onPointerDown={(event) => startBubbleRotate(event, category.id, categoryIndex)} onPointerMove={rotateBubble} onPointerUp={finishBubbleRotate} onPointerCancel={finishBubbleRotate} />
                                            <div
                                                aria-expanded={isOpen}
                                                className="bubble-face"
                                            >
                                                <span
                                                    id={`bubble-name-${category.id}`}
                                                    dir="auto"
                                                    contentEditable={!isArchive}
                                                    suppressContentEditableWarning
                                                    onClick={(event) => { if (!isArchive) event.stopPropagation(); }}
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
                                                    className="bubble-name outline-none focus:rounded focus:ring-2 focus:ring-[#c9989e]/50"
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
                                                {!isArchive && (
                                                    <div className="bubble-actions" data-category-action>
                                                        <button type="button" title="Add goal" aria-label={`Add goal to ${category.name}`} onClick={(event) => { event.stopPropagation(); openQuickAdd(category.id); }}><Plus className="size-4" /></button>
                                                        <button type="button" title="Rename" aria-label={`Rename ${category.name}`} onClick={(event) => { event.stopPropagation(); startCategoryRename(category.id); }}><EditIcon /></button>
                                                        <button type="button" title="Delete" aria-label={`Delete ${category.name}`} className="bubble-action-delete" onClick={(event) => { event.stopPropagation(); confirmRemoveCategory(category); }}><TrashIcon /></button>
                                                    </div>
                                                )}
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

            <section className="continue-section fixed bottom-[calc(clamp(.45rem,1vh,.8rem)+clamp(.55rem,1.2vh,.9rem)+env(safe-area-inset-bottom))] left-1/2 z-[65] flex -translate-x-1/2 justify-center lg:left-[calc(268px+(100vw-268px)/2)]" style={continueLeft !== null ? { left: continueLeft } : undefined}>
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
                                                disabled={isArchive}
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
                                            {!isArchive && <button type="button" title="Edit goal" aria-label={`Edit ${goal.text}`} onClick={() => startGoalEdit(openCategory.id, goal)} className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#906e6b] transition hover:bg-white hover:text-[#633844] focus:outline-none focus:ring-2 focus:ring-[#c9989e]"><EditIcon /></button>}
                                            {!isArchive && <button type="button" title="Delete goal" aria-label={`Delete ${goal.text}`} onClick={() => setGoalPendingDelete({ categoryId: openCategory.id, goalId: goal.id, text: goal.text })} className="flex size-10 shrink-0 items-center justify-center rounded-full text-[#ad7777] transition hover:bg-[#f8e4e3] hover:text-[#8d4448] focus:outline-none focus:ring-2 focus:ring-[#c9989e]"><TrashIcon /></button>}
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