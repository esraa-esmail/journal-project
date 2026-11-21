import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type ContinueButtonProps = {
    onClick: () => void;
    label?: string;
    disabled?: boolean;
    className?: string;
};

export function ContinueButton({
    onClick,
    label = 'Continue',
    disabled = false,
    className = '',
}: ContinueButtonProps) {
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    if (!mounted) return null;

    return createPortal(
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className={`group fixed bottom-[calc(.75rem+env(safe-area-inset-bottom))] left-1/2 lg:left-[calc(50%_+_138px)] z-[220] flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/70 bg-[#fff8f8]/90 px-4 py-1.5 text-xs font-semibold text-[#594249] shadow-[0_8px_22px_rgba(91,39,52,0.18)] backdrop-blur-sm transition duration-300 hover:-translate-x-1/2 hover:-translate-y-1 hover:bg-white hover:shadow-[0_12px_28px_rgba(91,39,52,0.24)] focus:outline-none focus:ring-2 focus:ring-[#b9818d]/45 disabled:pointer-events-none disabled:opacity-50 sm:gap-2 sm:px-5 sm:py-2 sm:text-sm ${className}`}
        >
            <span>{label}</span>
            <span className="text-base transition duration-300 group-hover:translate-x-1 sm:text-lg" aria-hidden="true">→</span>
        </button>,
        document.body,
    );
}
