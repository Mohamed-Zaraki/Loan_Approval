// ======================================================================
// >>> TASK 10.2 — RULE CONDITION INSPECTOR & EVALUATION CONTEXT — START
// ======================================================================

import type { LoanEligibilityRule } from '../api/rulesApi';

export interface RuleConditionSummary {
  formula: string;
  isModified: boolean;
  baselineText: string;
  evaluationEffect: string;
}

function formatNumeric(value: number, unit: string): string {
  const formatted = value.toLocaleString('en-IE');
  return unit === '%' ? `${formatted}%` : `${formatted} ${unit}`;
}

/**
 * Produces a human-readable condition formula and evaluation impact summary
 * for a LoanFlow eligibility rule.
 */
export function summarizeRuleCondition(rule: LoanEligibilityRule): RuleConditionSummary {
  const op = rule.operator === 'lte' ? '≤' : '≥';
  const current = formatNumeric(rule.value, rule.unit);
  const baseline = formatNumeric(rule.defaultValue, rule.unit);
  const isModified = rule.value !== rule.defaultValue;

  const formula = `Applicant ${rule.metricLabel.toLowerCase()} ${op} ${current}`;

  let evaluationEffect: string;
  if (!rule.active) {
    evaluationEffect = 'Disabled — skipped during automated loan eligibility evaluation.';
  } else if (rule.severity === 'required') {
    evaluationEffect = `Required check — applications failing ${formula} cannot pass automated eligibility.`;
  } else {
    evaluationEffect = `Advisory check — applications failing ${formula} are flagged for manual review.`;
  }

  return {
    formula,
    isModified,
    baselineText: isModified ? `Modified (baseline: ${baseline})` : `Baseline default (${baseline})`,
    evaluationEffect,
  };
}

// <<< TASK 10.2 — RULE CONDITION INSPECTOR & EVALUATION CONTEXT — END
