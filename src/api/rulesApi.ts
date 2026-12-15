// ======================================================================
// >>> TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — START
// ======================================================================

import { canManageLoanRules } from '../auth';
import type { ExpertSession } from '../auth';
import { POLICY } from '../config';
import { ApiError } from './errors';

export type RuleSeverity = 'required' | 'advisory';

export interface LoanEligibilityRule {
  id: string;
  code: string;
  name: string;
  description: string;
  metricLabel: string;
  unit: string;
  value: number;
  minValue: number;
  maxValue: number;
  step: number;
  severity: RuleSeverity;
  active: boolean;
  updatedBy: string;
  updatedAt: string;
  auditNote: string;
}

const STORAGE_KEY = 'loanflow.domain.rules.v1';

const DEFAULT_RULES: LoanEligibilityRule[] = [
  {
    id: 'rule-max-dti',
    code: 'POL-01',
    name: 'Maximum debt-to-income ratio',
    description:
      'Total monthly debt obligations (existing debt + new loan payment) divided by gross monthly income.',
    metricLabel: 'Ceiling',
    unit: '%',
    value: Math.round(POLICY.maxDebtRatio * 100),
    minValue: 20,
    maxValue: 70,
    step: 1,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Aligned with prudential affordability ceiling.',
  },
  {
    id: 'rule-max-missed',
    code: 'POL-02',
    name: 'Maximum missed payments (12 months)',
    description:
      'Maximum number of recent missed repayments permitted before automatic eligibility failure.',
    metricLabel: 'Max missed',
    unit: 'payments',
    value: POLICY.maxMissedPayments,
    minValue: 0,
    maxValue: 6,
    step: 1,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'More than 2 missed payments requires manual underwriting denial.',
  },
  {
    id: 'rule-max-lti',
    code: 'POL-03',
    name: 'Maximum loan-to-income multiple',
    description:
      'Requested loan principal divided by applicant gross monthly income.',
    metricLabel: 'Max multiple',
    unit: '× monthly income',
    value: POLICY.maxLoanToIncome,
    minValue: 12,
    maxValue: 60,
    step: 1,
    severity: 'advisory',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Advisory flag when requested principal exceeds 3 years of gross income.',
  },
  {
    id: 'rule-min-age',
    code: 'POL-04',
    name: 'Minimum applicant age',
    description: 'Legal minimum age required to enter a binding loan agreement.',
    metricLabel: 'Min age',
    unit: 'years',
    value: POLICY.minAge,
    minValue: 18,
    maxValue: 25,
    step: 1,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Statutory minimum age requirement.',
  },
  {
    id: 'rule-max-age',
    code: 'POL-05',
    name: 'Maximum applicant age at application',
    description: 'Upper age threshold for standard automated eligibility.',
    metricLabel: 'Max age',
    unit: 'years',
    value: POLICY.maxAge,
    minValue: 55,
    maxValue: 80,
    step: 1,
    severity: 'advisory',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Applications above this age route to specialist term review.',
  },
];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function assertAuthorized(session: ExpertSession | null | undefined): asserts session is ExpertSession {
  if (!canManageLoanRules(session)) {
    throw new ApiError(
      'Unauthorized: Domain Expert credentials are required to access or modify loan eligibility rules.',
      403,
    );
  }
}

function readStoredRules(): LoanEligibilityRule[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoanEligibilityRule[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredRules(rules: LoanEligibilityRule[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors in demo mode.
  }
}

export const rulesApi = {
  async listRules(session: ExpertSession): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    await delay(220);
    return readStoredRules() ?? DEFAULT_RULES.map((rule) => ({ ...rule }));
  },

  async updateRule(
    session: ExpertSession,
    ruleId: string,
    patch: {
      value: number;
      severity: RuleSeverity;
      active: boolean;
      auditNote: string;
    },
  ): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    await delay(260);
    const current = readStoredRules() ?? DEFAULT_RULES.map((rule) => ({ ...rule }));
    const target = current.find((rule) => rule.id === ruleId);
    if (!target) {
      throw new ApiError('Eligibility rule not found.', 404);
    }
    if (
      !Number.isFinite(patch.value) ||
      patch.value < target.minValue ||
      patch.value > target.maxValue
    ) {
      throw new ApiError(
        `Value must be between ${target.minValue} and ${target.maxValue} ${target.unit}.`,
        422,
      );
    }

    const updated = current.map((rule) =>
      rule.id === ruleId
        ? {
            ...rule,
            value: patch.value,
            severity: patch.severity,
            active: patch.active,
            auditNote: patch.auditNote.trim() || rule.auditNote,
            updatedBy: session.name,
            updatedAt: new Date().toISOString(),
          }
        : rule,
    );
    writeStoredRules(updated);
    return updated;
  },

  async resetRules(session: ExpertSession): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    await delay(220);
    const reset = DEFAULT_RULES.map((rule) => ({
      ...rule,
      updatedBy: session.name,
      updatedAt: new Date().toISOString(),
    }));
    writeStoredRules(reset);
    return reset;
  },
};

// <<< TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — END
