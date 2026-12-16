// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

// Expert model adapter backed by the LoanFlow API.
//
//   GET  /api/models                                 -> trained model registry
//   GET  /api/expert/models/:ref/predictions         -> stored predictions
//   PUT  /api/expert/predictions/:id/review          -> updated prediction
//
// Predictions and reviews are evidence recorded by the backend. The demo
// "simulate save failure" switch only lives in the browser and calls nothing.

import { apiRequest } from './client';
import { ApiError } from './errors';

export type PredictedClass = 'approved' | 'denied';
export type ConfidenceBand = 'high' | 'medium' | 'low';
export type ReviewDecision = 'agree' | 'disagree';
export type ReviewStatus = 'pending' | 'validated' | 'flagged';
export type DomainMeaningfulness = 'meaningful' | 'needs-context' | 'not-meaningful';
export type EmploymentType =
  | 'Permanent contract'
  | 'Fixed-term contract'
  | 'Freelance'
  | 'Civil servant';

export interface ScoredInput {
  applicantName: string;
  age: number;
  job: string;
  employment: EmploymentType;
  monthlyIncome: number;
  existingMonthlyDebt: number;
  loanAmount: number;
  durationMonths: number;
  estimatedMonthlyPayment: number;
  debtRatio: number;
  missedPayments: number;
  purpose: string;
}

export interface PredictionReview {
  decision: ReviewDecision;
  domainMeaningfulness?: DomainMeaningfulness;
  note: string;
  status: ReviewStatus;
  reviewedBy: string;
  reviewedAt: string;
  /** Status the prediction had before this review was saved. */
  previousStatus: ReviewStatus;
}

export interface TrainedModelInfo {
  id: string;
  name: string;
  version: string;
  family: string;
  threshold: number;
  summary: string;
  trainingSet: string;
  trainedAt: string;
  keyFeatures: string[];
  intendedUse: string;
  knownLimitations: string;
}

export interface Prediction {
  id: string;
  applicationRef: string;
  scoredAt: string;
  modelId: string;
  modelName: string;
  modelVersion: string;
  modelFamily: string;
  predictedClass: PredictedClass;
  /** Probability for each class, 0–1. */
  scores: Record<PredictedClass, number>;
  confidence: number;
  confidenceBand: ConfidenceBand;
  /** Decision threshold in force when the prediction was stored. */
  threshold: number;
  /** Null until the evaluation set is labelled. */
  groundTruth: PredictedClass | null;
  input: ScoredInput;
  review: PredictionReview | null;
}

export interface ReviewInput {
  decision: ReviewDecision;
  domainMeaningfulness?: DomainMeaningfulness;
  status: ReviewStatus;
  note: string;
}

export const MODEL_THRESHOLD = 0.5;

/** Mutable in place when the registry is refreshed so ESM live bindings update. */
export const TRAINED_MODELS: TrainedModelInfo[] = [];

export function getTrainedModelInfo(modelId: string): TrainedModelInfo | undefined {
  return TRAINED_MODELS.find((model) => model.id === modelId);
}

export const CONFIDENCE_BANDS: { id: ConfidenceBand; label: string; hint: string }[] = [
  { id: 'high', label: 'High', hint: '≥ 80% confidence' },
  { id: 'medium', label: 'Medium', hint: '62–79% confidence' },
  { id: 'low', label: 'Low', hint: '< 62% confidence' },
];

export const PREDICTED_CLASS_LABEL: Record<PredictedClass, string> = {
  approved: 'Approved',
  denied: 'Denied',
};

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  pending: 'Pending review',
  validated: 'Validated',
  flagged: 'Flagged for retraining',
};

export const DOMAIN_MEANINGFULNESS_LABEL: Record<DomainMeaningfulness, string> = {
  meaningful: 'Meaningful & domain-relevant',
  'needs-context': 'Needs business context',
  'not-meaningful': 'Not meaningful in lending domain',
};

interface BackendModelRow {
  modelId: number;
  name: string;
  algorithm: string;
  algorithmLabel?: string;
  datasetId: number | null;
  datasetName: string | null;
  status: string;
  metrics: Record<string, unknown> | null;
  config: Record<string, unknown> | null;
  trainedAt: string | null;
  createdAt: string | null;
}

interface BackendReview {
  decision: ReviewDecision;
  domainMeaningfulness?: DomainMeaningfulness | null;
  note: string;
  status: ReviewStatus;
  reviewedBy: string;
  reviewedAt: string | null;
  previousStatus: ReviewStatus;
}

