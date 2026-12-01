import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, CircleDollarSign, MailOpen, NotebookPen, RefreshCw, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { YEAR_SUMMARY_LOCKED_TEXT, YEAR_SUMMARY_LOCKED_TITLE, YEAR_SUMMARY_OPEN } from '../lib/yearSummaryAccess';
import letterBox from './letter-box.png';
import letterPage from './letter-page.jpg';

export type SmartNotificationKind = 'appointment' | 'future-message' | 'month-plan' | 'money' | 'overview';

export type SmartNotification = {
    id: string;
    kind: SmartNotificationKind;
    title: string;
    detail: string;
    href?: string;
    message?: string;
    dueAt: string;
    sourceId?: string;
};

type AppointmentRow = { id: string; title: string; appointment_date: string; appointment_time: string | null };
type MonthlyPlanRow = { id: string; plan_month: string; is_planned: boolean | null };
type StoredFutureMessage = { id: string; text?: string; title?: string; openAt: string; createdAt?: string };

// while the summary is closed, its notification must not open or be marked as read
function isLockedSummary(notification: SmartNotification) {
    return !YEAR_SUMMARY_OPEN && notification.id.startsWith('year-summary:');
}

// messages still waiting to be uploaded, kept separately for each account
const PENDING_KEY_PREFIX = 'pending-future-messages:';
const LOCAL_READ_KEY = 'read-smart-notifications';

function dateKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function monthKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function monthStart(date: Date) { return `${monthKey(date)}-01`; }
function monthEnd(date: Date) { return new Date(date.getFullYear(), date.getMonth() + 1, 0, 18, 0, 0); }
function yearEnd(year: number) { return new Date(year, 11, 31, 18, 0, 0); }
function readLocalKeys() {
    try { return new Set<string>(JSON.parse(localStorage.getItem(LOCAL_READ_KEY) ?? '[]')); }
    catch { return new Set<string>(); }
}
function writeLocalKeys(keys: Set<string>) {
    localStorage.setItem(LOCAL_READ_KEY, JSON.stringify([...keys]));
}
function readPending(userId: string): StoredFutureMessage[] {
    try {
        const value = JSON.parse(localStorage.getItem(PENDING_KEY_PREFIX + userId) ?? '[]');
        return Array.isArray(value) ? value : [];
    } catch { return []; }
}
function writePending(userId: string, list: StoredFutureMessage[]) {
    try { localStorage.setItem(PENDING_KEY_PREFIX + userId, JSON.stringify(list)); }
    catch { /* storage unavailable */ }
}
async function uploadFutureMessage(userId: string, message: StoredFutureMessage) {
    const { error } = await supabase.from('future_messages').insert({
        id: message.id,
        user_id: userId,
        message_text: message.text ?? '',
        open_at: new Date(`${message.openAt}T00:00:00`).toISOString(), // midnight where the user is
        created_at: message.createdAt,
    });
    // 23505: this message is already in the table
    if (error && error.code !== '23505') {
        console.error('Failed to save future message:', error);
        return false;
    }
    writePending(userId, readPending(userId).filter((item) => item.id !== message.id));
    return true;
}
async function uploadPending(userId: string) {
    for (const message of readPending(userId)) await uploadFutureMessage(userId, message);
}
async function loadFutureMessages(userId: string): Promise<StoredFutureMessage[] | null> {
    await uploadPending(userId);
    const { data, error } = await supabase.from('future_messages')
        .select('id,message_text,open_at')
        .eq('user_id', userId)
        .is('opened_at', null)
        .lte('open_at', new Date().toISOString());
    if (error) {
        console.error('Failed to load future messages:', error);
        return null;
    }
    const saved = (data ?? []).map((row) => ({ id: row.id as string, text: row.message_text as string, openAt: dateKey(new Date(row.open_at)) }));
    const waiting = readPending(userId).filter((item) => !saved.some((row) => row.id === item.id));
    return [...saved, ...waiting];
}
export async function storeFutureMessage(letter: { id: string; text: string; openAt: string; createdAt: string }) {
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const userId = session.user.id;
        // kept on the device first, so a lost connection or a closed tab cannot lose it
        writePending(userId, [...readPending(userId), letter]);
        await uploadFutureMessage(userId, letter);
    } catch (error) {
        console.error('Failed to save future message:', error);
    } finally {
        window.dispatchEvent(new Event('future-message-saved'));
    }
}
// a month has an overview only if something was written in it: a goal, a task or a reflection
// (opening a month is not enough, it only creates the empty categories)
async function monthHasOverview(userId: string, month: Date) {
    const first = monthStart(month);
    const next = monthStart(new Date(month.getFullYear(), month.getMonth() + 1, 1));
    const results = await Promise.all([
        supabase.from('monthly_goals')
            .select('id,monthly_categories!inner(monthly_plans!inner(plan_month))')
            .eq('user_id', userId)
            .eq('monthly_categories.monthly_plans.plan_month', first)
            .limit(1),
        supabase.from('weekly_tasks')
            .select('id')
            .eq('user_id', userId)
            .gte('task_date', first)
            .lt('task_date', next)
            .limit(1),
        supabase.from('monthly_reflections')
            .select('plan_month')
            .eq('user_id', userId)
            .eq('plan_month', first)
            .neq('reflection_text', '')
            .limit(1),
    ]);
    if (results.some((result) => (result.data?.length ?? 0) > 0)) return true;
    const failed = results.find((result) => result.error);
    if (failed) {
        console.error('Failed to check the monthly overview:', failed.error);
        return null; // not known: keep what was shown before
    }
    return false;
}
function formatTime(time: string | null) {
    if (!time) return 'Appointment is due';
    const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
    return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
}

