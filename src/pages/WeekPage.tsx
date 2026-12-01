import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronLeft, ChevronRight, Menu, Pencil, Plus, Search, Target, Trash2, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { setJournalYear, useJournalYear } from '../lib/journalYear';
import { canEditDate, VIEW_ONLY_MESSAGE } from '../lib/journalEdit';
import { WeeklyMoneySummary } from '../components/WeeklyMoneySummary';
import { SharedSidebar } from '../components/SharedSidebar';
import { AddButton } from '../components/AddButton';
import { ContinueButton } from '../components/ContinueButton';
import paperBackground from './week-background.png';
import duckSticker from './week-duck.png';
import focusSticker from './week-focus.png';
import modalBackground from './week-modal-bg.jpg';
import cardArt from './week-card.png';

type ScheduleType = 'daily' | 'times_per_week' | 'specific_days' | 'one_time';
type Goal = { id: string; text: string; done: boolean; usedWeeks: number; alreadyThisWeek: boolean; isHabit: boolean; habitDays: number[]; habitSchedule: string | null; habitTimes: number | null };
type Category = { id: string; name: string; color: string; bubble: string; strong: string; goals: Goal[] };
type Appointment = { id: string; title: string; date: string; time: string | null };
type Selection = { id: string; goalId: string; categoryName: string; title: string; scheduleType: ScheduleType; timesPerWeek: number | null; weekdays: number[] };
type Task = { id: string; selectionId: string; done: boolean; taskDate: string };

// ONLY CHANGE THIS NAME to change the week title font: write it exactly as on Google Fonts (e.g. 'Lobster Two'). It loads by itself.
// (same as the month title on the categories page: Chewy, #a8667f)
const WEEK_TITLE_FONT_NAME = 'Chewy';
const WEEK_TITLE_COLOR = '#a8667f'; // same as PAGE_HEADING_COLOR on the categories page
const WEEK_HEADING_COLOR = '#c96f91'; // same as HOME_HEADING_COLOR (the bubble names) on the categories page
// ONLY CHANGE THIS NAME to change the font of the section headings (Weekly progress, Dates, This week's focus, Money...)
const WEEK_HEADING_FONT_NAME = 'Chewy';
const WEEK_HEADING_FONT = `'${WEEK_HEADING_FONT_NAME}', 'Segoe Script', cursive`;
const WEEK_HEADING_FONT_URL = `https://fonts.googleapis.com/css2?family=${WEEK_HEADING_FONT_NAME.trim().replace(/\s+/g, '+')}&display=swap`;
const WEEK_TITLE_FONT = `'${WEEK_TITLE_FONT_NAME}', 'Baloo Bhaijaan 2', 'Segoe Script', cursive`;
const WEEK_TITLE_FONT_URL = `https://fonts.googleapis.com/css2?family=${WEEK_TITLE_FONT_NAME.trim().replace(/\s+/g, '+')}&display=swap`;
const zoomFor = (width: number) => Math.min(1.3, Math.max(1, 0.8 + width / 2000));
// same colour order as the month-page bubbles (by category position), as soft pastel tones for the goal cards
const BUBBLE_ORDER = ['blue', 'orange', 'pink', 'lilac', 'orange', 'blue'] as const;
const BUBBLE_PASTEL: Record<string, string> = { blue: '#c9e0f6', orange: '#fbd9bb', pink: '#f8c9da', lilac: '#dccdf2' };
const BUBBLE_STRONG: Record<string, string> = { blue: '#4a82bd', orange: '#d4812e', pink: '#d1578a', lilac: '#8461c2' };
const bubbleStrong = (position: number) => BUBBLE_STRONG[BUBBLE_ORDER[((position % 6) + 6) % 6]];
const bubblePastel = (position: number) => BUBBLE_PASTEL[BUBBLE_ORDER[((position % 6) + 6) % 6]];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (date: Date, amount: number) => { const result = new Date(date); result.setDate(result.getDate() + amount); return result; };
const parseDate = (value: string | null) => { const parsed = value ? new Date(`${value}T12:00:00`) : new Date(); return Number.isNaN(parsed.getTime()) ? new Date() : parsed; };
const startOfWeek = (date: Date) => { const result = new Date(date); result.setHours(0, 0, 0, 0); result.setDate(result.getDate() - result.getDay()); return result; };

