import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import calendarBackground from './calendar-background.png';

type CalendarVariables = CSSProperties & Record<`--${string}`, string | number>;

type Appointment = {
    id: string;
    title: string;
    appointmentDate: string;
    appointmentTime: string | null;
};

type MonthCalendarProps = {
    /** Whether the calendar is requested to be open. The open / close animation is handled inside. */
    open: boolean;
    /** Any date inside the month to show. The page owns this value and changes it through onMoveMonth. */
    month: Date;
    /** The user asked to close the calendar (backdrop, Escape, or a day was picked). */
    onClose: () => void;
    /** Called once the closing animation has finished. */
    onClosed?: () => void;
    /** Called when a day is picked, before the appointment window opens. */
    onChooseDate?: (date: Date) => void;
    onMoveMonth: (offset: number) => void;
    onError?: (message: string) => void;
    locale?: string;
    previousMonthLabel?: string;
    nextMonthLabel?: string;
};

const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Allura&display=swap';
const EXIT_ANIMATION_MS = 240;
const SWIPE_THRESHOLD_PX = 52;

const CALENDAR_CSS = `
@keyframes mcal-day-fly-in {
    0% { opacity: 0; transform: translate3d(var(--fly-x), var(--fly-y), 0) rotate(var(--fly-r)) scale(.35); filter: blur(7px); }
    65% { opacity: 1; transform: translate3d(0, -3px, 0) rotate(0) scale(1.07); filter: blur(0); }
    100% { opacity: 1; transform: translate3d(0, 0, 0) rotate(0) scale(1); filter: blur(0); }
}
@keyframes mcal-wash-in {
    from { opacity: 0; transform: scale(.9) rotate(-1.2deg); }
    to { opacity: 1; transform: scale(1) rotate(0); }
}
.mcal-page {
    position: relative;
    aspect-ratio: 736 / 950;
    width: min(94vw, 600px, calc(88dvh * .775));
    container-type: inline-size;
    background: transparent;
    overflow: visible;
    pointer-events: none;
    touch-action: pan-y;
}
.mcal-page * { box-sizing: border-box; }
/* only the pink shape and the day grid take presses, so pressing anywhere else closes the calendar */
.mcal-page .mcal-blob, .mcal-page .mcal-grid { pointer-events: auto; }
.mcal-blob {
    position: absolute; left: 5%; top: 21%; width: 90%; height: var(--blob-h);
    container-type: size; pointer-events: none; user-select: none;
}
.mcal-blob img {
    position: absolute; left: 50%; top: 50%; width: 104cqh; height: 122cqw; max-width: none;
    object-fit: fill; transform: translate(calc(-50% - 1.9cqw), -50%) rotate(90deg);
}
.mcal-title {
    position: absolute; left: 0; right: 0; top: 11.5%; margin: 0; text-align: center; white-space: nowrap;
    font-family: 'Allura', 'Brittany Signature', 'Segoe Script', cursive; font-weight: 400; line-height: 1;
    color: #000; font-size: calc(var(--title-size) * 1cqw); letter-spacing: -.01em; text-shadow: .02em 0 0 #000;
    pointer-events: none;
}
.mcal-year {
    position: absolute; left: 0; right: 0; top: 28.4%; margin: 0; text-align: center;
    font-family: 'Roboto', system-ui, sans-serif; font-weight: 500; color: #000; font-size: 5.4cqw; line-height: 1;
    pointer-events: none;
}
.mcal-weekdays {
    position: absolute; left: 16.25%; width: 67.5%; top: 34%; display: grid; grid-template-columns: repeat(7, 1fr);
    text-align: center; font-family: 'Roboto', system-ui, sans-serif; font-weight: 700; color: #000;
    font-size: 4.6cqw; line-height: 1; pointer-events: none;
}
.mcal-grid {
    position: absolute; left: 16.25%; width: 67.5%; top: 38.3%; height: 45%; display: flex; flex-direction: column;
}
.mcal-week {
    flex: 0 0 calc(100% / 6); display: grid; grid-template-columns: repeat(7, 1fr);
    align-items: center; justify-items: center;
}
.mcal-blank { width: 100%; }
.mcal-cell {
    position: relative; display: grid; place-items: center; width: 100%; aspect-ratio: 1; max-height: 100%;
    font-family: 'Roboto', system-ui, sans-serif; font-weight: 400; font-size: 4.7cqw; line-height: 1; color: #000;
    border-radius: 999px; background: none; border: 0; padding: 0; cursor: pointer; outline: none; opacity: 0;
    animation: mcal-day-fly-in 720ms cubic-bezier(.2, .8, .2, 1) forwards; animation-delay: var(--delay);
    transition: background-color .2s, box-shadow .2s;
}
.mcal-cell:hover { background: rgba(255, 255, 255, .4); }
.mcal-cell:focus-visible { box-shadow: 0 0 0 2px #6a424a; }
.mcal-cell.has-appt {
    background: #b24f66; color: #fff; font-weight: 700; box-shadow: 0 5px 13px rgba(116, 55, 68, .28);
}
.mcal-cell.has-appt::after {
    content: ''; position: absolute; bottom: 12%; width: .9cqw; height: .9cqw; border-radius: 50%; background: #fff;
}
.mcal-month-nav {
    position: absolute; left: 1.5%; right: 1.5%; top: 11.5%; height: calc(var(--title-size) * 1cqw); z-index: 4;
    display: flex; align-items: center; justify-content: space-between; pointer-events: none;
}
.mcal-month-arrow {
    pointer-events: auto; display: grid; place-items: center; width: max(34px, 6.4cqw); height: max(34px, 6.4cqw);
    border: 0; border-radius: 50%; background: rgba(255, 255, 255, .58); color: #68424d;
    box-shadow: 0 8px 20px rgba(58, 34, 44, .20); touch-action: manipulation;
    transition: transform .2s, background-color .2s;
}
.mcal-month-arrow:hover { transform: translateY(-1px); background: rgba(255, 255, 255, .9); }
.mcal-month-arrow:focus-visible { outline: 2px solid #6a424a; outline-offset: 2px; }

/* ---- add-appointment window ---- */
@keyframes appt-wash-in { from { opacity: 0; transform: translateY(18px) scale(.92) rotate(-1.2deg); } to { opacity: 1; transform: none; } }
.appt-page { position: relative; aspect-ratio: 736 / 950; width: min(94vw, 460px, calc(88dvh * .775)); container-type: inline-size; overflow: visible; animation: appt-wash-in .5s cubic-bezier(.2, .8, .2, 1) both; }
.appt-page * { box-sizing: border-box; }
.appt-blob { position: absolute; left: 3.5%; top: 12%; width: 93%; height: 74%; container-type: size; pointer-events: none; user-select: none; }
.appt-blob img { position: absolute; left: 50%; top: 50%; width: 104cqh; height: 122cqw; max-width: none; object-fit: fill; transform: translate(calc(-50% - 1.9cqw), -50%) rotate(90deg); }
.appt-title { position: absolute; left: 0; right: 0; top: 3%; margin: 0; text-align: center; white-space: nowrap; font-family: 'Allura', 'Brittany Signature', 'Segoe Script', cursive; font-weight: 400; line-height: 1; color: #000; font-size: 13cqw; letter-spacing: -.01em; text-shadow: .02em 0 0 #000; }
.appt-date { position: absolute; left: 0; right: 0; top: 25.5%; margin: 0; text-align: center; font-family: 'Roboto', system-ui, sans-serif; font-weight: 500; color: #000; font-size: 4.4cqw; line-height: 1; }
.appt-form { position: absolute; left: 21%; width: 58%; top: 34.5%; display: flex; flex-direction: column; gap: 4.6cqw; font-family: 'Roboto', system-ui, sans-serif; color: #000; }
.appt-field { display: flex; flex-direction: column; gap: 1.8cqw; font-size: 3.5cqw; font-weight: 700; line-height: 1; }
.appt-field small { font-weight: 400; font-size: 3cqw; opacity: .7; }
.appt-input { width: 100%; height: 8.6cqw; padding: 0 4cqw; border: max(1.5px, .4cqw) solid rgba(178, 79, 102, .6); border-radius: 999px; background: rgba(255, 255, 255, .62); color: #2a1a1e; font: 400 3.7cqw 'Roboto', system-ui, sans-serif; outline: none; transition: background-color .2s, box-shadow .2s; }
.appt-input::placeholder { color: rgba(42, 26, 30, .45); }
.appt-input:focus { background: rgba(255, 255, 255, .9); box-shadow: 0 0 0 max(2px, .6cqw) rgba(178, 79, 102, .3); }
.appt-save { margin-top: 1.4cqw; height: 9.4cqw; border: 0; border-radius: 999px; background: #b24f66; color: #fff; font: 700 3.8cqw 'Roboto', system-ui, sans-serif; box-shadow: 0 5px 13px rgba(116, 55, 68, .28); cursor: pointer; transition: transform .2s, opacity .2s; }
.appt-save:hover:not(:disabled) { transform: translateY(-1px); }
.appt-save:disabled { opacity: .5; cursor: default; }
.appt-error { margin: 0; text-align: center; font-size: 3.2cqw; font-weight: 500; color: #8d2a3f; }
.appt-close { position: absolute; right: 3.2%; top: 2.6%; z-index: 5; display: grid; place-items: center; width: max(36px, 8cqw); height: max(36px, 8cqw); border-radius: 50%; color: #493337; background: rgba(255, 255, 255, .55); border: 0; cursor: pointer; transition: background-color .2s; }
.appt-close:hover { background: rgba(255, 255, 255, .9); }
/* day list window: only the pink shape and its content take clicks, so pressing anywhere else closes it */
.appt-day { pointer-events: none; }
.appt-day .appt-blob, .appt-day .appt-form { pointer-events: auto; }
@keyframes appt-item-in { from { opacity: 0; transform: translateY(12px) scale(.94); } to { opacity: 1; transform: none; } }
.appt-list { display: flex; flex-direction: column; gap: 2.6cqw; max-height: 44cqw; overflow-y: auto; margin: 0; padding: .6cqw .8cqw 1.2cqw; list-style: none; scrollbar-width: thin; scrollbar-color: rgba(178, 79, 102, .55) transparent; }
.appt-item {
    display: flex; align-items: center; gap: 3cqw; margin: 0; padding: 2.4cqw 3.6cqw 2.4cqw 2.4cqw;
    border: max(1.5px, .4cqw) solid #d9a3b0; border-radius: 6cqw; background: #fffaf7;
    box-shadow: 0 4px 12px rgba(116, 55, 68, .18); color: #3a222c; opacity: 0;
    animation: appt-item-in .45s cubic-bezier(.2, .8, .2, 1) forwards; animation-delay: calc(120ms + var(--i, 0) * 70ms);
}
.appt-item-num { flex: none; display: grid; place-items: center; width: 7cqw; height: 7cqw; border-radius: 50%; background: #a86272; color: #fff; font: 700 3.5cqw 'Roboto', system-ui, sans-serif; line-height: 1; box-shadow: 0 3px 8px rgba(116, 55, 68, .16); }
.appt-item-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1cqw; }
.appt-item-title { margin: 0; font-size: 3.9cqw; font-weight: 700; line-height: 1.2; color: #3a222c; overflow-wrap: anywhere; }
.appt-item-time { align-self: flex-start; margin: 0; padding: .9cqw 2.2cqw; border-radius: 999px; background: #f6dde3; color: #8d2a3f; font-size: 3cqw; font-weight: 700; line-height: 1; }
.appt-add {
    display: flex; align-items: center; justify-content: center; gap: 2.4cqw; height: 9.8cqw;
    border: max(1.5px, .4cqw) dashed #a86272; border-radius: 999px; background: #fffaf7; color: #7a3f4d;
    font: 700 3.6cqw 'Roboto', system-ui, sans-serif; cursor: pointer; outline: none;
    transition: transform .4s cubic-bezier(.22, .61, .36, 1), background-color .4s ease, color .4s ease, box-shadow .4s ease, border-color .4s ease;
}
.appt-add-icon { display: grid; place-items: center; width: 5.6cqw; height: 5.6cqw; border-radius: 50%; background: #a86272; color: #fff; transition: transform .5s cubic-bezier(.22, .61, .36, 1), background-color .4s ease, color .4s ease; }
.appt-add-icon svg { width: 3.4cqw; height: 3.4cqw; }
.appt-add:hover, .appt-add:focus-visible { transform: translateY(-1px); background: #8e4559; border-color: #8e4559; color: #fff; box-shadow: 0 6px 14px rgba(116, 55, 68, .26); }
.appt-add:hover .appt-add-icon, .appt-add:focus-visible .appt-add-icon { transform: rotate(90deg); background: #fff; color: #8e4559; }
.appt-add:active { transform: scale(.97); }

@media (prefers-reduced-motion: reduce) {
    .mcal-cell { opacity: 1; animation: none; }
    .mcal-page { animation: none !important; }
    .appt-page { animation: none; }
    .appt-item { opacity: 1; animation: none; }
}
`;

