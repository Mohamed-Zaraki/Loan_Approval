import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api/errors';
import { getExpertSession, signOutExpert } from '../auth';
import type { ExpertSession } from '../auth';
import { ExpertLoginPage } from '../pages/ExpertLoginPage';
import { ExpertWorkspace } from '../pages/ExpertWorkspace';
import { ExpertSessionProvider } from './ExpertSessionContext';

const LOGIN_PATH = '/expert/login';
const WORKSPACE_PATH = '/expert';
const RETURN_TO_KEY = 'loanflow.expert.returnTo';
const EXPIRED_MESSAGE = 'Your session expired. Sign in again.';

function currentPath(): string {
  return window.location.pathname.replace(/\/+$/, '') || '/';
}

function replacePath(path: string) {
  if (window.location.pathname !== path) window.history.replaceState(null, '', path);
}

export function ExpertRoute() {
  // `undefined` means the session is still being restored.
  const [session, setSession] = useState<ExpertSession | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getExpertSession()
      .then((restored) => {
        if (active) setSession(restored);
      })
      .catch((error: unknown) => {
        // The notice is idempotent, so it is safe to keep it even when this
        // effect instance was already cleaned up (StrictMode runs effects twice
        // and the first call is the one that sees the expired session).
        if (error instanceof ApiError && error.status === 401) setNotice(EXPIRED_MESSAGE);
        if (active) setSession(null);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep the URL in sync: anonymous visitors see /expert/login, a signed-in
  // expert at the login page goes straight to the workspace.
  useEffect(() => {
    if (session === undefined) return;
    const path = currentPath();

    if (!session) {
      if (path !== LOGIN_PATH) {
        if (path === WORKSPACE_PATH || path.startsWith(`${WORKSPACE_PATH}/`)) {
          window.sessionStorage.setItem(RETURN_TO_KEY, path);
        }
        replacePath(LOGIN_PATH);
      }
      document.title = 'Expert sign-in · LoanFlow';
      return;
    }

    if (path === LOGIN_PATH) replacePath(WORKSPACE_PATH);
    document.title = 'Expert workspace · LoanFlow';
  }, [session]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutExpert();
    } catch {
      // Clear the local session even if storage is unavailable.
    }
    setSession(null);
    setNotice(null);
  }, []);

  const handleApiError = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      setSession(null);
      setNotice(EXPIRED_MESSAGE);
      return true;
    }
    return false;
  }, []);

  const contextValue = useMemo(
    () => (session ? { session, signOut: handleSignOut, handleApiError } : null),
    [session, handleSignOut, handleApiError],
  );

  if (session === undefined) {
    return (
      <main className="page">
        <div className="container loading-panel">
          <span className="spinner" /> Checking expert session…
        </div>
      </main>
    );
  }

  if (!session || !contextValue) {
    return (
      <ExpertLoginPage
        notice={notice}
        onSignIn={(next) => {
          setNotice(null);
          setSession(next);
          const returnTo = window.sessionStorage.getItem(RETURN_TO_KEY);
          window.sessionStorage.removeItem(RETURN_TO_KEY);
          replacePath(
            returnTo && returnTo.startsWith(WORKSPACE_PATH) ? returnTo : WORKSPACE_PATH,
          );
        }}
      />
    );
  }

  return (
    <ExpertSessionProvider value={contextValue}>
      <ExpertWorkspace />
    </ExpertSessionProvider>
  );
}
