// ======================================================================
// >>> TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — START
// ======================================================================

import { parseCsvDataset } from '../utils/csvDatasetParser';
import type { DatasetColumnInfo, DatasetRecord } from '../utils/csvDatasetParser';

export type ImputationStrategy = 'median' | 'mean' | 'drop-rows';
export type ScalingMethod = 'standard' | 'robust' | 'minmax';
export type EncodingMethod = 'one-hot' | 'target-encoded';

export interface DatasetFeatureStat {
  name: string;
  type: 'numeric' | 'categorical';
  missingRate: number;
  summary: string;
  correlationWithApproval: number;
}

export interface DatasetInfo {
  id: string;
  name: string;
  version: string;
  source: 'catalog' | 'uploaded';
  description: string;
  rows: number;
  featuresCount: number;
  missingRate: number;
  approvedRate: number;
  updatedAt: string;
  preprocessed: boolean;
  lastPipelineSummary?: string;
  features: DatasetFeatureStat[];
  columns: DatasetColumnInfo[];
  previewRecords: DatasetRecord[];
  qualityWarnings: string[];
}

export interface PreprocessingConfig {
  datasetId: string;
  imputation: ImputationStrategy;
  scaling: ScalingMethod;
  encoding: EncodingMethod;
  clipOutliers: boolean;
  trainSplitPercent: number;
}

export type TrainingAlgorithm =
  | 'XGBoost'
  | 'LightGBM'
  | 'Logistic Regression'
  | 'Neural Network (MLP)';

export interface TrainingRun {
  id: string;
  modelName: string;
  version?: string;
  algorithm: TrainingAlgorithm;
  datasetId: string;
  datasetName: string;
  threshold: number;
  learningRate: number;
  maxDepth: number;
  status: 'production' | 'candidate' | 'completed';
  accuracy: number;
  f1: number;
  rocAuc: number;
  createdAt: string;
}

const PREPROCESS_STORAGE_KEY = 'loanflow.ai.preprocessed.v1';
const TRAINING_STORAGE_KEY = 'loanflow.ai.trainingRuns.v1';
const UPLOADED_DATASETS_KEY = 'loanflow.ai.uploadedDatasets.v1';

const SAMPLE_LOAN_COLUMNS: DatasetColumnInfo[] = [
  {
    name: 'application_ref',
    dataType: 'categorical',
    missingCount: 0,
    missingRate: 0,
    uniqueCount: 22150,
    sampleValues: ['LF-2026-2041', 'LF-2026-2044', 'LF-2026-2047'],
    qualityIssues: ['High cardinality / identifier-like'],
  },
  {
    name: 'monthly_income',
    dataType: 'integer',
    missingCount: 465,
    missingRate: 0.021,
    uniqueCount: 112,
    sampleValues: ['2850', '4100', '1950'],
    qualityIssues: ['465 missing values'],
  },
  {
    name: 'debt_ratio',
    dataType: 'float',
    missingCount: 88,
    missingRate: 0.004,
    uniqueCount: 410,
    sampleValues: ['0.28', '0.43', '0.19'],
    qualityIssues: ['88 missing values'],
  },
  {
    name: 'missed_payments',
    dataType: 'integer',
    missingCount: 266,
    missingRate: 0.012,
    uniqueCount: 4,
    sampleValues: ['0', '1', '2'],
    qualityIssues: ['266 missing values'],
  },
  {
    name: 'employment_type',
    dataType: 'categorical',
    missingCount: 177,
    missingRate: 0.008,
    uniqueCount: 4,
    sampleValues: ['Permanent contract', 'Civil servant', 'Freelance'],
    qualityIssues: ['177 missing values'],
  },
  {
    name: 'approved',
    dataType: 'boolean',
    missingCount: 0,
    missingRate: 0,
    uniqueCount: 2,
    sampleValues: ['true', 'false'],
    qualityIssues: [],
  },
];

