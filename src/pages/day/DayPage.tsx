import { createPortal } from 'react-dom';
import { Canvas } from '@react-three/fiber';
import { Environment, Float, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, Heart, ImagePlus, Loader2, Menu, Pin, Plus, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { setJournalYear, useJournalYear } from '../../lib/journalYear';
import { canEditDate, VIEW_ONLY_MESSAGE } from '../../lib/journalEdit';
import BrainDumpCard from '../../components/BrainDumpCard';
import { MoneyTrackerCard } from '../../components/MoneyTrackerCard';
import { SharedSidebar } from '../../components/SharedSidebar';
import { AddButton } from '../../components/AddButton';
import { ContinueButton } from '../../components/ContinueButton';
import ScratchQuote from '../../components/ScratchQuote';
import paperBackground from './week-background.png';
import todoBackground from './day-todo-bg.png';
import modalBackground from './week-modal-bg.jpg';
import brainQuestion from './brain-question.png';
import brainWriteBg from './brain-write-bg.png';
import brainArrow from './brain-arrow.png';
import selfCareIcon from './self-care-cat.png'; // the new Glow & care picture
import dayJournalGirl from './day-journal-girl.png';
import ginghamTile from './gingham-tile.png'; // your gingham picture, cut to a seamless tile of 6 x 3 checks

type Priority = 'high' | 'medium' | 'low';
type Category = { id: string; name: string };
type Task = { id: string; title: string; done: boolean; category: string; priority: Priority; source: string; sortOrder: number };
type Care = { id: string; title: string; is_pinned: boolean; done: boolean; start_date: string };
type Note = { id: string; body: string; status: string };
type Entry = { moods: string[]; energy: number | null; priority_text: string; priority_done: boolean; win_text: string; heavy_text: string; sweet_text: string; gratitude_text: string };
type SweetPhoto = { id: string; storage_path: string; imageUrl: string };
const EMPTY: Entry = { moods: [], energy: null, priority_text: '', priority_done: false, win_text: '', heavy_text: '', sweet_text: '', gratitude_text: '' };
const MOODS = [{ name: 'Happy', icon: '😄' }, { name: 'Calm', icon: '😌' }, { name: 'Okay', icon: '🙂' }, { name: 'Tired', icon: '😴' }, { name: 'Heavy', icon: '😢' }];
const QUOTES = ["You've got this, girl!", "Be proud of how far you've come.", 'One step at a time. You can do it.', 'Today is a good day to try.', "Believe in yourself, you're amazing.", 'Your dreams are worth it.', "Keep going, you're doing great.", 'Be your own biggest fan.', 'Small steps, big dreams.', 'You are stronger than you think.', 'Shine in your own way.', 'Do it for the girl you want to be.', 'Good things take time. Keep going.', 'Make yourself proud today.'];
// shown on today's page when the streak is 0: about starting fresh
const RESTART_QUOTES = ['A new start looks good on you.', "Start today. That's enough.", "It's okay to begin again.", 'One small step is a great start.', "Fresh day, fresh start. You've got this!", 'You can always start again, girl.', 'Your story starts with today.'];
const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Streak: log activity only when the day being edited is the REAL today
async function markActive(targetDay: string) {
  const realToday = dateKey(new Date());
  if (targetDay !== realToday) return;
  await supabase.rpc('mark_active_today', { client_today: realToday });
}
const readDate = (v: string | null) => { const d = v ? new Date(`${v}T12:00:00`) : new Date(); return Number.isNaN(d.getTime()) ? new Date() : d };
// no date in the link (or a date from another year): today for the current year, otherwise 1 Jan of the chosen year
const readDateInYear = (v: string | null, year: number, currentYear: number) => { const anchor = year === currentYear ? new Date() : new Date(year, 0, 1, 12); if (!v) return anchor; const d = readDate(v); return d.getFullYear() === year ? d : anchor };
// same fonts as the week page: title font for the date, Chewy-style heading font (.wk-h) for every heading
// (same as the month title on the categories page: Chewy, #8a4660; headings use the bubble-name pink #c96f91)
const DAY_TITLE_FONT_NAME = 'Chewy';
const DAY_TITLE_COLOR = '#8a4660';
const DAY_HEADING_COLOR = '#ad4a72';
const DAY_HEADING_FONT_NAME = 'Chewy';
const DAY_TITLE_FONT = `'${DAY_TITLE_FONT_NAME}', 'Baloo Bhaijaan 2', 'Segoe Script', cursive`;
const DAY_HEADING_FONT = `'${DAY_HEADING_FONT_NAME}', 'Segoe Script', cursive`;
const fontUrl = (name: string) => `https://fonts.googleapis.com/css2?family=${name.trim().replace(/\s+/g, '+')}&display=swap`;
const DAY_TITLE_FONT_URL = fontUrl(DAY_TITLE_FONT_NAME);
const DAY_HEADING_FONT_URL = fontUrl(DAY_HEADING_FONT_NAME);
const zoomFor = (width: number) => Math.min(1.3, Math.max(1, 0.8 + width / 2000));
// Shows day-brain.png / .jpg / .jpeg / .webp from this folder when it exists.
const BRAIN_PICTURES = import.meta.glob('./day-brain.{png,jpg,jpeg,webp}', { eager: true, import: 'default' }) as Record<string, string>;
const brainPicture: string | undefined = Object.values(BRAIN_PICTURES)[0];
const PAPER = "relative rounded-[34px_28px_36px_28px] border border-white/70 bg-white/55 p-4 shadow-[0_10px_26px_rgba(91,39,52,.10)] sm:p-5";
const CARD_BG = { backgroundImage: `url(${todoBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' } as const;
const LABEL = "inline-block text-[10px] font-bold uppercase tracking-[.18em] text-[#7d3f55]";
const HAND = "wk-h";

/* ---------- small 3D drawings for "Before you close the day" ---------- */
type CuteKind = 'bow' | 'face' | 'heart' | 'cherry';
type Vec3 = [number, number, number];

const heartShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95);
  s.bezierCurveTo(-0.25, -0.7, -1.1, -0.15, -1.1, 0.4);
  s.bezierCurveTo(-1.1, 1.05, -0.28, 1.15, 0, 0.55);
  s.bezierCurveTo(0.28, 1.15, 1.1, 1.05, 1.1, 0.4);
  s.bezierCurveTo(1.1, -0.15, 0.25, -0.7, 0, -0.95);
  return s;
})();
// right half of the bow (the left one is its mirror)
const bowLoop = (() => {
  const s = new THREE.Shape();
  s.moveTo(0.08, 0.14);
  s.bezierCurveTo(0.45, 0.75, 1.35, 1.05, 1.45, 0.45);
  s.bezierCurveTo(1.52, 0.05, 1.45, -0.5, 0.95, -0.45);
  s.bezierCurveTo(0.6, -0.42, 0.3, -0.2, 0.08, -0.04);
  return s;
})();
const bowTail = (() => {
  const s = new THREE.Shape();
  s.moveTo(0.05, 0);
  s.bezierCurveTo(0.25, -0.35, 0.45, -0.7, 0.55, -1.15);
  s.lineTo(0.72, -0.93);
  s.lineTo(1.0, -1.02);
  s.bezierCurveTo(0.8, -0.6, 0.55, -0.25, 0.2, 0.05);
  return s;
})();
// soft rounded edges, so a flat shape looks puffy
const puffy = (depth: number, soft: number) => ({ depth, bevelEnabled: true, bevelThickness: soft, bevelSize: soft * 0.55, bevelSegments: 14, curveSegments: 40 });
const curve = (a: Vec3, b: Vec3, c: Vec3) => new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...c));
const CHERRY_STEMS = [curve([-0.5, -0.2, 0], [-0.35, 0.65, 0], [0.15, 1.05, 0]), curve([0.55, -0.35, 0], [0.55, 0.5, 0], [0.15, 1.05, 0])];
const BROWS = [curve([-0.62, 0.42, 0.84], [-0.45, 0.5, 0.9], [-0.22, 0.62, 0.82]), curve([0.62, 0.42, 0.84], [0.45, 0.5, 0.9], [0.22, 0.62, 0.82])];
const MOUTH = curve([-0.18, -0.55, 0.86], [0, -0.4, 0.95], [0.18, -0.55, 0.86]);

function Glossy({ color }: { color: string }) {
  return <meshPhysicalMaterial color={color} roughness={0.24} clearcoat={1} clearcoatRoughness={0.08} envMapIntensity={0.7} />;
}
function Ball({ at, size, color, stretch = [1, 1, 1], turn = 0 }: { at: Vec3; size: number; color: string; stretch?: Vec3; turn?: number }) {
  return <mesh position={at} scale={stretch} rotation={[0, 0, turn]}><sphereGeometry args={[size, 32, 32]} /><Glossy color={color} /></mesh>;
}
function Line({ path, size, color }: { path: THREE.Curve<THREE.Vector3>; size: number; color: string }) {
  return <mesh><tubeGeometry args={[path, 24, size, 10, false]} /><Glossy color={color} /></mesh>;
}

function CuteShape({ kind }: { kind: CuteKind }) {
  if (kind === 'heart') return <group>
    <mesh position={[-0.12, -0.08, -0.2]} rotation={[0, 0, 0.14]}><extrudeGeometry args={[heartShape, puffy(0.16, 0.34)]} /><Glossy color="#f2669a" /></mesh>
    <mesh position={[0.82, 0.72, 0.35]} rotation={[0, 0, -0.35]} scale={0.38}><extrudeGeometry args={[heartShape, puffy(0.16, 0.34)]} /><Glossy color="#ffa8c8" /></mesh>
    <Ball at={[-0.66, 0.34, 0.5]} size={0.13} color="#ffffff" stretch={[0.7, 1.4, 0.4]} turn={-0.65} />
  </group>;
  if (kind === 'bow') return <group position={[0, 0.1, 0]}>
    {[-1, 1].map(side => <group key={side} scale={[side, 1, 1]}>
      <mesh position={[0, 0, -0.3]}><extrudeGeometry args={[bowTail, puffy(0.06, 0.1)]} /><Glossy color="#e25a8c" /></mesh>
      <mesh position={[0.06, 0, -0.1]}><extrudeGeometry args={[bowLoop, puffy(0.12, 0.22)]} /><Glossy color="#f47fa9" /></mesh>
      <Ball at={[0.72, 0.03, 0.27]} size={0.34} color="#d9507f" stretch={[1.3, 0.28, 0.2]} turn={0.1} />
    </group>)}
    <Ball at={[0, 0.04, 0.2]} size={0.31} color="#e4638f" stretch={[0.9, 1.05, 0.85]} />
  </group>;
  if (kind === 'cherry') return <group>
    <Ball at={[-0.5, -0.55, 0]} size={0.52} color="#d4274f" />
    <Ball at={[0.55, -0.7, 0.1]} size={0.52} color="#c01d45" />
    <Ball at={[-0.66, -0.36, 0.45]} size={0.09} color="#ffdbe4" />
    <Ball at={[0.39, -0.51, 0.55]} size={0.09} color="#ffdbe4" />
    {CHERRY_STEMS.map((path, i) => <Line key={i} path={path} size={0.055} color="#6f8f45" />)}
    <Ball at={[0.55, 0.98, 0]} size={0.42} color="#86ad55" stretch={[1.15, 0.5, 0.18]} turn={-0.35} />
  </group>;
  return <group>
    <Ball at={[0, 0, 0]} size={1.05} color="#ffd36e" />
    {[-1, 1].map(side => <group key={side}>
      <Ball at={[side * 0.39, 0.06, 0.9]} size={0.27} color="#4a2530" stretch={[1, 1.12, 0.6]} />
      <Ball at={[side * 0.39 - 0.08, 0.17, 1.07]} size={0.085} color="#ffffff" />
      <Ball at={[side * 0.39 + 0.08, -0.07, 1.07]} size={0.045} color="#ffffff" />
      <Ball at={[side * 0.65, -0.34, 0.74]} size={0.17} color="#f79a9d" stretch={[1.2, 0.7, 0.45]} />
    </group>)}
    {BROWS.map((path, i) => <Line key={i} path={path} size={0.04} color="#8a4b32" />)}
    <Line path={MOUTH} size={0.045} color="#8a4b32" />
  </group>;
}

function CuteIcon3D({ kind }: { kind: CuteKind }) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <span aria-hidden="true" className="pointer-events-none ml-1 inline-block size-8 shrink-0 align-middle drop-shadow-[0_5px_5px_rgba(130,50,80,.28)]">
    <Canvas camera={{ position: [0, 0, 5.4], fov: 30 }} dpr={[1, 2]} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={0.55} />
      <directionalLight position={[-3, 4, 5]} intensity={1.4} color="#fff6ee" />
      {/* soft studio reflections drawn in code, they give the shine and depth */}
      <Environment resolution={64}>
        <mesh scale={30}><sphereGeometry args={[1, 16, 16]} /><meshBasicMaterial color="#e8c4d4" side={THREE.BackSide} /></mesh>
        <Lightformer form="circle" intensity={4} color="#ffffff" position={[-3, 3, 4]} scale={2.2} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={2} color="#ffd6ea" position={[4, 0, 2]} scale={[1, 4, 1]} target={[0, 0, 0]} />
      </Environment>
      <Float speed={still ? 0 : 2.2} rotationIntensity={still ? 0 : 0.5} floatIntensity={still ? 0 : 0.5} floatingRange={[-0.08, 0.08]}>
        <group scale={0.92}><CuteShape kind={kind} /></group>
      </Float>
    </Canvas>
  </span>;
}

export function DayPage() {
  const navigate = useNavigate(), [params] = useSearchParams(), { year, currentYear } = useJournalYear(), date = readDateInYear(params.get('date'), year, currentYear), day = dateKey(date), today = dateKey(new Date()), month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [tasks, setTasks] = useState<Task[]>([]), [categories, setCategories] = useState<Category[]>([]), [entry, setEntry] = useState<Entry>(EMPTY), [notes, setNotes] = useState<Note[]>([]), [care, setCare] = useState<Care[]>([]), [starting, setStarting] = useState(0), [spent, setSpent] = useState(0), [dragId, setDragId] = useState<string | null>(null);
  const [sweetPhotos, setSweetPhotos] = useState<SweetPhoto[]>([]), [sweetFile, setSweetFile] = useState<File | null>(null), [sweetPreview, setSweetPreview] = useState(''), [sweetUploading, setSweetUploading] = useState(false);
  const sweetInput = useRef<HTMLInputElement>(null); const blobRoot = useRef<HTMLDivElement>(null), quoteCard = useRef<HTMLElement>(null), todoCard = useRef<HTMLElement>(null);
  // read once when today's page opens, so the quote does not change while she is using the page
  const [streakIsZero, setStreakIsZero] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc('get_current_streak', { client_today: today }).then(({ data, error: streakError }) => {
      if (active && !streakError) setStreakIsZero(Number(data ?? 0) === 0);
    });
    return () => { active = false };
  }, [today]);
  const entryRef = useRef<Entry>(EMPTY);
  const entrySaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryDayRef = useRef(day);
  const loadSequenceRef = useRef(0);
  const loadedDaysRef = useRef(new Set<string>());
  const [taskOpen, setTaskOpen] = useState(false), [brainOpen, setBrainOpen] = useState(false), [convert, setConvert] = useState<Note | null>(null), [taskTitle, setTaskTitle] = useState(''), [taskCategory, setTaskCategory] = useState(''), [taskPriority] = useState<Priority>('medium'), [brainText, setBrainText] = useState(''), [careText, setCareText] = useState(''), [amount, setAmount] = useState(''), [expenseNote, setExpenseNote] = useState(''), [convertType, setConvertType] = useState<'note' | 'task' | 'goal' | 'date'>('note'), [convertDate, setConvertDate] = useState(day), [convertCategory, setConvertCategory] = useState('');
  const load = useCallback(async () => {
    const requestId = ++loadSequenceRef.current;
    const targetDay = day;
    setLoading(true); setError(''); const { data: { user } } = await supabase.auth.getUser(); if (!user) { setError('Please sign in again.'); setLoading(false); return }
    const { data: plan } = await supabase.from('monthly_plans').select('id').eq('user_id', user.id).eq('plan_month', month).maybeSingle();
    const { data: catRows } = plan ? await supabase.from('monthly_categories').select('id,name').eq('monthly_plan_id', plan.id).order('position') : { data: [] };
    const cats = (catRows ?? []) as Category[]; setCategories(cats); setTaskCategory(v => cats.some(c => c.id === v) ? v : (cats[0]?.id ?? '')); setConvertCategory(v => cats.some(c => c.id === v) ? v : (cats[0]?.id ?? ''));
    const [tr, er, nr, cr, ccr, mr, xr, photoResult] = await Promise.all([
      supabase.from('weekly_tasks').select('id,title,is_done,priority,source,sort_order,monthly_categories(name)').eq('user_id', user.id).eq('task_date', day).order('sort_order').order('created_at'),
      supabase.from('daily_entries').select('moods,energy,priority_text,priority_done,win_text,heavy_text,sweet_text,gratitude_text').eq('user_id', user.id).eq('entry_date', day).maybeSingle(),
      supabase.from('brain_dump_items').select('id,body,status').eq('user_id', user.id).eq('status', 'note').order('created_at'), // every thought still waiting, from any day
      supabase.from('self_care_items').select('id,title,is_pinned,start_date').eq('user_id', user.id).eq('active', true).or(`and(is_pinned.eq.true,start_date.gte.${day.slice(0, 4)}-01-01,start_date.lte.${day.slice(0, 4)}-12-31),start_date.eq.${day}`).order('is_pinned', { ascending: false }).order('created_at'),
      supabase.from('self_care_checks').select('item_id,is_done').eq('user_id', user.id).eq('check_date', day),
      supabase.from('monthly_money_plans').select('starting_amount').eq('user_id', user.id).eq('plan_month', month).maybeSingle(),
      supabase.from('daily_expenses').select('amount').eq('user_id', user.id).gte('expense_date', month).lte('expense_date', day),
      supabase.from('moments').select('id,storage_path').eq('user_id', user.id).eq('moment_date', day).order('created_at', { ascending: false })
    ]);
    if (requestId !== loadSequenceRef.current || targetDay !== day) return;
    const failed = [tr, er, nr, cr, mr, xr].find((r: any) => r.error)?.error as any; if (failed) setError(failed.message);
    setTasks((tr.data ?? []).map((t: any) => ({ id: t.id, title: t.title, done: t.is_done, priority: t.priority ?? 'medium', source: t.source ?? 'week', sortOrder: t.sort_order ?? 0, category: (Array.isArray(t.monthly_categories) ? t.monthly_categories[0]?.name : t.monthly_categories?.name) ?? 'Uncategorized' })));
    const loadedEntry = er.data ?? EMPTY; if (er.error) loadedDaysRef.current.delete(day); else loadedDaysRef.current.add(day); entryRef.current = loadedEntry; entryDayRef.current = day; setEntry(loadedEntry); setNotes(nr.data ?? []);
    const checks = new Map((ccr.data ?? []).map((x: any) => [x.item_id, x.is_done])); setCare((cr.data ?? []).map((c: any) => ({ ...c, done: checks.get(c.id) === true })));
    setStarting(Number(mr.data?.starting_amount ?? 0)); setSpent((xr.data ?? []).reduce((n: number, e: any) => n + Number(e.amount), 0)); const photoRows = photoResult.data ?? []; const signedPhotos = await Promise.all(photoRows.map(async (photo: any) => { const { data: signed } = await supabase.storage.from('moments').createSignedUrl(photo.storage_path, 3600); return { ...photo, imageUrl: signed?.signedUrl ?? '' }; })); setSweetPhotos(signedPhotos); setLoading(false);
  }, [day, month]);
  useEffect(() => {
    entryRef.current = EMPTY;
    entryDayRef.current = day;
    setEntry(EMPTY);
    setSweetFile(null);
    setSweetPreview('');
    setSweetPhotos([]);
    if (sweetInput.current) sweetInput.current.value = '';
    void load();
  }, [load, day]);
  const quoteList = day === today && streakIsZero ? RESTART_QUOTES : QUOTES, quote = quoteList[day.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % quoteList.length], left = Math.max(starting - spent, 0), money = starting ? Math.min(100, Math.round(spent / starting * 100)) : 0;
  // browsing stops at the edges of the chosen year
  const canPrev = day > `${year}-01-01`, canNext = day < `${year}-12-31`;
  // a past year is view only (except December during 1-7 January)
  const canEditDay = canEditDate(day);
  const viewOnly = () => setError(VIEW_ONLY_MESSAGE);
  const move = (n: number) => { const d = new Date(date); d.setDate(d.getDate() + n); if (d.getFullYear() !== year) return; navigate(`/day?date=${dateKey(d)}`) };
  async function persistEntry(snapshot: Entry, targetDay: string) {
    if (!canEditDate(targetDay)) return;
    if (!loadedDaysRef.current.has(targetDay)) { setError('This day did not load, so your changes were not saved. Please reload the page.'); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error: entryError } = await supabase.from('daily_entries').upsert(
      { user_id: user.id, entry_date: targetDay, ...snapshot, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,entry_date' },
    );
    if (entryError) { setError(entryError.message); return; }
    const hasContent = snapshot.moods.length > 0 || snapshot.energy !== null || snapshot.priority_done
      || [snapshot.priority_text, snapshot.win_text, snapshot.heavy_text, snapshot.sweet_text, snapshot.gratitude_text].some(t => t.trim());
    if (hasContent) void markActive(targetDay);
    const { error: captionError } = await supabase.from('moments')
      .update({ caption: snapshot.sweet_text.trim() || null })
      .eq('user_id', user.id)
      .eq('moment_date', targetDay);
    if (captionError) setError(captionError.message);
  }
  function updateEntryField<K extends keyof Entry>(key: K, value: Entry[K]) {
    if (!canEditDay) { viewOnly(); return; }
    const targetDay = day;
    const next = { ...entryRef.current, [key]: value } as Entry;
    entryRef.current = next;
    entryDayRef.current = targetDay;
    setEntry(next);
    if (entrySaveTimer.current) clearTimeout(entrySaveTimer.current);
    entrySaveTimer.current = setTimeout(() => {
      entrySaveTimer.current = null;
      void persistEntry(next, targetDay);
    }, 450);
  }
  function flushEntrySave() {
    if (entrySaveTimer.current) clearTimeout(entrySaveTimer.current);
    entrySaveTimer.current = null;
    void persistEntry(entryRef.current, entryDayRef.current);
  }
  async function saveEntry(patch: Partial<Entry>) {
    if (!canEditDay) { viewOnly(); return; }
    const next = { ...entryRef.current, ...patch };
    entryRef.current = next;
    entryDayRef.current = day;
    setEntry(next);
    await persistEntry(next, day);
  }
  async function addTask() { if (!canEditDay) { viewOnly(); return } if (!taskTitle.trim() || !taskCategory) return; const title = taskTitle.trim(), category = categories.find(c => c.id === taskCategory)?.name ?? 'Uncategorized'; const { data: id, error: e } = await supabase.rpc('create_day_task', { target_date: day, target_title: title, target_category: taskCategory, target_priority: 'medium' }); if (e) { setError(e.message); return } setTasks(v => [...v, { id: String(id), title, done: false, category, priority: 'medium', source: 'day', sortOrder: tasks.length }]); setTaskTitle(''); setTaskOpen(false); void markActive(day) }
  async function toggleTask(t: Task) { if (!canEditDay) { viewOnly(); return } const next = !t.done; setTasks(v => v.map(x => x.id === t.id ? { ...x, done: next } : x)); const { error: e } = await supabase.rpc('toggle_weekly_task', { target_task: t.id, target_done: next }); if (!e && next) void markActive(day); if (e) { setTasks(v => v.map(x => x.id === t.id ? { ...x, done: t.done } : x)); setError(e.message) } }
  async function addBrain() { if (!canEditDay) { viewOnly(); return } const lines = brainText.split(/\n+/).map(line => line.trim()).filter(Boolean); if (!lines.length) return; const { data: { user } } = await supabase.auth.getUser(); if (!user) return; const rows = lines.map(body => ({ user_id: user.id, entry_date: day, body, status: 'note' })); const { data, error: e } = await supabase.from('brain_dump_items').insert(rows).select('id,body,status'); if (e) { setError(e.message); return } void markActive(day); setNotes(v => [...v, ...(data ?? [])]); setBrainText('') }
  async function organize() { if (!canEditDay) { viewOnly(); return } if (!convert) return; const item = convert; const { data: id, error: e } = await supabase.rpc('convert_brain_dump', { target_item: item.id, target_type: convertType, target_date: convertDate, target_category: ['task', 'goal'].includes(convertType) ? convertCategory : null, target_priority: taskPriority }); if (e) { setError(e.message); return } setNotes(v => v.map(n => n.id === item.id ? { ...n, status: convertType } : n)); if (convertType === 'task' && convertDate === day) setTasks(v => [...v, { id: String(id), title: item.body, done: false, category: categories.find(c => c.id === convertCategory)?.name ?? 'Uncategorized', priority: taskPriority, source: 'brain_dump', sortOrder: tasks.length }]); setConvert(null) }
  const careInput = useRef<HTMLInputElement>(null), careRows = useRef(new Map<string, HTMLElement>()), ghostRef = useRef<HTMLDivElement>(null);
  const [flying, setFlying] = useState<{ text: string; rect: { left: number; top: number; width: number; height: number }; id: string } | null>(null), [landed, setLanded] = useState<string | null>(null);
  // the new care item flies from the input into the list and settles there
  useLayoutEffect(() => {
    if (!flying) return;
    const ghost = ghostRef.current, row = careRows.current.get(flying.id);
    if (!ghost || !row) { setFlying(null); return }
    row.scrollIntoView({ block: 'nearest' });
    const to = row.getBoundingClientRect(), from = flying.rect;
    const dx = to.left - from.left, dy = to.top - from.top, lift = Math.min(90, 30 + Math.abs(dy) * 0.25);
    const anim = ghost.animate([
      { transform: 'translate(0px,0px) rotate(0deg) scale(1)', width: `${from.width}px`, height: `${from.height}px`, opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.45}px,${dy * 0.45 - lift}px) rotate(-5deg) scale(1.07)`, width: `${(from.width + to.width) / 2}px`, height: `${(from.height + to.height) / 2}px`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px) rotate(0deg) scale(1)`, width: `${to.width}px`, height: `${to.height}px`, opacity: 1, offset: 1 },
    ], { duration: 720, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
    let off = 0;
    anim.onfinish = () => { setLanded(flying.id); setFlying(null); off = window.setTimeout(() => setLanded(null), 1000) };
    return () => { anim.cancel(); window.clearTimeout(off) };
  }, [flying]);
  async function addCare() { if (!canEditDay) { viewOnly(); return } if (!careText.trim() || flying) return; const title = careText.trim(); const box = careInput.current?.getBoundingClientRect(); const { data: { user } } = await supabase.auth.getUser(); if (!user) return; const { data, error: e } = await supabase.from('self_care_items').insert({ user_id: user.id, title, start_date: day }).select('id,title,is_pinned,start_date').single(); if (e) { setError(e.message); return } void markActive(day); if (box && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setFlying({ text: title, rect: { left: box.left, top: box.top, width: box.width, height: box.height }, id: data.id }); setCare(v => [...v, { ...data, done: false }]); setCareText('') }
  async function toggleCare(c: Care) { if (!canEditDay) { viewOnly(); return } const next = !c.done; setCare(v => v.map(x => x.id === c.id ? { ...x, done: next } : x)); const { error: e } = await supabase.rpc('toggle_self_care', { target_item: c.id, target_date: day, target_done: next }); if (!e && next) void markActive(day); if (e) { setCare(v => v.map(x => x.id === c.id ? { ...x, done: c.done } : x)); setError(e.message) } }
  async function pinCare(c: Care) { if (!canEditDay) { viewOnly(); return } const next = !c.is_pinned; setCare(v => v.map(x => x.id === c.id ? { ...x, is_pinned: next } : x)); const { error: e } = await supabase.from('self_care_items').update({ is_pinned: next }).eq('id', c.id); if (e) { setCare(v => v.map(x => x.id === c.id ? { ...x, is_pinned: c.is_pinned } : x)); setError(e.message) } }
  const rowRefs = useRef(new Map<string, HTMLDivElement>()), tasksRef = useRef<Task[]>([]), listRef = useRef<HTMLDivElement>(null);
  // while dragging, scroll the list if it has its own scrollbar (phones), otherwise the page
  const dragScroller = () => { const list = listRef.current; return list && list.scrollHeight > list.clientHeight + 1 && getComputedStyle(list).overflowY === 'auto' ? list : scrollRef.current };
  tasksRef.current = tasks;
  // mouse: press the row and drag. touch: press and hold a moment, then drag (so normal swipes still scroll).
  const drag = useRef({ grabY: 0, y: 0, from: -1, to: -1, scroller: null as HTMLDivElement | null, startScroll: 0, gap: 8, z: 1, rects: [] as DOMRect[] }), press = useRef<{ id: string; x: number; y: number; timer: number } | null>(null);
  function beginDrag(el: HTMLElement, pointerId: number, id: string, clientY: number) {
    const list = tasksRef.current, rects = list.map(t => rowRefs.current.get(t.id)?.getBoundingClientRect() ?? new DOMRect()), from = list.findIndex(t => t.id === id);
    if (from < 0) return;
    const rect = rects[from];
    drag.current = { grabY: clientY - rect.top, y: clientY, from, to: from, scroller: dragScroller(), startScroll: dragScroller()?.scrollTop ?? 0, gap: rects.length > 1 ? Math.abs(rects[1].top - rects[0].bottom) : 8, z: el.offsetHeight ? rect.height / el.offsetHeight : 1, rects };
    el.style.transition = 'none';
    try { el.setPointerCapture(pointerId) } catch { /* pointer already gone */ }
    setDragId(id); navigator.vibrate?.(12);
  }
  function clearPress() { if (press.current) window.clearTimeout(press.current.timer); press.current = null }
  function rowDown(e: ReactPointerEvent<HTMLDivElement>, id: string) {
    if (!canEditDay) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const el = e.currentTarget, pointerId = e.pointerId;
    clearPress();
    if (e.pointerType === 'mouse') { if (e.button !== 0) return; press.current = { id, x: e.clientX, y: e.clientY, timer: 0 } }
    else press.current = { id, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => { press.current = null; beginDrag(el, pointerId, id, e.clientY) }, 220) };
  }
  function rowMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragId) { moveDrag(e); return }
    const pr = press.current; if (!pr) return;
    const dist = Math.hypot(e.clientX - pr.x, e.clientY - pr.y);
    if (e.pointerType === 'mouse') { if (dist > 4) { clearPress(); beginDrag(e.currentTarget, e.pointerId, pr.id, e.clientY) } }
    else if (dist > 8) clearPress();
  }
  function rowEnd() { clearPress(); void endDrag() }
  useEffect(() => {
    if (!dragId) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    document.addEventListener('touchmove', stop, { passive: false });
    return () => document.removeEventListener('touchmove', stop);
  }, [dragId]);
  // dragging only moves rows visually (transforms); the list state is updated once, when you let go
  function moveDrag(e: ReactPointerEvent) { if (!dragId) return; drag.current.y = e.clientY; updateDrag() }
  function updateDrag() {
    const d = drag.current; if (!dragId || !d.rects.length) return;
    const el = rowRefs.current.get(dragId); if (!el) return;
    const delta = (d.scroller?.scrollTop ?? 0) - d.startScroll; // how far the list or page scrolled since the drag began
    const me = d.rects[d.from]; let desired = d.y - d.grabY;
    // inside the scrolling list the row stays within it, so it can't stretch the scroll area endlessly
    if (d.scroller && d.scroller === listRef.current) { const box = d.scroller.getBoundingClientRect(); desired = Math.min(box.bottom - me.height, Math.max(box.top, desired)) }
    el.style.transform = `translateY(${(desired - me.top + delta) / d.z}px)`;
    const centre = desired + me.height / 2; let to = 0;
    d.rects.forEach((r, i) => { if (i !== d.from && centre > r.top - delta + r.height / 2) to++ });
    d.to = to;
    const shift = (me.height + d.gap) / d.z;
    tasksRef.current.forEach((t, i) => {
      if (i === d.from) return;
      const node = rowRefs.current.get(t.id); if (!node) return;
      node.style.transform = d.from < to && i > d.from && i <= to ? `translateY(${-shift}px)` : to < d.from && i >= to && i < d.from ? `translateY(${shift}px)` : '';
    });
  }
  const updateRef = useRef(updateDrag); updateRef.current = updateDrag;
  // near the top / bottom edge of the page the list scrolls by itself while dragging
  useEffect(() => {
    if (!dragId) return;
    let raf = 0;
    const tick = () => {
      const sc = drag.current.scroller;
      if (sc) {
        const r = sc.getBoundingClientRect(), y = drag.current.y, edge = Math.min(80, r.height * 0.22);
        const speed = y < r.top + edge ? -Math.min(16, (r.top + edge - y) / 5) : y > r.bottom - edge ? Math.min(16, (y - (r.bottom - edge)) / 5) : 0;
        if (speed) { const before = sc.scrollTop; sc.scrollTop += speed; if (sc.scrollTop !== before) updateRef.current() }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragId]);
  async function endDrag() {
    if (!dragId) return; const d = drag.current, before = tasksRef.current;
    rowRefs.current.forEach(node => { node.style.transition = 'none'; node.style.transform = ''; requestAnimationFrame(() => { node.style.transition = '' }) });
    setDragId(null);
    if (d.to === d.from || d.from < 0) return;
    const next = [...before]; const [m] = next.splice(d.from, 1); next.splice(d.to, 0, m);
    const final = next.map((t, i) => ({ ...t, sortOrder: i })); setTasks(final);
    const { error: e } = await supabase.rpc('reorder_day_tasks', { target_date: day, task_ids: final.map(t => t.id) });
    if (e) { setTasks(before); setError(e.message) }
  }
  async function addExpense() { if (!canEditDay) { viewOnly(); return } const value = Number(amount), note = expenseNote.trim(); if (!(value > 0)) return; const { data: { user } } = await supabase.auth.getUser(); if (!user) return; setSpent(v => v + value); setAmount(''); setExpenseNote(''); const { error: e } = await supabase.from('daily_expenses').insert({ user_id: user.id, expense_date: day, amount: value, note: note || null }); if (!e) void markActive(day); if (e) { setSpent(v => Math.max(0, v - value)); setError(e.message) } }
  function chooseSweetPhoto(e: ChangeEvent<HTMLInputElement>) { const file = e.target.files?.[0]; if (!file) return; if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) return setError('Choose an image up to 8 MB.'); setSweetFile(file); setSweetPreview(URL.createObjectURL(file)); }
  async function saveSweetPhoto() {
    if (!canEditDay) { viewOnly(); return; }
    if (!sweetFile || sweetUploading) return;
    const targetDay = day;
    const fileToSave = sweetFile;
    const captionToSave = entryRef.current.sweet_text.trim() || null;
    setSweetUploading(true);
    setError('');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSweetUploading(false); return; }
    const ext = fileToSave.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${user.id}/${targetDay}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from('moments').upload(path, fileToSave, { contentType: fileToSave.type, upsert: false });
    if (up.error) { setError(up.error.message); setSweetUploading(false); return; }
    const { data: savedMoment, error: rowError } = await supabase.from('moments')
      .insert({ user_id: user.id, moment_date: targetDay, caption: captionToSave, storage_path: path })
      .select('id,moment_date,caption,storage_path')
      .single();
    if (rowError || !savedMoment) {
      await supabase.storage.from('moments').remove([path]);
      setError(rowError?.message || 'The memory could not be saved.');
      setSweetUploading(false);
      return;
    }
    const { data: signed } = await supabase.storage.from('moments').createSignedUrl(path, 3600);
    void markActive(targetDay);
    if (day === targetDay) {
      setSweetPhotos(current => [{ ...savedMoment, imageUrl: signed?.signedUrl ?? sweetPreview }, ...current]);
    }
    setSweetFile(null);
    setSweetPreview('');
    if (sweetInput.current) sweetInput.current.value = '';
    setSweetUploading(false);
  }
  async function removeSweetPhoto(photo: SweetPhoto) { if (!canEditDay) { viewOnly(); return } await supabase.from('moments').delete().eq('id', photo.id); await supabase.storage.from('moments').remove([photo.storage_path]); setSweetPhotos(current => current.filter(item => item.id !== photo.id)); }
  const [sidebarOpen, setSidebarOpen] = useState(false), [sidebarInset, setSidebarInset] = useState(0), [zoom, setZoom] = useState(1);
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => { const query = window.matchMedia('(min-width: 1024px)'); const update = () => setIsDesktop(query.matches); update(); query.addEventListener('change', update); return () => query.removeEventListener('change', update) }, []);
  const swipeStartX = useRef<number | null>(null), titleGroupRef = useRef<HTMLDivElement>(null), titleRef = useRef<HTMLHeadingElement>(null), scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = scrollRef.current; if (!el) return; const update = () => setZoom(window.innerWidth >= 640 ? 1 : zoomFor(el.clientWidth)); update(); const o = new ResizeObserver(update); o.observe(el); return () => o.disconnect() }, []);
  useEffect(() => { const id = 'day-title-font'; const href = DAY_TITLE_FONT_URL; let link = document.getElementById(id) as HTMLLinkElement | null; if (!link) { link = document.createElement('link'); link.id = id; link.rel = 'stylesheet'; document.head.appendChild(link) } if (link.href !== href) link.href = href }, []);
  useEffect(() => { const id = 'day-todo-font'; if (document.getElementById(id)) return; const link = document.createElement('link'); link.id = id; link.rel = 'stylesheet'; link.href = 'https://fonts.googleapis.com/css2?family=Nunito:ital,wght@0,700;1,800&display=swap'; document.head.appendChild(link) }, []);
  useEffect(() => {
    const update = () => { if (window.innerWidth >= 1024) { const rect = (document.querySelector('.vision-sidebar') as HTMLElement | null)?.getBoundingClientRect(); setSidebarInset(rect && rect.width > 0 && rect.left <= 1 ? Math.round(rect.right) : 268) } else setSidebarInset(0) };
    update(); const frame = requestAnimationFrame(update); window.addEventListener('resize', update); window.addEventListener('orientationchange', update);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', update); window.removeEventListener('orientationchange', update) };
  }, []);
  // the title size comes from the .month-title-text CSS (same as the month page), so no auto-fit is needed
  // phones/tablets: the first screen is exactly the to-do list + quote bubble + moods; the cards below start under the fold
  useEffect(() => {
    const sc = scrollRef.current, root = blobRoot.current; if (!sc || !root) return;
    const fit = () => {
      if (window.innerWidth >= 1024) { root.style.minHeight = ''; sc.style.removeProperty('--day-vh'); return; }
      const z = zoom || 1;
      const top = root.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
      sc.style.setProperty('--day-vh', `${sc.clientHeight / z}px`);
      root.style.minHeight = `${Math.max(360, (sc.clientHeight - top - 14) / z)}px`;
    };
    fit();
    const o = new ResizeObserver(fit); o.observe(sc);
    window.addEventListener('resize', fit);
    return () => { o.disconnect(); window.removeEventListener('resize', fit); };
  }, [loading, zoom, day]);
  const dateLabel = <>{date.toLocaleDateString('en', { weekday: 'short' })}, {date.toLocaleDateString('en', { month: 'short' })} {date.getDate()}</>;
  const brainCard = <div className="day-brain min-w-0">{brainPicture && <figure className="day-brain-figure"><img src={brainPicture} alt="" draggable={false} className="day-brain-pic" /><figcaption className={`${HAND} day-brain-caption`}>Overthinking??</figcaption></figure>}<BrainDumpCard open={brainOpen} setOpen={setBrainOpen} text={brainText} setText={setBrainText} notes={notes} onFinish={addBrain} onChanged={load} day={day} paperClass={PAPER} labelClass={LABEL} handClass={HAND} modalBg={modalBackground} questionImg={brainQuestion} writeBg={brainWriteBg} arrowImg={brainArrow} cardStyle={{ backgroundImage: `url(${todoBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' }} /></div>;
  const careCard = <section className={`day-care ${PAPER} min-w-0 text-center`} style={CARD_BG}><div className="flex items-center justify-between gap-2"><h2 className={`${HAND} text-left text-2xl`}>Glow &amp; care</h2><img src={selfCareIcon} alt="" aria-hidden="true" draggable={false} className="h-16 w-auto shrink-0 select-none object-contain drop-shadow-[0_4px_6px_rgba(120,50,70,.18)] sm:h-20" /></div><div className="day-care-list mt-2 space-y-1.5 text-left">{care.map(c => <div key={c.id} ref={el => { if (el) careRows.current.set(c.id, el); else careRows.current.delete(c.id) }} style={flying?.id === c.id ? { opacity: 0 } : undefined} className={`flex min-h-11 items-center gap-2 rounded-2xl border border-white/90 px-2 backdrop-blur-sm ${landed === c.id ? 'care-land' : ''} ${c.is_pinned ? 'bg-[#ffd9e6]/80' : 'bg-white/60'}`}><button onClick={() => void toggleCare(c)} className="grid size-9 place-items-center"><Heart className={`size-6 ${c.done ? 'fill-red-500 text-red-500' : 'text-[#bd6972]'}`} /></button><span className={`flex-1 ${c.done ? 'line-through opacity-55' : ''}`}>{c.title}</span><button onClick={() => void pinCare(c)} className="flex min-h-10 items-center gap-1 rounded-full px-2 text-[10px] font-semibold text-[#b9929f]" title={c.is_pinned ? 'Unpin from future days' : 'Repeat on future days'}><Pin className={`size-4 ${c.is_pinned ? 'fill-[#e4b5c5] text-[#d39aae]' : 'text-[#c9a4b0]'}`} /><span className="hidden sm:inline">{c.is_pinned ? 'Daily' : 'Pin'}</span></button></div>)}</div><div className="mt-2 flex gap-2"><div className="relative min-w-0 flex-1"><Heart className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#7d5662]" /><input ref={careInput} value={careText} onChange={e => setCareText(e.target.value)} onKeyDown={e => e.key === 'Enter' && void addCare()} placeholder="Add gentle care" className="h-12 w-full rounded-full border border-[#e8b4c3] bg-white/70 pl-11 pr-4 text-base text-[#5b3a46] shadow-none outline-none transition placeholder:text-[#9d8d93] focus:border-[#d9779b] focus:bg-white/90" /></div><button onClick={() => void addCare()} aria-label="Add" className="grid size-12 shrink-0 place-items-center rounded-full border border-[#e8b4c3] bg-white/70 text-[#7d5662] transition hover:bg-white"><Plus className="size-4" /></button></div></section>;
  return <main className="month-shell relative grid h-dvh w-full max-w-full max-h-dvh min-h-0 grid-rows-[minmax(0,1fr)] gap-[6px] overflow-hidden px-4 py-2 text-[#38212a] sm:px-6 lg:pb-[80px]" style={{ ['--wk-heading-font' as string]: DAY_HEADING_FONT, ...(sidebarInset ? { paddingLeft: sidebarInset + 32 } : {}), fontFamily: "'Roboto', system-ui, sans-serif", backgroundColor: '#f8e8eb', backgroundImage: `linear-gradient(rgba(150,72,100,.09), rgba(150,72,100,.09)), url(${paperBackground})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundAttachment: 'fixed' }}>
    <style>{`
      @import url('${DAY_TITLE_FONT_URL}');
      @import url('${DAY_HEADING_FONT_URL}');
      html,body,#root{overflow-x:hidden!important;max-width:100%}
      @keyframes dayPageTurn { 0% { opacity: 0; transform: perspective(1100px) rotateY(-13deg) translateX(44px) scale(.97); filter: blur(3px); } 58% { opacity: 1; transform: perspective(1100px) rotateY(2deg) translateX(-4px) scale(1.005); filter: blur(0); } 100% { opacity: 1; transform: none; filter: none; } }
      .month-shell{isolation:isolate}
      .day-mood{perspective:240px;transition:transform .2s}.day-mood:hover{transform:translateY(-2px)}.day-emoji{transform-style:preserve-3d;filter:drop-shadow(0 4px 3px rgba(110,45,65,.35));animation:dayBob 3.2s ease-in-out infinite}.day-mood:hover .day-emoji{animation-duration:1.3s;scale:1.18}.day-emoji.on{scale:1.28;animation:dayPop .7s cubic-bezier(.2,.9,.3,1.4),dayBob 1.8s ease-in-out .7s infinite}.day-energy{perspective:200px}.day-bolt{display:block;font-size:17px;line-height:1;transition:filter .25s,opacity .25s;filter:grayscale(1);opacity:.3}.day-bolt.on{filter:drop-shadow(0 0 4px rgba(255,185,50,.85));opacity:1;animation:dayBob 2.6s ease-in-out infinite}.day-bolt.pop{scale:1.2;animation:dayPop .7s cubic-bezier(.2,.9,.3,1.4),dayBob 1.8s ease-in-out .7s infinite}@keyframes dayBob{0%,100%{transform:translateY(0) rotateY(-22deg) rotateX(8deg)}50%{transform:translateY(-3px) rotateY(22deg) rotateX(-8deg)}}@keyframes dayPop{0%{transform:scale(.6) rotateY(0)}60%{transform:scale(1.35) rotateY(360deg)}100%{transform:scale(1) rotateY(360deg)}}@media (prefers-reduced-motion:reduce){.day-emoji,.day-bolt{animation:none!important}}
      /* short desktop screens: keep the five moods visible without scrolling */
      @media (min-width:640px) and (max-width:1023px) and (max-height:760px){.month-shell .day-mood-title{font-size:1rem;margin:0;white-space:nowrap}.month-shell .day-mood-list{margin-top:4px;gap:4px}.month-shell .day-mood{flex-direction:row;justify-content:flex-start;gap:6px;width:96px;height:30px;padding:0 8px;border-radius:99px}.month-shell .day-emoji{margin:0;font-size:18px;line-height:22px}.month-shell .day-mood span:last-child{margin:0}}
      @media (min-width:1024px){.month-shell .wk-scroll{padding-top:12px}}
      /* tall desktop screens: same phone design, with bigger text, rows and moods */
      /* keep the task rows inside the pink shape, whose bottom corners curve inwards */
      @media (min-width:640px){.month-shell .day-todo{padding-bottom:112px}.month-shell .day-task-list{margin-left:16px;margin-right:16px;padding-left:8px;padding-right:8px}}
      .month-shell .sq-paper{width:101%;margin:35% 0 0 0;aspect-ratio:1/1.2;border-radius:50%}.month-shell .sq-text{font-size:clamp(.75rem,12.5cqw,2.3rem)}
      .month-shell .day-todo-title{color:#a43f72}
      .planner-frame{position:relative;width:100%;height:100%;min-height:0;border-radius:32px;border:1px solid rgba(255,255,255,.7);background:rgba(255,255,255,.2);overflow:hidden}
            .vision-header{gap:8px}
      @media (max-width:639px){.month-shell{padding:6px 8px}.vision-header{padding:2px 4px}}
      .month-title-group{height:44px;position:relative;left:-21px}
      .month-title-group > button{align-self:center}
      .month-title-text{font-size:calc(1.25rem - 5px);line-height:1;top:.3em}
      @media (min-width:640px){.month-title-text{font-size:calc(1.6rem - 5px)}}
      .wk-scroll{scrollbar-width:thin;scrollbar-color:rgba(116,70,83,.35) transparent;overflow-x:hidden;max-width:100%}.wk-scroll :is(p,h1,h2,h3,h4,li,label,span){overflow-wrap:anywhere}
      .wk-scroll::-webkit-scrollbar{width:6px}.wk-scroll::-webkit-scrollbar-thumb{background:rgba(116,70,83,.3);border-radius:99px}
      @media (max-width:639px){.wk-scroll{scrollbar-width:none}.wk-scroll::-webkit-scrollbar{display:none}}
      .wk-h{display:inline-block;font-family:var(--wk-heading-font);font-weight:400;letter-spacing:.04em;line-height:1.2;margin:0;padding:0 .08em .06em;color:${DAY_HEADING_COLOR}}
      @keyframes careLand { 0% { transform: scale(.94); box-shadow: 0 0 0 0 rgba(217,119,155,.55); } 45% { transform: scale(1.04); box-shadow: 0 0 0 10px rgba(217,119,155,0); } 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(217,119,155,0); } }
      @keyframes careHeart { 0% { transform: scale(1); } 40% { transform: scale(1.5) rotate(-12deg); } 100% { transform: scale(1); } }
      .care-land{animation:careLand .7s cubic-bezier(.34,1.4,.64,1)}.care-land svg{animation:careHeart .7s cubic-bezier(.34,1.4,.64,1)}
      @media (prefers-reduced-motion: reduce) { .care-land, .care-land svg { animation: none!important; } }
      @keyframes dayPop { 0% { transform: scale(.7); } 60% { transform: scale(1.25); } 100% { transform: scale(1); } }
      .day-pop{animation:dayPop .28s ease-out}
      .wk-pill{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(231,144,174,.6);background:linear-gradient(90deg,#fffafa,#fce8ef,#fffafa);color:#8f4f69;font-size:12px;font-weight:600;box-shadow:0 6px 16px rgba(201,111,145,.18);transition:transform .2s,box-shadow .2s;cursor:pointer}
      .wk-pill:hover{transform:translateY(-1px);box-shadow:0 10px 22px rgba(214,120,155,.3)}
      .wk-modal input:focus,.wk-modal select:focus{outline:2px solid rgba(185,129,141,.55);outline-offset:1px}
      @keyframes wkRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
      .wk-rise{animation:wkRise .65s cubic-bezier(.22,.8,.25,1) both}
      @media(prefers-reduced-motion:reduce){.month-page-turn,.wk-rise{animation:none!important}}
      /* the five moods share whatever height is left under the quote bubble */
      @media (max-width:1023px){.month-shell .day-mood-col{align-self:stretch;display:flex;flex-direction:column;min-height:0;padding-bottom:6px}.month-shell .day-mood-card{flex:1;display:flex;flex-direction:column;min-height:0}.month-shell .day-mood-list{flex:1;display:flex;flex-direction:column;align-items:center;min-height:0;gap:5px;margin-top:4px}.month-shell .day-mood{flex:1 1 0;height:auto;min-height:34px;max-height:64px;padding-top:0;padding-bottom:0;overflow:hidden}.month-shell .day-emoji{font-size:20px;line-height:22px}.month-shell .day-emoji.on{scale:1.08}.month-shell .day-mood span:last-child{font-size:11px;line-height:12px;margin:0}}
      @media (max-width:639px){.month-shell .day-mood-title{font-size:1.15rem;line-height:1.1;margin:0}}
      /* phones: smaller task text, the pink shape starts higher, and everything fits the first screen */
      @media (max-width:639px){.month-shell .wk-scroll{padding-top:6px}.month-shell .day-todo{min-height:0;height:calc(100dvh - 164px);padding-top:14px}.month-shell .wk-scroll:has(.wk-pill) .day-todo{height:calc(100dvh - 218px)}.month-shell .day-todo-title{font-size:clamp(1.15rem,5.8vw,1.6rem)}.month-shell .day-task-list{gap:0}.month-shell .day-task{min-height:44px;padding-top:4px;padding-bottom:4px;border-radius:22px}.month-shell .day-task-text{font-size:14px}.month-shell .day-task button{width:20px;height:20px}.month-shell .day-mood-title{font-size:1rem}}
      /* desktop: pink shape on the left, moods and Brain dump on the right, smaller cards below */
      @media (min-width:1024px){
        .month-shell .vision-header{min-height:46px;padding-top:0;padding-bottom:0}
        .month-shell .wk-scroll{padding:24px 14px 24px 6px}
        .month-shell [class*="grid-cols-[66%"]{max-width:none;grid-template-columns:36% 1.4% 15% 3.6% minmax(0,1fr);column-gap:0}
        .month-shell .day-todo{grid-column:1;grid-row:1;height:calc(100dvh - 196px);min-height:360px;padding-top:12px;padding-bottom:70px}
        .month-shell .wk-scroll:has(.wk-pill) .day-todo{height:calc(100dvh - 250px)}
        .month-shell .day-quote{grid-column:3;grid-row:1}
        .month-shell .sq-paper{margin-top:11%}
        .month-shell .day-todo-title{font-size:1.7rem}
        .month-shell .day-task-list{gap:0;margin-left:8px;margin-right:8px;padding-left:6px;padding-right:6px}
        .month-shell .day-task{min-height:42px;padding:4px 12px;border-radius:22px}
        .month-shell .day-task-text{font-size:14px}
        .month-shell .day-task button{width:20px;height:20px}
        .month-shell .day-mood-col{grid-column:5;grid-row:1;margin-top:0;display:flex;flex-direction:column;gap:14px}
        .month-shell .day-mood-title{font-size:1.4rem;margin:0}
        .month-shell .day-mood-list{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:6px}
        .month-shell .day-mood{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:62px;padding:0;border-radius:18px}
        .month-shell .day-emoji{font-size:24px;line-height:30px}
        .month-shell .day-mood span:last-child{font-size:11px;line-height:14px;margin:0}
        .month-shell .day-brain>section{padding:12px}
        .month-shell .day-brain>section>svg{width:22px;height:22px}
        .month-shell .day-brain h2{font-size:1.5rem;margin:0}
        .month-shell .day-brain p{font-size:13px;line-height:1.45}
        .month-shell .day-brain section>div{margin-top:12px;gap:8px}
        .month-shell .day-brain button{height:30px;padding:0 12px;font-size:12px;white-space:nowrap}
        .month-shell .day-lower{max-width:none;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:40px;align-items:stretch}
        .month-shell .day-care,.month-shell .day-close{padding:14px}
        .month-shell .day-close h2{font-size:1.35rem}.month-shell .day-care h2{font-size:1.35rem;margin:0}
        .month-shell .day-care img{height:64px}
        .month-shell .day-money{zoom:.7}
        .month-shell .day-care .min-h-11{min-height:38px}
        .month-shell .day-close{grid-column:1/-1}
        .month-shell .day-close img[aria-hidden="true"]{height:88px}
        .month-shell .day-fields{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:8px}
        .month-shell .day-fields span.font-bold{font-size:15px}
        /* Brain dump sits open under the moods (no card): big floating picture, with the text beside it */
        .month-shell .day-brain{display:flex;flex-direction:row-reverse;align-items:center;justify-content:center;gap:8px;padding:18px 16px;border-radius:34px 28px 36px 28px;border:1px solid rgba(255,255,255,.7);background:url("${todoBackground}") center/cover;box-shadow:0 10px 26px rgba(91,39,52,.10)}
        .month-shell .day-brain-figure{flex:0 0 40%;min-width:0;margin:0;display:flex;flex-direction:column;align-items:center}
        .month-shell .day-brain-caption{font-size:1.1rem;margin-top:2px;text-align:center}
        .month-shell .day-brain:has(.day-brain-figure) h2{display:none}
        .month-shell .day-brain-pic{width:100%;height:auto;max-height:min(170px,calc(100dvh - 400px));object-fit:contain;filter:drop-shadow(0 10px 12px rgba(150,60,95,.25));animation:dayBrainFloat 2.8s ease-in-out infinite}
        .month-shell .day-brain>section{flex:1;min-width:0;background:none!important;border:0;box-shadow:none;padding:0}
        .month-shell .day-brain>section>svg{display:none}
        @keyframes dayBrainFloat{0%,100%{transform:translateY(7px)}50%{transform:translateY(-9px)}}
        @media (prefers-reduced-motion:reduce){.month-shell .day-brain-pic{animation:none}}
      }
      /* Cream & Rose style for the to-do list and the quote bubble */
      .month-shell .day-todo-title{font-family:'Nunito',sans-serif;font-style:italic;font-weight:800;letter-spacing:0;color:${DAY_HEADING_COLOR}}
      .month-shell .day-task{background:#fdf4ec!important;border-radius:999px;box-shadow:0 3px 8px rgba(120,45,65,.16)}
      .month-shell .day-task-text{font-family:'Nunito',sans-serif;font-weight:700;color:#4f1b2d}
      .month-shell .day-task-text.line-through{opacity:.8;color:#4f1b2d}
      .month-shell .day-task button{border-color:#b23a5c!important}
      /* Cream & Rose shape: the list text sits inside the pink shape, the quote card is the cream bubble (placed by MergedBackdrop) */
      .month-shell .day-todo{padding-left:10.5%;padding-right:9.5%}
      .month-shell .sq-wrap{width:var(--sq-w,100%);height:var(--sq-h,auto);aspect-ratio:auto;left:var(--sq-l,0);top:var(--sq-t,0);margin:0}
      .month-shell .sq-paper{width:100%;height:100%;margin:0;aspect-ratio:auto;padding:6% 10%;border-radius:50%;background:none;box-shadow:none}
      .month-shell .sq-gloss{display:none}
      .month-shell .sq-card{height:100%}.month-shell .sq-text{font-size:clamp(.75rem,12cqw,2rem);line-height:1.25}
      .month-shell .sq-label{font-size:clamp(10px,11.5cqw,22px);top:54%}
      .month-shell .sq-finger,.month-shell .sq-ripple{top:38%}
      /* the pink shape hugs the list (like the design) instead of stretching to the bottom of the screen */
      .month-shell .day-todo{height:auto!important;min-height:0!important;max-height:calc(100dvh - 196px);padding-top:7%;padding-bottom:10.6%}
      .month-shell .day-task-list{-webkit-mask-image:none!important;mask-image:none!important;margin-top:4%;padding-bottom:0}
      .month-shell .day-task{margin-bottom:0}
      /* bubble: no shine band, the hand moves again */
      .month-shell .sq-shine{display:none}
      /* phones only: smaller, centred quote text (the bubble keeps its size) */
      @media (max-width:639px){.month-shell .sq-text{font-size:clamp(.7rem,10.5cqw,1.5rem)!important;text-align:center;margin-left:auto;margin-right:auto}}
      ${THEME === 'gingham' ? `.month-shell .day-task{background:#fffdfc!important;box-shadow:0 4px 10px rgba(171,74,110,.16)!important}.month-shell .day-task-list>.day-task{height:calc(var(--sq-u,150px)*.255);min-height:0;flex-shrink:0;margin:0 0 calc(var(--sq-u,150px)*.028)!important;padding-top:0;padding-bottom:0}.month-shell .day-task-text{font-size:clamp(13px,calc(var(--sq-u,150px)*.11),20px)}` : ''}
      @keyframes dayBrainFloat{0%,100%{transform:translateY(5px)}50%{transform:translateY(-6px)}}
      @media (max-width:1023px){
        /* first screen: the list is as tall as the moods column (it ends where the last emoji ends) and sits in the middle */
        .month-shell [class*="grid-cols-[66%"]{align-content:center}
        .month-shell .day-todo{align-self:stretch;max-height:calc((var(--day-vh,100dvh) - 38px)*.92)}
        .month-shell .day-mood-col{margin-top:calc(var(--sq-h,100px)*.986 + 6px)!important}
        /* Overthinking?? picture, same as on desktop but smaller */
        .month-shell .day-brain{display:flex;flex-direction:row-reverse;align-items:center;justify-content:center;gap:8px;padding:14px 14px;border-radius:34px 28px 36px 28px;border:1px solid rgba(255,255,255,.7);background:url("${todoBackground}") center/cover;box-shadow:0 8px 20px rgba(91,39,52,.10)}
        .month-shell .day-brain-figure{flex:0 0 33%;min-width:0;margin:0;display:flex;flex-direction:column;align-items:center}
        .month-shell .day-brain-caption{font-size:.8rem;margin-top:0;text-align:center;white-space:nowrap}
        .month-shell .day-brain:has(.day-brain-figure) h2{display:none}
        .month-shell .day-brain-pic{width:100%;height:auto;max-height:112px;object-fit:contain;filter:drop-shadow(0 6px 8px rgba(150,60,95,.25));animation:dayBrainFloat 2.8s ease-in-out infinite}
        .month-shell .day-brain>section{flex:1;min-width:0;background:none!important;border:0;box-shadow:none;padding:0}
        .month-shell .day-brain>section>svg{display:none}
        .month-shell .day-brain p{font-size:11px;line-height:1.5;margin:0 0 2px;text-align:center}
        .month-shell .day-brain section>div{margin-top:8px;gap:6px;display:flex;flex-direction:column;align-items:stretch}
        .month-shell .day-brain button{height:26px;min-height:0;padding:0 8px;font-size:10.5px;line-height:1;width:100%;white-space:nowrap;border-radius:999px}
        /* calmer first screen: a smaller "How is today?" and taller, airier task rows (so fewer rows show) */
        .month-shell .day-mood-title{font-size:.85rem!important}
        .month-shell .day-task-list>.day-task{height:32px;margin:0 0 5px!important}
      }
      /* the list shows exactly 7 whole tasks; scrolling stops on a full task, so none is ever cut */
      .month-shell .day-todo{--row:max(34px,min(calc(var(--sq-u,150px)*.255),calc((100dvh - 360px)/7)));--gap:7px;align-self:start!important;height:auto!important;max-height:none!important}
      .month-shell .day-task-list{flex:0 0 auto!important;height:calc((var(--row) + var(--gap))*7);padding-top:0!important;padding-bottom:0!important;scroll-snap-type:y mandatory}
      .month-shell .day-task-list:has(>.cursor-grabbing){scroll-snap-type:none}
      .month-shell .day-task-list>.day-task{height:var(--row)!important;min-height:0!important;margin:0 0 var(--gap)!important;scroll-snap-align:start}
      @media (max-width:1023px){
        /* phones: the 7 rows share the screen height, so the shape fills the card with no big empty space */
        .month-shell .day-todo{--gap:9px;--row:clamp(30px,calc((var(--day-vh,100dvh) - 112px)/7 - 9px),52px)}
        .month-shell .day-task-list>.day-task .day-task-text{font-size:15px}
        .month-shell .day-mood-list{justify-content:space-between}
        .month-shell .day-mood-title{font-size:1rem!important}
      }
      /* bigger "Your to-do list" */
      .month-shell .day-todo-title{font-size:clamp(1.45rem,calc(var(--sq-u,150px)*.2),2.5rem)!important;line-height:1.2;white-space:nowrap;margin-left:-12px;margin-right:-12px}
      /* desktop: the list and its bubble sit a bit further from the left edge */
      @media (min-width:1024px){.month-shell .day-todo,.month-shell .day-quote{position:relative;left:clamp(18px,2.4vw,36px)}}
      /* desktop: two narrower matching cards, side by side in the middle */
      @media (min-width:1024px){
        .month-shell .day-care{justify-self:end;width:100%;max-width:330px}
        .month-shell .day-money{zoom:1;justify-self:start;width:100%;max-width:330px}
        .month-shell .day-money>*{height:100%}
      }
      /* phones/tablets: shorter mood boxes, close together, ending a bit above the end of the list */
      @media (max-width:1023px){
        .month-shell .day-mood-col{padding-bottom:40px}
        .month-shell .day-mood-list{justify-content:flex-start;gap:5px}
        .month-shell .day-mood{max-height:50px}
      }
      /* phones: the title sits lower, away from the curved edges; 6 tasks show instead of 7 */
      @media (max-width:639px){
        .month-shell .day-todo{padding-top:17%!important}
        .month-shell .day-todo-title{margin-left:0;margin-right:0}
        .month-shell .day-task-list{height:calc((var(--row) + var(--gap))*6)}
      }
    `}</style>
    <section className="relative mx-auto flex min-h-0 w-full max-w-[620px] flex-col gap-[6px] overflow-visible pb-[72px] lg:max-w-[1020px] lg:pb-0">
      <header className="vision-header relative grid shrink-0 grid-cols-[1fr_auto_1fr] items-center sm:px-7 sm:py-4 lg:min-h-[62px] lg:px-4 lg:py-1">
        <div className="flex items-center"><button type="button" onClick={() => setSidebarOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-[#f5c4d5] bg-[#fffafa] text-[#c96f91] shadow-sm lg:hidden" aria-label="Open sidebar"><Menu className="size-5" /></button></div>
        <div ref={titleGroupRef} className="month-title-group flex items-center justify-center gap-1 sm:gap-3" onPointerDown={e => { swipeStartX.current = e.clientX }} onPointerUp={e => { const start = swipeStartX.current; swipeStartX.current = null; if (start === null) return; const delta = e.clientX - start; if (Math.abs(delta) > 52) move(delta < 0 ? 1 : -1) }} onPointerCancel={() => { swipeStartX.current = null }} aria-label="Change day">
          <button type="button" onClick={() => move(-1)} disabled={!canPrev} aria-label="Previous day" className="disabled:cursor-default disabled:opacity-40 grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronLeft className="size-4" /></button>
          <div className="select-none text-center"><h1 ref={titleRef} className="month-title-text relative m-0 whitespace-nowrap font-normal leading-none" style={{ fontFamily: DAY_TITLE_FONT, color: DAY_TITLE_COLOR, letterSpacing: '.04em' }}>{dateLabel}</h1></div>
          <button type="button" onClick={() => move(1)} disabled={!canNext} aria-label="Next day" className="disabled:cursor-default disabled:opacity-40 grid size-7 shrink-0 place-items-center rounded-full border border-[#ecbfce] bg-white/90 text-[#9a5470] shadow-[0_4px_12px_rgba(120,60,80,.22)] transition hover:bg-white sm:size-9"><ChevronRight className="size-4" /></button>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2"><AddButton onClick={() => setTaskOpen(true)} ariaLabel="Add a step to this day" className="vision-quick-add" /></div>
      </header>
      <div className="vision-layout block min-h-0 flex-1">
        <SharedSidebar open={sidebarOpen} close={() => setSidebarOpen(false)} activePage="day" />
        <section key={day} className="planner-frame month-page-turn" style={{ animation: 'dayPageTurn 820ms cubic-bezier(.22,.8,.25,1) both', transformOrigin: 'left center', boxShadow: '0 18px 45px rgba(91,39,52,.12)' }}>
          {error && <p className="absolute inset-x-2 top-2 z-50 rounded-xl bg-red-100/90 px-3 py-2 text-xs font-semibold text-red-900" role="alert">{error}</p>}
          <div ref={scrollRef} className="wk-scroll absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-8 pt-5 max-sm:px-2 max-sm:pt-10 sm:px-8 sm:pt-7 lg:px-10"><ZoomBox zoom={zoom}>
            {today !== day && <div className="mb-5 flex justify-center"><button type="button" onClick={() => { setJournalYear(currentYear); navigate(`/day?date=${today}`) }} className="wk-pill">Back to today</button></div>}
            {loading ? <div className="grid min-h-[40vh] place-items-center"><Loader2 className="size-8 animate-spin text-[#c96f91]" /></div> : <>
              <div ref={blobRoot} className="relative isolate mx-auto grid w-full max-w-[clamp(550px,90dvh,820px)] items-start grid-cols-[66%_minmax(0,1fr)] gap-x-[3%] gap-y-0"><section ref={quoteCard} className="day-quote wk-rise min-w-0 text-center col-start-2 row-start-1"><ScratchQuote quote={quote} day={day} theme={THEME} texture={ginghamTile} /></section><div className="contents"><section ref={todoCard} className={`day-todo relative min-w-0 order-1 col-start-1 row-start-1 min-h-[210px] px-3 pb-9 pt-5 flex min-h-[400px] flex-col max-sm:min-h-[440px] ${today !== day ? 'h-[calc(100dvh-250px)] sm:h-[calc(100dvh-234px)]' : 'h-[calc(100dvh-196px)] sm:h-[calc(100dvh-180px)]'}`}><h2 className={`${HAND} day-todo-title text-[clamp(1.4rem,7.4vw,1.8rem)] max-sm:text-[clamp(1.4rem,7.4vw,2.1rem)] !block text-center`}>Your to-do list</h2><div ref={listRef} className="day-task-list space-y-3 -mx-2 mt-1 overflow-y-auto overflow-x-hidden p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_bottom,#000_calc(100%-34px),transparent)] min-h-0 flex-1">{tasks.length === 0 && <p className="rounded-xl border-2 border-dashed border-[#e3c4cc] p-6 text-center text-sm italic">Nothing waiting for you today ♡</p>}{tasks.map(t => <div key={t.id} ref={el => { if (el) rowRefs.current.set(t.id, el); else rowRefs.current.delete(t.id) }} onPointerDown={e => rowDown(e, t.id)} onPointerMove={rowMove} onPointerUp={rowEnd} onPointerCancel={rowEnd} className={`day-task flex w-full select-none items-center bg-[radial-gradient(circle_at_30%_22%,#fff_0%,#ffeaf2_55%,#ffd3e3_100%)] py-2 text-left transition min-h-[60px] gap-2 rounded-[28px] px-3 ${dragId === t.id ? 'relative z-10 cursor-grabbing shadow-[0_14px_28px_rgba(60,25,40,.30)]' : 'cursor-grab shadow-[5px_5px_12px_rgba(150,90,110,.28),-4px_-4px_10px_rgba(255,255,255,.95)]'}`} style={{ WebkitTouchCallout: 'none' }}><button onClick={() => void toggleTask(t)} aria-label={t.done ? 'Mark as not done' : 'Mark as done'} className={`grid shrink-0 place-items-center border-2 border-[#a43f72] text-[12px] font-bold leading-none text-white transition rounded-full size-6 ${t.done ? 'day-pop !border-[#b23a5c] bg-[#b23a5c]' : 'bg-transparent hover:bg-[#a43f72]/10'}`}>{t.done ? '✓' : ''}</button><span className={`day-task-text min-w-0 flex-1 break-words text-[17px] font-bold leading-snug transition text-[#a43f72] ${t.done ? 'line-through opacity-45' : ''}`}>{t.title}</span><span aria-hidden="true" className="shrink-0 select-none text-lg leading-none text-[#6a2a40]/70">⋯</span></div>)}</div></section><div className="day-mood-col order-2 min-w-0 col-start-2 row-start-1 mt-[176%]"><section className="day-mood-card relative"><div className="flex flex-col items-center gap-2 text-center"><div><h2 className={`${HAND} day-mood-title mt-1 text-[clamp(1.05rem,5vw,1.4rem)]`}>How is today?</h2></div><div className="hidden">{[1, 2, 3, 4, 5].map(n => <button key={n} onClick={() => void saveEntry({ energy: n })} aria-label={`Energy ${n}`} className={`day-energy grid size-8 place-items-center rounded-full border ${entry.energy === n ? 'border-[#c96f91] bg-[#f6c5c7]' : 'border-[#e3b8b7] bg-[#fff5ed]'}`}><span className={`day-bolt ${entry.energy && n <= entry.energy ? 'on' : ''} ${entry.energy === n ? 'pop' : ''}`} style={{ animationDelay: `${-n * 0.35}s` }}>⚡</span></button>)}</div></div><div className="day-mood-list mt-2 grid grid-cols-1 justify-items-center gap-2">{MOODS.map((m, i) => <button key={m.name} onClick={() => void saveEntry({ moods: entry.moods.includes(m.name) ? [] : [m.name] })} className={`day-mood border px-1 text-center flex h-[clamp(48px,7dvh,64px)] w-[78px] flex-col items-center justify-center rounded-[20px] py-0 ${entry.moods.includes(m.name) ? 'border-[#c96f91] bg-[#f6c5c7] shadow-sm' : 'border-[#e3b8b7] bg-[#fffaf5]'}`}><span className={`day-emoji mx-auto block w-fit text-[26px] leading-7 ${entry.moods.includes(m.name) ? 'on' : ''}`} style={{ animationDelay: `${-i * 0.5}s` }}>{m.icon}</span><span className="mt-0.5 block truncate text-[10px] font-bold">{m.name}</span></button>)}</div></section>{isDesktop && brainCard}</div></div><MergedBackdrop root={blobRoot} quote={quoteCard} todo={todoCard} /></div>
              <div className="day-lower mx-auto mt-5 grid w-full max-w-[clamp(550px,90dvh,820px)] grid-cols-1 gap-5">{!isDesktop && brainCard}{careCard}
                <div className="day-money min-w-0"><MoneyTrackerCard date={day} cardBackground={todoBackground} /></div>
                <section className={`day-close ${PAPER} min-w-0 text-center`} style={CARD_BG}><div className="flex items-center justify-center gap-3"><h2 className={`${HAND} mt-1 min-w-0 text-2xl`}>Before you close the day</h2><img src={dayJournalGirl} alt="" aria-hidden="true" draggable={false} className="h-32 w-auto shrink-0 select-none object-contain drop-shadow-[0_4px_6px_rgba(120,50,70,.18)] sm:h-36" /></div><div className="day-fields mt-4 grid gap-3 text-left sm:grid-cols-2">{([['win_text', "I'm proud that I…", 'bow'], ['heavy_text', 'Honestly, I feel…', 'face'], ['gratitude_text', "I'm thankful for…", 'heart']] as const).map(([k, label, icon]) => <label key={k} className="block"><span className="text-[20px] font-bold leading-snug text-[#7d3f55]">{label}<CuteIcon3D kind={icon} /></span><textarea value={entry[k]} onChange={e => updateEntryField(k, e.target.value)} onBlur={flushEntrySave} rows={3} className="mt-1 w-full resize-none rounded-xl border border-[#cf93a2] bg-[repeating-linear-gradient(to_bottom,#fffaf5_0_27px,#d9a3b0_27px_28px)] p-3 leading-7 outline-none" /></label>)}<div className="relative block"><div className="flex items-center justify-between gap-2"><span className="text-[20px] font-bold leading-snug text-[#7d3f55]">Sweetest moment<CuteIcon3D kind="cherry" /></span><button type="button" onClick={() => sweetInput.current?.click()} title="Add a memory photo" aria-label="Add a memory photo" className="grid size-8 shrink-0 place-items-center rounded-full border border-[#e2b9b4] bg-[#fff7f3] text-[#9b3342] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#fde8eb]"><Camera className="size-4" /></button></div><textarea value={entry.sweet_text} onChange={e => updateEntryField('sweet_text', e.target.value)} onBlur={flushEntrySave} rows={3} className="mt-1 w-full resize-none rounded-xl border border-[#cf93a2] bg-[repeating-linear-gradient(to_bottom,#fffaf5_0_27px,#d9a3b0_27px_28px)] p-3 pr-16 leading-7 outline-none" /><input ref={sweetInput} type="file" accept="image/*" onChange={chooseSweetPhoto} className="hidden" />{sweetPhotos.length > 0 && !sweetFile && <div className="absolute bottom-3 right-3 flex max-w-[152px] flex-row-reverse gap-1 overflow-x-auto rounded-xl bg-white/70 p-1 shadow-sm">{sweetPhotos.map(photo => <div key={photo.id} className="relative shrink-0"><img src={photo.imageUrl} alt="Sweet moment" className="size-11 rounded-lg border-2 border-white object-cover shadow" /><button type="button" onClick={() => void removeSweetPhoto(photo)} title="Remove photo" aria-label="Remove photo" className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-white text-red-700 shadow"><Trash2 className="size-3" /></button></div>)}</div>}{sweetFile && <div className="absolute bottom-3 right-3 flex items-end gap-1.5"><img src={sweetPreview} alt="Preview" className="size-12 rounded-xl border-2 border-white object-cover shadow-md" /><button type="button" onClick={() => void saveSweetPhoto()} disabled={sweetUploading} title="Save photo" aria-label="Save photo" className="grid size-8 place-items-center rounded-full bg-[#8f3342] text-white shadow-md disabled:opacity-50">{sweetUploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}</button><button type="button" onClick={() => { setSweetFile(null); setSweetPreview(''); if (sweetInput.current) sweetInput.current.value = ''; }} title="Cancel" aria-label="Cancel" className="grid size-8 place-items-center rounded-full bg-white text-[#8f3342] shadow-md"><X className="size-4" /></button></div>}</div></div></section></div></>}
          </ZoomBox></div>
        </section>
      </div>
    </section>
    {flying && createPortal(<div ref={ghostRef} aria-hidden="true" className="pointer-events-none fixed z-[400] flex items-center gap-2 overflow-hidden rounded-xl border border-[#e3c4cc] bg-[#fffaf5] px-4 text-sm text-[#493038] shadow-[0_14px_28px_rgba(120,50,70,.28)]" style={{ left: flying.rect.left, top: flying.rect.top, width: flying.rect.width, height: flying.rect.height }}><Heart className="size-5 shrink-0 fill-[#e58aa8] text-[#e58aa8]" /><span className="truncate">{flying.text}</span></div>, document.body)}
    <ContinueButton label="Continue" onClick={() => navigate(`/week?date=${day}`)} disabled={loading} />
    {taskOpen && <Sheet close={() => setTaskOpen(false)} title="Add a new step"><label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-[#7d3f55]">Step<input autoFocus value={taskTitle} onChange={e => setTaskTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && void addTask()} className="mt-1.5 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm normal-case tracking-normal text-[#3b2830]" /></label><label className="mt-4 block text-[11px] font-bold uppercase tracking-wider text-[#7d3f55]">Category<select value={taskCategory} onChange={e => setTaskCategory(e.target.value)} className="mt-1.5 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm normal-case tracking-normal text-[#3b2830]"><option value="">Choose category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button type="button" onClick={() => void addTask()} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-[#6b2c46] shadow-[0_8px_20px_rgba(60,25,40,.3)] transition hover:bg-[#fff3f6]">Add to today</button></Sheet>}

    {convert && <Sheet close={() => setConvert(null)} title="Organize this thought"><p className="mt-4 rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 py-3 text-sm leading-6 text-[#3b2830]">{convert.body}</p><div className="mx-auto mt-5 grid w-fit grid-cols-2 gap-3">{(['note', 'task', 'goal', 'date'] as const).map(t => <button key={t} type="button" onClick={() => setConvertType(t)} className={`grid size-24 place-items-center rounded-full text-sm font-medium capitalize text-[#6b2c46] shadow-[0_8px_18px_rgba(60,25,40,.3)] transition hover:-translate-y-0.5 sm:size-28 ${convertType === t ? 'border-[3px] border-[#d9779b] bg-[#f7c8dc]' : 'bg-white'}`}>{t}</button>)}</div>{convertType !== 'note' && <input type="date" value={convertDate} onChange={e => setConvertDate(e.target.value)} className="mt-5 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm text-[#3b2830]" />}{['task', 'goal'].includes(convertType) && <select value={convertCategory} onChange={e => setConvertCategory(e.target.value)} className="mt-3 h-11 w-full rounded-2xl border border-[#e3c4cc] bg-white/80 px-4 text-sm text-[#3b2830]"><option value="">Choose category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}<button type="button" onClick={() => void organize()} className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-white text-sm font-semibold text-[#6b2c46] shadow-[0_8px_20px_rgba(60,25,40,.3)] transition hover:bg-[#fff3f6]">Save as {convertType}</button></Sheet>}
  </main>
}
type Box = { x: number; y: number; w: number; h: number };
// position of an element inside `root`, from offsetLeft/Top (not affected by the page-turn / rise animations)
function boxIn(el: HTMLElement, root: HTMLElement): Box {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
// The "Cream & Rose" shape from the design: one pink list shape, joined by a small neck to the cream "Daily surprise" bubble.
// Every curve was traced on the design in its own pixel space (list 890x741, bubble 316x436, list starts at 36,56) and is scaled
// with the to-do card width, so the proportions never change. If the card is taller than the design, the extra height is added
// in a straight stretch on the left and right sides, so the corners keep their exact curves.
// which look to use: 'cream' = 01 Cream & Rose, 'gingham' = 04 Gingham & White
const THEME: 'cream' | 'gingham' = 'gingham';
const DESIGN = { x: 36, y: 56, w: 890, h: 741 };
const BUBBLE = { x: 892, y: 50, w: 530, h: 424, cx: 1157, cy: 262, rx: 265, ry: 212, rot: 0, top: 208, bottom: 145 }; // phones: a wide oval
// desktop: an upright oval (taller than wide). x/y/w/h = the quote text box, exactly over the oval
const DESK_BUBBLE = { x: 895, y: 32, w: 364, h: 500, cx: 1077, cy: 282, rx: 182, ry: 250, rot: 0, top: 208, bottom: 150 };
function MergedBackdrop({ root, quote, todo }: { root: RefObject<HTMLDivElement | null>; quote: RefObject<HTMLElement | null>; todo: RefObject<HTMLElement | null> }) {
  const [m, setM] = useState<{ w: number; h: number; q: Box; t: Box } | null>(null);
  // useEffect on purpose: `root` is this component's parent, and its ref is still empty during a child's layout effect
  useEffect(() => {
    const r = root.current, q = quote.current, t = todo.current; if (!r || !q || !t) return;
    const measure = () => { const next = { w: r.offsetWidth, h: r.offsetHeight, q: boxIn(q, r), t: boxIn(t, r) }; setM(prev => prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next) };
    measure();
    const o = new ResizeObserver(measure);[r, q, t].forEach(el => o.observe(el));
    return () => o.disconnect();
  }, [root, quote, todo]);
  const t = m?.t, q = m?.q;
  const sx = t ? t.w / DESIGN.w : 1;
  const desk = window.innerWidth >= 1024, bubble = desk ? DESK_BUBBLE : BUBBLE;
  // the quote card is placed exactly where the bubble sits in the design (CSS variables used by .sq-wrap)
  useEffect(() => {
    const r = root.current; if (!r || !t || !q) return;
    r.style.setProperty('--sq-w', `${bubble.w * sx}px`); r.style.setProperty('--sq-h', `${bubble.h * sx}px`); r.style.setProperty('--sq-u', `${360 * sx}px`);
    r.style.setProperty('--sq-l', `${t.x + (bubble.x - DESIGN.x) * sx - q.x}px`);
    r.style.setProperty('--sq-t', `${t.y + (bubble.y - DESIGN.y) * sx - q.y}px`);
  }, [root, t, q, sx, bubble]);
  if (!m || !t || m.w <= 0 || m.h <= 0) return null;
  const ky = Math.min(sx, t.h / DESIGN.h); // vertical scale of the list
  const extra = Math.max(0, t.h - DESIGN.h * ky); // straight stretch added when the card is taller than the design
  const X = (x: number) => t.x + (x - DESIGN.x) * sx;
  const P = (x: number, y: number, low = false) => `${X(x)},${t.y + (y - DESIGN.y) * ky + (low ? extra : 0)}`; // point on the list
  const cx = X(bubble.cx), cy = t.y + (bubble.cy - DESIGN.y) * sx, rx = bubble.rx * sx, ry = bubble.ry * sx;
  const cos = Math.cos((bubble.rot * Math.PI) / 180), sin = Math.sin((bubble.rot * Math.PI) / 180);
  const onBubble = (deg: number) => { const u = rx * Math.cos((deg * Math.PI) / 180), v = ry * Math.sin((deg * Math.PI) / 180); return `${cx + u * cos - v * sin},${cy + u * sin + v * cos}` };
  const outline = [
    `M ${P(36, 430)}`,
    `C ${P(36, 300)} ${P(70, 180)} ${P(170, 110)}`,
    `C ${P(250, 62)} ${P(340, 56)} ${P(440, 56)}`,
    `C ${P(520, 56)} ${P(580, 70)} ${P(650, 66)}`,
    `C ${P(740, 62)} ${P(800, 100)} ${P(840, 150)}`,
    `C ${P(855, 172)} ${P(872, 184)} ${P(892, 176)}`, // soft dip into the neck (top)
    `C ${P(904, 176)} ${P(915, 174)} ${onBubble(bubble.top)}`,
    `A ${rx},${ry} 0 1 1 ${onBubble(bubble.bottom)}`, // around the bubble
    `C ${P(930, 392)} ${P(924, 402)} ${P(924, 420)}`, // soft dip into the neck (bottom)
    `L ${P(925, 500)}`,
    `L ${P(925, 500, true)}`,
    `L ${P(926, 560, true)}`,
    `C ${P(926, 680, true)} ${P(870, 760, true)} ${P(760, 780, true)}`,
    `C ${P(660, 798, true)} ${P(560, 800, true)} ${P(440, 796, true)}`,
    `C ${P(300, 792, true)} ${P(160, 760, true)} ${P(90, 660, true)}`,
    `C ${P(50, 600, true)} ${P(38, 520, true)} ${P(36, 430, true)}`,
    'Z',
  ].join(' ');
  const B = t.y + t.h;
  const gingham = THEME === 'gingham', gpx = t.w * 0.1267, gpy = gpx * 1.008; // size of one check, measured on design 04 (the picture holds 6 x 3 checks)
  return <svg aria-hidden="true" width={m.w} height={m.h} viewBox={`0 0 ${m.w} ${m.h}`} className="pointer-events-none absolute left-0 top-0 -z-10 overflow-visible" style={{ filter: 'drop-shadow(0 6px 10px rgba(171,74,110,.18))' }}>
    <defs>
      <linearGradient id="day-blob-fill" gradientUnits="userSpaceOnUse" x1={t.x} y1={t.y} x2={t.x + t.w * 0.45} y2={B}><stop offset="0" stopColor="#f6c5cd" /><stop offset="1" stopColor="#f2bdc6" /></linearGradient>
      <linearGradient id="day-bubble-fill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fef3ed" /><stop offset="1" stopColor="#fcede4" /></linearGradient>
      {gingham && [['day-gingham-l', t.x, t.y], ['day-gingham-b', cx - rx, cy - ry]].map(([id, x, y]) => <pattern key={id as string} id={id as string} patternUnits="userSpaceOnUse" x={x as number} y={y as number} width={gpx * 6} height={gpy * 3}><image href={ginghamTile} width={gpx * 6} height={gpy * 3} preserveAspectRatio="none" /></pattern>)}
    </defs>
    <path d={outline} fill={gingham ? 'url(#day-gingham-l)' : 'url(#day-blob-fill)'} stroke={gingham ? 'rgba(226,150,165,.4)' : 'none'} strokeWidth="1.5" />
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${bubble.rot} ${cx} ${cy})`} fill={gingham ? 'url(#day-gingham-b)' : 'url(#day-bubble-fill)'} stroke={gingham ? 'rgba(226,150,165,.4)' : 'none'} strokeWidth="1.5" />
  </svg>;
}
function Sheet({ close, title, children }: { close: () => void; title: string; children: ReactNode }) {
  return createPortal(<div className="fixed inset-0 z-[300] grid place-items-center bg-[#3a222c]/55 p-4 backdrop-blur-sm" onPointerDown={close}><section onPointerDown={e => e.stopPropagation()} className="max-h-[88dvh] w-full max-w-xl overflow-y-auto overflow-x-hidden rounded-[28px] border border-white/70 bg-[#fffafa] p-5 text-[#493038] shadow-[0_24px_60px_rgba(58,34,44,.35)] sm:p-7" style={{ fontFamily: "'Roboto', system-ui, sans-serif", backgroundImage: `url(${modalBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' }}><div className="flex items-center justify-between gap-3"><h2 className="wk-h text-[2rem]">{title}</h2><button type="button" onClick={close} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/70 text-[#68424d] shadow-[0_4px_12px_rgba(58,34,44,.15)] transition hover:bg-white"><X className="size-4" /></button></div>{children}</section></div>, document.body);
}

function ZoomBox({ zoom, children }: { zoom: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const fix = useCallback(() => {
    const el = ref.current, parent = el?.parentElement; if (!el || !parent) return;
    el.style.width = '100%';
    const st = getComputedStyle(parent), available = parent.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
    const pr = parent.getBoundingClientRect(), scale = parent.offsetWidth > 0 ? pr.width / parent.offsetWidth : 1, rendered = el.getBoundingClientRect().width;
    if (available > 0 && rendered > 0 && scale > 0) { const ratio = rendered / (available * scale); if (Math.abs(ratio - 1) > 0.01) el.style.width = `${100 / ratio}%` }
  }, []);
  useLayoutEffect(() => { fix() }, [zoom, fix]);
  useEffect(() => { const t = window.setTimeout(fix, 900); return () => window.clearTimeout(t) }, [zoom, fix]);
  useEffect(() => { const parent = ref.current?.parentElement; if (!parent) return; const o = new ResizeObserver(fix); o.observe(parent); return () => o.disconnect() }, [fix]);
  return <div ref={ref} style={{ zoom }}>{children}</div>;
}