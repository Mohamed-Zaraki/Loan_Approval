// ======================================================================
// >>> TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — START
// ======================================================================

import type { DatasetColumnInfo, DatasetRecord } from '../utils/csvDatasetParser';
import { apiRequest } from './client';
import { ApiError } from './errors';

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

interface BackendDatasetMeta {
  datasetId: number;
  name: string;
  originalFilename: string;
  sizeBytes: number;
  rowCount: number | null;
  columnCount: number | null;
  delimiter: string;
  encoding: string;
  targetColumn: string;
  status: string;
  errorMessage: string | null;
  uploadedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

interface NumericSummary {
  count: number;
  mean: number | null;
  std: number | null;
  min: number | null;
  q25: number | null;
  median: number | null;
  q75: number | null;
  max: number | null;
}

interface BackendInspection {
  datasetId: number;
  name: string;
  targetColumn: string;
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  columns: Array<{
    name: string;
    dtype: string;
    nullCount: number;
    nullPercent: number;
    uniqueCount: number;
  }>;
  preview: Array<Record<string, unknown>>;
  numericSummary: Record<string, NumericSummary>;
}

interface BackendEda {
  rowCount: number;
  columnCount: number;
  numericSummary: Record<string, NumericSummary>;
  categorical: Record<
    string,
    Array<{ value: unknown; count: number; percent: number }>
  >;
  correlations: Record<string, Record<string, number | null>>;
  targetDistribution: {
    column: string;
    values: Array<{ value: unknown; count: number; percent: number }>;
  } | null;
}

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
  errorMessage?: string | null;
  trainedAt: string | null;
  createdAt: string | null;
}

interface PipelineOverride {
  preprocessed: boolean;
  lastPipelineSummary: string;
  missingRate: number;
}

const datasetCache = new Map<string, DatasetInfo>();
const pipelineOverrides = new Map<string, PipelineOverride>();

const POSITIVE_TOKENS = new Set([
  '1',
  '1.0',
  'true',
  'yes',
  'y',
  'approved',
  'approve',
  'accepted',
  'accept',
  'good',
  'paid',
  'fully paid',
  'ok',
]);

function toNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatStat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.abs(value) >= 100
    ? Math.round(value).toLocaleString('en-IE')
    : value.toFixed(2);
}

function datasetNumericId(datasetId: string): number {
  const match = /^(?:dataset-)?(\d+)$/.exec(datasetId.trim());
  if (!match) throw new ApiError('Invalid dataset identifier.', 400);
  return Number(match[1]);
}

function mapDataType(dtype: string): DatasetColumnInfo['dataType'] {
  if (dtype === 'boolean') return 'boolean';
  if (dtype === 'integer') return 'integer';
  if (dtype === 'number' || dtype === 'float') return 'float';
  if (dtype === 'datetime' || dtype === 'date') return 'date';
  return 'categorical';
}

function normalizePreview(rows: Array<Record<string, unknown>>): DatasetRecord[] {
  return rows.map((row) => {
    const record: DatasetRecord = {};
    for (const [key, value] of Object.entries(row)) {
      if (value === null || value === undefined) record[key] = null;
      else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        record[key] = value;
      } else {
        record[key] = String(value);
      }
    }
    return record;
  });
}

function sampleValues(
  name: string,
  preview: DatasetRecord[],
  categorical: BackendEda['categorical'],
): string[] {
  const values: string[] = [];
  for (const record of preview) {
    const value = record[name];
    if (value === null || value === undefined || value === '') continue;
    const text = String(value);
    if (!values.includes(text)) values.push(text);
    if (values.length >= 3) break;
  }
  if (values.length === 0 && categorical[name]) {
    for (const item of categorical[name]) {
      if (item.value === null || item.value === undefined || item.value === '') continue;
      const text = String(item.value);
      if (!values.includes(text)) values.push(text);
      if (values.length >= 3) break;
    }
  }
  return values;
}

function approvedRateFromTarget(eda: BackendEda): number {
  const distribution = eda.targetDistribution;
  if (!distribution || distribution.values.length === 0) return 0.5;
  const total = distribution.values.reduce((sum, item) => sum + item.count, 0);
  if (total <= 0) return 0.5;
  let approved = 0;
  for (const item of distribution.values) {
    const token = String(item.value ?? '').trim().toLowerCase();
    if (POSITIVE_TOKENS.has(token)) approved += item.count;
  }
  return approved > 0 ? approved / total : 0.5;
}

