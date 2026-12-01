import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { Rnd } from 'react-rnd';
import { useNavigate } from 'react-router-dom';
import { Menu, Trash2 } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { useJournalYear } from '../../lib/journalYear';
import { VIEW_ONLY_MESSAGE } from '../../lib/journalEdit';
import { SharedSidebar } from '../../components/SharedSidebar';
import paperBackground from './image.png';
import heartEnvelope from './heart-envelope.png';
import reflectionNote from './Designer.png';
import { VisionEnvelope } from '../../components/VisionEnvelope';
import { AddButton } from '../../components/AddButton';
import { ContinueButton } from '../../components/ContinueButton';

type VisionImage = {
    id: string;
    name: string;
    previewUrl: string;
    storagePath: string;
    x: number;
    y: number;
    width: number;
    height: number;
    zIndex: number;
    // when the signed preview link stops working (older cached images have no value, so they get a fresh link)
    urlExpiresAt?: number;
    // true while the image is still being uploaded: it shows right away from the local file, but cannot be moved or deleted yet
    pending?: boolean;
    // keeps the same React key when a pending image gets its real id, so it does not remount (no flash)
    viewKey?: string;
};

type VisionImageRow = {
    id: string;
    storage_path: string;
    original_name: string;
    x: number;
    y: number;
    width: number;
    height: number;
    z_index: number;
};


type VisionBoardCache = {
    images: VisionImage[];
};

const INITIAL_WIDTH = 280;
const INITIAL_HEIGHT = 220;
// Saved x/y/width/height are in this reference board space; the screen scales it uniformly.
const BOARD_REF_WIDTH = 1020;
const BOARD_REF_HEIGHT = 690;
const BUCKET_NAME = 'vision-board';
const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7;
const CACHE_KEY = 'vision-board-images-cache';
// A cached preview link is reused only while it still has at least this long to live.
const URL_MIN_LIFETIME_MS = 24 * 60 * 60 * 1000;
// Photos are shrunk before upload: the board never shows them bigger than this, and the smaller file uploads and loads much faster.
const MAX_UPLOAD_SIDE = 1600;
const UPLOAD_QUALITY = 0.85;

type PreparedImage = { blob: Blob; type: string; extension: string };

async function prepareImageForUpload(file: File): Promise<PreparedImage> {
    const original: PreparedImage = {
        blob: file,
        type: file.type,
        extension: file.name.split('.').pop()?.toLowerCase() || 'jpg',
    };
    // a GIF would lose its animation if redrawn on a canvas
    if (file.type === 'image/gif') return original;

    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
            bitmap.close();
            return original;
        }
        context.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', UPLOAD_QUALITY));
        // keep the original if shrinking did not actually make it smaller
        if (!blob || blob.size >= file.size) return original;

        const type = blob.type || 'image/webp';
        const extension = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
        return { blob, type, extension };
    } catch {
        // the browser could not read or redraw the image: upload the file as it is
        return original;
    }
}

function readLocalValue<T>(key: string, fallback: T): T {
    try {
        const value = localStorage.getItem(key);
        return value ? (JSON.parse(value) as T) : fallback;
    } catch {
        return fallback;
    }
}

function writeLocalValue(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // storage is full or blocked (private window): the board still works, it just is not cached
    }
}

const resizeDot = <span className="m-0.5 block size-4 touch-none rounded-full border-2 border-[#744653] bg-white shadow-md" />;
const RESIZE_HANDLES = { topLeft: resizeDot, topRight: resizeDot, bottomLeft: resizeDot, bottomRight: resizeDot };

