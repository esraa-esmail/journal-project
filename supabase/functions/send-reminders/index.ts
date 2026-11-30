// Supabase Edge Function: send-reminders
// 1) Every 15 minutes a schedule calls it (header x-cron-secret) and it sends whatever reminders are due.
// 2) The app calls it with the signed-in user's login to send a "test notification" to that user's own devices.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? '';

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
);

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Settings = {
  user_id: string;
  appointments: boolean;
  appointment_when: 'day_before' | 'morning' | 'hour_before';
  month: boolean;
  away: boolean;
  away_after: '1d' | '2d' | '3d' | '7d';
  send_time: string;
  timezone: string;
  last_seen_at: string;
  daily: boolean;
  daily_time: string;
};
type Subscription = { user_id: string; endpoint: string; p256dh_key: string; auth_key: string };
type Appointment = { id: string; user_id: string; title: string; appointment_date: string; appointment_time: string | null };
type FutureMessage = { id: string; user_id: string; open_at: string };
type Message = { key: string; title: string; body: string; url: string };

const MAX_AWAY_REMINDERS = 3; // after this many unanswered come-back reminders we stop nagging

const pad = (value: number) => String(value).padStart(2, '0');
const dayKey = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

function localParts(date: Date, timeZone: string) {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

/** A date and clock time as plain "wall clock" minutes, so two of them can be compared in the user's own time. */
const wallMinutes = (year: number, month: number, day: number, hour: number, minute: number) => Date.UTC(year, month - 1, day, hour, minute) / 60000;

function addDays(key: string, amount: number) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function clockText(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${pad(minute)} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function buildMessages(settings: Settings, now: Date, appointments: Appointment[], plannedMonths: Set<string>): Message[] {
  const local = localParts(now, settings.timezone);
  const today = dayKey(local.year, local.month, local.day);
  const tomorrow = addDays(today, 1);
  const nowWall = wallMinutes(local.year, local.month, local.day, local.hour, local.minute);
  const [sendHour, sendMinute] = (settings.send_time || '09:00').split(':').map(Number);
  const afterSendTime = local.hour * 60 + local.minute >= sendHour * 60 + sendMinute;
  const messages: Message[] = [];

  if (settings.appointments) {
    for (const item of appointments) {
      const when = item.appointment_time ? item.appointment_time.slice(0, 5) : null;
      const detail = when ? `At ${clockText(when)}` : 'Don’t forget it.';
      const base = `${item.id}:${item.appointment_date}`;
      const useMorning = settings.appointment_when === 'morning' || (settings.appointment_when === 'hour_before' && !when);

      if (settings.appointment_when === 'day_before' && item.appointment_date === tomorrow && afterSendTime) {
        messages.push({ key: `appt-daybefore:${base}`, title: `Tomorrow: ${item.title}`, body: detail, url: '/month#month-calendar' });
      } else if (useMorning && item.appointment_date === today && afterSendTime) {
        const [hour, minute] = (when ?? '23:59').split(':').map(Number);
        const start = wallMinutes(local.year, local.month, local.day, hour, minute);
        if (nowWall <= start) messages.push({ key: `appt-morning:${base}`, title: `Today: ${item.title}`, body: detail, url: '/month#month-calendar' });
      } else if (settings.appointment_when === 'hour_before' && when && item.appointment_date === today) {
        const [hour, minute] = when.split(':').map(Number);
        const start = wallMinutes(local.year, local.month, local.day, hour, minute);
        if (start - nowWall > 0 && start - nowWall <= 60) messages.push({ key: `appt-hour:${base}`, title: `Soon: ${item.title}`, body: `Starts at ${clockText(when)}`, url: '/month#month-calendar' });
      }
    }
  }

  if (settings.month && afterSendTime) {
    const monthText = `${local.year}-${pad(local.month)}`;
    const daysInMonth = new Date(Date.UTC(local.year, local.month, 0)).getUTCDate();
    if (local.day === daysInMonth) {
      messages.push({ key: `overview:${monthText}`, title: 'Your month is almost done', body: 'Take a look at your monthly overview and see how far you’ve come.', url: '/month#monthly-overview' });
    }
    if (local.day === 1 && !plannedMonths.has(`${settings.user_id}:${monthText}-01`)) {
      const name = new Date(Date.UTC(local.year, local.month - 1, 1)).toLocaleDateString('en', { month: 'long', timeZone: 'UTC' });
      messages.push({ key: `plan:${monthText}`, title: 'A new month begins', body: `Set up your money tracker and start planning ${name}.`, url: '/month#money-tracker' });
    }
  }

  if (settings.away && afterSendTime) {
    const days = Number.parseInt(settings.away_after, 10) || 3;
    if (now.getTime() - Date.parse(settings.last_seen_at) >= days * 24 * 60 * 60 * 1000) {
      messages.push({ key: `away:${today}`, title: 'Your journal misses you ✨', body: 'Come back and write a little today.', url: '/home' });
    }
  }

  return messages;
}

/** The optional daily journal reminder. Built separately: it is skipped when something else was already sent to this person today. */
function buildDaily(settings: Settings, now: Date): Message | null {
  if (!settings.daily) return null;
  const local = localParts(now, settings.timezone);
  const today = dayKey(local.year, local.month, local.day);
  const [dailyHour, dailyMinute] = (settings.daily_time || '22:00').split(':').map(Number);
  if (local.hour * 60 + local.minute < dailyHour * 60 + dailyMinute) return null;
  const seen = localParts(new Date(settings.last_seen_at), settings.timezone);
  if (dayKey(seen.year, seen.month, seen.day) === today) return null; // already opened the journal today
  return { key: `daily:${today}`, title: 'Time for your journal 🌙', body: 'Take a minute to write about your day.', url: '/home' };
}

/** Future messages whose date has arrived. The message text is never put in the notification, so it stays a surprise. */
function buildFutureMessages(items: FutureMessage[]): Message[] {
  return items.map((item) => ({ key: `future:${item.id}:${item.open_at}`, title: 'A message from your past self 💌', body: 'Your future message is ready to open.', url: '/home' }));
}

let lastDeliveryError = ''; // the most recent reason a notification could not be delivered (shown in the test)

async function deliver(subscriptions: Subscription[], message: Message): Promise<boolean> {
  const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url, tag: message.key });
  let delivered = false;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh_key, auth: subscription.auth_key } },
        payload,
        { TTL: 60 * 60 * 12 },
      );
      delivered = true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // this device removed the app or turned notifications off: forget it
        await admin.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
      } else {
        lastDeliveryError = `${status ?? ''} ${(error as Error).message}`.trim();
        console.error('Push failed', status, (error as Error).message);
      }
    }
  }));
  return delivered;
}