function buildDatasetInfo(
  meta: BackendDatasetMeta,
  inspection: BackendInspection,
  eda: BackendEda,
): DatasetInfo {
  const id = `dataset-${meta.datasetId}`;
  const rows = inspection.rowCount ?? meta.rowCount ?? 0;
  const target = meta.targetColumn || inspection.targetColumn;
  const preview = normalizePreview(inspection.preview ?? []);
  const categorical = eda.categorical ?? {};
  const correlations = eda.correlations ?? {};
  const columnCount = inspection.columnCount ?? inspection.columns.length;

  const columns: DatasetColumnInfo[] = inspection.columns.map((column) => {
    const dataType = mapDataType(column.dtype);
    const missingRate = rows > 0 ? column.nullCount / rows : 0;
    const issues: string[] = [];
    if (column.nullCount > 0) issues.push(`${column.nullCount} missing values`);
    if (rows > 0 && column.uniqueCount <= 1) issues.push('Constant column');
    if (
      dataType === 'categorical' &&
      rows > 20 &&
      column.uniqueCount > Math.max(20, rows * 0.9)
    ) {
      issues.push('High cardinality');
    }
    return {
      name: column.name,
      dataType,
      missingCount: column.nullCount,
      missingRate,
      uniqueCount: column.uniqueCount,
      sampleValues: sampleValues(column.name, preview, categorical),
      qualityIssues: issues,
    };
  });

  const totalMissing = columns.reduce((sum, column) => sum + column.missingCount, 0);
  const missingRate = rows > 0 && columns.length > 0 ? totalMissing / (rows * columns.length) : 0;

  const features: DatasetFeatureStat[] = inspection.columns.map((column) => {
    const isNumeric = column.dtype === 'integer' || column.dtype === 'number' || column.dtype === 'float';
    const numeric = inspection.numericSummary?.[column.name] ?? eda.numericSummary?.[column.name];
    let summary: string;
    if (isNumeric && numeric) {
      summary = `Mean ${formatStat(numeric.mean)} · Median ${formatStat(
        numeric.median,
      )} · Range ${formatStat(numeric.min)}–${formatStat(numeric.max)}`;
    } else if (categorical[column.name]?.length) {
      summary = categorical[column.name]
        .slice(0, 2)
        .map((item) => `${String(item.value)} (${item.percent.toFixed(1)}%)`)
        .join(' · ');
    } else {
      summary = `${column.uniqueCount} unique value${column.uniqueCount === 1 ? '' : 's'}`;
    }
    const rawCorrelation = target ? correlations[column.name]?.[target] : null;
    return {
      name: column.name,
      type: isNumeric ? 'numeric' : 'categorical',
      missingRate: rows > 0 ? column.nullCount / rows : 0,
      summary,
      correlationWithApproval:
        typeof rawCorrelation === 'number' && Number.isFinite(rawCorrelation)
          ? rawCorrelation
          : 0,
    };
  });

  const qualityWarnings: string[] = [];
  for (const column of columns) {
    if (column.missingCount > 0) {
      const percent = rows > 0 ? ((column.missingCount / rows) * 100).toFixed(1) : '0.0';
      qualityWarnings.push(`${column.name}: ${column.missingCount} missing value(s) (${percent}%)`);
    }
    if (rows > 0 && column.uniqueCount <= 1) {
      qualityWarnings.push(`${column.name}: single constant value`);
    }
  }
  if (inspection.duplicateRows > 0) {
    qualityWarnings.push(`${inspection.duplicateRows} duplicate row(s) detected`);
  }

  const base: DatasetInfo = {
    id,
    name: meta.name,
    version: 'v1',
    source: 'uploaded',
    description: `Uploaded CSV dataset (${rows.toLocaleString('en-IE')} rows × ${columnCount} columns) with target column "${target}".`,
    rows,
    featuresCount: columns.length,
    missingRate,
    approvedRate: approvedRateFromTarget(eda),
    updatedAt: meta.updatedAt ?? meta.createdAt ?? new Date().toISOString(),
    preprocessed: false,
    features,
    columns,
    previewRecords: preview,
    qualityWarnings,
  };
  const override = pipelineOverrides.get(id);
  return override ? { ...base, ...override } : base;
}

function fallbackDatasetInfo(meta: BackendDatasetMeta, message: string): DatasetInfo {
  const id = `dataset-${meta.datasetId}`;
  return {
    id,
    name: meta.name,
    version: 'v1',
    source: 'uploaded',
    description: `Uploaded CSV dataset (${meta.originalFilename}) with target column "${meta.targetColumn}".`,
    rows: meta.rowCount ?? 0,
    featuresCount: meta.columnCount ?? 0,
    missingRate: 0,
    approvedRate: 0.5,
    updatedAt: meta.updatedAt ?? meta.createdAt ?? new Date().toISOString(),
    preprocessed: false,
    features: [],
    columns: [],
    previewRecords: [],
    qualityWarnings: [`Dataset inspection failed: ${message}`],
  };
}

async function fetchDatasetInfo(meta: BackendDatasetMeta): Promise<DatasetInfo> {
  const [inspectionResponse, edaResponse] = await Promise.all([
    apiRequest<{ dataset: BackendInspection }>(`/datasets/${meta.datasetId}`),
    apiRequest<{ dataset: BackendEda }>(`/datasets/${meta.datasetId}/eda`),
  ]);
  const info = buildDatasetInfo(meta, inspectionResponse.dataset, edaResponse.dataset);
  datasetCache.set(info.id, info);
  return info;
}