export function useSmartNotifications() {
    const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
    const [monthlyPlan, setMonthlyPlan] = useState<MonthlyPlanRow | null>(null);
    const [moneyReady, setMoneyReady] = useState<boolean | null>(null); // is this month's money set? null = not known yet
    const [futureMessages, setFutureMessages] = useState<StoredFutureMessage[]>([]);
    const [dataYears, setDataYears] = useState<Set<number>>(new Set()); // last year and this year, only if the user used them
    const [overviewMonths, setOverviewMonths] = useState<Record<string, boolean>>({}); // which months have something to show
    const [readKeys, setReadKeys] = useState<Set<string>>(() => readLocalKeys());
    const [loading, setLoading] = useState(true);
    const [tick, setTick] = useState(0);
    const loadedOnce = useRef(false);
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        if (!loadedOnce.current) setLoading(true);
        setError('');

        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) {
            setError('Your session has expired. Please sign in again.');
            setLoading(false);
            return;
        }

        const loadedMessages = await loadFutureMessages(user.id);
        if (loadedMessages) setFutureMessages(loadedMessages);

        const now = new Date();
        const today = dateKey(now);
        const currentMonth = monthStart(now);
        const [appointmentResult, planResult, readsResult, moneyResult, yearsResult] = await Promise.all([
            supabase.from('calendar_appointments')
                .select('id,title,appointment_date,appointment_time')
                .eq('user_id', user.id)
                .eq('appointment_date', today)
                .order('appointment_date', { ascending: false })
                .order('appointment_time', { ascending: false, nullsFirst: false }),
            supabase.from('monthly_plans')
                .select('id,plan_month,is_planned')
                .eq('user_id', user.id)
                .eq('plan_month', currentMonth)
                .maybeSingle(),
            supabase.from('user_notification_reads')
                .select('notification_key')
                .eq('user_id', user.id),
            supabase.from('monthly_money_plans')
                .select('starting_amount')
                .eq('user_id', user.id)
                .eq('plan_month', currentMonth)
                .maybeSingle(),
            supabase.from('monthly_plans')
                .select('plan_month')
                .eq('user_id', user.id)
                .gte('plan_month', `${now.getFullYear() - 1}-01-01`)
                .lte('plan_month', `${now.getFullYear()}-12-31`),
        ]);

        if (appointmentResult.error || planResult.error) {
            setError(appointmentResult.error?.message ?? planResult.error?.message ?? 'Could not load notifications.');
        } else {
            setAppointments((appointmentResult.data ?? []) as AppointmentRow[]);
            setMonthlyPlan((planResult.data ?? null) as MonthlyPlanRow | null);
        }
        if (!readsResult.error) {
            const keys = new Set((readsResult.data ?? []).map((row) => row.notification_key));
            setReadKeys(keys);
            writeLocalKeys(keys);
        }
        if (!moneyResult.error) setMoneyReady(Number(moneyResult.data?.starting_amount ?? 0) > 0);
        if (!yearsResult.error) setDataYears(new Set((yearsResult.data ?? []).map((row) => Number(String(row.plan_month).slice(0, 4)))));
        const months = [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 1)];
        const found = await Promise.all(months.map((month) => monthHasOverview(user.id, month)));
        setOverviewMonths((previous) => {
            const next = { ...previous };
            months.forEach((month, index) => {
                const has = found[index];
                if (has !== null) next[monthKey(month)] = has;
            });
            return next;
        });
        loadedOnce.current = true;
        setLoading(false);
    }, []);

    useEffect(() => {
        void refresh();
        const onFocus = () => void refresh();
        window.addEventListener('focus', onFocus);
        window.addEventListener('appointments-changed', onFocus);
        const timer = window.setInterval(() => { setTick((value) => value + 1); void refresh(); }, 60_000);
        return () => {
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('appointments-changed', onFocus);
            window.clearInterval(timer);
        };
    }, [refresh]);
    useEffect(() => {
        const sync = () => void refresh();
        window.addEventListener('future-message-saved', sync);
        window.addEventListener('money-plan-updated', sync);
        return () => {
            window.removeEventListener('future-message-saved', sync);
            window.removeEventListener('money-plan-updated', sync);
        };
    }, [refresh]);

    const notifications = useMemo(() => {
        const now = new Date();
        const today = dateKey(now);
        const currentMonth = monthKey(now);
        const currentMonthName = now.toLocaleDateString('en', { month: 'long', year: 'numeric' });
        const items: SmartNotification[] = [];

        appointments.forEach((appointment) => {
            const due = appointment.appointment_time
                ? new Date(`${appointment.appointment_date}T${appointment.appointment_time}`)
                : new Date(`${appointment.appointment_date}T00:00:00`);
            if (appointment.appointment_date !== today || due.getTime() > now.getTime()) return;
            items.push({
                id: `appointment:${appointment.id}:${appointment.appointment_date}`,
                kind: 'appointment',
                title: appointment.title,
                detail: `Today${appointment.appointment_time ? ` at ${formatTime(appointment.appointment_time)}` : ''}`,
                dueAt: due.toISOString(),
                sourceId: appointment.id,
            });
        });

        futureMessages.forEach((message) => {
            const due = new Date(`${message.openAt}T00:00:00`);
            if (Number.isNaN(due.getTime()) || due.getTime() > now.getTime()) return;
            items.push({
                id: `future-message:${message.id}`,
                kind: 'future-message',
                title: message.title?.trim() || 'A message from your past self is ready',
                detail: 'Tap to open your message',
                message: message.text ?? '',
                dueAt: due.toISOString(),
                sourceId: message.id,
            });
        });

        if (!monthlyPlan?.is_planned) {
            items.push({
                id: `month-plan:${currentMonth}`,
                kind: 'month-plan',
                title: 'Plan your new month',
                detail: `${currentMonthName} is ready to begin`,
                href: '/month',
                dueAt: new Date(`${currentMonth}-01T00:00:00`).toISOString(),
            });
        }
        // stays until this month's money is set (opening it or closing the window does not hide it)
        if (!moneyReady) {
            items.push({
                id: `money:${currentMonth}`,
                kind: 'money',
                title: 'Set up your money tracker',
                detail: `Plan your money for ${currentMonthName}`,
                href: '/month#money-tracker',
                dueAt: new Date(`${currentMonth}-01T00:00:00`).toISOString(),
            });
        }

        const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const previousKey = monthKey(previousMonth);
        const previousName = previousMonth.toLocaleDateString('en', { month: 'long', year: 'numeric' });
        if (overviewMonths[previousKey]) {
            items.push({
                id: `overview:${previousKey}`,
                kind: 'overview',
                title: 'Your monthly overview is ready',
                detail: `Look back at what moved and grew in ${previousName}`,
                href: '/month#monthly-overview',
                dueAt: monthEnd(previousMonth).toISOString(),
            });
        }
        if (overviewMonths[currentMonth] && now.getTime() >= monthEnd(now).getTime()) {
            items.push({
                id: `overview:${currentMonth}`,
                kind: 'overview',
                title: 'Your monthly overview is ready',
                detail: `Look back at what moved and grew in ${currentMonthName}`,
                href: '/month#monthly-overview',
                dueAt: monthEnd(now).toISOString(),
            });
        }

        // when a year ends (31 Dec, 6 pm) its summary is ready; it stays until opened
        const yearsToCheck = [now.getFullYear() - 1, now.getFullYear()];
        yearsToCheck.forEach((year) => {
            if (!dataYears.has(year) || now.getTime() < yearEnd(year).getTime()) return;
            items.push({
                id: `year-summary:${year}`,
                kind: 'overview',
                title: 'Your year summary is ready',
                detail: `Look back at your ${year}`,
                href: `/year-summary?year=${year}`,
                dueAt: yearEnd(year).toISOString(),
            });
        });

        return items
            .filter((item) => item.kind === 'money' || !readKeys.has(item.id))
            .sort((a, b) => Date.parse(b.dueAt) - Date.parse(a.dueAt));
    }, [appointments, futureMessages, monthlyPlan, moneyReady, dataYears, overviewMonths, readKeys, tick]);

    const markRead = useCallback(async (notification: SmartNotification) => {
        if (notification.kind === 'money') return; // the money reminder only goes away once the money is set
        if (isLockedSummary(notification)) return;
        const next = new Set(readKeys).add(notification.id);
        setReadKeys(next);
        writeLocalKeys(next);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        if (notification.kind === 'future-message' && notification.sourceId) {
            const { error: openError } = await supabase.rpc('open_future_message', { message_id: notification.sourceId });
            if (openError) console.error('Failed to mark future message as opened:', openError);
        }
        const { error: writeError } = await supabase.from('user_notification_reads').upsert({
            user_id: user.id,
            notification_key: notification.id,
            notification_type: notification.kind,
            read_at: new Date().toISOString(),
        }, { onConflict: 'user_id,notification_key' });
        if (writeError) setError('The notification opened, but its read state could not be synced.');
    }, [readKeys]);

    return { notifications, loading, error, refresh, markRead };
}



