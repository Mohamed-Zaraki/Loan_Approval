// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

import type { PredictedClass, Prediction } from '../api/expertApi';

export interface ConfusionCounts {
  /** Predicted approved, actually approved. */
  tp: number;
  /** Predicted approved, actually denied. */
  fp: number;
  /** Predicted denied, actually approved. */
  fn: number;
  /** Predicted denied, actually denied. */
  tn: number;
}

export interface EvaluationMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
}

export interface ClassMetric {
  id: PredictedClass;
  precision: number;
  recall: number;
  support: number;
  predicted: number;
}

export interface EvaluationDataset {
  name: string;
  size: number;
  labelled: number;
  positives: number;
  negatives: number;
  labelledOn: string;
  evaluatedOn: string;
}

export interface ModelEvaluation {
  threshold: number;
  metrics: EvaluationMetrics;
  confusion: ConfusionCounts;
  perClass: ClassMetric[];
  dataset: EvaluationDataset;
}

export const EVALUATION_DATASET = {
  name: 'LoanFlow hold-out set · 2026-Q4',
  labelledOn: '2026-11-30',
  evaluatedOn: '2026-12-02',
};

function safeDivide(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

/**
 * Rank-based ROC-AUC. Tied scores receive the average rank so the result is
 * deterministic across reloads.
 */
function computeRocAuc(labelled: Prediction[]): number {
  const positives = labelled.filter((prediction) => prediction.groundTruth === 'approved');
  const negatives = labelled.filter((prediction) => prediction.groundTruth === 'denied');
  if (positives.length === 0 || negatives.length === 0) return 0.5;

  const sorted = [...labelled].sort(
    (a, b) => a.scores.approved - b.scores.approved,
  );
  const rankById = new Map<string, number>();

  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (
      end + 1 < sorted.length &&
      sorted[end + 1].scores.approved === sorted[index].scores.approved
    ) {
      end += 1;
    }
    const averageRank = (index + 1 + end + 1) / 2;
    for (let cursor = index; cursor <= end; cursor += 1) {
      rankById.set(sorted[cursor].id, averageRank);
    }
    index = end + 1;
  }

  const positiveRankSum = positives.reduce(
    (sum, prediction) => sum + (rankById.get(prediction.id) ?? 0),
    0,
  );
  return (
    (positiveRankSum - (positives.length * (positives.length + 1)) / 2) /
    (positives.length * negatives.length)
  );
}

/**
 * Recomputes the evaluation for a decision threshold. The evaluation set is
 * the labelled part of the prediction feed; changing the threshold only moves
 * the confusion matrix, never the ROC-AUC (which is threshold-independent).
 */
export function computeEvaluation(
  predictions: Prediction[],
  threshold: number,
): ModelEvaluation {
  const labelled = predictions.filter((prediction) => prediction.groundTruth !== null);

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;

  for (const prediction of labelled) {
    const actual = prediction.groundTruth;
    const predicted = prediction.scores.approved >= threshold ? 'approved' : 'denied';
    if (predicted === 'approved' && actual === 'approved') tp += 1;
    else if (predicted === 'approved' && actual === 'denied') fp += 1;
    else if (predicted === 'denied' && actual === 'approved') fn += 1;
    else tn += 1;
  }

  const precision = safeDivide(tp, tp + fp);
  const recall = safeDivide(tp, tp + fn);
  const accuracy = safeDivide(tp + tn, labelled.length);
  const f1 = safeDivide(2 * precision * recall, precision + recall);

  const positives = labelled.filter((prediction) => prediction.groundTruth === 'approved').length;
  const negatives = labelled.length - positives;
  const predictedApproved = tp + fp;
  const predictedDenied = fn + tn;

  return {
    threshold,
    metrics: {
      accuracy,
      precision,
      recall,
      f1,
      rocAuc: computeRocAuc(labelled),
    },
    confusion: { tp, fp, fn, tn },
    perClass: [
      {
        id: 'approved',
        precision,
        recall,
        support: positives,
        predicted: predictedApproved,
      },
      {
        id: 'denied',
        precision: safeDivide(tn, tn + fn),
        recall: safeDivide(tn, tn + fp),
        support: negatives,
        predicted: predictedDenied,
      },
    ],
    dataset: {
      name: EVALUATION_DATASET.name,
      size: predictions.length,
      labelled: labelled.length,
      positives,
      negatives,
      labelledOn: EVALUATION_DATASET.labelledOn,
      evaluatedOn: EVALUATION_DATASET.evaluatedOn,
    },
  };
}

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
