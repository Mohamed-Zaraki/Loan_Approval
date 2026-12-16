import { ANNUAL_INTEREST_RATE } from '../config';
import { getRulesSync } from '../api/rulesApi';
import type {
  Assessment,
  EligibilityCheck,
  LoanApplicationInput,
  Recommendation,
} from '../types';
import { formatCurrency } from './format';
import { evaluateRulesAgainstMetrics } from './ruleEvaluation';

export function calculateMonthlyPayment(
  principal: number,
  annualRate: number,
  months: number,
): number {
  if (!Number.isFinite(principal) || principal <= 0 || months <= 0) return 0;
  const monthlyRate = annualRate / 12;
  if (monthlyRate === 0) return principal / months;
  return (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}

export function assessLoan(input: LoanApplicationInput): Assessment {
  const {
    applicant,
    monthlyIncome,
    totalDebt,
    savings,
    loanAmount,
    loanDuration,
    missedPayments,
    incomeVerified,
  } = input;

  const monthlyPayment = calculateMonthlyPayment(loanAmount, ANNUAL_INTEREST_RATE, loanDuration);
  const totalRepayment = monthlyPayment * Math.max(loanDuration, 0);
  const totalInterest = Math.max(totalRepayment - loanAmount, 0);
  const debtRatio = monthlyIncome > 0 ? (totalDebt + monthlyPayment) / monthlyIncome : 1;
  const residualIncome = monthlyIncome - totalDebt - monthlyPayment;
  const loanToIncome = monthlyIncome > 0 ? loanAmount / monthlyIncome : Infinity;

  const activeRules = getRulesSync();
  const evaluatedRules = evaluateRulesAgainstMetrics(activeRules, {
    age: applicant.age,
    debtRatio,
    missedPayments,
    loanToIncome,
    loanAmount,
    loanDuration,
    monthlyIncome,
    savings,
    hasCDI: applicant.hasCDI ? 1 : 0,
    incomeVerified: incomeVerified ? 1 : 0,
    isMarried: applicant.isMarried ? 1 : 0,
    numberOfChildren: applicant.numberOfChildren,
    totalDebt,
    monthlyPayment,
    residualIncome,
    savingsRatio: monthlyPayment > 0 ? savings / monthlyPayment : 0,
  });

  const checks: EligibilityCheck[] = evaluatedRules.map(({ rule, passed, formattedCurrent, formattedThreshold }) => ({
    id: rule.id,
    label: rule.name,
    detail: `${formattedCurrent} · rule ${rule.operator === 'lte' ? '≤' : '≥'} ${formattedThreshold} (${rule.metricLabel})`,
    passed,
    severity: rule.severity,
  }));

  checks.push({
    id: 'income',
    label: 'Income verified',
    detail: incomeVerified
      ? 'Supporting income document attached'
      : 'No proof of income provided',
    passed: incomeVerified,
    severity: 'required',
  });
  checks.push({
    id: 'cdi',
    label: 'Stable employment',
    detail: applicant.hasCDI ? 'Permanent contract (CDI)' : 'No permanent contract',
    passed: applicant.hasCDI,
    severity: 'advisory',
  });
  const hasActiveSavingsRule = activeRules.some(
    (rule) => rule.active && rule.metricKey === 'savings',
  );
  if (!hasActiveSavingsRule) {
    checks.push({
      id: 'savings',
      label: 'Savings buffer',
      detail: `${formatCurrency(savings)} saved · one installment is ${formatCurrency(monthlyPayment)}`,
      passed: monthlyPayment > 0 && savings >= monthlyPayment,
      severity: 'advisory',
    });
  }

  const requiredFailures = checks.filter((check) => check.severity === 'required' && !check.passed).length;
  const advisoryFailures = checks.filter((check) => check.severity === 'advisory' && !check.passed).length;

  const score = Math.max(0, Math.round(100 - requiredFailures * 28 - advisoryFailures * 7));
  const recommendation: Recommendation =
    requiredFailures > 0 ? 'high-risk' : advisoryFailures > 0 ? 'review' : 'strong';

  return {
    monthlyPayment,
    totalRepayment,
    totalInterest,
    debtRatio,
    residualIncome,
    checks,
    score,
    recommendation,
  };
}

export function recommendationCopy(recommendation: Recommendation): { title: string; description: string } {
  switch (recommendation) {
    case 'strong':
      return {
        title: 'Strong profile',
        description: 'All core criteria are met and no advisory flags were raised. A low-risk candidate for approval.',
      };
    case 'review':
      return {
        title: 'Manual review advised',
        description: 'Core criteria are met, but some advisory checks failed. Weigh the applicant profile before deciding.',
      };
    case 'high-risk':
      return {
        title: 'High risk',
        description: 'One or more required criteria are not met. Denial is recommended unless compensating factors apply.',
      };
  }
}
