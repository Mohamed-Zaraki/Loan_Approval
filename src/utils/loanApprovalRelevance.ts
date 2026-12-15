// ======================================================================
// >>> TASK 6.2 — PREDICTION DETAIL & LOAN APPROVAL RELEVANCE — START
// ======================================================================

import type { Prediction } from '../api/expertApi';
import { POLICY } from '../config';
import { formatPercent } from './format';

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

  const debtOk = input.debtRatio <= POLICY.maxDebtRatio;
  const missedOk = input.missedPayments <= POLICY.maxMissedPayments;
  const ltiOk = loanToIncome <= POLICY.maxLoanToIncome;
  const ageOk = input.age >= POLICY.minAge && input.age <= POLICY.maxAge;

  const policyEligible = debtOk && missedOk && ltiOk && ageOk;

  let alignment: RelevanceAlignment;
  let alignmentLabel: string;
  let summary: string;

  if (predictedClass === 'approved' && policyEligible) {
    alignment = 'aligned';
    alignmentLabel = 'Aligned with lending policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Approved and all core LoanFlow eligibility thresholds pass.`;
  } else if (predictedClass === 'denied' && !policyEligible) {
    alignment = 'aligned';
    alignmentLabel = 'Aligned with lending policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Denied, matching one or more breached LoanFlow policy thresholds.`;
  } else if (predictedClass === 'approved' && !policyEligible) {
    alignment = 'policy-conflict';
    alignmentLabel = 'Policy conflict — review required';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Approved despite breached LoanFlow policy rules. Do not rely on this score without manual underwriting.`;
  } else {
    alignment = 'conservative-denial';
    alignmentLabel = 'Conservative denial vs policy';
    summary = `${prediction.modelName} (${prediction.modelVersion}) predicts Denied even though core policy thresholds pass; check risk signals below for borderline affordability.`;
  }

  const signals: RelevanceSignal[] = [
    {
      label: 'Debt-to-income ratio',
      detail: `${formatPercent(input.debtRatio)} (policy ceiling ${formatPercent(POLICY.maxDebtRatio, 0)})`,
      tone: debtOk ? (input.debtRatio <= 0.32 ? 'positive' : 'neutral') : 'risk',
    },
    {
      label: 'Repayment history',
      detail:
        input.missedPayments === 0
          ? 'No missed payments'
          : `${input.missedPayments} missed payment${input.missedPayments === 1 ? '' : 's'} (max ${POLICY.maxMissedPayments})`,
      tone: input.missedPayments === 0 ? 'positive' : missedOk ? 'neutral' : 'risk',
    },
    {
      label: 'Employment stability',
      detail: input.employment,
      tone:
        input.employment === 'Permanent contract' || input.employment === 'Civil servant'
          ? 'positive'
          : 'neutral',
    },
    {
      label: 'Loan-to-income multiple',
      detail: `${loanToIncome.toFixed(1)}× monthly income (max ${POLICY.maxLoanToIncome}×)`,
      tone: ltiOk ? 'neutral' : 'risk',
    },
  ];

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
