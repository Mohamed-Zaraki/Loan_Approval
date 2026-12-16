/**
 * Frontend-only demo accounts for the five LoanFlow roles.
 *
 * These credentials are intentionally visible to the browser so every role can
 * be demonstrated without a running backend. They are not real security.
 */
export type DemoRole = 'applicant' | 'administrator' | 'domain' | 'ai' | 'hybrid';

export interface DemoAccount {
  role: DemoRole;
  label: string;
  email: string;
  password: string;
  name: string;
}

export const DEMO_PASSWORD = 'demo123';

export const DEMO_ACCOUNTS: Record<DemoRole, DemoAccount> = {
  applicant: {
    role: 'applicant',
    label: 'Applicant',
    email: 'applicant@loanflow.ai',
    password: DEMO_PASSWORD,
    name: 'Demo Applicant',
  },
  administrator: {
    role: 'administrator',
    label: 'Administrator',
    email: 'manager@loanflow.ai',
    password: DEMO_PASSWORD,
    name: 'Demo Administrator',
  },
  domain: {
    role: 'domain',
    label: 'Domain Expert',
    email: 'domain@loanflow.ai',
    password: DEMO_PASSWORD,
    name: 'Domain Expert',
  },
  ai: {
    role: 'ai',
    label: 'AI Expert',
    email: 'ai@loanflow.ai',
    password: DEMO_PASSWORD,
    name: 'AI Expert',
  },
  hybrid: {
    role: 'hybrid',
    label: 'Domain AI Expert',
    email: 'hybrid@loanflow.ai',
    password: DEMO_PASSWORD,
    name: 'Domain AI Expert',
  },
};

export function isDemoAccount(role: DemoRole, email: string, password: string): boolean {
  const account = DEMO_ACCOUNTS[role];
  return (
    email.trim().toLowerCase() === account.email.toLowerCase() && password === account.password
  );
}
