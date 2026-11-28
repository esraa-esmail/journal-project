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

// the browser may send this before the button is on screen, so keep it as soon as the file loads
let earlyPrompt: BeforeInstallPromptEvent | null = null;

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        earlyPrompt = event as BeforeInstallPromptEvent;
    });
    window.addEventListener('appinstalled', () => {
        earlyPrompt = null;
    });
}

const isIos = () =>
    /iphone|ipad|ipod/i.test(window.navigator.userAgent) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

export function InstallAppButton() {
    const [installPrompt, setInstallPrompt] =
        useState<BeforeInstallPromptEvent | null>(() => earlyPrompt);

    const [showHelp, setShowHelp] = useState(false);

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

    // the button loads its own font, so it looks the same on every page (the login page too)
    useEffect(() => {
        const id = 'ms-chewy-font';
        if (document.getElementById(id)) return;
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Chewy&display=swap';
        document.head.appendChild(link);
    }, []);

    const handleInstall = async () => {
        if (isInstalling) return;

        // no install window from the browser: explain how to install by hand
        if (!installPrompt) {
            setShowHelp((open) => !open);
            return;
        }

        setIsInstalling(true);

        try {
            await installPrompt.prompt();

            const choice = await installPrompt.userChoice;

            // the browser allows each install window to be used only once
            earlyPrompt = null;
            setInstallPrompt(null);

            if (choice.outcome === 'accepted') {
                setShowHelp(false);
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
        <>
            <button
                type="button"
                onClick={handleInstall}
                disabled={isInstalling}
                aria-label="Install My Journal application"
                className="
  group fixed right-3 top-[60px] z-[9999]
  flex items-center gap-1
  border-0 bg-transparent p-0
  focus-visible:outline-none
  disabled:cursor-wait
  disabled:opacity-60
  sm:right-6
  sm:top-[78px]
"
            >
                {/* same soft wave as the "Track today's money" line */}
                <style>{`
                @keyframes installWave { 0%, 100% { transform: translateY(2px); } 50% { transform: translateY(-3px); } }
                .install-wave { display: inline-block; animation: installWave 3.6s cubic-bezier(.37,0,.63,1) infinite; }
                @keyframes installArrow { 0%, 100% { transform: translateY(-4px); } 50% { transform: translateY(4px); } }
                .install-arrow { display: inline-block; animation: installArrow 1.2s ease-in-out infinite; }
                @media (prefers-reduced-motion: reduce) { .install-wave, .install-arrow { animation: none; } }
            `}</style>

                {(isInstalling ? ['Installing...'] : ['Install', 'App']).map((word, index) => (
                    <span
                        key={word}
                        className="install-wave text-base font-normal tracking-wide text-[#9B3F63] [text-shadow:0_1px_2px_#fff,0_0_6px_#fff]"
                        style={{ animationDelay: `${-index * 0.45}s`, fontFamily: "'Chewy', 'Segoe Script', cursive" }}
                    >
                        {word}
                    </span>
                ))}

                <span
                    aria-hidden="true"
                    className="install-wave ml-0.5"
                    style={{ animationDelay: '-0.9s' }}
                >
                    <span
                        className="
          grid size-9 place-items-center rounded-full
          bg-[#9B3F63] text-xl font-bold leading-none text-white
          shadow-[0_8px_24px_rgba(123,48,79,0.30)]
          transition-colors duration-200
          group-hover:bg-[#7D304F]
          group-focus-visible:ring-4
          group-focus-visible:ring-[#9B3F63]/30
        "
                    >
                        <span className="install-arrow">↓</span>
                    </span>
                </span>
            </button>

            {showHelp && !installPrompt && (
                <p role="status" className="fixed right-3 top-[102px] z-[9999] m-0 max-w-[240px] rounded-2xl bg-white px-4 py-3 text-center text-xs text-[#7D304F] shadow-lg sm:right-6 sm:top-[116px]">
                    {isIos()
                        ? 'In Safari, tap Share, then “Add to Home Screen”.'
                        : 'Open your browser menu, then choose “Install app” or “Add to Home screen”.'}
                </p>
            )}
        </>
    );
}