import type { ExpertSession } from '../auth';
import { DEMO_ACCOUNTS, isDemoAccount } from '../demoAccounts';
import { EXPERT_TRACKS, isExpertTrack } from '../expertTracks';
import type { ExpertTrack } from '../expertTracks';
import { ApiError } from './errors';

// ======================================================================
// Frontend-only expert session adapter.
//
// The /expert workspace has no backend endpoint yet, so this module signs
// the expert in locally and keeps the session in sessionStorage. It follows
// the contract the API will expose later:
//
//   POST /api/expert/auth/login   -> ExpertSession
//   GET  /api/expert/auth/me      -> ExpertSession | 401
//   POST /api/expert/auth/logout  -> 204
//
// Replace the body of these functions with httpApi calls when the endpoint
// exists. Never treat this adapter as real security: the credentials below
// are shipped to the browser.
// ======================================================================

const STORAGE_KEY = 'loanflow.expert.session';
const SESSION_HOURS = 8;
const RESPONSE_DELAY_MS = 400;

const credentials = {
  email: (import.meta.env.VITE_EXPERT_EMAIL ?? 'expert@loanflow.ai').trim().toLowerCase(),
  password: import.meta.env.VITE_EXPERT_PASSWORD ?? 'expert123',
};

/** Per-track demo accounts shown on the Expert sign-in screen. */
export function getExpertDemoAccount(track: ExpertTrack) {
  return DEMO_ACCOUNTS[track];
}

const model = {
  name: import.meta.env.VITE_EXPERT_MODEL_NAME ?? 'loan-risk',
  version: import.meta.env.VITE_EXPERT_MODEL_VERSION ?? 'v1.4',
  environment: import.meta.env.VITE_EXPERT_MODEL_ENVIRONMENT ?? 'staging',
};

/** Identity shown on the sign-in screen. The password is never exported. */
export const expertIdentity = {
  email: credentials.email,
  model,
};

interface StoredSession {
  session: ExpertSession;
  expiresAt: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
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

function readStored(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.session || typeof parsed.expiresAt !== 'number') return null;
    if (parsed.session.role !== 'expert') return null;
    if (!isExpertTrack(parsed.session.track ?? null)) return null;
    return { session: parsed.session, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

export const expertAuth = {
  async signIn(email: string, password: string, track: ExpertTrack): Promise<ExpertSession> {
    await delay(RESPONSE_DELAY_MS);
    const normalizedEmail = email.trim().toLowerCase();
    const dedicatedMatch = isDemoAccount(track, normalizedEmail, password);
    const legacyMatch =
      normalizedEmail === credentials.email && password === credentials.password;
    if (!dedicatedMatch && !legacyMatch) {
      throw new ApiError('Incorrect email or password.', 401);
    }
    const emailForSession = dedicatedMatch ? DEMO_ACCOUNTS[track].email : credentials.email;
    const stored: StoredSession = {
      session: buildSession(track, emailForSession),
      expiresAt: Date.now() + SESSION_HOURS * 60 * 60 * 1000,
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return stored.session;
  },

  async restore(): Promise<ExpertSession | null> {
    const stored = readStored();
    if (!stored) return null;
    if (stored.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      throw new ApiError('Expert session expired. Sign in again.', 401);
    }
    return stored.session;
  },

  /**
   * Moves a signed-in expert to another role door without making them sign in
   * again. The expiry is kept, so changing door cannot extend a session.
   */
  async setTrack(track: ExpertTrack): Promise<ExpertSession> {
    const stored = readStored();
    if (!stored) throw new ApiError('Sign in to open an expert workspace.', 401);
    if (stored.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      throw new ApiError('Expert session expired. Sign in again.', 401);
    }
    const session = buildSession(track, stored.session.email);
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ session, expiresAt: stored.expiresAt }),
    );
    return session;
  },

  async signOut(): Promise<void> {
    window.sessionStorage.removeItem(STORAGE_KEY);
  },
};
