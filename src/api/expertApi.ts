// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

// ======================================================================
// Expert model adapter.
//
// Backend-backed contract (preserved from the API integration):
//
//   GET  /api/models                                 -> trained model registry
//   GET  /api/expert/models/:ref/predictions         -> stored predictions
//   PUT  /api/expert/predictions/:id/review          -> updated prediction
//
// When the backend is unreachable, or the visitor is using a local frontend
// demo account, this module falls back to a deterministic demo evaluation set
// and keeps validation reviews plus integration decisions in localStorage.
// Those reviews are demo evidence: they are not a lending decision and never
// change an application status.
// ======================================================================

import { ANNUAL_INTEREST_RATE } from '../config';
import { calculateMonthlyPayment } from '../utils/loan';
import { getCustomTrainingRunsSync } from './aiWorkbenchApi';
import type { TrainingRun } from './aiWorkbenchApi';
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

export interface IntegrationDecision {
  modelId: string;
  modelName: string;
  modelVersion: string;
  status: 'approved' | 'blocked';
  note: string;
  decidedBy: string;
  decidedAt: string;
}

export const MODEL_THRESHOLD = 0.5;

const SEEDED_MODELS: TrainedModelInfo[] = [
  {
    id: 'loan-risk-xgb-v1.4',
    name: 'LoanRisk-XGBoost',
    version: 'v1.4',
    family: 'Gradient Boosted Trees',
    threshold: 0.5,
    summary: 'Primary production scoring model trained on historical retail loan outcomes.',
    trainingSet: 'Retail Loan Portfolio 2022–2025 (18,400 labelled applications)',
    trainedAt: '2026-11-18',
    keyFeatures: [
      'Debt-to-income ratio',
      'Missed payments (12m)',
      'Employment contract type',
      'Loan-to-income multiple',
    ],
    intendedUse: 'Decision-support risk scoring for retail consumer & home-improvement loans.',
    knownLimitations:
      'May underweight irregular freelance income stability when debt ratio is borderline.',
  },
  {
    id: 'loan-risk-lgbm-v2.0',
    name: 'LoanRisk-LightGBM',
    version: 'v2.0',
    family: 'Histogram Gradient Boosting',
    threshold: 0.52,
    summary: 'Candidate challenger model tuned for tighter debt-to-income sensitivity.',
    trainingSet: 'Retail Loan Portfolio 2023–2026 (22,150 labelled applications)',
    trainedAt: '2026-12-02',
    keyFeatures: [
      'Debt-to-income ratio',
      'Monthly payment burden',
      'Missed payments (12m)',
      'Applicant age band',
    ],
    intendedUse: 'Challenger evaluation for stricter affordability screening.',
    knownLimitations:
      'Higher threshold (52%) can produce conservative denials for mid-income permanent staff.',
  },
  {
    id: 'loan-risk-logreg-v1.2',
    name: 'LoanRisk-LogReg',
    version: 'v1.2',
    family: 'Calibrated Logistic Regression',
    threshold: 0.5,
    summary: 'Interpretable linear baseline used for policy-alignment benchmarking.',
    trainingSet: 'Baseline Policy-Aligned Cohort 2022–2025 (14,900 applications)',
    trainedAt: '2026-10-25',
    keyFeatures: [
      'Debt-to-income ratio',
      'Missed payments (12m)',
      'Employment contract type',
      'Loan duration',
    ],
    intendedUse: 'Linear interpretability benchmark and policy-consistency auditing.',
    knownLimitations:
      'Linear combination cannot capture non-linear interactions between high debt and short terms.',
  },
];

/** Mutable in place when the registry is refreshed so ESM live bindings update. */
export const TRAINED_MODELS: TrainedModelInfo[] = SEEDED_MODELS.map((model) => ({ ...model }));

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

