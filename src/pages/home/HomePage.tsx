/*
HomePage — أماكن التعديل السريعة (ابحثي عن العنوان بين الأقواس المربعة):
[05..09] الاستيكر والكاردات ودائرة الستريك وشريط التقدم
[11]     نافذة شرح XP
[12..19] الحالات وتحميل البيانات (Supabase) ومنطق الاستيكر
[20..29] هيكل الصفحة: الهيدر والترحيب والكاردات الثلاثة وزر Continue والنوافذ
آخر الملف: بلوك الـCSS الرئيسي (كل التنسيقات مجمعة فيه بنفس الترتيب القديم)

تنبيه: لا تعدّلي أي سطر فيه supabase.* إلا عند طلب تعديل Backend صراحة.
لو قاعدة CSS مش بتستجيب، راجعي آخر البلوك لأن القواعد اللي في آخره بتتغلب على اللي قبلها.
القائمة الجانبية في SharedSidebar.tsx.
*/

// [01 الاستيرادات] المكتبات والأنواع الأساسية
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { SharedSidebar } from '../../components/SharedSidebar';
import { ContinueButton } from '../../components/ContinueButton';
import pinkPaperBackground from './image copy.png';
import {
  CalendarHeart,
  Flame,
  Info,
  ListChecks,
  LoaderCircle,
  Menu,
  Trophy,
  X,
} from 'lucide-react';
// [01 الاستيرادات - الصور] صور الاستيكر (Mascot)
import homeMascotHello from './home-mascot-hello.png';
import homeMascotWorking from './home-mascot-working.png';
import homeMascotHappy from './home-mascot-happy.png';
import homeMascotMissed from './home-mascot-missed.png';

// [02 الأنواع] أنواع TypeScript وبيانات الداشبورد
type DashboardProgress = { completed: number; total: number; is_planned: boolean };
type DashboardNotification = { id: string; notification_type: string; title: string; body: string | null; href: string | null };
type ReadyFutureMessage = { id: string; open_at: string; created_at: string };
type DashboardPayload = {
  xp: number;
  level: number;
  xp_in_level: number;
  xp_needed_per_level: number;
  current_streak: number;
  longest_streak: number;
  today: DashboardProgress;
  month: DashboardProgress;
  recent_items: Array<{ id: string; item_type: string; title: string; href: string }>;
  notifications: DashboardNotification[];
  ready_future_messages: ReadyFutureMessage[];
};
type SidebarNotice = { id: string; kind: 'notification' | 'future-message'; title: string; detail: string; href?: string; messageId?: string };

// [05 حالات الاستيكر] الأنواع المتاحة للـMascot
type HomeMascotState = 'hello' | 'working' | 'happy' | 'missed' | 'streak';

// [06 مكوّن الاستيكر] الصورة والفقاعة والنقط
function HomeMascot({ state, message }: { state: HomeMascotState; message: string }) {
  const imageByState: Record<HomeMascotState, string> = {
    hello: homeMascotHello,
    working: homeMascotWorking,
    happy: homeMascotHappy,
    missed: homeMascotMissed,
    streak: homeMascotHappy,
  };

  return (
    <div className={`home-mascot home-mascot-${state}`} aria-live="polite">
      <div className="home-mascot-bubble"><span>{message}</span></div>
      <span className="home-mascot-dot home-mascot-dot-1" aria-hidden="true" />
      <span className="home-mascot-dot home-mascot-dot-2" aria-hidden="true" />
      <span className="home-mascot-dot home-mascot-dot-3" aria-hidden="true" />
      <img src={imageByState[state]} alt="" aria-hidden="true" draggable={false} className="home-mascot-image" />
    </div>
  );
}

// [07 غلاف الكاردات] DashboardCard المشترك
function DashboardCard({ children, className = '', onClick, delay = 0 }: { children: React.ReactNode; className?: string; onClick?: () => void; delay?: number }) {
  return (
    <section
      onClick={onClick}
      onKeyDown={(event) => {
        if (!onClick || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onClick();
      }}
      role={onClick ? 'link' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? 'Open dashboard details' : undefined}
      style={{ animationDelay: `${delay}ms` }}
      className={`dashboard-stat-card home-rise cloud-card ornate-image-card relative min-w-0 transition duration-300 ${onClick ? 'cursor-pointer hover:-translate-y-1' : 'hover:-translate-y-0.5'} ${className}`}
    >
      <div className="ornate-image-card-content relative z-[2]">
        {children}
      </div>
    </section>
  );
}

// [08 دائرة الستريك - المحطات] قيم الـMilestones
const STREAK_MILESTONES = [3, 7, 14, 30];

function getNextMilestone(streak: number) {
  return STREAK_MILESTONES.find((milestone) => streak < milestone) ?? STREAK_MILESTONES[STREAK_MILESTONES.length - 1];
}

// [08 دائرة الستريك] الرسم والحركة
function StreakRing({ streak }: { streak: number }) {
  const nextMilestone = getNextMilestone(streak);
  const target = Math.min(1, Math.max(0, streak / nextMilestone));
  const [progress, setProgress] = useState(0);
  const [settled, setSettled] = useState(false);
  const currentProgress = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      currentProgress.current = target;
      setProgress(target);
      return;
    }
    setSettled(false);
    const from = currentProgress.current;
    const duration = 1700;
    const startAt = performance.now() + 150;
    let frame = 0;
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - startAt) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      const value = from + (target - from) * eased;
      currentProgress.current = value;
      setProgress(value);
      if (t < 1) frame = window.requestAnimationFrame(tick);
      else setSettled(true);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target]);

  const ringStyle = { '--streak-deg': `${progress * 360}deg` } as CSSProperties;

  return (
    <>
      <style>{`
        .streak-ring{position:relative;width:124px;height:124px;flex-shrink:0;border-radius:50%;background:#fff6f8;box-shadow:9px 9px 20px rgba(231,144,174,.30),-8px -8px 18px rgba(255,255,255,.95),inset 0 0 0 1px rgba(244,199,216,.55)}
        .streak-float{animation:streakFloat 4.6s ease-in-out infinite}
        .streak-track{position:absolute;inset:9px;border-radius:50%;background:#fff6f8;box-shadow:inset 5px 5px 10px rgba(231,144,174,.28),inset -5px -5px 10px rgba(255,255,255,.95)}
        .streak-arc{position:absolute;inset:9px;border-radius:50%;background:conic-gradient(from 0deg,#f5c4d5 0deg,#e790ae var(--streak-deg),transparent var(--streak-deg));-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 11px),#000 calc(100% - 10px));mask:radial-gradient(farthest-side,transparent calc(100% - 11px),#000 calc(100% - 10px));filter:drop-shadow(0 0 5px rgba(231,144,174,.45))}
        .streak-tip{position:absolute;inset:9px;transform:rotate(var(--streak-deg))}
        .streak-tip::after{content:'';position:absolute;top:0;left:50%;width:11px;height:11px;margin-left:-5.5px;border-radius:50%;background:#c96f91;box-shadow:0 0 0 2px #fff6f8,0 0 10px rgba(231,144,174,.7)}
        .streak-core{position:absolute;inset:22px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:50%;background:linear-gradient(145deg,#fff6f8,#fce8ef);box-shadow:5px 5px 11px rgba(231,144,174,.28),-4px -4px 9px rgba(255,255,255,.95)}
        .streak-flame{animation:streakFlamePulse 2.4s ease-in-out infinite}
        @keyframes streakFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
        @keyframes streakFlamePulse{0%,100%{transform:scale(1);opacity:.85}50%{transform:scale(1.18);opacity:1}}
        @media (prefers-reduced-motion: reduce){
        .streak-float,
        .streak-flame{animation:none}
        }
      `}</style>
      <div role="img" aria-label={`${streak} day streak`} style={ringStyle} className={`streak-ring ${settled ? 'streak-float' : ''}`}>
        <div className="streak-track" />
        <div className="streak-arc" />
        <div className="streak-tip" style={{ opacity: progress > 0.005 ? 1 : 0 }} />
        <div className="streak-core">
          <Flame className="streak-flame size-3.5 text-[#c96f91]" />
          <strong className="font-serif text-[28px] font-normal leading-none text-[#75485b]">{streak}</strong>
          <span className="mt-1 text-[9px] font-bold uppercase tracking-[.12em] text-[#75485b]/70">Day Streak</span>
        </div>
      </div>
    </>
  );
}

// [08 دائرة الستريك - الغلاف] عنوان الكارد وحجمه
function StreakCard({ streak }: { streak: number }) {
  return (
    <div className="home-rise streak-card-wrap flex min-w-0 flex-col items-center gap-2 pt-1" style={{ animationDelay: '140ms' }}>
      <div className="streak-scale">
        <div className="streak-scale-inner">
          <StreakRing streak={streak} />
        </div>
      </div>
    </div>
  );
}

// [09 شريط التقدم] ProgressBar المشترك للكاردات
function ProgressBar({ value, soft = false, label = 'Progress' }: { value: number; soft?: boolean; label?: string }) {
  const safeValue = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safeValue)}
      className={`card-progress-track h-1.5 w-[15%] min-w-[46px] overflow-hidden rounded-full ${soft ? 'bg-white/70' : 'bg-[#fffafb]'} border border-[#f3dfe6]/80`}
    >
      <div
        key={safeValue}
        className="card-progress-fill hj-fill h-full rounded-full"
        style={{ width: `${safeValue}%` }}
      />
    </div>
  );
}

// [11 نافذة XP] صف قاعدة XP
function XpRule({ label, points }: { label: string; points: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-white/75 px-3 py-2.5">
      <span className="text-[#684f56]">{label}</span>
      <strong className="shrink-0 text-[#75485b]">{points}</strong>
    </div>
  );
}

// [20 الهيكل الرئيسي للصفحة] HomePage
// Scales the frame's content as one piece so it always fits the frame (nothing falls out, spacing shrinks with it).
function useFitToFrame() {
  const shellRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const shell = shellRef.current;
    const inner = shell?.firstElementChild as HTMLElement | null;
    if (!shell || !inner) return;
    let raf = 0;
    const fit = () => {
      const cs = getComputedStyle(shell);
      const availH = shell.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const availW = shell.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (availH <= 0 || availW <= 0) return;
      let z = 1;
      for (let i = 0; i < 4; i++) {
        inner.style.zoom = String(z);
        inner.style.width = `${availW / z}px`;
        const natural = inner.getBoundingClientRect().height / z;
        const next = Math.min(1, availH / natural);
        if (Math.abs(next - z) < 0.002) break;
        z = next;
      }
      inner.style.zoom = String(z);
      inner.style.width = `${availW / z}px`;
    };
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
    const ro = new ResizeObserver(schedule);
    ro.observe(shell);
    const mo = new MutationObserver(schedule);
    mo.observe(inner, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', schedule); };
  }, []);
  return shellRef;
}

