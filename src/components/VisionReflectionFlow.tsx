import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useJournalYear } from '../lib/journalYear';
import { VIEW_ONLY_MESSAGE } from '../lib/journalEdit';

type Branch = 'explore' | 'choose' | 'begin' | 'grow';
type Value = string | string[];
type Answers = Record<string, Value>;
type Option = { value: string; en: string; ar: string };
type Question = { id: string; en: string; ar: string; type: 'one' | 'many' | 'text'; options?: Option[]; max?: number; button: string };
type Progress = { stage: 'root' | 'branch' | 'common' | 'done'; branch: Branch | null; index: number; answers: Answers; completed: boolean };
type Props = { onFinish: () => void; clearSignal?: number };
const EMPTY: Progress = { stage: 'root', branch: null, index: 0, answers: {}, completed: false };
// a copy of the progress is also kept on this device, so it survives even when the database can't be reached.
// The copy is stored PER ACCOUNT: one browser can be used by several accounts, and each must only ever see its own answers.
const LOCAL_KEY = 'vision_reflection_progress';
// every year has its own saved copy on this device
const localKey = (uid: string, year: number) => `${LOCAL_KEY}:${uid}:${year}`;
function readLocal(uid: string, year: number): { p: Progress; at: number } | null {
    try {
        const raw = localStorage.getItem(localKey(uid, year));
        if (raw) return JSON.parse(raw);
        // the copy saved before years existed belongs to the current year
        const legacy = year === new Date().getFullYear() ? localStorage.getItem(`${LOCAL_KEY}:${uid}`) : null;
        return legacy ? JSON.parse(legacy) : null;
    } catch { return null }
}
function writeLocal(uid: string, year: number, p: Progress) { try { localStorage.setItem(localKey(uid, year), JSON.stringify({ p, at: Date.now() })) } catch { /* storage unavailable */ } }
// the old copy had no owner (one shared key for every account on this device), so it can't be trusted: remove it
function dropSharedLocal() { try { localStorage.removeItem(LOCAL_KEY) } catch { /* storage unavailable */ } }
// true when the person has really answered something (the chosen starting sentence alone doesn't count)
function hasRealAnswers(a: Answers) { return Object.entries(a).some(([k, v]) => k !== 'root' && (Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.trim().length > 0)) }
// a saved position can point past the end when the list of questions got shorter: bring it back to the last question
function fixIndex(x: Progress): Progress {
    const list = x.stage === 'common' ? common : x.branch ? branches[x.branch] : [];
    if ((x.stage === 'branch' || x.stage === 'common') && list.length && x.index >= list.length) return { ...x, index: list.length - 1 };
    return x;
}
const areas: Option[] = [
    { value: 'self', en: 'My relationship with myself', ar: 'علاقتي بنفسي' }, { value: 'health', en: 'My health and energy', ar: 'صحتي وطاقتي' },
    { value: 'work', en: 'My work or studies', ar: 'شغلي أو دراستي' }, { value: 'money', en: 'My financial life', ar: 'وضعي المادي' },
    { value: 'relationships', en: 'My relationships', ar: 'علاقاتي والأشخاص المهمين بالنسبالي' }, { value: 'time', en: 'My time and daily routine', ar: 'وقتي وروتيني اليومي' },
    { value: 'dreams', en: 'My dreams and personal ideas', ar: 'أحلامي والأفكار اللي نفسي أبدأها' }, { value: 'rest', en: 'Rest and enjoying life', ar: 'الراحة والاستمتاع بحياتي' },
    { value: 'experiences', en: 'New experiences and change', ar: 'التجارب الجديدة والتغيير' }, { value: 'other', en: 'Something else…', ar: 'حاجة تانية…' }
];
const needs: Option[] = [
    { value: 'clarity', en: 'Clarity', ar: 'وضوح يساعدني أفهم أنا عايزة إيه' }, { value: 'time', en: 'Time for myself', ar: 'وقت حقيقي لنفسي' },
    { value: 'peace', en: 'Peace and rest', ar: 'هدوء وراحة' }, { value: 'confidence', en: 'Confidence', ar: 'ثقة أكبر في نفسي وقراراتي' },
    { value: 'freedom', en: 'Freedom', ar: 'حرية أكتر في وقتي واختياراتي' }, { value: 'stability', en: 'Stability', ar: 'استقرار وأمان' },
    { value: 'motivation', en: 'Motivation', ar: 'حماس وطاقة أبدأ بيهم' }, { value: 'connection', en: 'Connection', ar: 'قرب وتواصل حقيقي' },
    { value: 'progress', en: 'A sense of progress', ar: 'إحساس إني بتقدم' }, { value: 'joy', en: 'Joy and new experiences', ar: 'فرحة وتجارب مختلفة' }
];
const blocks: Option[] = [
    { value: 'start', en: "I don’t know where to start", ar: 'مش عارفة أبدأ منين' }, { value: 'finish', en: "I’m afraid I won’t follow through", ar: 'خايفة أبدأ ومكملش' },
    { value: 'fail', en: "I’m afraid it won’t work out", ar: 'خايفة النتيجة متبقاش زي ما أتمنى' }, { value: 'fit', en: "I’m not sure it’s right for me", ar: 'مش متأكدة إنها مناسبة ليا' },
    { value: 'time', en: "I don’t have enough time", ar: 'الوقت والمسؤوليات واخدين يومي' }, { value: 'resources', en: "I don’t have what I need yet", ar: 'الإمكانيات مش متوفرة دلوقتي' },
    { value: 'people', en: "Other people’s opinions affect me", ar: 'رأي الناس مأثر عليا' }, { value: 'moment', en: 'I keep waiting for the right moment', ar: 'بستنى الوقت المناسب' }
];
const roots: Array<Option & { branch: Branch; button: string }> = [
    { value: 'explore', branch: 'explore', button: 'Let’s explore ✦', en: 'I’m still trying to figure out what I truly want.', ar: 'لسه بحاول أفهم أنا فعلًا عايزة إيه' },
    { value: 'choose', branch: 'choose', button: 'Let’s choose ✦', en: 'I want many things, but I don’t know what matters most right now.', ar: 'في حاجات كتير نفسي فيها، بس مش عارفة أنهي واحدة أهم ليا دلوقتي' },
    { value: 'begin', branch: 'begin', button: 'Let’s begin ✦', en: "I know what I want, but I haven’t allowed myself to begin yet.", ar: 'عارفة في حاجة نفسي فيها، بس لسه مديتش لنفسي فرصة أبدأها' },
    { value: 'grow', branch: 'grow', button: "What’s next? ✦", en: "I’m in a good place, and I’m ready to choose what comes next.", ar: 'أنا في مكان كويس، وجاهزة أحدد المرحلة الجاية' }
];
const branches: Record<Branch, Question[]> = {
    explore: [
        { id: 'explore_areas', en: 'Which parts of your life need more attention right now? ✦', ar: 'أنهي جوانب محتاجة اهتمام أكتر دلوقتي؟', type: 'many', options: areas, max: 4, button: 'Let’s continue ✦' },
        { id: 'explore_needs', en: 'What do you wish you had more of lately? ✦', ar: 'إيه الحاجة اللي محتاجة منها أكتر الفترة دي؟', type: 'many', options: needs, max: 3, button: 'Let’s go deeper ✦' },
        { id: 'explore_detail', en: 'What would that look like in your life? ✦', ar: 'لو ده بقى موجود أكتر، إيه اللي هيتغير؟', type: 'text', button: 'That’s it ✦' }],
    choose: [
        { id: 'choose_topics', en: "What’s been on your mind lately? ✦", ar: 'إيه الحاجات اللي بتفكري فيها كتير؟', type: 'many', options: areas, max: 5, button: 'These ones ✦' },
        { id: 'choose_one', en: 'Which one would make the biggest difference? ✦', ar: 'أنهي واحدة هتفرق أكتر في حياتك؟', type: 'one', options: areas, button: 'This one ✦' },
        { id: 'choose_effect', en: 'What would this change for you? ✦', ar: 'لو اتحققت، إيه أكتر حاجة هتتغير؟', type: 'many', options: needs, max: 2, button: 'Let’s go deeper ✦' },
        { id: 'choose_detail', en: 'What are you really hoping to find through this change? ✦', ar: 'إيه اللي فعلًا بتدوري عليه من التغيير ده؟', type: 'text', button: 'That’s it ✦' }],
    begin: [
        { id: 'begin_goal', en: 'What have you been wanting to begin? ✦', ar: 'إيه الحاجة اللي بقالها فترة في بالك؟', type: 'text', button: 'That’s the one ✦' },
        { id: 'begin_why', en: 'What draws you to it? ✦', ar: 'إيه أكتر حاجة بتشدك ليها؟', type: 'many', options: needs, max: 2, button: 'Exactly that ✦' },
        { id: 'begin_block', en: "What’s making it hard to begin? ✦", ar: 'إيه أكتر حاجة مخلية البداية صعبة؟', type: 'one', options: blocks, button: 'Let’s face it ✦' },
        { id: 'begin_help', en: 'What would make the first step feel possible? ✦', ar: 'إيه اللي يخلي أول خطوة أوضح وأسهل؟', type: 'text', button: 'I see it ✦' },
        { id: 'begin_impact', en: 'Imagine you finally began… ✦', ar: 'لو بدأتي فعلًا، إيه أول حاجة هتتغير؟', type: 'many', options: needs, max: 2, button: 'I can see it ✦' }],
    grow: [
        { id: 'grow_areas', en: 'What would you love to grow next? ✦', ar: 'إيه الجوانب اللي نفسك تطوريها؟', type: 'many', options: areas, max: 4, button: 'These ones ✦' },
        { id: 'grow_one', en: 'Which one feels most exciting right now? ✦', ar: 'أنهي واحدة متحمسة تديها مساحة أكبر؟', type: 'one', options: areas, button: 'This one ✦' },
        { id: 'grow_detail', en: 'What would meaningful progress look like? ✦', ar: 'إيه شكل التقدم اللي له معنى بالنسبالك؟', type: 'text', button: 'That’s the one ✦' },
        { id: 'grow_feel', en: 'What do you want this chapter to feel like? ✦', ar: 'نفسك تحسي بإيه في المرحلة الجاية؟', type: 'many', options: needs, max: 3, button: 'That feels right ✦' },
        { id: 'grow_year', en: 'A year from now, what would make this chapter meaningful? ✦', ar: 'بعد سنة، إيه اللي يخلي المرحلة دي ليها معنى؟', type: 'text', button: 'I can see it ✦' }]
};
const common: Question[] = [
    { id: 'more', en: 'What would you love to have more of in your life? ✦', ar: 'إيه الحاجات اللي نفسك تكون موجودة أكتر؟', type: 'many', options: needs, max: 5, button: 'More of this ✦' },
    { id: 'day', en: 'Let’s picture an ordinary day ✦', ar: 'تخيلي يوم عادي من الحياة دي… إيه التفاصيل اللي تحبي تكون جزء منه؟', type: 'many', options: areas, max: 5, button: 'This feels right ✦' },
    { id: 'detail', en: 'What would make this day feel like yours? ✦', ar: 'إيه تفصيلة واحدة تخلي اليوم ده يشبهك؟', type: 'text', button: 'That’s my day ✦' },
    { id: 'priorities', en: 'What matters most to you right now? ✦', ar: 'اكتبي أهم 3 حاجات ليكِ في المرحلة دي بالترتيب', type: 'text', button: 'That’s my vision ✦' }
];

