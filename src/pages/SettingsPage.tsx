import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { DEFAULT_PREFS, disablePush, enablePush, getPushState, loadRemoteSettings, saveRemoteSettings, sendTestNotification } from '../lib/push';
import type { AppointmentWhen, AwayAfter, NotificationPrefs, PushState } from '../lib/push';
// same background picture as the Money Tracker and the "choose goals" window
import modalBackdrop from './week-modal-bg.jpg';

type Prefs = NotificationPrefs;

const PREFS_KEY = 'notification-settings';

const APPOINTMENT_OPTIONS: [AppointmentWhen, string][] = [['day_before', 'The day before'], ['morning', 'That morning'], ['hour_before', '1 hour before']];
const AWAY_OPTIONS: [AwayAfter, string][] = [['1d', '1 day'], ['2d', '2 days'], ['3d', '3 days'], ['7d', '1 week']];
// the same uneven "thought bubble" outlines the Money Tracker uses
const BLOBS = ['30px 22px 32px 24px', '24px 32px 22px 30px', '28px 24px 30px 34px', '34px 26px 24px 30px'];

function loadPrefs(): Prefs {
    try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
    } catch {
        return DEFAULT_PREFS;
    }
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
    return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-7 w-12 shrink-0 rounded-full shadow-[inset_0_2px_4px_rgba(0,0,0,.15),0_3px_6px_rgba(120,50,80,.25)] transition-colors duration-200 ${checked ? 'bg-gradient-to-b from-[#7fcaa8] to-[#3d8f73]' : 'bg-[#f3e6ea]'}`}>
        <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_2px_6px_rgba(60,25,40,.35)] transition-transform duration-200 ${checked ? 'translate-x-5' : ''}`} />
    </button>;
}

function Chips<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (value: T) => void; label: string }) {
    return <div role="radiogroup" aria-label={label} className="mt-2 flex flex-wrap gap-1.5">
        {options.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)} className={`h-7 rounded-full px-2.5 text-[11px] font-bold transition ${value === key ? 'bg-gradient-to-b from-[#c79be0] to-[#8e44a8] text-white shadow-[inset_0_2px_4px_rgba(255,255,255,.35),0_4px_8px_rgba(120,50,80,.3)]' : 'border border-[#ecd5db] bg-white/85 text-[#6b3a4c] hover:bg-white'}`}>{text}</button>)}
    </div>;
}

function Bubble({ index, title, description, checked, onChange, children }: { index: number; title: string; description: string; checked: boolean; onChange: (value: boolean) => void; children?: ReactNode }) {
    return <div className="ms-bubble set-rise min-w-0 px-4 py-3" style={{ '--blob': BLOBS[index % BLOBS.length], animationDelay: `${250 + index * 120}ms` } as CSSProperties}>
        <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
                <p className="m-0 break-words text-sm font-bold text-[#4a2f38]">{title}</p>
                <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">{description}</p>
            </div>
            <Switch checked={checked} onChange={onChange} label={title} />
        </div>
        {checked && children}
    </div>;
}

