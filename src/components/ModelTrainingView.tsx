// ======================================================================
// >>> TASK 8.2 — MODEL TRAINING WORKBENCH & EVALUATION — START
// ======================================================================

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { aiWorkbenchApi } from '../api/aiWorkbenchApi';
import type { DatasetInfo, TrainingRun } from '../api/aiWorkbenchApi';
import { formatDateTime, formatPercent } from '../utils/format';
import { Field, SelectInput, TextInput } from './Fields';
import { AlertTriangle, Check, TrendUp } from './Icons';
import { Toast, useToast } from './Toast';

export function ModelTrainingView() {
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [runs, setRuns] = useState<TrainingRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [datasetId, setDatasetId] = useState('');
  const [algorithm, setAlgorithm] = useState<TrainingRun['algorithm']>('XGBoost');
  const [modelName, setModelName] = useState('LoanRisk-XGBoost v1.5');
  const [threshold, setThreshold] = useState(0.5);
  const [learningRate, setLearningRate] = useState(0.06);
  const [maxDepth, setMaxDepth] = useState(6);
  const [training, setTraining] = useState(false);
  const { toast, show, dismiss } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedDatasets, loadedRuns] = await Promise.all([
        aiWorkbenchApi.listDatasets(),
        aiWorkbenchApi.listTrainingRuns(),
      ]);
      setDatasets(loadedDatasets);
      setRuns(loadedRuns);
      const ready = loadedDatasets.find((item) => item.preprocessed) ?? loadedDatasets[0];
      if (ready) setDatasetId((prev) => prev || ready.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load training workbench.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedDataset = datasets.find((item) => item.id === datasetId);

  async function handleTrain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDataset) return;
    setTraining(true);
    try {
      const run = await aiWorkbenchApi.startTrainingRun({
        modelName,
        algorithm,
        datasetId: selectedDataset.id,
        datasetName: `${selectedDataset.name} (${selectedDataset.version})`,
        threshold,
        learningRate,
        maxDepth,
      });
      setRuns((current) => [run, ...current]);
      show(`Training run ${run.id} completed (${formatPercent(run.rocAuc)} ROC-AUC).`);
    } catch (err) {
      show(err instanceof Error ? err.message : 'Training run failed.');
    } finally {
      setTraining(false);
    }
  }

  return (
    <section className="expert-area">
      <header className="panel expert-area-head">
        <span className="eyebrow">AI Workbench · Model Training</span>
        <h1>Train & manage ML models</h1>
        <p className="expert-lede">
          Select a preprocessed loan dataset, configure algorithm hyperparameters and decision
          threshold, and launch a training run to compare candidate models.
        </p>
        <dl className="expert-facts">
          <div>
            <dt>Training runs</dt>
            <dd>{runs.length || '—'}</dd>
          </div>
          <div>
            <dt>Production model</dt>
            <dd>{runs.find((item) => item.status === 'production')?.modelName ?? '—'}</dd>
          </div>
          <div>
            <dt>Ready datasets</dt>
            <dd>{datasets.filter((item) => item.preprocessed).length}</dd>
          </div>
          <div>
            <dt>Best ROC-AUC</dt>
            <dd>
              {runs.length
                ? formatPercent(Math.max(...runs.map((item) => item.rocAuc)))
                : '—'}
            </dd>
          </div>
        </dl>
      </header>

      {loading ? (
        <div className="panel loading-panel">
          <span className="spinner" /> Loading model training workbench…
        </div>
      ) : error ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>Could not load training workbench</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="workbench-grid">
          <form className="panel workbench-panel" onSubmit={(event) => void handleTrain(event)}>
            <div className="drawer-section-head">
              <h2>Configure training run</h2>
              <span className="pill">
                <TrendUp size={12} /> Supervised & neural network
              </span>
            </div>

            <Field label="Model name & version" htmlFor="train-model-name">
              <TextInput
                id="train-model-name"
                value={modelName}
                onChange={(event) => setModelName(event.target.value)}
                placeholder="e.g. LoanRisk-XGBoost v1.5"
              />
            </Field>

            <Field label="Training dataset" htmlFor="train-dataset">
              <SelectInput
                id="train-dataset"
                value={datasetId}
                onChange={(event) => setDatasetId(event.target.value)}
              >
                {datasets.map((dataset) => (
                  <option key={dataset.id} value={dataset.id}>
                    {dataset.name} ({dataset.version}) —{' '}
                    {dataset.preprocessed ? 'Preprocessed' : 'Raw'}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field label="Algorithm family" htmlFor="train-algorithm">
              <SelectInput
                id="train-algorithm"
                value={algorithm}
                onChange={(event) => {
                  const next = event.target.value as TrainingRun['algorithm'];
                  setAlgorithm(next);
                  setModelName(
                    next === 'XGBoost'
                      ? 'LoanRisk-XGBoost v1.5'
                      : next === 'LightGBM'
                        ? 'LoanRisk-LightGBM v2.1'
                        : next === 'Neural Network (MLP)'
                          ? 'LoanRisk-NeuralNet v1.0'
                          : next === 'CNN_1D'
                            ? 'LoanRisk-CNN v1.0'
                            : 'LoanRisk-LogReg v1.3',
                  );
                }}
              >
                <option value="XGBoost">XGBoost (Gradient Boosted Trees)</option>
                <option value="LightGBM">LightGBM (Histogram Boosting)</option>
                <option value="Neural Network (MLP)">
                  Neural Network (Multi-Layer Perceptron)
                </option>
                <option value="Logistic Regression">Logistic Regression (Linear Baseline)</option>
              </SelectInput>
            </Field>

            <Field
              label={`Decision threshold (${formatPercent(threshold, 0)})`}
              htmlFor="train-threshold"
            >
              <input
                id="train-threshold"
                type="range"
                min={0.35}
                max={0.7}
                step={0.01}
                value={threshold}
                onChange={(event) => setThreshold(Number(event.target.value))}
                className="range-slider"
              />
            </Field>

            <div className="detail-grid">
              <Field label="Learning rate" htmlFor="train-lr">
                <SelectInput
                  id="train-lr"
                  value={String(learningRate)}
                  onChange={(event) => setLearningRate(Number(event.target.value))}
                >
                  <option value="0.01">0.01</option>
                  <option value="0.05">0.05</option>
                  <option value="0.06">0.06</option>
                  <option value="0.1">0.10</option>
                </SelectInput>
              </Field>

              <Field
                label={algorithm === 'Neural Network (MLP)' ? 'Hidden layers' : 'Max depth'}
                htmlFor="train-depth"
              >
                <SelectInput
                  id="train-depth"
                  value={String(maxDepth)}
                  onChange={(event) => setMaxDepth(Number(event.target.value))}
                  disabled={algorithm === 'Logistic Regression'}
                >
                  <option value="4">4</option>
                  <option value="6">6</option>
                  <option value="7">7</option>
                  <option value="9">9</option>
                </SelectInput>
              </Field>
            </div>

            {selectedDataset && !selectedDataset.preprocessed && (
              <p className="form-error" role="status">
                <AlertTriangle size={15} />
                Selected dataset is raw. Run preprocessing in Datasets & Preprocessing first for best results.
              </p>
            )}

            <div className="review-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={training || !selectedDataset}
              >
                {training ? <span className="spinner" /> : <Check size={15} />}
                {training ? 'Training model…' : 'Start training run'}
              </button>
            </div>
          </form>

          <div className="panel workbench-panel">
            <div className="drawer-section-head">
              <h2>Training runs & model registry</h2>
              <span className="pill">{runs.length} runs</span>
            </div>
            <div className="table-wrap">
              <table className="apps-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Dataset</th>
                    <th scope="col">Accuracy</th>
                    <th scope="col">F1</th>
                    <th scope="col">ROC-AUC</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td>
                        <strong className="record-ref">{run.modelName}</strong>
                        <span className="cell-sub">
                          {run.id} · {run.algorithm} · {formatDateTime(run.createdAt)}
                        </span>
                      </td>
                      <td>{run.datasetName}</td>
                      <td className="mono">{formatPercent(run.accuracy)}</td>
                      <td className="mono">{formatPercent(run.f1)}</td>
                      <td className="mono">{formatPercent(run.rocAuc)}</td>
                      <td>
                        <span
                          className={`review-status ${
                            run.status === 'production'
                              ? 'validated'
                              : run.status === 'candidate'
                                ? 'pending'
                                : 'validated'
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onClose={dismiss} />
    </section>
  );
}

// <<< TASK 8.2 — MODEL TRAINING WORKBENCH & EVALUATION — END