export type FlyFrom = { left: number; top: number; width: number; height: number };

export function FutureMessageModal({ text, onClose, from }: { text: string; onClose: () => void; from?: FlyFrom | null }) {
    const paperRef = useRef<HTMLDivElement>(null);
    const textRef = useRef<HTMLDivElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);
    const [closing, setClosing] = useState(false);

    const close = useCallback(() => {
        if (closing) return;
        setClosing(true);
        const paper = paperRef.current;
        backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
        if (!paper?.animate) { onClose(); return; }
        const animation = paper.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.9) translateY(24px)' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
        animation.finished.then(onClose, onClose);
    }, [closing, onClose]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [close]);

    // the paper rises out of the little box, flies to the middle and unfolds
    useLayoutEffect(() => {
        const paper = paperRef.current;
        const words = textRef.current;
        if (!paper || !paper.animate) return;
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'both' });
        if (reduce) return;
        words?.animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], { duration: 1500, easing: 'ease-out', fill: 'both' });
        const end = paper.getBoundingClientRect();
        const startX = from ? from.left + from.width / 2 : window.innerWidth / 2;
        const startY = from ? from.top + from.height / 2 : window.innerHeight;
        const dx = startX - (end.left + end.width / 2);
        const dy = startY - (end.top + end.height / 2);
        const small = from ? Math.max(.12, Math.min(.3, (from.width * .7) / end.width)) : .2;
        paper.animate(
            [
                { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${small}) rotate(-14deg)`, offset: 0 },
                { opacity: 1, transform: `translate(${dx}px,${dy - 70}px) scale(${small * 1.05}) rotate(-10deg)`, offset: .22 },
                { opacity: 1, transform: `translate(${dx * .25}px,${dy * .25 - 40}px) scale(${.6 + small * .2}) rotate(6deg)`, offset: .62 },
                { opacity: 1, transform: 'translate(0,0) scale(1.03) rotate(-2deg)', offset: .88 },
                { opacity: 1, transform: 'translate(0,0) scale(1) rotate(0deg)', offset: 1 },
            ],
            { duration: 1300, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' },
        );
    }, [from]);

    const size = text.length > 260 ? .05 : text.length > 130 ? .058 : text.length > 60 ? .07 : .085;
    return createPortal(
        <div style={{ containerType: 'size' }} className="fixed inset-0 z-[2147483200] grid place-items-center overflow-hidden" role="dialog" aria-modal="true" aria-label="A message from your past">
            <div ref={backdropRef} onClick={close} className="absolute inset-0 bg-[#3f2830]/60 backdrop-blur-sm" />
            <div ref={paperRef} onClick={(event) => event.stopPropagation()} className="fm-paper relative" style={{ width: 'min(92cqw, 560px, calc(88cqh * 736 / 1104))', ['--pw' as string]: 'min(92cqw, 560px, calc(88cqh * 736 / 1104))', aspectRatio: '736 / 1104' }}>
                <img src={letterPage} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full select-none rounded-[14px]" />
                <div ref={textRef} className="absolute flex flex-col items-center text-center" style={{ left: '28%', right: '14%', top: '20%', bottom: '27%' }}>
                    <p className="fm-hand shrink-0 text-[#b86a82]" style={{ fontSize: 'calc(var(--pw) * .052)', lineHeight: 1.1 }}>A message from your past</p>
                    <div dir="auto" className="fm-hand fm-body min-h-0 w-full flex-1 overflow-y-auto whitespace-pre-wrap break-words text-[#6b4350] [overflow-wrap:anywhere]" style={{ fontSize: `calc(var(--pw) * ${size})`, lineHeight: 1.3, marginTop: 'calc(var(--pw) * .02)' }}>{text}</div>
                </div>
            </div>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Aref+Ruqaa:wght@400;700&display=swap');
                .fm-hand{font-family:'Caveat','Aref Ruqaa','Segoe Script',cursive;font-weight:500}
                .fm-body{scrollbar-width:thin;scrollbar-color:#e3a9bb transparent}
                .fm-paper{filter:drop-shadow(0 20px 28px rgba(60,28,40,.42))}
            `}</style>
        </div>,
        document.body,
    );
}