const SAMPLE_PREVIEW_RECORDS: DatasetRecord[] = [
  {
    application_ref: 'LF-2026-2041',
    monthly_income: 3400,
    debt_ratio: 0.27,
    missed_payments: 0,
    employment_type: 'Permanent contract',
    approved: true,
  },
  {
    application_ref: 'LF-2026-2044',
    monthly_income: null,
    debt_ratio: 0.44,
    missed_payments: 2,
    employment_type: 'Fixed-term contract',
    approved: false,
  },
  {
    application_ref: 'LF-2026-2047',
    monthly_income: 4250,
    debt_ratio: 0.21,
    missed_payments: 0,
    employment_type: 'Civil servant',
    approved: true,
  },
  {
    application_ref: 'LF-2026-2050',
    monthly_income: 1850,
    debt_ratio: 0.51,
    missed_payments: 3,
    employment_type: 'Freelance',
    approved: false,
  },
];

const BASE_DATASETS: DatasetInfo[] = [
  {
    id: 'ds-retail-2026',
    name: 'LoanFlow Retail Portfolio',
    version: '2026-Q4',
    source: 'catalog',
    description:
      'Primary labelled retail loan dataset covering applicant demographics, income, debt ratio, and repayment history.',
    rows: 22_150,
    featuresCount: 12,
    missingRate: 0.018,
    approvedRate: 0.58,
    updatedAt: '2026-12-10',
    preprocessed: true,
    lastPipelineSummary: 'Median imputation · Robust scaling · One-hot encoding · 80/20 split',
    columns: SAMPLE_LOAN_COLUMNS,
    previewRecords: SAMPLE_PREVIEW_RECORDS,
    qualityWarnings: [
      'monthly_income: 465 missing values',
      'missed_payments: 266 missing values',
    ],
    features: [
      {
        name: 'debt_ratio',
        type: 'numeric',
        missingRate: 0.004,
        summary: 'Mean 31.4% · 95th pct 48.2%',
        correlationWithApproval: -0.62,
      },
      {
        name: 'missed_payments',
        type: 'numeric',
        missingRate: 0.012,
        summary: '0 missed: 58% · ≥2 missed: 20%',
        correlationWithApproval: -0.54,
      },
      {
        name: 'monthly_income',
        type: 'numeric',
        missingRate: 0.021,
        summary: 'Median €2,850 · IQR €1,900–€4,100',
        correlationWithApproval: 0.41,
      },
      {
        name: 'employment_type',
        type: 'categorical',
        missingRate: 0.008,
        summary: '4 categories (Permanent 52%, Civil servant 18%)',
        correlationWithApproval: 0.37,
      },
      {
        name: 'loan_amount',
        type: 'numeric',
        missingRate: 0.0,
        summary: 'Median €18,500 · Max €50,000',
        correlationWithApproval: -0.24,
      },
    ],
  },
  {
    id: 'ds-holdout-q4',
    name: 'Hold-Out Evaluation Cohort',
    version: '2026-Q4-val',
    source: 'catalog',
    description:
      'Strict time-split evaluation cohort reserved for threshold calibration and out-of-time model verification.',
    rows: 4_820,
    featuresCount: 12,
    missingRate: 0.009,
    approvedRate: 0.55,
    updatedAt: '2026-12-12',
    preprocessed: true,
    lastPipelineSummary: 'Median imputation · Standard scaling · One-hot encoding · 100% eval',
    columns: SAMPLE_LOAN_COLUMNS,
    previewRecords: SAMPLE_PREVIEW_RECORDS,
    qualityWarnings: ['monthly_income: 53 missing values'],
    features: [
      {
        name: 'debt_ratio',
        type: 'numeric',
        missingRate: 0.002,
        summary: 'Mean 32.1% · 95th pct 49.0%',
        correlationWithApproval: -0.6,
      },
      {
        name: 'missed_payments',
        type: 'numeric',
        missingRate: 0.006,
        summary: '0 missed: 56% · ≥2 missed: 22%',
        correlationWithApproval: -0.51,
      },
      {
        name: 'monthly_income',
        type: 'numeric',
        missingRate: 0.011,
        summary: 'Median €2,750 · IQR €1,850–€3,950',
        correlationWithApproval: 0.39,
      },
    ],
  },
  {
    id: 'ds-raw-intake',
    name: 'Recent Intake Snapshot (Raw)',
    version: '2026-12-w2',
    source: 'catalog',
    description:
      'Unprocessed weekly intake snapshot requiring missing-value imputation, outlier clipping, and feature encoding before training.',
    rows: 3_140,
    featuresCount: 12,
    missingRate: 0.047,
    approvedRate: 0.53,
    updatedAt: '2026-12-14',
    preprocessed: false,
    columns: SAMPLE_LOAN_COLUMNS,
    previewRecords: SAMPLE_PREVIEW_RECORDS,
    qualityWarnings: [
      'monthly_income: 5.4% missing values',
      'debt_ratio: outliers up to 74%',
      'employment_type: 3.1% unmapped values',
    ],
    features: [
      {
        name: 'debt_ratio',
        type: 'numeric',
        missingRate: 0.029,
        summary: 'Mean 33.8% · Outliers up to 74%',
        correlationWithApproval: -0.57,
      },
      {
        name: 'monthly_income',
        type: 'numeric',
        missingRate: 0.054,
        summary: 'Median €2,600 · 5.4% missing',
        correlationWithApproval: 0.36,
      },
      {
        name: 'employment_type',
        type: 'categorical',
        missingRate: 0.031,
        summary: '4 categories · 3.1% unmapped',
        correlationWithApproval: 0.33,
      },
    ],
  },
];