export function HomePage() {
  const shellRef = useFitToFrame();
  // [12 حالات الصفحة] useState وuseRef والتنقل
  const navigateRouter = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [openedMessage, setOpenedMessage] = useState<{ id: string; text: string } | null>(null);
  const [isOpeningMessage, setIsOpeningMessage] = useState(false);
  const [xpRulesOpen, setXpRulesOpen] = useState(false);
  const [streak, setStreak] = useState(0);
  const [name, setName] = useState('');
  const xpDialogRef = useRef<HTMLElement | null>(null);
  const xpTriggerRef = useRef<HTMLButtonElement | null>(null);
  const messageDialogRef = useRef<HTMLDivElement | null>(null);
  const [mascotDisplay, setMascotDisplay] = useState<{ state: HomeMascotState; message: string } | null>(null);
  const mascotInitializedRef = useRef(false);
  const firstOpenSnapshotRef = useRef<{ todayCompleted: number; todayTotal: number; streak: number } | null>(null);
  // دالة تنقل موحدة: تنتقل للرابط ثم تغلق القائمة الجانبية على الموبايل.
  const navigate = (href: string) => { navigateRouter(href); setMenuOpen(false); };

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      const metadata = data.user?.user_metadata ?? {};
      const rawName = metadata.full_name ?? metadata.name ?? metadata.display_name ?? '';
      const firstName = String(rawName).trim().split(/\s+/)[0] || String(data.user?.email ?? '').split('@')[0];
      setName(firstName);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let cancelled = false;

    async function enforcePlanningGate() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (cancelled || !user) return;

      const { data: firstCompletedMonth } = await supabase
        .from('monthly_plans')
        .select('id')
        .eq('user_id', user.id)
        .eq('is_planned', true)
        .limit(1)
        .maybeSingle();

      if (cancelled) return;

      // أول استخدام للمستخدم => مفيش إجبار على التخطيط
      if (!firstCompletedMonth) {
        return;
      }

      const today = new Date();
      const todayKey = `${today.getFullYear()}-${String(
        today.getMonth() + 1
      ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

      const monthKey = todayKey.slice(0, 7);

      const { data, error: gateError } = await supabase.rpc(
        'get_planning_gate',
        { target_date: todayKey }
      );

      if (cancelled || gateError) return;

      const gate = Array.isArray(data) ? data[0] : data;

      if (!gate) return;

      if (!gate.month_is_planned) {
        navigateRouter(
          `/month?month=${monthKey}&planning=required&then=week`,
          { replace: true }
        );
        return;
      }

      if (!gate.week_is_planned) {
        navigateRouter(
          `/week?date=${todayKey}&planning=required&return=${encodeURIComponent(
            `/day?date=${todayKey}`
          )}`,
          { replace: true }
        );
      }
    }

    void enforcePlanningGate();

    return () => {
      cancelled = true;
    };
  }, [navigateRouter]);

  // [16 تحميل الداشبورد] استدعاءات البيانات الحالية
  const loadDashboard = async () => {
    setError('');
    const { data, error: dashboardError } = await supabase.rpc('get_home_dashboard');
    if (dashboardError) { setError(dashboardError.message); setIsLoading(false); return; }
    setDashboard(data as DashboardPayload);
    const t = new Date();
    const todayKey = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const { data: streakValue, error: streakError } = await supabase.rpc('get_current_streak', { client_today: todayKey });
    if (streakError) setError(streakError.message); else setStreak(Number(streakValue ?? 0));
    setIsLoading(false);
  };

  useEffect(() => {
    void loadDashboard();
    const refresh = window.setInterval(() => void loadDashboard(), 60_000);
    window.addEventListener('focus', loadDashboard);
    return () => { window.clearInterval(refresh); window.removeEventListener('focus', loadDashboard); };
  }, []);

  // [17 الرسائل المستقبلية] فتح Future Message
  async function openFutureMessage(messageId: string) {
    if (isOpeningMessage) return;
    setIsOpeningMessage(true);
    setError('');
    const { data, error: openError } = await supabase.rpc('open_future_message', { message_id: messageId });
    if (openError) { setError(openError.message); setIsOpeningMessage(false); return; }
    const message = Array.isArray(data) ? data[0] : data;
    if (!message) { setError('This message is not ready or was already opened.'); setIsOpeningMessage(false); await loadDashboard(); return; }
    setOpenedMessage({ id: message.id, text: message.message_text });
    setIsOpeningMessage(false);
    await loadDashboard();
  }

  // [18 القيم المحسوبة] النسب والقيم المعروضة
  const xp = dashboard?.xp ?? 0;
  const level = dashboard?.level ?? 1;
  const xpProgress = dashboard ? Math.round((dashboard.xp_in_level / dashboard.xp_needed_per_level) * 100) : 0;
  const monthCompleted = dashboard?.month.completed ?? 0;
  const monthTotal = dashboard?.month.total ?? 0;
  const monthProgress = monthTotal > 0 ? Math.round((monthCompleted / monthTotal) * 100) : 0;
  const todayCompleted = dashboard?.today.completed ?? 0;
  const todayTotal = dashboard?.today.total ?? 0;
  const todayProgress = todayTotal > 0
    ? Math.max(0, Math.min(100, Math.round((todayCompleted / todayTotal) * 100)))
    : 0;
  // [19 منطق الاستيكر] اختيار الحالة والرسالة
  const getStatusMascot = (): { state: HomeMascotState; message: string } => {
    if (todayTotal > 0 && todayCompleted === todayTotal) {
      return { state: 'happy', message: 'You did it! So proud of you!' };
    }
    if (todayTotal > 0 && todayCompleted < todayTotal) {
      return { state: 'working', message: 'Let’s keep going!' };
    }
    return { state: 'hello', message: 'Your page is blank. Write something lovely.' };
  };

  useEffect(() => {
    if (isLoading || mascotInitializedRef.current) return;
    mascotInitializedRef.current = true;

    const currentDate = new Date();
    const todayKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
    let lastOpenDate = '';
    let lastMilestoneShown = 0;
    try {
      lastOpenDate = window.localStorage.getItem('homeMascotLastOpenDate') ?? '';
      lastMilestoneShown = Number(window.localStorage.getItem('homeMascotMilestoneShown') ?? 0);
      window.localStorage.setItem('homeMascotLastOpenDate', todayKey);
    } catch {
      lastOpenDate = '';
      lastMilestoneShown = 0;
    }

    // تحية حسب الوقت (صباح/ظهر/مساء) باسم المستخدم
    const getTimeGreeting = (): { state: HomeMascotState; message: string } => {
      const hour = currentDate.getHours();
      const who = name ? `, ${name}` : '';
      const message = hour >= 5 && hour < 12
        ? `Good morning${who}! A fresh page awaits.`
        : hour >= 12 && hour < 18
          ? `Good afternoon${who}! Keep glowing.`
          : `Good evening${who}! Rest well, you tried.`;
      return { state: 'hello', message };
    };

    // مستخدم جديد (لسه ما خطّطش ولا عمل أي نشاط): تحية ترحيبية دايماً، ومفيش "I missed you"
    const isNewUser = dashboard !== null
      && xp === 0
      && streak === 0
      && todayTotal === 0
      && monthTotal === 0
      && !dashboard.month.is_planned;
    if (isNewUser) {
      firstOpenSnapshotRef.current = { todayCompleted, todayTotal, streak };
      setMascotDisplay(getTimeGreeting());
      return;
    }

    if (lastOpenDate === todayKey) {
      setMascotDisplay(getStatusMascot());
      return;
    }

    firstOpenSnapshotRef.current = { todayCompleted, todayTotal, streak };
    const isUnseenMilestone = streak > 0 && streak % 20 === 0 && streak > lastMilestoneShown;
    if (isUnseenMilestone) {
      setMascotDisplay({ state: 'streak', message: `Wow! ${streak} days in a row!` });
      try {
        window.localStorage.setItem('homeMascotMilestoneShown', String(streak));
      } catch {
        // Local storage can be unavailable in private or restricted browsing modes.
      }
      return;
    }

    if (streak === 0) {
      setMascotDisplay({ state: 'missed', message: 'I missed you! Let’s begin again.' });
      return;
    }

    const hour = currentDate.getHours();
    const who = name ? `, ${name}` : '';
    const message = hour >= 5 && hour < 12
      ? `Good morning${who}! A fresh page awaits.`
      : hour >= 12 && hour < 18
        ? `Good afternoon${who}! Keep glowing.`
        : `Good evening${who}! Rest well, you tried.`;
    setMascotDisplay({ state: 'hello', message });
  }, [isLoading, todayCompleted, todayTotal, streak]);

  useEffect(() => {
    const dialog = xpRulesOpen ? xpDialogRef.current : openedMessage ? messageDialogRef.current : null;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (xpRulesOpen) setXpRulesOpen(false);
      if (openedMessage) setOpenedMessage(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (xpRulesOpen) xpTriggerRef.current?.focus();
      else previousFocus?.focus();
    };
  }, [xpRulesOpen, openedMessage]);

  useEffect(() => {
    const snapshot = firstOpenSnapshotRef.current;
    if (!snapshot) return;
    const dataChanged = snapshot.todayCompleted !== todayCompleted
      || snapshot.todayTotal !== todayTotal
      || snapshot.streak !== streak;
    if (!dataChanged) return;
    firstOpenSnapshotRef.current = null;
    setMascotDisplay(getStatusMascot());
  }, [todayCompleted, todayTotal, streak]);

  const statusMascot = getStatusMascot();
  const mascotState = mascotDisplay?.state ?? statusMascot.state;
  const mascotMessage = mascotDisplay?.message ?? statusMascot.message;

  // [18 القيم المحسوبة - القوائم] العناصر الحديثة والإشعارات
  const notifications: SidebarNotice[] = [
    ...(dashboard?.notifications ?? []).map((notice) => ({ id: notice.id, kind: 'notification' as const, title: notice.title, detail: notice.body ?? 'Open this reminder.', href: notice.href ?? undefined })),
    ...(dashboard?.ready_future_messages ?? []).map((message) => ({ id: `future-${message.id}`, kind: 'future-message' as const, title: 'A message from your past is ready', detail: 'Open your envelope.', messageId: message.id })),
  ];

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#fbe7ee] text-[#75485b]" style={{ backgroundImage: `url(${pinkPaperBackground})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Chewy&family=Poppins:wght@500;600;700&family=Cormorant+Garamond:ital,wght@0,600;0,700;1,500;1,600&family=Allura&display=swap');
        .hj-sans{font-family:'Poppins',ui-sans-serif,system-ui,sans-serif}
        .theme-hero::after{content:'';position:absolute;inset:7px;border:1px dashed rgba(220,120,158,.38);border-radius:24px;pointer-events:none;z-index:3}
        @media(max-width:767px){
        .theme-hero{min-height:285px}
        .theme-hero>div{min-height:285px;padding:2.2rem .5rem 2rem 2.2rem}
        }
        @media(max-width:390px){
        .theme-hero>div{padding-left:1.9rem}
        }
        .cloud-card{--k:.42;border-style:solid;border-color:transparent;background:transparent;border-width:calc(30px * var(--k));border-image-slice:74 84 38 38 fill;border-image-width:calc(74px * var(--k)) calc(84px * var(--k)) calc(38px * var(--k)) calc(38px * var(--k));border-image-repeat:round}
        @media (min-width:640px){
        .cloud-card{--k:.62}
        }
        .streak-scale{--s:.74;width:calc(124px * var(--s));height:calc(124px * var(--s))}
        .streak-scale-inner{width:124px;height:124px;transform:scale(var(--s));transform-origin:0 0}
        @media (min-width:640px){
        .streak-scale{--s:1}
        }
        @media (min-width:1280px){
        .streak-scale{--s:1.2}
        }
        .home-rise{animation:homeRise .8s ease-out backwards}
        @keyframes homeRise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:translateY(0)}}
        @keyframes homeRibbonSway{0%,100%{transform:rotate(0deg)}50%{transform:rotate(1.6deg)}}
        @keyframes homeFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
        @media (prefers-reduced-motion: reduce){
        .home-rise{animation:none}
        }
      `}</style>
      {/* [21 شاشة التحميل] */}
      {isLoading && (
        <div role="status" aria-live="polite" aria-label="Loading dashboard" className="fixed inset-0 z-[90] grid place-items-center bg-[#fbe7ee]/70 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <LoaderCircle aria-hidden="true" className="size-9 animate-spin text-[#c96f91]" />
            <span className="sr-only">Loading dashboard</span>
          </div>
        </div>
      )}
      {/* [22 رسالة الخطأ] */}
      {error && (
        <div role="alert" aria-live="assertive" className="fixed right-4 top-4 z-[95] max-w-sm rounded-2xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-900 shadow-xl">
          <p className="break-words">{error}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => { setIsLoading(true); void loadDashboard(); }} className="rounded-full bg-red-900 px-3 py-1.5 text-xs text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900">Retry</button>
            <button type="button" onClick={() => setError('')} className="rounded-full border border-red-900/30 px-3 py-1.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900">Dismiss</button>
          </div>
        </div>
      )}
      {/* [10 القائمة الجانبية] */}
      <SharedSidebar open={menuOpen} close={() => setMenuOpen(false)} notifications={notifications} activePage="home" onOpenFutureMessage={openFutureMessage} />
      <div className="relative min-h-screen lg:pl-[268px]">
        {/* [23 الهيدر] */}
        <header className="flex items-center justify-between px-3 py-3 sm:px-7 sm:py-4 lg:px-9"><button onClick={() => setMenuOpen(true)} className="grid size-11 place-items-center rounded-2xl border-2 border-[#f5c4d5] bg-[#fffafa] text-[#c96f91] shadow-sm lg:hidden" aria-label="Open menu"><Menu className="size-5" /></button></header>
        <div className="home-content-stack mx-auto flex min-h-0 w-full max-w-[644px] flex-1 flex-col px-3 sm:max-w-[676px] sm:px-7 lg:max-w-[1092px] lg:px-9">
          {/* [20 الهيكل الرئيسي للصفحة] */}
          <section ref={shellRef} className="content-shell relative flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-[calc(.65rem+env(safe-area-inset-bottom))] pt-2 sm:px-5 sm:pb-4 sm:pt-3 lg:px-8">
            <div className="relative z-[3] flex min-h-0 flex-1 flex-col gap-2 sm:gap-3">
              {/* [24 منطقة الترحيب] */}
              <div className="content-shell-welcome min-h-0 flex-[.82]">
                <section className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:gap-4">
                  <section className="theme-hero home-rise relative h-full min-h-0 min-w-0 overflow-hidden rounded-[32px] border-2 border-[#efb7cb] bg-[#fffafb] shadow-[0_18px_42px_rgba(137,68,95,.13)]">
                    <div className="relative z-[2] flex h-full min-h-0 flex-col items-center justify-center px-4 py-2 text-center sm:px-10">
                      <HomeMascot state={mascotState} message={mascotMessage} />
                    </div>
                  </section>
                  <StreakCard streak={streak} />
                </section>

              </div>
              {/* [32 CSS الكاردات / JSX] */}
              <section className="ornate-card-grid flex min-h-0 flex-[1.35] flex-col justify-center gap-4 sm:gap-3">
                {/* [25 كارد Your Score] */}
                <DashboardCard delay={180} className="score-card compact-stat-card lg:col-span-2">
                  <div className="compact-card-row">
                    <div className="compact-card-main">
                      <div className="score-heading-group">
                        <div className="compact-title-row">
                          <p className="compact-label">Your Score</p>
                          <button
                            ref={xpTriggerRef}
                            type="button"
                            onClick={(event) => { event.stopPropagation(); setXpRulesOpen(true); }}
                            aria-label="Show XP rules"
                            aria-haspopup="dialog"
                            aria-expanded={xpRulesOpen}
                            title="How XP works"
                            className="compact-info-button"
                          >
                            <Info className="size-3" />
                          </button>
                        </div>
                        <div className="compact-value-row">
                          <strong className="compact-value">{xp} XP</strong>
                          <span className="compact-pill">Level {level}</span>
                        </div>
                      </div>
                      <div className="score-progress-row">
                        <span className="score-meta-text whitespace-nowrap">Progress to Level {level + 1}</span>
                        <ProgressBar value={xpProgress} label={`XP progress to level ${level + 1}`} />
                        <span className="score-progress-percent whitespace-nowrap">{xpProgress}%</span>
                      </div>
                    </div>
                    <span className="compact-card-icon"><Flame className="size-4" /></span>
                  </div>
                </DashboardCard>

                {/* [26 كارد Today's Progress] */}
                <DashboardCard delay={260} onClick={() => navigate('/day')} className="today-progress-card compact-stat-card col-span-2 lg:col-span-2">
                  <div className="compact-card-row">
                    <div className="compact-card-main">
                      <p className="compact-label">Today’s Progress</p>
                      <div className="compact-value-row">
                        <strong className="compact-value">{todayProgress}%</strong>
                        <span className="compact-count">{todayCompleted} / {todayTotal} completed</span>
                      </div>
                      <div className="compact-progress-action">
                        <ProgressBar value={todayProgress} label="Today’s progress" />
                      </div>
                    </div>
                    <span className="compact-card-icon"><ListChecks className="size-4" /></span>
                  </div>
                </DashboardCard>

                {/* [27 كارد This Month] */}
                <DashboardCard delay={340} onClick={() => navigate('/month')} className="month-card compact-stat-card col-span-2 lg:col-span-3">
                  <div className="compact-card-row">
                    <div className="compact-card-main">
                      <p className="compact-label">This Month</p>
                      <div className="compact-value-row">
                        <strong className="compact-value">{monthProgress}%</strong>
                        <span className="compact-count">{monthCompleted} / {monthTotal} completed</span>
                      </div>
                      <ProgressBar value={monthProgress} soft label="This month’s progress" />
                    </div>
                    <span className="compact-card-icon"><CalendarHeart className="size-4" /></span>
                  </div>
                </DashboardCard>
              </section>

            </div>
          </section>
          {/* [28 زر Continue] */}
          <section className="continue-section relative z-[20] flex shrink-0 justify-center pt-1 pb-[calc(.5rem+env(safe-area-inset-bottom))] sm:pt-2 sm:pb-3">
            <ContinueButton onClick={() => navigate('/year')} />
          </section>
        </div>
      </div>
      {/* [11 نافذة XP] */}
      {xpRulesOpen && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-[#3f2830]/55 p-4 backdrop-blur-sm"
          onClick={() => setXpRulesOpen(false)}
        >
          <section
            ref={xpDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="xp-rules-title"
            className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-[30px] border border-white/80 bg-[#fffafa] p-6 shadow-[0_30px_90px_rgba(61,31,40,.38)] sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setXpRulesOpen(false)}
              aria-label="Close XP rules"
              className="absolute right-5 top-5 grid size-10 place-items-center rounded-full bg-[#fce8ef] text-[#75485b] transition hover:bg-[#f5c4d5]"
            >
              <X className="size-5" />
            </button>

            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#c96f91]">Your progress system</p>
            <h2 id="xp-rules-title" className="mt-2 pr-12 font-serif text-3xl italic text-[#533b45] sm:text-4xl">How XP works</h2>
            <p className="mt-3 text-sm leading-6 text-[#806a71]">XP rewards real planning and completed work. Simply opening the app or moving between pages does not earn points.</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-[22px] border border-[#f5c4d5] bg-[#fff6f8] p-5">
                <div className="flex items-center gap-2 text-[#75485b]"><Trophy className="size-5" /><h3 className="font-semibold">Earn XP</h3></div>
                <div className="mt-4 space-y-3 text-sm">
                  <XpRule label="First real activity of the day" points="+2 XP" />
                  <XpRule label="Complete a daily task" points="+5 XP" />
                  <XpRule label="Complete a weekly goal" points="+20 XP" />
                  <XpRule label="Complete a monthly goal" points="+50 XP" />
                  <XpRule label="Complete every goal in a category" points="+100 XP" />
                </div>
              </div>

              <div className="rounded-[22px] border border-[#f5c4d5] bg-[#fff6f8] p-5">
                <div className="flex items-center gap-2 text-[#75485b]"><Flame className="size-5" /><h3 className="font-semibold">Streak bonuses</h3></div>
                <div className="mt-4 space-y-3 text-sm">
                  <XpRule label="3-day streak" points="+10 XP" />
                  <XpRule label="7-day streak" points="+30 XP" />
                  <XpRule label="14-day streak" points="+60 XP" />
                  <XpRule label="30-day streak" points="+100 XP" />
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-[22px] border border-[#e8cfd5] bg-white p-5">
              <h3 className="font-semibold text-[#633f49]">Good to know</h3>
              <ul className="mt-3 space-y-2 text-sm leading-6 text-[#806a71]">
                <li>• Daily activity XP is awarded only once per day.</li>
                <li>• The same achievement cannot award points twice.</li>
                <li>• Reopening a completed goal or task removes its completion XP.</li>
                <li>• Each next level requires more XP than the previous one.</li>
              </ul>
            </div>
          </section>
        </div>
      )}
      {/* [29 نافذة الرسالة المستقبلية] */}
      {openedMessage && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-[#3f2830]/55 p-4 backdrop-blur-sm" onClick={() => setOpenedMessage(null)}>
          <div
            ref={messageDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="future-message-title"
            tabIndex={-1}
            className="relative w-full max-w-xl animate-[envelopeArrive_.7s_ease-out] focus:outline-none"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="relative z-20 mx-auto w-[92%] rounded-[28px] border border-white/80 bg-[#fffafa] p-7 text-center shadow-[0_30px_90px_rgba(61,31,40,.38)] sm:p-10">
              <p id="future-message-title" className="text-[10px] font-bold uppercase tracking-[.24em] text-[#c96f91]">A message from your past</p>
              <p className="mt-6 whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-serif text-xl italic leading-9 text-[#594249]">{openedMessage.text}</p>
              <button type="button" onClick={() => setOpenedMessage(null)} className="mt-8 rounded-full bg-[#c96f91] px-7 py-3 text-sm font-semibold text-white transition hover:bg-[#b45f82]">Close</button>
            </div>
            <div className="relative z-10 mx-auto -mt-7 h-36 w-[86%] overflow-hidden rounded-b-[28px] bg-[#fceff3] shadow-xl"><div className="absolute left-1/2 top-0 h-28 w-28 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#f5e4e7]" /></div>
          </div>
        </div>
      )}

      <style>{`
        .content-shell{isolation:isolate; overflow:visible; border:1.5px solid #efb7cb; border-radius:38px; background:linear-gradient(145deg,#fff8fa 0%,#fcecf2 52%,#f9e4ec 100%); box-shadow:0 22px 54px rgba(137,68,95,.14),inset 0 1px 0 rgba(255,255,255,.98);}
        .content-shell::before{content:''; position:absolute; inset:9px; border:1px dashed rgba(220,120,158,.34); border-radius:29px; pointer-events:none; z-index:0;}
        .content-shell .cloud-card{background:rgba(255,252,252,.82)!important; border:1px solid rgba(239,183,203,.9)!important; box-shadow:0 10px 24px rgba(137,68,95,.08),inset 0 1px 0 white!important;}
        .content-shell .cloud-card::before{border-color:rgba(220,120,158,.28)!important;}
        @media(max-width:767px){
        .content-shell{margin-top:3.5rem!important;padding:4.8rem .65rem 6.6rem!important;border-radius:27px}
        .content-shell::before{inset:6px;border-radius:21px}
        .content-shell .cloud-card{border-radius:19px!important}
        }
        @media(max-width:390px){
        .content-shell{padding-top:4.4rem!important;padding-bottom:5.8rem!important}
        }
        html,
                body{overflow-y:auto!important;}
        .content-shell{overflow:visible!important; min-height:calc(100vh - 6rem);}
        .content-shell-welcome{position:relative; z-index:4; margin-bottom:1.5rem;}
        .content-shell-welcome > section{margin:0!important;}
        .content-shell .theme-hero{background:transparent!important; border:0!important; box-shadow:none!important; overflow:visible!important;}
        .content-shell .theme-hero::after{display:none!important;}
        .content-shell .theme-hero > div{min-height:250px!important; padding-top:1rem!important; padding-bottom:.5rem!important;}
        .content-shell .streak-scale{--s:1.36!important;}
        @media(max-width:1023px){
        .content-shell .streak-scale{--s:1.15!important}
        }
        @media(max-width:767px){
        .content-shell{margin-top:2.8rem!important;padding:5.2rem .65rem 6.8rem!important;min-height:auto}
        .content-shell-welcome{margin-bottom:.75rem}
        .content-shell-welcome > section{grid-template-columns:minmax(0,1.45fr) minmax(92px,.55fr)!important;gap:.35rem!important}
        .content-shell .theme-hero{min-height:265px!important}
        .content-shell .theme-hero > div{min-height:265px!important;padding:2.2rem .4rem 1.2rem 1rem!important}
        .content-shell .streak-scale{--s:.78!important}
        }
        @media(max-width:390px){
        .content-shell{padding-top:4.8rem!important;padding-bottom:6rem!important}
        .content-shell-welcome > section{grid-template-columns:minmax(0,1.5fr) minmax(78px,.5fr)!important}
        .content-shell .streak-scale{--s:.66!important}
        }
        .content-shell .streak-scale{--s: 1.82 !important;}
        @media (max-width: 1023px){
        .content-shell .streak-scale{--s: 1.48 !important;}
        }
        @media (max-width: 767px){
        .content-shell .streak-scale{--s: 1.08 !important;}
        }
        @media (max-width: 480px){
        .content-shell .streak-scale{--s: .96 !important;}
        }
        @media (max-width: 390px){
        .content-shell .streak-scale{--s: .86 !important;}
        }
        .content-shell .streak-scale{--s: 2.08 !important;}
        @media (max-width: 1023px){
        .content-shell .streak-scale{--s: 1.7 !important;}
        }
        @media (max-width: 767px){
        .content-shell .streak-scale{--s: 1.28 !important;}
        }
        @media (max-width: 480px){
        .content-shell .streak-scale{--s: 1.12 !important;}
        }
        @media (max-width: 390px){
        .content-shell .streak-scale{--s: 1 !important;}
        }
        .ornate-card-grid{grid-template-columns: minmax(0, 1fr) !important; align-items: stretch;}
        .ornate-card-grid > *{grid-column: auto !important; min-height: 250px; padding: 3.6rem 3.4rem 3.2rem !important;}
        .content-shell .cloud-card{overflow: hidden !important; border: 0 !important; border-radius: 0 !important; background-color: transparent !important; box-shadow: 0 24px 45px rgba(111, 65, 78, .18) !important; transform: none !important;}
        .content-shell .cloud-card::before,
                .content-shell .cloud-card::after{display: none !important;}
        .content-shell .cloud-card > *{position: relative; z-index: 2;}
        .content-shell .cloud-card:hover{transform: translateY(-7px) !important; box-shadow: 0 34px 58px rgba(111, 65, 78, .24) !important;}
        @media (min-width: 768px){
        .ornate-card-grid{grid-template-columns: repeat(2, minmax(0, 1fr)) !important;}
        }
        @media (max-width: 1023px){
        .ornate-card-grid > *{min-height: 230px; padding: 3.2rem 2.7rem 2.8rem !important;}
        }
        @media (max-width: 767px){
        .ornate-card-grid{gap: 1.15rem !important;}
        .ornate-card-grid > *{width: 100%; min-height: 215px; padding: 3rem 2.35rem 2.6rem !important;}
        }
        @media (max-width: 390px){
        .ornate-card-grid > *{min-height: 205px; padding: 2.75rem 2rem 2.35rem !important;}
        }
        .ornate-card-grid{display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; column-gap: 1.6rem !important; row-gap: 2.1rem !important; align-items: start !important; padding: 1.25rem .35rem 4.5rem !important;}
        .ornate-card-grid > *{width: 100% !important; min-height: 255px !important; grid-column: auto !important;}
        .ornate-card-grid > :nth-child(odd){justify-self: start !important; transform: translateY(0) !important;}
        .ornate-card-grid > :nth-child(even){justify-self: end !important; transform: translateY(76px) !important;}
        .ornate-card-grid > :nth-child(odd):hover{transform: translateY(-7px) !important;}
        .ornate-card-grid > :nth-child(even):hover{transform: translateY(65px) !important;}
        @media (max-width: 767px){
        .ornate-card-grid{display: flex !important; flex-direction: column !important; gap: 1.1rem !important; padding: .75rem .1rem 1rem !important;}
        .ornate-card-grid > *{width: 88% !important; min-height: 215px !important; margin: 0 !important;}
        .ornate-card-grid > :nth-child(odd){align-self: flex-start !important; transform: none !important;}
        .ornate-card-grid > :nth-child(even){align-self: flex-end !important; transform: none !important;}
        .ornate-card-grid > :nth-child(odd):hover,
                .ornate-card-grid > :nth-child(even):hover{transform: translateY(-4px) !important;}
        }
        @media (max-width: 390px){
        .ornate-card-grid > *{width: 91% !important;}
        }
        .content-shell .ornate-image-card{position: relative !important; overflow: visible !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; background: transparent !important; box-shadow: 0 24px 45px rgba(111,65,78,.18) !important; isolation: isolate !important;}
        .content-shell .ornate-image-card::before,
                .content-shell .ornate-image-card::after{display: none !important;}
        .ornate-image-card-content{min-height: 255px; padding: 3.7rem 3.5rem 3.15rem;}
        .ornate-image-card:hover{box-shadow: 0 34px 58px rgba(111,65,78,.24) !important;}
        @media(max-width:1023px){
        .ornate-image-card-content{min-height:230px;padding:3.25rem 2.75rem 2.75rem}
        }
        @media(max-width:767px){
        .ornate-image-card-content{min-height:215px;padding:3rem 2.35rem 2.55rem}
        }
        @media(max-width:390px){
        .ornate-image-card-content{min-height:205px;padding:2.75rem 2rem 2.3rem}
        }
        .content-shell .ornate-image-card{position: relative !important; display: grid !important; min-height: 310px !important; padding: 0 !important; overflow: hidden !important; background: transparent !important; isolation: isolate !important;}
        .content-shell .ornate-image-card-content{position: relative !important; inset: auto !important; z-index: 2 !important; display: flex !important; min-width: 0 !important; min-height: 310px !important; flex-direction: column !important; justify-content: center !important; padding: 3.9rem 3.6rem 3.25rem !important; background: transparent !important;}
        .content-shell .ornate-image-card-content > *{position: relative !important; z-index: 3 !important;}
        @media (max-width: 1023px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 285px !important;}
        .content-shell .ornate-image-card-content{padding: 3.5rem 3rem 2.9rem !important;}
        }
        @media (max-width: 767px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 260px !important;}
        .content-shell .ornate-image-card-content{padding: 3.15rem 2.55rem 2.55rem !important;}
        }
        @media (max-width: 390px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 245px !important;}
        .content-shell .ornate-image-card-content{padding: 2.9rem 2.15rem 2.35rem !important;}
        }
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 420px !important;}
        .content-shell .ornate-image-card-content{justify-content: center !important; padding: 7.2rem 4rem 4.6rem !important;}
        .content-shell .ornate-image-card{box-shadow: 0 24px 48px rgba(105,65,75,.18) !important;}
        .content-shell .ornate-image-card:hover{box-shadow: 0 34px 62px rgba(105,65,75,.24) !important;}
        @media(max-width:1023px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height:380px!important}
        .content-shell .ornate-image-card-content{padding:6.3rem 3.2rem 4rem!important}
        }
        @media(max-width:767px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height:360px!important}
        .content-shell .ornate-image-card-content{padding:5.9rem 2.8rem 3.8rem!important}
        }
        @media(max-width:390px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height:335px!important}
        .content-shell .ornate-image-card-content{padding:5.3rem 2.35rem 3.3rem!important}
        }
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 360px !important;}
        .content-shell .ornate-image-card-content{padding: 6rem 3.6rem 4rem !important;}
        @media (max-width: 1023px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 340px !important;}
        .content-shell .ornate-image-card-content{padding: 5.5rem 3rem 3.6rem !important;}
        }
        @media (max-width: 767px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 320px !important;}
        .content-shell .ornate-image-card-content{padding: 5rem 2.55rem 3.35rem !important;}
        }
        @media (max-width: 390px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 300px !important;}
        .content-shell .ornate-image-card-content{padding: 4.65rem 2.2rem 3rem !important;}
        }
        @media (min-width: 1024px){
        header{position: absolute !important; top: 0 !important; right: 0 !important; z-index: 30 !important; width: auto !important; height: 0 !important; min-height: 0 !important; padding: 0 !important;}
        header > p{position: fixed !important; top: 1.15rem !important; right: 2.25rem !important;}
        header + div{padding-top: 1rem !important; padding-bottom: 1rem !important;}
        .content-shell{margin-top: 0 !important; padding-top: 2.25rem !important; padding-bottom: 2.25rem !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 285px !important; height: 285px !important;}
        .content-shell .ornate-image-card-content{padding: 4.4rem 3rem 2.8rem !important;}
        .ornate-card-grid{row-gap: 1.15rem !important;}
        }
        @media (min-width: 1024px) and (max-height: 850px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 250px !important; height: 250px !important;}
        .content-shell .ornate-image-card-content{padding: 3.8rem 2.7rem 2.4rem !important;}
        }
        @media (max-width: 1023px){
        .content-shell{margin-top: .75rem !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 280px !important;}
        .content-shell .ornate-image-card-content{padding: 4.2rem 2.5rem 2.7rem !important;}
        }
        @media (max-width: 767px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 250px !important;}
        .content-shell .ornate-image-card-content{padding: 3.7rem 2.1rem 2.35rem !important;}
        }
        @media (min-width: 1024px){
        html,
                body,
                #root{height: 100%; min-height: 100%; overflow: hidden !important;}
        .relative.min-h-screen.lg\:pl-\[268px\]{height: 100dvh !important; min-height: 100dvh !important; overflow: hidden !important;}
        header + div{height: 100dvh !important; max-height: 100dvh !important; padding-top: .35rem !important; padding-bottom: .35rem !important; overflow: hidden !important;}
        .content-shell{height: calc(100dvh - .7rem) !important; min-height: 0 !important; margin-top: 0 !important; padding-top: 1.15rem !important; padding-bottom: .7rem !important; overflow: visible !important;}
        .content-shell-welcome > section,
                .theme-hero,
                .theme-hero > div{min-height: 210px !important;}
        .theme-hero > div{padding-top: .65rem !important; padding-bottom: .55rem !important;}
        .content-shell .streak-scale{--s: 1.08 !important;}
        .ornate-card-grid{margin-top: .35rem !important; row-gap: .25rem !important; padding-top: 0 !important; padding-bottom: 0 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 190px !important; height: 190px !important;}
        .content-shell .ornate-image-card-content{padding: 2.9rem 2.45rem 1.9rem !important;}
        .continue-clean{min-height: 46px !important; padding-top: .58rem !important; padding-bottom: .58rem !important;}
        }
        @media (min-width: 1024px) and (max-height: 800px){
        .content-shell-welcome > section,
                .theme-hero,
                .theme-hero > div{min-height: 182px !important;}
        .content-shell .streak-scale{--s: .96 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 166px !important; height: 166px !important;}
        .content-shell .ornate-image-card-content{padding: 2.45rem 2.2rem 1.55rem !important;}
        }
        @media (max-width: 1023px){
        .content-shell{margin-top: .45rem !important; padding-top: 1.5rem !important; padding-bottom: 2rem !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 210px !important; height: 210px !important;}
        .content-shell .ornate-image-card-content{padding: 3.2rem 2.35rem 2rem !important;}
        .ornate-card-grid{gap: .45rem !important;}
        }
        @media (max-width: 767px){
        .content-shell{margin-top: .25rem !important; padding-top: 1.1rem !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 180px !important; height: 180px !important;}
        .content-shell .ornate-image-card-content{padding: 2.65rem 2rem 1.65rem !important;}
        }
        @media (max-width: 390px){
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 164px !important; height: 164px !important;}
        .content-shell .ornate-image-card-content{padding: 2.35rem 1.75rem 1.45rem !important;}
        }
        @media (min-width: 1024px){
        .content-shell .streak-scale{--s: 1.28 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 160px !important; height: 160px !important;}
        .content-shell .ornate-image-card-content{padding: 2.35rem 2.15rem 1.45rem !important;}
        .ornate-card-grid{margin-top: .15rem !important; row-gap: .12rem !important;}
        }
        @media (min-width: 1024px) and (max-height: 800px){
        .content-shell .streak-scale{--s: 1.2 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 142px !important; height: 142px !important;}
        .content-shell .ornate-image-card-content{padding: 2rem 1.95rem 1.25rem !important;}
        }
        @media (max-width: 1023px){
        .content-shell .streak-scale{--s: .78 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 170px !important; height: 170px !important;}
        .content-shell .ornate-image-card-content{padding: 2.5rem 2rem 1.55rem !important;}
        }
        @media (max-width: 767px){
        .content-shell .streak-scale{--s: .66 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 148px !important; height: 148px !important;}
        .content-shell .ornate-image-card-content{padding: 2.15rem 1.75rem 1.3rem !important;}
        }
        @media (max-width: 390px){
        .content-shell .streak-scale{--s: .58 !important;}
        .content-shell .ornate-image-card,
                .content-shell .ornate-image-card-content{min-height: 136px !important; height: 136px !important;}
        }
        @media (min-width: 1024px){
        .theme-hero{overflow: visible !important;}
        .ornate-card-grid{display: grid !important; grid-template-columns: minmax(0,1fr) !important; grid-auto-flow: row !important; row-gap: .05rem !important; overflow: visible !important;}
        .ornate-card-grid > *{grid-column: 1 !important;}
        .ornate-card-grid > :nth-child(1){width: 53% !important; justify-self: start !important; margin-left: 1.5% !important; transform: translateY(0) rotate(-.35deg) !important;}
        .ornate-card-grid > :nth-child(2){width: 48% !important; justify-self: end !important; margin-right: 5.5% !important; transform: translateY(-13px) rotate(.3deg) !important;}
        .ornate-card-grid > :nth-child(3){width: 50% !important; justify-self: start !important; margin-left: 7% !important; transform: translateY(-25px) rotate(-.18deg) !important;}
        .ornate-card-grid > :nth-child(1):hover{transform: translateY(0) rotate(-.35deg) scale(1.035) !important;}
        .ornate-card-grid > :nth-child(2):hover{transform: translateY(-13px) rotate(.3deg) scale(1.035) !important;}
        .ornate-card-grid > :nth-child(3):hover{transform: translateY(-25px) rotate(-.18deg) scale(1.035) !important;}
        }
        @media (min-width: 1024px){
        .ornate-card-grid{row-gap: 1.35rem !important;}
        .ornate-card-grid > :nth-child(1){transform: translateY(0) rotate(-.35deg) !important;}
        .ornate-card-grid > :nth-child(2){transform: translateY(2px) rotate(.3deg) !important;}
        .ornate-card-grid > :nth-child(3){transform: translateY(4px) rotate(-.18deg) !important;}
        .ornate-card-grid > :nth-child(1):hover{transform: translateY(0) rotate(-.35deg) scale(1.035) !important;}
        .ornate-card-grid > :nth-child(2):hover{transform: translateY(2px) rotate(.3deg) scale(1.035) !important;}
        .ornate-card-grid > :nth-child(3):hover{transform: translateY(4px) rotate(-.18deg) scale(1.035) !important;}
        }
        .theme-hero > div{overflow: visible !important;}
        .home-mascot{position:relative; width:min(100%,660px); min-height:250px; margin:0 auto;}
        .home-mascot-image{position:absolute; z-index:2; left:1%; bottom:-7%; width:clamp(190px,25vw,300px); max-height:290px; object-fit:contain; object-position:left bottom; filter:drop-shadow(0 15px 19px rgba(117,72,91,.16)); animation:mascotFloat 4.8s ease-in-out infinite;}
        .home-mascot-bubble{position:absolute; z-index:5; top:3%; left:39%; width:min(56%,330px); min-height:104px; display:grid; place-items:center; padding:1.15rem 1.55rem; border:2px solid rgba(239,183,203,.95); border-radius:48% 52% 50% 46% / 52% 46% 54% 48%; background:rgba(255,250,251,.98); color:#8f5269; box-shadow:0 15px 30px rgba(137,68,95,.14),inset 0 1px 0 #fff; font-family:'Cormorant Garamond',Georgia,serif; font-size:clamp(1.28rem,1.85vw,1.85rem); font-style:italic; font-weight:700; line-height:1.04; text-align:center; animation:bubbleIn .65s cubic-bezier(.2,.85,.3,1) both;}
        .home-mascot-dot{position:absolute; z-index:4; border:2px solid rgba(239,183,203,.95); border-radius:999px; background:#fffafb; box-shadow:0 5px 12px rgba(137,68,95,.12); animation:dotPop .45s ease-out both;}
        .home-mascot-dot-1{left:31%; top:55%; width:12px; height:12px; animation-delay:.08s;}
        .home-mascot-dot-2{left:34%; top:46%; width:18px; height:18px; animation-delay:.18s;}
        .home-mascot-dot-3{left:36.5%; top:35%; width:25px; height:25px; animation-delay:.28s;}
        @keyframes mascotFloat{0%,100%{transform:translateY(0) rotate(-1deg)} 50%{transform:translateY(-6px) rotate(1deg)}}
        @keyframes bubbleIn{from{opacity:0;transform:translateY(20px) scale(.9)} to{opacity:1;transform:none}}
        @keyframes dotPop{from{opacity:0;transform:scale(.25)} to{opacity:1;transform:scale(1)}}
        @media (min-width:1024px){
        .theme-hero{border:0 !important; box-shadow:none !important; background:transparent !important;}
        .theme-hero > div{min-height:292px !important; padding:1.35rem 2.25rem 1rem !important;}
        .home-mascot{min-height:276px; width:min(100%,700px);}
        .home-mascot-image{left:7%; bottom:-1%; width:clamp(225px,22vw,315px); max-height:305px;}
        .home-mascot-bubble{top:18%; left:45%; width:min(48%,310px); min-height:96px; padding:1rem 1.35rem;}
        .home-mascot-dot-1{left:36%; top:58%;}
        .home-mascot-dot-2{left:39%; top:49%;}
        .home-mascot-dot-3{left:42%; top:39%;}
        }
        @media (max-width:1023px){
        .home-mascot{min-height:220px;}
        .home-mascot-image{width:clamp(165px,31vw,235px); bottom:-3%;}
        .home-mascot-bubble{left:39%; width:57%; min-height:92px; padding:.9rem 1.15rem; font-size:clamp(1.08rem,2.7vw,1.48rem);}
        .home-mascot-dot-1{left:32%; top:55%;}
        .home-mascot-dot-2{left:35%; top:46%;}
        .home-mascot-dot-3{left:37.5%; top:35%;}
        }
        @media (max-width:767px){
        .content-shell-welcome > section{grid-template-columns:minmax(0,1fr) 82px !important;}
        .home-mascot{min-height:184px; width:100%;}
        .home-mascot-image{left:-6%; bottom:-1%; width:145px; max-height:170px;}
        .home-mascot-bubble{top:3%; left:34%; width:64%; min-height:74px; padding:.68rem .75rem; border-width:1.5px; font-size:.95rem; line-height:1.02;}
        .home-mascot-dot-1{left:27%; top:56%; width:9px; height:9px; border-width:1px;}
        .home-mascot-dot-2{left:29.5%; top:47%; width:13px; height:13px; border-width:1px;}
        .home-mascot-dot-3{left:32%; top:37%; width:18px; height:18px; border-width:1px;}
        }
        @media (max-width:390px){
        .home-mascot{min-height:168px;}
        .home-mascot-image{left:-8%; width:132px; max-height:154px;}
        .home-mascot-bubble{left:33%; width:66%; min-height:68px; padding:.58rem .62rem; font-size:.84rem;}
        }
        @media (prefers-reduced-motion:reduce){
        .home-mascot-image,
                .home-mascot-bubble,
                .home-mascot-dot{animation:none !important;}
        }
        .content-shell{border:0 !important; outline:0 !important; box-shadow:none !important; background:transparent !important;}
        .content-shell::before,
                .content-shell::after{content:none !important; display:none !important; border:0 !important;}
        .cloud-card.ornate-image-card{overflow:hidden !important; border:1px solid rgba(255,255,255,.88) !important; border-radius:28px !important; background:linear-gradient(145deg,rgba(255,253,253,.98),rgba(255,244,248,.96)) !important; box-shadow:0 20px 42px rgba(133,70,94,.20),0 6px 16px rgba(201,111,145,.12),inset 0 1px 0 rgba(255,255,255,.98) !important; backdrop-filter:blur(8px);}
        .cloud-card.ornate-image-card:hover{box-shadow:0 26px 50px rgba(133,70,94,.24),0 8px 20px rgba(201,111,145,.15),inset 0 1px 0 #fff !important;}
        .ornate-image-card-content{padding:.35rem .45rem;}
        @media (min-width:1024px){
        .home-mascot-bubble{left:53%; top:15%; width:min(43%,320px);}
        .home-mascot-dot-1{left:43%; top:68%;}
        .home-mascot-dot-2{left:46%; top:55%;}
        .home-mascot-dot-3{left:49%; top:41%;}
        }
        @media (max-width:767px){
        .content-shell{margin-top:.35rem !important; padding:1.05rem .72rem 2.25rem !important; border:1.5px solid rgba(239,183,203,.95) !important; border-radius:27px !important; background:linear-gradient(160deg,rgba(255,250,251,.82),rgba(252,232,239,.68)) !important; box-shadow:0 16px 36px rgba(117,72,91,.16),inset 0 1px 0 rgba(255,255,255,.95) !important;}
        .content-shell::before{content:'' !important; display:block !important; position:absolute !important; inset:6px !important; pointer-events:none !important; border:1px solid rgba(255,255,255,.86) !important; border-radius:21px !important;}
        .content-shell-welcome{margin-bottom:.6rem !important;}
        .content-shell-welcome > section{grid-template-columns:minmax(0,1fr) 96px !important; align-items:center !important; gap:.35rem !important;}
        .content-shell .theme-hero > div{min-height:218px !important; padding:.25rem .15rem 0 !important;}
        .home-mascot{min-height:214px !important;}
        .home-mascot-image{left:50% !important; bottom:-5px !important; width:178px !important; max-height:166px !important; transform:translateX(-55%) !important;}
        .home-mascot-bubble{z-index:4 !important; top:0 !important; left:3% !important; width:94% !important; min-height:62px !important; padding:.58rem .72rem !important; border-width:1px !important; border-radius:20px !important; font-size:.86rem !important; line-height:1.05 !important; text-align:center !important;}
        .home-mascot-dot{display:none !important;}
        .content-shell .streak-scale{--s:.88 !important; margin-left:-10px !important;}
        .content-shell-welcome > section > div:last-child{transform:translateX(-7px) !important; gap:.2rem !important;}
        .ornate-card-grid{margin-top:.45rem !important; gap:.65rem !important;}
        .cloud-card.ornate-image-card{border-radius:20px !important; box-shadow:0 10px 24px rgba(133,70,94,.17),0 3px 8px rgba(201,111,145,.10) !important;}
        .ornate-image-card-content{padding:.05rem .1rem !important;}
        }
        @media (max-width:767px){
        .home-mascot{min-height:220px !important; overflow:visible !important;}
        .home-mascot-image{left:50% !important; bottom:-3px !important; width:184px !important; max-height:172px !important; transform:translateX(-54%) !important;}
        .home-mascot-bubble{top:-2px !important; left:8% !important; width:84% !important; min-height:76px !important; padding:.72rem 1rem !important; border:1.5px solid rgba(222,139,169,.75) !important; border-radius:46% 54% 48% 52% / 58% 48% 52% 42% !important; background:linear-gradient(145deg,rgba(255,255,255,.98),rgba(255,240,246,.97)) !important; box-shadow:0 10px 24px rgba(117,72,91,.16),inset 0 1px 0 #fff !important; font-size:.9rem !important; line-height:1.15 !important;}
        .home-mascot-bubble::before,
                .home-mascot-bubble::after{content:''; position:absolute; background:rgba(255,248,251,.98); border:1.5px solid rgba(222,139,169,.68); border-radius:50%; box-shadow:0 5px 11px rgba(117,72,91,.10);}
        .home-mascot-bubble::before{width:18px; height:18px; left:24%; bottom:-18px;}
        .home-mascot-bubble::after{width:10px; height:10px; left:20%; bottom:-31px;}
        .home-mascot-dot{display:block !important; z-index:4 !important; background:#fff7fa !important; border:1px solid rgba(222,139,169,.62) !important; box-shadow:0 4px 9px rgba(117,72,91,.10) !important;}
        .home-mascot-dot-1{width:7px !important; height:7px !important; left:27% !important; top:52% !important;}
        .home-mascot-dot-2{width:10px !important; height:10px !important; left:23% !important; top:43% !important;}
        .home-mascot-dot-3{width:13px !important; height:13px !important; left:20% !important; top:34% !important;}
        .ornate-card-grid{display:flex !important; flex-direction:column !important; align-items:stretch !important; gap:.8rem !important; margin-top:.35rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{width:75% !important; max-width:75% !important; min-height:0 !important; grid-column:auto !important; margin:0 !important; padding:.68rem .74rem !important; transform:none !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(odd){align-self:flex-start !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(even){align-self:flex-end !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:hover{transform:scale(1.025) !important;}
        .ornate-card-grid .text-\[10px\]{font-size:.58rem !important;}
        .ornate-card-grid .grid.size-9,
                .ornate-card-grid .grid.size-10,
                .ornate-card-grid .grid.sm\:size-11,
                .ornate-card-grid .grid.sm\:size-12{width:1.8rem !important; height:1.8rem !important; border:1px solid rgba(245,196,213,.72) !important; border-radius:50% !important; background:linear-gradient(145deg,#fff,#fce8ef) !important; color:#b65e80 !important; box-shadow:0 5px 12px rgba(133,70,94,.13) !important;}
        }
        @media (max-width:767px){
        .content-shell{padding-top:.7rem !important; padding-bottom:1.35rem !important;}
        .content-shell-welcome{margin-bottom:.15rem !important;}
        .content-shell-welcome > section{grid-template-columns:minmax(0,1fr) 106px !important; gap:.15rem !important;}
        .content-shell .theme-hero > div{min-height:188px !important; padding:0 !important;}
        .home-mascot{min-height:188px !important; width:100% !important;}
        .home-mascot-image{left:43% !important; bottom:-6px !important; width:182px !important; max-height:164px !important; transform:translateX(-50%) !important;}
        .home-mascot-bubble{top:4px !important; left:42% !important; width:150px !important; min-height:66px !important; padding:.58rem .72rem !important; border:1.5px solid rgba(222,139,169,.76) !important; border-radius:52% 48% 46% 54% / 55% 48% 52% 45% !important; background:linear-gradient(145deg,#fffdfd,#fff0f5) !important; box-shadow:0 9px 20px rgba(117,72,91,.14),inset 0 1px 0 #fff !important; font-size:.78rem !important; line-height:1.12 !important; transform:none !important;}
        .home-mascot-bubble::before,
                .home-mascot-bubble::after{content:none !important; display:none !important;}
        .home-mascot-dot{display:block !important; z-index:5 !important; border:1px solid rgba(222,139,169,.68) !important; background:#fff8fb !important; box-shadow:0 4px 8px rgba(117,72,91,.11) !important;}
        .home-mascot-dot-1{width:6px !important; height:6px !important; left:48% !important; top:59% !important;}
        .home-mascot-dot-2{width:9px !important; height:9px !important; left:52% !important; top:48% !important;}
        .home-mascot-dot-3{width:13px !important; height:13px !important; left:56% !important; top:36% !important;}
        .content-shell .streak-scale{--s:.91 !important; margin-left:-16px !important;}
        .content-shell-welcome > section > div:last-child{transform:translateX(-10px) !important;}
        .ornate-card-grid{gap:.72rem !important; margin-top:.08rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{width:88% !important; max-width:88% !important; padding:.58rem .68rem !important; border-radius:18px !important; box-shadow:0 9px 20px rgba(133,70,94,.16),0 3px 7px rgba(201,111,145,.09) !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(odd){align-self:flex-start !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(even){align-self:flex-end !important;}
        .ornate-image-card-content{padding:0 !important;}
        .ornate-card-grid .grid.size-9,
                .ornate-card-grid .grid.size-10,
                .ornate-card-grid .grid.sm\:size-11,
                .ornate-card-grid .grid.sm\:size-12{width:1.55rem !important; height:1.55rem !important; border:0 !important; border-radius:9px !important; background:transparent !important; color:#bf6788 !important; box-shadow:none !important;}
        }
        @media (max-width:767px){
        html,
                body,
                #root{height:100%; overflow:hidden !important;}
        main{height:100dvh !important; min-height:0 !important; overflow:hidden !important;}
        main > div.lg\:ml-\[268px\]{height:100dvh !important; overflow:hidden !important;}
        main header{height:48px !important; padding:.35rem .65rem !important;}
        main header button{width:2.35rem !important; height:2.35rem !important; border-radius:13px !important;}
        .content-shell{box-sizing:border-box !important; height:calc(100dvh - 54px) !important; min-height:0 !important; margin-top:0 !important; padding:.48rem .62rem .6rem !important; overflow:hidden !important;}
        .content-shell-welcome{margin:0 !important;}
        .content-shell-welcome > section{grid-template-columns:minmax(0,1fr) 102px !important; gap:.1rem !important; min-height:154px !important;}
        .content-shell .theme-hero > div{min-height:154px !important; height:154px !important; padding:0 !important;}
        .home-mascot{min-height:154px !important; height:154px !important;}
        .home-mascot-image{left:38% !important; bottom:-5px !important; width:158px !important; max-height:146px !important; transform:translateX(-50%) !important;}
        .home-mascot-bubble{top:10px !important; left:56% !important; width:142px !important; min-height:58px !important; padding:.48rem .62rem !important; font-size:.73rem !important; line-height:1.08 !important;}
        .home-mascot-dot-1{left:50% !important; top:63% !important;}
        .home-mascot-dot-2{left:54% !important; top:52% !important;}
        .home-mascot-dot-3{left:58% !important; top:40% !important;}
        .content-shell .streak-scale{--s:.84 !important; margin-left:-20px !important;}
        .content-shell-welcome > section > div:last-child{transform:translateX(-12px) translateY(-2px) !important;}
        .ornate-card-grid{display:grid !important; grid-template-columns:1fr 1fr !important; align-content:start !important; gap:.46rem !important; margin-top:-.1rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{width:100% !important; max-width:none !important; min-height:0 !important; height:auto !important; align-self:stretch !important; margin:0 !important; padding:.46rem .54rem !important; border-radius:16px !important; transform:none !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(1),
                .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(2){grid-column:auto !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){grid-column:1 / -1 !important; width:76% !important; justify-self:center !important;}
        .ornate-card-grid .text-\[10px\]{font-size:.54rem !important; line-height:.78rem !important;}
        .ornate-card-grid .text-\[9px\]{font-size:.5rem !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .content-shell-welcome > section,
                .content-shell .theme-hero > div,
                .home-mascot{min-height:138px !important; height:138px !important;}
        .home-mascot-image{width:145px !important; max-height:132px !important;}
        .home-mascot-bubble{top:7px !important; left:54% !important; width:134px !important; min-height:54px !important;}
        .ornate-card-grid{gap:.36rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{padding:.38rem .46rem !important;}
        }
        @media (max-width:767px){
        .streak-card-wrap > p:first-child{display:none !important;}
        .streak-card-wrap{gap:0 !important; padding-top:0 !important;}
        .content-shell .streak-scale{--s:.9 !important;}
        .home-mascot-image{width:166px !important; max-height:153px !important;}
        .home-mascot-bubble{width:150px !important; min-height:62px !important; font-size:.77rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{padding:.52rem .6rem !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .home-mascot-image{width:151px !important; max-height:138px !important;}
        .home-mascot-bubble{width:140px !important; min-height:57px !important;}
        .content-shell .streak-scale{--s:.86 !important;}
        }
        @media (max-width:767px){
        .streak-card-wrap > p:first-child{display:none !important;}
        .streak-card-wrap{gap:0 !important;}
        .content-shell .streak-scale{--s:.96 !important;}
        .content-shell-welcome > section,
                .content-shell .theme-hero > div,
                .home-mascot{min-height:158px !important; height:158px !important;}
        .home-mascot-image{width:171px !important; max-height:157px !important;}
        .home-mascot-bubble{width:154px !important; min-height:64px !important; font-size:.79rem !important;}
        .ornate-card-grid{gap:.34rem !important; margin-top:-.16rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{min-height:168px !important; padding:.72rem .78rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){min-height:158px !important; width:80% !important;}
        .ornate-card-grid .text-\[10px\]{font-size:.61rem !important; line-height:.86rem !important;}
        .ornate-card-grid .text-\[9px\]{font-size:.56rem !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .content-shell-welcome > section,
                .content-shell .theme-hero > div,
                .home-mascot{min-height:150px !important; height:150px !important;}
        .home-mascot-image{width:163px !important; max-height:149px !important;}
        .home-mascot-bubble{width:147px !important; min-height:60px !important;}
        .content-shell .streak-scale{--s:.92 !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{min-height:158px !important; padding:.62rem .68rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){min-height:148px !important;}
        }
        @media (max-width:767px){
        html,
                body,
                #root{height:100%; overflow:hidden !important;}
        main,
                main > div.relative{height:100dvh !important; min-height:0 !important; overflow:hidden !important;}
        main header{height:42px !important; padding:.25rem .55rem !important;}
        main header button{width:2.1rem !important; height:2.1rem !important;}
        main > div.relative > div.mx-auto{height:calc(100dvh - 42px) !important; padding:0 .5rem .35rem !important;}
        .content-shell{height:100% !important; min-height:0 !important; margin:0 !important; padding:.38rem .48rem .42rem !important; overflow:hidden !important; border-radius:24px !important;}
        .content-shell-welcome{margin:0 0 .12rem !important;}
        .content-shell-welcome > section{display:grid !important; grid-template-columns:minmax(0,78%) minmax(62px,22%) !important; align-items:center !important; gap:0 !important; min-height:176px !important; height:176px !important;}
        .content-shell .theme-hero{min-height:176px !important; height:176px !important; overflow:visible !important; border:0 !important; background:transparent !important; box-shadow:none !important;}
        .content-shell .theme-hero::after{display:none !important;}
        .content-shell .theme-hero > div,
                .home-mascot{min-height:176px !important; height:176px !important; overflow:visible !important;}
        .home-mascot-image{left:23% !important; bottom:-2px !important; width:166px !important; max-height:170px !important; transform:translateX(-50%) !important;}
        .home-mascot-bubble{top:43px !important; left:43% !important; width:145px !important; min-height:60px !important; padding:.48rem .62rem !important; font-size:.78rem !important; line-height:1.08 !important;}
        .home-mascot-dot-1{left:39% !important; top:64% !important;}
        .home-mascot-dot-2{left:42% !important; top:56% !important;}
        .home-mascot-dot-3{left:45% !important; top:48% !important;}
        .streak-card-wrap > p:first-child{display:none !important;}
        .streak-card-wrap{gap:0 !important; padding:0 !important; transform:translateX(-8px) !important;}
        .content-shell .streak-scale{--s:.76 !important; margin:0 !important;}
        .content-shell-welcome > section > div:last-child{transform:none !important;}
        .ornate-card-grid{display:flex !important; flex-direction:column !important; align-items:stretch !important; gap:.35rem !important; margin:-.08rem 0 0 !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{width:78% !important; max-width:78% !important; min-height:118px !important; height:118px !important; margin:0 !important; padding:.58rem .7rem !important; border-radius:19px !important; transform:none !important; box-shadow:0 10px 23px rgba(143,76,101,.17) !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(1){align-self:flex-start !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(2){align-self:flex-end !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){align-self:flex-start !important; width:82% !important; max-width:82% !important;}
        .ornate-image-card-content{padding:0 !important;}
        .ornate-card-grid .text-\[10px\]{font-size:.58rem !important; line-height:.8rem !important;}
        .ornate-card-grid .text-\[9px\]{font-size:.54rem !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .content-shell-welcome > section,
                .content-shell .theme-hero,
                .content-shell .theme-hero > div,
                .home-mascot{min-height:154px !important; height:154px !important;}
        .home-mascot-image{width:148px !important; max-height:151px !important;}
        .home-mascot-bubble{top:37px !important; width:132px !important; min-height:54px !important; font-size:.7rem !important;}
        .content-shell .streak-scale{--s:.68 !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card{min-height:105px !important; height:105px !important; padding:.46rem .58rem !important;}
        .ornate-card-grid{gap:.28rem !important;}
        }
        @media (max-width:767px){
        .ornate-card-grid{gap:.72rem !important; margin-top:.08rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card,
                .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){width:82% !important; max-width:82% !important; height:122px !important; min-height:122px !important; padding:.62rem .74rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(1),
                .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){align-self:flex-start !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(2){align-self:flex-end !important;}
        .streak-card-wrap > p:first-child{display:none !important;}
        .streak-card-wrap{gap:0 !important; padding:0 !important; transform:translateX(-8px) !important;}
        .content-shell .streak-scale{--s:.84 !important; margin:0 !important;}
        main header button[aria-label="Open menu"]{width:2.35rem !important; height:2.35rem !important; border:1.5px solid rgba(229,139,172,.68) !important; border-radius:14px !important; background:linear-gradient(145deg,#fffdfd,#ffeaf2) !important; color:#bd6888 !important; box-shadow:0 6px 14px rgba(139,73,99,.15),inset 0 1px 0 #fff !important;}
        main header button[aria-label="Open menu"] svg{width:1.15rem !important; height:1.15rem !important; stroke-width:1.8 !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .ornate-card-grid{gap:.48rem !important;}
        .ornate-card-grid > .cloud-card.ornate-image-card,
                .ornate-card-grid > .cloud-card.ornate-image-card:nth-child(3){width:82% !important; max-width:82% !important; height:108px !important; min-height:108px !important; padding:.48rem .6rem !important;}
        .content-shell .streak-scale{--s:.76 !important;}
        }
        @media (max-width:767px){
        .ornate-card-grid{display:flex !important; flex-direction:column !important; gap:.66rem !important; margin-top:.06rem !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){box-sizing:border-box !important; width:82% !important; max-width:82% !important; height:118px !important; min-height:118px !important; padding:.58rem .68rem !important; margin:0 !important; border-radius:19px !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){align-self:flex-start !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2){align-self:flex-end !important;}
        .ornate-card-grid > .dashboard-stat-card .ornate-image-card-content{min-height:0 !important; height:100% !important; padding:0 !important; justify-content:center !important;}
        .content-shell .streak-scale{--s:.9 !important;}
        .streak-card-wrap{transform:translateX(-7px) !important;}
        .streak-card-wrap > p:first-child{display:none !important;}
        .continue-section{margin-top:.44rem !important; padding:0 !important;}
        main header button[aria-label="Open menu"]{border:1.5px solid rgba(221,137,168,.72) !important; background:linear-gradient(145deg,#fffaf7,#f9e6dc) !important; color:#b95e82 !important; box-shadow:0 7px 15px rgba(117,72,91,.17),inset 0 1px 0 #fff !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .ornate-card-grid{gap:.46rem !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){width:82% !important; max-width:82% !important; height:104px !important; min-height:104px !important; padding:.44rem .56rem !important;}
        .content-shell .streak-scale{--s:.82 !important;}
        .continue-section{margin-top:.28rem !important;}
        }
        @media (max-width:767px){
        .ornate-card-grid{gap:.74rem !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){height:132px !important; min-height:132px !important; padding:.72rem .72rem !important; overflow:visible !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2){padding-top:.82rem !important;}
        .ornate-card-grid > .dashboard-stat-card .ornate-image-card-content{height:100% !important; min-height:0 !important; overflow:visible !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2) .ornate-image-card-content{display:flex !important; flex-direction:column !important; justify-content:center !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2) p:first-child{margin-top:0 !important; line-height:1.15 !important;}
        }
        @media (max-width:390px), (max-height:720px){
        .ornate-card-grid{gap:.52rem !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){height:116px !important; min-height:116px !important; padding:.55rem .6rem !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2){padding-top:.65rem !important;}
        }
        @media (max-width: 767px){
        main .content-shell .content-shell-welcome > section,
                main .content-shell .theme-hero,
                main .content-shell .theme-hero > div{height: auto !important; min-height: 286px !important;}
        main .content-shell .home-mascot{min-height: 286px !important; height: 286px !important; overflow: visible !important;}
        main .content-shell .home-mascot-bubble{top: 0 !important; left: 0 !important; width: 100% !important; min-height: 116px !important; padding: .95rem 1.45rem !important; border-width: 2px !important; border-radius: 48% 52% 50% 46% / 52% 46% 54% 48% !important; font-size: clamp(1.12rem, 5.7vw, 1.5rem) !important; line-height: 1.1 !important; text-align: center !important;}
        main .content-shell .home-mascot-image{left: 0 !important; bottom: -2px !important; width: 152px !important; max-height: 158px !important; transform: none !important;}
        main .content-shell .home-mascot-dot{display: block !important; border-width: 2px !important;}
        main .content-shell .home-mascot-dot-3{left: 34% !important; top: 122px !important; width: 18px !important; height: 18px !important;}
        main .content-shell .home-mascot-dot-2{left: 31% !important; top: 144px !important; width: 13px !important; height: 13px !important;}
        main .content-shell .home-mascot-dot-1{left: 28% !important; top: 162px !important; width: 9px !important; height: 9px !important;}
        }
        @media (max-width: 360px){
        main .content-shell .home-mascot-bubble{font-size: 1.08rem !important; padding: .85rem 1.15rem !important; min-height: 108px !important;}
        }
        .today-progress-card{align-self: start !important; min-height: 0 !important;}
        @media (min-width: 640px){
        .today-progress-card{padding: .8rem !important;}
        }
        .compact-stat-card{padding:.7rem .78rem !important; min-height:0 !important; height:auto !important;}
        .compact-stat-card .ornate-image-card-content{padding:0 !important; min-height:0 !important; height:auto !important;}
        .compact-card-row{display:flex; align-items:center; justify-content:space-between; gap:.65rem; min-height:68px;}
        .compact-card-main{flex:1; min-width:0;}
        .compact-title-row,
                .compact-value-row,
                .compact-meta-row,
                .compact-progress-action{display:flex; align-items:center;}
        .compact-title-row{gap:.35rem;}
        .compact-label{font-family:Poppins,sans-serif; font-size:.58rem; line-height:1; font-weight:800; letter-spacing:.15em; text-transform:uppercase; color:#8c726d;}
        .compact-info-button{display:grid; width:18px; height:18px; place-items:center; border-radius:999px; border:1px solid #f5c4d5; background:rgba(255,255,255,.88); color:#c96f91;}
        .compact-value-row{gap:.7rem; margin-top:.32rem; flex-wrap:wrap;}
        .compact-value{font-family:Georgia,serif; font-size:1.55rem; line-height:.9; font-style:italic; color:#75485b;}
        .compact-pill{border:1px solid #f5c4d5; border-radius:999px; background:#fce8ef; padding:.22rem .55rem; font-size:.61rem; line-height:1; font-weight:700; color:#c96f91;}
        .compact-count{font-family:Poppins,sans-serif; font-size:.66rem; color:#9b5d77;}
        .compact-meta-row{justify-content:space-between; gap:.5rem; margin-top:.32rem; font-family:Poppins,sans-serif; font-size:.6rem; color:#9b5d77;}
        .compact-progress-action{justify-content:space-between; gap:.6rem; margin-top:.32rem;}
        .compact-card-icon{display:grid; width:36px; height:36px; flex:0 0 36px; place-items:center; border-radius:14px; border:1px solid #f5c4d5; background:rgba(255,255,255,.92); color:#c96f91; box-shadow:0 7px 18px rgba(201,111,145,.14);}
        .continue-section{display:flex !important; visibility:visible !important; opacity:1 !important; position:static !important; transform:none !important; padding:0 !important; min-height:42px !important; overflow:visible !important;}
        @media (max-width:767px){
        main .content-shell .content-shell-welcome > section,
                main .content-shell .theme-hero,
                main .content-shell .theme-hero > div,
                main .content-shell .home-mascot{min-height:210px !important; height:210px !important;}
        main .content-shell .home-mascot-bubble{min-height:72px !important; height:72px !important; width:72% !important; left:25% !important; top:2px !important; padding:.48rem .8rem !important; font-size:1rem !important; line-height:1.05 !important;}
        main .content-shell .home-mascot-image{width:140px !important; max-height:145px !important; bottom:8px !important;}
        .ornate-card-grid{gap:.36rem !important; margin-top:.28rem !important;}
        .compact-stat-card{padding:.5rem .62rem !important;}
        .compact-card-row{min-height:62px;}
        .compact-value{font-size:1.35rem;}
        .compact-value-row{margin-top:.22rem;}
        .compact-meta-row,
                .compact-progress-action{margin-top:.22rem;}
        .continue-section{margin:.38rem 0 .15rem !important;}
        main .content-shell{padding-bottom:.15rem !important;}
        }
        @media (min-width:768px){
        .ornate-card-grid{gap:.8rem !important;}
        .continue-section{margin:1.35rem 0 .65rem !important;}
        main{overflow-y:auto !important;}
        }
        html,
                body,
                #root{height:100%; overflow:hidden;}
        main{height:100dvh !important; min-height:0 !important; overflow:hidden !important;}
        main > div:last-of-type{min-height:0; flex:1 1 auto; overflow:hidden;}
        .content-shell{margin-top:clamp(.25rem,1vh,.65rem) !important; padding-top:clamp(.35rem,1vh,.75rem) !important; padding-bottom:calc(clamp(.45rem,1vh,.8rem) + env(safe-area-inset-bottom)) !important; height:auto !important; min-height:0 !important; overflow:hidden !important;}
        .content-shell::before{inset:4px !important;}
        .content-shell-welcome{margin:0 !important; min-height:0 !important; overflow:visible;}
        .content-shell-welcome > section,
                .theme-hero,
                .theme-hero > div,
                .home-mascot{height:100% !important; min-height:0 !important;}
        .theme-hero > div{padding-top:.25rem !important; padding-bottom:.25rem !important;}
        .ornate-card-grid{margin:0 !important; min-height:0 !important;}
        .compact-stat-card{min-height:0 !important; height:auto !important; max-height:none !important; padding:clamp(.45rem,1.15vh,.7rem) clamp(.6rem,1.4vw,.85rem) !important;}
        .compact-stat-card .ornate-image-card-content{min-height:0 !important; height:auto !important; padding:0 !important;}
        .compact-card-row{min-height:0 !important; display:flex; align-items:center; gap:clamp(.55rem,1.4vw,.9rem);}
        .compact-card-main{min-width:0; flex:1 1 auto;}
        .compact-card-icon{align-self:center; flex:0 0 36px;}
        .compact-value-row{justify-content:space-between; flex-wrap:nowrap !important; gap:.6rem; margin-top:clamp(.18rem,.55vh,.34rem) !important;}
        .compact-meta-row,
                .compact-progress-action{margin-top:clamp(.16rem,.5vh,.3rem) !important;}
        .compact-progress-action{align-items:center;}
        .compact-value{font-size:clamp(1.22rem,2.4vh,1.6rem) !important;}
        .compact-label{font-size:clamp(.48rem,1.05vh,.6rem) !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size:clamp(.52rem,.95vh,.66rem) !important;}
        .score-card,
                .month-card{width:min(92%,560px) !important; align-self:flex-start !important;}
        .today-progress-card{width:min(88%,520px) !important; align-self:flex-end !important;}
        .continue-section{display:flex !important; visibility:visible !important; opacity:1 !important; position:static !important; transform:none !important; margin:clamp(.35rem,1vh,.75rem) 0 0 !important; min-height:0 !important; overflow:visible !important;}
        @media (max-width:767px){
        .home-content-stack{padding-bottom:0 !important;}
        .content-shell{border-radius:24px !important; padding-bottom:.45rem !important;}
        .home-content-stack > .continue-section{position:relative !important; z-index:20 !important; flex:0 0 auto !important; margin:6px 0 0 !important; padding:0 0 calc(.35rem + env(safe-area-inset-bottom)) !important; pointer-events:auto !important;}
        .home-content-stack > .continue-section button{pointer-events:auto !important;}
        .content-shell-welcome{flex:.72 1 0% !important;}
        .ornate-card-grid{flex:1.5 1 0% !important; gap:clamp(.28rem,.75vh,.48rem) !important;}
        .score-card,
                .month-card{width:92% !important;}
        .today-progress-card{width:88% !important;}
        .compact-card-icon{width:34px !important; height:34px !important; flex-basis:34px !important;}
        .home-mascot-bubble{max-height:clamp(58px,9vh,76px) !important; min-height:0 !important;}
        .home-mascot-image{max-height:clamp(92px,17vh,142px) !important; width:auto !important;}
        }
        @media (min-width:768px){
        .content-shell-welcome{flex:.72 1 0% !important;}
        .ornate-card-grid{flex:1.35 1 0% !important; gap:clamp(.45rem,1vh,.8rem) !important;}
        .score-card{width:min(46%,560px) !important;}
        .today-progress-card{width:min(43%,520px) !important;}
        .month-card{width:min(45%,540px) !important;}
        .continue-section{margin-top:clamp(.7rem,1.6vh,1.15rem) !important;}
        }
        @media (max-height:720px){
        .content-shell-welcome{flex:.58 1 0% !important;}
        .ornate-card-grid{flex:1.5 1 0% !important; gap:.28rem !important;}
        .compact-stat-card{padding-top:.38rem !important; padding-bottom:.38rem !important;}
        .continue-section{margin-top:.28rem !important; padding-top:0 !important;}
        }
        .compact-card-main{max-width:calc(100% - 48px) !important;}
        .compact-value-row{justify-content:flex-start !important; gap:clamp(.55rem,1.7vw,1rem) !important;}
        .compact-meta-row{justify-content:flex-start !important; gap:clamp(.7rem,2vw,1.2rem) !important;}
        .compact-progress-action{justify-content:flex-start !important;}
        .compact-card-icon{margin-left:auto !important;}
        @media (max-width:767px){
        .content-shell{padding-inline:.6rem !important;}
        .content-shell-welcome{flex:.68 1 0% !important;}
        .home-mascot{overflow:visible !important;}
        .home-mascot-image{left:clamp(8px,3vw,18px) !important; bottom:2px !important; max-height:clamp(90px,15.5vh,126px) !important;}
        .home-mascot-bubble{left:24% !important; width:72% !important; max-height:clamp(54px,8vh,68px) !important; padding:.4rem .7rem !important; font-size:clamp(.78rem,3.6vw,.95rem) !important;}
        .ornate-card-grid{flex:1.56 1 0% !important;}
        .score-card,
                .month-card{width:88% !important;}
        .today-progress-card{width:86% !important;}
        .compact-stat-card{padding:.42rem .58rem !important; border-width:clamp(11px,3.5vw,16px) !important;}
        .compact-card-row{gap:.48rem !important;}
        .compact-card-icon{width:32px !important; height:32px !important; flex-basis:32px !important;}
        .compact-value{font-size:clamp(1.12rem,5vw,1.38rem) !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size:clamp(.49rem,2.35vw,.61rem) !important;}
        .continue-section{margin:.42rem 0 0 !important; padding-bottom:calc(.7rem + env(safe-area-inset-bottom)) !important;}
        }
        @media (min-width:768px){
        .content-shell{padding-inline:clamp(1rem,2.4vw,2rem) !important;}
        .content-shell-welcome{flex:.76 1 0% !important;}
        .theme-hero{overflow:visible !important;}
        .home-mascot{overflow:visible !important;}
        .home-mascot-image{top:auto !important; bottom:0 !important; left:clamp(2rem,11vw,9rem) !important; width:auto !important; max-height:clamp(150px,27vh,245px) !important;}
        .home-mascot-bubble{top:clamp(.25rem,1vh,.75rem) !important; left:43% !important; width:min(34%,330px) !important; min-height:clamp(58px,8vh,78px) !important; padding:.6rem 1rem !important; font-size:clamp(1rem,1.5vw,1.35rem) !important;}
        .ornate-card-grid{flex:1.25 1 0% !important; gap:clamp(.42rem,.9vh,.7rem) !important;}
        .score-card{width:min(40%,500px) !important;}
        .today-progress-card{width:min(38%,480px) !important;}
        .month-card{width:min(39%,490px) !important;}
        .compact-stat-card{padding:.55rem .72rem !important; border-width:clamp(14px,1.25vw,20px) !important;}
        .compact-value{font-size:clamp(1.2rem,2.15vh,1.55rem) !important;}
        .continue-section{margin-top:clamp(.55rem,1.2vh,.9rem) !important; padding-bottom:clamp(.55rem,1.2vh,.9rem) !important;}
        }
        @media (max-height:700px){
        .content-shell-welcome{flex:.54 1 0% !important;}
        .home-mascot-image{max-height:clamp(88px,21vh,155px) !important;}
        .ornate-card-grid{flex:1.62 1 0% !important; gap:.24rem !important;}
        .compact-stat-card{padding-block:.34rem !important;}
        .continue-section{margin-top:.22rem !important; padding-bottom:.35rem !important;}
        }
        .ornate-card-grid{justify-content:flex-start !important; padding-top:10px !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(1){margin-top:0 !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){margin-top:6px !important;}
        @media (max-width:767px){
        .ornate-card-grid{padding-top:8px !important; gap:8px !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){margin-top:4px !important;}
        }
        @media (max-height:700px){
        .ornate-card-grid{padding-top:5px !important; gap:5px !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){margin-top:2px !important;}
        }
        .ornate-card-grid{transform: translateY(84px) !important;}
        @media (max-width: 767px){
        .ornate-card-grid{transform: translateY(80px) !important;}
        }
        @media (max-height: 700px){
        .ornate-card-grid{transform: translateY(66px) !important;}
        }
        @media (min-width: 768px){
        .content-shell{padding: clamp(.55rem,1vh,.85rem) clamp(1rem,2vw,1.6rem) clamp(.7rem,1vh,1rem) !important;}
        .content-shell-welcome{flex: .62 1 0% !important;}
        .content-shell-welcome > section{grid-template-columns: minmax(0,1fr) 170px !important; align-items:center !important; gap:clamp(1rem,2vw,1.6rem) !important;}
        .theme-hero{height:100% !important; min-height:0 !important; overflow:visible !important;}
        .theme-hero > div{height:100% !important; min-height:0 !important; padding:.25rem 1rem !important;}
        .home-mascot{height:100% !important; min-height:0 !important; overflow:visible !important;}
        .home-mascot-image{left:clamp(2rem,6vw,5rem) !important; bottom:2px !important; top:auto !important; width:auto !important; max-height:clamp(150px,23vh,215px) !important;}
        .home-mascot-bubble{top:4px !important; left:37% !important; width:min(42%,300px) !important; min-height:64px !important; max-height:78px !important; padding:.55rem .9rem !important; font-size:clamp(.95rem,1.2vw,1.2rem) !important;}
        .streak-scale{--s:.78 !important;}
        .ornate-card-grid{transform:translateY(42px) !important; flex:1.5 1 0% !important; gap:clamp(.55rem,1.05vh,.8rem) !important; justify-content:center !important;}
        .score-card,
                .month-card{width:min(58%,620px) !important; align-self:flex-start !important;}
        .today-progress-card{width:min(56%,600px) !important; align-self:flex-end !important;}
        .compact-stat-card{padding:.6rem .8rem !important; border-width:clamp(14px,1vw,18px) !important;}
        .compact-card-row{min-height:68px !important; gap:.75rem !important;}
        .compact-card-main{max-width:calc(100% - 48px) !important;}
        .compact-value{font-size:clamp(1.28rem,2.2vh,1.6rem) !important;}
        .compact-label{font-size:.58rem !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size:.62rem !important;}
        .compact-card-icon{width:36px !important; height:36px !important; flex-basis:36px !important;}
        .continue-section{transform:none !important; margin-top:clamp(.65rem,1.3vh,.95rem) !important; padding-bottom:clamp(.55rem,1vh,.8rem) !important;}
        }
        @media (min-width:768px) and (max-height:720px){
        .content-shell-welcome{flex:.52 1 0% !important;}
        .home-mascot-image{max-height:clamp(130px,21vh,175px) !important;}
        .ornate-card-grid{transform:translateY(30px) !important; gap:.42rem !important;}
        .compact-card-row{min-height:60px !important;}
        .compact-stat-card{padding-block:.44rem !important;}
        .continue-section{margin-top:.45rem !important; padding-bottom:.4rem !important;}
        }
        @media (min-width: 768px){
        .home-mascot-image{max-height: clamp(175px, 27vh, 250px) !important;}
        .ornate-card-grid{transform: translateY(18px) !important;}
        .continue-section{margin-top: clamp(.85rem, 1.5vh, 1.15rem) !important; padding-bottom: clamp(.7rem, 1.2vh, 1rem) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .home-mascot-image{max-height: clamp(150px, 24vh, 190px) !important;}
        .ornate-card-grid{transform: translateY(12px) !important;}
        .continue-section{margin-top: .6rem !important; padding-bottom: .55rem !important;}
        }
        @media (min-width: 768px){
        .home-mascot-image{left: clamp(3.5rem, 8vw, 7rem) !important; bottom: 8px !important; max-height: clamp(185px, 29vh, 265px) !important;}
        .home-mascot-bubble{top: clamp(.1rem, .5vh, .35rem) !important; left: 48% !important; width: min(39%, 290px) !important;}
        .home-mascot-dot-3{left:45% !important;}
        .home-mascot-dot-2{left:42% !important;}
        .home-mascot-dot-1{left:40% !important;}
        .streak-scale{--s: .86 !important;}
        .ornate-card-grid{transform: translateY(-8px) !important;}
        .continue-section{margin-top: clamp(.7rem, 1.25vh, 1rem) !important; padding-bottom: clamp(.65rem, 1.1vh, .9rem) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .home-mascot-image{left: clamp(3rem, 7vw, 5.5rem) !important; max-height: clamp(155px, 25vh, 205px) !important;}
        .home-mascot-bubble{left:47% !important;}
        .streak-scale{--s: .82 !important;}
        .ornate-card-grid{transform: translateY(-14px) !important;}
        }
        @media (min-width: 768px){
        .home-mascot-image{top: 18px !important; bottom: auto !important; left: clamp(1.5rem, 5.7vw, 4.6rem) !important; width: auto !important; max-height: clamp(185px, 29vh, 265px) !important;}
        .home-mascot-bubble{top: 20px !important; left: 51% !important; width: min(38%, 290px) !important;}
        .home-mascot-dot-3{left:47.5% !important;}
        .home-mascot-dot-2{left:45% !important;}
        .home-mascot-dot-1{left:43% !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .home-mascot-image{top: 14px !important; left: clamp(1.25rem, 5vw, 4rem) !important; max-height: clamp(155px, 25vh, 205px) !important;}
        .home-mascot-bubble{top: 16px !important; left:50% !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid{transform: translateY(-22px) !important; gap: clamp(.45rem, .8vh, .65rem) !important;}
        .score-card,
                .month-card{width: min(46%, 520px) !important;}
        .today-progress-card{width: min(44%, 500px) !important;}
        .compact-stat-card{min-height: 0 !important; height: auto !important; max-height: none !important; padding: .38rem .55rem !important; border-width: 14px !important;}
        .compact-stat-card .ornate-image-card-content{min-height: 0 !important; height: auto !important; padding: 0 !important;}
        .compact-card-row{min-height: 58px !important; height: auto !important; align-items: center !important; gap: .55rem !important;}
        .compact-card-main{max-width: calc(100% - 42px) !important;}
        .compact-title-row{gap: .3rem !important;}
        .compact-value-row{margin-top: .18rem !important; gap: .55rem !important;}
        .compact-meta-row,
                .compact-progress-action{margin-top: .15rem !important;}
        .compact-value{font-size: 1.25rem !important; line-height: .95 !important;}
        .compact-label{font-size: .52rem !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size: .56rem !important;}
        .compact-card-icon{width: 32px !important; height: 32px !important; flex-basis: 32px !important; border-radius: 12px !important;}
        .compact-card-icon svg{width: 15px !important; height: 15px !important;}
        .continue-section{margin-top: clamp(.8rem, 1.3vh, 1rem) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .ornate-card-grid{transform: translateY(-28px) !important; gap: .35rem !important;}
        .compact-stat-card{padding-block: .3rem !important; border-width: 12px !important;}
        .compact-card-row{min-height: 52px !important;}
        .compact-value{font-size: 1.15rem !important;}
        }
        @media (min-width: 768px){
        .score-card{width: min(42%, 470px) !important; padding: .30rem .48rem !important; border-width: 12px !important;}
        .score-card .compact-card-row{min-height: 52px !important;}
        .score-card .compact-value{font-size: 1.18rem !important;}
        .score-card .compact-card-icon{width: 30px !important; height: 30px !important; flex-basis: 30px !important;}
        .home-mascot-image{max-height: clamp(175px, 27vh, 245px) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .score-card{width: min(41%, 450px) !important;}
        .home-mascot-image{max-height: clamp(150px, 23vh, 195px) !important;}
        }
        @media (min-width: 768px){
        .score-card{transform: translateY(8px) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .score-card{transform: translateY(6px) !important;}
        }
        @media (min-width: 768px){
        .home-mascot-image{top: 12px !important;}
        .score-card{transform: translateY(14px) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .home-mascot-image{top: 9px !important;}
        .score-card{transform: translateY(11px) !important;}
        }
        @media (min-width: 768px){
        .home-mascot-image{top: 8px !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .home-mascot-image{top: 6px !important;}
        }
        @media (min-width: 768px){
        .score-card{transform: translateY(52px) !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .score-card{transform: translateY(42px) !important;}
        }
        @media (min-width: 768px){
        .score-card{position: relative !important; top: 40px !important; transform: none;}
        .compact-stat-card{padding: .26rem .48rem !important; border-width: 12px !important;}
        .compact-card-row{min-height: 48px !important; gap: .5rem !important;}
        .ornate-card-grid{gap: 1.45rem !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .score-card{top: 32px !important;}
        .compact-card-row{min-height: 44px !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid > .today-progress-card{position: relative !important; top: 24px !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .ornate-card-grid > .today-progress-card{top: 20px !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid > .today-progress-card{position: relative !important; top: 20px !important;}
        .compact-stat-card{padding: .55rem 1rem !important;}
        .compact-card-row{width: 100% !important; min-height: 62px !important; display: grid !important; grid-template-columns: minmax(0, 1fr) 38px !important; align-items: center !important; column-gap: 1.15rem !important;}
        .compact-card-main{width: 100% !important; max-width: none !important; min-width: 0 !important;}
        .compact-label{font-size: .68rem !important; letter-spacing: .11em !important;}
        .compact-value{font-size: 1.55rem !important; line-height: 1 !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size: .68rem !important;}
        .compact-value-row{width: 100% !important; justify-content: flex-start !important; gap: .9rem !important; margin-top: .3rem !important;}
        .compact-meta-row,
                .compact-progress-action{width: 100% !important; margin-top: .35rem !important;}
        .compact-progress-action{display: grid !important; grid-template-columns: minmax(120px, 1fr) auto !important; align-items: center !important; column-gap: 1rem !important;}
        .compact-progress-action > :first-child,
                .compact-card-main > :last-child:not(.compact-progress-action){width: 100% !important; max-width: none !important;}
        .compact-card-icon{width: 38px !important; height: 38px !important; flex-basis: 38px !important; justify-self: end !important;}
        .compact-card-icon svg{width: 18px !important; height: 18px !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .ornate-card-grid > .today-progress-card{top: 16px !important;}
        .compact-stat-card{padding: .45rem .85rem !important;}
        .compact-card-row{min-height: 56px !important;}
        .compact-value{font-size: 1.4rem !important;}
        }
        @media (min-width: 768px){
        .compact-card-main{display: grid !important; grid-template-rows: auto auto auto !important; align-content: center !important; row-gap: .38rem !important; width: 100% !important; max-width: none !important;}
        .compact-title-row{gap: .45rem !important;}
        .compact-label{font-size: .76rem !important; line-height: 1.15 !important; letter-spacing: .12em !important;}
        .compact-value-row{width: 100% !important; margin-top: 0 !important; gap: 1rem !important; justify-content: flex-start !important;}
        .compact-value{font-size: 1.75rem !important; line-height: 1 !important;}
        .compact-count,
                .compact-pill{font-size: .76rem !important; line-height: 1.2 !important;}
        .compact-pill{padding: .3rem .7rem !important;}
        .compact-meta-row{width: 100% !important; margin-top: 0 !important; justify-content: space-between !important; gap: 1rem !important; font-size: .72rem !important; line-height: 1.25 !important;}
        .compact-progress-action{width: 100% !important; margin-top: 0 !important; grid-template-columns: minmax(180px, 1fr) auto !important; column-gap: 1.4rem !important;}
        .compact-card-main > :last-child{width: 100% !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .compact-card-main{row-gap: .3rem !important;}
        .compact-label{font-size: .68rem !important;}
        .compact-value{font-size: 1.55rem !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size: .66rem !important;}
        }
        @media (min-width: 768px){
        .compact-stat-card .ornate-image-card-content{height: 100% !important; min-height: 118px !important; display: flex !important; align-items: stretch !important;}
        .compact-card-row{width: 100% !important; min-height: 118px !important; align-items: center !important;}
        .compact-card-main{align-self: stretch !important; display: flex !important; flex-direction: column !important; justify-content: center !important; gap: .55rem !important;}
        .compact-label{font-size: .82rem !important; line-height: 1.15 !important; letter-spacing: .11em !important;}
        .compact-value-row{margin: 0 !important; gap: 1.15rem !important; align-items: center !important;}
        .compact-value{font-size: 2rem !important; line-height: 1 !important;}
        .compact-count,
                .compact-pill{font-size: .82rem !important;}
        .compact-pill{padding: .36rem .78rem !important;}
        .compact-meta-row{margin: 0 !important; font-size: .78rem !important;}
        .compact-progress-action{margin: 0 !important; grid-template-columns: minmax(220px, 1fr) auto !important;}
        .compact-card-main [role="progressbar"],
                .compact-progress-action > :first-child{min-height: 7px !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .compact-stat-card .ornate-image-card-content,
                .compact-card-row{min-height: 102px !important;}
        .compact-card-main{gap: .42rem !important;}
        .compact-label{font-size: .74rem !important;}
        .compact-value{font-size: 1.75rem !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row{font-size: .72rem !important;}
        }
        @media (min-width: 768px){
        .score-card .compact-card-main{align-items: center !important; text-align: center !important;}
        .score-card .compact-title-row,
                .score-card .compact-value-row{width: 100% !important; justify-content: center !important;}
        .score-card .compact-meta-row{width: min(78%, 390px) !important; align-self: center !important;}
        }
        @media (min-width: 768px){
        .score-card .compact-card-row{position: relative !important; display: block !important;}
        .score-card .compact-card-main{width: 100% !important; max-width: none !important; padding-inline: 54px !important; box-sizing: border-box !important; align-items: center !important; text-align: center !important;}
        .score-card .compact-title-row,
                .score-card .compact-value-row{width: 100% !important; justify-content: center !important;}
        .score-card .compact-card-icon{position: absolute !important; right: 0 !important; top: 50% !important; transform: translateY(-50%) !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid > .score-card .compact-card-row{position: relative !important; display: flex !important; align-items: center !important; justify-content: center !important; width: 100% !important;}
        .ornate-card-grid > .score-card .compact-card-main{position: absolute !important; left: 50% !important; top: 50% !important; transform: translate(-50%, -50%) !important; width: calc(100% - 120px) !important; max-width: none !important; padding: 0 !important; margin: 0 !important; align-items: center !important; text-align: center !important;}
        .ornate-card-grid > .score-card .compact-title-row,
                .ornate-card-grid > .score-card .compact-value-row{width: 100% !important; justify-content: center !important; text-align: center !important;}
        .ornate-card-grid > .score-card .compact-meta-row,
                .ornate-card-grid > .score-card .compact-card-main > .card-progress-track{width: 240px !important; min-width: 240px !important; max-width: 240px !important; align-self: center !important;}
        .ornate-card-grid > .score-card .compact-card-icon{position: absolute !important; right: 0 !important; top: 50% !important; transform: translateY(-50%) !important; margin: 0 !important;}
        }
        @media (min-width: 768px){
        .score-card .compact-card-main{width:100% !important; max-width:none !important; padding-inline:0 !important;}
        .score-card .score-heading-group{width:100% !important; display:flex !important; flex-direction:column !important; align-items:center !important; text-align:center !important;}
        .score-card .score-heading-group .compact-title-row,
                .score-card .score-heading-group .compact-value-row{width:100% !important; display:flex !important; justify-content:center !important; align-items:center !important; text-align:center !important;}
        .score-card .score-heading-group .compact-value-row{margin-top:.35rem !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid > .compact-stat-card .compact-card-row{position: relative !important; display: flex !important; align-items: center !important; justify-content: center !important; width: 100% !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-main{position: absolute !important; left: 50% !important; top: 50% !important; transform: translate(-50%, -50%) !important; width: calc(100% - 130px) !important; max-width: none !important; padding: 0 !important; margin: 0 !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; text-align: center !important; gap: .5rem !important;}
        .ornate-card-grid > .compact-stat-card .compact-title-row,
                .ornate-card-grid > .compact-stat-card .compact-value-row{width: 100% !important; display: flex !important; justify-content: center !important; align-items: center !important; text-align: center !important;}
        .ornate-card-grid > .compact-stat-card .compact-meta-row,
                .ornate-card-grid > .compact-stat-card .compact-progress-action,
                .ornate-card-grid > .compact-stat-card .compact-card-main > :last-child{width: min(100%, 430px) !important; align-self: center !important;}
        .ornate-card-grid > .today-progress-card .compact-progress-action{display: grid !important; grid-template-columns: minmax(180px, 1fr) auto !important; align-items: center !important; column-gap: 1rem !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon{position: absolute !important; right: 0 !important; top: 50% !important; transform: translateY(-50%) !important; width: 46px !important; height: 46px !important; min-width: 46px !important; flex-basis: 46px !important; margin: 0 !important; display: grid !important; place-items: center !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon svg{width: 22px !important; height: 22px !important;}
        }
        @media (min-width: 768px) and (max-height: 720px){
        .ornate-card-grid > .compact-stat-card .compact-card-icon{width: 42px !important; height: 42px !important; min-width: 42px !important; flex-basis: 42px !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon svg{width: 20px !important; height: 20px !important;}
        }
        @media (min-width: 768px){
        .ornate-card-grid > .score-card .compact-card-row{position: relative !important; display: grid !important; grid-template-columns: minmax(0, 1fr) 58px !important; column-gap: 18px !important; align-items: center !important; width: 100% !important; padding: 0 !important;}
        .ornate-card-grid > .score-card .compact-card-main{position: static !important; inset: auto !important; transform: none !important; grid-column: 1 !important; width: 100% !important; max-width: none !important; padding: 0 !important; margin: 0 !important;}
        .ornate-card-grid > .score-card .compact-meta-row,
                .ornate-card-grid > .score-card .compact-card-main > .card-progress-track{width: 240px !important; min-width: 240px !important; max-width: 240px !important;}
        .ornate-card-grid > .score-card .compact-meta-row{display: flex !important; justify-content: space-between !important; align-items: center !important;}
        .ornate-card-grid > .month-card .card-progress-track{width: 240px !important; min-width: 240px !important; max-width: 240px !important;}
        .ornate-card-grid > .score-card .compact-card-icon{position: static !important; inset: auto !important; transform: none !important; grid-column: 2 !important; justify-self: center !important; align-self: start !important; width: 58px !important; height: 58px !important; min-width: 58px !important; margin: 0 !important; display: grid !important; place-items: center !important;}
        .ornate-card-grid > .score-card .compact-card-icon svg{width: 32px !important; height: 32px !important; stroke-width: 2.2 !important;}
        }
        .score-card .score-progress-row{display:flex !important; align-items:center !important; justify-content:center !important; gap:8px !important; width:100% !important; margin:0 !important;}
        .score-card .score-progress-row .card-progress-track{margin:0 !important;}
        .score-card .score-progress-percent{flex:0 0 auto !important; font-family:Poppins,sans-serif !important; font-size:.68rem !important; line-height:1 !important; color:#9b5d77 !important;}
        @media (max-width:767px){
        .score-card .score-progress-row{gap:7px !important;}
        .score-card .score-progress-row .card-progress-track{width:clamp(92px,34%,124px) !important;}
        .score-card .score-progress-percent{font-size:clamp(.5rem,2.3vw,.62rem) !important;}
        }
        .ornate-card-grid > .compact-stat-card{border: 0 !important; border-radius: 30px !important; background: linear-gradient(145deg, #fdeaf1, #f9dde8) !important; box-shadow: -11px -11px 24px rgba(255,255,255,.98), 12px 12px 28px rgba(205,120,150,.28), inset 1px 1px 0 rgba(255,255,255,.9) !important; overflow: hidden !important;}
        .ornate-card-grid > .compact-stat-card:hover{box-shadow: -8px -8px 18px rgba(255,255,255,.95), 8px 8px 20px rgba(205,120,150,.16), inset 1px 1px 0 rgba(255,255,255,.85) !important;}
        .ornate-card-grid > .compact-stat-card .ornate-image-card-content{width: 100% !important; height: 100% !important; min-height: 0 !important; padding: 0 !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-row{position: relative !important; display: grid !important; grid-template-columns: minmax(0,1fr) 54px !important; align-items: center !important; column-gap: 14px !important; width: 100% !important; min-height: 100% !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-main{position: static !important; inset: auto !important; transform: none !important; grid-column: 1 !important; width: 100% !important; max-width: none !important; min-width: 0 !important; padding: 0 !important; margin: 0 !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; text-align: center !important; gap: .42rem !important;}
        .ornate-card-grid > .compact-stat-card .score-heading-group,
                .ornate-card-grid > .compact-stat-card .compact-title-row,
                .ornate-card-grid > .compact-stat-card .compact-value-row{width: 100% !important; display: flex !important; align-items: center !important; justify-content: center !important; text-align: center !important; margin: 0 !important;}
        .ornate-card-grid > .compact-stat-card .compact-value-row{gap: .8rem !important; flex-wrap: nowrap !important;}
        .ornate-card-grid > .compact-stat-card .compact-meta-row{width: clamp(240px,52%,300px) !important; display: flex !important; justify-content: space-between !important; align-items: center !important; gap: .5rem !important; margin: 0 auto !important;}
        .ornate-card-grid > .compact-stat-card .compact-progress-action{width: 100% !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; gap: .3rem !important; margin: 0 !important;}
        .ornate-card-grid > .compact-stat-card .card-progress-track{width: clamp(240px,52%,300px) !important; min-width: 0 !important; height: 7px !important; margin: 0 auto !important; border: 0 !important; border-radius: 999px !important; background: #fffafb !important; box-shadow: inset 2px 2px 5px rgba(189,101,134,.10), inset -2px -2px 5px rgba(255,255,255,.96) !important; overflow: hidden !important;}
        .ornate-card-grid > .compact-stat-card .card-progress-fill{min-width: 0 !important; max-width: 100% !important; background: linear-gradient(90deg, #d99caf, #c87994, #ad5f7d) !important; box-shadow: 0 1px 5px rgba(173,95,125,.24) !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon{position: static !important; inset: auto !important; transform: none !important; grid-column: 2 !important; justify-self: center !important; align-self: center !important; width: 50px !important; height: 50px !important; min-width: 50px !important; margin: 0 !important; display: grid !important; place-items: center !important; border: 0 !important; border-radius: 17px !important; background: linear-gradient(145deg,#fdeaf1,#f8d9e4) !important; color: #c96f91 !important; box-shadow: -5px -5px 11px rgba(255,255,255,.92), 6px 6px 13px rgba(205,120,150,.22), inset 1px 1px 0 rgba(255,255,255,.8) !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon svg{width: 26px !important; height: 26px !important; stroke-width: 2 !important;}
        .ornate-card-grid > .compact-stat-card .compact-info-button{background: linear-gradient(145deg,#fdeaf1,#f8d9e4) !important; border: 0 !important; box-shadow: -2px -2px 5px rgba(255,255,255,.9), 3px 3px 7px rgba(205,120,150,.2) !important;}
        @media (max-width:767px){
        .ornate-card-grid > .compact-stat-card{border-radius: 28px !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-row{grid-template-columns: minmax(0,1fr) 46px !important; column-gap: 10px !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-main{gap: .3rem !important;}
        .ornate-card-grid > .compact-stat-card .compact-meta-row,
                .ornate-card-grid > .compact-stat-card .card-progress-track{width: clamp(92px,34%,124px) !important;}
        .ornate-card-grid > .compact-stat-card .compact-meta-row{font-size: clamp(.5rem,2.3vw,.62rem) !important;}
        .ornate-card-grid > .compact-stat-card .compact-progress-action{gap: .24rem !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon{width: 44px !important; height: 44px !important; min-width: 44px !important; border-radius: 15px !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon svg{width: 23px !important; height: 23px !important;}
        }
        @media (prefers-reduced-motion:reduce){
        .home-mascot-image,
                .home-mascot-bubble,
                .home-mascot-dot{animation:none !important;}
        }
        button:focus-visible,
                [role="link"]:focus-visible,
                [role="dialog"]:focus-visible{outline: 3px solid rgba(117,72,91,.72) !important; outline-offset: 3px !important;}
        .home-mascot-bubble span,
                .compact-label,
                .compact-count,
                .compact-meta-row{overflow-wrap: anywhere;}
        .ornate-card-grid > .score-card .compact-card-main > .score-progress-row{display: inline-flex !important; align-items: center !important; justify-content: flex-start !important; gap: 7px !important; width: fit-content !important; max-width: 100% !important; align-self: center !important; margin: 0 auto !important; transform: translateX(-33px) !important;}
        .ornate-card-grid > .score-card .score-progress-row > .card-progress-track{flex: 0 0 auto !important; width: clamp(108px, 40%, 142px) !important; height: 8px !important; margin: 0 !important;}
        .ornate-card-grid > .score-card .score-progress-row > .score-progress-percent{flex: 0 0 auto !important; width: auto !important; margin: 0 !important;}
        html,
                body,
                #root{width: 100%; height: 100%; min-height: 100%; overflow: hidden !important;}
        main{width: 100%; height: 100dvh !important; min-height: 0 !important; overflow: hidden !important;}
        main > div.relative.min-h-screen{display: flex !important; height: 100dvh !important; min-height: 0 !important; flex-direction: column !important; overflow: hidden !important;}
        main > div.relative.min-h-screen > header{flex: 0 0 auto !important;}
        .home-content-stack{display: flex !important; width: 100% !important; min-height: 0 !important; flex: 1 1 auto !important; flex-direction: column !important; overflow: hidden !important;}
        .content-shell{display: flex !important; min-height: 0 !important; flex: 1 1 auto !important; flex-direction: column !important; overflow: hidden !important; margin: 0 !important; padding: clamp(.35rem, .9vh, .7rem) clamp(.5rem, 1.5vw, 1.25rem) !important;}
        .content-shell > div.relative.z-\\[3\\]{display: grid !important; height: 100% !important; min-height: 0 !important; grid-template-rows: minmax(0, 34%) minmax(0, 66%) !important; gap: 0 !important; overflow: hidden !important;}
        .content-shell-welcome{min-height: 0 !important; height: auto !important; margin: 0 !important; overflow: visible !important;}
        .content-shell-welcome > section,
                .theme-hero,
                .theme-hero > div,
                .home-mascot{height: 100% !important; min-height: 0 !important;}
        .ornate-card-grid{display: grid !important; min-height: 0 !important; height: auto !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; grid-template-rows: repeat(3, minmax(0, 1fr)) !important; align-items: center !important; gap: clamp(.3rem, .8vh, .65rem) clamp(.6rem, 1.5vw, 1.2rem) !important; margin: 0 !important; padding: clamp(.2rem, .55vh, .45rem) 0 !important; transform: none !important; overflow: hidden !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){position: static !important; top: auto !important; transform: none !important; box-sizing: border-box !important; width: min(95%, 610px) !important; max-width: 610px !important; height: 100% !important; min-height: 0 !important; max-height: none !important; margin: 0 !important; padding: clamp(.35rem, .75vh, .62rem) clamp(.55rem, 1.1vw, .9rem) !important; align-self: center !important; overflow: hidden !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(1){grid-column: 1 !important; grid-row: 1 !important; justify-self: start !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2){grid-column: 2 !important; grid-row: 2 !important; justify-self: end !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(3){grid-column: 1 !important; grid-row: 3 !important; justify-self: start !important;}
        .ornate-card-grid > .compact-stat-card .ornate-image-card-content,
                .ornate-card-grid > .compact-stat-card .compact-card-row{width: 100% !important; height: 100% !important; min-height: 0 !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-row{display: grid !important; grid-template-columns: minmax(0, 1fr) clamp(28px, 4.5vh, 44px) !important; align-items: center !important; gap: clamp(.35rem, 1vw, .8rem) !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-main{position: static !important; width: 100% !important; max-width: none !important; min-width: 0 !important; transform: none !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; gap: clamp(.14rem, .45vh, .34rem) !important; overflow: hidden !important;}
        .compact-label{font-size: clamp(.45rem, 1.05vh, .68rem) !important; line-height: 1.1 !important;}
        .compact-value{font-size: clamp(1rem, 2.5vh, 1.75rem) !important; line-height: .95 !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row,
                .score-progress-percent{font-size: clamp(.46rem, 1.05vh, .68rem) !important; line-height: 1.15 !important;}
        .compact-value-row,
                .compact-meta-row,
                .compact-progress-action,
                .score-progress-row{margin-top: 0 !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon{position: static !important; width: clamp(28px, 4.5vh, 44px) !important; height: clamp(28px, 4.5vh, 44px) !important; min-width: 0 !important; transform: none !important; margin: 0 !important; border-radius: clamp(10px, 1.5vh, 15px) !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon svg{width: clamp(14px, 2.4vh, 22px) !important; height: clamp(14px, 2.4vh, 22px) !important;}
        .ornate-card-grid > .compact-stat-card .card-progress-track,
                .score-card .score-progress-row > .card-progress-track{width: clamp(86px, 34%, 220px) !important; min-width: 0 !important; height: clamp(4px, .7vh, 7px) !important;}
        .continue-section{display: flex !important; position: relative !important; z-index: 20 !important; min-height: 0 !important; flex: 0 0 auto !important; margin: 0 !important; padding: clamp(.18rem, .55vh, .45rem) 0 calc(clamp(.18rem, .55vh, .45rem) + env(safe-area-inset-bottom)) !important; overflow: visible !important;}
        .continue-section .continue-vibes{min-width: clamp(120px, 19vw, 190px) !important; min-height: clamp(34px, 5vh, 44px) !important; padding: clamp(.38rem, .7vh, .58rem) clamp(1rem, 2.5vw, 1.8rem) !important; font-size: clamp(.78rem, 1.8vh, 1rem) !important;}
        @media (max-width: 767px){
        main > div.relative.min-h-screen > header{height: clamp(38px, 6vh, 48px) !important; padding: .25rem .55rem !important;}
        .home-content-stack{padding: 0 .45rem !important;}
        .content-shell{border-radius: 22px !important; padding: .32rem .42rem !important;}
        .content-shell > div.relative.z-\\[3\\]{grid-template-rows: minmax(0, 31%) minmax(0, 69%) !important;}
        .content-shell-welcome > section{grid-template-columns: minmax(0, 1fr) clamp(58px, 20vw, 92px) !important; gap: .1rem !important;}
        .home-mascot-image{left: clamp(4px, 5vw, 20px) !important; bottom: 0 !important; width: auto !important; max-height: clamp(78px, 18vh, 145px) !important; transform: none !important;}
        .home-mascot-bubble{top: 2px !important; left: 31% !important; width: 67% !important; min-height: 0 !important; max-height: none !important; padding: clamp(.3rem, 1vh, .55rem) clamp(.45rem, 2vw, .72rem) !important; font-size: clamp(.65rem, 3.1vw, .88rem) !important; line-height: 1.05 !important;}
        .home-mascot-dot{display: none !important;}
        .content-shell .streak-scale{--s: clamp(.5, calc(100dvh / 850), .84) !important; margin: 0 !important;}
        .streak-card-wrap{transform: none !important;}
        .streak-card-wrap > p:first-child{display: none !important;}
        .ornate-card-grid{display: flex !important; height: 100% !important; flex-direction: column !important; justify-content: space-evenly !important; gap: clamp(.22rem, .65vh, .42rem) !important; padding: .12rem 0 !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){width: 86% !important; max-width: 86% !important; height: clamp(76px, 15.2vh, 122px) !important; min-height: 0 !important; flex: 0 1 auto !important; padding: clamp(.3rem, .75vh, .55rem) clamp(.42rem, 1.8vw, .68rem) !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){align-self: flex-start !important;}
        .ornate-card-grid > .dashboard-stat-card:nth-child(2){align-self: flex-end !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-row{grid-template-columns: minmax(0, 1fr) clamp(25px, 4.2vh, 36px) !important;}
        .ornate-card-grid > .compact-stat-card .compact-card-icon{width: clamp(25px, 4.2vh, 36px) !important; height: clamp(25px, 4.2vh, 36px) !important;}
        .compact-label{font-size: clamp(.42rem, 1.15vh, .56rem) !important;}
        .compact-value{font-size: clamp(.92rem, 2.8vh, 1.35rem) !important;}
        .compact-count,
                .compact-pill,
                .compact-meta-row,
                .score-progress-percent{font-size: clamp(.42rem, 1.05vh, .58rem) !important;}
        .continue-section{padding-top: .2rem !important; padding-bottom: calc(.25rem + env(safe-area-inset-bottom)) !important;}
        }
        @media (max-width: 390px), (max-height: 680px){
        .content-shell > div.relative.z-\\[3\\]{grid-template-rows: minmax(0, 28%) minmax(0, 72%) !important;}
        .home-mascot-image{max-height: clamp(68px, 16vh, 108px) !important;}
        .home-mascot-bubble{font-size: clamp(.58rem, 2.9vw, .74rem) !important; padding: .28rem .42rem !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){width: 88% !important; max-width: 88% !important; height: clamp(66px, 14vh, 92px) !important;}
        .compact-value{font-size: clamp(.82rem, 2.55vh, 1.15rem) !important;}
        .continue-section .continue-vibes{min-width: 112px !important; min-height: 32px !important; padding: .34rem .9rem !important; font-size: .74rem !important;}
        }
        @media (max-width: 767px){
        .content-shell .streak-scale{--s: clamp(.46, calc(100dvh / 980), .64) !important; margin: 0 !important;}
        .streak-card-wrap{align-self: start !important; justify-self: end !important; transform: none !important; padding-top: 0 !important; gap: 0 !important;}
        .home-mascot{min-height: 0 !important; overflow: visible !important;}
        .home-mascot-image{left: clamp(8px, 4vw, 18px) !important; bottom: 0 !important; width: auto !important; height: auto !important; max-width: clamp(92px, 28vw, 138px) !important; max-height: clamp(82px, 16vh, 126px) !important; object-fit: contain !important; transform: none !important;}
        .home-mascot-bubble{left: 31% !important; top: 2px !important; width: 60% !important; min-height: 0 !important; padding: clamp(.26rem, .75vh, .46rem) clamp(.42rem, 1.8vw, .68rem) !important; font-size: clamp(.6rem, 2.9vw, .8rem) !important; line-height: 1.05 !important;}
        }
        @media (max-width: 390px), (max-height: 680px){
        .content-shell .streak-scale{--s: clamp(.4, calc(100dvh / 1120), .53) !important;}
        .home-mascot-image{left: clamp(5px, 3vw, 12px) !important; max-width: clamp(78px, 25vw, 108px) !important; max-height: clamp(70px, 14vh, 96px) !important;}
        .home-mascot-bubble{left: 29% !important; width: 62% !important; padding: .24rem .38rem !important; font-size: clamp(.54rem, 2.7vw, .7rem) !important;}
        }
        .content-shell-welcome,
                .content-shell-welcome > section,
                .theme-hero,
                .home-mascot{overflow: hidden !important;}
        .home-mascot-image{left: clamp(10px, 4vw, 34px) !important; bottom: clamp(3px, .8vh, 10px) !important; width: auto !important; height: auto !important; max-width: clamp(110px, 20vw, 220px) !important; max-height: 72% !important; object-fit: contain !important; transform: none !important;}
        .home-mascot-bubble{top: clamp(2px, .8vh, 8px) !important; left: 34% !important; width: min(52%, 310px) !important; min-height: 0 !important; padding: clamp(.28rem, .7vh, .5rem) clamp(.5rem, 1.4vw, .85rem) !important; font-size: clamp(.68rem, 1.45vw, .92rem) !important; line-height: 1.05 !important;}
        .content-shell .streak-scale{--s: clamp(.56, calc(100dvh / 1050), .82) !important; margin: 0 !important;}
        .streak-card-wrap{align-self: start !important; justify-self: end !important; transform: none !important; padding-top: 0 !important; gap: 0 !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){box-sizing: border-box !important; width: min(95%, 610px) !important; max-width: 610px !important; height: clamp(78px, 15vh, 132px) !important; min-height: 0 !important; max-height: 132px !important; padding: clamp(.34rem, .75vh, .58rem) clamp(.5rem, 1vw, .82rem) !important; overflow: hidden !important;}
        @media (max-width: 767px){
        .content-shell-welcome,
                .content-shell-welcome > section,
                .theme-hero,
                .home-mascot{overflow: hidden !important;}
        .home-mascot-image{left: clamp(7px, 3vw, 14px) !important; bottom: 4px !important; max-width: clamp(76px, 23vw, 108px) !important; max-height: 66% !important;}
        .home-mascot-bubble{top: 2px !important; left: 30% !important; width: 58% !important; padding: clamp(.22rem, .55vh, .36rem) clamp(.36rem, 1.4vw, .55rem) !important; font-size: clamp(.54rem, 2.45vw, .7rem) !important;}
        .content-shell .streak-scale{--s: clamp(.38, calc(100dvh / 1200), .52) !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){width: 86% !important; max-width: 86% !important; height: clamp(68px, 13.8vh, 104px) !important; min-height: 0 !important; max-height: 104px !important; flex: 0 0 clamp(68px, 13.8vh, 104px) !important;}
        }
        @media (max-width: 390px), (max-height: 680px){
        .home-mascot-image{left: 5px !important; bottom: 3px !important; max-width: clamp(66px, 21vw, 88px) !important; max-height: 60% !important;}
        .home-mascot-bubble{left: 28% !important; width: 57% !important; padding: .2rem .32rem !important; font-size: clamp(.49rem, 2.3vw, .62rem) !important;}
        .content-shell .streak-scale{--s: clamp(.33, calc(100dvh / 1350), .44) !important;}
        .ornate-card-grid > .dashboard-stat-card,
                .ornate-card-grid > .dashboard-stat-card:nth-child(1),
                .ornate-card-grid > .dashboard-stat-card:nth-child(2),
                .ornate-card-grid > .dashboard-stat-card:nth-child(3){width: 88% !important; max-width: 88% !important; height: clamp(60px, 12.6vh, 82px) !important; max-height: 82px !important; flex-basis: clamp(60px, 12.6vh, 82px) !important;}
        }
        .content-shell-welcome,
                .content-shell-welcome > section,
                .theme-hero,
                .theme-hero > div,
                .home-mascot{position: relative !important; overflow: hidden !important;}
        .home-mascot-image{left: clamp(7px, 2.8vw, 22px) !important; bottom: clamp(7px, 1vh, 12px) !important; width: auto !important; height: auto !important; max-width: clamp(84px, 16vw, 164px) !important; max-height: 62% !important; object-fit: contain !important; transform: none !important;}
        .home-mascot-bubble{top: clamp(3px, .65vh, 7px) !important; left: 33% !important; width: min(44%, 260px) !important; min-height: 0 !important; padding: clamp(.2rem, .45vh, .36rem) clamp(.36rem, .9vw, .58rem) !important; font-size: clamp(.56rem, 1.1vw, .76rem) !important; line-height: 1.04 !important;}
        .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(1),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(2),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(3){box-sizing: border-box !important; width: min(95%, 610px) !important; max-width: 610px !important; height: clamp(76px, 13.2vh, 108px) !important; min-height: clamp(76px, 13.2vh, 108px) !important; max-height: clamp(76px, 13.2vh, 108px) !important; flex: 0 0 clamp(76px, 13.2vh, 108px) !important; padding: clamp(.28rem, .62vh, .5rem) clamp(.44rem, .85vw, .72rem) !important; overflow: hidden !important;}
        @media (max-width: 767px){
        .home-mascot-image{left: clamp(4px, 2vw, 10px) !important; bottom: 6px !important; max-width: clamp(66px, 18vw, 88px) !important; max-height: 53% !important;}
        .home-mascot-bubble{top: 2px !important; left: 28% !important; width: 47% !important; padding: .16rem .28rem !important; font-size: clamp(.46rem, 2vw, .58rem) !important;}
        .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(1),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(2),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(3){width: 86% !important; max-width: 86% !important; height: clamp(62px, 11.8vh, 84px) !important; min-height: clamp(62px, 11.8vh, 84px) !important; max-height: clamp(62px, 11.8vh, 84px) !important; flex: 0 0 clamp(62px, 11.8vh, 84px) !important;}
        }
        @media (max-width: 390px), (max-height: 680px){
        .home-mascot-image{left: 3px !important; bottom: 4px !important; max-width: clamp(56px, 17vw, 72px) !important; max-height: 48% !important;}
        .home-mascot-bubble{left: 26% !important; width: 45% !important; padding: .13rem .23rem !important; font-size: clamp(.4rem, 1.8vw, .5rem) !important;}
        .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(1),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(2),
                .ornate-card-grid > :is(.dashboard-stat-card, .cloud-card.ornate-image-card):nth-child(3){width: 88% !important; max-width: 88% !important; height: clamp(54px, 10.8vh, 70px) !important; min-height: clamp(54px, 10.8vh, 70px) !important; max-height: clamp(54px, 10.8vh, 70px) !important; flex: 0 0 clamp(54px, 10.8vh, 70px) !important;}
        }
        html,
                body,
                #root{height:100% !important; overflow:hidden !important;}
        :root:root:root main{height:100dvh !important; min-height:0 !important; overflow-x:hidden !important; overflow-y:auto !important;}
        :root:root:root main > div.relative.min-h-screen{display:flex !important; flex-direction:column !important; height:auto !important; min-height:100dvh !important; max-height:none !important; overflow:visible !important;}
        :root:root:root main > div.relative.min-h-screen > .home-content-stack{flex:1 0 auto !important; height:auto !important; min-height:0 !important; max-height:none !important; overflow:visible !important;}
        :root:root:root main .content-shell{height:auto !important; min-height:0 !important; max-height:none !important; flex:1 0 auto !important; overflow:visible !important;}
        :root:root:root main .content-shell > div{display:flex !important; flex-direction:column !important; height:auto !important; min-height:0 !important; overflow:visible !important; grid-template-rows:none !important; gap:clamp(.5rem,1.6vh,1rem) !important;}
        :root:root:root main .content-shell-welcome{flex:0 0 auto !important; height:clamp(200px,30vh,300px) !important; min-height:0 !important; margin:0 !important; overflow:visible !important;}
        :root:root:root main .content-shell-welcome > section{display:grid !important; grid-template-columns:minmax(0,1fr) clamp(88px,22vw,190px) !important; align-items:center !important; gap:.25rem !important; height:100% !important; min-height:0 !important; overflow:visible !important;}
        :root:root:root main .content-shell .theme-hero,
                :root:root:root main .content-shell .theme-hero > div,
                :root:root:root main .content-shell .home-mascot{position:relative !important; height:100% !important; min-height:0 !important; overflow:visible !important;}
        :root:root:root main .content-shell .home-mascot-image{position:absolute !important; left:clamp(4px,1.5vw,20px) !important; right:auto !important; top:auto !important; bottom:0 !important; width:auto !important; height:auto !important; max-width:40% !important; max-height:92% !important; object-fit:contain !important; object-position:left bottom !important; transform:none !important;}
        :root:root:root main .content-shell .home-mascot-bubble{position:absolute !important; top:4% !important; left:42% !important; right:auto !important; width:56% !important; max-width:340px !important; height:auto !important; min-height:0 !important; max-height:none !important; padding:.9rem 1.4rem !important; border-radius:50% !important; font-size:clamp(.78rem,1.5vw,1.3rem) !important; line-height:1.1 !important; overflow:visible !important;}
        :root:root:root main .content-shell .streak-scale{--s:.66 !important; margin:0 !important;}
        :root:root:root main .content-shell .streak-card-wrap{align-self:center !important; justify-self:center !important; transform:none !important; padding:0 !important;}
        :root:root:root main .ornate-card-grid{display:grid !important; grid-template-columns:repeat(2,minmax(0,1fr)) !important; grid-template-rows:none !important; grid-auto-rows:auto !important; align-items:start !important; gap:clamp(.55rem,1.4vh,1rem) clamp(.6rem,1.5vw,1.2rem) !important; flex:0 0 auto !important; height:auto !important; min-height:0 !important; margin:0 !important; padding:.25rem 0 !important; transform:none !important; overflow:visible !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card,
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(1),
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(2),
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(3){position:relative !important; top:auto !important; transform:none !important; box-sizing:border-box !important; width:min(96%,560px) !important; max-width:none !important; height:clamp(112px,15.5vh,150px) !important; min-height:112px !important; max-height:none !important; margin:0 !important; flex:none !important; padding:clamp(.35rem,.9vh,.7rem) clamp(.55rem,1.1vw,.9rem) !important; overflow:hidden !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(1){grid-column:1 !important; grid-row:1 !important; justify-self:start !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(2){grid-column:2 !important; grid-row:2 !important; justify-self:end !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(3){grid-column:1 !important; grid-row:3 !important; justify-self:start !important;}
        :root:root:root main .ornate-card-grid > .compact-stat-card .compact-card-row{grid-template-columns:minmax(0,1fr) clamp(34px,4.6vh,44px) !important; column-gap:clamp(.35rem,1vw,.8rem) !important;}
        :root:root:root main .ornate-card-grid > .compact-stat-card .compact-card-icon{width:clamp(34px,4.6vh,44px) !important; height:clamp(34px,4.6vh,44px) !important; min-width:0 !important;}
        :root:root:root main .ornate-card-grid > .compact-stat-card .compact-card-main{overflow:visible !important;}
        :root:root:root main .ornate-card-grid > .compact-stat-card .compact-meta-row{width:min(100%,260px) !important;}
        :root:root:root main .compact-label{font-size:clamp(.6rem,1.2vw,.76rem) !important;}
        :root:root:root main .compact-value{font-size:clamp(1.15rem,2.6vh,1.75rem) !important;}
        :root:root:root main .compact-count,
                :root:root:root main .compact-pill,
                :root:root:root main .compact-meta-row,
                :root:root:root main .score-progress-percent{font-size:clamp(.6rem,1.1vw,.74rem) !important;}
        :root:root:root main .continue-section{flex:0 0 auto !important; margin:clamp(.5rem,1.4vh,1rem) 0 0 !important; padding-bottom:calc(.5rem + env(safe-area-inset-bottom)) !important;}
        @media (max-width:1023px){
        :root:root:root main .ornate-card-grid > .score-card .compact-card-main > .score-progress-row{transform:none !important;}
        }
        @media (max-width:767px){
        :root:root:root main .home-mascot-dot{display:none !important;}
        :root:root:root main .ornate-card-grid{grid-template-columns:minmax(0,1fr) !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card,
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(1),
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(2),
                :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(3){grid-column:1 !important; width:88% !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(1){grid-column:1 !important; grid-row:1 !important; justify-self:start !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(2){grid-column:1 !important; grid-row:2 !important; justify-self:end !important;}
        :root:root:root main .ornate-card-grid > .dashboard-stat-card.cloud-card.ornate-image-card:nth-child(3){grid-column:1 !important; grid-row:3 !important; justify-self:start !important;}
        :root:root:root main .content-shell .home-mascot-image{max-width:38% !important;}
        :root:root:root main .content-shell .home-mascot-bubble{left:40% !important; width:58% !important; padding:.7rem 1rem !important;}
        }
        @media (min-width:768px){
        :root:root:root main .content-shell .streak-scale{--s:.95 !important;}
        :root:root:root main .content-shell .home-mascot-bubble{left:46% !important; width:min(50%,340px) !important; font-size:clamp(.95rem,1.35vw,1.3rem) !important;}
        :root:root:root main .content-shell .home-mascot-image{max-width:42% !important;}
        }
        @media (min-width:1280px){
        :root:root:root main .content-shell .streak-scale{--s:1.15 !important;}
        }
        :root:root:root main .content-shell .home-mascot-dot{display:block !important; visibility:visible !important; opacity:1 !important;}
        :root:root:root main .content-shell{flex:0 1 auto !important; margin-bottom:clamp(3.5rem,7.5vh,4.75rem) !important;}
        :root:root:root main .continue-section{position:fixed !important; left:50% !important; bottom:calc(.65rem + env(safe-area-inset-bottom)) !important; z-index:80 !important; margin:0 !important; padding:0 !important; transform:translateX(-50%) !important; overflow:visible !important;}
        @media (min-width:1024px){
        :root:root:root main .continue-section{left:calc(268px + (100vw - 268px) / 2) !important;}
        }
        @media (prefers-reduced-motion: no-preference){
        :root:root:root main .content-shell .home-mascot-dot{animation:mascotDotFloat 2.8s ease-in-out infinite !important;}
        :root:root:root main .content-shell .home-mascot-dot-2{animation-delay:.18s !important;}
        :root:root:root main .content-shell .home-mascot-dot-3{animation-delay:.36s !important;}
        }
        @keyframes mascotDotFloat{0%,100% { transform:translateY(0) scale(1); }
                          50% { transform:translateY(-4px) scale(1.06); }}
        @media (min-width:1024px){
        :root:root:root main{overflow:hidden !important;}
        :root:root:root main > div.relative.min-h-screen{height:100dvh !important; min-height:0 !important; max-height:100dvh !important; overflow:hidden !important; box-sizing:border-box !important; padding:22px 24px 80px 300px !important;}
        :root:root:root main > div.relative.min-h-screen > header{position:absolute !important; top:0 !important; left:268px !important; right:0 !important;}
        :root:root:root main > div.relative.min-h-screen > .home-content-stack{flex:1 1 0 !important; min-height:0 !important; width:100% !important; max-width:1020px !important; margin-left:auto !important; margin-right:auto !important; padding:0 !important; overflow:visible !important;}
        :root:root:root main .content-shell{flex:1 1 0 !important; height:auto !important; min-height:0 !important; margin:0 !important;}
        }
        :root:root:root main .content-shell{background:rgba(255,255,255,.2) !important; border:1px solid rgba(255,255,255,.7) !important; border-radius:32px !important; box-shadow:0 18px 45px rgba(91,39,52,.12) !important;}
      
        /* Home fit: the frame content is scaled as one piece (see useFitToFrame), so spacing/sizes shrink together */
        :root:root:root:root:root:root:root:root main .content-shell{overflow:hidden!important;min-height:0!important}
        :root:root:root:root:root:root:root:root main .content-shell > div.relative{flex:none!important;height:auto!important;margin-block:auto!important}
        @media (max-width:1023px){
          :root:root:root:root:root:root:root:root main > div.relative.min-h-screen{height:100dvh!important;min-height:0!important;max-height:100dvh!important;display:flex!important;flex-direction:column!important;overflow:hidden!important}
          :root:root:root:root:root:root:root:root main > div.relative.min-h-screen > header{flex:none!important;position:relative!important;padding-top:.5rem!important;padding-bottom:.25rem!important}
          :root:root:root:root:root:root:root:root main > div.relative.min-h-screen > .home-content-stack{flex:1 1 0!important;min-height:0!important;display:flex!important;flex-direction:column!important;width:100%!important;max-width:720px!important;margin:0 auto!important;padding:0 .6rem!important;overflow:visible!important}
          :root:root:root:root:root:root:root:root main .content-shell{flex:1 1 0!important;margin:0 0 3.6rem!important;padding:1.1rem .65rem 1rem!important}
          :root:root:root:root:root:root:root:root main .continue-section{padding-top:.5rem!important;padding-bottom:calc(.5rem + env(safe-area-inset-bottom))!important}
        }
        :root:root:root:root:root:root:root:root main .ornate-card-grid .compact-value,:root:root:root:root:root:root:root:root main .ornate-card-grid .compact-pill{white-space:nowrap!important}
        @media (min-width:768px){
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-bubble{margin-left:-14%!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot{margin-left:-11%!important}
        }
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .today-progress-card .card-progress-track,:root:root:root:root:root:root:root:root main .ornate-card-grid > .month-card .card-progress-track{width:clamp(86px,34%,180px)!important;min-width:0!important;max-width:none!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid .card-progress-track{height:8px!important}
        @media (max-width:767px){
          :root:root:root:root:root:root:root:root main .content-shell .streak-scale{--s:.83!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-bubble{font-size:.98rem!important;min-height:64px!important;padding:.6rem .85rem!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot-1{width:13px!important;height:13px!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot-2{width:19px!important;height:19px!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot-3{width:27px!important;height:27px!important}
          :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot{margin-left:30px!important;margin-top:-24px!important}
        }
        /* card headings use the Week page heading font (Chewy), without its shadow */
        :root:root:root:root:root:root:root:root main .ornate-card-grid .compact-label{font-family:'Chewy','Segoe Script',cursive!important;font-weight:400!important;letter-spacing:.05em!important;color:#c96f91!important;font-size:1.4rem!important;line-height:1.05!important;white-space:nowrap!important;text-shadow:none!important;filter:none!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid .compact-value{font-size:1.1rem!important}
        @media (max-width:767px){
          :root:root:root:root:root:root:root:root main .ornate-card-grid .compact-label{font-size:1.2rem!important}
          :root:root:root:root:root:root:root:root main .ornate-card-grid .compact-value{font-size:.95rem!important}
        }
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .score-card .score-heading-group{flex-direction:column!important;align-items:center!important;gap:.1rem!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .score-card .compact-meta-row{justify-content:center!important;width:100%!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .score-card .score-progress-row{width:100%!important;justify-content:center!important;gap:.45rem!important;margin:0!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .score-card .score-meta-text{font-family:Poppins,sans-serif!important;font-size:.64rem!important;line-height:1!important;color:#9b5d77!important;flex:0 0 auto!important}
        :root:root:root:root:root:root:root:root main .ornate-card-grid > .score-card .score-progress-row .card-progress-track{flex:0 1 5.2rem!important;width:auto!important;min-width:2rem!important}
        @keyframes hFill{from{width:0}}
        :root:root:root:root:root:root:root:root main .card-progress-fill.hj-fill{transition:none!important;animation:hFill 1.5s cubic-bezier(.22,.8,.25,1) .3s both!important}
        @keyframes hFloat{0%,100%{translate:0 0;rotate:-1.5deg}50%{translate:0 -.9%;rotate:1.5deg}}
        @keyframes hBubble{0%,100%{translate:0 0;scale:1}50%{translate:0 -4px;scale:1.02}}
        @keyframes hDot{0%,100%{translate:0 0;scale:1}50%{translate:0 -4px;scale:1.15}}
        :root:root:root:root:root:root:root:root main .content-shell .home-mascot-image{animation:hFloat 3.6s ease-in-out infinite!important;transform-origin:50% 100%}
        :root:root:root:root:root:root:root:root main .content-shell .home-mascot-bubble{animation:hBubble 4.2s ease-in-out infinite!important}
        :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot{animation:hDot 2.4s ease-in-out infinite!important}
        :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot-2{animation-delay:.25s!important}
        :root:root:root:root:root:root:root:root main .content-shell .home-mascot-dot-3{animation-delay:.5s!important}
      `}</style>

      {/* ==================== FINAL RESPONSIVE NO-SCROLL LAYOUT ==================== */}

      {/* Small-screen spacing fix: smaller streak ring and mascot, no overlap */}

      {/* Final spacing pass: no overlap, equal cards, smaller hero items */}

      {/* Final requested correction on the current file */}

      {/* ==================== RESPONSIVE FIT (آخر بلوك، يتغلب على كل اللي قبله) ==================== */}
      {/* الصفحة بتتظبط على الارتفاع والعرض، ولو الشاشة صغيرة جداً بتتحرك بالسكرول بدل ما حاجة تتقص. */}

    </main>
  );
}