/** The Settings window. It opens on top of whatever page you are on; tapping the empty space around it closes it. */
export function SettingsModal({ onClose }: { onClose: () => void }) {
    const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
    const update = (patch: Partial<Prefs>) => setPrefs((current) => ({ ...current, ...patch }));
    const [ready, setReady] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [pushState, setPushState] = useState<PushState | null>(null);
    const [pushBusy, setPushBusy] = useState(false);
    const [pushError, setPushError] = useState('');
    const [testState, setTestState] = useState<'idle' | 'sending' | 'sent'>('idle');

    // the choices live in Supabase; what is on this device is only a quick first look
    useEffect(() => {
        let cancelled = false;
        loadRemoteSettings()
            .then((remote) => { if (!cancelled && remote) setPrefs(remote); })
            .catch((error) => console.error('Could not load notification settings:', error))
            .finally(() => { if (!cancelled) setReady(true); });
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        let cancelled = false;
        void getPushState().then((state) => { if (!cancelled) setPushState(state); });
        return () => { cancelled = true; };
    }, []);

    const sendTest = async () => {
        if (testState === 'sending') return;
        setTestState('sending');
        setPushError('');
        try {
            await sendTestNotification();
            setTestState('sent');
        } catch (error) {
            setPushError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
            setTestState('idle');
        }
    };

    const togglePush = async () => {
        if (pushBusy) return;
        setPushBusy(true);
        setPushError('');
        try {
            if (pushState === 'on') await disablePush(); else await enablePush();
            setPushState(await getPushState());
        } catch (error) {
            setPushError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
            setPushState(await getPushState());
        } finally {
            setPushBusy(false);
        }
    };

    // the display font is loaded once (the Money Tracker loads the same one)
    useEffect(() => {
        const id = 'ms-chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&display=swap';
        document.head.appendChild(link);
    }, []);

    useEffect(() => {
        try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable: choices just won't be remembered */ }
        if (!ready) return;
        saveRemoteSettings(prefs)
            .then(() => setSaveError(''))
            .catch((error) => { console.error('Could not save notification settings:', error); setSaveError('Your choices could not be saved. Please try again.'); });
    }, [prefs, ready]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return createPortal(
        // see-through dimmed, blurred layer over the page below; pressing anywhere outside the card closes it. No visible scrollbar, never scrolls sideways.
        <div className="set-fade fixed inset-0 z-[300] overflow-y-auto overflow-x-hidden overscroll-contain bg-[#3a222c]/50 backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={onClose}>
            <style>{`
                @keyframes setRise { 0% { opacity: 0; transform: translateY(28px) scale(.92); } 100% { opacity: 1; transform: none; } }
                @keyframes setCard { 0% { opacity: 0; transform: translateY(40px) scale(.94); } 100% { opacity: 1; transform: none; } }
                @keyframes setFade { from { opacity: 0; } to { opacity: 1; } }
                .set-rise { animation: setRise .6s cubic-bezier(.34,1.45,.64,1) both; }
                .set-card { animation: setCard .5s cubic-bezier(.22,.8,.25,1) both; }
                .set-fade { animation: setFade .35s ease-out both; }
                @media (prefers-reduced-motion: reduce) { .set-rise, .set-card, .set-fade { animation: none!important; } }
                .set-card, .set-card *, .set-card *::before, .set-card *::after { box-sizing: border-box; }
                .set-card { max-width: 100%; overflow-x: hidden; }
                .ms-pink { font-family: 'Chewy','Segoe Script',cursive; font-weight: 400; color: #b5527a; text-shadow: 0 2px 0 rgba(255,255,255,.9), 0 5px 10px rgba(181,82,122,.22); margin: 0; line-height: 1; }
                .ms-light { color: #5a3441; text-shadow: 0 1px 0 rgba(255,255,255,.75); }
                .ms-bubble { background: linear-gradient(180deg,#e8d6db 0%,#e3cbd3 55%,#df7aa0 100%); color: #4a2f38; border-radius: var(--blob, 28px);
                    box-shadow: inset 0 3px 5px rgba(255,255,255,.55), inset 0 -6px 10px rgba(214,70,120,.4), 0 6px 12px rgba(150,60,90,.28); }
                .ms-orb { display: grid; place-items: center; border-radius: 9999px; color: #fff; border: 0; cursor: pointer;
                    box-shadow: inset 0 3px 6px rgba(255,255,255,.35), inset 0 -8px 12px rgba(0,0,0,.18), 0 8px 16px rgba(120,50,80,.32); transition: transform .15s; }
                .ms-orb:hover { transform: scale(1.06); }
                .ms-orb-red { background: linear-gradient(180deg,#e69a7c,#c8453c); }
                .ms-orb-purple { background: linear-gradient(180deg,#c79be0,#8e44a8); }
                .ms-orb:disabled { opacity: .55; cursor: default; transform: none; }
            `}</style>
            <div className="relative flex min-h-full items-center justify-center px-4 py-10">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="settings-title"
                    onPointerDown={(event) => event.stopPropagation()}
                    className="set-card relative w-full max-w-[580px] rounded-[32px] border border-white/70 bg-[#fbe9ee] bg-cover bg-center bg-no-repeat p-5 text-[#5a3441] shadow-[0_24px_70px_rgba(40,15,25,.45)]"
                    style={{ backgroundImage: `url(${modalBackdrop})`, fontFamily: "'Roboto', system-ui, sans-serif" }}
                >
                    <button type="button" onClick={onClose} className="ms-orb ms-orb-red absolute right-4 top-4 z-20 size-10" aria-label="Close settings"><X className="size-5" /></button>

                    <header className="set-rise pr-12" style={{ animationDelay: '120ms' }}>
                        <h2 id="settings-title" className="ms-pink text-[clamp(1.7rem,7vw,2.4rem)]">Settings</h2>
                        <p className="ms-light m-0 mt-1.5 text-[13px] font-bold">Choose what you want to be reminded about, and when</p>
                    </header>

                    <div className="mt-4 grid min-w-0 gap-3">
                        <div className="ms-bubble set-rise min-w-0 px-4 py-3" style={{ '--blob': BLOBS[0], animationDelay: '250ms' } as CSSProperties}>
                            <p className="m-0 break-words text-sm font-bold text-[#4a2f38]">Notifications on this device</p>
                            {pushState === null && <p className="m-0 mt-0.5 text-xs font-bold leading-4 text-[#7a5060]">Checking…</p>}
                            {pushState === 'off' && <>
                                <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">Turn them on so your reminders can reach you, even when the app is closed.</p>
                                <button type="button" onClick={() => void togglePush()} disabled={pushBusy} className="ms-orb ms-orb-purple mt-2 h-9 px-4 text-xs font-bold">{pushBusy ? 'Turning on…' : 'Turn on notifications'}</button>
                            </>}
                            {pushState === 'on' && <>
                                <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#2f7a52]">Notifications are on for this device ✓</p>
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => void sendTest()} disabled={testState === 'sending'} className="ms-orb ms-orb-purple h-8 px-3.5 text-[11px] font-bold">{testState === 'sending' ? 'Sending…' : 'Send a test'}</button>
                                    <button type="button" onClick={() => void togglePush()} disabled={pushBusy} className="h-8 rounded-full border border-[#ecd5db] bg-white/85 px-3 text-[11px] font-bold text-[#6b3a4c] hover:bg-white disabled:opacity-60">{pushBusy ? 'Turning off…' : 'Turn off'}</button>
                                </div>
                                {testState === 'sent' && <p className="m-0 mt-2 break-words text-xs font-bold leading-4 text-[#2f7a52]">Sent! It should show up in a moment.</p>}
                            </>}
                            {pushState === 'denied' && <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">Notifications are blocked for this app. Allow them in your phone or browser settings, then come back here.</p>}
                            {pushState === 'ios-install' && <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">On iPhone, first add this app to your Home Screen: tap the Share button, then “Add to Home Screen”. Open it from there and come back to this page.</p>}
                            {pushState === 'unsupported' && <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">This browser can’t show notifications.</p>}
                            {pushError && <p className="m-0 mt-2 break-words text-xs font-bold leading-4 text-[#b3261e]" role="alert">{pushError}</p>}
                        </div>

                        <Bubble index={1} title="Appointments" description="A reminder about the appointments in your calendar." checked={prefs.appointments} onChange={(value) => update({ appointments: value })}>
                            <p className="m-0 mt-3 text-[10px] font-bold uppercase tracking-wide text-[#8c5b6a]">Remind me</p>
                            <Chips label="When to remind about appointments" options={APPOINTMENT_OPTIONS} value={prefs.appointmentWhen} onChange={(value) => update({ appointmentWhen: value })} />
                        </Bubble>

                        <Bubble index={2} title="Start and end of the month" description="Look back at your month when it ends, and plan the new one (with your money tracker) when it starts." checked={prefs.month} onChange={(value) => update({ month: value })} />

                        <Bubble index={3} title="Come back reminder" description="A gentle nudge if you haven't opened your journal for a while." checked={prefs.away} onChange={(value) => update({ away: value })}>
                            <p className="m-0 mt-3 text-[10px] font-bold uppercase tracking-wide text-[#8c5b6a]">If I haven't visited for</p>
                            <Chips label="How long before the come back reminder" options={AWAY_OPTIONS} value={prefs.awayAfter} onChange={(value) => update({ awayAfter: value })} />
                        </Bubble>

                        <Bubble index={4} title="Daily journal reminder" description="A nudge to write about your day, only if you haven't opened your journal yet today." checked={prefs.daily} onChange={(value) => update({ daily: value })}>
                            <p className="m-0 mt-3 text-[10px] font-bold uppercase tracking-wide text-[#8c5b6a]">Remind me at</p>
                            <input type="time" value={prefs.dailyTime} onChange={(event) => update({ dailyTime: event.target.value || DEFAULT_PREFS.dailyTime })} aria-label="Time of the daily journal reminder" className="mt-2 h-10 w-44 max-w-full rounded-full border border-[#ecd5db] bg-white px-4 text-sm font-bold text-[#493038] shadow-[0_8px_20px_rgba(150,60,90,.22)] outline-none focus:ring-2 focus:ring-[#e6a0b8]/70" />
                        </Bubble>

                        <div className="ms-bubble set-rise min-w-0 px-4 py-3" style={{ '--blob': BLOBS[0], animationDelay: `${250 + 5 * 120}ms` } as CSSProperties}>
                            <p className="m-0 break-words text-sm font-bold text-[#4a2f38]">Time of day</p>
                            <p className="m-0 mt-0.5 break-words text-xs font-bold leading-4 text-[#7a5060]">When I'd like my reminders to arrive.</p>
                            <input type="time" value={prefs.time} onChange={(event) => update({ time: event.target.value || DEFAULT_PREFS.time })} aria-label="Time of day for reminders" className="mt-2 h-10 w-44 max-w-full rounded-full border border-[#ecd5db] bg-white px-4 text-sm font-bold text-[#493038] shadow-[0_8px_20px_rgba(150,60,90,.22)] outline-none focus:ring-2 focus:ring-[#e6a0b8]/70" />
                        </div>
                    </div>
                    {saveError && <p className="ms-light m-0 mt-3 text-center text-xs font-bold text-[#b3261e]" role="alert">{saveError}</p>}
                </div>
            </div>
        </div>,
        document.body,
    );
}

// Settings is a window opened from the menu, not a page: anyone landing on /settings is sent home.
export function SettingsPage() {
    return <Navigate to="/home" replace />;
}