/** Injects the fonts and styles into <head> once, no matter how many times the calendar opens. */
function ensureCalendarAssets() {
    if (typeof document === 'undefined') return;

    let link = document.getElementById('allura-roboto-fonts') as HTMLLinkElement | null;
    if (!link) {
        link = document.createElement('link');
        link.id = 'allura-roboto-fonts';
        link.rel = 'stylesheet';
        document.head.appendChild(link);
    }
    // also picks up a font added to the list after an older version already put the link in <head>
    if (link.href !== FONTS_URL) link.href = FONTS_URL;

    let style = document.getElementById('mcal-styles') as HTMLStyleElement | null;
    if (!style) {
        style = document.createElement('style');
        style.id = 'mcal-styles';
        document.head.appendChild(style);
    }
    // also refreshes styles left in <head> by an older version of this file (hot reload)
    if (style.textContent !== CALENDAR_CSS) style.textContent = CALENDAR_CSS;
}

// fly-in start offsets for the day cells: [x, y, rotation]
const FLY_DIRECTIONS = [
    ['-45px', '-38px', '-10deg'],
    ['18px', '-50px', '8deg'],
    ['48px', '-22px', '12deg'],
    ['-52px', '15px', '-8deg'],
    ['12px', '46px', '9deg'],
    ['42px', '28px', '-7deg'],
] as const;