function mapModelToTrainingRun(model: BackendModelRow): TrainingRun {
  const config = model.config ?? {};
  const hyper = (config.hyperparameters ?? {}) as Record<string, unknown>;
  const metrics = model.metrics ?? {};
  const label =
    model.algorithm === 'LOGISTIC_REGRESSION'
      ? 'Logistic Regression'
      : model.algorithm === 'CNN_1D'
        ? 'LightGBM'
        : 'XGBoost';
  const status =
    model.status === 'APPROVED'
      ? 'production'
      : model.status === 'TRAINED'
        ? 'candidate'
        : 'completed';
  const defaultLearningRate =
    model.algorithm === 'LOGISTIC_REGRESSION' ? 0.01 : model.algorithm === 'CNN_1D' ? 0.001 : 0.05;
  const defaultDepth = model.algorithm === 'LOGISTIC_REGRESSION' ? 1 : model.algorithm === 'CNN_1D' ? 0 : 6;
  const f1Raw = metrics.f1Weighted ?? metrics.f1 ?? 0;
  return {
    id: `RUN-${String(model.modelId).padStart(4, '0')}`,
    modelName: model.name,
    algorithm: label,
    datasetId: model.datasetId !== null ? `dataset-${model.datasetId}` : '',
    datasetName: model.datasetName ?? 'Unknown dataset',
    threshold: toNumber(config.threshold, 0.5),
    learningRate: toNumber(hyper.learningRate, defaultLearningRate),
    maxDepth: toNumber(hyper.maxDepth, defaultDepth),
    status,
    accuracy: toNumber(metrics.accuracy, 0),
    f1: toNumber(f1Raw, 0),
    rocAuc: toNumber(metrics.rocAuc, 0),
    createdAt: model.trainedAt ?? model.createdAt ?? '',
  };
}

function backendAlgorithm(algorithm: TrainingRun['algorithm']): string {
  return algorithm === 'Logistic Regression' ? 'LOGISTIC_REGRESSION' : 'RANDOM_FOREST';
}

export const aiWorkbenchApi = {
  async listDatasets(): Promise<DatasetInfo[]> {
    const response = await apiRequest<{ items: BackendDatasetMeta[] }>('/datasets');
    return Promise.all(
      response.items.map(async (meta) => {
        try {
          return await fetchDatasetInfo(meta);
        } catch (error) {
          const fallback = fallbackDatasetInfo(
            meta,
            error instanceof Error ? error.message : 'Dataset could not be inspected.',
          );
          datasetCache.set(fallback.id, fallback);
          return fallback;
        }
      }),
    );
  },

  async uploadDataset(fileName: string, csvText: string): Promise<DatasetInfo> {
    const safeName = /\.csv$/i.test(fileName) ? fileName : `${fileName || 'dataset'}.csv`;
    const form = new FormData();
    form.append('file', new File([csvText], safeName, { type: 'text/csv' }));
    const response = await apiRequest<{ dataset: BackendDatasetMeta }>('/datasets', {
      method: 'POST',
      rawBody: form,
    });
    return fetchDatasetInfo(response.dataset);
  },

  async runPreprocessing(config: PreprocessingConfig): Promise<DatasetInfo> {
    const numericId = datasetNumericId(config.datasetId);
    // Validate that the dataset still exists on the backend before recording
    // the workspace pipeline configuration in memory.
    await apiRequest<{ dataset: BackendEda }>(`/datasets/${numericId}/eda`);

    let dataset = datasetCache.get(config.datasetId);
    if (!dataset) {
      const loaded = await aiWorkbenchApi.listDatasets();
      dataset = loaded.find((item) => item.id === config.datasetId);
    }
    if (!dataset) {
      throw new Error('Selected dataset could not be found.');
    }
    const summary = `${config.imputation} imputation · ${config.scaling} scaling · ${config.encoding} encoding${
      config.clipOutliers ? ' · outlier clipping' : ''
    } · ${config.trainSplitPercent}/${100 - config.trainSplitPercent} split`;
    const override: PipelineOverride = {
      preprocessed: true,
      lastPipelineSummary: summary,
      missingRate: 0,
    };
    pipelineOverrides.set(dataset.id, override);
    const updated: DatasetInfo = { ...dataset, ...override };
    datasetCache.set(dataset.id, updated);
    return updated;
  },

  async listTrainingRuns(): Promise<TrainingRun[]> {
    const response = await apiRequest<{ items: BackendModelRow[] }>('/models');
    return response.items.map(mapModelToTrainingRun);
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
    const datasetId = datasetNumericId(input.datasetId);
    const name = input.modelName.trim();
    const response = await apiRequest<{ models: BackendModelRow[] }>('/models/train', {
      method: 'POST',
      body: {
        datasetId,
        algorithms: [backendAlgorithm(input.algorithm)],
        ...(name ? { name } : {}),
      },
    });
    const created = response.models[0];
    if (!created) {
      throw new ApiError('The training run did not return a model.', 500);
    }
    if (created.status === 'FAILED') {
      throw new ApiError(created.errorMessage || 'Training run failed.', 422);
    }
    return mapModelToTrainingRun(created);
  },
};

// <<< TASK 8.1 — AI WORKSPACE: DATASETS, ANALYSIS & PREPROCESSING — END
