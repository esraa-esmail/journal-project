import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { DEFAULT_PREFS, disablePush, enablePush, getPushState, loadRemoteSettings, saveRemoteSettings } from '../lib/push';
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
    return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative shrink-0 rounded-full h-6 w-10 shadow-[inset_0_2px_4px_rgba(0,0,0,.15),0_3px_6px_rgba(120,50,80,.25)] transition-colors duration-200 ${checked ? 'bg-gradient-to-b from-[#7fcaa8] to-[#3d8f73]' : 'bg-[#f3e6ea]'}`}>
        <span className={`absolute left-0.5 top-0.5 rounded-full bg-white shadow-[0_2px_6px_rgba(60,25,40,.35)] transition-transform duration-200 size-5 ${checked ? 'translate-x-4' : ''}`} />
    </button>;
}

function Chips<T extends string>({ options, value, onChange, label }: { options: [T, string][]; value: T; onChange: (value: T) => void; label: string }) {
    // every choice is the same size and sits in one even row, so all the choice groups look alike
    return <div role="radiogroup" aria-label={label} className="mt-1.5 grid grid-flow-col auto-cols-fr items-stretch gap-1.5">
        {options.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)} className={`flex min-h-6 items-center justify-center rounded-full px-1 py-1 text-center text-[10px]! font-bold leading-3! transition ${value === key ? 'bg-gradient-to-b from-[#c79be0] to-[#8e44a8] text-white shadow-[inset_0_2px_4px_rgba(255,255,255,.35),0_4px_8px_rgba(120,50,80,.3)]' : 'border border-[#ecd5db] bg-white/85 text-[#6b3a4c] hover:bg-white'}`}>{text}</button>)}
    </div>;
}

const pad2 = (value: number) => String(value).padStart(2, '0');
const MINUTE_STEPS = [0, 15, 30, 45]; // reminders are checked every 15 minutes, so these are the times that make sense

function formatTime(value: string): string {
    const [hour, minute] = value.split(':').map(Number);
    return `${hour % 12 || 12}:${pad2(minute)} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function PickerColumn({ items, selected, onPick, label }: { items: { key: string; text: string }[]; selected: string; onPick: (key: string) => void; label: string }) {
    const box = useRef<HTMLDivElement>(null);
    // when the list opens, scroll so the chosen value sits in the middle
    useEffect(() => {
        const list = box.current;
        const current = list?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (list && current) list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.clientHeight / 2;
    }, []);
    return <div ref={box} role="listbox" aria-label={label} className="relative overflow-y-auto h-28 w-14 overscroll-contain rounded-2xl bg-[#fbeff2] p-1 [scrollbar-width:thin]">
        {items.map((item) => <button key={item.key} type="button" role="option" aria-selected={item.key === selected} onClick={() => onPick(item.key)} className={`mb-0.5 block w-full rounded-full font-bold transition h-7 text-xs! ${item.key === selected ? 'bg-gradient-to-b from-[#c79be0] to-[#8e44a8] text-white shadow-[0_3px_6px_rgba(120,50,80,.3)]' : 'text-[#6b3a4c] hover:bg-white'}`}>{item.text}</button>)}
    </div>;
}

