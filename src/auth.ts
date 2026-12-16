import { expertAuth } from './api/expertAuth';
import { httpApi } from './api/httpApi';
import { demoStore } from './api/demoStore';
import { DEMO_ACCOUNTS, isDemoAccount } from './demoAccounts';
import { TRACK_AREA_ACCESS } from './expertTracks';
import type { ExpertArea, ExpertTrack } from './expertTracks';
import { rememberApplications } from './utils/storage';

export interface ManagerSession {
  email: string;
  name: string;
}

export interface ClientSession {
  email: string;
  name: string;
}

const DEMO_CLIENT_SESSION_KEY = 'loanflow.client.demoSession.v1';

function readClientSession(): ClientSession | null {
  try {
    const raw = window.sessionStorage.getItem(DEMO_CLIENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientSession;
    return parsed && typeof parsed.email === 'string' && typeof parsed.name === 'string'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export async function getClientSession(): Promise<ClientSession | null> {
  const session = readClientSession();
  if (session) rememberApplications(demoStore.seedIds());
  return session;
}

export async function signInClient(email: string, password: string): Promise<ClientSession> {
  await new Promise((resolve) => window.setTimeout(resolve, 300));
  if (!isDemoAccount('applicant', email, password)) {
    throw new Error('Incorrect email or password.');
  }
  const session: ClientSession = {
    email: DEMO_ACCOUNTS.applicant.email,
    name: DEMO_ACCOUNTS.applicant.name,
  };
  window.sessionStorage.setItem(DEMO_CLIENT_SESSION_KEY, JSON.stringify(session));
  rememberApplications(demoStore.seedIds());
  return session;
}

export async function signOutClient(): Promise<void> {
  window.sessionStorage.removeItem(DEMO_CLIENT_SESSION_KEY);
}

export interface ExpertModel {
  name: string;
  version: string;
  environment: string;
}

export interface ExpertSession {
  email: string;
  name: string;
  role: 'expert';
  track: ExpertTrack;
  model: ExpertModel;
}

export interface ExpertLoginErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Client-side checks for the expert sign-in form, run before submitting. */
export function validateExpertLogin(email: string, password: string): ExpertLoginErrors {
  const errors: ExpertLoginErrors = {};
  const trimmed = email.trim();

  if (!trimmed) errors.email = 'Enter your work email.';
  else if (!EMAIL_PATTERN.test(trimmed)) errors.email = 'Enter a valid email address.';

  if (!password) errors.password = 'Enter your password.';

  return errors;
}

export async function getManagerSession(): Promise<ManagerSession | null> {
  try {
    return await httpApi.getManagerSession();
  } catch {
    return null;
  }
}

export function signInManager(email: string, password: string): Promise<ManagerSession> {
  return httpApi.loginManager(email, password);
}

export async function signOutManager(): Promise<void> {
  await httpApi.logoutManager();
}

/**
 * Restores the expert session. Throws `ApiError` with status 401 when a stored
 * session has expired, so the workspace can explain why the expert is back on
 * the sign-in page.
 */
export function getExpertSession(): Promise<ExpertSession | null> {
  return expertAuth.restore();
}

export function signInExpert(
  email: string,
  password: string,
  track: ExpertTrack,
): Promise<ExpertSession> {
  return expertAuth.signIn(email, password, track);
}

/** Re-brands an existing session when the expert opens another role door. */
export function setExpertTrack(track: ExpertTrack): Promise<ExpertSession> {
  return expertAuth.setTrack(track);
}

export async function signOutExpert(): Promise<void> {
  await expertAuth.signOut();
}

// ======================================================================
// >>> TASK 9.1 — DOMAIN EXPERT RULES ACCESS GUARD — START
// ======================================================================

/**
 * Only Domain Experts (`domain`) and Domain + AI Experts (`hybrid`) are
 * authorized to manage loan eligibility rules. Pure `ai` track sessions are
 * refused access to the rules management interface.
 */
export function canManageLoanRules(session: ExpertSession | null | undefined): boolean {
  if (!session || session.role !== 'expert') return false;
  return session.track === 'domain' || session.track === 'hybrid';
}

/** Frontend RBAC check for an expert workspace area. */
export function canAccessExpertArea(
  session: ExpertSession | null | undefined,
  area: ExpertArea,
): boolean {
  if (!session || session.role !== 'expert') return false;
  return TRACK_AREA_ACCESS[session.track].includes(area);
}

/** Only the combined Domain + AI Expert track can sign off integration. */
export function canValidateModelIntegration(
  session: ExpertSession | null | undefined,
): boolean {
  return Boolean(session && session.role === 'expert' && session.track === 'hybrid');
}

// <<< TASK 9.1 — DOMAIN EXPERT RULES ACCESS GUARD — END