function customRunToModelInfo(run: TrainingRun): TrainedModelInfo {
  return {
    id: run.id,
    name: run.modelName,
    version: run.version ?? 'candidate',
    family:
      run.algorithm === 'Neural Network (MLP)'
        ? 'Feed-forward Neural Network (MLP)'
        : run.algorithm,
    threshold: run.threshold,
    summary: `Candidate model trained in the AI workbench on ${run.datasetName}.`,
    trainingSet: run.datasetName,
    trainedAt: run.createdAt.slice(0, 10),
    keyFeatures: [
      'Debt-to-income ratio',
      'Missed payments (12m)',
      'Monthly income',
      'Loan-to-income multiple',
    ],
    intendedUse: 'Candidate model staged for evaluation before any production promotion.',
    knownLimitations:
      'Metrics come from the frontend training simulation; validate against the held-out cohort before integration.',
  };
}

/** All registered models plus candidate runs trained in this browser. */
export function getAllTrainedModelInfos(): TrainedModelInfo[] {
  const models = TRAINED_MODELS.length > 0 ? TRAINED_MODELS : SEEDED_MODELS;
  const seen = new Set(models.map((model) => model.id));
  const custom = getCustomTrainingRunsSync()
    .filter((run) => !seen.has(run.id))
    .map(customRunToModelInfo);
  return [...models, ...custom];
}

export function getTrainedModelInfo(modelId: string): TrainedModelInfo | undefined {
  return (
    getAllTrainedModelInfos().find((model) => model.id === modelId) ??
    SEEDED_MODELS.find((model) => model.id === modelId)
  );
}