export function WeekPage() {
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const { year, currentYear } = useJournalYear();
    // no date in the link: today for the current year, or 1 Jan (the first week) for an older chosen year
    const requestedDate = useMemo(() => {
        const anchor = year === currentYear ? new Date() : new Date(year, 0, 1, 12);
        const value = params.get('date');
        if (!value) return anchor;
        const parsed = parseDate(value);
        return parsed.getFullYear() === year ? parsed : anchor;
    }, [params, year, currentYear]);
    const planningRequired = params.get('planning') === 'required';
    const returnTo = params.get('return') || `/day?date=${dateKey(requestedDate)}`;
    const [offset, setOffset] = useState(0);
    const [resolvedStart, setResolvedStart] = useState<Date | null>(null);
    const [resolvedEnd, setResolvedEnd] = useState<Date | null>(null);
    const [isPlanned, setIsPlanned] = useState(false);
    const [userId, setUserId] = useState('');
    const [planId, setPlanId] = useState('');
    // where the user's own weeks start, so that only planning (never browsing) creates a week
    const weekStatus = useRef({ hasStart: true, beforeStart: false });
    const [monthPlanId, setMonthPlanId] = useState('');
    const [categories, setCategories] = useState<Category[]>([]);
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [selections, setSelections] = useState<Selection[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [newGoalOpen, setNewGoalOpen] = useState(false);
    const [editingGoal, setEditingGoal] = useState<{ goal: Goal; category: Category } | null>(null);
    const [scheduleType, setScheduleType] = useState<ScheduleType>('daily');
    const [times, setTimes] = useState(3);
    const [weekdays, setWeekdays] = useState<number[]>([]);
    const [oneTimeIndex, setOneTimeIndex] = useState(0);
    const [newTitle, setNewTitle] = useState('');
    const [newCategoryId, setNewCategoryId] = useState('');
    const [search, setSearch] = useState('');
    const [addedCount, setAddedCount] = useState(0);
    const [saving, setSaving] = useState(false);
    const [editingSelection, setEditingSelection] = useState<Selection | null>(null);
    const [pendingDelete, setPendingDelete] = useState<Selection | null>(null);
    const [deckActive, setDeckActive] = useState(() => { try { return window.sessionStorage.getItem('wk-deck-active') ?? ''; } catch { return ''; } });
    useEffect(() => { try { window.sessionStorage.setItem('wk-deck-active', deckActive); } catch { /* storage unavailable */ } }, [deckActive]);
    const swipeDeckX = useRef<number | null>(null);
    const lastDeckIndex = useRef(0);
    const pickerScroll = useRef(0);
    const [deckReady, setDeckReady] = useState(false);
    const [expandedTaskLists, setExpandedTaskLists] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const baseStart = useMemo(() => resolvedStart ?? startOfWeek(requestedDate), [requestedDate, resolvedStart]);
    const weekStart = useMemo(() => addDays(baseStart, offset * 7), [baseStart, offset]);
    const weekEnd = useMemo(() => offset === 0 && resolvedEnd ? resolvedEnd : addDays(weekStart, 6), [offset, resolvedEnd, weekStart]);
    const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)), [weekStart]);
    // a past year is view only (except December during 1-7 January); a week counts by its last day
    const weekEditable = canEditDate(dateKey(weekEnd));
    const monthKey = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-01`;

    const load = useCallback(async () => {
        setLoading(true); setError('');
        const { data: auth } = await supabase.auth.getUser();
        if (!auth.user) { setError('Please sign in again.'); setLoading(false); return; }
        const uid = auth.user.id; setUserId(uid);
        const target = offset === 0 ? dateKey(requestedDate) : dateKey(weekStart);
        const { data: cycleRows, error: planError } = await supabase.rpc('peek_week_cycle', { target_date: target, client_today: dateKey(new Date()) });
        const cycle = Array.isArray(cycleRows) ? cycleRows[0] : cycleRows;
        if (planError || !cycle) { setError(planError?.message ?? 'Could not open the week.'); setLoading(false); return; }
        const start = cycle.week_start as string; const end = cycle.week_end as string;
        if (offset === 0) { setResolvedStart(parseDate(start)); setResolvedEnd(parseDate(end)); }
        setIsPlanned(Boolean(cycle.is_planned));
        weekStatus.current = { hasStart: Boolean(cycle.has_start), beforeStart: Boolean(cycle.before_start) };
        const plan = { id: (cycle.weekly_plan_id ?? '') as string };
        setPlanId(plan.id);
        const { data: month } = await supabase.from('monthly_plans').select('id').eq('user_id', uid).eq('plan_month', monthKey).maybeSingle();
        setMonthPlanId(month?.id ?? '');

        let nextCategories: Category[] = [];
        if (month) {
            const { data: categoryRows } = await supabase.from('monthly_categories').select('id,name,accent_color,position').eq('monthly_plan_id', month.id).order('position');
            const ids = (categoryRows ?? []).map((row) => row.id);
            type GoalRow = { id: string; category_id: string; goal_text: string; is_done: boolean; item_type?: string | null; habit_weekdays?: number[] | null; habit_schedule_type?: string | null; habit_times_per_week?: number | null };
            let goalRows: GoalRow[] = [];
            if (ids.length) {
                // the month page saves a habit's own schedule (daily / some days / N times a week); read all of it when the columns exist
                const full = await supabase.from('monthly_goals').select('id,category_id,goal_text,is_done,item_type,habit_weekdays,habit_schedule_type,habit_times_per_week').in('category_id', ids).order('position');
                if (!full.error) goalRows = (full.data ?? []) as unknown as GoalRow[];
                else {
                    const withDays = await supabase.from('monthly_goals').select('id,category_id,goal_text,is_done,item_type,habit_weekdays').in('category_id', ids).order('position');
                    if (!withDays.error) goalRows = (withDays.data ?? []) as unknown as GoalRow[];
                    else {
                        // the habit columns are not in the database yet: plain goals still work
                        const plain = await supabase.from('monthly_goals').select('id,category_id,goal_text,is_done').in('category_id', ids).order('position');
                        goalRows = (plain.data ?? []) as unknown as GoalRow[];
                    }
                }
            }
            const goalIds = goalRows.map((goal) => goal.id);
            const { data: usage } = goalIds.length ? await supabase.from('weekly_goal_selections').select('monthly_goal_id,weekly_plan_id').eq('user_id', uid).in('monthly_goal_id', goalIds) : { data: [] };
            nextCategories = (categoryRows ?? []).map((category, categoryIndex) => ({ id: category.id, name: category.name, color: category.accent_color, bubble: bubblePastel(typeof category.position === 'number' ? category.position : categoryIndex), strong: bubbleStrong(typeof category.position === 'number' ? category.position : categoryIndex), goals: goalRows.filter((goal) => goal.category_id === category.id).map((goal) => { const rows = (usage ?? []).filter((item) => item.monthly_goal_id === goal.id); return { id: goal.id, text: goal.goal_text, done: goal.is_done, usedWeeks: new Set(rows.map((item) => item.weekly_plan_id)).size, alreadyThisWeek: rows.some((item) => item.weekly_plan_id === plan.id), isHabit: goal.item_type === 'habit', habitDays: goal.habit_weekdays ?? [], habitSchedule: goal.habit_schedule_type ?? null, habitTimes: goal.habit_times_per_week ?? null }; }) }));
        }

        const [datesResult, selectionsResult, tasksResult] = await Promise.all([
            supabase.from('calendar_appointments').select('id,title,appointment_date,appointment_time').eq('user_id', uid).gte('appointment_date', start).lte('appointment_date', end).order('appointment_date'),
            plan.id ? supabase.from('weekly_goal_selections').select('id,monthly_goal_id,category_name_snapshot,title_snapshot,schedule_type,times_per_week,weekdays').eq('weekly_plan_id', plan.id).order('created_at') : Promise.resolve({ data: [], error: null }),
            plan.id ? supabase.from('weekly_tasks').select('id,goal_selection_id,is_done,task_date').eq('weekly_plan_id', plan.id).not('goal_selection_id', 'is', null) : Promise.resolve({ data: [], error: null }),
        ]);
        const firstError = datesResult.error ?? selectionsResult.error ?? tasksResult.error;
        if (firstError) setError(firstError.message);
        setCategories(nextCategories);
        setNewCategoryId((current) => nextCategories.some((category) => category.id === current) ? current : (nextCategories[0]?.id ?? ''));
        setAppointments((datesResult.data ?? []).map((item) => ({ id: item.id, title: item.title, date: item.appointment_date, time: item.appointment_time })));
        setSelections((selectionsResult.data ?? []).map((item) => ({ id: item.id, goalId: item.monthly_goal_id, categoryName: item.category_name_snapshot, title: item.title_snapshot, scheduleType: item.schedule_type as ScheduleType, timesPerWeek: item.times_per_week, weekdays: item.weekdays ?? [] })));
        setTasks((tasksResult.data ?? []).map((item) => ({ id: item.id, selectionId: item.goal_selection_id, done: item.is_done, taskDate: item.task_date })));
        setLoading(false);
    }, [monthKey, offset, requestedDate]);

    useEffect(() => { void load(); }, [load]);
    // changing the chosen year drops the week that was open
    useEffect(() => { setResolvedStart(null); setResolvedEnd(null); setOffset(0); }, [year]);
    useEffect(() => {
        if (!pickerOpen) { pickerScroll.current = 0; return; }
        if (editingGoal) return;
        const frame = window.requestAnimationFrame(() => { const box = document.querySelector('.wk-modal'); if (box) box.scrollTop = pickerScroll.current; });
        return () => window.cancelAnimationFrame(frame);
    }, [pickerOpen, editingGoal]);
    useEffect(() => { if (loading) return; const timer = window.setTimeout(() => setDeckReady(true), 1000); return () => window.clearTimeout(timer); }, [loading]);

    function resetSchedule() { setScheduleType('daily'); setTimes(3); setWeekdays([]); setOneTimeIndex(0); }
    // a habit is asked every time it is picked: every day of this week, or only some days (its own days are pre-selected)
    function startScheduleFor(goal: Goal) {
        resetSchedule();
        if (goal.isHabit && goal.habitSchedule === 'times_per_week' && goal.habitTimes) { setScheduleType('times_per_week'); setTimes(goal.habitTimes); }
        else if (goal.isHabit && goal.habitDays.length > 0 && goal.habitDays.length < 7) { setScheduleType('specific_days'); setWeekdays(goal.habitDays); }
    }
    const habitGoalIds = useMemo(() => new Set(categories.flatMap((category) => category.goals.filter((goal) => goal.isHabit).map((goal) => goal.id))), [categories]);
    function datesForSchedule() {
        if (scheduleType === 'daily') return weekDays;
        if (scheduleType === 'specific_days') return weekDays.filter((day) => weekdays.includes(day.getDay()));
        if (scheduleType === 'one_time') return [weekDays[oneTimeIndex]];
        const indexes = Array.from({ length: times }, (_, index) => Math.round(index * 6 / Math.max(times - 1, 1)));
        return [...new Set(indexes)].map((index) => weekDays[index]);
    }

    // creates the week only when the user really adds something to it
    async function ensurePlan(): Promise<string | null> {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return null; }
        if (planId) return planId;
        if (weekStatus.current.beforeStart) { setError('This week is before your first week, so it is view only.'); return null; }
        // the very first week starts today
        const targets = weekStatus.current.hasStart ? [dateKey(weekStart)] : [dateKey(new Date()), dateKey(weekStart)];
        let id = '';
        for (const target of targets) {
            const { data, error: createError } = await supabase.rpc('ensure_week_cycle', { target_date: target });
            const cycle = Array.isArray(data) ? data[0] : data;
            if (createError || !cycle) { setError(createError?.message ?? 'Could not open the week.'); return null; }
            id = cycle.weekly_plan_id as string;
        }
        weekStatus.current = { hasStart: true, beforeStart: false };
        setPlanId(id);
        return id;
    }

    async function addExistingGoal() {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return; }
        if (!editingGoal) return;
        const dates = datesForSchedule();
        if (!dates.length) { setError('Choose at least one day.'); return; }
        setSaving(true); setError('');
        const weekId = await ensurePlan();
        if (!weekId) { setSaving(false); return; }
        const { error: rpcError } = await supabase.rpc('add_monthly_goal_to_week', { target_weekly_plan: weekId, target_monthly_goal: editingGoal.goal.id, target_dates: dates.map(dateKey), target_schedule: scheduleType, target_times: scheduleType === 'times_per_week' ? times : null, target_weekdays: scheduleType === 'specific_days' ? weekdays : [] });
        setSaving(false);
        if (rpcError) { setError(rpcError.message); return; }
        setAddedCount((count) => count + 1); setEditingGoal(null); resetSchedule(); await load();
    }

    async function createAndAddGoal() {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return; }
        const dates = datesForSchedule();
        if (!newTitle.trim() || !newCategoryId || !monthPlanId || !dates.length) { setError('Complete the goal, category, and schedule.'); return; }
        setSaving(true); setError('');
        const weekId = await ensurePlan();
        if (!weekId) { setSaving(false); return; }
        const { error: rpcError } = await supabase.rpc('create_monthly_goal_and_add_to_week', { target_monthly_plan: monthPlanId, target_category: newCategoryId, target_weekly_plan: weekId, goal_title: newTitle.trim(), target_dates: dates.map(dateKey), target_schedule: scheduleType, target_times: scheduleType === 'times_per_week' ? times : null, target_weekdays: scheduleType === 'specific_days' ? weekdays : [] });
        setSaving(false);
        if (rpcError) { setError(rpcError.message); return; }
        setNewTitle(''); setNewGoalOpen(false); resetSchedule(); await load();
    }

    async function confirmRemoveSelection() {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return; }
        if (!pendingDelete) return;
        const { error: deleteError } = await supabase.from('weekly_goal_selections').delete().eq('id', pendingDelete.id);
        if (deleteError) setError(deleteError.message);
        else { setPendingDelete(null); await load(); }
    }

    function beginEditSelection(item: Selection) {
        setEditingSelection(item);
        setScheduleType(item.scheduleType);
        setTimes(item.timesPerWeek ?? 3);
        setWeekdays(item.weekdays ?? []);
        const itemTasks = tasks.filter((task) => task.selectionId === item.id);
        const ownDay = itemTasks.length === 1 ? weekDays.findIndex((day) => dateKey(day) === itemTasks[0].taskDate) : -1;
        setOneTimeIndex(Math.max(0, ownDay));
    }

    async function saveSelectionSchedule() {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return; }
        if (!editingSelection) return;
        const dates = datesForSchedule();
        if (!dates.length) { setError('Choose at least one day.'); return; }
        setSaving(true); setError('');
        const { error: updateError } = await supabase.rpc('update_week_goal_schedule', {
            target_selection: editingSelection.id,
            target_dates: dates.map(dateKey),
            target_schedule: scheduleType,
            target_times: scheduleType === 'times_per_week' ? times : null,
            target_weekdays: scheduleType === 'specific_days' ? weekdays : [],
        });
        setSaving(false);
        if (updateError) { setError(updateError.message); return; }
        setEditingSelection(null); resetSchedule(); await load();
    }

    function scheduleLabel(item: Selection) {
        if (item.scheduleType === 'daily') return 'Every day';
        if (item.scheduleType === 'times_per_week') return `${item.timesPerWeek ?? 0} times this week`;
        if (item.scheduleType === 'specific_days') return item.weekdays.length ? item.weekdays.map((day) => DAYS[day].slice(0, 3)).join(' · ') : 'Specific days';
        const itemTasks = tasks.filter((task) => task.selectionId === item.id);
        return itemTasks.length === 1 ? 'One time this week' : 'One time';
    }
    function toggleTaskList(selectionId: string) {
        setExpandedTaskLists((current) => current.includes(selectionId) ? current.filter((id) => id !== selectionId) : [...current, selectionId]);
    }
    async function toggleWeeklyTask(task: Task) {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return; }
        const nextDone = !task.done;
        setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: nextDone } : item));
        const { error: taskError } = await supabase.from('weekly_tasks').update({ is_done: nextDone }).eq('id', task.id);
        if (taskError) {
            setTasks((current) => current.map((item) => item.id === task.id ? { ...item, done: task.done } : item));
            setError(taskError.message);
        }
    }
    async function finishWeekPlanning(): Promise<boolean> {
        if (!weekEditable) { setError(VIEW_ONLY_MESSAGE); return false; }
        if (selections.length === 0) { setError('Choose at least one goal before finishing this week plan.'); return false; }
        if (!planId) return false;
        setSaving(true); setError('');
        const { error: finishError } = await supabase.rpc('finish_week_planning', { target_weekly_plan_id: planId });
        setSaving(false);
        if (finishError) { setError(finishError.message); return false; }
        setIsPlanned(true);
        return true;
    }
    const visibleCategories = categories.map((category) => ({ ...category, goals: category.goals.filter((goal) => goal.text.toLowerCase().includes(search.toLowerCase())) })).filter((category) => category.goals.length);
    const total = tasks.length; const completed = tasks.filter((task) => task.done).length; const progress = total ? Math.round(completed * 100 / total) : 0;
    // the progress bar and number fill up with a smooth animation (from 0 each time a week opens)
    const [burstKey, setBurstKey] = useState(0);
    const celebratedWeeks = useRef<Set<string>>(new Set());
    useEffect(() => {
        if (loading || total === 0 || progress < 100) return;
        const key = `${planId}`;
        if (celebratedWeeks.current.has(key)) return;
        celebratedWeeks.current.add(key);
        const timer = window.setTimeout(() => { setBurstKey((current) => current + 1); window.setTimeout(() => setBurstKey(0), 1800); }, 1300);
        return () => window.clearTimeout(timer);
    }, [loading, progress, total, planId]);
    const [shownProgress, setShownProgress] = useState(0);
    const shownRef = useRef(0);
    useEffect(() => {
        if (loading) { shownRef.current = 0; setShownProgress(0); return; }
        const from = shownRef.current; const to = progress; const startTime = performance.now(); const duration = 1300;
        let frame = 0;
        const tick = (now: number) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const value = from + (to - from) * eased;
            shownRef.current = value; setShownProgress(value);
            if (t < 1) frame = window.requestAnimationFrame(tick);
        };
        frame = window.requestAnimationFrame(tick);
        return () => window.cancelAnimationFrame(frame);
    }, [loading, progress]);
    const bubbleByName = useMemo(() => new Map(categories.map((category) => [category.name, category.bubble])), [categories]);

    // ---- page shell: same frame, fonts, arrows and swipe as the month page ----
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [sidebarInset, setSidebarInset] = useState(0);
    const swipeStartX = useRef<number | null>(null);
    // the title shrinks by itself until it fits between the two arrows, on any screen size
    const titleGroupRef = useRef<HTMLDivElement>(null);
    const titleRef = useRef<HTMLHeadingElement>(null);
    // the content grows with the frame: bigger screen = bigger text and rows (the buttons never move)
    const scrollRef = useRef<HTMLDivElement>(null);
    const [zoom, setZoom] = useState(1);
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return;
        const update = () => setZoom(zoomFor(element.clientWidth));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        const id = 'allura-roboto-fonts';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id; link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Allura&display=swap';
        document.head.appendChild(link);
    }, []);
    // the week title font (the link is always updated, so changing the font never keeps an old one)
    useEffect(() => {
        const id = 'week-title-font';
        const href = WEEK_TITLE_FONT_URL;
        let link = document.getElementById(id) as HTMLLinkElement | null;
        if (!link) { link = document.createElement('link'); link.id = id; link.rel = 'stylesheet'; document.head.appendChild(link); }
        if (link.href !== href) link.href = href;
    }, []);
    useEffect(() => {
        const update = () => {
            if (window.innerWidth >= 1024) {
                const sidebar = document.querySelector('.vision-sidebar') as HTMLElement | null;
                const rect = sidebar?.getBoundingClientRect();
                const docked = rect && rect.width > 0 && rect.left <= 1;
                setSidebarInset(docked ? Math.round(rect.right) : 268);
            } else setSidebarInset(0);
        };
        update();
        const frame = window.requestAnimationFrame(update);
        window.addEventListener('resize', update); window.addEventListener('orientationchange', update);
        return () => { window.cancelAnimationFrame(frame); window.removeEventListener('resize', update); window.removeEventListener('orientationchange', update); };
    }, []);

    // the title size now comes from the .month-title-text CSS (same as the month page), so no auto-fit is needed

    // browsing stops at the edges of the chosen year
    const canGoPrev = dateKey(addDays(weekStart, -1)) >= dateKey(new Date(year, 0, 1));
    const canGoNext = dateKey(addDays(weekEnd, 1)) <= dateKey(new Date(year, 11, 31));
    function moveWeek(direction: -1 | 1) {
        if (direction === -1 ? !canGoPrev : !canGoNext) return;
        const target = addDays(weekStart, direction * 7);
        setResolvedStart(null); setResolvedEnd(null); setOffset(0); setParams({ date: dateKey(target) });
    }
    function backToThisWeek() { setJournalYear(currentYear); setResolvedStart(null); setResolvedEnd(null); setOffset(0); setParams({ date: dateKey(new Date()) }); }
    const todayKey = dateKey(new Date());
    const showingToday = todayKey >= dateKey(weekStart) && todayKey <= dateKey(weekEnd);
    const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
    const monthName = (date: Date) => date.toLocaleDateString('en', { month: 'short' });
    // same Allura script as the month title, numbers included
    const rangeLabel = <>
        {monthName(weekStart)} {weekStart.getDate()}
        <span style={{ margin: '0 .25em' }}>–</span>
        {!sameMonth && <>{monthName(weekEnd)} </>}{weekEnd.getDate()}
    </>;

    const visibleSelections = selections;

    async function onBottomButton() {
        if (isPlanned || !weekEditable) { navigate(returnTo); return; }
        if (await finishWeekPlanning()) navigate(returnTo, { replace: true });
    }

    return <main
        className="month-shell relative grid h-dvh w-full max-w-full max-h-dvh min-h-0 grid-rows-[minmax(0,1fr)] gap-[6px] overflow-hidden px-4 py-2 text-[#493038] sm:px-6 lg:pb-[80px]"
        style={{ ['--wk-heading-font' as string]: WEEK_HEADING_FONT, ...(sidebarInset ? { paddingLeft: sidebarInset + 32 } : {}), fontFamily: "'Roboto', system-ui, sans-serif", backgroundColor: '#f8e8eb', backgroundImage: `url(${paperBackground})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundAttachment: 'fixed' }}
    >
        <style>{`
            @import url('${WEEK_TITLE_FONT_URL}');
            @import url('${WEEK_HEADING_FONT_URL}');
            html,body,#root{overflow-x:hidden!important;max-width:100%}
            @keyframes weekPageTurn { 0% { opacity: 0; transform: perspective(1100px) rotateY(-13deg) translateX(44px) scale(.97); filter: blur(3px); } 58% { opacity: 1; transform: perspective(1100px) rotateY(2deg) translateX(-4px) scale(1.005); filter: blur(0); } 100% { opacity: 1; transform: none; filter: none; } }
            .month-shell{isolation:isolate}
            .planner-frame{position:relative;width:100%;height:100%;min-height:0;border-radius:32px;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.2);overflow:hidden}
            .vision-header{gap:8px}
            @media (max-width:639px){.month-shell{padding:6px 8px}.vision-header{padding:2px 4px}}
            .month-title-group{height:44px;position:relative;left:-21px}
            .month-title-group > button{align-self:center}
            .month-title-text{font-size:calc(1.25rem - 5px);line-height:1;top:.3em}
            @media (min-width:640px){.month-title-text{font-size:calc(1.6rem - 5px)}}
            .wk-scroll{scrollbar-width:thin;scrollbar-color:rgba(116,70,83,.35) transparent;overflow-x:hidden;max-width:100%}.wk-scroll :is(p,h1,h2,h3,h4,li,label,span){overflow-wrap:anywhere}
            .wk-scroll::-webkit-scrollbar{width:6px}.wk-scroll::-webkit-scrollbar-thumb{background:rgba(116,70,83,.3);border-radius:99px}
            .wk-h{display:inline-block;font-family:var(--wk-heading-font);font-weight:400;letter-spacing:.04em;line-height:1.2;margin:0;padding:0 .08em .06em;color:${WEEK_HEADING_COLOR}}
            .wk-pill{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(231,144,174,.6);background:linear-gradient(90deg,#fffafa,#fce8ef,#fffafa);color:#8f4f69;font-size:12px;font-weight:600;box-shadow:0 6px 16px rgba(201,111,145,.18);transition:transform .2s,box-shadow .2s;cursor:pointer}
            .wk-cta{height:40px;padding:0 18px;font-size:13px;border:0;color:#fff;background:linear-gradient(135deg,#ec93b0,#c96f91);box-shadow:0 10px 22px rgba(201,111,145,.38)}
            .wk-cta:hover{box-shadow:0 14px 28px rgba(201,111,145,.5)}
            @keyframes wkBob { 0%,100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-4px) rotate(2deg); } }
            .wk-bob{animation:wkBob 3.4s ease-in-out infinite}
            @keyframes wkAddHint { 0%,100% { transform: scale(1); box-shadow: 0 4px 12px rgba(120,60,80,.22), 0 0 0 0 rgba(201,111,145,.5); } 50% { transform: scale(1.07); box-shadow: 0 6px 16px rgba(120,60,80,.28), 0 0 0 9px rgba(201,111,145,0); } }
            .wk-add-hint{animation:wkAddHint 1.9s ease-in-out infinite}
            .wk-pill:hover{transform:translateY(-1px);box-shadow:0 10px 22px rgba(214,120,155,.3)}
            .wk-line{border-bottom:1px solid rgba(201,163,173,.45)}
            .wk-modal input:focus,.wk-modal select:focus{outline:2px solid rgba(185,129,141,.55);outline-offset:1px}
            @keyframes wkRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
            @keyframes wkPop { 0% { transform: scale(.4); opacity: 0; } 60% { transform: scale(1.25); } 100% { transform: scale(1); opacity: 1; } }
            @keyframes wkSpark { 0% { opacity: 1; transform: translate(0,0) scale(.5); } 100% { opacity: 0; transform: translate(var(--dx),var(--dy)) scale(1.3); } }
            .wk-rise{animation:wkRise .65s cubic-bezier(.22,.8,.25,1) both}
            .wk-pop{animation:wkPop .45s cubic-bezier(.22,1.2,.4,1) both}
            .wk-spark{position:absolute;animation:wkSpark 1.5s ease-out both;color:#c96f91;font-size:14px;line-height:1;pointer-events:none}
            @keyframes wkStamp { 0% { opacity: 0; transform: rotate(-8deg) scale(2.2); } 55% { opacity: 1; transform: rotate(-8deg) scale(.9); } 75% { transform: rotate(-8deg) scale(1.06); } 100% { opacity: .92; transform: rotate(-8deg) scale(1); } }
            .wk-stamp{animation:wkStamp .7s cubic-bezier(.22,.9,.3,1) both;transform-origin:center;mix-blend-mode:multiply}
            @media(prefers-reduced-motion:reduce){.month-page-turn,.wk-rise,.wk-pop,.wk-spark,.wk-stamp,.wk-bob,.wk-add-hint{animation:none!important}}
        `}</style>
        <section className="relative mx-auto flex min-h-0 w-full max-w-[620px] flex-col gap-[6px] overflow-visible pb-[72px] lg:max-w-[1020px] lg:pb-0">
            <header className="vision-header relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center sm:px-7 sm:py-4 lg:min-h-[62px] lg:px-4 lg:py-1">
                <div className="flex items-center"><button type="button" onClick={() => setSidebarOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-[#f5c4d5] bg-[#fffafa] text-[#c96f91] shadow-sm lg:hidden" aria-label="Open sidebar"><Menu className="size-5" /></button></div>
                <div
                    ref={titleGroupRef}
                    className="month-title-group flex items-center justify-center gap-1 sm:gap-3"
                    onPointerDown={(event) => { swipeStartX.current = event.clientX; }}
                    onPointerUp={(event) => { const start = swipeStartX.current; swipeStartX.current = null; if (start === null) return; const delta = event.clientX - start; if (Math.abs(delta) > 52) moveWeek(delta < 0 ? 1 : -1); }}
                    onPointerCancel={() => { swipeStartX.current = null; }}
                    aria-label="Change planning week"
                >
                    <button type="button" onClick={() => moveWeek(-1)} disabled={!canGoPrev} aria-label="Previous week" className="disabled:cursor-default disabled:opacity-40 grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronLeft className="size-4" /></button>
                    <div className="select-none text-center">
                        <h1 ref={titleRef} className="month-title-text relative m-0 whitespace-nowrap font-normal leading-none" style={{ fontFamily: WEEK_TITLE_FONT, color: WEEK_TITLE_COLOR, letterSpacing: '.04em' }}>{rangeLabel}</h1>
                    </div>
                    <button type="button" onClick={() => moveWeek(1)} disabled={!canGoNext} aria-label="Next week" className="disabled:cursor-default disabled:opacity-40 grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronRight className="size-4" /></button>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                    <AddButton onClick={() => { setPickerOpen(true); setAddedCount(0); setSearch(''); setEditingGoal(null); }} ariaLabel="Add a goal to this week" className="vision-quick-add" />
                </div>
            </header>

            <div className="vision-layout block min-h-0 flex-1">
                <SharedSidebar open={sidebarOpen} close={() => setSidebarOpen(false)} activePage="week" />
                <section key={dateKey(weekStart)} className="planner-frame month-page-turn" style={{ animation: 'weekPageTurn 820ms cubic-bezier(.22,.8,.25,1) both', transformOrigin: 'left center', boxShadow: '0 18px 45px rgba(91,39,52,.12)' }}>
                    {error && <p className="absolute inset-x-2 top-2 z-50 rounded-xl bg-red-100/90 px-3 py-2 text-xs font-semibold text-red-900" role="alert">{error}</p>}
                    <div ref={scrollRef} className="wk-scroll absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-8 pt-5 sm:px-8 sm:pt-7 lg:px-10"><ZoomBox zoom={zoom}>
                        {loading ? <p className="py-24 text-center text-sm text-[#806a71]">Preparing this week...</p> : <>
                            {(!showingToday || !isPlanned) && <div className="mb-3 flex flex-col items-center gap-2 text-center sm:mb-5">
                                {!isPlanned && <p className="max-w-md text-xs leading-5 text-[#806a71]"><b className="font-semibold text-[#633f49]">This week is waiting for your plan.</b> Choose goals, set their days, then tap Finish week.</p>}
                                {!showingToday && <button type="button" onClick={backToThisWeek} className="wk-pill">Back to this week</button>}
                            </div>}
                            <div className="grid gap-y-3 sm:gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-12">
                                <section className="wk-rise relative lg:col-start-1 lg:row-start-1" style={{ animationDelay: '80ms' }}>
                                    {!loading && total > 0 && shownProgress >= 99.5 && <svg key="stamp" className="wk-stamp pointer-events-none absolute right-0 top-[-10px] z-10 size-[54px] sm:top-0 sm:size-24" viewBox="0 0 120 120" aria-label="Week complete: well done" role="img">
                                        <circle cx="60" cy="60" r="55" fill="none" stroke="#c9506f" strokeWidth="3" />
                                        <circle cx="60" cy="60" r="47" fill="none" stroke="#c9506f" strokeWidth="1.5" strokeDasharray="3 4" />
                                        <text x="60" y="39" textAnchor="middle" fontSize="15" fill="#c9506f">♥</text>
                                        <text x="60" y="72" textAnchor="middle" fontSize="34" fill="#c9506f" style={{ fontFamily: "'Allura','Segoe Script',cursive" }}>Well</text>
                                        <text x="60" y="97" textAnchor="middle" fontSize="30" fill="#c9506f" style={{ fontFamily: "'Allura','Segoe Script',cursive" }}>done</text>
                                    </svg>}
                                    <h2 className="wk-h whitespace-nowrap text-[1.9rem]">Weekly progress</h2>
                                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-3 sm:gap-x-5">
                                        <div className="relative min-w-[110px] max-w-[300px] flex-1">
                                            <div className="flex items-baseline justify-between gap-3 pb-1.5">
                                                <p className="m-0 text-xs font-medium text-[#806a71]">{completed} of {total} tasks</p>
                                                <b className="text-lg font-bold leading-none text-[#744653] tabular-nums">{Math.round(shownProgress)}%</b>
                                            </div>
                                            {burstKey > 0 && <div key={burstKey} className="pointer-events-none absolute right-0 top-[60%]" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => { const angle = (index / 12) * Math.PI * 2; return <span key={index} className="wk-spark" style={{ ['--dx' as string]: `${Math.cos(angle) * 46}px`, ['--dy' as string]: `${Math.sin(angle) * 40 - 14}px`, animationDelay: `${(index % 3) * 60}ms` }}>{index % 2 ? '♥' : '✦'}</span>; })}</div>}
                                            <div className="h-3 overflow-hidden rounded-full bg-white/70 shadow-[inset_0_0_0_1px_rgba(100,52,72,.14)]"><div className="h-full rounded-full bg-gradient-to-r from-[#e8bcc7] via-[#d9a0b0] to-[#b9818d] shadow-[0_0_10px_rgba(201,111,145,.45)]" style={{ width: `${shownProgress}%` }} /></div>
                                        </div>

                                    </div>

                                </section>

                                <section className="wk-rise lg:col-start-1 lg:row-start-2" style={{ animationDelay: '300ms' }}>
                                    <h2 className="wk-h text-[1.9rem]">Dates</h2>
                                    {appointments.length ? <ul className="mt-2 list-none p-0">{appointments.map((item) => <li key={item.id} className="wk-line flex items-baseline justify-between gap-3 py-2.5 last:border-b-0"><span className="min-w-0 break-words text-sm font-medium text-[#3b2830]">{item.title}</span><span className="shrink-0 text-right text-xs text-[#806a71]">{new Date(`${item.date}T00:00:00`).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}{item.time ? ` · ${item.time.slice(0, 5)}` : ''}</span></li>)}</ul> : <div className="mt-3 flex items-center gap-3"><img src={duckSticker} alt="" className="wk-bob h-12 w-auto shrink-0 select-none sm:h-[72px]" draggable={false} /><p className="m-0 text-sm italic leading-5 text-[#92747c]">No plans this week — enjoy the free time ✨</p></div>}
                                </section>

                                <section className="wk-rise min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1" style={{ animationDelay: '520ms' }}>
                                    <div className="flex flex-wrap items-center gap-x-[5px] gap-y-1">
                                        <img src={focusSticker} alt="" className="h-12 w-auto shrink-0 select-none drop-shadow-[0_3px_5px_rgba(58,34,44,.3)] sm:h-12" draggable={false} />
                                        <h2 className="wk-h whitespace-nowrap text-[1.55rem] sm:text-[1.9rem] lg:text-[1.45rem] xl:text-[1.9rem]">This week's focus</h2>
                                        {selections.length > 0 && <span className="ml-auto shrink-0 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-[#8f4f69] shadow-[0_2px_8px_rgba(201,111,145,.25)]">{selections.length} {selections.length === 1 ? 'goal' : 'goals'}</span>}
                                    </div>
                                    {selections.length ? (() => {
                                        const count = visibleSelections.length;
                                        const foundIndex = visibleSelections.findIndex((entry) => entry.id === deckActive);
                                        const activeIndex = foundIndex >= 0 ? foundIndex : Math.min(lastDeckIndex.current, count - 1);
                                        lastDeckIndex.current = activeIndex;
                                        const item = visibleSelections[activeIndex];
                                        const itemTasks = tasks.filter((task) => task.selectionId === item.id).sort((a, b) => a.taskDate.localeCompare(b.taskDate));
                                        const done = itemTasks.filter((task) => task.done).length;
                                        const pct = itemTasks.length ? Math.round(done * 100 / itemTasks.length) : 0;
                                        const cardBase = 'absolute top-3 rounded-[26px] p-3.5 text-left';
                                        const complete = itemTasks.length > 0 && done === itemTasks.length;
                                        return <div className="wk-rise mt-2" style={{ animationDelay: '720ms' }}>
                                            <div className="relative mx-auto h-[206px] w-full max-w-[480px] select-none sm:h-[220px]" style={{ touchAction: 'pan-y' }}
                                                onPointerDown={(event) => { swipeDeckX.current = event.clientX; }}
                                                onPointerUp={(event) => { const start = swipeDeckX.current; swipeDeckX.current = null; if (start === null || count < 2) return; const delta = event.clientX - start; if (Math.abs(delta) > 36) setDeckActive(visibleSelections[(activeIndex + (delta < 0 ? 1 : count - 1)) % count].id); }}
                                                onPointerCancel={() => { swipeDeckX.current = null; }}>
                                                {visibleSelections.map((entry, index) => {
                                                    const offset = (index - activeIndex + count) % count;
                                                    const front = offset === 0;
                                                    const flyOut = count > 4 && offset === count - 1;
                                                    const hidden = offset > 3 || flyOut;
                                                    const depth = deckReady ? Math.min(offset, 3) : 0;
                                                    const entryTasks = tasks.filter((task) => task.selectionId === entry.id);
                                                    const entryPct = entryTasks.length ? Math.round(entryTasks.filter((task) => task.done).length * 100 / entryTasks.length) : 0;
                                                    const entryDone = entryTasks.length > 0 && entryPct === 100;
                                                    return <div key={entry.id} role={front ? undefined : 'button'} tabIndex={front || hidden ? -1 : 0} aria-label={front ? undefined : `Show ${entry.title}`} onClick={front ? undefined : () => setDeckActive(entry.id)} onKeyDown={front ? undefined : (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setDeckActive(entry.id); } }}
                                                        className={cardBase} style={{ left: front ? 0 : `${depth * 14}%`, width: front ? '62%' : '58%', height: front ? 150 : 142, backgroundImage: `url(${cardArt})`, backgroundSize: '100% 100%', boxShadow: '0 22px 26px -8px rgba(60,25,40,.55), 0 8px 10px -2px rgba(60,25,40,.35), 0 2px 3px rgba(60,25,40,.3)', transform: flyOut ? 'translateX(-45%) rotate(-16deg)' : front ? 'rotate(-3deg)' : `rotate(${depth * 6}deg) scale(${1 - depth * 0.03})`, transformOrigin: 'bottom left', opacity: hidden ? 0 : 1, pointerEvents: hidden ? 'none' : 'auto', cursor: front ? 'default' : 'pointer', zIndex: 20 - offset, transition: 'left .6s cubic-bezier(.3,1.15,.4,1), width .6s cubic-bezier(.3,1.15,.4,1), height .6s cubic-bezier(.3,1.15,.4,1), transform .6s cubic-bezier(.3,1.15,.4,1), opacity .45s ease' }}>
                                                        <span className="absolute right-2.5 top-2.5 grid size-6 place-items-center rounded-full bg-white/90 text-[11px] font-bold tabular-nums text-[#6b2c46] shadow-[0_1px_3px_rgba(60,25,40,.3)]">{index + 1}</span>
                                                        <span className="absolute right-2.5 top-10 text-xs font-bold tabular-nums text-[#3b2830]" style={{ opacity: front ? 0 : 1, transition: 'opacity .3s' }}>{entryPct}%</span>
                                                        <div className="flex h-full flex-col justify-between" style={{ opacity: front ? 1 : 0, transition: front ? 'opacity .35s .25s' : 'opacity .15s' }}>
                                                            <p className={`m-0 line-clamp-3 break-words pr-7 text-[16px] font-bold leading-snug ${entryDone ? 'text-[#6d5a60] line-through' : 'text-[#3b2830]'}`}>{entry.title}{entryDone && <Check className="ml-1.5 inline size-4 text-[#4f7a45]" />}</p>
                                                            <div>
                                                                <div className="mb-1 flex items-center justify-between text-xs font-bold text-[#4d2f3a]"><span>{entry.categoryName}</span><span className="tabular-nums">{entryPct}%</span></div>
                                                                <div className="h-2.5 overflow-hidden rounded-full bg-white/75 shadow-[inset_0_0_0_1px_rgba(100,52,72,.12)]"><div className="h-full rounded-full bg-[#744653] transition-all duration-700 ease-out" style={{ width: `${entryPct}%` }} /></div>
                                                            </div>
                                                        </div>
                                                    </div>;
                                                })}
                                            </div>
                                            <div key={`d-${item.id}`} className="wk-rise mt-3 flex items-center justify-between gap-2" style={{ animationDuration: '.45s' }}>
                                                <p className="m-0 min-w-0 text-xs text-[#6d5a60]">{scheduleLabel(item)} · {done}/{itemTasks.length} tasks</p>
                                                <div className="flex shrink-0 gap-2">
                                                    <button type="button" onClick={() => beginEditSelection(item)} aria-label={`Edit ${item.title}`} className="flex h-9 items-center gap-1.5 rounded-full bg-white/70 px-3 text-xs font-semibold text-[#744653] transition hover:bg-white"><Pencil className="size-3.5" />Edit</button>
                                                    <button type="button" onClick={() => setPendingDelete(item)} aria-label={`Remove ${item.title}`} className="flex h-9 items-center gap-1.5 rounded-full bg-white/70 px-3 text-xs font-semibold text-[#a43b48] transition hover:bg-white"><Trash2 className="size-3.5" />Remove</button>
                                                </div>
                                            </div>
                                            {itemTasks.length === 0 ? <p className="py-2 text-xs italic text-[#92747c]">No daily tasks generated.</p> : <ul key={`l-${item.id}`} className="m-0 mt-1 list-none p-0">{itemTasks.map((task, taskIndex) => { const date = new Date(`${task.taskDate}T00:00:00`); return <li key={task.id} className="wk-line wk-rise last:border-b-0" style={{ animationDelay: `${60 + taskIndex * 45}ms`, animationDuration: '.45s' }}><label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={task.done} onChange={() => void toggleWeeklyTask(task)} className="size-4 accent-[#744653]" /><span className={`min-w-0 flex-1 ${task.done ? 'text-[#a78f96] line-through' : 'text-[#533b45]'}`}>{date.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' })}</span></label></li>; })}</ul>}
                                            <div className="mt-3 flex items-center justify-center gap-1.5" aria-label="Choose goal">{visibleSelections.map((entry, index) => <button key={entry.id} type="button" onClick={() => setDeckActive(entry.id)} aria-label={`Show ${entry.title}`} className="size-2.5 rounded-full transition" style={{ background: index === activeIndex ? '#744653' : 'rgba(116,70,83,.28)', transform: index === activeIndex ? 'scale(1.25)' : 'none' }} />)}</div>
                                        </div>;
                                    })()
                                        : <div className="mt-1 flex flex-col items-center gap-3 pb-14 text-center lg:pb-1"><p className="m-0 max-w-xs text-[13px] leading-5 text-[#806a71]">Pick this week's goals from the ones you wrote for the month.</p><button type="button" onClick={() => { setPickerOpen(true); setAddedCount(0); setSearch(''); setEditingGoal(null); }} className="wk-add-hint flex h-9 items-center justify-center gap-1.5 rounded-full border border-[#ecbfce] bg-white/90 px-4 text-[13px] font-semibold text-[#744653] transition hover:bg-white"><Plus className="size-3.5" />Add goals</button></div>}
                                </section>

                                <div className="wk-rise lg:col-start-1 lg:row-start-3" style={{ animationDelay: '1300ms' }}><WeeklyMoneySummary start={dateKey(weekStart)} end={dateKey(weekEnd)} /></div>
                            </div>
                        </>}
                    </ZoomBox></div>
                </section>
            </div>
        </section>

        <ContinueButton label={saving && !isPlanned ? 'Saving...' : isPlanned ? 'Continue' : 'Finish week'} onClick={() => void onBottomButton()} disabled={loading || saving} />

        {pickerOpen && <Modal onClose={() => { setPickerOpen(false); setEditingGoal(null); }}>{editingGoal ? <ScheduleEditor habit={editingGoal.goal.isHabit} title={editingGoal.goal.text} type={scheduleType} setType={setScheduleType} times={times} setTimes={setTimes} weekdays={weekdays} setWeekdays={setWeekdays} oneTimeIndex={oneTimeIndex} setOneTimeIndex={setOneTimeIndex} onBack={() => setEditingGoal(null)} onSave={() => void addExistingGoal()} saving={saving} /> : <><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="wk-h text-[1.9rem]">This month's goals</h2><p className="m-0 mt-1 text-sm leading-5 text-[#806a71]">Tap a goal to add it to this week.</p></div><CloseButton onClick={() => { setPickerOpen(false); setEditingGoal(null); }} /></div><div className="relative mt-4"><Search className="absolute left-3.5 top-3 size-4 text-[#92747c]" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search goals" className="h-10 w-full rounded-full border border-[#e3c4cc] bg-white/80 pl-10 pr-4 text-sm" /></div>
            <div className="mt-4 space-y-5">{visibleCategories.length === 0 && <p className="py-6 text-center text-sm italic text-[#92747c]">No goals to show — you can add a new one below.</p>}{visibleCategories.map((category) => <section key={category.id}><h3 className="m-0 flex items-center justify-center gap-2 text-[1.5rem] font-normal leading-tight" style={{ fontFamily: WEEK_HEADING_FONT, color: category.strong }}><span className="size-3 rounded-full" style={{ background: category.strong }} />{category.name}</h3><ul className="m-0 mt-3 flex list-none flex-wrap justify-center gap-4 p-0">{category.goals.map((goal) => { const unavailable = goal.done || goal.alreadyThisWeek; return <li key={goal.id}><button type="button" disabled={unavailable} onClick={(event) => { const box = event.currentTarget.closest('.wk-modal'); pickerScroll.current = box ? box.scrollTop : 0; setEditingGoal({ goal, category }); startScheduleFor(goal); }} className="flex size-[104px] flex-col items-center justify-center gap-0.5 rounded-full p-3 text-center shadow-[0_12px_18px_rgba(60,25,40,.42),0_3px_5px_rgba(60,25,40,.32)] transition duration-300 ease-out enabled:hover:-translate-y-1.5 enabled:hover:scale-110 enabled:hover:shadow-[0_22px_28px_rgba(60,25,40,.5),0_4px_6px_rgba(60,25,40,.35)] enabled:active:scale-95 disabled:opacity-55" style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${category.bubble} 55%, #fff), ${category.bubble})` }}>{goal.isHabit && <b className="text-[8px] uppercase tracking-wider" style={{ color: category.strong }}>Habit</b>}<span className="line-clamp-3 break-words text-[12px] font-semibold leading-tight text-[#3b2830]">{goal.text}</span><span className="text-[9px] font-bold" style={{ color: category.strong }}>{goal.done ? 'Completed ✓' : goal.alreadyThisWeek ? 'Added ✓' : goal.usedWeeks ? `Used ${goal.usedWeeks}×` : 'New'}</span></button></li>; })}</ul></section>)}</div>
            <button type="button" onClick={() => { setPickerOpen(false); resetSchedule(); setNewGoalOpen(true); }} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#d9adb6] bg-white/60 px-4 py-2 text-sm font-semibold text-[#744653] transition hover:bg-white"><Plus className="size-4" />Add a new goal (not in this month)</button>
            <button type="button" onClick={() => setPickerOpen(false)} className="mx-auto mt-6 block w-32 rounded-full bg-white py-2 text-sm font-semibold text-[#6b2c46] shadow-[0_8px_20px_rgba(60,25,40,.3)]">Done{addedCount ? ` · ${addedCount} ${addedCount === 1 ? 'goal' : 'goals'} added` : ''}</button></>}</Modal>}

        {newGoalOpen && <Modal onClose={() => setNewGoalOpen(false)}><div className="flex items-center justify-between gap-3"><h2 className="wk-h text-[2rem]">Add a new goal</h2><CloseButton onClick={() => setNewGoalOpen(false)} /></div><label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-[#9b6171]">Goal<input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} className="mt-1.5 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm normal-case tracking-normal text-[#3b2830]" /></label><label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-[#9b6171]">Category<select value={newCategoryId} onChange={(event) => setNewCategoryId(event.target.value)} className="mt-1.5 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm normal-case tracking-normal text-[#3b2830]">{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><ScheduleEditor title={newTitle || 'New goal'} type={scheduleType} setType={setScheduleType} times={times} setTimes={setTimes} weekdays={weekdays} setWeekdays={setWeekdays} oneTimeIndex={oneTimeIndex} setOneTimeIndex={setOneTimeIndex} onSave={() => void createAndAddGoal()} saving={saving} hideBack onBack={() => undefined} /></Modal>}
        {editingSelection && <Modal onClose={() => setEditingSelection(null)}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#9b6171]">Edit schedule</p><h2 className="wk-h mt-1 break-words text-[1.9rem]">{editingSelection.title}</h2></div><CloseButton onClick={() => setEditingSelection(null)} /></div><ScheduleEditor habit={habitGoalIds.has(editingSelection.goalId)} title={editingSelection.title} type={scheduleType} setType={setScheduleType} times={times} setTimes={setTimes} weekdays={weekdays} setWeekdays={setWeekdays} oneTimeIndex={oneTimeIndex} setOneTimeIndex={setOneTimeIndex} onBack={() => setEditingSelection(null)} onSave={() => void saveSelectionSchedule()} saving={saving} hideBack hideTitle saveLabel="Save changes" /></Modal>}
        {pendingDelete && <Modal onClose={() => setPendingDelete(null)}><div className="text-center"><div className="mx-auto grid size-10 place-items-center rounded-full bg-red-100"><Trash2 className="size-4 text-red-700" /></div><h2 className="wk-h mt-2 text-[1.6rem]">Remove this goal?</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#806a71]">The generated daily tasks will be removed. The original monthly goal will stay.</p><div className="mt-4 flex justify-center gap-2"><button type="button" onClick={() => setPendingDelete(null)} className="rounded-full border border-[#d9adb6] bg-white/80 px-4 py-1.5 text-xs font-semibold text-[#593f48]">Cancel</button><button type="button" onClick={() => void confirmRemoveSelection()} className="rounded-full bg-[#a43b48] px-4 py-1.5 text-xs font-semibold text-white">Remove from week</button></div></div></Modal>}
    </main>;
}

function CloseButton({ onClick }: { onClick: () => void }) { return <button type="button" onClick={onClick} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 text-[#68424d] shadow-[0_4px_12px_rgba(58,34,44,.15)] transition hover:bg-white"><X className="size-4" /></button>; }

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return createPortal(
        <div className="fixed inset-0 z-[300] grid place-items-center bg-[#3a222c]/55 p-4 backdrop-blur-sm" onPointerDown={onClose}>
            <section onPointerDown={(event) => event.stopPropagation()} className="wk-modal max-h-[88dvh] w-full max-w-xl overflow-y-auto overflow-x-hidden rounded-[28px] border border-white/70 bg-[#fffafa] p-5 text-[#493038] shadow-[0_24px_60px_rgba(58,34,44,.35)] sm:p-7" style={{ fontFamily: "'Roboto', system-ui, sans-serif", backgroundImage: `url(${modalBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
                <ZoomBox zoom={Math.min(1.12, zoomFor(typeof window === 'undefined' ? 800 : Math.min(window.innerWidth, 1100) * 0.9))}>{children}</ZoomBox>
            </section>
        </div>,
        document.body,
    );
}

// Scales its content (text, rows, buttons) with `zoom` but always keeps the same width as its parent.
// Browsers treat the width of a zoomed box differently, so the real rendered width is measured and corrected.
function ZoomBox({ zoom, children }: { zoom: number; children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const fix = useCallback(() => {
        const element = ref.current; const parent = element?.parentElement;
        if (!element || !parent) return;
        element.style.width = '100%';
        const style = window.getComputedStyle(parent);
        const available = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        // the page-turn animation scales the frame for a moment: compare against the parent's own on-screen scale
        const parentRect = parent.getBoundingClientRect();
        const scale = parent.offsetWidth > 0 ? parentRect.width / parent.offsetWidth : 1;
        const rendered = element.getBoundingClientRect().width;
        if (available > 0 && rendered > 0 && scale > 0) {
            const ratio = rendered / (available * scale);
            if (Math.abs(ratio - 1) > 0.01) element.style.width = `${100 / ratio}%`;
        }
    }, []);
    useLayoutEffect(() => { fix(); }, [zoom, fix]);
    useEffect(() => { const timer = window.setTimeout(fix, 900); return () => window.clearTimeout(timer); }, [zoom, fix]);
    useEffect(() => {
        const parent = ref.current?.parentElement;
        if (!parent) return;
        const observer = new ResizeObserver(fix);
        observer.observe(parent);
        return () => observer.disconnect();
    }, [fix]);
    return <div ref={ref} style={{ zoom }}>{children}</div>;
}

function ScheduleEditor({ habit = false, title, type, setType, times, setTimes, weekdays, setWeekdays, oneTimeIndex, setOneTimeIndex, onBack, onSave, hideBack = false, hideTitle = false, saving, saveLabel = 'Add to this week' }: { habit?: boolean; title: string; type: ScheduleType; setType: (v: ScheduleType) => void; times: number; setTimes: (v: number) => void; weekdays: number[]; setWeekdays: (v: number[]) => void; oneTimeIndex: number; setOneTimeIndex: (v: number) => void; onBack: () => void; onSave: () => void; hideBack?: boolean; hideTitle?: boolean; saving: boolean; saveLabel?: string }) {
    const options = ([['daily', 'Every day'], ['times_per_week', 'Number of times'], ['specific_days', 'Specific days'], ['one_time', 'One time']] as [ScheduleType, string][]).filter(([value]) => !habit || value === 'daily' || value === 'specific_days' || value === 'times_per_week');
    const field = 'mt-3 h-10 rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm text-[#3b2830]';
    return <div className="mt-3">
        {!hideBack && <button type="button" onClick={onBack} className="text-sm font-semibold text-[#744653]">← Choose another</button>}
        {!hideTitle && <h3 className="m-0 mt-3 flex items-center gap-2 text-lg font-semibold text-[#3b2830]"><Target className="size-5 shrink-0 text-[#9b6171]" /><span className="min-w-0 break-words">{title}</span></h3>}

        <div className="mt-3 flex flex-wrap justify-center gap-3">{options.map(([value, label]) => <button key={value} type="button" onClick={() => setType(value)} aria-pressed={type === value} className={`flex size-[88px] items-center justify-center rounded-full p-2 text-center text-[12px] font-semibold leading-tight transition duration-300 ease-out hover:-translate-y-1 hover:scale-110 hover:shadow-[0_22px_28px_rgba(60,25,40,.5),0_4px_6px_rgba(60,25,40,.35)] active:scale-95 ${type === value ? 'scale-105 bg-[#f8c9da] text-[#5b2f3b] shadow-[0_14px_22px_rgba(60,25,40,.48),0_3px_5px_rgba(60,25,40,.32)] ring-[3px] ring-[#d9788f]' : 'bg-white/90 text-[#6b2c46] shadow-[0_12px_18px_rgba(60,25,40,.42),0_3px_5px_rgba(60,25,40,.32)]'}`}>{label}</button>)}</div>
        {type === 'times_per_week' && <select value={times} onChange={(e) => setTimes(Number(e.target.value))} className={field}>{[1, 2, 3, 4, 5, 6, 7].map((v) => <option key={v}>{v}</option>)}</select>}
        {type === 'specific_days' && <div className="mt-3 flex flex-wrap gap-2">{DAYS.map((name, index) => <button key={name} type="button" onClick={() => setWeekdays(weekdays.includes(index) ? weekdays.filter((day) => day !== index) : [...weekdays, index])} className={`h-9 min-w-11 rounded-full px-2.5 text-xs font-semibold transition ${weekdays.includes(index) ? 'bg-[#744653] text-white' : 'bg-[#f7dde3] text-[#68424d] hover:bg-[#f3cfd8]'}`}>{name.slice(0, 3)}</button>)}</div>}
        {type === 'one_time' && <select value={oneTimeIndex} onChange={(e) => setOneTimeIndex(Number(e.target.value))} className={field}>{DAYS.map((name, index) => <option key={name} value={index}>{name}</option>)}</select>}
        <button type="button" disabled={saving} onClick={onSave} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-[#6b2c46] shadow-[0_8px_20px_rgba(60,25,40,.3)] transition hover:bg-[#fff3f6] disabled:opacity-50">{saving ? 'Saving...' : <><Check className="size-4" />{saveLabel}</>}</button>
    </div>;
}