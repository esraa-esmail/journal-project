import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaFacebookF } from 'react-icons/fa6';
import { FcGoogle } from 'react-icons/fc';
import { supabase } from '../../lib/supabase';

import loginPattern from './login-pattern.png';
import loginHeader from './login-header.png';
import signupHeader from './signup-header.png';

type AuthMode = 'login' | 'signup';

// only the email is remembered on this device, never the password
const LAST_EMAIL_KEY = 'journal:last-email';

function readLastEmail(): string {
    try {
        return window.localStorage.getItem(LAST_EMAIL_KEY) ?? '';
    } catch {
        return '';
    }
}

function rememberEmail(value: string) {
    try {
        window.localStorage.setItem(LAST_EMAIL_KEY, value);
    } catch {
        /* storage is not available: logging in still works */
    }
}

export function LoginPage() {
    const navigate = useNavigate();

    const [mode, setMode] = useState<AuthMode>('login');
    const [name, setName] = useState('');
    const [email, setEmail] = useState(readLastEmail);
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const isLogin = mode === 'login';

    // no page scrolling while the login page is open (it is given back when she leaves it)
    useEffect(() => {
        const elements = [document.documentElement, document.body];
        const before = elements.map((el) => ({ overflow: el.style.overflow, minWidth: el.style.minWidth }));
        elements.forEach((el) => {
            el.style.overflow = 'hidden';
            el.style.minWidth = '0';
        });
        return () => {
            elements.forEach((el, i) => Object.assign(el.style, before[i]));
        };
    }, []);

    function changeMode(nextMode: AuthMode) {
        if (nextMode === mode) return;

        setMode(nextMode);
        // a new account starts with an empty email; going back to login fills the saved one
        setEmail(nextMode === 'login' ? readLastEmail() : '');
        setError('');
        setMessage('');
        setPassword('');
        setConfirmPassword('');
        setShowPassword(false);
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        const cleanName = name.trim();
        const cleanEmail = email.trim();
        const cleanPassword = password;

        setError('');
        setMessage('');

        if (!cleanEmail || !cleanPassword) {
            setError('Please enter your email and password.');
            return;
        }

        if (!cleanEmail.includes('@')) {
            setError('Please enter a valid email address.');
            return;
        }

        if (!isLogin && !cleanName) {
            setError('Please enter your name.');
            return;
        }

        if (!isLogin && cleanPassword.length < 6) {
            setError('Your password must contain at least 6 characters.');
            return;
        }

        if (!isLogin && password !== confirmPassword) {
            setError('The passwords do not match.');
            return;
        }

        setIsLoading(true);

        try {
            if (isLogin) {
                const { error: loginError } =
                    await supabase.auth.signInWithPassword({
                        email: cleanEmail,
                        password: cleanPassword,
                    });

                if (loginError) {
                    setError(loginError.message);
                    return;
                }

                rememberEmail(cleanEmail);
                navigate('/home');
                return;
            }

            const { data, error: signupError } =
                await supabase.auth.signUp({
                    email: cleanEmail,
                    password: cleanPassword,
                    options: {
                        data: {
                            name: cleanName,
                        },
                    },
                });

            if (signupError) {
                setError(signupError.message);
                return;
            }

            rememberEmail(cleanEmail);

            if (data.session) {
                navigate('/home');
                return;
            }

            setMessage(
                'Account created. Please check your email to confirm your account, then log in.',
            );

            setMode('login');
            setName('');
            setPassword('');
            setConfirmPassword('');
            setShowPassword(false);
        } catch {
            setError('Something went wrong. Please try again.');
        } finally {
            setIsLoading(false);
        }
    }

    async function handleSocialLogin(provider: 'Google' | 'Facebook') {
        setError('');
        setMessage('');

        if (provider === 'Facebook') {
            setMessage('Facebook login will be available when we connect it later.');
            return;
        }

        const { error: oauthError } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/home`,
            },
        });

        if (oauthError) {
            setError(oauthError.message);
        }
    }

    function handleForgotPassword() {
        setError('');
        setMessage('Password recovery will be connected later.');
    }

    const fieldClass =
        'login-field flex min-h-[58px] items-center rounded-full border border-[#efe9ee] bg-[#f4f3f7] px-3 sm:min-h-[64px] sm:px-5';

    return (
        <main className="login-page relative h-[100dvh] w-full overflow-hidden bg-[#f9ecef] text-[#754c5e]">
            <section
                className="login-sheet relative mx-auto flex h-full overflow-hidden w-full max-w-[768px] items-center justify-center px-5 py-5 sm:px-20 sm:py-7"
                style={{ backgroundImage: `url(${loginPattern})` }}
            >
                <div className="login-fit w-full max-w-[560px]">
                    <div key={mode} className="auth-card w-full">
                        <img
                            src={isLogin ? loginHeader : signupHeader}
                            alt={isLogin ? 'Login' : 'Sign Up'}
                            className="hero-art mx-auto mb-2 w-[68%] max-w-[390px] select-none object-contain sm:mb-3"
                            draggable={false}
                        />

                        <strong className="welcome-message mx-auto mb-4 block max-w-[470px] text-center text-xs font-bold leading-5 text-[#805c6c] sm:text-sm sm:leading-6">
                            {isLogin
                                ? 'Welcome back. Your dreams, plans, and little wins are waiting for you.'
                                : 'Your dreams, plans, and little wins are ready to begin.'}
                        </strong>

                        <form className="space-y-3.5" onSubmit={handleSubmit} noValidate>
                            {!isLogin && (
                                <div className={fieldClass}>
                                    <span className="field-icon" aria-hidden="true">✦</span>
                                    <input
                                        id="name"
                                        className="w-full bg-transparent px-3 py-3 text-base outline-none placeholder:text-[#886879] sm:text-lg"
                                        type="text"
                                        value={name}
                                        onChange={(event) => {
                                            setName(event.target.value);
                                            setError('');
                                        }}
                                        placeholder="Your Name"
                                        autoComplete="name"
                                    />
                                </div>
                            )}

                            <div className={fieldClass}>
                                <span className="field-icon" aria-hidden="true">●</span>
                                <input
                                    id="email"
                                    className="w-full bg-transparent px-3 py-3 text-base outline-none placeholder:text-[#886879] sm:text-lg"
                                    type="email"
                                    value={email}
                                    onChange={(event) => {
                                        setEmail(event.target.value);
                                        setError('');
                                    }}
                                    placeholder="Email or Username"
                                    autoComplete="email"
                                />
                            </div>

                            <div className="relative">
                                <div className={`${fieldClass} relative z-10`}>
                                    <span className="field-icon text-xl" aria-hidden="true">▣</span>
                                    <input
                                        id="password"
                                        className="w-full bg-transparent px-3 py-3 text-base outline-none placeholder:text-[#886879] sm:text-lg"
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(event) => {
                                            setPassword(event.target.value);
                                            setError('');
                                        }}
                                        placeholder="Password"
                                        autoComplete="new-password" // asks the browser not to fill in a saved password
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((current) => !current)}
                                        className="grid size-10 shrink-0 place-items-center text-2xl text-[#95677a] transition hover:scale-110 hover:text-[#ad5276]"
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword ? '◉' : '◎'}
                                    </button>
                                </div>

                                {isLogin && (
                                    <button
                                        type="button"
                                        onClick={handleForgotPassword}
                                        className="mt-1.5 block w-full pr-2 text-right text-sm text-[#d27d9d] transition hover:text-[#ad5276]"
                                    >
                                        Forgot Password?
                                    </button>
                                )}
                            </div>

                            {!isLogin && (
                                <div className={fieldClass}>
                                    <span className="field-icon" aria-hidden="true">✓</span>
                                    <input
                                        id="confirm-password"
                                        className="w-full bg-transparent px-3 py-3 text-base outline-none placeholder:text-[#886879] sm:text-lg"
                                        type={showPassword ? 'text' : 'password'}
                                        value={confirmPassword}
                                        onChange={(event) => {
                                            setConfirmPassword(event.target.value);
                                            setError('');
                                        }}
                                        placeholder="Confirm Password"
                                        autoComplete="new-password"
                                    />
                                </div>
                            )}

                            {error && (
                                <p
                                    className="message-enter rounded-2xl bg-white/80 px-4 py-3 text-center text-sm font-semibold text-red-700"
                                    role="alert"
                                >
                                    {error}
                                </p>
                            )}

                            <button
                                className="login-button min-h-[58px] w-full rounded-full bg-[#d77fa2] px-6 text-xl font-bold text-white transition hover:-translate-y-1 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[64px]"
                                type="submit"
                                disabled={isLoading}
                            >
                                {isLoading
                                    ? isLogin
                                        ? 'Logging in...'
                                        : 'Creating account...'
                                    : isLogin
                                        ? 'Login'
                                        : 'Sign Up'}
                            </button>
                        </form>

                        <div className="social-divider my-5 flex items-center gap-4 text-sm text-[#76515f]">
                            <span className="h-[2px] flex-1 bg-[#9c6f80]" />
                            <span className="shrink-0">or continue with</span>
                            <span className="h-[2px] flex-1 bg-[#9c6f80]" />
                        </div>

                        <div className="social-actions flex justify-center gap-7">
                            <button
                                className="social-button"
                                type="button"
                                onClick={() => handleSocialLogin('Google')}
                                aria-label="Continue with Google"
                            >
                                <FcGoogle />
                            </button>

                            <button
                                className="social-button text-[#1877f2]"
                                type="button"
                                onClick={() => handleSocialLogin('Facebook')}
                                aria-label="Continue with Facebook"
                            >
                                <FaFacebookF />
                            </button>
                        </div>

                        {message && (
                            <p
                                className="message-enter mt-3 rounded-2xl bg-white/65 px-4 py-3 text-center text-xs font-semibold leading-5"
                                role="status"
                            >
                                {message}
                            </p>
                        )}

                        <p className="account-switch mt-5 text-center text-base text-[#795665]">
                            {isLogin
                                ? "Don't have an account?"
                                : 'Already have an account?'}
                            <button
                                className="ml-2 font-semibold text-[#d27d9d] transition hover:text-[#ad5276] hover:underline"
                                type="button"
                                onClick={() => changeMode(isLogin ? 'signup' : 'login')}
                            >
                                {isLogin ? 'Sign Up' : 'Login'}
                            </button>
                        </p>
                    </div>
                </div>
            </section>

            <style>{`
                /* on the login page only: the install button sits where the arrow was */
                button[aria-label="Install My Journal application"] {
                    top: 16px !important;
                    right: 16px !important;
                }

                @media (min-width: 640px) {
                    button[aria-label="Install My Journal application"] {
                        top: 28px !important;
                        right: 32px !important;
                    }
                }

                .login-sheet {
                    background-repeat: repeat;
                    background-size: 736px 223px;
                }

                .login-sheet::before {
                    content: '';
                    position: absolute;
                    inset: 0;
                    background: rgba(255, 247, 247, 0.13);
                    pointer-events: none;
                }

                .auth-card {
                    position: relative;
                    z-index: 1;
                    animation: cardEnter 0.65s cubic-bezier(0.16, 1, 0.3, 1) both;
                }

                .hero-art {
                    display: block;
                    animation: heroFloat 3.2s ease-in-out infinite;
                    mix-blend-mode: multiply;
                }

                .welcome-message {
                    animation: welcomeEnter 0.55s 0.18s cubic-bezier(0.16, 1, 0.3, 1) both;
                    text-shadow: 0 1px 0 rgba(255, 255, 255, 0.8);
                }


                .login-field {
                    box-shadow:
                        8px 10px 0 rgba(53, 46, 51, 0.72),
                        0 3px 10px rgba(113, 70, 87, 0.12);
                    transition:
                        transform 0.22s ease,
                        box-shadow 0.22s ease,
                        background-color 0.22s ease;
                }

                .login-field:focus-within {
                    transform: translateY(-3px);
                    background-color: #ffffff;
                    box-shadow:
                        8px 13px 0 rgba(53, 46, 51, 0.72),
                        0 8px 18px rgba(113, 70, 87, 0.18);
                }

                .field-icon {
                    display: grid;
                    width: 44px;
                    height: 44px;
                    flex: 0 0 44px;
                    place-items: center;
                    border-radius: 999px;
                    background: #db83a5;
                    color: white;
                    font-size: 20px;
                    box-shadow: 0 3px 5px rgba(77, 47, 59, 0.25);
                }

                .login-button {
                    box-shadow:
                        9px 10px 0 rgba(53, 46, 51, 0.76),
                        0 6px 13px rgba(113, 70, 87, 0.14);
                }

                .login-button:hover {
                    box-shadow:
                        9px 14px 0 rgba(53, 46, 51, 0.76),
                        0 10px 20px rgba(113, 70, 87, 0.18);
                }

                .login-button:active {
                    transform: translate(5px, 6px);
                    box-shadow: 4px 4px 0 rgba(53, 46, 51, 0.76);
                }

                .social-button {
                    display: grid;
                    width: 54px;
                    height: 54px;
                    place-items: center;
                    border-radius: 999px;
                    background: linear-gradient(145deg, #ffffff, #eceff1);
                    box-shadow: 0 8px 12px rgba(69, 58, 63, 0.22);
                    font-size: 27px;
                    transition:
                        transform 0.22s ease,
                        box-shadow 0.22s ease;
                }

                .social-button:hover {
                    transform: translateY(-6px) rotate(-3deg);
                    box-shadow: 0 13px 18px rgba(69, 58, 63, 0.25);
                }

                .social-button:active {
                    transform: translateY(-1px) scale(0.96);
                }

                .message-enter {
                    animation: messageEnter 0.25s ease-out both;
                }

                .auth-card form > div {
                    opacity: 0;
                    animation: inputStack 0.58s cubic-bezier(0.16, 1, 0.3, 1) both;
                }

                .auth-card form > div:nth-of-type(1) {
                    --input-start-x: -85px;
                    animation-delay: 0.18s;
                }

                .auth-card form > div:nth-of-type(2) {
                    --input-start-x: 85px;
                    animation-delay: 0.27s;
                }

                .auth-card form > div:nth-of-type(3) {
                    --input-start-x: -85px;
                    animation-delay: 0.36s;
                }

                .auth-card form > div:nth-of-type(4) {
                    --input-start-x: 85px;
                    animation-delay: 0.45s;
                }

                @keyframes inputStack {
                    0% {
                        opacity: 0;
                        transform: translateX(var(--input-start-x, -85px)) scale(0.94);
                        filter: blur(3px);
                    }

                    72% {
                        opacity: 1;
                        transform: translateX(4px) scale(1.012);
                        filter: blur(0);
                    }

                    100% {
                        opacity: 1;
                        transform: translateX(0) scale(1);
                        filter: blur(0);
                    }
                }

                @keyframes cardEnter {
                    from {
                        opacity: 0;
                        transform: translateY(25px) scale(0.98);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0) scale(1);
                    }
                }

                @keyframes heroFloat {
                    0%, 100% {
                        transform: translateY(0) rotate(-0.5deg);
                    }
                    50% {
                        transform: translateY(-7px) rotate(0.5deg);
                    }
                }

                @keyframes welcomeEnter {
                    from {
                        opacity: 0;
                        transform: translateY(10px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                @keyframes messageEnter {
                    from {
                        opacity: 0;
                        transform: translateY(-7px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                @media (max-width: 640px) {
                    .login-sheet {
                        background-size: 620px auto;
                    }

                    .field-icon {
                        width: 40px;
                        height: 40px;
                        flex-basis: 40px;
                    }

                    .social-button {
                        width: 50px;
                        height: 50px;
                        font-size: 25px;
                    }
                }

                @media (prefers-reduced-motion: reduce) {
                    .auth-card,
                    .hero-art,
                    .welcome-message,
                    .message-enter,
                    .auth-card form > div {
                        animation: none !important;
                        opacity: 1 !important;
                        transform: none !important;
                        filter: none !important;
                    }

                    .login-field,
                    .login-button,
                    .social-button {
                        transition: none !important;
                    }
                }

                /* ---- fit the screen: every size follows the screen height, so nothing needs scrolling ---- */
                .login-page { height: 100vh !important; height: 100dvh !important; min-height: 0 !important; }
                .login-page .login-sheet { height: 100% !important; min-height: 0 !important; padding-top: 1dvh !important; padding-bottom: 1dvh !important; }
                .login-page .login-fit { position: relative; z-index: 1; max-width: 450px !important; }
                .login-page .hero-art { width: auto !important; height: clamp(64px, 19dvh, 190px) !important; max-width: 90% !important; margin-bottom: 0.6dvh !important; }
                .login-page .welcome-message { margin-bottom: 1.2dvh !important; font-size: clamp(11px, 1.8dvh, 14px) !important; line-height: 1.4 !important; }
                .login-page form > * + * { margin-top: clamp(7px, 1.5dvh, 14px) !important; }
                .login-page .login-field { min-height: 0 !important; height: clamp(42px, 7.5dvh, 60px) !important; }
                .login-page .login-field, .login-page .login-button { box-shadow: 4px 5px 0 rgba(53, 46, 51, 0.72), 0 3px 8px rgba(113, 70, 87, 0.12) !important; }
                .login-page .login-field input { min-width: 0; padding-top: 0 !important; padding-bottom: 0 !important; font-size: 16px !important; }
                .login-page .login-field button { width: 32px !important; height: 32px !important; font-size: 20px !important; }
                .login-page .field-icon { width: clamp(30px, 5.4dvh, 44px) !important; height: clamp(30px, 5.4dvh, 44px) !important; flex-basis: clamp(30px, 5.4dvh, 44px) !important; font-size: clamp(13px, 2.2dvh, 19px) !important; }
                .login-page form .relative > button { margin-top: 0.8dvh !important; font-size: 13px !important; line-height: 1.3 !important; }
                .login-page .login-button { min-height: 0 !important; height: clamp(42px, 7.5dvh, 60px) !important; font-size: clamp(15px, 2.6dvh, 20px) !important; }
                .login-page .social-divider { margin-top: 1.8dvh !important; margin-bottom: 1.4dvh !important; font-size: 13px !important; line-height: 1.3 !important; }
                .login-page .social-button { width: clamp(36px, 6.2dvh, 52px) !important; height: clamp(36px, 6.2dvh, 52px) !important; font-size: clamp(19px, 3.1dvh, 26px) !important; }
                .login-page .account-switch { margin-top: 1.4dvh !important; font-size: 14px !important; line-height: 1.3 !important; }
                .login-page .message-enter { padding-top: 0.6dvh !important; padding-bottom: 0.6dvh !important; font-size: 12px !important; line-height: 1.35 !important; }

                /* phones: keep a free strip at the top for the install button */
                @media (max-width: 640px) {
                    .login-page .login-sheet { padding: 52px 24px 2.5dvh !important; }
                    .login-page .hero-art { height: clamp(60px, 15dvh, 150px) !important; }
                }
            `}</style>
        </main>
    );
}
