import { BarChart3, Bell, CalendarDays, ChevronDown, Home, LayoutDashboard, LogOut, MessageCircleHeart, Settings, Sparkles, Sun, Trophy, WalletCards } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { FutureLetterWindow, type FutureLetter } from './FutureLetterWindow';
import { useLocation, useNavigate } from 'react-router-dom';
import { MonthCalendar } from './MonthCalendar';
import { MonthMoneySetup } from './MonthMoneySetup';
import { MonthlyOverviewButton } from '../pages/MonthlyOverviewPage';
import { SettingsModal } from '../pages/SettingsPage';
import { FutureMessageModal, useSmartNotifications, storeFutureMessage, type FlyFrom, type SmartNotification } from '../components/NotificationsPage';
import { supabase } from '../lib/supabase';
import letterBox from './letter-box.png';
import { JournalSwitcher } from './JournalSwitcher';
import { YEAR_SUMMARY_LOCKED_TEXT, YEAR_SUMMARY_LOCKED_TITLE, YEAR_SUMMARY_OPEN } from '../lib/yearSummaryAccess';
export type SidebarNotice = {
    id: string;
    kind: 'notification' | 'future-message';
    title: string;
    detail: string;
    href?: string;
    messageId?: string;
};

type SharedSidebarProps = {
    open: boolean;
    close: () => void;
    notifications?: SidebarNotice[];
    onOpenFutureMessages?: () => void;
    onOpenFutureMessage?: (messageId: string) => void;
    onOpenMonthCalendar?: () => void;
    onOpenMonthlyOverview?: () => void;
    onOpenMoneyTracker?: () => void;
    /** The panel currently open on the page ("month-calendar" or "money-tracker"); its item gets the highlight instead of the page. */
    /** Which page this is. Overrides URL matching, so the highlight is right whatever the route is called. */
    activePage?: SidebarPage;
    activePanel?: 'month-calendar' | 'monthly-overview' | 'money-tracker' | 'future-messages' | null;
};

type SidebarPage = 'home' | 'vision-board' | 'month' | 'week' | 'day';

type NavAction = 'month-calendar' | 'monthly-overview' | 'money-tracker' | 'future-messages' | 'notifications' | 'settings' | 'logout';

type NavItem = {
    label: string;
    icon: typeof Home;
    page?: SidebarPage;
    /** Real page route: gets the "active" highlight when it is the open page. */
    href?: string;
    /** Opens a panel on a page instead of going to a route. */
    action?: NavAction;
    /** Where that panel lives, used when the current page cannot open it itself. */
    fallback?: string;
};

const NAV_ITEMS: NavItem[] = [
    { label: 'Home', icon: Home, href: '/home', page: 'home' },
    { label: 'Vision Board', icon: Sparkles, href: '/vision-board', page: 'vision-board' },
    { label: 'Year Summary', icon: Trophy, href: '/year-summary' },
    { label: 'Month', icon: CalendarDays, href: '/month', page: 'month' },
    { label: 'Month Calendar', icon: CalendarDays, action: 'month-calendar', fallback: '/month#month-calendar' },
    { label: 'Monthly Overview', icon: BarChart3, action: 'monthly-overview', fallback: '/month#monthly-overview' },
    { label: 'Money Tracker', icon: WalletCards, action: 'money-tracker', fallback: '/month#money-tracker' },
    { label: 'Week', icon: CalendarDays, href: '/week', page: 'week' },
    { label: 'Day', icon: Sun, href: '/day', page: 'day' },
    { label: 'Future Messages', icon: MessageCircleHeart, action: 'future-messages', fallback: '/year#future-messages' },
    { label: 'Notifications', icon: Bell, action: 'notifications' },
    { label: 'Settings', icon: Settings, action: 'settings' },
    { label: 'Log out', icon: LogOut, action: 'logout' },
];

type MonthPanel = 'month-calendar' | 'monthly-overview' | 'money-tracker';

// Highest possible z-index: the menu (and its dim backdrop) must sit above every button on the page, e.g. "Continue" and "+ Add".
const Z_BACKDROP = 2147483646;
const Z_SIDEBAR = 2147483647;

