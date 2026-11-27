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

    if (isInstalled) {
        return null;
    }

    return (
        <button
            type="button"
            onClick={handleInstall}
            disabled={isInstalling}
            aria-label="Install My Journal application"
            className="
  fixed right-3 top-4 z-[9999]
  flex min-h-11 items-center gap-2
  rounded-full
  bg-[#9B3F63] px-4 py-2.5
  text-sm font-bold text-white
  shadow-[0_8px_24px_rgba(123,48,79,0.30)]
  transition duration-200
  hover:-translate-y-0.5
  hover:bg-[#7D304F]
  hover:shadow-[0_12px_30px_rgba(123,48,79,0.38)]
  focus-visible:outline-none
  focus-visible:ring-4
  focus-visible:ring-[#9B3F63]/30
  disabled:cursor-wait
  disabled:opacity-60
  sm:right-6
  sm:top-6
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