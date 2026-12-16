import type { DecisionInput, LoanApplication, LoanApplicationInput } from '../types';
import type { ManagerSession } from '../auth';
import { DEMO_ACCOUNTS, isDemoAccount } from '../demoAccounts';
import { ApiError } from './errors';
import { demoStore } from './demoStore';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '');
const DEMO_MANAGER_SESSION_KEY = 'loanflow.manager.demoSession.v1';

type ApplicationResponse = LoanApplication | { application: LoanApplication };
type ApplicationListResponse = LoanApplication[] | { items: LoanApplication[] };

function readDemoManagerSession(): ManagerSession | null {
  try {
    const raw = window.sessionStorage.getItem(DEMO_MANAGER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ManagerSession;
    return parsed && typeof parsed.email === 'string' && typeof parsed.name === 'string'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function errorMessage(payload: unknown, status: number): string {
  let message = `Request failed with status ${status}.`;
  if (payload && typeof payload === 'object') {
    const detail = (payload as { detail?: unknown; message?: unknown }).detail;
    const fallback = (payload as { message?: unknown }).message;
    if (typeof detail === 'string') message = detail;
    else if (typeof fallback === 'string') message = fallback;
  }
  return message;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('Could not reach the LoanFlow API. Check your connection and try again.', 0);
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}.`;
    try {
      const body: unknown = await response.json();
      message = errorMessage(body, response.status);
    } catch {
      // Keep the status-based message.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError('The server returned an unreadable response.', response.status);
  }
}

function unwrapApplication(response: ApplicationResponse): LoanApplication {
  return 'application' in response ? response.application : response;
}

/** Backend failures that should use the local demo data instead. */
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

export const httpApi = {
  async loginManager(email: string, password: string): Promise<ManagerSession> {
    if (isDemoAccount('administrator', email, password)) {
      const session: ManagerSession = {
        email: DEMO_ACCOUNTS.administrator.email,
        name: DEMO_ACCOUNTS.administrator.name,
      };
      window.sessionStorage.setItem(DEMO_MANAGER_SESSION_KEY, JSON.stringify(session));
      return session;
    }
    try {
      return await request<ManagerSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    } catch (error) {
      if (
        canUseDemoFallback(error) &&
        email.trim().toLowerCase() === DEMO_ACCOUNTS.administrator.email.toLowerCase()
      ) {
        throw new ApiError('Incorrect email or password.', 401);
      }
      throw error;
    }
  },

  async getManagerSession(): Promise<ManagerSession> {
    const demoSession = readDemoManagerSession();
    if (demoSession) return demoSession;
    return request<ManagerSession>('/auth/me');
  },

  async logoutManager(): Promise<void> {
    const hadDemoSession = Boolean(readDemoManagerSession());
    window.sessionStorage.removeItem(DEMO_MANAGER_SESSION_KEY);
    if (hadDemoSession) return;
    try {
      await request<void>('/auth/logout', { method: 'POST' });
    } catch (error) {
      if (!canUseDemoFallback(error)) throw error;
    }
  },

  async listApplications(): Promise<LoanApplication[]> {
    if (readDemoManagerSession()) return demoStore.listApplications();
    try {
      const response = await request<ApplicationListResponse>('/applications');
      return Array.isArray(response) ? response : response.items;
    } catch (error) {
      if (!canUseDemoFallback(error)) throw error;
      return demoStore.listApplications();
    }
  },

  async getApplication(applicationId: string): Promise<LoanApplication> {
    const demoApplication = demoStore.getApplication(applicationId);
    if (demoApplication) return demoApplication;
    const response = await request<ApplicationResponse>(
      `/applications/${encodeURIComponent(applicationId)}`,
    );
    return unwrapApplication(response);
  },

  async createApplication(input: LoanApplicationInput): Promise<LoanApplication> {
    try {
      const response = await request<ApplicationResponse>('/applications', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return unwrapApplication(response);
    } catch (error) {
      if (canUseDemoFallback(error)) {
        return demoStore.createApplication(input);
      }
      throw error;
    }
  },

  async decideApplication(
    applicationId: string,
    input: DecisionInput,
  ): Promise<LoanApplication> {
    if (readDemoManagerSession() || demoStore.getApplication(applicationId)) {
      return demoStore.decideApplication(applicationId, input);
    }
    const response = await request<ApplicationResponse>(
      `/applications/${encodeURIComponent(applicationId)}/decision`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    return unwrapApplication(response);
  },
};