// Everything is sized from the viewport height, so the whole list always fits on screen (no scrolling)
// and looks the same on every page. Tall screens get the original sizes.
const ASIDE_STYLE: CSSProperties = { padding: 'clamp(.5rem,2.2dvh,1.25rem) 1rem', scrollbarWidth: 'none' };
const LOGO_STYLE: CSSProperties = { width: 'clamp(2.25rem,5.5dvh,3rem)', height: 'clamp(2.25rem,5.5dvh,3rem)' };
const NAV_STYLE: CSSProperties = { marginTop: '.25rem', display: 'flex', flexDirection: 'column', gap: 'clamp(.1rem,.45dvh,.75rem)' };
const ITEM_STYLE: CSSProperties = { padding: 'clamp(.2rem,.9dvh,.6875rem) .75rem', fontSize: 'clamp(.8rem,1.9dvh,1rem)' };
const ICON_STYLE: CSSProperties = { width: 'clamp(1.75rem,4.6dvh,2.5rem)', height: 'clamp(1.75rem,4.6dvh,2.5rem)' };

export function SharedSidebar({ open, close, notifications = [], onOpenFutureMessages, onOpenFutureMessage, onOpenMonthCalendar, onOpenMonthlyOverview, onOpenMoneyTracker, activePage, activePanel = null }: SharedSidebarProps) {
    const navigateRouter = useNavigate();
    const { pathname } = useLocation();
    const [notificationsOpen, setNotificationsOpen] = useState(false);
    // phone only: the menu can slide out by itself for a moment, just to show the "future message" animation
    const [peek, setPeek] = useState(false);
    const peekRef = useRef(false), openRef = useRef(open), peekTimer = useRef<number | undefined>(undefined);
    openRef.current = open;
    const isPhone = () => typeof window !== 'undefined' && !window.matchMedia('(min-width:1024px)').matches;
    const peekMenu = (ms: number) => {
        if (!isPhone()) return;
        peekRef.current = true; setPeek(true);
        window.clearTimeout(peekTimer.current);
        peekTimer.current = window.setTimeout(() => { peekRef.current = false; setPeek(false); }, ms);
    };
    const [loggingOut, setLoggingOut] = useState(false);
    const logout = async () => {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
            // full reload: nothing of the previous account stays in memory, and the app sends a signed-out visitor to the login screen
            window.location.assign('/');
        } catch (error) {
            console.error('Failed to log out:', error);
            setLoggingOut(false);
        }
    };
    const closeAll = () => { window.clearTimeout(peekTimer.current); peekRef.current = false; setPeek(false); close(); };
    useEffect(() => () => window.clearTimeout(peekTimer.current), []);
    // while the future-letter window is open the menu stays hidden, whichever page opened the window
    const [letterOpen, setLetterOpen] = useState(false);
    const closeRef = useRef(close); closeRef.current = close;
    useEffect(() => {
        const on = () => { setLetterOpen(true); closeRef.current(); };
        const off = () => setLetterOpen(false);
        window.addEventListener('future-letter-opened', on);
        window.addEventListener('future-letter-closed', off);
        return () => { window.removeEventListener('future-letter-opened', on); window.removeEventListener('future-letter-closed', off); };
    }, []);
    const drawerOpen = open && !letterOpen;
    openRef.current = drawerOpen;
    const shown = drawerOpen || peek;
    // the month panels open right here, on top of whatever page this is
    const [monthPanel, setMonthPanel] = useState<MonthPanel | null>(null);
    const navigate = (href: string) => { navigateRouter(href); closeAll(); };
    const smart = useSmartNotifications();
    const markReadSafely = async (notification: SmartNotification) => {
        try {
            await smart.markRead(notification);
        } catch (error) {
            console.error('Failed to mark notification as read:', error);
        }
    };
    const [opened, setOpened] = useState<{ text: string; from: FlyFrom | null; smart: SmartNotification } | null>(null);
    const [futureFormOpen, setFutureFormOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [fmBounce, setFmBounce] = useState(false);
    // while the year summary is closed, a short message shows above its icon instead of opening the page
    const [summaryNote, setSummaryNote] = useState<object | null>(null);
    useEffect(() => {
        if (!summaryNote) return;
        const timer = window.setTimeout(() => setSummaryNote(null), 4000);
        return () => window.clearTimeout(timer);
    }, [summaryNote]);
    const items: Array<SidebarNotice & { smart?: SmartNotification }> = [
        ...smart.notifications.map((item) => ({ id: item.id, kind: 'notification' as const, title: item.title, detail: item.detail, href: item.href, smart: item })),
        ...notifications.filter((notice) => notice.kind === 'future-message' && !smart.notifications.some((item) => item.kind === 'future-message')),
    ];
    const openItem = async (notice: SidebarNotice & { smart?: SmartNotification }, trigger?: HTMLElement | null) => {
        if (notice.kind === 'future-message' && notice.messageId) {
            if (onOpenFutureMessage) {
                onOpenFutureMessage(notice.messageId);
                close();
            } else {
                setFutureFormOpen(true);
                close();
            }
            return;
        }
        if (notice.smart?.kind === 'future-message') {
            const rect = trigger?.querySelector('[data-fm-box]')?.getBoundingClientRect();
            setOpened({ text: notice.smart.message || '', from: rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null, smart: notice.smart });
            close();
            return;
        }
        if (!YEAR_SUMMARY_OPEN && notice.id.startsWith('year-summary:')) {
            setSummaryNote({});
            return;
        }
        if (notice.smart) await markReadSafely(notice.smart);
        if (notice.href) navigate(notice.href);
    };


    const saveFutureMessage = (letter: FutureLetter) => {
        peekMenu(6000); // the menu comes out so the letter can fly into "Future Messages"
        void storeFutureMessage(letter); // saved in the background, so the animation never waits
    };

    useEffect(() => {
        const pop = () => {
            const slideIn = isPhone() && !openRef.current && !peekRef.current;
            peekMenu(2600);
            window.setTimeout(() => { setFmBounce(true); window.setTimeout(() => setFmBounce(false), 1400); }, slideIn ? 320 : 0);
        };
        const saving = () => peekMenu(6000);
        window.addEventListener('future-letter-arrived', pop);
        window.addEventListener('future-letter-saving', saving);
        return () => { window.removeEventListener('future-letter-arrived', pop); window.removeEventListener('future-letter-saving', saving); };
    }, []);

    const handlers: Partial<Record<NavAction, () => void>> = {
        'month-calendar': onOpenMonthCalendar,
        'monthly-overview': onOpenMonthlyOverview,
        'money-tracker': onOpenMoneyTracker,
        'future-messages': onOpenFutureMessages ?? (() => setFutureFormOpen(true)),
    };

    // "/week", "/week/" and "/week/2026-10-26" all count as the Week page.
    const currentPath = pathname.replace(/\/+$/, '').toLowerCase() || '/';
    const openPanel = settingsOpen ? 'settings' : futureFormOpen ? 'future-messages' : monthPanel ?? activePanel;
    const isActivePage = (href?: string) => !!href && (currentPath === href || currentPath.startsWith(`${href}/`));

    const handleItem = (item: NavItem) => {
        if (!YEAR_SUMMARY_OPEN && item.href === '/year-summary') {
            setSummaryNote({}); // a new object restarts the 4 seconds
            return;
        }
        if (item.action === 'logout') { void logout(); return; }
        if (item.action === 'settings') { setSettingsOpen(true); close(); return; }
        if (item.action === 'notifications') {
            setNotificationsOpen(value => !value);
            void smart.refresh();
            return;
        }
        if (item.action) {
            const handler = handlers[item.action];
            if (handler) {
                handler();
            } else if (item.action === 'month-calendar' || item.action === 'monthly-overview' || item.action === 'money-tracker') {
                setMonthPanel(item.action);
            } else if (item.fallback) {
                navigate(item.fallback);
                return;
            }
            close();
            return;
        }
        if (item.href) navigate(item.href);
    };

    const sidebarLayer = <>
        {drawerOpen && <button type="button" onClick={closeAll} aria-label="Close navigation" style={{ zIndex: Z_BACKDROP }} className="fixed inset-0 bg-[#543944]/40 backdrop-blur-sm lg:hidden" />}
        <aside aria-label="Main navigation" style={ASIDE_STYLE} className={`shared-sidebar fixed inset-y-0 left-0 flex w-[268px] flex-col overflow-y-auto border-r border-[#f3c5d5] bg-[#fceff3] shadow-[18px_0_45px_rgba(81,38,52,.15)] transition-transform duration-300 [&::-webkit-scrollbar]:hidden ${shown ? 'translate-x-0' : '-translate-x-full'} ${peek && !drawerOpen ? 'shared-sidebar-peek' : ''} lg:translate-x-0`}>
            <div className="flex items-center justify-between px-2">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                    <button type="button" onClick={() => navigate('/home')} aria-label="Home">
                        <span style={LOGO_STYLE} className="grid place-items-center rounded-2xl bg-gradient-to-br from-[#dd89a8] to-[#c8678c] text-white shadow-[0_8px_18px_rgba(190,91,130,.28)]"><LayoutDashboard className="size-5" /></span>
                    </button>
                    <JournalSwitcher />
                </div>
            </div>

            <nav aria-label="Journal sections" style={NAV_STYLE}>
                {NAV_ITEMS.map(item => {
                    const { label, icon: Icon } = item;
                    const isNotifications = item.action === 'notifications';
                    const active = openPanel ? item.action === openPanel : activePage ? item.page === activePage : isActivePage(item.href);
                    return <div key={label} className="relative">
                        {summaryNote && item.href === '/year-summary' && <div role="status" className="pointer-events-none absolute inset-x-0 bottom-full z-10 mb-2 rounded-2xl bg-[#493038] px-3 py-2.5 text-center text-white shadow-xl"><strong className="block text-xs">{YEAR_SUMMARY_LOCKED_TITLE}</strong><small className="mt-1 block text-[10px]">{YEAR_SUMMARY_LOCKED_TEXT}</small><span className="absolute left-6 top-full border-x-[6px] border-t-[6px] border-x-transparent border-t-[#493038]" /></div>}
                        <button
                            type="button"
                            onClick={() => handleItem(item)}
                            disabled={item.action === 'logout' && loggingOut}
                            style={ITEM_STYLE}
                            aria-current={active ? 'page' : undefined}
                            data-future-btn={item.action === 'future-messages' ? 'true' : undefined}
                            aria-expanded={isNotifications ? notificationsOpen : undefined}
                            className={`flex w-full items-center gap-3 rounded-[22px] text-left font-semibold transition-all duration-200 disabled:opacity-60 ${item.action === 'future-messages' && fmBounce ? 'fm-bounce' : ''} ${active ? 'bg-gradient-to-r from-[#bd9ea9] to-[#d36f96] text-white shadow-[0_11px_20px_rgba(201,91,135,.28)]' : 'bg-[#f1d1d8] text-[#805366] shadow-[7px_7px_15px_rgba(216,154,177,.18),-7px_-7px_15px_rgba(255,255,255,.75)] hover:-translate-y-px hover:bg-[#f5e1e5]'}`}
                        >
                            <span style={ICON_STYLE} className={`grid shrink-0 place-items-center rounded-full ${active ? 'bg-white/20 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.35)]' : 'bg-gradient-to-br from-[#fff8fb] to-[#f2cada] text-[#da79a0] shadow-[inset_0_0_0_1px_rgba(255,255,255,.75)]'}`}><Icon className="size-[18px]" /></span>
                            <span className="flex-1">{item.action === 'logout' && loggingOut ? 'Logging out…' : label}</span>
                            {active && <span className="mr-1 size-1.5 rounded-full bg-white/90" />}
                            {isNotifications && <><span className="grid size-5 place-items-center rounded-full bg-[#cf6f95] text-[9px] text-white">{items.length}</span><ChevronDown className={`size-4 transition-transform duration-300 ${notificationsOpen ? 'rotate-180' : ''}`} /></>}
                        </button>
                        {isNotifications && notificationsOpen && <div className="mt-2 max-h-[30dvh] space-y-2 overflow-y-auto rounded-2xl border border-white/70 bg-[#fffafa]/75 p-2 shadow-inner">{items.length === 0 ? <p className="px-3 py-4 text-center text-xs italic text-[#8f7179]">Nothing needs your attention right now.</p> : items.map(notice => <button type="button" key={notice.id} onClick={(event) => void openItem(notice, event.currentTarget)} className="flex w-full items-center gap-2 rounded-xl bg-white/75 px-3 py-2 text-left [&:hover_.fm-box]:-rotate-6 [&:hover_.fm-box]:scale-110"><span className="min-w-0 flex-1"><strong className="block text-xs text-[#75485b]">{notice.title}</strong><small className="text-[10px] text-[#8f7179]">{notice.detail}</small></span>{(notice.smart?.kind === 'future-message' || notice.kind === 'future-message') && <img data-fm-box src={letterBox} alt="" draggable={false} className="fm-box size-11 shrink-0 object-contain drop-shadow-[0_3px_4px_rgba(80,45,25,.35)] transition-transform duration-300" />}</button>)}</div>}
                    </div>;
                })}
            </nav>
            {/* breathing room under the last item, so phone toolbars never hide it */}
            <div style={{ minHeight: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }} />
        </aside>
    </>;

    return <>
        {/* rendered straight into <body> so no parent can trap it underneath other buttons */}
        {typeof document !== 'undefined' ? createPortal(sidebarLayer, document.body) : sidebarLayer}
        <MonthPanelsHost panel={monthPanel} onClose={() => setMonthPanel(null)} />
        {opened && <FutureMessageModal text={opened.text} from={opened.from} onClose={() => { void markReadSafely(opened.smart); setOpened(null); }} />}
        {futureFormOpen && <FutureLetterWindow onSave={saveFutureMessage} onClose={() => setFutureFormOpen(false)} />}
        {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
        <style>{`
            @keyframes fmBounce{0%{transform:scale(1)}30%{transform:scale(1.09) rotate(-1deg)}60%{transform:scale(.98)}80%{transform:scale(1.04)}100%{transform:scale(1)}}
            @keyframes fmIcon{0%{transform:scale(1)}30%{transform:scale(1.5) rotate(-10deg)}60%{transform:scale(.92)}100%{transform:scale(1)}}
            /* phone: the menu drawer sits above everything. desktop (lg and up): the menu is a fixed column, so every window that opens covers it */
            .shared-sidebar{z-index:${Z_SIDEBAR}}
            @media (min-width:1024px){.shared-sidebar{z-index:200}}
            /* menu peeking out for the future-message animation: same level as desktop, so the letter window and the flying letter stay above it */
            .shared-sidebar.shared-sidebar-peek{z-index:200}
            .fm-bounce{animation:fmBounce 1.1s cubic-bezier(.34,1.4,.64,1)}
            .fm-bounce>span:first-child{animation:fmIcon 1.1s cubic-bezier(.34,1.4,.64,1)}
        `}</style>
    </>;
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * The Month Calendar, Monthly Overview and Money Tracker panels.
 * They belong to no page: the sidebar opens them right on top of whatever page you are on,
 * and closing one leaves you exactly where you were.
 */
function MonthPanelsHost({ panel, onClose }: { panel: MonthPanel | null; onClose: () => void }) {
    const [cursor, setCursor] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;

    // start from the current month every time the calendar is opened
    useEffect(() => {
        if (panel !== 'month-calendar') return;
        const now = new Date();
        setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    }, [panel]);

    return (
        <>
            <MonthCalendar
                open={panel === 'month-calendar'}
                month={cursor}
                onClose={onClose}
                onMoveMonth={(offset) => setCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1))}
            />
            {panel === 'monthly-overview' && <MonthlyOverviewButton monthKey={monthKey} openSignal={1} hideTrigger onClosed={onClose} />}
            {panel === 'money-tracker' && <MonthMoneySetup month={monthKey} onClose={onClose} />}
        </>
    );
}