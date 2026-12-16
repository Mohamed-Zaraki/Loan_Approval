// ======================================================================
// >>> TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — START
// ======================================================================

import { canManageLoanRules } from '../auth';
import type { ExpertSession } from '../auth';
import { POLICY } from '../config';
import { ApiError } from './errors';

export type RuleSeverity = 'required' | 'advisory';
export type RuleCategory =
  | 'affordability'
  | 'credit-history'
  | 'applicant-profile'
  | 'loan-terms';
export type RuleMetricKey =
  | 'debtRatio'
  | 'missedPayments'
  | 'loanToIncome'
  | 'age'
  | 'loanAmount'
  | 'loanDuration'
  | 'monthlyIncome'
  | 'savings';

export const RULE_CATEGORY_LABEL: Record<RuleCategory, string> = {
  affordability: 'Affordability',
  'credit-history': 'Credit history',
  'applicant-profile': 'Applicant profile',
  'loan-terms': 'Loan terms',
};

export const RULE_METRIC_LABEL: Record<RuleMetricKey, string> = {
  debtRatio: 'Debt-to-income ratio (%)',
  missedPayments: 'Missed payments (12 months)',
  loanToIncome: 'Loan-to-income multiple',
  age: 'Applicant age',
  loanAmount: 'Loan amount',
  loanDuration: 'Loan duration',
  monthlyIncome: 'Monthly income',
  savings: 'Savings',
};

export const RULE_METRIC_DEFAULTS: Record<
  RuleMetricKey,
  {
    metricLabel: string;
    unit: string;
    category: RuleCategory;
    minValue: number;
    maxValue: number;
    step: number;
  }
> = {
  debtRatio: {
    metricLabel: 'Ceiling',
    unit: '%',
    category: 'affordability',
    minValue: 20,
    maxValue: 70,
    step: 1,
  },
  missedPayments: {
    metricLabel: 'Max missed',
    unit: 'payments',
    category: 'credit-history',
    minValue: 0,
    maxValue: 6,
    step: 1,
  },
  loanToIncome: {
    metricLabel: 'Max multiple',
    unit: '× monthly income',
    category: 'affordability',
    minValue: 12,
    maxValue: 60,
    step: 1,
  },
  age: {
    metricLabel: 'Age limit',
    unit: 'years',
    category: 'applicant-profile',
    minValue: 18,
    maxValue: 90,
    step: 1,
  },
  loanAmount: {
    metricLabel: 'Amount limit',
    unit: 'EUR',
    category: 'loan-terms',
    minValue: 100,
    maxValue: 2_000_000,
    step: 100,
  },
  loanDuration: {
    metricLabel: 'Term limit',
    unit: 'months',
    category: 'loan-terms',
    minValue: 3,
    maxValue: 360,
    step: 3,
  },
  monthlyIncome: {
    metricLabel: 'Income limit',
    unit: 'EUR',
    category: 'affordability',
    minValue: 0,
    maxValue: 100_000,
    step: 100,
  },
  savings: {
    metricLabel: 'Savings limit',
    unit: 'EUR',
    category: 'affordability',
    minValue: 0,
    maxValue: 1_000_000,
    step: 100,
  },
};

export function isRuleMetricKey(value: unknown): value is RuleMetricKey {
  return typeof value === 'string' && value in RULE_METRIC_LABEL;
}

export interface LoanEligibilityRule {
  id: string;
  code: string;
  name: string;
  description: string;
  category: RuleCategory;
  metricKey: RuleMetricKey;
  operator: 'lte' | 'gte';
  metricLabel: string;
  unit: string;
  value: number;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  step: number;
  severity: RuleSeverity;
  active: boolean;
  updatedBy: string;
  updatedAt: string;
  auditNote: string;
}

export interface CreateRuleInput {
  code: string;
  name: string;
  description: string;
  category: RuleCategory;
  metricKey: RuleMetricKey;
  operator: 'lte' | 'gte';
  metricLabel: string;
  unit: string;
  value: number;
  minValue: number;
  maxValue: number;
  step: number;
  severity: RuleSeverity;
  active: boolean;
  auditNote: string;
}

export interface EffectivePolicy {
  minAge: number;
  maxAge: number;
  maxValidationAge: number;
  maxDebtRatio: number;
  maxMissedPayments: number;
  maxLoanToIncome: number;
  minLoanAmount: number;
  maxLoanAmount: number;
  minDuration: number;
  maxDuration: number;
}

const STORAGE_KEY = 'loanflow.domain.rules.v1';