const SEEDED_RUNS: TrainingRun[] = [
  {
    id: 'RUN-2026-104',
    modelName: 'LoanRisk-XGBoost v1.4',
    algorithm: 'XGBoost',
    datasetId: 'ds-retail-2026',
    datasetName: 'LoanFlow Retail Portfolio (2026-Q4)',
    threshold: 0.5,
    learningRate: 0.08,
    maxDepth: 6,
    status: 'production',
    accuracy: 0.874,
    f1: 0.882,
    rocAuc: 0.928,
    createdAt: '2026-11-18T14:20:00Z',
  },
  {
    id: 'RUN-2026-112',
    modelName: 'LoanRisk-LightGBM v2.0',
    algorithm: 'LightGBM',
    datasetId: 'ds-retail-2026',
    datasetName: 'LoanFlow Retail Portfolio (2026-Q4)',
    threshold: 0.52,
    learningRate: 0.05,
    maxDepth: 7,
    status: 'candidate',
    accuracy: 0.881,
    f1: 0.887,
    rocAuc: 0.934,
    createdAt: '2026-12-02T09:45:00Z',
  },
  {
    id: 'RUN-2026-098',
    modelName: 'LoanRisk-LogReg v1.2',
    algorithm: 'Logistic Regression',
    datasetId: 'ds-holdout-q4',
    datasetName: 'Hold-Out Evaluation Cohort (2026-Q4-val)',
    threshold: 0.5,
    learningRate: 0.01,
    maxDepth: 1,
    status: 'completed',
    accuracy: 0.829,
    f1: 0.841,
    rocAuc: 0.879,
    createdAt: '2026-10-25T16:10:00Z',
  },
];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in demo mode.
  }
}

/**
 * Synchronous access to candidate training runs saved in this browser. The
 * prediction and evaluation views use this so models trained in the AI
 * workbench immediately appear there without a backend call.
 */
export function getCustomTrainingRunsSync(): TrainingRun[] {
  const stored = readJson<TrainingRun[]>(TRAINING_STORAGE_KEY, []);
  return Array.isArray(stored)
    ? stored.filter((run) => run && typeof run.id === 'string' && typeof run.modelName === 'string')
    : [];
}

