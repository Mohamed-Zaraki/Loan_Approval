import type { LoanEligibilityRule, RuleMetricKey } from '../api/rulesApi';

export interface RuleMetrics {
  age: number;
  /** Debt-to-income ratio as a fraction, e.g. 0.4 for 40%. */
  debtRatio: number;
  missedPayments: number;
  loanToIncome: number;
  loanAmount: number;
  loanDuration: number;
  monthlyIncome: number;
  savings: number;
}

export interface EvaluatedRule {
  rule: LoanEligibilityRule;
  current: number;
  passed: boolean;
  formattedCurrent: string;
  formattedThreshold: string;
  formula: string;
}

export function formatRuleValue(value: number, unit: string): string {
  const formatted = value.toLocaleString('en-IE', { maximumFractionDigits: 2 });
  return unit === '%' ? `${formatted}%` : `${formatted} ${unit}`.trim();
}

function metricValue(metricKey: RuleMetricKey, metrics: RuleMetrics): number {
  switch (metricKey) {
    case 'debtRatio':
      return metrics.debtRatio * 100;
    case 'missedPayments':
      return metrics.missedPayments;
    case 'loanToIncome':
      return Number.isFinite(metrics.loanToIncome) ? metrics.loanToIncome : 999_999;
    case 'age':
      return metrics.age;
    case 'loanAmount':
      return metrics.loanAmount;
    case 'loanDuration':
      return metrics.loanDuration;
    case 'monthlyIncome':
      return metrics.monthlyIncome;
    case 'savings':
      return metrics.savings;
  }
}

/**
 * Evaluates every active eligibility rule against a concrete set of loan
 * metrics. Disabled rules are skipped, so the Domain Expert's activation
 * toggles take effect immediately in the frontend assessment.
 */
export function evaluateRulesAgainstMetrics(
  rules: LoanEligibilityRule[],
  metrics: RuleMetrics,
): EvaluatedRule[] {
  return rules
    .filter((rule) => rule.active)
    .map((rule) => {
      const current = metricValue(rule.metricKey, metrics);
      const passed = rule.operator === 'lte' ? current <= rule.value : current >= rule.value;
      const op = rule.operator === 'lte' ? '≤' : '≥';
      const formattedCurrent = formatRuleValue(current, rule.unit);
      const formattedThreshold = formatRuleValue(rule.value, rule.unit);
      return {
        rule,
        current,
        passed,
        formattedCurrent,
        formattedThreshold,
        formula: `${rule.metricLabel}: ${formattedCurrent} ${op} ${formattedThreshold}`,
      };
    });
}
