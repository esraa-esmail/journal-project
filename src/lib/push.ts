import { supabase } from './supabase';

// The PUBLIC key is safe to keep in the app (the private one lives only in Supabase).
export const VAPID_PUBLIC_KEY = 'BO1HcvrOLhqhIEC0qdV_bx-cSplqgtb_xDE9kAH-KHrBAjGriE0GlYgOBQhl6llDQ8CMqGD_jyXA5zgSz5_qF9Y';

export type AppointmentWhen = 'day_before' | 'morning' | 'hour_before';
export type AwayAfter = '1d' | '2d' | '3d' | '7d';
export type NotificationPrefs = {
    appointments: boolean;
    appointmentWhen: AppointmentWhen;
    month: boolean;
    away: boolean;
    awayAfter: AwayAfter;
    time: string;
    daily: boolean;
    dailyTime: string;
};

export const DEFAULT_PREFS: NotificationPrefs = { appointments: true, appointmentWhen: 'day_before', month: true, away: true, awayAfter: '3d', time: '09:00', daily: false, dailyTime: '22:00' };

// ---------------------------------------------------------------- this device

/** 'ios-install': iPhone/iPad where the app is not added to the Home Screen yet (notifications only work from there). */
export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

function isIOS(): boolean {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isInstalledApp(): boolean {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function pushSupported(): boolean {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function keyToBytes(base64Url: string) {
    const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
    const raw = window.atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(raw.length));
    for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
    return bytes;
}

export async function getPushState(): Promise<PushState> {
    if (isIOS() && !isInstalledApp()) return 'ios-install';
    if (!pushSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager.getSubscription();
        return subscription && Notification.permission === 'granted' ? 'on' : 'off';
    } catch {
        return 'off';
    }
}

/** Asks for permission, subscribes this device, and saves it in Supabase. Throws an Error with a readable message. */
export async function enablePush(): Promise<void> {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Notifications were not allowed on this device.');

    // in `npm run dev` there is no service worker, so waiting for it would never end
    const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => { window.setTimeout(() => reject(new Error('The app is not ready for notifications yet. Open the live app and try again.')), 8000); }),
    ]);

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) });
    }

    await saveSubscription(subscription);
}

async function saveSubscription(subscription: PushSubscription): Promise<void> {
    const json = subscription.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!json.endpoint || !p256dh || !auth) throw new Error('This device did not give back what is needed for notifications.');

    const { error } = await supabase.rpc('register_push_subscription', {
        p_endpoint: json.endpoint,
        p_p256dh_key: p256dh,
        p_auth_key: auth,
        p_user_agent: navigator.userAgent,
    });
    if (error) throw new Error(error.message);
}

/** Makes sure the server knows about this device (repairs it if the saved copy is missing). */
export async function syncPushSubscription(): Promise<void> {
    if (!pushSupported() || Notification.permission !== 'granted') return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await saveSubscription(subscription);
}

export async function disablePush(): Promise<void> {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
    if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- the reminder choices

type SettingsRow = {
    appointments: boolean;
    appointment_when: AppointmentWhen;
    month: boolean;
    away: boolean;
    away_after: AwayAfter;
    send_time: string;
    daily: boolean | null;
    daily_time: string | null;
};

export async function loadRemoteSettings(): Promise<NotificationPrefs | null> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase
        .from('notification_settings')
        .select('appointments,appointment_when,month,away,away_after,send_time,daily,daily_time')
        .eq('user_id', user.id)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as SettingsRow;
    return {
        appointments: row.appointments,
        appointmentWhen: row.appointment_when,
        month: row.month,
        away: row.away,
        awayAfter: row.away_after,
        time: (row.send_time || DEFAULT_PREFS.time).slice(0, 5),
        daily: row.daily ?? DEFAULT_PREFS.daily,
        dailyTime: (row.daily_time || DEFAULT_PREFS.dailyTime).slice(0, 5),
    };
}

export async function saveRemoteSettings(prefs: NotificationPrefs): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('notification_settings').upsert({
        user_id: user.id,
        appointments: prefs.appointments,
        appointment_when: prefs.appointmentWhen,
        month: prefs.month,
        away: prefs.away,
        away_after: prefs.awayAfter,
        send_time: prefs.time,
        daily: prefs.daily,
        daily_time: prefs.dailyTime,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- test + "last seen"

/** Asks the server to send a test notification to this person's own devices. */
export async function sendTestNotification(): Promise<void> {
    const { data, error } = await supabase.functions.invoke('send-reminders', { body: { action: 'test' } });
    if (error) throw new Error('Could not reach the reminders service. Please try again.');
    const result = data as { sent?: number; error?: string } | null;
    if (!result || !result.sent) throw new Error(result?.error || 'The test notification could not be delivered.');
}

/** Remembers when the app was last opened (used by the "come back" reminder). Never blocks or breaks the app. */
export async function touchLastSeen(): Promise<void> {
    try {
        await supabase.rpc('touch_last_seen', { p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' });
    } catch {
        /* not important */
    }
}
