import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api/errors';
import { getExpertSession, signOutExpert } from '../auth';
import type { ExpertSession } from '../auth';
import { EXPERT_TRACKS, trackFromSearch, trackQuery } from '../expertTracks';
import type { ExpertTrack } from '../expertTracks';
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

function currentUrl(): string {
  return `${currentPath()}${window.location.search}`;
}

function replaceUrl(url: string) {
  if (currentUrl() !== url) window.history.replaceState(null, '', url);
}

/** Keeps the path of a return target but pins it to the track just signed in. */
function withTrack(url: string, track: ExpertTrack): string {
  const path = url.split('?')[0];
  return `${path}${trackQuery(track)}`;
}

export function ExpertRoute() {
  // `undefined` means the session is still being restored.
  const [session, setSession] = useState<ExpertSession | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [track, setTrack] = useState<ExpertTrack>(() => trackFromSearch(window.location.search));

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

  // The role door lives in the URL, so Back/Forward must update it.
  useEffect(() => {
    const onPopState = () => setTrack(trackFromSearch(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // An expert session belongs to one role door. Opening a different door
  // requires a fresh sign-in for that role instead of silently re-branding the
  // existing session.
  useEffect(() => {
    if (!session || session.track === track) return;
    let active = true;
    void signOutExpert()
      .catch(() => undefined)
      .then(() => {
        if (!active) return;
        setNotice(`Sign in to the ${EXPERT_TRACKS[track].role} workspace.`);
        setSession(null);
      });
    return () => {
      active = false;
    };
  }, [session, track]);

  // Keep the URL in sync: anonymous visitors see /expert/login, a signed-in
  // expert at the login page goes straight to the workspace.
  useEffect(() => {
    if (session === undefined) return;
    const path = currentPath();
    const role = EXPERT_TRACKS[track].role;

    if (!session) {
      if (path !== LOGIN_PATH) {
        if (path === WORKSPACE_PATH || path.startsWith(`${WORKSPACE_PATH}/`)) {
          window.sessionStorage.setItem(RETURN_TO_KEY, currentUrl());
        }
        replaceUrl(`${LOGIN_PATH}${trackQuery(track)}`);
      } else if (currentUrl() !== `${LOGIN_PATH}${trackQuery(track)}`) {
        replaceUrl(`${LOGIN_PATH}${trackQuery(track)}`);
      }
      document.title = `${role} sign-in · LoanFlow`;
      return;
    }

    if (path === LOGIN_PATH) replaceUrl(`${WORKSPACE_PATH}${trackQuery(track)}`);
    document.title = `${EXPERT_TRACKS[session.track].role} workspace · LoanFlow`;
  }, [session, track]);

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

  // Wait for the wrong-track session to be cleared and the login page to show.
  if (session && session.track !== track) {
    return (
      <main className="page">
        <div className="container loading-panel">
          <span className="spinner" /> Switching to the {EXPERT_TRACKS[track].role} sign-in…
        </div>
      </main>
    );
  }

  if (!session || !contextValue) {
    return (
      <ExpertLoginPage
        track={track}
        notice={notice}
        onSignIn={(next) => {
          setNotice(null);
          setSession(next);
          const returnTo = window.sessionStorage.getItem(RETURN_TO_KEY);
          window.sessionStorage.removeItem(RETURN_TO_KEY);
          const target =
            returnTo && returnTo.startsWith(WORKSPACE_PATH)
              ? withTrack(returnTo, next.track)
              : `${WORKSPACE_PATH}${trackQuery(next.track)}`;
          replaceUrl(target);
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
