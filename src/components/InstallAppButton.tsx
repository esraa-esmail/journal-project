import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{
        outcome: 'accepted' | 'dismissed';
        platform: string;
    }>;
}

const isRunningAsInstalledApp = () => {
    const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches;

    const isIosStandalone =
        'standalone' in window.navigator &&
        Boolean(
            (window.navigator as Navigator & { standalone?: boolean }).standalone,
        );

    return isStandalone || isIosStandalone;
};

export function InstallAppButton() {
    const [installPrompt, setInstallPrompt] =
        useState<BeforeInstallPromptEvent | null>(null);

    const [isInstalled, setIsInstalled] = useState(() =>
        isRunningAsInstalledApp(),
    );

    const [isInstalling, setIsInstalling] = useState(false);

    useEffect(() => {
        const displayModeQuery = window.matchMedia(
            '(display-mode: standalone)',
        );

        const handleBeforeInstallPrompt = (event: Event) => {
            event.preventDefault();

            if (isRunningAsInstalledApp()) {
                setIsInstalled(true);
                setInstallPrompt(null);
                return;
            }

            setInstallPrompt(event as BeforeInstallPromptEvent);
        };

        const handleAppInstalled = () => {
            setIsInstalled(true);
            setInstallPrompt(null);
            setIsInstalling(false);
        };

        const handleDisplayModeChange = () => {
            if (isRunningAsInstalledApp()) {
                setIsInstalled(true);
                setInstallPrompt(null);
            }
        };

        window.addEventListener(
            'beforeinstallprompt',
            handleBeforeInstallPrompt,
        );

        window.addEventListener('appinstalled', handleAppInstalled);

        displayModeQuery.addEventListener(
            'change',
            handleDisplayModeChange,
        );

        return () => {
            window.removeEventListener(
                'beforeinstallprompt',
                handleBeforeInstallPrompt,
            );

            window.removeEventListener(
                'appinstalled',
                handleAppInstalled,
            );

            displayModeQuery.removeEventListener(
                'change',
                handleDisplayModeChange,
            );
        };
    }, []);

    const handleInstall = async () => {
        if (!installPrompt || isInstalling) return;

        setIsInstalling(true);

        try {
            await installPrompt.prompt();

            const choice = await installPrompt.userChoice;

            if (choice.outcome === 'accepted') {
                setInstallPrompt(null);
            }
        } catch (error) {
            console.error('PWA installation failed:', error);
        } finally {
            setIsInstalling(false);
        }
    };

    if (isInstalled || !installPrompt) {
        return null;
    }

    return (
        <button
            type="button"
            onClick={handleInstall}
            disabled={isInstalling}
            aria-label="Install My Journal application"
            className="
        fixed bottom-4 right-3 z-[9999]
        flex min-h-11 items-center gap-2
        rounded-full border border-white/70
        bg-[#fff8fb]/95 px-4 py-2.5
        text-sm font-bold text-[#8f3f5b]
        shadow-[0_8px_28px_rgba(115,45,71,0.28)]
        backdrop-blur-md
        transition duration-200
        hover:-translate-y-0.5
        hover:bg-white
        hover:shadow-[0_12px_34px_rgba(115,45,71,0.36)]
        focus-visible:outline-none
        focus-visible:ring-4
        focus-visible:ring-[#d66b93]/35
        disabled:cursor-wait
        disabled:opacity-70
        sm:bottom-6
        sm:right-6
        sm:px-5
        sm:text-base
      "
        >
            <span
                aria-hidden="true"
                className="
          inline-block text-xl leading-none
          animate-bounce
          motion-reduce:animate-none
        "
            >
                ↓
            </span>

            <span>
                {isInstalling ? 'Installing...' : 'Install App'}
            </span>
        </button>
    );
}