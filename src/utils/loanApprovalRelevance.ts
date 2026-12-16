// ======================================================================
// >>> TASK 6.2 — PREDICTION DETAIL & LOAN APPROVAL RELEVANCE — START
// ======================================================================

import type { Prediction } from '../api/expertApi';
import { getRulesSync } from '../api/rulesApi';
import { formatPercent } from './format';
import { evaluateRulesAgainstMetrics } from './ruleEvaluation';

export type RelevanceAlignment = 'aligned' | 'policy-conflict' | 'conservative-denial';

export interface RelevanceSignal {
  label: string;
  detail: string;
  tone: 'positive' | 'risk' | 'neutral';
}

export interface LoanApprovalRelevance {
  policyEligible: boolean;
  alignment: RelevanceAlignment;
  alignmentLabel: string;
  summary: string;
  signals: RelevanceSignal[];
}

/**
 * Compares a trained AI model's prediction against LoanFlow's lending policy
 * rules so a Domain AI Expert can examine how the output relates to loan approval.
 */
export function evaluateLoanApprovalRelevance(prediction: Prediction): LoanApprovalRelevance {
  const { input, predictedClass } = prediction;
  const loanToIncome = input.monthlyIncome > 0 ? input.loanAmount / input.monthlyIncome : Infinity;
  const residualIncome =
    input.monthlyIncome - input.existingMonthlyDebt - input.estimatedMonthlyPayment;

  // Savings are not part of the scored prediction input, so savings rules are
  // omitted from the prediction-vs-policy comparison.
  const applicableRules = getRulesSync().filter(
    (rule) => rule.metricKey !== 'savings' && rule.metricKey !== 'savingsRatio',
  );
  const evaluatedRules = evaluateRulesAgainstMetrics(applicableRules, {
    age: input.age,
    debtRatio: input.debtRatio,
    missedPayments: input.missedPayments,
    loanToIncome,
    loanAmount: input.loanAmount,
    loanDuration: input.durationMonths,
    monthlyIncome: input.monthlyIncome,
    savings: 0,
    hasCDI:
      input.employment === 'Permanent contract' || input.employment === 'Civil servant' ? 1 : 0,
    incomeVerified: 1,
    isMarried: 0,
    numberOfChildren: 0,
    totalDebt: input.existingMonthlyDebt,
    monthlyPayment: input.estimatedMonthlyPayment,
    residualIncome,
    savingsRatio: 0,
  });

  const failedRules = evaluatedRules.filter((item) => !item.passed);
  const policyEligible = failedRules.length === 0;
  const failedNames = failedRules
    .slice(0, 3)
    .map((item) => item.rule.name)
    .join(', ');
  const extraFailures = failedRules.length > 3 ? ` +${failedRules.length - 3} more` : '';

  let alignment: RelevanceAlignment;
  let alignmentLabel: string;
  let summary: string;

  if (predictedClass === 'approved' && policyEligible) {
    alignment = 'aligned';
    alignmentLabel = 'Aligned with lending policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Approved and all ${evaluatedRules.length} active LoanFlow eligibility rules pass.`;
  } else if (predictedClass === 'denied' && !policyEligible) {
    alignment = 'aligned';
    alignmentLabel = 'Aligned with lending policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Denied, matching ${failedRules.length} breached active LoanFlow rule${failedRules.length === 1 ? '' : 's'}: ${failedNames}${extraFailures}.`;
  } else if (predictedClass === 'approved' && !policyEligible) {
    alignment = 'policy-conflict';
    alignmentLabel = 'Policy conflict — review required';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Approved despite ${failedRules.length} breached active LoanFlow rule${failedRules.length === 1 ? '' : 's'}: ${failedNames}${extraFailures}. Do not rely on this score without manual underwriting.`;
  } else {
    alignment = 'conservative-denial';
    alignmentLabel = 'Conservative denial vs policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Denied even though all ${evaluatedRules.length} active LoanFlow eligibility rules pass; check the risk signals below for borderline affordability.`;
  }

  const signals: RelevanceSignal[] = evaluatedRules.map((item) => ({
    label: item.rule.name,
    detail: `${item.formattedCurrent} vs ${item.rule.operator === 'lte' ? '≤' : '≥'} ${item.formattedThreshold} · ${item.rule.severity}`,
    tone: item.passed ? (item.rule.severity === 'required' ? 'positive' : 'neutral') : 'risk',
  }));

  return {
    policyEligible,
    alignment,
    alignmentLabel,
    summary,
    signals,
  };
}

// <<< TASK 6.2 — PREDICTION DETAIL & LOAN APPROVAL RELEVANCE — END

// ======================================================================
// >>> TASK 7.1 — MODEL INFORMATION & DOMAIN INTERPRETATION — START
// ======================================================================

export type DecisionMarginBand = 'decisive' | 'moderate' | 'borderline';

export interface DomainInterpretation {
  thresholdMargin: number;
  marginBand: DecisionMarginBand;
  marginLabel: string;
  residualIncome: number;
  paymentToIncomeRatio: number;
  businessContextNote: string;
}

/**
 * Interprets a prediction in the loan-approval business domain by computing
 * decision-boundary proximity and post-loan residual affordability.
 */
export function interpretPredictionInDomain(prediction: Prediction): DomainInterpretation {
  const { input, scores, threshold, predictedClass } = prediction;
  const thresholdMargin = Math.abs(scores.approved - threshold);

  let marginBand: DecisionMarginBand;
  let marginLabel: string;
  if (thresholdMargin >= 0.22) {
    marginBand = 'decisive';
    marginLabel = 'Decisive margin from threshold';
  } else if (thresholdMargin >= 0.08) {
    marginBand = 'moderate';
    marginLabel = 'Moderate margin from threshold';
  } else {
    marginBand = 'borderline';
    marginLabel = 'Borderline — near decision threshold';
  }

  const residualIncome = Math.round(
    input.monthlyIncome - input.existingMonthlyDebt - input.estimatedMonthlyPayment,
  );
  const paymentToIncomeRatio =
    input.monthlyIncome > 0 ? input.estimatedMonthlyPayment / input.monthlyIncome : 1;

  const businessContextNote =
    marginBand === 'borderline'
      ? `Approved probability (${formatPercent(scores.approved)}) sits within ${formatPercent(thresholdMargin)} of the ${formatPercent(threshold, 0)} cutoff. Small changes in debt or employment stability could flip the classification.`
      : predictedClass === 'approved'
        ? `The model places this application ${formatPercent(thresholdMargin)} above the approval cutoff with ${formatPercent(paymentToIncomeRatio)} of monthly income going to the new loan.`
        : `The model places this application ${formatPercent(thresholdMargin)} below the approval cutoff; verify whether the risk drivers justify denial in the lending domain.`;

  return {
    thresholdMargin,
    marginBand,
    marginLabel,
    residualIncome,
    paymentToIncomeRatio,
    businessContextNote,
  };
}

// <<< TASK 7.1 — MODEL INFORMATION & DOMAIN INTERPRETATION — END