// the first Sunday of 2023 is used only to generate localized weekday names
const SUNDAY = new Date(2023, 0, 1);

function dateKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Month names get a smaller font as they get longer, so they always fit the page width. */
function titleSizeFor(monthName: string) {
    if (monthName.length >= 9) return 15; // September
    if (monthName.length >= 7) return 18; // November, February
    return 22;
}

export function MonthCalendar({
    open,
    month,
    onClose,
    onClosed,
    onChooseDate,
    onMoveMonth,
    onError,
    locale = 'en',
    previousMonthLabel = 'Previous month',
    nextMonthLabel = 'Next month',
}: MonthCalendarProps) {
    const dialogRef = useRef<HTMLElement | null>(null);
    const swipeStartX = useRef<number | null>(null);
    const swiped = useRef(false);
    const wasOpen = useRef(false);

    // the calendar stays mounted while it plays its closing animation
    const [mounted, setMounted] = useState(open);
    if (open && !mounted) setMounted(true);
    const [visible, setVisible] = useState(false);

    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [appointmentTitle, setAppointmentTitle] = useState('');
    const [appointmentTime, setAppointmentTime] = useState('');
    const [formOpen, setFormOpen] = useState(false);
    const [dayOpen, setDayOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    // keep the latest callbacks without re-running effects when the parent passes inline functions
    const onCloseRef = useRef(onClose);
    const onClosedRef = useRef(onClosed);
    const onErrorRef = useRef(onError);
    useEffect(() => {
        onCloseRef.current = onClose;
        onClosedRef.current = onClosed;
        onErrorRef.current = onError;
    }, [onClose, onClosed, onError]);

    // true while the day list or the form is on top of the calendar; the calendar's own Escape / Tab handling steps aside then
    const windowsOpenRef = useRef(false);
    useEffect(() => {
        windowsOpenRef.current = dayOpen || formOpen;
    }, [dayOpen, formOpen]);

    // runs before paint so nothing flashes unstyled
    useLayoutEffect(() => {
        ensureCalendarAssets();
    }, []);

    // open / close animation
    useEffect(() => {
        if (open) {
            wasOpen.current = true;
            const frame = window.requestAnimationFrame(() => setVisible(true));
            return () => window.cancelAnimationFrame(frame);
        }
        if (!wasOpen.current) return;
        setVisible(false);
        const timer = window.setTimeout(() => {
            wasOpen.current = false;
            setMounted(false);
            onClosedRef.current?.();
        }, EXIT_ANIMATION_MS);
        return () => window.clearTimeout(timer);
    }, [open]);

    const loadAppointments = useCallback(async () => {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.user) return;
        const { data, error: loadError } = await supabase
            .from('calendar_appointments')
            .select('id, title, appointment_date, appointment_time')
            .eq('user_id', session.user.id)
            .order('appointment_date', { ascending: true });
        if (loadError) {
            onErrorRef.current?.(loadError.message);
            return;
        }
        setAppointments((data ?? []).map((item) => ({
            id: item.id,
            title: item.title,
            appointmentDate: item.appointment_date,
            appointmentTime: item.appointment_time,
        })));
    }, []);

    // load on mount, and again whenever another calendar on the page saves an appointment
    useEffect(() => {
        void loadAppointments();
        const reload = () => void loadAppointments();
        window.addEventListener('appointments-changed', reload);
        return () => window.removeEventListener('appointments-changed', reload);
    }, [loadAppointments]);

    // refresh every time the calendar opens, so it never shows an old list
    useEffect(() => {
        if (open) void loadAppointments();
    }, [open, loadAppointments]);

    const appointmentDates = useMemo(
        // slice(0, 10) also accepts full ISO strings such as 2026-11-20T09:00:00Z
        () => new Set(appointments.map((item) => item.appointmentDate.slice(0, 10))),
        [appointments],
    );

    const year = month.getFullYear();
    const monthIndex = month.getMonth();

    // the month as a list of cells: blanks before the 1st, then every day
    const days = useMemo(() => {
        const cells: Array<Date | null> = Array.from({ length: new Date(year, monthIndex, 1).getDay() }, () => null);
        for (let day = 1; day <= new Date(year, monthIndex + 1, 0).getDate(); day += 1) {
            cells.push(new Date(year, monthIndex, day));
        }
        return cells;
    }, [year, monthIndex]);

    const weekdays = useMemo(() => {
        const short = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
        const full = new Intl.DateTimeFormat(locale, { weekday: 'long' });
        return Array.from({ length: 7 }, (_, i) => {
            const date = new Date(SUNDAY.getFullYear(), SUNDAY.getMonth(), SUNDAY.getDate() + i);
            return { short: short.format(date), full: full.format(date) };
        });
    }, [locale]);

    // split into weeks of exactly 7 cells so every day stays under its own weekday column
    const weeks = useMemo(() => {
        const rows: Array<Array<Date | null>> = [];
        for (let i = 0; i < days.length; i += 7) {
            const week = days.slice(i, i + 7);
            while (week.length < 7) week.push(null);
            if (week.some(Boolean)) rows.push(week);
        }
        return rows;
    }, [days]);

    // order of each real day (blanks excluded) so the fly-in animation is evenly staggered
    const orderByKey = useMemo(() => {
        const order = new Map<string, number>();
        let count = 0;
        for (const date of days) {
            if (date) order.set(dateKey(date), count++);
        }
        return order;
    }, [days]);

    // focus management: move focus into the dialog, trap Tab, close on Escape, restore focus on close
    useEffect(() => {
        if (!open) return;

        const previouslyFocused = document.activeElement as HTMLElement | null;
        dialogRef.current?.focus({ preventScroll: true });

        const onKeyDown = (event: KeyboardEvent) => {
            if (windowsOpenRef.current) return;
            if (event.key === 'Escape') {
                onCloseRef.current();
                return;
            }
            if (event.key !== 'Tab') return;

            const dialog = dialogRef.current;
            if (!dialog) return;
            const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled])'));
            if (focusable.length === 0) {
                event.preventDefault();
                dialog.focus();
                return;
            }

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;

            if (!dialog.contains(active)) {
                event.preventDefault();
                first.focus();
            } else if (event.shiftKey && (active === first || active === dialog)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            // give focus back only if it is still inside the calendar; the appointment form takes it when a day was picked
            const active = document.activeElement;
            if (!active || active === document.body || dialogRef.current?.contains(active)) {
                previouslyFocused?.focus?.({ preventScroll: true });
            }
        };
    }, [open]);

    // Escape closes the appointment windows too
    useEffect(() => {
        if (!dayOpen && !formOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setDayOpen(false);
            setFormOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [dayOpen, formOpen]);

    function startSwipe(event: ReactPointerEvent<HTMLElement>) {
        swipeStartX.current = event.clientX;
        swiped.current = false;
    }

    function finishSwipe(event: ReactPointerEvent<HTMLElement>) {
        const start = swipeStartX.current;
        swipeStartX.current = null;
        if (start === null) return;
        const distance = event.clientX - start;
        if (Math.abs(distance) < SWIPE_THRESHOLD_PX) return;
        // remembered so the click that follows this gesture does not also pick a day
        swiped.current = true;
        onMoveMonth(distance < 0 ? 1 : -1);
    }

    function handleDayClick(date: Date) {
        if (swiped.current) {
            swiped.current = false;
            return;
        }
        const key = dateKey(date);
        // the calendar stays open behind the window, so closing or saving brings you straight back to it
        onChooseDate?.(date);
        setSelectedDate(key);
        setAppointmentTitle('');
        setAppointmentTime('');
        setFormError('');
        const hasAppointments = appointmentDates.has(key);
        setDayOpen(hasAppointments);
        setFormOpen(!hasAppointments);
    }

    function openAdditionalAppointment() {
        setAppointmentTitle('');
        setAppointmentTime('');
        setFormError('');
        setDayOpen(false);
        setFormOpen(true);
    }

    async function saveAppointment(event: FormEvent) {
        event.preventDefault();
        const title = appointmentTitle.trim();
        if (!title || !selectedDate || saving) return;
        setSaving(true);
        setFormError('');
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.user) {
            setFormError(sessionError?.message ?? 'Your session has expired. Please log in again.');
            setSaving(false);
            return;
        }
        const { data, error: insertError } = await supabase
            .from('calendar_appointments')
            .insert({ user_id: session.user.id, title, appointment_date: selectedDate, appointment_time: appointmentTime || null })
            .select('id, title, appointment_date, appointment_time')
            .single();
        if (insertError || !data) {
            setFormError(insertError?.message ?? 'Could not save the appointment.');
            setSaving(false);
            return;
        }
        setAppointments((current) => [...current, {
            id: data.id,
            title: data.title,
            appointmentDate: data.appointment_date,
            appointmentTime: data.appointment_time,
        }]);
        // other pages (home, day view) listen for this to refresh their own lists
        window.dispatchEvent(new Event('appointments-changed'));
        // saved: just go back to the calendar
        setFormOpen(false);
        setAppointmentTitle('');
        setAppointmentTime('');
        setSaving(false);
    }

    const monthName = month.toLocaleDateString(locale, { month: 'long' });
    const titleSize = titleSizeFor(monthName);
    const blobHeight = weeks.length >= 6 ? 68 : 61;
    const selectedDay = selectedDate ? new Date(`${selectedDate}T00:00:00`) : null;
    const dayAppointments = selectedDate ? appointments.filter((item) => item.appointmentDate.slice(0, 10) === selectedDate) : [];

    return (
        <>
            {mounted && createPortal(
                <div
                    className={`fixed inset-0 z-[9999] grid place-items-center overflow-hidden bg-[#3a222c]/55 p-2 backdrop-blur-md transition-opacity duration-300 sm:p-4 ${visible ? 'opacity-100' : 'opacity-0'}`}
                    // close only when the backdrop itself is pressed, never when the press comes from inside the calendar
                    onPointerDown={(event) => {
                        if (event.target === event.currentTarget) onClose();
                    }}
                >
                    <section
                        ref={dialogRef}
                        tabIndex={-1}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="month-calendar-title"
                        className={`pointer-events-none outline-none transition-all duration-500 ease-out ${visible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-8 scale-95 opacity-0'}`}
                        onPointerDown={startSwipe}
                        onPointerUp={finishSwipe}
                        onPointerCancel={() => {
                            swipeStartX.current = null;
                        }}
                    >
                        <div
                            className="mcal-page"
                            style={{
                                '--title-size': titleSize,
                                '--blob-h': `${blobHeight}%`,
                                animation: visible ? 'mcal-wash-in 650ms cubic-bezier(.2,.8,.2,1) both' : undefined,
                            } as CalendarVariables}
                        >
                            <div className="mcal-blob" aria-hidden="true">
                                <img src={calendarBackground} alt="" draggable={false} />
                            </div>

                            <div className="mcal-month-nav">
                                <button type="button" className="mcal-month-arrow" aria-label={previousMonthLabel} onClick={() => onMoveMonth(-1)}>
                                    <ChevronLeft className="size-5" />
                                </button>
                                <button type="button" className="mcal-month-arrow" aria-label={nextMonthLabel} onClick={() => onMoveMonth(1)}>
                                    <ChevronRight className="size-5" />
                                </button>
                            </div>

                            <h2 id="month-calendar-title" className="mcal-title">{monthName}</h2>
                            <p className="mcal-year">{year}</p>

                            <div className="mcal-weekdays">
                                {weekdays.map((day, index) => (
                                    <span key={index} aria-label={day.full} title={day.full}>{day.short}</span>
                                ))}
                            </div>

                            <div className="mcal-grid">
                                {weeks.map((week, weekIndex) => (
                                    <div key={weekIndex} className="mcal-week">
                                        {week.map((date, cellIndex) => {
                                            if (!date) {
                                                return <span key={`empty-${weekIndex}-${cellIndex}`} className="mcal-blank" aria-hidden="true" />;
                                            }

                                            const key = dateKey(date);
                                            const filled = appointmentDates.has(key);
                                            const order = orderByKey.get(key) ?? 0;
                                            const [flyX, flyY, flyR] = FLY_DIRECTIONS[order % FLY_DIRECTIONS.length];
                                            const accessibleDate = date.toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' });

                                            return (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    onClick={() => handleDayClick(date)}
                                                    aria-label={`${accessibleDate}${filled ? ', has appointments' : ''}`}
                                                    className={`mcal-cell ${filled ? 'has-appt' : ''}`}
                                                    style={{
                                                        '--delay': `${120 + order * 42}ms`,
                                                        '--fly-x': flyX,
                                                        '--fly-y': flyY,
                                                        '--fly-r': flyR,
                                                    } as CalendarVariables}
                                                >
                                                    {date.getDate()}
                                                </button>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>
                </div>,
                document.body,
            )}

            {dayOpen && selectedDay && createPortal(
                <div className="fixed inset-0 z-[10000] grid place-items-center overflow-hidden bg-[#3a222c]/55 p-2 backdrop-blur-md sm:p-4" onPointerDown={() => setDayOpen(false)}>
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="appointments-day-title"
                        className="appt-page appt-day"
                        onPointerDown={(event) => event.stopPropagation()}
                    >
                        <div className="appt-blob" aria-hidden="true"><img src={calendarBackground} alt="" draggable={false} /></div>
                        <h2 id="appointments-day-title" className="appt-title">Appointments</h2>
                        <p className="appt-date">{selectedDay.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                        <div className="appt-form">
                            <ol className="appt-list">
                                {dayAppointments.map((item, index) => (
                                    <li key={item.id} className="appt-item" style={{ '--i': index } as CalendarVariables}>
                                        <span className="appt-item-num" aria-hidden="true">{index + 1}</span>
                                        <div className="appt-item-body">
                                            <p className="appt-item-title">{item.title}</p>
                                            {item.appointmentTime && <p className="appt-item-time">{item.appointmentTime.slice(0, 5)}</p>}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                            <button type="button" onClick={openAdditionalAppointment} className="appt-add">
                                <span className="appt-add-icon" aria-hidden="true"><Plus strokeWidth={3} /></span>
                                Add another appointment
                            </button>
                        </div>
                    </section>
                </div>,
                document.body,
            )}

            {formOpen && selectedDay && createPortal(
                <div className="fixed inset-0 z-[10001] grid place-items-center overflow-hidden bg-[#3a222c]/55 p-2 backdrop-blur-md sm:p-4" onPointerDown={() => setFormOpen(false)}>
                    <form
                        onSubmit={saveAppointment}
                        onPointerDown={(event) => event.stopPropagation()}
                        className="appt-page"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="appointment-form-title"
                    >
                        <div className="appt-blob" aria-hidden="true"><img src={calendarBackground} alt="" draggable={false} /></div>
                        <button type="button" onClick={() => setFormOpen(false)} aria-label="Close" className="appt-close"><X className="size-4" /></button>
                        <h2 id="appointment-form-title" className="appt-title">Add appointment</h2>
                        <p className="appt-date">{selectedDay.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
                        <div className="appt-form">
                            <label className="appt-field">Appointment
                                <input autoFocus required value={appointmentTitle} onChange={(event) => setAppointmentTitle(event.target.value)} placeholder="Appointment name" className="appt-input" />
                            </label>
                            <label className="appt-field">
                                <span>Time <small>(optional)</small></span>
                                <input type="time" value={appointmentTime} onChange={(event) => setAppointmentTime(event.target.value)} className="appt-input" />
                            </label>
                            {formError && <p role="alert" className="appt-error">{formError}</p>}
                            <button type="submit" disabled={saving || !appointmentTitle.trim()} className="appt-save">{saving ? 'Saving...' : 'Save appointment'}</button>
                        </div>
                    </form>
                </div>,
                document.body,
            )}
        </>
    );
}
