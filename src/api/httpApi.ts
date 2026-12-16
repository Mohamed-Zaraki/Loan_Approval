import type { DecisionInput, LoanApplication, LoanApplicationInput } from '../types';
import type { ManagerSession } from '../auth';
import { DEMO_ACCOUNTS, isDemoAccount } from '../demoAccounts';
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

function isBackendUnavailable(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!(error instanceof Error)) return false;
  return /failed to fetch|networkerror|load failed|status (500|502|503|504)\b/i.test(
    error.message,
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}.`;
    try {
      const body: unknown = await response.json();
      if (body && typeof body === 'object') {
        const detail = (body as { detail?: unknown; message?: unknown }).detail;
        const fallback = (body as { message?: unknown }).message;
        if (typeof detail === 'string') message = detail;
        else if (typeof fallback === 'string') message = fallback;
      }
    } catch {
      // Keep the status-based message.
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function unwrapApplication(response: ApplicationResponse): LoanApplication {
  return 'application' in response ? response.application : response;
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
    return request<ManagerSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async getManagerSession(): Promise<ManagerSession> {
    const demoSession = readDemoManagerSession();
    if (demoSession) return demoSession;
    return request<ManagerSession>('/auth/me');
  },

  async logoutManager(): Promise<void> {
    window.sessionStorage.removeItem(DEMO_MANAGER_SESSION_KEY);
    try {
      await request<void>('/auth/logout', { method: 'POST' });
    } catch {
      // Demo sessions have no backend cookie to clear.
    }
  },

  async listApplications(): Promise<LoanApplication[]> {
    if (readDemoManagerSession()) return demoStore.listApplications();
    const response = await request<ApplicationListResponse>('/applications');
    return Array.isArray(response) ? response : response.items;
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
      if (isBackendUnavailable(error)) {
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