/** A simple time chooser: tap it and a small panel opens with scrollable hour, minute and AM/PM lists. */
function TimePicker({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
    const [open, setOpen] = useState(false);
    const wrapper = useRef<HTMLDivElement>(null);
    const [hour24, minute] = value.split(':').map(Number);
    const hour12 = hour24 % 12 || 12;
    const isPm = hour24 >= 12;
    const minutes = MINUTE_STEPS.includes(minute) ? MINUTE_STEPS : [...MINUTE_STEPS, minute].sort((a, b) => a - b);

    useEffect(() => {
        if (!open) return;
        const onDown = (event: PointerEvent) => { if (wrapper.current && !wrapper.current.contains(event.target as Node)) setOpen(false); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open]);

    const set = (hour: number, minuteValue: number, pm: boolean) => onChange(`${pad2((hour % 12) + (pm ? 12 : 0))}:${pad2(minuteValue)}`);

    return <div ref={wrapper} className="relative mt-1.5">
        <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((current) => !current)} className="flex max-w-full items-center justify-between rounded-full border border-[#ecd5db] bg-white font-bold h-8 w-36 px-3 text-xs! text-[#493038] shadow-[0_8px_20px_rgba(150,60,90,.22)] outline-none focus-visible:ring-2 focus-visible:ring-[#e6a0b8]/70">
            <span>{formatTime(value)}</span>
            <Clock className="size-4 text-[#8e44a8]" aria-hidden="true" />
        </button>
        {open && <div className="absolute bottom-full left-0 z-40 mb-1.5 w-fit max-w-full rounded-3xl border border-[#ecd5db] bg-white p-2 shadow-[0_10px_24px_rgba(150,60,90,.25)]">
            <div className="flex gap-1.5">
                <PickerColumn label="Hour" items={Array.from({ length: 12 }, (_, index) => ({ key: String(index + 1), text: String(index + 1) }))} selected={String(hour12)} onPick={(key) => set(Number(key), minute, isPm)} />
                <PickerColumn label="Minutes" items={minutes.map((item) => ({ key: String(item), text: pad2(item) }))} selected={String(minute)} onPick={(key) => set(hour12, Number(key), isPm)} />
                <PickerColumn label="AM or PM" items={[{ key: 'AM', text: 'AM' }, { key: 'PM', text: 'PM' }]} selected={isPm ? 'PM' : 'AM'} onPick={(key) => set(hour12, minute, key === 'PM')} />
            </div>
            <button type="button" onClick={() => setOpen(false)} className="mt-2 h-8 w-full rounded-full bg-gradient-to-b from-[#c79be0] to-[#8e44a8] text-xs! font-bold text-white">Done</button>
        </div>}
    </div>;
}

function Bubble({ index, title, description, checked, onChange, children }: { index: number; title: string; description: string; checked: boolean; onChange: (value: boolean) => void; children?: ReactNode }) {
    return <div className="ms-bubble set-rise flex min-w-0 flex-col px-3.5 py-2.5" style={{ '--blob': BLOBS[index % BLOBS.length], animationDelay: `${250 + index * 120}ms` } as CSSProperties}>
        <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
                <p className="m-0 break-words font-bold text-[#4a2f38] text-[13px]!">{title}</p>
                <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">{description}</p>
            </div>
            <Switch checked={checked} onChange={onChange} label={title} />
        </div>
        {checked && <div className="mt-auto">{children}</div>}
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
                .set-card { overflow-x: clip; }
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
            <div className="relative flex min-h-full items-center justify-center px-4 py-6">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="settings-title"
                    onPointerDown={(event) => event.stopPropagation()}
                    className="set-card relative w-full max-w-[580px] md:max-w-[820px] rounded-[32px] border border-white/70 bg-[#fbe9ee] bg-cover bg-center bg-no-repeat text-[#5a3441] p-4 shadow-[0_24px_70px_rgba(40,15,25,.45)]"
                    style={{ backgroundImage: `url(${modalBackdrop})`, fontFamily: "'Roboto', system-ui, sans-serif" }}
                >
                    <button type="button" onClick={onClose} className="ms-orb ms-orb-red absolute right-4 top-4 z-20 size-8" aria-label="Close settings"><X className="size-5" /></button>

                    <div className="set-rise pr-12" style={{ animationDelay: '120ms' }}>
                        <h2 id="settings-title" className="ms-pink text-[1.6rem]!">Settings</h2>
                        <p className="ms-light m-0 font-bold mt-1 text-xs!">Choose which reminders you want, and when.</p>
                    </div>

                    <div className="mt-3 grid min-w-0 gap-2.5 md:grid-cols-3">
                        <div className="ms-bubble set-rise min-w-0 px-3.5 py-2.5" style={{ '--blob': BLOBS[0], animationDelay: '250ms' } as CSSProperties}>
                            <p className="m-0 break-words font-bold text-[#4a2f38] text-[13px]!">Notifications</p>
                            {pushState === null && <p className="m-0 mt-0.5 text-xs! font-bold leading-4! text-[#7a5060]">Checking…</p>}
                            {pushState === 'off' && <>
                                <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">Turn this on to get reminders on this device, even when the app is closed.</p>
                                <button type="button" onClick={() => void togglePush()} disabled={pushBusy} className="ms-orb ms-orb-purple mt-2 px-4 font-bold h-7 text-[11px]!">{pushBusy ? 'Turning on…' : 'Turn on notifications'}</button>
                            </>}
                            {pushState === 'on' && <>
                                <p className="m-0 mt-0.5 break-words text-xs! font-bold leading-4! text-[#2f7a52]">Notifications are on ✓</p>
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => void togglePush()} disabled={pushBusy} className=" rounded-full border border-[#ecd5db] bg-white/85 px-3 text-[11px]! font-bold text-[#6b3a4c] hover:bg-white disabled:opacity-60 h-7">{pushBusy ? 'Turning off…' : 'Turn off'}</button>
                                </div>
                            </>}
                            {pushState === 'denied' && <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">Notifications are blocked. Please allow them in your browser or phone settings, then come back here.</p>}
                            {pushState === 'ios-install' && <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">On iPhone: tap the Share button, then “Add to Home Screen”. Open the app from your Home Screen, then come back here.</p>}
                            {pushState === 'unsupported' && <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">This browser can’t show notifications. Try another browser.</p>}
                            {pushError && <p className="m-0 mt-2 break-words text-xs! font-bold leading-4! text-[#b3261e]" role="alert">{pushError}</p>}
                        </div>

                        <Bubble index={1} title="Appointments" description="Get a reminder about the appointments you added to your calendar." checked={prefs.appointments} onChange={(value) => update({ appointments: value })}>
                            <p className="m-0 text-[10px]! mt-2 font-bold uppercase tracking-wide text-[#8c5b6a]">When should we remind you?</p>
                            <Chips label="When to remind about appointments" options={APPOINTMENT_OPTIONS} value={prefs.appointmentWhen} onChange={(value) => update({ appointmentWhen: value })} />
                        </Bubble>

                        <Bubble index={2} title="Month start and end" description="Last day of the month: see how your month went. First day: plan the new month." checked={prefs.month} onChange={(value) => update({ month: value })} />

                        <Bubble index={3} title="Come back reminder" description="Get a reminder if you haven't opened the app for some days." checked={prefs.away} onChange={(value) => update({ away: value })}>
                            <p className="m-0 text-[10px]! mt-2 font-bold uppercase tracking-wide text-[#8c5b6a]">If I haven't opened the app for</p>
                            <Chips label="How long before the come back reminder" options={AWAY_OPTIONS} value={prefs.awayAfter} onChange={(value) => update({ awayAfter: value })} />
                        </Bubble>

                        <Bubble index={4} title="Daily reminder" description="Get a reminder every evening to write in your journal. You won't get it if you already opened the app today." checked={prefs.daily} onChange={(value) => update({ daily: value })}>
                            <p className="m-0 text-[10px]! mt-2 font-bold uppercase tracking-wide text-[#8c5b6a]">Remind me at</p>
                            <TimePicker label="Time of the daily journal reminder" value={prefs.dailyTime} onChange={(value) => update({ dailyTime: value })} />
                        </Bubble>

                        <div className="ms-bubble set-rise flex min-w-0 flex-col px-3.5 py-2.5" style={{ '--blob': BLOBS[0], animationDelay: `${250 + 5 * 120}ms` } as CSSProperties}>
                            <p className="m-0 break-words font-bold text-[#4a2f38] text-[13px]!">Reminder time</p>
                            <p className="m-0 mt-0.5 break-words font-bold text-[#7a5060] text-[11px]! leading-[14px]!">Appointment, month and come back reminders will arrive at this time.</p>
                            <div className="mt-auto">
                                <p className="m-0 text-[10px]! mt-2 font-bold uppercase tracking-wide text-[#8c5b6a]">Remind me at</p>
                                <TimePicker label="Time of day for reminders" value={prefs.time} onChange={(value) => update({ time: value })} />
                            </div>
                        </div>
                    </div>
                    {saveError && <p className="ms-light m-0 mt-3 text-center text-xs! font-bold text-[#b3261e]" role="alert">{saveError}</p>}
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
