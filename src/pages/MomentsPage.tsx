import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ImagePlus, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

type MomentRow = {
  id: string;
  user_id: string;
  moment_date: string;
  caption: string | null;
  storage_path: string;
  created_at: string;
};

type Moment = MomentRow & { imageUrl: string };

function monthStart(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function monthBounds(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return { first: monthStart(first), next: monthStart(next) };
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function MomentsPage() {
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [moments, setMoments] = useState<Moment[]>([]);
  const [caption, setCaption] = useState('');
  const [momentDate, setMomentDate] = useState(todayKey());
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const monthLabel = cursor.toLocaleDateString('en', { month: 'long', year: 'numeric' });
  const selectedMonth = useMemo(() => monthStart(cursor), [cursor]);

  const loadMoments = useCallback(async () => {
    setIsLoading(true);
    setError('');
    const { first, next } = monthBounds(cursor);
    const { data, error: loadError } = await supabase
      .from('moments')
      .select('id,user_id,moment_date,caption,storage_path,created_at')
      .gte('moment_date', first)
      .lt('moment_date', next)
      .order('moment_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (loadError) {
      setError(loadError.message);
      setMoments([]);
      setIsLoading(false);
      return;
    }

    const rows = (data ?? []) as MomentRow[];
    const hydrated = await Promise.all(rows.map(async (row) => {
      const { data: signed } = await supabase.storage.from('moments').createSignedUrl(row.storage_path, 60 * 60);
      return { ...row, imageUrl: signed?.signedUrl ?? '' };
    }));
    setMoments(hydrated);
    setIsLoading(false);
  }, [cursor]);

  useEffect(() => { void loadMoments(); }, [loadMoments]);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  function moveMonth(direction: number) {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + direction, 1));
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please choose an image file.'); return; }
    if (file.size > 8 * 1024 * 1024) { setError('The image must be 8 MB or smaller.'); return; }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function closeComposer() {
    if (isSaving) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setSelectedFile(null);
    setCaption('');
    setMomentDate(todayKey());
    if (fileInputRef.current) fileInputRef.current.value = '';
    setIsComposerOpen(false);
  }

  async function saveMoment() {
    if (!selectedFile) { setError('Choose a photo first.'); return; }
    setIsSaving(true);
    setError('');

    const { data: userResult, error: userError } = await supabase.auth.getUser();
    const user = userResult.user;
    if (userError || !user) { setError(userError?.message ?? 'Please sign in again.'); setIsSaving(false); return; }

    const extension = selectedFile.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const storagePath = `${user.id}/${momentDate}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('moments').upload(storagePath, selectedFile, { cacheControl: '3600', upsert: false, contentType: selectedFile.type });
    if (uploadError) { setError(uploadError.message); setIsSaving(false); return; }

    const { error: insertError } = await supabase.from('moments').insert({
      user_id: user.id,
      moment_date: momentDate,
      caption: caption.trim() || null,
      storage_path: storagePath,
    });

    if (insertError) {
      await supabase.storage.from('moments').remove([storagePath]);
      setError(insertError.message);
      setIsSaving(false);
      return;
    }

    const savedDate = new Date(`${momentDate}T00:00:00`);
    setCursor(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
    setIsSaving(false);
    closeComposer();
    await loadMoments();
  }

  async function deleteMoment(moment: Moment) {
    setDeletingId(moment.id);
    setError('');
    const { error: deleteError } = await supabase.from('moments').delete().eq('id', moment.id);
    if (deleteError) { setError(deleteError.message); setDeletingId(null); return; }
    const { error: storageError } = await supabase.storage.from('moments').remove([moment.storage_path]);
    if (storageError) setError('The moment was removed, but its image could not be cleaned up yet.');
    setMoments((current) => current.filter((item) => item.id !== moment.id));
    setDeletingId(null);
  }

  return (
    <main className="min-h-screen bg-[#c98f9d] px-4 py-8 text-[#4f343d] sm:px-6 lg:px-8">
      <section className="mx-auto max-w-6xl rounded-[34px] border border-white/55 bg-[#f7e4e8] p-5 shadow-[0_28px_80px_rgba(70,35,48,.24)] sm:p-8">
        <header className="flex flex-col gap-5 border-b border-[#d9b9c0] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[#9b6171]"><Sparkles className="size-4" /><p className="text-[10px] font-bold uppercase tracking-[.22em]">Your visual diary</p></div>
            <h1 className="mt-2 font-serif text-4xl italic sm:text-5xl">Moments</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#806a71]">Keep a photo, a small win, or a meaningful memory. Each moment is saved privately and appears in its month overview.</p>
          </div>
          <button type="button" onClick={() => setIsComposerOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-full bg-[#744653] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#633b47]"><ImagePlus className="size-5" />Save a moment</button>
        </header>

        <div className="mt-6 flex items-center justify-between rounded-2xl bg-white/70 p-2 shadow-sm">
          <button type="button" onClick={() => moveMonth(-1)} className="grid size-10 place-items-center rounded-full text-[#744653] hover:bg-[#f1dce1]" aria-label="Previous month"><ChevronLeft /></button>
          <div className="flex items-center gap-2"><CalendarDays className="size-4 text-[#9b6171]" /><span className="font-serif text-lg italic">{monthLabel}</span></div>
          <button type="button" onClick={() => moveMonth(1)} className="grid size-10 place-items-center rounded-full text-[#744653] hover:bg-[#f1dce1]" aria-label="Next month"><ChevronRight /></button>
        </div>

        {error && <p className="mt-5 rounded-2xl bg-[#f2cfd6] p-3 text-sm text-[#763847]">{error}</p>}

        {isLoading ? <div className="grid min-h-72 place-items-center"><Loader2 className="size-7 animate-spin text-[#9b6171]" /></div> : moments.length === 0 ? (
          <div className="mt-6 grid min-h-80 place-items-center rounded-[26px] border border-dashed border-[#d6afb8] bg-white/45 p-8 text-center">
            <div><div className="mx-auto grid size-16 place-items-center rounded-full bg-[#edd3d9] text-[#744653]"><ImagePlus className="size-7" /></div><h2 className="mt-4 font-serif text-2xl italic">No moments in {monthLabel}</h2><p className="mt-2 text-sm text-[#806a71]">Add a photo or a small win to begin this month’s story.</p><button type="button" onClick={() => setIsComposerOpen(true)} className="mt-5 rounded-full bg-[#744653] px-5 py-2.5 text-sm font-semibold text-white">Save the first moment</button></div>
          </div>
        ) : (
          <div className="mt-6 columns-1 gap-4 sm:columns-2 lg:columns-3">
            {moments.map((moment) => <article key={moment.id} className="group relative mb-4 break-inside-avoid overflow-hidden rounded-[24px] border border-white/80 bg-[#fffaf8] shadow-sm">
              {moment.imageUrl ? <img src={moment.imageUrl} alt={moment.caption ?? 'Saved moment'} className="w-full object-cover" /> : <div className="grid aspect-square place-items-center bg-[#ead7dc] text-sm">Image unavailable</div>}
              <div className="p-4"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#9b6171]">{new Date(`${moment.moment_date}T00:00:00`).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}</p><p className="mt-2 text-sm leading-6">{moment.caption || 'A moment worth keeping.'}</p></div>
              <button type="button" onClick={() => void deleteMoment(moment)} disabled={deletingId === moment.id} className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/90 text-[#8a4e5d] opacity-100 shadow-sm transition hover:bg-white sm:opacity-0 sm:group-hover:opacity-100" aria-label="Delete moment">{deletingId === moment.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}</button>
            </article>)}
          </div>
        )}
      </section>

      {isComposerOpen && <div className="fixed inset-0 z-[120] grid place-items-center bg-[#3a222c]/55 p-4 backdrop-blur-sm" onPointerDown={closeComposer}>
        <section onPointerDown={(event) => event.stopPropagation()} className="relative max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-[30px] border border-white/80 bg-[#fffaf8] p-6 shadow-2xl sm:p-8">
          <button type="button" onClick={closeComposer} className="absolute right-5 top-5 grid size-10 place-items-center rounded-full bg-[#f0dbe0] text-[#744653]" aria-label="Close"><X /></button>
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#9b6171]">Add to your story</p><h2 className="mt-2 pr-12 font-serif text-3xl italic">Save a moment</h2>
          <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-6 grid min-h-60 w-full place-items-center overflow-hidden rounded-[24px] border border-dashed border-[#d3aeb7] bg-[#f7e8eb]">
            {previewUrl ? <img src={previewUrl} alt="Selected preview" className="max-h-96 w-full object-contain" /> : <div className="text-center"><ImagePlus className="mx-auto size-8 text-[#9b6171]" /><p className="mt-3 text-sm font-semibold">Choose a photo</p><p className="mt-1 text-xs text-[#806a71]">JPG, PNG, WEBP up to 8 MB</p></div>}
          </button>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={chooseFile} className="hidden" />
          <label className="mt-5 block text-xs font-semibold text-[#744653]">Date<input type="date" value={momentDate} onChange={(event) => setMomentDate(event.target.value)} className="mt-2 w-full rounded-2xl border border-[#dec2c8] bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#c9989e]/40" /></label>
          <label className="mt-4 block text-xs font-semibold text-[#744653]">Caption<textarea value={caption} onChange={(event) => setCaption(event.target.value)} rows={3} maxLength={500} placeholder="What made this moment worth keeping?" className="mt-2 w-full rounded-2xl border border-[#dec2c8] bg-white p-4 text-sm outline-none focus:ring-2 focus:ring-[#c9989e]/40" /></label>
          <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={closeComposer} className="rounded-full px-5 py-2.5 text-sm font-semibold text-[#744653]">Cancel</button><button type="button" onClick={() => void saveMoment()} disabled={isSaving} className="inline-flex items-center gap-2 rounded-full bg-[#744653] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{isSaving && <Loader2 className="size-4 animate-spin" />}{isSaving ? 'Saving...' : 'Save moment'}</button></div>
        </section>
      </div>}
      <span className="sr-only">{selectedMonth}</span>
    </main>
  );
}
