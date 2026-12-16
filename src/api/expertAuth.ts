import type { ExpertSession } from '../auth';
import { DEMO_ACCOUNTS, isDemoAccount } from '../demoAccounts';
import { EXPERT_TRACKS, isExpertTrack } from '../expertTracks';
import type { ExpertTrack } from '../expertTracks';
import { apiRequest } from './client';
import { ApiError } from './errors';

// Expert session adapter.
//
//   POST /api/expert/auth/login   -> ExpertSession
//   GET  /api/expert/auth/me      -> ExpertSession | 401
//   POST /api/expert/auth/logout  -> 204
//
// Demo expert accounts (one per track) sign in locally and keep their session
// in sessionStorage so the workspace can be demonstrated without a backend.
// Database accounts continue to use the backend session cookie; a
// sessionStorage marker distinguishes a visitor who never signed in from an
// active backend session whose cookie/role expired.

const ACTIVE_MARKER = 'loanflow.expert.active';
const DEMO_SESSION_KEY = 'loanflow.expert.session';
const SESSION_HOURS = 8;
const RESPONSE_DELAY_MS = 400;

const model = {
  name: import.meta.env.VITE_EXPERT_MODEL_NAME ?? 'loan-risk',
  version: import.meta.env.VITE_EXPERT_MODEL_VERSION ?? 'v1.4',
  environment: import.meta.env.VITE_EXPERT_MODEL_ENVIRONMENT ?? 'staging',
};

const legacyCredentials = {
  email: (import.meta.env.VITE_EXPERT_EMAIL ?? 'expert@loanflow.ai').trim().toLowerCase(),
  password: import.meta.env.VITE_EXPERT_PASSWORD ?? 'expert123',
};

/** Per-track demo account shown on the Expert sign-in screen. */
export function getExpertDemoAccount(track: ExpertTrack) {
  return DEMO_ACCOUNTS[track];
}

/** Preview identity shown on the sign-in screen before a session exists. */
export const expertIdentity = {
  email: 'expert@loanflow.ai',
  model,
};

interface StoredDemoSession {
  session: ExpertSession;
  expiresAt: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function markActive(): void {
  try {
    window.sessionStorage.setItem(ACTIVE_MARKER, '1');
  } catch {
    // Storage can be disabled; the HTTP-only cookie still carries the session.
  }
}

function clearMarker(): void {
  try {
    window.sessionStorage.removeItem(ACTIVE_MARKER);
  } catch {
    // Ignore storage failures.
  }
}

function hasMarker(): boolean {
  try {
    return window.sessionStorage.getItem(ACTIVE_MARKER) === '1';
  } catch {
    return false;
  }
}

function buildSession(track: ExpertTrack, email: string): ExpertSession {
  return {
    email,
    name: EXPERT_TRACKS[track].displayName,
    role: 'expert',
    track,
    model,
  };
}

function readDemoSession(): StoredDemoSession | null {
  try {
    const raw = window.sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDemoSession>;
    if (!parsed.session || typeof parsed.expiresAt !== 'number') return null;
    if (parsed.session.role !== 'expert') return null;
    if (!isExpertTrack(parsed.session.track ?? null)) return null;
    return { session: parsed.session, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function writeDemoSession(session: ExpertSession): StoredDemoSession {
  const stored: StoredDemoSession = {
    session,
    expiresAt: Date.now() + SESSION_HOURS * 60 * 60 * 1000,
  };
  try {
    window.sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(stored));
  } catch {
    // The in-memory return value still opens the workspace for this render.
  }
  return stored;
}

function clearDemoSession(): void {
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/**
 * True when the request failed because the backend is unavailable or the
 * frontend demo session has no matching backend cookie/role.
 */
function canUseDemoFallback(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.status === 0 ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 404 ||
      error.status >= 500
    );
  }
  return error instanceof TypeError;
}

function isKnownLocalAccount(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized === legacyCredentials.email ||
    Object.values(DEMO_ACCOUNTS).some((account) => account.email.toLowerCase() === normalized)
  );
}

export const expertAuth = {
  async signIn(email: string, password: string, track: ExpertTrack): Promise<ExpertSession> {
    const normalizedEmail = email.trim().toLowerCase();

    const dedicatedMatch = isDemoAccount(track, normalizedEmail, password);
    const legacyMatch =
      normalizedEmail === legacyCredentials.email && password === legacyCredentials.password;
    if (dedicatedMatch || legacyMatch) {
      await delay(RESPONSE_DELAY_MS);
      const emailForSession = dedicatedMatch ? DEMO_ACCOUNTS[track].email : legacyCredentials.email;
      return writeDemoSession(buildSession(track, emailForSession)).session;
    }

    try {
      const session = await apiRequest<ExpertSession>('/expert/auth/login', {
        method: 'POST',
        body: { email: normalizedEmail, password, track },
      });
      markActive();
      return session;
    } catch (error) {
      if (canUseDemoFallback(error) && isKnownLocalAccount(normalizedEmail)) {
        // A demo account email with the wrong password must still fail as an
        // invalid credential, not as an unavailable backend.
        throw new ApiError('Incorrect email or password.', 401);
      }
      throw error;
    }
  },

  async restore(): Promise<ExpertSession | null> {
    const demo = readDemoSession();
    if (demo) {
      if (demo.expiresAt <= Date.now()) {
        clearDemoSession();
        throw new ApiError('Expert session expired. Sign in again.', 401);
      }
      return demo.session;
    }

    if (!hasMarker()) return null;
    try {
      return await apiRequest<ExpertSession>('/expert/auth/me');
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        clearMarker();
        throw new ApiError('Expert session expired. Sign in again.', 401);
      }
      throw error;
    }
  },

  /**
   * Verifies the session against the backend. The database role owns the
   * track, so switching to another door is refused with 403.
   */
  async setTrack(track: ExpertTrack): Promise<ExpertSession> {
    const demo = readDemoSession();
    if (demo) {
      if (demo.expiresAt <= Date.now()) {
        clearDemoSession();
        throw new ApiError('Expert session expired. Sign in again.', 401);
      }
      if (demo.session.track !== track) {
        throw new ApiError(
          'Your account is assigned to a different expert workspace. Sign in through the door that matches your role.',
          403,
        );
      }
      return demo.session;
    }

    const session = await expertAuth.restore();
    if (!session) throw new ApiError('Sign in to open an expert workspace.', 401);
    if (session.track !== track) {
      throw new ApiError(
        'Your account is assigned to a different expert workspace. Sign in through the door that matches your role.',
        403,
      );
    }
    return session;
  },

  async signOut(): Promise<void> {
    clearDemoSession();
    const hadBackendSession = hasMarker();
    clearMarker();
    if (!hadBackendSession) return;
    try {
      await apiRequest<void>('/expert/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!canUseDemoFallback(error)) throw error;
    }
  },
};