export function VisionBoardPage() {
    const navigate = useNavigate();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    // Always holds the latest list, so async handlers never work with an old copy of it.
    const imagesRef = useRef<VisionImage[]>([]);
    // every year has its own board; a past year is view only
    const { year, isArchive } = useJournalYear();
    const yearRef = useRef(year);
    yearRef.current = year;
    const cacheKey = `${CACHE_KEY}-${year}`;

    // The cached images are there from the very first paint, so the board does not flash empty while the real list loads.
    const [images, setImages] = useState<VisionImage[]>(() => readLocalValue<VisionBoardCache | null>(cacheKey, null)?.images ?? []);
    // The "Your vision starts here" screen only shows once we know the board is really empty.
    const [hasLoaded, setHasLoaded] = useState(false);
    const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
    const [arrangementMode, setArrangementMode] = useState(false);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    // true while at least one image is still uploading
    const isUploading = images.some((image) => image.pending);
    const [error, setError] = useState('');
    const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
    // Horizontal centre of the canvas on screen, so the fixed Continue button always sits under it (with or without the sidebar).
    const [continueLeft, setContinueLeft] = useState<number | null>(null);
    // Width taken by the docked sidebar on large screens (0 on small screens).
    const [sidebarInset, setSidebarInset] = useState(0);
    // Two-finger pinch on an image: the live size shows while the fingers are down and is saved when they lift.
    const [pinchingId, setPinchingId] = useState<string | null>(null);
    const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
    const pinchStartRef = useRef<{ id: string; distance: number; x: number; y: number; width: number; height: number; element: HTMLElement; minScale: number; maxScale: number } | null>(null);
    const pinchLatestRef = useRef<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
    const lastPinchEndRef = useRef(0);

    // an error message disappears by itself
    useEffect(() => {
        if (!error) return;
        const timer = window.setTimeout(() => setError(''), 8000);
        return () => window.clearTimeout(timer);
    }, [error]);

    useEffect(() => {
        imagesRef.current = images;
    }, [images]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const updateCanvasSize = () => {
            const width = Math.max(0, canvas.clientWidth);
            const height = Math.max(0, canvas.clientHeight);
            setCanvasSize({ width, height });
            const rect = canvas.getBoundingClientRect();
            setContinueLeft(Math.round(rect.left + rect.width / 2));

            // On large screens the sidebar is docked on the left: reserve its real width (+ a gap) so the board never sits under or against it.
            if (window.innerWidth >= 1024) {
                const sidebar = document.querySelector('.vision-sidebar') as HTMLElement | null;
                const sidebarRect = sidebar?.getBoundingClientRect();
                const docked = sidebarRect && sidebarRect.width > 0 && sidebarRect.left <= 1;
                setSidebarInset(docked ? Math.round(sidebarRect.right) : 268);
            } else {
                setSidebarInset(0);
            }
        };

        updateCanvasSize();
        const frame = window.requestAnimationFrame(updateCanvasSize);
        const observer = new ResizeObserver(updateCanvasSize);
        observer.observe(canvas);
        window.addEventListener('orientationchange', updateCanvasSize);
        window.addEventListener('resize', updateCanvasSize);
        return () => {
            window.cancelAnimationFrame(frame);
            observer.disconnect();
            window.removeEventListener('orientationchange', updateCanvasSize);
            window.removeEventListener('resize', updateCanvasSize);
        };
    }, []);


    const loadImages = useCallback(async () => {
        const loadYear = year;
        setError('');
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        const user = session?.user;

        if (sessionError || !user) {
            setError('Your session has expired. Please log in again.');
            setHasLoaded(true);
            return;
        }

        const { data, error: loadError } = await supabase
            .from('vision_board_images')
            .select('id, storage_path, original_name, x, y, width, height, z_index')
            .eq('user_id', user.id)
            .eq('journal_year', loadYear)
            .order('created_at', { ascending: true });

        if (loadError) {
            setError(loadError.message);
            setHasLoaded(true);
            return;
        }

        const rows = (data ?? []) as VisionImageRow[];
        // one request for every preview link instead of one per image
        const urlByPath = new Map<string, string>();
        if (rows.length) {
            const { data: signedList, error: signedListError } = await supabase.storage
                .from(BUCKET_NAME)
                .createSignedUrls(rows.map((row) => row.storage_path), SIGNED_URL_SECONDS);
            if (signedListError) setError(signedListError.message);
            (signedList ?? []).forEach((item) => {
                if (item.path && item.signedUrl && !item.error) urlByPath.set(item.path, item.signedUrl);
            });
        }
        const freshUrlExpiresAt = Date.now() + SIGNED_URL_SECONDS * 1000;
        const current = imagesRef.current;
        let missingCount = 0;

        const loadedImages = rows.flatMap((row): VisionImage[] => {
            const cached = current.find((item) => item.storagePath === row.storage_path);
            const signedUrl = urlByPath.get(row.storage_path);
            // Keep the cached link (so the image does not reload) only while it is still valid for a good while.
            const cachedStillGood = cached !== undefined && (cached.urlExpiresAt ?? 0) > Date.now() + URL_MIN_LIFETIME_MS;

            let previewUrl: string;
            let urlExpiresAt: number | undefined;
            if (cachedStillGood) {
                previewUrl = cached.previewUrl;
                urlExpiresAt = cached.urlExpiresAt;
            } else if (signedUrl) {
                previewUrl = signedUrl;
                urlExpiresAt = freshUrlExpiresAt;
            } else if (cached) {
                // no fresh link this time (network problem): keep showing the old one instead of making the image disappear
                previewUrl = cached.previewUrl;
                urlExpiresAt = cached.urlExpiresAt;
            } else {
                missingCount += 1;
                return [];
            }

            return [{
                id: row.id,
                name: row.original_name,
                previewUrl,
                storagePath: row.storage_path,
                x: row.x,
                y: row.y,
                width: row.width,
                height: row.height,
                zIndex: row.z_index ?? 1,
                urlExpiresAt,
            }];
        });

        // the year was changed while this was loading: drop this result
        if (loadYear !== yearRef.current) return;
        setImages(loadedImages);
        if (missingCount > 0) setError('Some images could not be loaded. Please refresh the page.');
        setHasLoaded(true);
    }, [year]);

    // choosing another year shows that year's saved board (from this device) while the real one loads
    useEffect(() => {
        setImages(readLocalValue<VisionBoardCache | null>(cacheKey, null)?.images ?? []);
        setSelectedImageId(null);
        setArrangementMode(false);
        setHasLoaded(false);
    }, [cacheKey]);

    useEffect(() => {
        void loadImages();
    }, [loadImages]);

    // saved a moment after the last change, so dragging an image does not rewrite the cache on every move
    useEffect(() => {
        const timer = window.setTimeout(() => {
            // an image still uploading (or showing from the local file) has no real link yet, so it is not cached
            const cacheable = images
                .filter((image) => !image.pending && !image.previewUrl.startsWith('blob:'))
                .map((image) => ({ ...image, viewKey: undefined }));
            writeLocalValue(cacheKey, { images: cacheable } satisfies VisionBoardCache);
        }, 400);
        return () => window.clearTimeout(timer);
    }, [images, cacheKey]);

    function openFilePicker() {
        if (isArchive) { setError(VIEW_ONLY_MESSAGE); return; }
        if (!isUploading) fileInputRef.current?.click();
    }

    async function handleImagesChange(event: ChangeEvent<HTMLInputElement>) {
        if (isArchive) { event.target.value = ''; setError(VIEW_ONLY_MESSAGE); return; }
        const files = (Array.from(event.target.files ?? []) as File[]).filter((file) => file.type.startsWith('image/'));
        event.target.value = '';
        if (!files.length || isUploading) return;

        setError('');

        // 1) Show every image on the board immediately from the local file, before anything is uploaded.
        const topZIndex = imagesRef.current.reduce((highest, image) => Math.max(highest, image.zIndex), 0);
        const pendingImages: VisionImage[] = files.map((file, index) => {
            const pendingId = `pending-${crypto.randomUUID()}`;
            return {
                id: pendingId,
                viewKey: pendingId,
                name: file.name,
                previewUrl: URL.createObjectURL(file),
                storagePath: '',
                x: 48 + index * 24,
                y: 48 + index * 24,
                width: INITIAL_WIDTH,
                height: INITIAL_HEIGHT,
                zIndex: topZIndex + index + 1,
                pending: true,
            };
        });
        setImages((current) => [...current, ...pendingImages]);
        setSelectedImageId(pendingImages[pendingImages.length - 1].id);
        setArrangementMode(true);

        // an image that failed to upload leaves the board again
        const dropPending = (pending: VisionImage) => {
            setImages((current) => current.filter((image) => image.id !== pending.id));
            setSelectedImageId((current) => (current === pending.id ? null : current));
            URL.revokeObjectURL(pending.previewUrl);
        };

        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        const user = session?.user;
        if (sessionError || !user) {
            pendingImages.forEach(dropPending);
            setError('Your session has expired. Please log in again.');
            return;
        }

        // 2) Upload all images at the same time (each one is shrunk first, so the upload is small and quick).
        const results = await Promise.all(pendingImages.map(async (pending, index): Promise<string | null> => {
            const file = files[index];
            const prepared = await prepareImageForUpload(file);
            const storagePath = `${user.id}/${crypto.randomUUID()}.${prepared.extension}`;

            const { error: uploadError } = await supabase.storage
                .from(BUCKET_NAME)
                .upload(storagePath, prepared.blob, { upsert: false, contentType: prepared.type, cacheControl: '31536000' });

            if (uploadError) {
                dropPending(pending);
                return `${file.name}: ${uploadError.message}`;
            }

            const { data: insertedRow, error: insertError } = await supabase
                .from('vision_board_images')
                .insert({
                    user_id: user.id,
                    storage_path: storagePath,
                    original_name: file.name,
                    x: pending.x,
                    y: pending.y,
                    width: pending.width,
                    height: pending.height,
                    z_index: pending.zIndex,
                })
                .select('id, storage_path, original_name, x, y, width, height, z_index')
                .single();

            if (insertError || !insertedRow) {
                await supabase.storage.from(BUCKET_NAME).remove([storagePath]);
                dropPending(pending);
                return `${file.name}: ${insertError?.message ?? 'Could not save image.'}`;
            }

            const row = insertedRow as VisionImageRow;

            // 3) The image is saved: give it its real id so it can be moved, resized and deleted (it keeps showing the local file for now).
            setImages((current) => current.map((image) => image.id === pending.id
                ? { ...image, id: row.id, name: row.original_name, storagePath: row.storage_path, pending: false }
                : image));
            setSelectedImageId((current) => (current === pending.id ? row.id : current));

            // 4) Swap the local file for the stored one only after it has loaded, so the picture never blinks.
            const { data: signedData } = await supabase.storage
                .from(BUCKET_NAME)
                .createSignedUrl(row.storage_path, SIGNED_URL_SECONDS);

            if (signedData?.signedUrl) {
                const signedUrl = signedData.signedUrl;
                await new Promise<void>((resolve) => {
                    const probe = new Image();
                    probe.onload = () => resolve();
                    probe.onerror = () => resolve();
                    probe.src = signedUrl;
                });
                setImages((current) => current.map((image) => image.id === row.id
                    ? { ...image, previewUrl: signedUrl, urlExpiresAt: Date.now() + SIGNED_URL_SECONDS * 1000 }
                    : image));
                URL.revokeObjectURL(pending.previewUrl);
            }
            // if the link could not be created, the local file keeps showing; the next page load fetches a real link

            return null;
        }));

        const failedMessages = results.filter((message): message is string => message !== null);
        if (failedMessages.length) setError(failedMessages.join(' | '));
    }

    async function updateImagePosition(imageId: string, x: number, y: number) {
        if (isArchive) return;
        const previous = images;
        setImages((current) => current.map((image) => image.id === imageId ? { ...image, x, y } : image));
        const { error: updateError } = await supabase
            .from('vision_board_images')
            .update({ x, y, updated_at: new Date().toISOString() })
            .eq('id', imageId);
        if (updateError) { setImages(previous); setError(updateError.message); }
    }

    async function updateImageSize(imageId: string, width: number, height: number, x: number, y: number) {
        if (isArchive) return;
        const previous = images;
        setImages((current) => current.map((image) => image.id === imageId ? { ...image, width, height, x, y } : image));
        const { error: updateError } = await supabase
            .from('vision_board_images')
            .update({ width, height, x, y, updated_at: new Date().toISOString() })
            .eq('id', imageId);
        if (updateError) { setImages(previous); setError(updateError.message); }
    }

    function clearFocus() {
        setSelectedImageId(null);
    }

    // Runs on every press inside <main>. Presses on an image or a goal item keep the focus; anything else clears it.
    function handleBackgroundPointerDown(event: ReactPointerEvent<HTMLElement>) {
        const target = event.target as HTMLElement;
        if (target.closest('.vision-image')) return;
        clearFocus();
        setArrangementMode(false);
    }

    function focusImage(image: VisionImage) {
        setSelectedImageId(image.id);
        setArrangementMode(true);
    }

    // Stacking order only changes while arranging. Focus alone never touches it.
    function bringImageToFront(imageId: string) {
        if (!arrangementMode || isArchive) return;
        const current = imagesRef.current;
        const target = current.find((image) => image.id === imageId);
        // an image still uploading has no row in the database yet, so it stays as it is until it is saved
        if (!target || target.pending) return;
        const isAlreadyOnTop = current.every((image) => image.id === imageId || image.zIndex < target.zIndex);
        if (isAlreadyOnTop) return;

        const nextZIndex = Math.max(0, ...current.map((image) => image.zIndex)) + 1;
        const next = current.map((image) => image.id === imageId ? { ...image, zIndex: nextZIndex } : image);
        imagesRef.current = next;
        setImages(next);

        // The new order is saved, so it survives a refresh.
        void supabase
            .from('vision_board_images')
            .update({ z_index: nextZIndex, updated_at: new Date().toISOString() })
            .eq('id', imageId)
            .then(({ error: updateError }) => { if (updateError) setError(updateError.message); });
    }

    async function removeImage(imageId: string) {
        if (isArchive) { setError(VIEW_ONLY_MESSAGE); return; }
        const index = imagesRef.current.findIndex((item) => item.id === imageId);
        if (index === -1) return;
        const image = imagesRef.current[index];

        // The image leaves the board right away; the database and the file are cleaned up behind the scenes.
        const remaining = imagesRef.current.filter((item) => item.id !== imageId);
        imagesRef.current = remaining;
        setImages(remaining);
        setSelectedImageId(null);

        // The database row goes first: if the file cannot be removed afterwards, nothing on the board points at a missing image.
        const { error: deleteError } = await supabase.from('vision_board_images').delete().eq('id', imageId);
        if (deleteError) {
            // it could not be deleted, so it comes back to its place instead of reappearing after a refresh
            setImages((current) => current.some((item) => item.id === image.id)
                ? current
                : [...current.slice(0, index), image, ...current.slice(index)]);
            setError(deleteError.message);
            return;
        }

        let { error: storageError } = await supabase.storage.from(BUCKET_NAME).remove([image.storagePath]);
        if (storageError) {
            // one more try, so the file does not stay in storage taking space
            ({ error: storageError } = await supabase.storage.from(BUCKET_NAME).remove([image.storagePath]));
        }
        if (storageError) console.warn('Could not delete the image file from storage:', image.storagePath, storageError.message);
    }

    // One scale for the whole board keeps every image's size and position in proportion on any screen.
    const boardScale = canvasSize.width && canvasSize.height
        ? Math.min(1, canvasSize.width / BOARD_REF_WIDTH, canvasSize.height / BOARD_REF_HEIGHT)
        : 1;

    function handlePinchPointerDown(event: ReactPointerEvent<HTMLDivElement>, image: VisionImage, box: { x: number; y: number; width: number; height: number }) {
        if (event.pointerType !== 'touch' || image.pending) return;
        touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touchPointersRef.current.size !== 2) return;
        const [first, second] = Array.from(touchPointersRef.current.values());
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        if (distance < 10) return;
        const minScale = Math.max(Math.round(96 * boardScale) / box.width, Math.round(88 * boardScale) / box.height);
        const maxScale = Math.min((canvasSize.width - 16) / box.width, (canvasSize.height - 16) / box.height);
        const element = event.currentTarget.closest('.vision-image') as HTMLElement | null;
        if (!element) return;
        pinchStartRef.current = { id: image.id, distance, ...box, element, minScale, maxScale: Math.max(minScale, maxScale) };
        setPinchingId(image.id);
    }

    function handlePinchPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
        if (!touchPointersRef.current.has(event.pointerId)) return;
        touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const start = pinchStartRef.current;
        if (!start || touchPointersRef.current.size < 2) return;
        const [first, second] = Array.from(touchPointersRef.current.values());
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        const scale = Math.min(start.maxScale, Math.max(start.minScale, distance / start.distance));
        // no rounding while the fingers move (rounding makes the image jump by a pixel); it is rounded once when saved
        const width = start.width * scale;
        const height = start.height * scale;
        // the image grows and shrinks around its own centre and never leaves the board
        const x = Math.max(8, Math.min(start.x + (start.width - width) / 2, canvasSize.width - width - 8));
        const y = Math.max(8, Math.min(start.y + (start.height - height) / 2, canvasSize.height - height - 8));
        pinchLatestRef.current = { id: start.id, x, y, width, height };
        // written straight to the element (no React re-render on every move), so the pinch stays smooth
        start.element.style.width = `${width}px`;
        start.element.style.height = `${height}px`;
        start.element.style.transform = `translate(${x}px, ${y}px)`;
    }

    function handlePinchPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
        if (!touchPointersRef.current.delete(event.pointerId)) return;
        if (touchPointersRef.current.size >= 2) return;
        const latest = pinchLatestRef.current;
        if (pinchStartRef.current) { lastPinchEndRef.current = Date.now(); setPinchingId(null); }
        pinchStartRef.current = null;
        pinchLatestRef.current = null;
        if (latest) {
            void updateImageSize(latest.id, Math.round(latest.width / boardScale), Math.round(latest.height / boardScale), Math.round(latest.x / boardScale), Math.round(latest.y / boardScale));
        }
    }

    return (
        <main
            onPointerDown={handleBackgroundPointerDown}
            className="vision-home-theme relative grid h-dvh w-full max-w-full max-h-dvh min-h-0 grid-rows-[minmax(0,1fr)] gap-[6px] overflow-hidden sm:px-6 sm:py-2 lg:pb-[80px]"
            style={{ backgroundImage: `url(${paperBackground})`, ...(sidebarInset ? { paddingLeft: sidebarInset + 32 } : {}) }}
        >

            <section className="relative mx-auto flex min-h-0 w-full max-w-[620px] overflow-visible flex-col gap-[6px] pb-[60px] lg:pb-0 lg:max-w-[1020px]">
                <header className="vision-header flex shrink-0 flex-nowrap items-center gap-3 sm:px-7 sm:py-4 lg:min-h-[62px] lg:px-4 lg:py-1">
                    <button type="button" onClick={() => setSidebarOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-2xl border-2 border-[#f5c4d5] bg-[#fffafa] text-[#c96f91] shadow-sm lg:hidden" aria-label="Open sidebar"><Menu className="size-5" /></button>

                    {/* Pinned to the screen, not to the page layout, so the Add button sits in the same spot on every page.
                        Use this exact wrapper class on the other pages; change the numbers here to move it everywhere. */}
                    <div className="fixed right-3 top-3 z-30 lg:right-6 lg:top-[30px]">
                        <AddButton
                            onClick={openFilePicker}
                            loading={isUploading}
                            ariaLabel="Add image"
                            className="vision-quick-add"
                        />
                    </div>
                </header>

                <input ref={fileInputRef} className="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleImagesChange} />
                {error && <p role="alert" className="mb-4 rounded-xl bg-red-100 px-4 py-3 text-sm font-semibold text-red-900">{error}</p>}

                <div className="vision-layout block min-h-0 flex-1">
                    {sidebarOpen && <button type="button" onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-40 bg-[#3a222c]/35 backdrop-blur-sm lg:hidden" aria-label="Close sidebar" />}
                    <SharedSidebar
                        activePage="vision-board"
                        open={sidebarOpen}
                        close={() => setSidebarOpen(false)}
                    />


                    <section
                        ref={canvasRef} className="vision-canvas relative h-full min-h-0 overflow-visible pb-14 sm:pb-12"
                    >
                        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] opacity-40" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.2) 1px,transparent 1px),linear-gradient(90deg,rgba(126,89,97,.045) 1px,transparent 1px)', backgroundSize: '34px 34px' }} />
                        <VisionEnvelope imageSrc={heartEnvelope} noteImageSrc={reflectionNote} />
                        {images.length === 0 ? (!hasLoaded ? null : (
                            <button type="button" onClick={openFilePicker} className="empty-vision-state group relative flex h-full min-h-0 w-full flex-col items-center justify-center px-6 text-center">
                                <span className="empty-vision-art">
                                    <span className="empty-vision-title-wrap">
                                        <svg className="empty-vision-star" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4.5l5.4 13.2 14.2 1-10.9 9.3 3.5 13.9L24 34.2 11.8 41.9l3.5-13.9L4.4 18.7l14.2-1Z" /></svg>
                                        <strong className="empty-vision-title">Your vision<br />starts here...</strong>
                                    </span>
                                    <span className="empty-vision-copy-wrap">
                                        <svg className="empty-vision-dashes" viewBox="0 0 30 34" aria-hidden="true"><path d="M5 9l9-5M3 22l11-6" /></svg>
                                        <span className="empty-vision-copy">Fill this space with the dreams, goals,<br className="hidden sm:block" /> and moments you want to live.</span>
                                    </span>
                                    {/* bouncing upload sign: shows that pictures are added here (the whole empty area opens the picker) */}
                                    <span className="empty-vision-upload" aria-hidden="true"><svg viewBox="0 0 100 100"><path d="M39 12H61V46H77L50 76L23 46H39Z" fill="#a8a3a7" stroke="#a8a3a7" strokeWidth="6" strokeLinejoin="round" /><rect x="22" y="85" width="56" height="8" rx="4" fill="#a8a3a7" /></svg><span>Upload</span></span>
                                </span>
                            </button>
                        )) : (
                            <div className="absolute inset-0 isolate overflow-hidden rounded-[inherit]">
                                {images.map((image) => {
                                    const selected = selectedImageId === image.id;
                                    const hasCanvas = canvasSize.width > 0 && canvasSize.height > 0;
                                    const displayWidth = Math.round(image.width * boardScale);
                                    const displayHeight = Math.round(image.height * boardScale);
                                    const displayX = hasCanvas ? Math.max(8, Math.min(Math.round(image.x * boardScale), canvasSize.width - displayWidth - 8)) : image.x;
                                    const displayY = hasCanvas ? Math.max(8, Math.min(Math.round(image.y * boardScale), canvasSize.height - displayHeight - 8)) : image.y; return (
                                        <Rnd
                                            key={image.viewKey ?? image.id}
                                            bounds="parent"
                                            dragHandleClassName="image-drag-area"
                                            cancel=".image-action"
                                            size={{ width: displayWidth, height: displayHeight }}
                                            position={{ x: displayX, y: displayY }}
                                            maxWidth={hasCanvas ? canvasSize.width - 16 : undefined}
                                            maxHeight={hasCanvas ? canvasSize.height - 16 : undefined}
                                            minWidth={Math.round(96 * boardScale)}
                                            minHeight={Math.round(88 * boardScale)}
                                            disableDragging={isArchive || !selected || image.pending || pinchingId === image.id}
                                            onDragStart={() => { focusImage(image); bringImageToFront(image.id); }}
                                            // returning false cancels the one-finger drag while two fingers are pinching
                                            onDrag={() => (pinchStartRef.current ? false : undefined)}
                                            onDragStop={(_event, data) => {
                                                // a finger that was dragging before the pinch started must not overwrite the pinched size/position
                                                if (pinchStartRef.current || Date.now() - lastPinchEndRef.current < 400) return;
                                                void updateImagePosition(image.id, Math.round(data.x / boardScale), Math.round(data.y / boardScale));
                                            }}
                                            onResizeStart={() => { focusImage(image); bringImageToFront(image.id); }}
                                            onResizeStop={(_event, _direction, element, _delta, position) => { void updateImageSize(image.id, Math.round(element.offsetWidth / boardScale), Math.round(element.offsetHeight / boardScale), Math.round(position.x / boardScale), Math.round(position.y / boardScale)); }}
                                            enableResizing={!isArchive && selected && !image.pending ? { top: false, right: false, bottom: false, left: false, topLeft: true, topRight: true, bottomLeft: true, bottomRight: true } : false}
                                            style={{ zIndex: image.zIndex, willChange: arrangementMode ? 'transform' : 'auto' }}
                                            resizeHandleComponent={selected && !image.pending ? RESIZE_HANDLES : undefined}
                                            className={`vision-image border-4 bg-white ${selected ? 'border-[#c77d99]' : 'border-white'}`}
                                        >
                                            <div
                                                className="group relative h-full w-full"
                                                onPointerDown={(event) => { focusImage(image); bringImageToFront(image.id); handlePinchPointerDown(event, image, { x: displayX, y: displayY, width: displayWidth, height: displayHeight }); }}
                                                onPointerMove={handlePinchPointerMove}
                                                onPointerUp={handlePinchPointerEnd}
                                                onPointerCancel={handlePinchPointerEnd}
                                            >
                                                <div className={`image-drag-area h-full w-full ${selected ? 'touch-none cursor-grab' : 'cursor-default'} overflow-hidden rounded-xl bg-[#f8eeeb] active:cursor-grabbing`}><img src={image.previewUrl} alt={image.name} decoding="async" className={`pointer-events-none h-full w-full object-contain transition-opacity ${image.pending ? 'opacity-70' : 'opacity-100'}`} draggable={false} /></div>
                                                {!image.pending && (
                                                    <button type="button" onClick={(event) => { event.stopPropagation(); void removeImage(image.id); }} className={`image-action absolute right-2 top-2 grid size-9 place-items-center rounded-full transition hover:scale-105 ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} aria-label={`Remove ${image.name}`}><Trash2 className="size-4" /></button>
                                                )}
                                            </div>
                                        </Rnd>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>
            </section>

            <section className="continue-section fixed bottom-[calc(clamp(.45rem,1vh,.8rem)+clamp(.55rem,1.2vh,.9rem)+env(safe-area-inset-bottom))] left-1/2 z-[65] flex -translate-x-1/2 justify-center lg:left-[calc(268px+(100vw-268px)/2)]" style={continueLeft !== null ? { left: continueLeft } : undefined}>
                <ContinueButton onClick={() => navigate('/month')} />
            </section>

            <style>{`
                /* No page scroll on the Vision board (the rule disappears when the page is left) */
                html, body, #root { height:100%; overflow:hidden !important; overscroll-behavior:none; }
                .vision-home-theme {
                    isolation:isolate;
                    background-color:#fbf2f0;
                    background-repeat:no-repeat;
                    background-position:center top;
                    background-size:cover;
                    color:#75485b;
                }
                .vision-header button {
                    box-shadow:-5px -5px 12px rgba(255,255,255,.9),6px 6px 14px rgba(205,120,150,.20);
                    transition:transform .2s ease,box-shadow .2s ease;
                }
                .vision-header button:hover { transform:translateY(-2px); }
                .vision-header button:active { transform:translateY(0); box-shadow:inset 3px 3px 8px rgba(175,91,123,.2),inset -3px -3px 8px rgba(255,255,255,.85); }
                .vision-image {
                    border-radius:22px!important;
                    box-shadow:-7px -7px 18px rgba(255,255,255,.78),9px 10px 24px rgba(143,77,103,.24)!important;
                    transition:box-shadow .2s ease,border-color .2s ease;
                }
                .vision-image .image-action {
                    color:#9b5d77!important;
                    background:#fff9fb!important;
                    box-shadow:-4px -4px 10px rgba(255,255,255,.92),5px 5px 12px rgba(168,94,122,.24)!important;
                }
                .vision-home-theme button:focus-visible {
                    outline:3px solid rgba(155,93,119,.48)!important;
                    outline-offset:3px!important;
                }
                /* Same frame look as the Month and Home pages. */
                .vision-canvas { background:rgba(255,255,255,.2)!important; border:1px solid rgba(255,255,255,.7)!important; border-radius:32px!important; box-shadow:0 18px 45px rgba(91,39,52,.12)!important; }
                @media (max-width:639px) {
                    .vision-home-theme { padding:6px 8px; }
                    .vision-header { gap:8px; padding:2px 4px; }
                    .empty-vision-state { padding:12px 16px; }
                }
                @media (prefers-reduced-motion:reduce) {
                    .vision-home-theme *, .vision-home-theme *::before, .vision-home-theme *::after { transition-duration:.01ms!important; animation-duration:.01ms!important; }
                }
            `}</style>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Chewy&family=Gaegu:wght@400;700&display=swap');
                /* Empty-state: handwritten pink title with doodles (heart, star, dashes). Colour = the heart next to "My 2026 Vision". */
                .empty-vision-art {
                    --vt: clamp(2.4rem, min(5.5vw, 11vh), 5.25rem);
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    box-sizing: border-box;
                    max-width: 100%;
                    padding: .4em calc(var(--vt) * .3) 0;
                }
                .empty-vision-title {
                    color: #c96f91 !important;
                    font-family: "Chewy", "Segoe Script", cursive !important;
                    font-size: var(--vt) !important;
                    font-weight: 400 !important;
                    line-height: 1 !important;
                    letter-spacing: .005em !important;
                    white-space: normal !important;
                    transform: rotate(-2.5deg);
                    text-shadow: none !important;
                    display: block;
                    transition: transform .28s ease;
                }
                .empty-vision-state:hover .empty-vision-title,
                .empty-vision-state:focus-visible .empty-vision-title {
                    transform: rotate(-2.5deg) translateY(-3px) scale(1.025) !important;
                }
                .empty-vision-title-wrap { position: relative; display: inline-block; }
                .empty-vision-copy-wrap { position: relative; display: block; max-width: 100%; margin-top: .9rem; padding-left: calc(var(--vt) * .5); box-sizing: border-box; }
                .empty-vision-copy {
                    color: #3f3036 !important;
                    font-family: "Gaegu", "Segoe Print", "Bradley Hand", cursive !important;
                    font-size: clamp(1rem, min(1.7vw, 3.2vh), 1.5rem) !important;
                    font-weight: 400 !important;
                    line-height: 1.35 !important;
                    letter-spacing: 0 !important;
                    transform: rotate(-2deg);
                    display: block;
                    max-width: 650px;
                    margin-top: 0 !important;
                    transition: transform .28s ease;
                }
                .empty-vision-state:hover .empty-vision-copy,
                .empty-vision-state:focus-visible .empty-vision-copy { transform: rotate(-2deg) translateY(-2px); }
                .empty-vision-star,
                .empty-vision-dashes {
                    position: absolute;
                    fill: none;
                    stroke: #d7839d;
                    stroke-width: 2.6;
                    stroke-linecap: round;
                    stroke-linejoin: round;
                    pointer-events: none;
                }
                .empty-vision-star { width: calc(var(--vt) * .5); height: calc(var(--vt) * .5); right: calc(var(--vt) * -.34); top: calc(var(--vt) * -.22); transform: rotate(10deg); }
                .empty-vision-dashes { width: calc(var(--vt) * .4); height: calc(var(--vt) * .44); left: 0; top: 42%; stroke: #3f3036; stroke-width: 2.4; }
                .empty-vision-upload {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    flex: 0 0 auto;
                    margin-top: clamp(.9rem, 2.4vh, 1.5rem);
                    color: #8b8589;
                    font-family: "Chewy", "Segoe Script", cursive;
                    font-size: clamp(1.1rem, 3vh, 1.45rem);
                    line-height: 1.2;
                    letter-spacing: .05em;
                    animation: emptyVisionUpload 1.5s ease-in-out infinite;
                }
                .empty-vision-upload svg { width: clamp(42px, 7vh, 58px); height: clamp(42px, 7vh, 58px); }
                @keyframes emptyVisionUpload { 0%, 100% { transform: translateY(5px); } 50% { transform: translateY(-9px); } }
                @media (prefers-reduced-motion: reduce) {
                    .empty-vision-upload { animation: none; }
                    .heart-seal { animation:none; }
                    .reflection-intro-backdrop, .reflection-intro-stage, .reflection-intro-note { animation-duration:.01ms; animation-delay:0ms; }

                    .empty-vision-title, .empty-vision-copy { transform: rotate(-2.5deg) !important; transition: none !important; }
                }
            `}</style>
        </main>
    );
}