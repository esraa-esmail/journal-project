import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, Repeat, Sparkles, Target } from 'lucide-react';
import weekBackground from './week-background.png';
import trophyImg from './trophy.png';
import sparklesImg from './sparkles.png';
import { supabase } from '../lib/supabase';
import { useJournalYear } from '../lib/journalYear';
import { YEAR_SUMMARY_LOCKED_TEXT, YEAR_SUMMARY_LOCKED_TITLE, YEAR_SUMMARY_OPEN } from '../lib/yearSummaryAccess';

type HabitItem = { name: string; days: number; months: number };
type Summary = {
  year: number;
  habits: { top: HabitItem | null; items: HabitItem[] };
  goals: { total: number; done: number; done_titles: string[] };
  top_categories: Array<{ name: string; items: number }>;
  memories: { count: number; items: Array<{ date: string; title: string | null; text: string | null }> };
  sweet_moments: { count: number; items: Array<{ date: string; text: string }> };
};
type Panel = 'habits' | 'goals' | 'categories' | 'memories';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function niceDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return value;
  return new Date(y, m - 1, d).toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

function EmptyState({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-[#dfcbd1] bg-white/75 px-5 py-12 text-center text-sm italic text-[#92747b]">{text}</p>;
}

function DetailOverlay({ title, icon, onClose, children }: { title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);

  return createPortal(
    <div className="ys-overlay fixed inset-0 z-[2147483647] flex items-center justify-center overflow-hidden bg-[#2d1820]/68 p-2 backdrop-blur-lg sm:p-5" role="dialog" aria-modal="true" aria-label={title} onPointerDown={onClose}>
      <div onPointerDown={(event) => event.stopPropagation()} style={{ backgroundImage: `url(${weekBackground})`, backgroundSize: 'auto', backgroundPosition: 'center top' }} className="ys-panel relative flex max-h-full w-full max-w-[560px] flex-col overflow-y-auto overscroll-contain rounded-[30px] border border-white/80 bg-[#f7e4e8] shadow-[0_35px_120px_rgba(38,19,27,.5)] sm:max-w-[760px]">
        <div className="flex shrink-0 items-center gap-3 border-b border-[#d9b9c0] px-5 pb-2 pt-3 sm:px-7">
          <span className="grid size-[min(68px,10vh)] shrink-0 place-items-center">{icon}</span>
          <h3 style={{ margin: 0 }} className="ys-title min-w-0 flex-1">{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-gradient-to-br from-[#fbdde6] to-[#eba3b9] text-lg font-bold leading-none text-[#7a2e48] shadow-[0_2px_3px_rgba(150,60,90,.25)] transition hover:brightness-105 active:scale-95">×</button>
        </div>
        <div className="ys-content px-4 pb-4 pt-3 sm:px-7">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// covers a direct link or any other way in while the summary is closed; nothing is loaded
function LockedSummary() {
  const navigate = useNavigate();
  return (
    <main className="grid h-[100dvh] place-items-center px-4">
      <div className="w-full max-w-[420px] rounded-[30px] border border-white/80 bg-[#f7e4e8] px-6 py-10 text-center text-[#4f343d] shadow-2xl">
        <h1 className="font-serif text-2xl italic">{YEAR_SUMMARY_LOCKED_TITLE}</h1>
        <p className="mt-2 text-sm">{YEAR_SUMMARY_LOCKED_TEXT}</p>
        <button type="button" onClick={() => navigate('/home')} className="mt-5 min-h-11 rounded-full bg-[#8a5964] px-5 text-sm font-semibold text-white">Back to Home</button>
      </div>
    </main>
  );
}

export function YearSummaryPage() {
  return YEAR_SUMMARY_OPEN ? <YearSummaryContent /> : <LockedSummary />;
}

function YearSummaryContent() {
  const { year, currentYear } = useJournalYear();
  const [params] = useSearchParams();
  const requestedYear = Number(params.get('year')); // the notification opens last year's summary without changing the journal year
  const yearNumber = requestedYear >= 2000 && requestedYear <= 2100 ? requestedYear : Number(year);
  const isCurrent = yearNumber === Number(currentYear);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<Panel | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    setError('');
    setPanel(null);
    void (async () => {
      const { data, error: rpcError } = await supabase.rpc('get_year_summary', { p_year: yearNumber });
      if (cancelled) return;
      if (rpcError) setError(rpcError.message);
      else setSummary(data as Summary);
    })();
    return () => { cancelled = true; };
  }, [yearNumber]);

  const goalPercent = summary && summary.goals.total > 0 ? Math.round((summary.goals.done / summary.goals.total) * 100) : 0;
  const categoryMax = summary?.top_categories[0]?.items ?? 0;
  const memoryTotal = summary ? summary.memories.count + summary.sweet_moments.count : 0;
  const closePanel = () => setPanel(null);

  const balloons: Array<{ key: Panel; title: string; sub: string; icon: React.ReactNode }> = summary ? [
    { key: 'habits', title: 'Habits', sub: plural(summary.habits.items.length, 'habit', 'habits'), icon: <Repeat className="size-8 sm:size-10" strokeWidth={1.8} /> },
    { key: 'goals', title: 'Goals', sub: `${summary.goals.done}/${summary.goals.total} done`, icon: <Target className="size-8 sm:size-10" strokeWidth={1.8} /> },
    { key: 'categories', title: 'Top category', sub: summary.top_categories[0]?.name ?? 'None yet', icon: <Sparkles className="size-8 sm:size-10" strokeWidth={1.8} fill="#f3c3d2" /> },
    { key: 'memories', title: 'Sweet memories', sub: `${memoryTotal} saved`, icon: <Camera className="size-8 sm:size-10" strokeWidth={1.8} fill="#f3c3d2" /> },
  ] : [];

  return (
    <main className="mx-auto box-border h-[100dvh] w-full max-w-[1040px] px-2 py-3 sm:px-4">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Chewy&family=Baloo+Bhaijaan+2:wght@400;600&display=swap');
        .ys-year{font-family:'Chewy','Baloo Bhaijaan 2','Segoe Script',cursive;font-weight:400;line-height:1;color:#a8667f;letter-spacing:.04em;display:block;transition:transform .35s cubic-bezier(.2,.8,.2,1)}
        .ys-year:hover{transform:scale(1.05) rotate(-1.5deg)}
        .ys-title{font-family:'Chewy','Baloo Bhaijaan 2','Segoe Script',cursive;font-weight:400;line-height:1.05;color:#a8667f;letter-spacing:.04em;font-size:clamp(1.6rem,min(7.5vw,6.5vh),2.6rem)}
        @keyframes ys-in{0%{opacity:0;transform:translateX(-70px) scale(.8)}60%{opacity:1;transform:translateX(8px) scale(1.04)}100%{opacity:1;transform:translateX(0) scale(1)}}
        .ys-in{animation:ys-in .7s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(var(--i,0) * 120ms + 80ms)}
        .ys-balloon{position:relative;isolation:isolate;border:0;padding:0;-webkit-tap-highlight-color:transparent;background:radial-gradient(circle at 32% 26%,#fcebf1 0%,#ebc2d0 36%,#cd98ab 72%,#b47b92 100%);box-shadow:inset -7px -10px 18px rgba(107,63,74,.30),inset 6px 6px 12px rgba(255,255,255,.45),0 14px 22px rgba(107,63,74,.32),0 30px 40px -14px rgba(107,63,74,.42);transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,filter .25s ease}
        .ys-balloon::before{content:'';position:absolute;left:19%;top:11%;width:27%;height:16%;border-radius:50%;background:rgba(255,255,255,.7);transform:rotate(-32deg);filter:blur(1.2px);pointer-events:none}
        .ys-balloon::after{content:'';position:absolute;left:50%;bottom:-4.5%;width:10%;height:7%;transform:translateX(-50%);background:#b47b92;clip-path:polygon(50% 0,100% 100%,0 100%);pointer-events:none;z-index:-1}
        .ys-balloon>*{position:relative;z-index:1}
        .ys-balloon:hover,.ys-balloon:focus-visible{transform:translateY(-7px) scale(1.06);filter:brightness(1.06) saturate(1.08);outline:none}
        .ys-balloon:active{transform:translateY(-2px) scale(.97)}
        .ys-gold{background:radial-gradient(circle at 32% 26%,#fffaea 0%,#f9e4ad 36%,#e6bd6c 72%,#c18d3f 100%);box-shadow:inset -7px -10px 18px rgba(110,70,20,.30),inset 6px 6px 12px rgba(255,255,255,.5),0 14px 22px rgba(110,70,20,.32),0 26px 36px -14px rgba(110,70,20,.42)}
        .ys-gold::after{background:#c18d3f}
        .ys-hero{width:min(46vw,26dvh,230px)}
        .ys-small{width:min(36vw,15dvh,170px)}
        @media (min-width:640px){.ys-small{width:min(20vw,22dvh,170px)}}
        .ys-num{font-family:'Times New Roman',Times,Georgia,serif;font-weight:700}
        @keyframes ys-fade{from{opacity:0}to{opacity:1}}
        @keyframes ys-pop{0%{opacity:0;transform:translateY(36px) scale(.96)}100%{opacity:1;transform:translateY(0) scale(1)}}
        @keyframes ys-rise{0%{opacity:0;transform:translateY(18px)}100%{opacity:1;transform:translateY(0)}}
        .ys-overlay{animation:ys-fade .22s ease-out both}
        .ys-panel{animation:ys-pop .42s cubic-bezier(.16,1,.3,1) both;transform-origin:center top}
        .ys-content{animation:ys-rise .5s .1s cubic-bezier(.16,1,.3,1) both}
        @media (prefers-reduced-motion:reduce){.ys-in,.ys-overlay,.ys-panel,.ys-content{animation:none}}
      `}</style>

      <section style={{ backgroundImage: `url(${weekBackground})`, backgroundSize: 'auto', backgroundPosition: 'center top' }} className="flex h-full w-full flex-col overflow-hidden rounded-[30px] border border-white/80 bg-[#f7e4e8] px-5 pb-3 pt-3 text-[#4f343d] shadow-2xl sm:px-8">
        <div style={{ '--i': 0 } as React.CSSProperties} className="ys-in w-full shrink-0 border-b border-[#d9b9c0] pb-3 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[.2em] text-[#a8707e]">{isCurrent ? 'Your year so far' : 'Your year in review'}</p>
          <h1 style={{ margin: 0 }} className="ys-year mt-1 cursor-default select-none text-[clamp(2.4rem,8vw,3.4rem)]">{yearNumber}</h1>
        </div>

        {error && <p className="mt-4 rounded-xl bg-red-100 p-3 text-sm text-red-800">Could not load the summary: {error}</p>}
        {!summary && !error && <p className="py-14 text-center">Preparing your year story...</p>}

        {summary && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[3dvh] py-2">
            <div style={{ '--i': 1 } as React.CSSProperties} className="ys-in flex w-full max-w-[460px] flex-col items-center text-center">
              <div className="ys-balloon ys-gold ys-hero grid aspect-square place-items-center rounded-full p-4">
                <div className="flex flex-col items-center">
                  <img src={trophyImg} alt="" draggable={false} className="size-10 object-contain drop-shadow-[0_4px_4px_rgba(80,40,20,.3)] sm:size-12" />
                  {summary.habits.top ? (
                    <>
                      <b dir="auto" className="mt-1 line-clamp-2 break-words font-serif text-[13px] font-extrabold uppercase leading-tight text-[#4a2832] sm:text-[15px]">{summary.habits.top.name}</b>
                      <small className="mt-1 text-[10px] font-semibold text-[#6b3f4a] sm:text-[12px]">{plural(summary.habits.top.days, 'day', 'days')} · {plural(summary.habits.top.months, 'month', 'months')}</small>
                    </>
                  ) : <small className="mt-1 text-[11px] font-semibold text-[#6b3f4a]">No habit days yet</small>}
                </div>
              </div>
              <p className="mt-2 text-[11px] font-bold uppercase tracking-[.14em] text-[#8f5a6c]">Habit you kept the most</p>
            </div>

            <div className="flex w-full max-w-[760px] flex-wrap items-center justify-center gap-[2dvh] sm:gap-6">
              {balloons.map((item, index) => (
                <button key={item.key} type="button" onClick={() => setPanel(item.key)} aria-label={`${item.title}: ${item.sub}`} style={{ '--i': index + 2 } as React.CSSProperties} className="ys-balloon ys-small ys-in flex aspect-square cursor-pointer flex-col items-center justify-center rounded-full px-4 text-center">
                  <span className="text-[#a8667f] drop-shadow-[0_2px_2px_rgba(107,63,74,.25)]">{item.icon}</span>
                  <b className="mt-1 block font-serif text-[11px] font-extrabold uppercase leading-[1.1] text-[#4a2832] sm:text-[12px]">{item.title}</b>
                  <small dir="auto" className="mt-0.5 line-clamp-2 block break-words text-[10px] font-semibold leading-tight text-[#6b3f4a] sm:text-[11px]">{item.sub}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {summary && panel === 'habits' && (
        <DetailOverlay title="Habits" icon={<Repeat className="size-10 text-[#a8667f]" strokeWidth={1.8} />} onClose={closePanel}>
          {summary.habits.items.length === 0 ? <EmptyState text="No habit days were checked off this year." /> : (
            <ul className="grid gap-2">
              {summary.habits.items.map((habit) => (
                <li key={habit.name} className="flex items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-3">
                  <span dir="auto" className="min-w-0 break-words font-semibold text-[#6b3f4a]">{habit.name}</span>
                  <span className="shrink-0 text-xs font-semibold text-[#8f6c70]">{plural(habit.days, 'day', 'days')} · {plural(habit.months, 'month', 'months')}</span>
                </li>
              ))}
            </ul>
          )}
        </DetailOverlay>
      )}

      {summary && panel === 'goals' && (
        <DetailOverlay title="Goals" icon={<img src={trophyImg} alt="" draggable={false} className="size-full object-contain drop-shadow-[0_4px_4px_rgba(80,40,20,.3)]" />} onClose={closePanel}>
          {summary.goals.total === 0 ? <EmptyState text="No goals were planned this year." /> : (
            <>
              <p className="ys-num text-3xl text-[#744653]">{summary.goals.done}<span className="text-lg text-[#8f6c70]"> / {summary.goals.total} finished</span></p>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/80"><div className="h-full rounded-full bg-[#c93d68]" style={{ width: `${goalPercent}%` }} /></div>
              {summary.goals.done_titles.length > 0 && (
                <ul className="mt-4 grid gap-2">
                  {summary.goals.done_titles.map((title, index) => (
                    <li key={`${index}-${title}`} className="flex items-start gap-2 rounded-2xl bg-white/80 px-4 py-2.5 text-sm text-[#6b3f4a]">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#3f9650]" />
                      <span dir="auto" className="min-w-0 break-words">{title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </DetailOverlay>
      )}

      {summary && panel === 'categories' && (
        <DetailOverlay title="Where you worked the most" icon={<Sparkles className="size-10 text-[#a8667f]" strokeWidth={1.8} fill="#f3c3d2" />} onClose={closePanel}>
          {summary.top_categories.length === 0 ? <EmptyState text="No finished goals or tasks yet." /> : (
            <ul className="grid gap-3">
              {summary.top_categories.map((category) => (
                <li key={category.name} className="rounded-2xl bg-white/80 px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span dir="auto" className="min-w-0 break-words font-semibold text-[#6b3f4a]">{category.name}</span>
                    <span className="shrink-0 text-xs font-semibold text-[#8f6c70]">{category.items} done</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#f3d9df]"><div className="h-full rounded-full bg-[#e56f1f]" style={{ width: `${categoryMax ? Math.round((category.items / categoryMax) * 100) : 0}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </DetailOverlay>
      )}

      {summary && panel === 'memories' && (
        <DetailOverlay title="Sweet memories" icon={<img src={sparklesImg} alt="" draggable={false} className="size-full object-contain drop-shadow-[0_3px_3px_rgba(120,80,10,.35)]" />} onClose={closePanel}>
          {memoryTotal === 0 ? <EmptyState text="No sweet memories were saved this year." /> : (
            <div className="grid gap-4">
              {summary.memories.items.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-[#8f5a6c]">{plural(summary.memories.count, 'memory', 'memories')} saved</p>
                  <ul className="grid gap-2">
                    {summary.memories.items.map((memory, index) => (
                      <li key={`${memory.date}-${index}`} className="rounded-2xl bg-white/80 px-4 py-2.5">
                        <p className="text-xs font-semibold text-[#8f6c70]">{niceDate(memory.date)}</p>
                        {memory.title && <p dir="auto" className="break-words font-semibold text-[#6b3f4a]">{memory.title}</p>}
                        {memory.text && <p dir="auto" className="mt-0.5 whitespace-pre-line break-words text-sm text-[#7d6068]">{memory.text}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {summary.sweet_moments.items.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold text-[#8f5a6c]">{plural(summary.sweet_moments.count, 'sweet moment', 'sweet moments')} from your days</p>
                  <ul className="grid gap-2">
                    {summary.sweet_moments.items.map((moment, index) => (
                      <li key={`${moment.date}-${index}`} className="rounded-2xl bg-white/80 px-4 py-2.5">
                        <p className="text-xs font-semibold text-[#8f6c70]">{niceDate(moment.date)}</p>
                        <p dir="auto" className="mt-0.5 whitespace-pre-line break-words text-sm text-[#6b3f4a]">{moment.text}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </DetailOverlay>
      )}
    </main>
  );
}