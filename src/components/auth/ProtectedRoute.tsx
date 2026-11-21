import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';

import { supabase } from '../../lib/supabase';

type ProtectedRouteProps = {
    children: ReactNode;
};

let cachedSession: Session | null | undefined;
let sessionRequest: Promise<Session | null> | null = null;

async function getCachedSession() {
    if (cachedSession !== undefined) {
        return cachedSession;
    }

    if (!sessionRequest) {
        sessionRequest = supabase.auth
            .getSession()
            .then(({ data, error }) => {
                if (error) {
                    throw error;
                }

                cachedSession = data.session;
                return data.session;
            })
            .finally(() => {
                sessionRequest = null;
            });
    }

    return sessionRequest;
}

export function ProtectedRoute({
    children,
}: ProtectedRouteProps) {
    const [session, setSession] = useState<Session | null | undefined>(
        cachedSession,
    );

    useEffect(() => {
        let isMounted = true;

        if (cachedSession === undefined) {
            getCachedSession()
                .then((currentSession) => {
                    if (isMounted) {
                        setSession(currentSession);
                    }
                })
                .catch(() => {
                    cachedSession = null;

                    if (isMounted) {
                        setSession(null);
                    }
                });
        }

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(
            (_event, currentSession) => {
                cachedSession = currentSession;

                if (isMounted) {
                    setSession(currentSession);
                }
            },
        );

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    }, []);

    if (session === undefined) {
        return (
            <main className="grid min-h-screen place-items-center bg-[#f2afbd]">
                <div
                    className="size-8 animate-spin rounded-full border-2 border-[#674d53]/25 border-t-[#674d53]"
                    role="status"
                    aria-label="Loading your journal"
                />
            </main>
        );
    }

    if (!session) {
        return <Navigate to="/login" replace />;
    }

    return children;
}