interface BackendPrediction {
  id: string;
  applicationRef: string;
  scoredAt: string;
  modelId: string;
  modelName: string;
  modelVersion: string;
  modelFamily: string;
  predictedClass: PredictedClass;
  scores: Record<PredictedClass, number>;
  confidence: number;
  confidenceBand: ConfidenceBand;
  threshold: number;
  groundTruth: PredictedClass | null;
  input: ScoredInput;
  review: BackendReview | null;
}

function toTrainedModelInfo(model: BackendModelRow): TrainedModelInfo {
  const config = model.config ?? {};
  const rawFeatures = config.features;
  const features = Array.isArray(rawFeatures)
    ? rawFeatures.filter((item): item is string => typeof item === 'string')
    : [];
  const metrics = model.metrics ?? {};
  const accuracy = typeof metrics.accuracy === 'number' ? metrics.accuracy : null;
  const accuracyNote = accuracy !== null ? ` · ${(accuracy * 100).toFixed(1)}% test accuracy` : '';
  return {
    id: `model-${model.modelId}`,
    name: model.name,
    version: 'v1',
    family: model.algorithmLabel || model.algorithm,
    threshold: MODEL_THRESHOLD,
    summary: `${model.algorithmLabel || model.algorithm} trained on ${
      model.datasetName || 'an uploaded loan dataset'
    }${accuracyNote}.`,
    trainingSet: model.datasetName || 'Uploaded loan dataset',
    trainedAt: model.trainedAt ?? model.createdAt ?? '',
    keyFeatures: features.slice(0, 4),
    intendedUse: 'Decision support for loan eligibility review in the expert workspace.',
    knownLimitations:
      'Model output is evidence only and requires expert review before any lending decision.',
  };
}

function replaceTrainedModels(models: BackendModelRow[]): void {
  const available = models
    .filter((model) => model.status === 'TRAINED' || model.status === 'APPROVED')
    .map(toTrainedModelInfo);
  TRAINED_MODELS.splice(0, TRAINED_MODELS.length, ...available);
}

export async function refreshTrainedModels(): Promise<TrainedModelInfo[]> {
  const response = await apiRequest<{ items: BackendModelRow[] }>('/models');
  replaceTrainedModels(response.items);
  return TRAINED_MODELS;
}

function mapPrediction(row: BackendPrediction): Prediction {
  const review: PredictionReview | null = row.review
    ? {
        decision: row.review.decision,
        domainMeaningfulness: row.review.domainMeaningfulness ?? undefined,
        note: row.review.note ?? '',
        status: row.review.status ?? 'pending',
        reviewedBy: row.review.reviewedBy || 'Expert',
        reviewedAt: row.review.reviewedAt ?? '',
        previousStatus: row.review.previousStatus ?? 'pending',
      }
    : null;
  return {
    ...row,
    review,
  };
}

export const expertApi = {
  async listPredictions(modelId?: string): Promise<Prediction[]> {
    const ref = modelId && modelId !== 'all' ? modelId : 'all';
    const [modelsResponse, predictionsResponse] = await Promise.all([
      apiRequest<{ items: BackendModelRow[] }>('/models'),
      apiRequest<{ items: BackendPrediction[] }>(
        `/expert/models/${encodeURIComponent(ref)}/predictions`,
      ),
    ]);
    replaceTrainedModels(modelsResponse.items);
    const predictions = predictionsResponse.items.map(mapPrediction);
    if (predictions.length === 0) {
      throw new ApiError('No predictions are available for the selected model.', 404);
    }
    return predictions;
  },

  async savePredictionReview(
    predictionId: string,
    input: ReviewInput,
    _reviewer: string,
    options: { simulateFailure?: boolean } = {},
  ): Promise<Prediction> {
    if (options.simulateFailure) {
      throw new ApiError(
        'The review could not be saved because the workspace is offline. Your note is still here — retry when the connection is back.',
        503,
      );
    }

    const note = input.note.trim();
    if ((input.decision === 'disagree' || input.status === 'flagged') && !note) {
      throw new ApiError(
        'Add an interpretation note when you disagree or flag a prediction for retraining.',
        422,
      );
    }

    const response = await apiRequest<{ prediction: BackendPrediction }>(
      `/expert/predictions/${encodeURIComponent(predictionId)}/review`,
      {
        method: 'PUT',
        body: {
          decision: input.decision,
          domainMeaningfulness: input.domainMeaningfulness,
          status: input.status,
          note,
        },
      },
    );
    return mapPrediction(response.prediction);
  },
};

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