function replaceTrainedModels(models: BackendModelRow[]): void {
  const available = models
    .filter((model) => model.status === 'TRAINED' || model.status === 'APPROVED')
    .map(toTrainedModelInfo);
  if (available.length > 0) {
    TRAINED_MODELS.splice(0, TRAINED_MODELS.length, ...available);
  }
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

/** Backend/network failures fall back to the local demo evidence set. */
function canUseDemoFallback(error: unknown): boolean {
  if (error instanceof ApiError) {
    return (
      error.status === 0 ||
      error.status === 401 ||
      error.status === 403 ||
      error.status === 404 ||
      error.status >= 500
    );
  }
  return error instanceof TypeError;
}

const STORAGE_KEY = 'loanflow.expert.reviews.v1';
const INTEGRATION_STORAGE_KEY = 'loanflow.expert.integration.v1';
const RESPONSE_DELAY_MS = 520;
const PREDICTION_COUNT = 64;
const SCORED_BASE = Date.parse('2026-12-14T18:00:00Z');

const backendPredictions = new Map<string, Prediction>();

const EMPLOYMENTS: EmploymentType[] = [
  'Permanent contract',
  'Permanent contract',
  'Permanent contract',
  'Fixed-term contract',
  'Freelance',
  'Civil servant',
];

const JOBS = [
  'Nurse',
  'Teacher',
  'Accountant',
  'Software engineer',
  'Shop owner',
  'Bus driver',
  'Civil servant',
  'Electrician',
  'Sales manager',
  'Pharmacist',
];

const PURPOSES = [
  'Home renovation',
  'Vehicle purchase',
  'Business expansion',
  'Debt consolidation',
  'Education',
  'Medical expenses',
  'Equipment purchase',
];

const FIRST_NAMES = [
  'Amine',
  'Sofia',
  'Yacine',
  'Nadia',
  'Karim',
  'Leila',
  'Rachid',
  'Ines',
  'Mehdi',
  'Farida',
  'Samir',
  'Amina',
];

const LAST_NAMES = [
  'Benali',
  'Cherif',
  'Haddad',
  'Kaddour',
  'Mansouri',
  'Bouzid',
  'Amrani',
  'Taleb',
  'Saidi',
  'Belkacem',
];

const DURATIONS = [12, 18, 24, 36, 48, 60];

const EMPLOYMENT_WEIGHT: Record<EmploymentType, number> = {
  'Permanent contract': 0.9,
  'Fixed-term contract': -0.35,
  Freelance: -0.55,
  'Civil servant': 0.65,
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Small deterministic PRNG so every reload shows the same evaluation set. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function gaussian(next: () => number): number {
  const u = Math.max(next(), Number.EPSILON);
  const v = Math.max(next(), Number.EPSILON);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function pick<T>(next: () => number, values: readonly T[]): T {
  return values[Math.floor(next() * values.length)];
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function confidenceBand(confidence: number): ConfidenceBand {
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.62) return 'medium';
  return 'low';
}

function missedPayments(next: () => number): number {
  const draw = next();
  if (draw < 0.58) return 0;
  if (draw < 0.8) return 1;
  if (draw < 0.94) return 2;
  return 3;
}

/** Risk score shared by the model output and the hidden ground truth. */
function riskLogit(input: ScoredInput): number {
  const burden =
    input.monthlyIncome > 0 ? input.estimatedMonthlyPayment / input.monthlyIncome : 1;
  const loanToIncome = input.monthlyIncome > 0 ? input.loanAmount / input.monthlyIncome : 10;

  return (
    1.05 -
    8.5 * Math.max(0, input.debtRatio - 0.28) -
    0.9 * input.missedPayments -
    3.2 * Math.max(0, burden - 0.2) -
    0.22 * Math.max(0, loanToIncome - 2.5) +
    EMPLOYMENT_WEIGHT[input.employment] +
    (input.age >= 25 && input.age <= 58 ? 0.2 : -0.35)
  );
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function generatePrediction(
  next: () => number,
  model: Pick<TrainedModelInfo, 'id' | 'name' | 'version' | 'family' | 'threshold'>,
  options: {
    id: string;
    applicationRef: string;
    scoredAt: string;
    labelled: boolean;
    modelBias: number;
  },
): Prediction {
  const employment = pick(next, EMPLOYMENTS);
  const applicantName = `${pick(next, FIRST_NAMES)} ${pick(next, LAST_NAMES)}`;
  const age = 22 + Math.floor(next() * 43);
  const monthlyIncome = Math.max(1200, Math.round((1200 + next() * 4800) / 50) * 50);
  const loanAmount = Math.max(5000, Math.round((5000 + next() * 45000) / 500) * 500);
  const durationMonths = pick(next, DURATIONS);
  const estimatedMonthlyPayment = calculateMonthlyPayment(
    loanAmount,
    ANNUAL_INTEREST_RATE,
    durationMonths,
  );
  const existingMonthlyDebt = Math.round(monthlyIncome * (0.03 + next() * 0.3));
  const debtRatio = (existingMonthlyDebt + estimatedMonthlyPayment) / monthlyIncome;

  const input: ScoredInput = {
    applicantName,
    age,
    job: pick(next, JOBS),
    employment,
    monthlyIncome,
    existingMonthlyDebt,
    loanAmount,
    durationMonths,
    estimatedMonthlyPayment,
    debtRatio,
    missedPayments: missedPayments(next),
    purpose: pick(next, PURPOSES),
  };

  const approvedScore = sigmoid(riskLogit(input) + options.modelBias + gaussian(next) * 1.05);
  const predictedClass: PredictedClass =
    approvedScore >= model.threshold ? 'approved' : 'denied';

  // The hidden label is correlated with the model input but not identical,
  // so the evaluation set contains real disagreements to review.
  const truthLogit = riskLogit(input) + gaussian(next) * 0.85;
  let groundTruth: PredictedClass = truthLogit >= 0 ? 'approved' : 'denied';
  if (next() < 0.04) {
    groundTruth = groundTruth === 'approved' ? 'denied' : 'approved';
  }

  const confidence = Math.max(approvedScore, 1 - approvedScore);

  return {
    id: options.id,
    applicationRef: options.applicationRef,
    scoredAt: options.scoredAt,
    modelId: model.id,
    modelName: model.name,
    modelVersion: model.version,
    modelFamily: model.family,
    predictedClass,
    scores: {
      approved: approvedScore,
      denied: 1 - approvedScore,
    },
    confidence,
    confidenceBand: confidenceBand(confidence),
    threshold: model.threshold,
    groundTruth: options.labelled ? groundTruth : null,
    input,
    review: null,
  };
}

function baseDemoPredictions(): Prediction[] {
  const next = mulberry32(0x5eed1234);
  const models = TRAINED_MODELS.length > 0 ? TRAINED_MODELS : SEEDED_MODELS;

  return Array.from({ length: PREDICTION_COUNT }, (_, index) => {
    const model = models[index % models.length];
    const modelBias =
      model.id === 'loan-risk-lgbm-v2.0'
        ? -0.14
        : model.id === 'loan-risk-logreg-v1.2'
          ? 0.08
          : 0;
    return generatePrediction(next, model, {
      id: `PRED-2026-${String(1041 + index * 3)}`,
      applicationRef: `LF-2026-${String(2041 + index * 3)}`,
      scoredAt: new Date(SCORED_BASE - index * 5.4 * 60 * 60 * 1000).toISOString(),
      labelled: index % 16 !== 15,
      modelBias,
    });
  });
}

function seededReviews(base: Prediction[]): Record<string, PredictionReview> {
  const seed = (
    index: number,
    status: ReviewStatus,
    decision: ReviewDecision,
    note: string,
    reviewedBy: string,
    reviewedAt: string,
  ): [string, PredictionReview] | null => {
    const prediction = base[index];
    if (!prediction) return null;
    return [
      prediction.id,
      { status, decision, note, reviewedBy, reviewedAt, previousStatus: 'pending' },
    ];
  };

  const entries = [
    seed(
      2,
      'validated',
      'agree',
      'Debt ratio and repayment history match the lending policy. The score is plausible.',
      'Domain Expert',
      '2026-12-13T09:20:00.000Z',
    ),
    seed(
      5,
      'flagged',
      'disagree',
      'Approved despite three missed payments. The application should stay in manual review.',
      'Domain + AI Expert',
      '2026-12-13T14:05:00.000Z',
    ),
    seed(
      9,
      'validated',
      'agree',
      'High confidence and the features are representative of the approved portfolio.',
      'AI Expert',
      '2026-12-12T11:40:00.000Z',
    ),
    seed(
      14,
      'flagged',
      'disagree',
      'Low confidence with an income just above the minimum. The model needs a closer look.',
      'AI Expert',
      '2026-12-12T16:15:00.000Z',
    ),
    seed(
      21,
      'validated',
      'agree',
      'Denial is consistent with the debt-to-income policy threshold.',
      'Domain Expert',
      '2026-12-11T10:10:00.000Z',
    ),
  ].filter((entry): entry is [string, PredictionReview] => entry !== null);

  return Object.fromEntries(entries);
}

function readStoredReviews(): Record<string, PredictionReview> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PredictionReview>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeStoredReviews(reviews: Record<string, PredictionReview>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews));
  } catch {
    // Storage can be full or disabled; the in-memory response still returns.
  }
}

function clonePrediction(prediction: Prediction): Prediction {
  return {
    ...prediction,
    scores: { ...prediction.scores },
    input: { ...prediction.input },
    review: prediction.review ? { ...prediction.review } : null,
  };
}

function readIntegrationDecisions(): Record<string, IntegrationDecision> {
  try {
    const raw = window.localStorage.getItem(INTEGRATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, IntegrationDecision>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeIntegrationDecisions(decisions: Record<string, IntegrationDecision>): void {
  try {
    window.localStorage.setItem(INTEGRATION_STORAGE_KEY, JSON.stringify(decisions));
  } catch {
    // Ignore storage failures in demo mode.
  }
}

function predictionsWithReviews(): Prediction[] {
  const base = baseDemoPredictions();
  const stored = readStoredReviews();
  const seeded = seededReviews(base);
  const seen = new Set(TRAINED_MODELS.map((model) => model.id));
  const custom = getCustomTrainingRunsSync()
    .filter((run) => !seen.has(run.id))
    .flatMap((run) => {
      const runNext = mulberry32(hashString(run.id));
      const info = customRunToModelInfo(run);
      const baseTime = Date.parse(run.createdAt) || Date.now();
      return Array.from({ length: 8 }, (_, index) =>
        generatePrediction(runNext, info, {
          id: `PRED-${run.id}-${String(index + 1).padStart(2, '0')}`,
          applicationRef: `LF-2026-${String(7001 + index * 3)}`,
          scoredAt: new Date(baseTime - index * 90 * 60 * 1000).toISOString(),
          labelled: index % 8 !== 7,
          modelBias: run.algorithm === 'Neural Network (MLP)' ? -0.02 : 0,
        }),
      );
    });

  return [...base, ...custom].map((prediction) => {
    const review = stored[prediction.id] ?? seeded[prediction.id] ?? prediction.review ?? null;
    return clonePrediction({ ...prediction, review });
  });
}

export async function refreshTrainedModels(): Promise<TrainedModelInfo[]> {
  try {
    const response = await apiRequest<{ items: BackendModelRow[] }>('/models');
    replaceTrainedModels(response.items);
  } catch (error) {
    if (!canUseDemoFallback(error)) throw error;
    await delay(220);
  }
  return getAllTrainedModelInfos();
}

function saveLocalReview(
  predictionId: string,
  input: ReviewInput,
  reviewer: string,
  note: string,
): Prediction {
  const prediction =
    backendPredictions.get(predictionId) ??
    predictionsWithReviews().find((item) => item.id === predictionId) ??
    baseDemoPredictions().find((item) => item.id === predictionId);

  if (!prediction) throw new ApiError('This prediction no longer exists.', 404);

  const review: PredictionReview = {
    decision: input.decision,
    domainMeaningfulness: input.domainMeaningfulness,
    note,
    status: input.status,
    reviewedBy: reviewer || 'Expert',
    reviewedAt: new Date().toISOString(),
    previousStatus: prediction.review?.status ?? 'pending',
  };

  const stored = readStoredReviews();
  stored[predictionId] = review;
  writeStoredReviews(stored);

  const updated = clonePrediction({ ...prediction, review });
  backendPredictions.set(predictionId, updated);
  return updated;
}

export const expertApi = {
  async listPredictions(modelId?: string): Promise<Prediction[]> {
    const ref = modelId && modelId !== 'all' ? modelId : 'all';
    try {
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
      backendPredictions.clear();
      for (const prediction of predictions) backendPredictions.set(prediction.id, prediction);
      return predictions;
    } catch (error) {
      if (!canUseDemoFallback(error)) throw error;
      await delay(RESPONSE_DELAY_MS);
      const all = predictionsWithReviews();
      const predictions =
        modelId && modelId !== 'all'
          ? all.filter(
              (prediction) =>
                prediction.modelId === modelId || prediction.modelVersion === modelId,
            )
          : all;
      if (predictions.length === 0) {
        throw new ApiError('No predictions are available for the selected model.', 404);
      }
      return predictions;
    }
  },

  async savePredictionReview(
    predictionId: string,
    input: ReviewInput,
    reviewer: string,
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

    try {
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
      const saved = mapPrediction(response.prediction);
      backendPredictions.set(saved.id, saved);
      return saved;
    } catch (error) {
      if (!canUseDemoFallback(error)) throw error;
      await delay(420);
      return saveLocalReview(predictionId, input, reviewer, note);
    }
  },

  async getIntegrationDecision(modelId: string): Promise<IntegrationDecision | null> {
    await delay(180);
    return readIntegrationDecisions()[modelId] ?? null;
  },

  async saveIntegrationDecision(
    modelId: string,
    input: { status: IntegrationDecision['status']; note: string },
    reviewer: string,
  ): Promise<IntegrationDecision> {
    await delay(360);
    const info = getTrainedModelInfo(modelId);
    if (!info) throw new ApiError('The selected model could not be found.', 404);
    const note = input.note.trim();
    if (input.status === 'blocked' && !note) {
      throw new ApiError('Explain why this model is blocked from integration.', 422);
    }
    const decision: IntegrationDecision = {
      modelId,
      modelName: info.name,
      modelVersion: info.version,
      status: input.status,
      note,
      decidedBy: reviewer,
      decidedAt: new Date().toISOString(),
    };
    const decisions = readIntegrationDecisions();
    decisions[modelId] = decision;
    writeIntegrationDecisions(decisions);
    return decision;
  },
};

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