const DEFAULT_RULES: LoanEligibilityRule[] = [
  {
    id: 'rule-max-dti',
    code: 'POL-01',
    name: 'Maximum debt-to-income ratio',
    description:
      'Total monthly debt obligations (existing debt + new loan payment) divided by gross monthly income.',
    category: 'affordability',
    metricKey: 'debtRatio',
    operator: 'lte',
    metricLabel: 'Ceiling',
    unit: '%',
    value: Math.round(POLICY.maxDebtRatio * 100),
    defaultValue: Math.round(POLICY.maxDebtRatio * 100),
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
    category: 'credit-history',
    metricKey: 'missedPayments',
    operator: 'lte',
    metricLabel: 'Max missed',
    unit: 'payments',
    value: POLICY.maxMissedPayments,
    defaultValue: POLICY.maxMissedPayments,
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
    category: 'affordability',
    metricKey: 'loanToIncome',
    operator: 'lte',
    metricLabel: 'Max multiple',
    unit: '× monthly income',
    value: POLICY.maxLoanToIncome,
    defaultValue: POLICY.maxLoanToIncome,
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
    category: 'applicant-profile',
    metricKey: 'age',
    operator: 'gte',
    metricLabel: 'Min age',
    unit: 'years',
    value: POLICY.minAge,
    defaultValue: POLICY.minAge,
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
    category: 'applicant-profile',
    metricKey: 'age',
    operator: 'lte',
    metricLabel: 'Max age',
    unit: 'years',
    value: POLICY.maxAge,
    defaultValue: POLICY.maxAge,
    minValue: 55,
    maxValue: 80,
    step: 1,
    severity: 'advisory',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Applications above this age route to specialist term review.',
  },
  {
    id: 'rule-min-amount',
    code: 'POL-06',
    name: 'Minimum loan amount',
    description: 'Smallest principal amount eligible for underwriting under standard retail terms.',
    category: 'loan-terms',
    metricKey: 'loanAmount',
    operator: 'gte',
    metricLabel: 'Min amount',
    unit: 'EUR',
    value: POLICY.minLoanAmount,
    defaultValue: POLICY.minLoanAmount,
    minValue: 100,
    maxValue: 5000,
    step: 100,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Avoids micro-ticket origination overhead.',
  },
  {
    id: 'rule-max-amount',
    code: 'POL-07',
    name: 'Maximum loan amount',
    description: 'Upper retail principal ceiling before corporate credit committee escalation.',
    category: 'loan-terms',
    metricKey: 'loanAmount',
    operator: 'lte',
    metricLabel: 'Max amount',
    unit: 'EUR',
    value: POLICY.maxLoanAmount,
    defaultValue: POLICY.maxLoanAmount,
    minValue: 50_000,
    maxValue: 2_000_000,
    step: 50_000,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Standard retail lending exposure cap.',
  },
  {
    id: 'rule-min-duration',
    code: 'POL-08',
    name: 'Minimum repayment term',
    description: 'Shortest allowed repayment schedule in months.',
    category: 'loan-terms',
    metricKey: 'loanDuration',
    operator: 'gte',
    metricLabel: 'Min term',
    unit: 'months',
    value: POLICY.minDuration,
    defaultValue: POLICY.minDuration,
    minValue: 3,
    maxValue: 24,
    step: 3,
    severity: 'required',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Minimum amortization period.',
  },
  {
    id: 'rule-max-duration',
    code: 'POL-09',
    name: 'Maximum repayment term',
    description: 'Longest allowed repayment schedule in months for retail loans.',
    category: 'loan-terms',
    metricKey: 'loanDuration',
    operator: 'lte',
    metricLabel: 'Max term',
    unit: 'months',
    value: POLICY.maxDuration,
    defaultValue: POLICY.maxDuration,
    minValue: 60,
    maxValue: 360,
    step: 12,
    severity: 'advisory',
    active: true,
    updatedBy: 'Domain Policy Baseline',
    updatedAt: '2026-11-15T09:00:00Z',
    auditNote: 'Longer maturities require collateral verification.',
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
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const byId = new Map(
      parsed
        .filter((item): item is LoanEligibilityRule => Boolean(item && typeof item.id === 'string'))
        .map((item) => [item.id, item]),
    );
    const mergedDefaults = DEFAULT_RULES.map((base) => {
      const saved = byId.get(base.id);
      if (!saved) return { ...base };
      return {
        ...base,
        ...saved,
        metricKey: isRuleMetricKey(saved.metricKey) ? saved.metricKey : base.metricKey,
      };
    });
    const custom = parsed
      .filter(
        (item): item is LoanEligibilityRule =>
          Boolean(item && typeof item.id === 'string') &&
          !DEFAULT_RULES.some((base) => base.id === item.id),
      )
      .map((item) => ({
        ...item,
        metricKey: isRuleMetricKey(item.metricKey) ? item.metricKey : ('debtRatio' as RuleMetricKey),
      }));
    return [...mergedDefaults, ...custom];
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

/** Reads the effective rules synchronously so assessment and UI stay in sync. */
export function getRulesSync(): LoanEligibilityRule[] {
  return readStoredRules() ?? DEFAULT_RULES.map((rule) => ({ ...rule }));
}

function activeRuleValue(
  rules: LoanEligibilityRule[],
  metricKey: RuleMetricKey,
  operator: 'lte' | 'gte',
  fallback: number,
): number {
  const matching = rules.filter(
    (rule) => rule.active && rule.metricKey === metricKey && rule.operator === operator,
  );
  if (matching.length === 0) return fallback;
  const values = matching.map((rule) => rule.value);
  // Apply the strictest active threshold when several rules share a metric.
  return operator === 'lte' ? Math.min(...values) : Math.max(...values);
}

/**
 * Resolves the active rule thresholds into the policy shape used by form
 * validation and presentation. Disabled rules fall back to their baseline.
 */
export function getEffectivePolicySync(): EffectivePolicy {
  const rules = getRulesSync();
  const maxDebtPercent = activeRuleValue(
    rules,
    'debtRatio',
    'lte',
    Math.round(POLICY.maxDebtRatio * 100),
  );
  return {
    minAge: activeRuleValue(rules, 'age', 'gte', POLICY.minAge),
    maxAge: activeRuleValue(rules, 'age', 'lte', POLICY.maxAge),
    maxValidationAge: POLICY.maxValidationAge,
    maxDebtRatio: maxDebtPercent / 100,
    maxMissedPayments: activeRuleValue(rules, 'missedPayments', 'lte', POLICY.maxMissedPayments),
    maxLoanToIncome: activeRuleValue(rules, 'loanToIncome', 'lte', POLICY.maxLoanToIncome),
    minLoanAmount: activeRuleValue(rules, 'loanAmount', 'gte', POLICY.minLoanAmount),
    maxLoanAmount: activeRuleValue(rules, 'loanAmount', 'lte', POLICY.maxLoanAmount),
    minDuration: activeRuleValue(rules, 'loanDuration', 'gte', POLICY.minDuration),
    maxDuration: activeRuleValue(rules, 'loanDuration', 'lte', POLICY.maxDuration),
  };
}

export const rulesApi = {
  async listRules(session: ExpertSession): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    await delay(220);
    return getRulesSync();
  },

  async createRule(
    session: ExpertSession,
    input: CreateRuleInput,
  ): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    await delay(260);
    const current = getRulesSync();
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    if (!code) throw new ApiError('Rule code is required.', 422);
    if (!name) throw new ApiError('Rule name is required.', 422);
    if (current.some((rule) => rule.code.toLowerCase() === code.toLowerCase())) {
      throw new ApiError(`A rule with code ${code} already exists.`, 422);
    }
    if (!isRuleMetricKey(input.metricKey)) {
      throw new ApiError('Choose a valid metric for this rule.', 422);
    }
    if (input.operator !== 'lte' && input.operator !== 'gte') {
      throw new ApiError('Choose a valid comparison operator.', 422);
    }
    const value = Number(input.value);
    const minValue = Number(input.minValue);
    const maxValue = Number(input.maxValue);
    const step = Number(input.step);
    if (!Number.isFinite(value) || !Number.isFinite(minValue) || !Number.isFinite(maxValue)) {
      throw new ApiError('Enter valid numeric values for this rule.', 422);
    }
    if (minValue > maxValue) {
      throw new ApiError('Minimum allowed value cannot exceed the maximum allowed value.', 422);
    }
    if (value < minValue || value > maxValue) {
      throw new ApiError(`Rule value must be between ${minValue} and ${maxValue}.`, 422);
    }
    const rule: LoanEligibilityRule = {
      id: `rule-custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      code,
      name,
      description: input.description.trim() || 'Custom eligibility rule.',
      category: input.category,
      metricKey: input.metricKey,
      operator: input.operator,
      metricLabel:
        input.metricLabel.trim() || RULE_METRIC_DEFAULTS[input.metricKey].metricLabel,
      unit: input.unit.trim() || RULE_METRIC_DEFAULTS[input.metricKey].unit,
      value,
      defaultValue: value,
      minValue,
      maxValue,
      step: Number.isFinite(step) && step > 0 ? step : 1,
      severity: input.severity,
      active: input.active,
      updatedBy: session.name,
      updatedAt: new Date().toISOString(),
      auditNote: input.auditNote.trim() || 'Custom rule created by Domain Expert.',
    };
    const updated = [...current, rule];
    writeStoredRules(updated);
    return updated;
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
    const current = getRulesSync();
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
