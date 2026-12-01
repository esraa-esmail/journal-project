import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useJournalYear } from '../../lib/journalYear';
import { touchLastSeen } from '../../lib/push';

const PAGE_META: Record<string, { type: string; title: string }> = {
  '/month': { type: 'Month', title: 'Monthly planner' },
  '/week': { type: 'Week', title: 'Weekly planner' },
  '/day': { type: 'Day', title: 'Daily planner' },
  '/month-overview': { type: 'Month', title: 'Monthly overview' },
  '/moments': { type: 'Moments', title: 'Moments' },
  '/try-list': { type: 'List', title: 'Try list' },
  '/settings': { type: 'Settings', title: 'Settings' },
};

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [gateChecking, setGateChecking] = useState(true);
  const { isArchive } = useJournalYear();

  // remember when the app was last opened (for the "come back" reminder)
  useEffect(() => {
    void touchLastSeen();
    const onVisible = () => { if (document.visibilityState === 'visible') void touchLastSeen(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function enforcePlanningGate() {
      const params = new URLSearchParams(location.search);
      const todayKey = dateKey(new Date());
      const targetDate = location.pathname === '/day'
        ? params.get('date') || todayKey
        : params.get('date') || todayKey;

      const isRequiredWeekPlanner =
        location.pathname === '/week' && params.get('planning') === 'required';
      const isRequiredMonthPlanner =
        location.pathname === '/month' && params.get('planning') === 'required';

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authData.user) {
        setGateChecking(false);
        return;
      }

      const userId = authData.user.id;
      const monthStart = `${targetDate.slice(0, 7)}-01`;

      const [
        { data: firstCompletedMonth, error: historyError },
        { data: monthPlan, error: monthError },
        { data: weekPlan, error: weekError },
      ] = await Promise.all([
        supabase
          .from('monthly_plans')
          .select('id')
          .eq('user_id', userId)
          .eq('is_planned', true)
          .limit(1)
          .maybeSingle(),
        supabase
          .from('monthly_plans')
          .select('id,is_planned,planned_at')
          .eq('user_id', userId)
          .eq('plan_month', monthStart)
          .maybeSingle(),
        supabase
          .from('weekly_plans')
          .select('id,week_start,week_end,is_planned')
          .eq('user_id', userId)
          .lte('week_start', targetDate)
          .gte('week_end', targetDate)
          .order('week_start', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (cancelled) return;

      if (historyError || monthError || weekError) {
        console.error(
          'planning gate:',
          historyError?.message || monthError?.message || weekError?.message,
        );
        setGateChecking(false);
        return;
      }

      // Let new users move freely until their first monthly plan is completed.
      if (!firstCompletedMonth) {
        setGateChecking(false);
        return;
      }

      // A planned week that started last month is finished first, even if the new month is not planned yet.
      const isFinishingLastWeek = Boolean(weekPlan?.is_planned && weekPlan.week_start < monthStart);
      if (isFinishingLastWeek) {
        setGateChecking(false);
        return;
      }

      // The month always comes first, because the week is planned from the month's goals.
      if (!monthPlan?.is_planned) {
        if (!isRequiredMonthPlanner) {
          navigate(
            `/month?month=${targetDate.slice(0, 7)}&planning=required&then=week&return=${encodeURIComponent(`/day?date=${targetDate}`)}`,
            { replace: true },
          );
          return;
        }
        // Stay on the month planner. Do not check the week yet (this caused the month/week loop).
        setGateChecking(false);
        return;
      }

      if (!weekPlan?.is_planned && !isRequiredWeekPlanner) {
        navigate(
          `/week?date=${targetDate}&planning=required&return=${encodeURIComponent(`/day?date=${targetDate}`)}`,
          { replace: true },
        );
        return;
      }

      setGateChecking(false);
    }

    // a past year is view only: no forced planning there
    if (isArchive) {
      setGateChecking(false);
      return;
    }

    setGateChecking(true);
    void enforcePlanningGate();

    return () => {
      cancelled = true;
    };
  }, [isArchive, location.pathname, location.search, navigate]);

  useEffect(() => {
    if (gateChecking) return;
    const page = PAGE_META[location.pathname];
    if (!page) return;

    const recordVisit = async () => {
      const href = `${location.pathname}${location.search}`;
      const title = location.pathname === '/day' && location.search
        ? `Day ${new URLSearchParams(location.search).get('date') ?? ''}`.trim()
        : page.title;

      const { error } = await supabase.rpc('record_recent_activity', {
        visited_item_type: page.type,
        visited_title: title,
        visited_href: href,
      });

      if (error) console.error('record_recent_activity:', error.message);
    };

    void recordVisit();
  }, [gateChecking, location.pathname, location.search]);

  if (gateChecking) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#c98f9d] text-[#fff8ef]">
        <p className="rounded-full bg-[#7c3445] px-5 py-3 text-sm font-bold shadow-lg">
          Checking your planning cycle...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#c98f9d]">
      <Outlet />
    </main>
  );
}