const ICONS: Record<SmartNotificationKind, LucideIcon> = {
    appointment: CalendarDays,
    'future-message': MailOpen,
    'month-plan': NotebookPen,
    money: CircleDollarSign,
    overview: Sparkles,
};

export function NotificationsPage() {
    const navigate = useNavigate();
    const [opened, setOpened] = useState<{ text: string; from: FlyFrom | null; notification: SmartNotification } | null>(null);
    const { notifications, loading, error, refresh, markRead } = useSmartNotifications();
    const [lockedNote, setLockedNote] = useState<{ id: string } | null>(null);
    useEffect(() => {
        if (!lockedNote) return;
        const timer = window.setTimeout(() => setLockedNote(null), 4000);
        return () => window.clearTimeout(timer);
    }, [lockedNote]);
    const openNotification = async (notification: SmartNotification, trigger?: HTMLElement | null) => {
        if (notification.kind === 'future-message') {
            // keep the card (and its box) in place until the letter is closed
            const rect = trigger?.querySelector('[data-fm-box]')?.getBoundingClientRect();
            setOpened({ text: notification.message || '', from: rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null, notification });
            return;
        }
        if (isLockedSummary(notification)) {
            setLockedNote({ id: notification.id }); // a new object restarts the 4 seconds
            return;
        }
        await markRead(notification);
        if (notification.href) navigate(notification.href);
    };

    return <main className="relative min-h-screen overflow-hidden bg-[#d4a0ac] px-4 py-6 text-[#493038] sm:px-7 lg:px-10 lg:py-10">
        <div className="pointer-events-none fixed -left-40 -top-36 size-[36rem] rounded-full bg-[#f4d9df]/65 blur-3xl" />
        <div className="relative mx-auto max-w-[1160px]">
            <button type="button" onClick={() => navigate('/home')} className="mb-5 flex min-h-11 items-center gap-2 rounded-2xl border border-white/60 bg-[#fffaf8]/75 px-4 py-3 text-sm font-semibold text-[#744653]"><ChevronLeft className="size-4" />Back to Home</button>
            <section aria-labelledby="notifications-title" className="rounded-[28px] border border-white/70 bg-[#fffaf8]/90 p-5 shadow-xl backdrop-blur-sm sm:p-8">
                <div className="flex items-start justify-between gap-4"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[#efd7dd]"><Bell className="size-5" /></span><div><p className="text-[10px] font-bold uppercase tracking-[.18em]">Notifications</p><h1 id="notifications-title" className="font-serif text-3xl italic">Smart Reminders</h1></div></div><button type="button" onClick={() => void refresh()} disabled={loading} aria-label="Refresh notifications" className="grid size-11 place-items-center rounded-full hover:bg-[#efd7dd]"><RefreshCw className={`size-5 ${loading ? 'animate-spin' : ''}`} /></button></div>
                <div className="mt-7" aria-live="polite" aria-busy={loading}>
                    {loading && <div role="status" className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map(item => <div key={item} className="h-24 animate-pulse rounded-2xl bg-[#ead3d9]/70" />)}<span className="sr-only">Loading notifications…</span></div>}
                    {!loading && error && <div role="alert" className="rounded-2xl bg-[#fdebed] p-4 text-[#7c3340]"><p>{error}</p><button type="button" onClick={() => void refresh()} className="mt-3 min-h-11 rounded-full bg-[#8a5964] px-5 text-white">Try again</button></div>}
                    {!loading && !error && notifications.length === 0 && <div className="rounded-3xl border border-dashed border-[#d9b9c1] px-6 py-12 text-center"><Bell className="mx-auto size-9" /><h2 className="mt-3 font-serif text-2xl italic">You’re all caught up</h2><p className="mt-2 text-sm">New reminders will appear when they become due.</p></div>}
                    {!loading && !error && notifications.length > 0 && <ul className="grid gap-3 md:grid-cols-2">{notifications.map(notification => { const Icon = ICONS[notification.kind]; return <li key={notification.id} className="relative">{lockedNote?.id === notification.id && <div role="status" className="pointer-events-none absolute inset-x-2 bottom-full z-10 mb-2 rounded-2xl bg-[#493038] px-4 py-3 text-center text-white shadow-xl"><strong className="block text-sm">{YEAR_SUMMARY_LOCKED_TITLE}</strong><small className="mt-1 block text-xs">{YEAR_SUMMARY_LOCKED_TEXT}</small></div>}<button type="button" onClick={(event) => void openNotification(notification, event.currentTarget)} className="flex min-h-[92px] w-full items-center gap-3 rounded-2xl border border-[#e7d3d8] bg-[#fffaf8]/85 px-4 py-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:bg-white [&:hover_.fm-box]:-rotate-6 [&:hover_.fm-box]:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#744653]"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#efd7dd]"><Icon className="size-5" /></span><span className="min-w-0 flex-1"><strong className="block break-words text-sm">{notification.title}</strong><small className="mt-1 block break-words text-xs">{notification.detail}</small></span>{notification.kind === 'future-message' ? <img data-fm-box src={letterBox} alt="" draggable={false} className="fm-box transition-transform duration-300 size-[52px] shrink-0 object-contain drop-shadow-[0_4px_5px_rgba(80,45,25,.35)]" /> : <ChevronRight className="size-4 shrink-0" />}</button></li>; })}</ul>}
                </div>
            </section>
        </div>
        {opened && <FutureMessageModal text={opened.text} from={opened.from} onClose={() => { void markRead(opened.notification); setOpened(null); }} />}
    </main>;
}