export function VisionReflectionFlow({ onFinish, clearSignal = 0 }: Props) {
    const [p, setP] = useState<Progress>(EMPTY), [loaded, setLoaded] = useState(false), [resume, setResume] = useState(false), [intro, setIntro] = useState(true), [prev, setPrev] = useState<Progress | null>(null), [choice, setChoice] = useState<Branch | null>(null), [error, setError] = useState('');
    const latest = useRef<Progress>(EMPTY), dirty = useRef(false), uid = useRef<string | null>(null);
    latest.current = p;
    // every year has its own answers; a past year is view only
    const { year, isArchive } = useJournalYear();
    const yearRef = useRef(year), archiveRef = useRef(isArchive);
    yearRef.current = year; archiveRef.current = isArchive;
    useEffect(() => { setLoaded(false); setP(EMPTY); setChoice(null); setPrev(null); setResume(false); setIntro(true); void load() }, [year]);
    useEffect(() => { if (!loaded || p.stage === 'root') return; dirty.current = true; const t = window.setTimeout(() => { dirty.current = false; if (latest.current.stage !== 'root') void save(latest.current) }, 500); return () => clearTimeout(t) }, [p.answers, loaded]);
    useEffect(() => () => { if (dirty.current && latest.current.stage !== 'root') void save(latest.current) }, []);
    async function load() {
        const loadYear = yearRef.current;
        let remote: { p: Progress; at: number } | null = null;
        dropSharedLocal();
        // who is signed in (read from the stored session, so it also works offline)
        try { const { data: { session } } = await supabase.auth.getSession(); uid.current = session?.user?.id ?? null } catch { uid.current = null }
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                uid.current = user.id;
                const { data } = await supabase.from('vision_reflections').select('stage,branch,question_index,answers,completed,updated_at').eq('user_id', user.id).eq('journal_year', loadYear).maybeSingle();
                if (data) remote = { p: { stage: data.stage, branch: data.branch, index: data.question_index || 0, answers: data.answers || {}, completed: !!data.completed }, at: data.updated_at ? Date.parse(data.updated_at) : 0 };
            }
        } catch { /* not signed in or offline: use the copy saved on this device */ }
        // only this account's own copy is ever used; nobody signed in = nothing to restore
        const local = uid.current ? readLocal(uid.current, loadYear) : null;
        const newest = local && (!remote || local.at > remote.at) ? local : remote;
        // the year was changed while this was loading: drop this result
        if (loadYear !== yearRef.current) return;
        // each year has its own row, so a new year simply starts empty
        const best = newest && newest.at ? newest : null;
        if (best) {
            const x = fixIndex(best.p);
            setP(x.stage === 'root' || x.completed ? EMPTY : x); setChoice(x.branch); setPrev(x.completed ? x : null);
            // "welcome back" only when there are really saved answers for this year, otherwise the original welcome
            setResume(x.completed || hasRealAnswers(x.answers));
        }
        setLoaded(true);
    }
    async function save(next: Progress) { if (archiveRef.current) { setError(VIEW_ONLY_MESSAGE); return } const saveYear = yearRef.current; if (uid.current) writeLocal(uid.current, saveYear, next); setError(''); const { data: { user } } = await supabase.auth.getUser(); if (!user) { setError('Please sign in to save your answers.'); return } const { error: e } = await supabase.from('vision_reflections').upsert({ user_id: user.id, stage: next.stage, branch: next.branch, question_index: next.index, answers: next.answers, completed: next.completed, journal_year: saveYear, updated_at: new Date().toISOString() }, { onConflict: 'user_id,journal_year' }); if (e) setError(e.message) }
    // on the first screen, remember the picked sentence (or that nothing is picked) so it is the same after closing and reopening
    function saveRoot(branch: Branch | null) { void save({ ...(prev ?? EMPTY), stage: 'root', branch, index: 0, completed: false }) }
    function commit(next: Progress) { setP(next); void save(next) }
    const qs = p.stage === 'common' ? common : p.branch ? branches[p.branch] : [], q = qs[p.index], value = q ? p.answers[q.id] : undefined;
    const valid = q ? (q.type === 'text' ? typeof value === 'string' && value.trim().length > 0 : Array.isArray(value) ? value.length > 0 : !!value) : false;
    useEffect(() => { if (clearSignal) clearSelection() }, [clearSignal]);
    function clearSelection() {
        // taking the picked sentence away wipes the whole path and its answers: next time it starts from the original welcome
        if (!p.branch) { if (choice) { setChoice(null); setPrev(null); void save(EMPTY) } return }
        if (!q || q.type === 'text' || !p.answers[q.id]) return;
        setP(x => { const answers = { ...x.answers }; delete answers[q.id]; return { ...x, answers } });
    }
    function answer(v: string) { if (!q) return; const old = p.answers[q.id]; if (q.type === 'many') { const a = Array.isArray(old) ? old : []; const n = a.includes(v) ? a.filter(x => x !== v) : a.length < (q.max || 99) ? [...a, v] : a; setP(x => ({ ...x, answers: { ...x.answers, [q.id]: n } })) } else setP(x => ({ ...x, answers: { ...x.answers, [q.id]: v } })) }
    function next() { if (!q || !valid) return; if (p.index < qs.length - 1) commit({ ...p, index: p.index + 1 }); else if (p.stage === 'branch') commit({ ...p, stage: 'common', index: 0 }); else commit({ ...p, stage: 'done', index: 0, completed: true }) }
    function back() { if (p.index > 0) setP({ ...p, index: p.index - 1 }); else if (p.stage === 'common' && p.branch) setP({ ...p, stage: 'branch', index: branches[p.branch].length - 1 }); else { setPrev(p); setP({ ...p, stage: 'root', branch: null, index: 0 }) } }
    const count = useMemo(() => { if (!p.branch) return null; const b = branches[p.branch].length; return { n: p.stage === 'common' ? b + p.index + 1 : p.index + 1, total: b + common.length } }, [p]);
    if (!loaded) return null;
    if (intro) return <>
        <h2 id="reflection-intro-title" className="reflection-welcome-title">{resume ? <>
            <span className="reflection-welcome-line reflection-welcome-line-one">Welcome</span>
            <span className="reflection-welcome-line reflection-welcome-line-two">back ♡</span>
        </> : <>
            <span className="reflection-welcome-line reflection-welcome-line-one">Take</span>
            <span className="reflection-welcome-line reflection-welcome-line-two">a moment</span>
            <span className="reflection-welcome-line reflection-welcome-line-three">for you ♡</span>
        </>}</h2>
        <button type="button" className="reflection-intro-ready" onClick={() => { setIntro(false); setResume(false) }}>{resume ? 'Keep going ✦' : 'I’m ready ✦'}</button>
    </>;
    if (p.stage === 'done') return <>
        <h2 className="reflection-welcome-title reflection-closing-title">
            <span className="reflection-welcome-line">Hope your vision</span>
            <span className="reflection-welcome-line">feels a little</span>
            <span className="reflection-welcome-line">clearer now ♡</span>
        </h2>
        <p className="reflection-ar reflection-closing-ar">أتمنى رؤيتك تكون وضحت لك شوية ♡</p>
        <button className="reflection-intro-ready" onClick={onFinish}>Start creating ✦</button>
    </>;
    if (!p.branch) return <><h2>Let’s start with where you are ✦</h2><p className="reflection-ar">اختاري الجملة الأقرب لمكانك دلوقتي، علشان الأسئلة تكمل معاكي في الاتجاه المناسب.</p><div className="reflection-options">{roots.map(r => <button key={r.value} className={`reflection-option ${choice === r.branch ? 'selected' : ''}`} onClick={() => { setChoice(r.branch); saveRoot(r.branch) }}><strong>{r.en}</strong><span>{r.ar}</span></button>)}</div><button disabled={!choice} className="reflection-intro-ready" onClick={() => choice && commit({ stage: 'branch', branch: choice, index: 0, answers: prev && prev.branch === choice ? prev.answers : { root: choice }, completed: false })}>{roots.find(r => r.branch === choice)?.button || 'Continue ✦'}</button></>;
    if (!q) return null;
    return <><div className="reflection-topline"><button className="reflection-back" onClick={back}><ArrowLeft className="size-4" /></button><span>{count?.n} / {count?.total}</span></div><h2>{q.en}</h2><p className="reflection-ar">{q.ar}</p>{q.type === 'text' ? <textarea className="reflection-textarea" value={typeof value === 'string' ? value : ''} onChange={e => answer(e.target.value)} placeholder="اكتبي بطريقتك…" /> : <div className="reflection-options">{q.options?.map(o => { const selected = Array.isArray(value) ? value.includes(o.value) : value === o.value; return <button key={o.value} className={`reflection-option ${selected ? 'selected' : ''}`} onClick={() => answer(o.value)}><strong>{o.en}</strong><span>{o.ar}</span></button> })}</div>}<button disabled={!valid} className="reflection-intro-ready" onClick={next}>{q.button}</button>{error && <p className="reflection-error">{error}</p>}</>;
}