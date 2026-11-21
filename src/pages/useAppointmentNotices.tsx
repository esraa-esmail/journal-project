import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

type Appointment = {
    id: string;
    date: string; // YYYY-MM-DD
    time: string | null; // HH:MM
    note: string;
    notified: boolean;
};

type AppointmentRow = {
    id: string;
    appointment_date: string;
    appointment_time: string | null;
    note: string;
    notified: boolean;
};

export type AppointmentNotice = { id: string; title: string; detail: string; ringing: boolean };

// Appointments saved without a time ring at this hour of their day.
const DEFAULT_ALERT_TIME = '09:00';
const CHECK_EVERY_MS = 30_000;
const REFRESH_EVERY_MS = 5 * 60_000;

function pad(value: number) {
    return String(value).padStart(2, '0');
}

function toDateKey(date: Date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dueTime(item: Appointment) {
    return new Date(`${item.date}T${item.time ?? DEFAULT_ALERT_TIME}:00`).getTime();
}

function dayLabel(key: string) {
    const todayKey = toDateKey(new Date());
    if (key === todayKey) return 'Today';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (key === toDateKey(tomorrow)) return 'Tomorrow';
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
}

function getAudioContext(ref: { current: AudioContext | null }) {
    if (!ref.current) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ref.current = new Ctor();
    }
    return ref.current;
}

function playAlarm(context: AudioContext) {
    if (context.state === 'suspended') void context.resume();
    for (let beep = 0; beep < 3; beep += 1) {
        const start = context.currentTime + beep * 0.45;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.3, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.4);
    }
}

export function useAppointmentNotices() {
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [ringingIds, setRingingIds] = useState<string[]>([]);
    const [alertsEnabled, setAlertsEnabled] = useState(
        typeof Notification !== 'undefined' && Notification.permission === 'granted',
    );

    const audioContextRef = useRef<AudioContext | null>(null);
    const appointmentsRef = useRef<Appointment[]>([]);
    const handledRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        appointmentsRef.current = appointments;
    }, [appointments]);

    const load = useCallback(async () => {
        const from = new Date();
        from.setDate(from.getDate() - 1);
        const to = new Date();
        to.setDate(to.getDate() + 7);

        const { data, error } = await supabase
            .from('month_appointments')
            .select('id, appointment_date, appointment_time, note, notified')
            .gte('appointment_date', toDateKey(from))
            .lte('appointment_date', toDateKey(to));

        // Never break the Home page because of appointments (e.g. table not created yet)
        if (error) {
            console.warn('Could not load appointments:', error.message);
            return;
        }

        setAppointments(
            ((data ?? []) as AppointmentRow[]).map((row) => ({
                id: row.id,
                date: row.appointment_date,
                time: row.appointment_time ? row.appointment_time.slice(0, 5) : null,
                note: row.note,
                notified: row.notified || handledRef.current.has(row.id),
            })),
        );
    }, []);

    const checkDue = useCallback(() => {
        const now = Date.now();
        const due = appointmentsRef.current.filter(
            (item) => !item.notified && !handledRef.current.has(item.id) && dueTime(item) <= now,
        );
        if (due.length === 0) return;

        due.forEach((item) => handledRef.current.add(item.id));
        const dueIds = due.map((item) => item.id);

        setRingingIds((current) => [...current, ...dueIds]);
        setAppointments((current) => current.map((item) => (dueIds.includes(item.id) ? { ...item, notified: true } : item)));

        try {
            playAlarm(getAudioContext(audioContextRef));
        } catch {
            /* the browser blocked audio until the first click */
        }

        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            due.forEach((item) => {
                new Notification('Appointment reminder', { body: item.note });
            });
        }

        void supabase
            .from('month_appointments')
            .update({ notified: true, updated_at: new Date().toISOString() })
            .in('id', dueIds)
            .then(({ error }) => {
                if (error) console.warn('Could not mark appointment as notified:', error.message);
            });
    }, []);

    useEffect(() => {
        void load();
        const refresh = window.setInterval(() => void load(), REFRESH_EVERY_MS);
        const onFocus = () => void load();
        window.addEventListener('focus', onFocus);
        return () => {
            window.clearInterval(refresh);
            window.removeEventListener('focus', onFocus);
        };
    }, [load]);

    useEffect(() => {
        checkDue();
    }, [appointments, checkDue]);

    useEffect(() => {
        const timer = window.setInterval(checkDue, CHECK_EVERY_MS);
        return () => window.clearInterval(timer);
    }, [checkDue]);

    // The first click anywhere unlocks browser audio so the alarm can play later
    useEffect(() => {
        const unlock = () => {
            try {
                const context = getAudioContext(audioContextRef);
                if (context.state === 'suspended') void context.resume();
            } catch {
                /* ignore */
            }
        };
        window.addEventListener('pointerdown', unlock, { once: true });
        return () => window.removeEventListener('pointerdown', unlock);
    }, []);

    const enableAlerts = useCallback(async () => {
        const context = getAudioContext(audioContextRef);
        await context.resume();
        playAlarm(context);
        if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
            await Notification.requestPermission();
        }
        setAlertsEnabled(true);
    }, []);

    const dismiss = useCallback((id: string) => {
        setRingingIds((current) => current.filter((item) => item !== id));
    }, []);

    const todayKey = toDateKey(new Date());
    const notices: AppointmentNotice[] = appointments
        .filter((item) => item.date >= todayKey || ringingIds.includes(item.id))
        .sort((a, b) => dueTime(a) - dueTime(b))
        .map((item) => ({
            id: item.id,
            title: item.note,
            detail: `${dayLabel(item.date)}${item.time ? ` • ${item.time}` : ''}`,
            ringing: ringingIds.includes(item.id),
        }));

    return { notices, alertsEnabled, enableAlerts, dismiss };
}
