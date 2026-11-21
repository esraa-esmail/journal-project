import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { VisionReflectionFlow } from './VisionReflectionFlow';

console.info('[VisionEnvelope] layout v5 loaded');

type VisionEnvelopeProps = {
    imageSrc: string;
    noteImageSrc: string;
};

export function VisionEnvelope({ imageSrc, noteImageSrc }: VisionEnvelopeProps) {
    const [open, setOpen] = useState(false);

    const openedAt = useRef(0);
    const [clearSignal, setClearSignal] = useState(0);
    const [paper, setPaper] = useState<{ top: number; bottom: number } | null>(null);
    const noteImageRef = useRef<HTMLImageElement>(null);
    const alphaRef = useRef<{ src: string; ctx: CanvasRenderingContext2D; width: number; height: number } | null>(null);

    function openPreview(event: ReactPointerEvent<HTMLButtonElement>) {
        event.stopPropagation();
        openedAt.current = Date.now();
        setOpen(true);
    }

    function getAlphaCtx(img: HTMLImageElement) {
        if (!alphaRef.current || alphaRef.current.src !== img.currentSrc) {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return null;
            ctx.drawImage(img, 0, 0);
            alphaRef.current = { src: img.currentSrc, ctx, width: canvas.width, height: canvas.height };
        }
        return alphaRef.current;
    }

    // true when the point is on a visible (non-transparent) pixel of the pink paper image
    function isOnPaper(x: number, y: number) {
        const img = noteImageRef.current;
        if (!img || !img.complete || !img.naturalWidth) return false;
        const rect = img.getBoundingClientRect();
        const u = (x - rect.left) / rect.width;
        const v = (y - rect.top) / rect.height;
        if (u < 0 || u > 1 || v < 0 || v > 1) return false;
        try {
            const alpha = getAlphaCtx(img);
            if (!alpha) return false;
            const px = Math.min(alpha.width - 1, Math.floor(u * alpha.width));
            const py = Math.min(alpha.height - 1, Math.floor(v * alpha.height));
            return alpha.ctx.getImageData(px, py, 1, 1).data[3] > 128;
        } catch {
            return false;
        }
    }

    // find where the pink paper really starts and ends inside the picture (as fractions of its height),
    // so the text area and the button sit on the paper whatever the screen size
    function measurePaper() {
        const img = noteImageRef.current;
        if (!img || !img.complete || !img.naturalWidth) return;
        try {
            const alpha = getAlphaCtx(img);
            if (!alpha) return;
            const { ctx, width, height } = alpha;
            const data = ctx.getImageData(0, 0, width, height).data;
            const opaque = (x: number, y: number) => data[(y * width + x) * 4 + 3] > 128;
            let bottom = 1;
            let top = 0;
            for (let i = 0; i <= 20; i++) {
                const x = Math.floor(width * (0.3 + (0.4 * i) / 20));
                let y = height - 1;
                while (y > 0 && !opaque(x, y)) y--;
                bottom = Math.min(bottom, y / height);
            }
            for (let i = 0; i <= 8; i++) {
                const x = Math.floor(width * (0.52 + (0.16 * i) / 8));
                let y = 0;
                while (y < height - 1 && !opaque(x, y)) y++;
                top = Math.max(top, y / height);
            }
            if (bottom > top + 0.2) setPaper({ top, bottom });
        } catch {
            /* picture not readable: the default positions in the CSS are used */
        }
    }

    useEffect(() => {
        if (!open) return;
        const img = noteImageRef.current;
        if (!img) return;
        if (img.complete) measurePaper();
        else img.addEventListener('load', measurePaper, { once: true });
    }, [open]);

    // text starts under the tape (about 6% of the picture below the paper's top edge) and ends 6px above the paper's bottom edge
    const contentStyle = paper
        ? { top: `${(paper.top + 0.085) * 100}%`, bottom: `calc(${(1 - paper.bottom) * 100}% + 6px)` }
        : undefined;

    // ask the questions flow to un-select the current answer, and drop focus
    function clearAnswer() {
        setClearSignal((n) => n + 1);
        (document.activeElement as HTMLElement | null)?.blur();
    }

    // click on the dimmed background: on the paper picture = empty space inside it, off the picture = close
    function closePreview(event: ReactMouseEvent<HTMLButtonElement>) {
        // ignore the click that belongs to the tap which just opened the envelope
        if (Date.now() - openedAt.current < 400) return;
        if (isOnPaper(event.clientX, event.clientY)) {
            clearAnswer();
            return;
        }
        setOpen(false);
    }

    function clearFocusedAnswer(event: ReactPointerEvent<HTMLElement>) {
        const target = event.target as HTMLElement;
        if (target.closest('button, textarea, input, a')) return;

        event.stopPropagation();
        clearAnswer();
    }

    return (
        <>
            <button type="button" onPointerDown={openPreview} className="vision-heart-fountain" aria-label="Open a moment for yourself">
                <span className="heart-seal">
                    <img src={imageSrc} alt="" />
                    <span className="heart-envelope-label">Hey, you!<br />Tap here ♡</span>
                </span>
            </button>

            {open && createPortal(
                <div className="reflection-intro-overlay" role="dialog" aria-modal="true" aria-labelledby="reflection-intro-title">
                    <button type="button" className="reflection-intro-backdrop" onClick={closePreview} aria-label="Close" />
                    <div className="reflection-intro-stage" onClick={(event) => event.stopPropagation()}>
                        <div className="reflection-intro-envelope" aria-hidden="true"><img src={imageSrc} alt="" /></div>
                        <section className="reflection-intro-note">
                            <img ref={noteImageRef} className="reflection-intro-note-image" src={noteImageSrc} alt="" aria-hidden="true" />
                            <div className="reflection-intro-note-content" style={contentStyle} onPointerDown={clearFocusedAnswer}>
                                <div className="reflection-flow-shell"><VisionReflectionFlow onFinish={() => setOpen(false)} clearSignal={clearSignal} /></div>
                            </div>
                        </section>
                    </div>
                </div>,
                document.body
            )}

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Cherry+Bomb+One&family=Caveat:wght@600;700&family=Cairo:wght@500;600&family=Nunito:wght@600;700&family=Indie+Flower&family=Cormorant+Garamond:ital,wght@1,600;1,700&display=swap');
                .vision-heart-fountain{position:absolute;right:-12px;bottom:-54px;z-index:30;width:112px;height:170px;overflow:visible;border:0;background:transparent;padding:0;cursor:pointer}
                .heart-seal{position:absolute;right:6px;bottom:0;display:grid;width:145px;height:136px;place-items:center;filter:drop-shadow(0 7px 10px rgba(168,82,111,.22));transform:rotate(-8deg);animation:heartSealPulse 2.7s ease-in-out infinite}
                .heart-seal img{width:100%;height:100%;display:block;object-fit:contain}.heart-envelope-label{position:absolute;left:46%;top:37%;width:82px;transform:translate(-50%,-50%) rotate(-2deg);color:#fff;font-family:"Segoe Print","Bradley Hand",cursive;font-size:14px;font-weight:800;line-height:1.08;text-align:center;text-shadow:0 1px 3px rgba(116,70,83,.42);z-index:2}
                @keyframes heartSealPulse{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(-5deg) scale(1.08)}}
                .vision-heart-fountain:focus-visible{outline:3px solid rgba(201,111,145,.55);outline-offset:4px;border-radius:24px}
                .reflection-intro-overlay{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:16px;isolation:isolate}.reflection-intro-backdrop{position:absolute;inset:0;border:0;background:rgba(69,37,49,.4);backdrop-filter:blur(8px);animation:introFadeIn .3s ease both}.reflection-intro-stage{position:relative;pointer-events:none;width:min(98vw,calc(75vh * 1.5 + 56px));height:calc(75vh + 56px);display:flex;align-items:center;justify-content:center;opacity:0;transform:translate(34vw,42vh) scale(.25) rotate(-8deg);animation:introEnvelopeCenter .65s cubic-bezier(.2,.85,.2,1) forwards}.reflection-intro-envelope{position:absolute;left:50%;top:54%;z-index:3;width:min(72vw,330px);transform:translate(-50%,-50%) rotate(10deg);filter:drop-shadow(0 18px 28px rgba(79,43,57,.28));animation:introEnvelopeHide .22s .92s ease forwards}.reflection-intro-envelope img{display:block;width:100%;height:auto}.reflection-intro-note{position:absolute;left:50%;top:50%;z-index:5;width:min(92vw,780px,calc(78vh * 1.345));height:min(68.4vw,580px,78vh);container-type:size;overflow:visible;border-radius:18px;color:#75485b;text-align:center;opacity:0;transform:translate(-50%,70px) scale(.72) rotate(0deg);animation:introNoteOut .58s .48s cubic-bezier(.18,.85,.24,1) forwards}.reflection-intro-note-image{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:fill;object-position:center;transform:none;pointer-events:none;filter:drop-shadow(0 24px 38px rgba(76,42,54,.24))}.reflection-intro-note-content{position:absolute;left:10%;right:20%;top:32%;bottom:20%;z-index:2;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:12px}.reflection-intro-note-content:has(.reflection-cta-fixed),.reflection-intro-note-content:has(.reflection-welcome-title){justify-content:center;padding:0}.reflection-intro-note h2{margin:0;font-size:clamp(1.3rem,2.4vw,1.75rem);line-height:1.15}.reflection-intro-note h2:not(.reflection-welcome-title){font-family:"Cormorant Garamond",Georgia,serif !important;font-style:italic !important;font-weight:700 !important}.reflection-intro-note h2.reflection-welcome-title{display:flex;flex-direction:column;align-items:center;width:100%;margin:0 auto;text-align:center;font-family:"Cherry Bomb One","Caveat",cursive;font-style:normal;font-weight:400;color:#8a4f62;letter-spacing:.5px;font-size:clamp(3.2rem,6vw,5rem);line-height:1.1;text-shadow:0 2px 6px rgba(143,86,109,.18)}.reflection-welcome-line{display:block;white-space:nowrap}.reflection-welcome-line-one,.reflection-welcome-line-two,.reflection-welcome-line-three{margin-left:0}.reflection-intro-ready{position:relative;margin-top:22px;min-width:130px;border:1px solid #75485b;border-radius:999px;background:linear-gradient(135deg,#8f566d,#75485b);padding:9px 20px;color:#fffaf8;font-size:13.5px;font-weight:700;box-shadow:0 10px 24px rgba(117,72,91,.28);transition:transform .2s ease,box-shadow .2s ease}.reflection-intro-ready:hover{transform:translateY(-2px);box-shadow:0 14px 28px rgba(117,72,91,.34)}.reflection-intro-ready.reflection-cta-fixed{position:absolute;left:0;right:0;bottom:-70px;margin:0 auto;width:max-content}
                .reflection-flow-shell{width:100%;flex-shrink:0;display:flex;min-height:0;flex-direction:column;align-items:center}.reflection-ar{margin:4px 0 0;direction:rtl;font-family:"Cairo","Segoe UI",Tahoma,sans-serif;font-weight:500;font-size:13px;line-height:1.5}.reflection-options{width:100%;flex-shrink:0;--cols:2;--gap:clamp(12px,2.2cqw,20px);display:flex;flex-wrap:wrap;justify-content:center;align-content:flex-start;gap:var(--gap);margin-top:clamp(12px,2.4cqw,22px);padding:8px 12px 24px;max-height:38cqh;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#c99aab transparent}.reflection-option{position:relative;width:calc((100% - (var(--cols) - 1) * var(--gap)) / var(--cols));min-height:clamp(64px,10cqw,88px);border:0;border-radius:16px;background:linear-gradient(145deg,#f8e2da,#f1cdc1);padding:10px 16px;animation:optionFly .6s cubic-bezier(.2,.9,.25,1.1) backwards;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#75485b;box-shadow:0 3px 6px rgba(100,52,72,.32),0 12px 24px rgba(100,52,72,.5);transition:transform .18s ease,border-color .18s ease,background .18s ease,box-shadow .18s ease}.reflection-option:hover{transform:translateY(-3px);background:linear-gradient(145deg,#fbe9e2,#f4d3c8);box-shadow:0 4px 8px rgba(100,52,72,.36),0 16px 30px rgba(100,52,72,.58)}.reflection-option:focus-visible{outline:3px solid rgba(173,99,128,.24);outline-offset:2px}.reflection-option strong{display:block;font-family:"Nunito","Segoe UI",system-ui,sans-serif;font-size:clamp(13px,2.1cqw,18px);font-weight:700;line-height:1.35}.reflection-option span{display:block;margin-top:3px;direction:rtl;font-family:"Cairo","Segoe UI",Tahoma,sans-serif;font-size:clamp(12px,1.85cqw,16px);font-weight:500;line-height:1.45}.reflection-option.selected{transform:translateY(-2px);background:linear-gradient(145deg,#f0b9ac,#f7d3c8);box-shadow:0 3px 6px rgba(100,52,72,.3),0 14px 28px rgba(100,52,72,.52)}.reflection-option.selected::after{content:"✓";position:absolute;top:8px;right:9px;display:grid;width:20px;height:20px;place-items:center;border-radius:50%;background:#8f566d;color:#fff;font-size:12px;font-weight:800}.reflection-textarea{width:100%;min-height:110px;margin-top:12px;resize:vertical;border:1px solid #ddb6c5;border-radius:15px;background:#fffafa;padding:12px;color:#75485b;outline:none}.reflection-topline{position:absolute;top:50%;left:-84px;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;color:#9c657b;font-size:11px;z-index:3}.reflection-back{display:grid;width:50px !important;height:50px !important;place-items:center;border:0 !important;border-radius:0 !important;background:transparent !important;box-shadow:none !important;color:#fff !important;font-size:40px;line-height:1;filter:drop-shadow(0 2px 4px rgba(100,52,72,.55));transition:transform .18s ease}.reflection-back:hover{transform:translateX(-4px)}.reflection-back svg{width:40px;height:40px;stroke-width:2.6;color:#fff;stroke:#fff}.reflection-text-button{margin-top:9px;border:0;background:transparent;color:#87556a;text-decoration:underline}.reflection-error{margin:7px 0 0;color:#a33b51;font-size:11px}.reflection-closing-ar{margin-top:14px;font-size:15px}.reflection-intro-note h2.reflection-closing-title{font-size:clamp(2.4rem,4.6vw,3.7rem)}
                @keyframes optionFly{0%{opacity:0;transform:translate(var(--fx,-70px),90px) scale(.55) rotate(var(--fr,-14deg))}70%{opacity:1}100%{opacity:1;transform:none}}.reflection-option:nth-child(odd){--fx:-70px;--fr:-14deg}.reflection-option:nth-child(even){--fx:70px;--fr:14deg}.reflection-option:nth-child(1){animation-delay:.10s}.reflection-option:nth-child(2){animation-delay:.17s}.reflection-option:nth-child(3){animation-delay:.24s}.reflection-option:nth-child(4){animation-delay:.31s}.reflection-option:nth-child(5){animation-delay:.38s}.reflection-option:nth-child(6){animation-delay:.45s}.reflection-option:nth-child(7){animation-delay:.52s}.reflection-option:nth-child(8){animation-delay:.59s}.reflection-option:nth-child(9){animation-delay:.66s}.reflection-option:nth-child(10){animation-delay:.73s}.reflection-option:nth-child(11){animation-delay:.80s}.reflection-option:nth-child(12){animation-delay:.87s}
                @keyframes introFadeIn{from{opacity:0}to{opacity:1}}@keyframes introEnvelopeCenter{to{opacity:1;transform:translate(0,0) scale(1) rotate(0deg)}}@keyframes introEnvelopeHide{to{opacity:0;visibility:hidden}}@keyframes introNoteOut{0%{opacity:0;transform:translate(-50%,70px) scale(.72) rotate(0deg)}100%{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(0deg)}}
                @media(min-width:640px){.reflection-options:has(>:nth-child(5)){--cols:3;--gap:clamp(8px,1.4cqw,12px);max-height:33cqh}.reflection-options:has(>:nth-child(5)) .reflection-option{min-height:clamp(48px,7cqw,60px);padding:7px 10px}.reflection-options:has(>:nth-child(5)) .reflection-option strong{font-size:clamp(11px,1.5cqw,14px)}.reflection-options:has(>:nth-child(5)) .reflection-option span{font-size:clamp(10px,1.3cqw,12.5px)}.reflection-intro-note-content:has(.reflection-options>:nth-child(5)) h2{font-size:clamp(1.1rem,2.1vw,1.5rem)}}
                @media(max-width:639px){.vision-heart-fountain{right:-12px;bottom:-44px;width:112px;height:170px;transform:scale(.88);transform-origin:right bottom}.reflection-intro-overlay{padding:10px}.reflection-intro-stage{width:100%;height:calc(75vh + 50px)}.reflection-intro-envelope{top:55%;width:min(78vw,300px);transform:translate(-50%,-50%) rotate(10deg)}.reflection-intro-note{top:48%;width:calc(90vw + 36px);height:calc(78vh + 10px);aspect-ratio:auto;border-radius:14px}.reflection-intro-note-content{left:10%;right:22%;justify-content:flex-start}.reflection-intro-note h2{font-size:clamp(1.15rem,5cqw,1.4rem);text-wrap:balance}.reflection-intro-note h2.reflection-welcome-title{font-size:min(3.4rem,13.5vw);line-height:1.15}.reflection-intro-note h2.reflection-closing-title{font-size:min(2.5rem,10vw)}.reflection-welcome-line-two{margin-left:0}.reflection-welcome-line-three{margin-left:0}.reflection-ar{font-size:13px}.reflection-intro-note-image{transform:none;object-fit:fill}.reflection-options{--cols:2;--gap:10px;max-height:30cqh;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#c99aab transparent}.reflection-topline{left:-46px}.reflection-back{width:40px !important;height:40px !important}.reflection-back svg{width:32px;height:32px}.reflection-option{min-height:50px;padding:6px 10px}.reflection-option strong{font-size:13px;line-height:1.3}.reflection-option span{font-size:11.5px;margin-top:2px;line-height:1.4}}
                @media(max-width:420px){.reflection-options:not(:has(>:nth-child(5))){--cols:1}.reflection-option{min-height:44px}}
                @media(max-height:600px){.reflection-options{--gap:6px;margin-top:4px;padding:4px 8px 10px}.reflection-option{min-height:34px;padding:3px 8px}.reflection-option strong{font-size:10.5px;line-height:1.25}.reflection-option span{font-size:9.5px;margin-top:1px;line-height:1.3}.reflection-ar{font-size:11px;line-height:1.35}.reflection-intro-ready{margin-top:10px;padding:7px 16px}.reflection-intro-note h2.reflection-welcome-title{font-size:min(3.5rem,14.5vw,13vh)}}
                .reflection-intro-note h2.reflection-closing-title{font-size:min(3.7rem,5.4cqw)}
                @media(prefers-reduced-motion:reduce){.reflection-option{animation:none}.heart-seal,.reflection-intro-backdrop,.reflection-intro-stage,.reflection-intro-note{animation-duration:.01ms;animation-delay:0ms}}
            `}</style>
        </>
    );
}
