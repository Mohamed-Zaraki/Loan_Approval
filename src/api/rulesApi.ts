// ======================================================================
// >>> TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — START
// ======================================================================

import { canManageLoanRules } from '../auth';
import type { ExpertSession } from '../auth';
import { apiRequest } from './client';
import { ApiError } from './errors';

export type RuleSeverity = 'required' | 'advisory';
export type RuleCategory =
  | 'affordability'
  | 'credit-history'
  | 'applicant-profile'
  | 'loan-terms';

export const RULE_CATEGORY_LABEL: Record<RuleCategory, string> = {
  affordability: 'Affordability',
  'credit-history': 'Credit history',
  'applicant-profile': 'Applicant profile',
  'loan-terms': 'Loan terms',
};

export interface LoanEligibilityRule {
  id: string;
  code: string;
  name: string;
  description: string;
  category: RuleCategory;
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

interface BackendRule {
  ruleId: number;
  id?: string;
  code: string;
  name: string;
  description?: string | null;
  field: string;
  fieldLabel?: string;
  operator: string;
  value: number | string;
  unit?: string | null;
  severity: string;
  isActive?: boolean;
  isSystem?: boolean;
  auditNote?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
  category?: string;
  metricLabel?: string;
  active?: boolean;
  defaultValue?: number | string;
  minValue?: number | string;
  maxValue?: number | string;
  step?: number | string;
}

const CATEGORIES: RuleCategory[] = [
  'affordability',
  'credit-history',
  'applicant-profile',
  'loan-terms',
];

function toNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toCategory(value: string | undefined): RuleCategory {
  return CATEGORIES.includes(value as RuleCategory) ? (value as RuleCategory) : 'affordability';
}

function toOperator(value: string): 'lte' | 'gte' {
  if (value === '>=' || value === '>' || value === '=') return 'gte';
  if (value === '<=' || value === '<') return 'lte';
  return 'lte';
}

export function ruleNumericId(ruleId: string): number {
  const match = /^(?:rule-)?(\d+)$/.exec(ruleId.trim());
  if (!match) throw new ApiError('Eligibility rule not found.', 404);
  return Number(match[1]);
}

function mapRule(row: BackendRule): LoanEligibilityRule {
  const value = toNumber(row.value, 0);
  const isSystem = Boolean(row.isSystem);
  return {
    id: row.id || `rule-${row.ruleId}`,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    category: toCategory(row.category),
    operator: toOperator(row.operator),
    metricLabel: row.metricLabel || row.fieldLabel || row.field,
    unit: row.unit ?? '',
    value,
    defaultValue: toNumber(row.defaultValue, value),
    minValue: toNumber(row.minValue, 0),
    maxValue: toNumber(row.maxValue, value),
    step: toNumber(row.step, 1),
    severity: row.severity?.toUpperCase() === 'REQUIRED' ? 'required' : 'advisory',
    active: row.active ?? Boolean(row.isActive),
    updatedBy: row.updatedBy || (isSystem ? 'Domain Policy Baseline' : 'System'),
    updatedAt: row.updatedAt ?? row.createdAt ?? '',
    auditNote: row.auditNote ?? '',
  };
}

function assertAuthorized(session: ExpertSession | null | undefined): asserts session is ExpertSession {
  if (!canManageLoanRules(session)) {
    throw new ApiError(
      'Unauthorized: Domain Expert credentials are required to access or modify loan eligibility rules.',
      403,
    );
  }
}

async function fetchRule(ruleId: number): Promise<BackendRule> {
  const response = await apiRequest<{ rule: BackendRule }>(`/rules/${ruleId}`);
  return response.rule;
}

export const rulesApi = {
  async listRules(session: ExpertSession): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    const response = await apiRequest<{ items: BackendRule[] }>('/rules');
    return response.items.map(mapRule);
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
    const numericId = ruleNumericId(ruleId);
    const current = await fetchRule(numericId);

    const currentValue = toNumber(current.value, 0);
    const currentSeverity = current.severity.toUpperCase();
    const currentAuditNote = current.auditNote ?? '';
    const currentActive = current.active ?? Boolean(current.isActive);
    const nextSeverity = patch.severity.toUpperCase();
    const nextAuditNote = patch.auditNote.trim();

    const update: Record<string, string | number> = {};
    if (Math.abs(currentValue - patch.value) > 1e-9) update.value = patch.value;
    if (currentSeverity !== nextSeverity) update.severity = nextSeverity;
    if (currentAuditNote.trim() !== nextAuditNote) update.auditNote = nextAuditNote;

    if (Object.keys(update).length > 0) {
      await apiRequest<{ rule: BackendRule }>(`/rules/${numericId}`, {
        method: 'PUT',
        body: update,
      });
    }
    if (currentActive !== patch.active) {
      await apiRequest<{ rule: BackendRule }>(`/rules/${numericId}/status`, {
        method: 'PATCH',
        body: { isActive: patch.active },
      });
    }
    return rulesApi.listRules(session);
  },

  async resetRules(session: ExpertSession): Promise<LoanEligibilityRule[]> {
    assertAuthorized(session);
    const response = await apiRequest<{ items: BackendRule[] }>('/rules/reset', {
      method: 'POST',
    });
    return response.items.map(mapRule);
  },
};

// <<< TASK 9.2 — LOAN ELIGIBILITY RULES MANAGEMENT — END
