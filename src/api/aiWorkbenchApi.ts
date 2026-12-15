// ======================================================================
// >>> TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — START
// ======================================================================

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
  description: string;
  rows: number;
  featuresCount: number;
  missingRate: number;
  approvedRate: number;
  updatedAt: string;
  preprocessed: boolean;
  lastPipelineSummary?: string;
  features: DatasetFeatureStat[];
}

export interface PreprocessingConfig {
  datasetId: string;
  imputation: ImputationStrategy;
  scaling: ScalingMethod;
  encoding: EncodingMethod;
  clipOutliers: boolean;
  trainSplitPercent: number;
}

export interface TrainingRun {
  id: string;
  modelName: string;
  algorithm: 'XGBoost' | 'LightGBM' | 'Logistic Regression';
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

const BASE_DATASETS: DatasetInfo[] = [
  {
    id: 'ds-retail-2026',
    name: 'LoanFlow Retail Portfolio',
    version: '2026-Q4',
    description:
      'Primary labelled retail loan dataset covering applicant demographics, income, debt ratio, and repayment history.',
    rows: 22_150,
    featuresCount: 12,
    missingRate: 0.018,
    approvedRate: 0.58,
    updatedAt: '2026-12-10',
    preprocessed: true,
    lastPipelineSummary: 'Median imputation · Robust scaling · One-hot encoding · 80/20 split',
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
    description:
      'Strict time-split evaluation cohort reserved for threshold calibration and out-of-time model verification.',
    rows: 4_820,
    featuresCount: 12,
    missingRate: 0.009,
    approvedRate: 0.55,
    updatedAt: '2026-12-12',
    preprocessed: true,
    lastPipelineSummary: 'Median imputation · Standard scaling · One-hot encoding · 100% eval',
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
    description:
      'Unprocessed weekly intake snapshot requiring missing-value imputation, outlier clipping, and feature encoding before training.',
    rows: 3_140,
    featuresCount: 12,
    missingRate: 0.047,
    approvedRate: 0.53,
    updatedAt: '2026-12-14',
    preprocessed: false,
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

export const aiWorkbenchApi = {
  async listDatasets(): Promise<DatasetInfo[]> {
    await delay(220);
    const overrides = readJson<Record<string, { preprocessed: boolean; lastPipelineSummary: string; missingRate: number }>>(
      PREPROCESS_STORAGE_KEY,
      {},
    );
    return BASE_DATASETS.map((dataset) => {
      const override = overrides[dataset.id];
      return override ? { ...dataset, ...override } : { ...dataset };
    });
  },

  async runPreprocessing(config: PreprocessingConfig): Promise<DatasetInfo> {
    await delay(420);
    const dataset = BASE_DATASETS.find((item) => item.id === config.datasetId);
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
      input.algorithm === 'LightGBM' ? 0.018 : input.algorithm === 'XGBoost' ? 0.014 : -0.025;
    const depthBonus = input.algorithm === 'Logistic Regression' ? 0 : Math.min(0.012, input.maxDepth * 0.0015);
    const accuracy = Math.min(0.94, Math.max(0.79, 0.858 + algoBonus + depthBonus));
    const f1 = Math.min(0.95, accuracy + 0.009);
    const rocAuc = Math.min(0.97, accuracy + 0.052);

    const run: TrainingRun = {
      id: `RUN-2026-${Math.floor(200 + Math.random() * 799)}`,
      modelName: input.modelName.trim() || `LoanRisk-${input.algorithm}`,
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
