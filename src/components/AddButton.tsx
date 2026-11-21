import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';

type AddButtonProps = {
    onClick: () => void;
    label?: string;
    loading?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    className?: string;
};

export function AddButton({
    onClick,
    label = 'Add',
    loading = false,
    disabled = false,
    ariaLabel = 'Add',
    className = '',
}: AddButtonProps) {
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    if (!mounted) return null;

    return createPortal(
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || loading}
            aria-label={ariaLabel}
            className={`fixed right-4 top-[calc(1rem+env(safe-area-inset-top))] z-[220] flex h-8 shrink-0 items-center gap-1 rounded-full border border-[#e790ae]/60 bg-gradient-to-r from-[#fffafa] via-[#fce8ef] to-[#fffafa] px-2.5 text-[11px] font-semibold text-[#8f4f69] shadow-[0_6px_16px_rgba(201,111,145,.18)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_22px_rgba(214,120,155,.3)] focus:outline-none focus:ring-2 focus:ring-[#e790ae]/45 disabled:pointer-events-none disabled:opacity-60 sm:h-9 sm:px-3 sm:text-xs ${className}`}
        >
            <Plus className="size-3.5 sm:size-4" aria-hidden="true" />
            <span>{loading ? '...' : label}</span>
        </button>,
        document.body,
    );
}