export const aiWorkbenchApi = {
  async listDatasets(): Promise<DatasetInfo[]> {
    await delay(220);
    const uploaded = readJson<DatasetInfo[]>(UPLOADED_DATASETS_KEY, []);
    const overrides = readJson<Record<string, { preprocessed: boolean; lastPipelineSummary: string; missingRate: number }>>(
      PREPROCESS_STORAGE_KEY,
      {},
    );
    return [...uploaded, ...BASE_DATASETS].map((dataset) => {
      const override = overrides[dataset.id];
      return override ? { ...dataset, ...override } : { ...dataset };
    });
  },

  async uploadDataset(fileName: string, csvText: string): Promise<DatasetInfo> {
    await delay(280);
    const parsed = parseCsvDataset(csvText);
    const cleanName = fileName.replace(/\.csv$/i, '') || 'Uploaded dataset';
    const dataset: DatasetInfo = {
      id: `ds-upload-${Date.now()}`,
      name: cleanName,
      version: 'uploaded',
      source: 'uploaded',
      description: `Uploaded CSV dataset (${parsed.rows} rows × ${parsed.columnsCount} columns) inspected in browser.`,
      rows: parsed.rows,
      featuresCount: parsed.columnsCount,
      missingRate: parsed.missingRate,
      approvedRate: 0.5,
      updatedAt: new Date().toISOString().slice(0, 10),
      preprocessed: false,
      features: parsed.columns.map((col) => ({
        name: col.name,
        type: col.dataType === 'integer' || col.dataType === 'float' ? 'numeric' : 'categorical',
        missingRate: col.missingRate,
        summary: `${col.uniqueCount} unique · e.g. ${col.sampleValues.join(', ') || '—'}`,
        correlationWithApproval: 0,
      })),
      columns: parsed.columns,
      previewRecords: parsed.previewRecords,
      qualityWarnings: parsed.qualityWarnings,
    };
    const existing = readJson<DatasetInfo[]>(UPLOADED_DATASETS_KEY, []);
    writeJson(UPLOADED_DATASETS_KEY, [dataset, ...existing]);
    return dataset;
  },

  async runPreprocessing(config: PreprocessingConfig): Promise<DatasetInfo> {
    await delay(420);
    const uploaded = readJson<DatasetInfo[]>(UPLOADED_DATASETS_KEY, []);
    const dataset = [...uploaded, ...BASE_DATASETS].find((item) => item.id === config.datasetId);
    if (!dataset) {
      throw new Error('Selected dataset could not be found.');
    }
    const summary = `${config.imputation} imputation · ${config.scaling} scaling · ${config.encoding} encoding${
      config.clipOutliers ? ' · outlier clipping' : ''
    } · ${config.trainSplitPercent}/${100 - config.trainSplitPercent} split`;

    const overrides = readJson<Record<string, { preprocessed: boolean; lastPipelineSummary: string; missingRate: number }>>(
      PREPROCESS_STORAGE_KEY,
      {},
    );
    overrides[dataset.id] = {
      preprocessed: true,
      lastPipelineSummary: summary,
      missingRate: 0,
    };
    writeJson(PREPROCESS_STORAGE_KEY, overrides);

    return {
      ...dataset,
      preprocessed: true,
      lastPipelineSummary: summary,
      missingRate: 0,
    };
  },

  async listTrainingRuns(): Promise<TrainingRun[]> {
    await delay(220);
    const custom = readJson<TrainingRun[]>(TRAINING_STORAGE_KEY, []);
    return [...custom, ...SEEDED_RUNS];
  },

  async startTrainingRun(input: {
    modelName: string;
    algorithm: TrainingRun['algorithm'];
    datasetId: string;
    datasetName: string;
    threshold: number;
    learningRate: number;
    maxDepth: number;
  }): Promise<TrainingRun> {
    await delay(520);
    const algoBonus =
      input.algorithm === 'Neural Network (MLP)'
        ? 0.022
        : input.algorithm === 'LightGBM'
          ? 0.018
          : input.algorithm === 'XGBoost'
            ? 0.014
            : -0.025;
    const depthBonus =
      input.algorithm === 'Logistic Regression'
        ? 0
        : input.algorithm === 'Neural Network (MLP)'
          ? Math.min(0.016, input.maxDepth * 0.0022)
          : Math.min(0.012, input.maxDepth * 0.0015);
    const accuracy = Math.min(0.94, Math.max(0.79, 0.858 + algoBonus + depthBonus));
    const f1 = Math.min(0.95, accuracy + 0.009);
    const rocAuc = Math.min(0.97, accuracy + 0.052);
    const parsedVersion = input.modelName.match(/\b(v\d+(?:\.\d+)*)\b/i)?.[1];

    const run: TrainingRun = {
      id: `RUN-2026-${Math.floor(200 + Math.random() * 799)}`,
      modelName: input.modelName.trim() || `LoanRisk-${input.algorithm}`,
      version: parsedVersion ?? 'candidate',
      algorithm: input.algorithm,
      datasetId: input.datasetId,
      datasetName: input.datasetName,
      threshold: input.threshold,
      learningRate: input.learningRate,
      maxDepth: input.maxDepth,
      status: 'candidate',
      accuracy,
      f1,
      rocAuc,
      createdAt: new Date().toISOString(),
    };

    const existing = readJson<TrainingRun[]>(TRAINING_STORAGE_KEY, []);
    writeJson(TRAINING_STORAGE_KEY, [run, ...existing]);
    return run;
  },
};

// <<< TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — END