/** Reserves a reminder so it can only ever be sent once. Returns false if it was already sent. */
async function claim(userId: string, key: string): Promise<boolean> {
  const { data, error } = await admin
    .from('push_log')
    .upsert({ user_id: userId, notification_key: key }, { onConflict: 'user_id,notification_key', ignoreDuplicates: true })
    .select('notification_key');
  if (error) {
    console.error('Could not reserve reminder', key, error.message);
    return false;
  }
  return (data ?? []).length > 0;
}

async function runReminders() {
  const now = new Date();
  const [settingsResult, subscriptionsResult] = await Promise.all([
    admin.from('notification_settings').select('user_id,appointments,appointment_when,month,away,away_after,send_time,timezone,last_seen_at,daily,daily_time'),
    admin.from('push_subscriptions').select('user_id,endpoint,p256dh_key,auth_key'),
  ]);
  if (settingsResult.error || subscriptionsResult.error) throw new Error(settingsResult.error?.message ?? subscriptionsResult.error?.message);

  const subscriptionsByUser = new Map<string, Subscription[]>();
  for (const subscription of (subscriptionsResult.data ?? []) as Subscription[]) {
    subscriptionsByUser.set(subscription.user_id, [...(subscriptionsByUser.get(subscription.user_id) ?? []), subscription]);
  }

  const todayUtc = now.toISOString().slice(0, 10);
  const [appointmentsResult, plansResult, futureResult] = await Promise.all([
    admin.from('calendar_appointments').select('id,user_id,title,appointment_date,appointment_time').gte('appointment_date', addDays(todayUtc, -1)).lte('appointment_date', addDays(todayUtc, 2)),
    admin.from('monthly_plans').select('user_id,plan_month').eq('is_planned', true).gte('plan_month', addDays(todayUtc, -40)),
    // due in the last 24 hours and not opened yet
    admin.from('future_messages').select('id,user_id,open_at').is('opened_at', null).lte('open_at', now.toISOString()).gt('open_at', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()),
  ]);
  if (appointmentsResult.error) console.error('Could not read appointments', appointmentsResult.error.message);
  if (plansResult.error) console.error('Could not read monthly plans', plansResult.error.message);

  if (futureResult.error) console.error('Could not read future messages', futureResult.error.message);

  const futureByUser = new Map<string, FutureMessage[]>();
  for (const item of (futureResult.data ?? []) as FutureMessage[]) {
    futureByUser.set(item.user_id, [...(futureByUser.get(item.user_id) ?? []), item]);
  }

  const appointmentsByUser = new Map<string, Appointment[]>();
  for (const item of (appointmentsResult.data ?? []) as Appointment[]) {
    appointmentsByUser.set(item.user_id, [...(appointmentsByUser.get(item.user_id) ?? []), item]);
  }
  const plannedMonths = new Set(((plansResult.data ?? []) as { user_id: string; plan_month: string }[]).map((row) => `${row.user_id}:${row.plan_month}`));

  let usersChecked = 0;
  let sent = 0;
  for (const settings of (settingsResult.data ?? []) as Settings[]) {
    const subscriptions = subscriptionsByUser.get(settings.user_id);
    if (!subscriptions?.length) continue;
    usersChecked += 1;
    try {
      let messages = buildMessages(settings, now, appointmentsByUser.get(settings.user_id) ?? [], plannedMonths);

      if (messages.some((message) => message.key.startsWith('away:'))) {
        const { count } = await admin
          .from('push_log')
          .select('notification_key', { count: 'exact', head: true })
          .eq('user_id', settings.user_id)
          .like('notification_key', 'away:%')
          .gt('sent_at', settings.last_seen_at);
        if ((count ?? 0) >= MAX_AWAY_REMINDERS) messages = messages.filter((message) => !message.key.startsWith('away:'));
      }

      messages.push(...buildFutureMessages(futureByUser.get(settings.user_id) ?? []));

      const daily = buildDaily(settings, now);
      if (daily) {
        // skip it if another reminder (not a daily one) already reached this person since local midnight
        const local = localParts(now, settings.timezone);
        const dayStart = new Date(now.getTime() - (local.hour * 60 + local.minute) * 60000).toISOString();
        const { count: sentToday } = await admin
          .from('push_log')
          .select('notification_key', { count: 'exact', head: true })
          .eq('user_id', settings.user_id)
          .not('notification_key', 'like', 'daily:%')
          .gte('sent_at', dayStart);
        if ((sentToday ?? 0) === 0 && messages.length === 0) messages = [daily];
      }

      for (const message of messages) {
        if (!(await claim(settings.user_id, message.key))) continue;
        if (await deliver(subscriptions, message)) {
          sent += 1;
        } else {
          // nothing reached any device: free the reminder so the next run tries again
          await admin.from('push_log').delete().eq('user_id', settings.user_id).eq('notification_key', message.key);
        }
      }
    } catch (error) {
      console.error('Reminders failed for a user', settings.user_id, (error as Error).message);
    }
  }
  return { usersChecked, sent };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    // 1) the schedule
    if (CRON_SECRET && request.headers.get('x-cron-secret') === CRON_SECRET) {
      return json(await runReminders());
    }

    // 2) a signed-in person asking for a test notification on their own devices
    const authorization = request.headers.get('Authorization') ?? '';
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401);

    const body = await request.json().catch(() => ({})) as { action?: string };
    if (body.action !== 'test') return json({ error: 'Unknown request.' }, 400);

    const { data, error: lookupError } = await admin.from('push_subscriptions').select('user_id,endpoint,p256dh_key,auth_key').eq('user_id', user.id);
    if (lookupError) {
      console.error('Device lookup failed', lookupError.message);
      return json({ sent: 0, error: `The server could not look up your devices (${lookupError.message}).` });
    }
    const subscriptions = (data ?? []) as Subscription[];
    if (!subscriptions.length) {
      const { count: total } = await admin.from('push_subscriptions').select('endpoint', { count: 'exact', head: true });
      return json({ sent: 0, error: `Turn on notifications on this device first. (account ${user.id.slice(0, 8)}, devices saved on the server: ${total ?? 'unknown'})` });
    }
    lastDeliveryError = '';
    const delivered = await deliver(subscriptions, { key: `test:${Date.now()}`, title: 'Test notification', body: 'Notifications are working on this device ✨', url: '/home' });
    return json(delivered ? { sent: 1 } : { sent: 0, error: `The notification could not be delivered${lastDeliveryError ? ` (${lastDeliveryError})` : ''}.` });
  } catch (error) {
    console.error('send-reminders failed', (error as Error).message);
    return json({ error: 'Something went wrong.' }, 500);
  }
});