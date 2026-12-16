import type { ExpertSession } from '../auth';
import type { ExpertTrack } from '../expertTracks';
import { apiRequest } from './client';
import { ApiError } from './errors';

// Backend-backed expert session adapter.
//
//   POST /api/expert/auth/login   -> ExpertSession
//   GET  /api/expert/auth/me      -> ExpertSession | 401
//   POST /api/expert/auth/logout  -> 204
//
// The session cookie is HTTP-only and shared with the staff auth cookie. A
// sessionStorage marker distinguishes a visitor who never signed in (return
// null, no expired notice) from an active session whose cookie/role expired
// (surface 401 so the workspace explains why the expert is back at sign-in).

const ACTIVE_MARKER = 'loanflow.expert.active';

const model = {
  name: import.meta.env.VITE_EXPERT_MODEL_NAME ?? 'loan-risk',
  version: import.meta.env.VITE_EXPERT_MODEL_VERSION ?? 'v1.4',
  environment: import.meta.env.VITE_EXPERT_MODEL_ENVIRONMENT ?? 'staging',
};

/** Preview identity shown on the sign-in screen before a session exists. */
export const expertIdentity = {
  email: 'expert@loanflow.ai',
  model,
};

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

export const expertAuth = {
  async signIn(email: string, password: string, track: ExpertTrack): Promise<ExpertSession> {
    const session = await apiRequest<ExpertSession>('/expert/auth/login', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password, track },
    });
    markActive();
    return session;
  },

  async restore(): Promise<ExpertSession | null> {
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
    try {
      await apiRequest<void>('/expert/auth/logout', { method: 'POST' });
    } finally {
      clearMarker();
    }
  },
};
