// ======================================================================
// >>> TASK 8.2 — MODEL TRAINING WORKBENCH & EVALUATION — START
// ======================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MODEL_THRESHOLD,
  expertApi,
  getAllTrainedModelInfos,
} from '../api/expertApi';
import type { Prediction, TrainedModelInfo } from '../api/expertApi';
import type { ExpertSession } from '../auth';
import { computeEvaluation } from '../utils/expertMetrics';
import { formatDate, formatPercent } from '../utils/format';
import { ConfusionMatrix } from './ConfusionMatrix';
import { AlertTriangle, ShieldCheck } from './Icons';
import { IntegrationValidationPanel } from './IntegrationValidationPanel';
import { MetricCard } from './MetricCard';

function formatDelta(current: number, baseline: number): { text: string; tone: 'good' | 'bad' | 'neutral' } {
  const diff = (current - baseline) * 100;
  if (Math.abs(diff) < 0.05) return { text: 'Same as default', tone: 'neutral' };
  const sign = diff > 0 ? '+' : '';
  return {
    text: `${sign}${diff.toFixed(1)} pts vs 50%`,
    tone: diff > 0 ? 'good' : 'bad',
  };
}

export function EvaluationView({ session }: { session: ExpertSession }) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [models, setModels] = useState<TrainedModelInfo[]>(() => getAllTrainedModelInfos());
  const [selectedModelId, setSelectedModelId] = useState<string>('all');
  const [threshold, setThreshold] = useState<number>(MODEL_THRESHOLD);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await expertApi.listPredictions('all');
      setPredictions(loaded);
      setModels(getAllTrainedModelInfos());
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Evaluation evidence could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const scopedPredictions = useMemo(() => {
    if (selectedModelId === 'all') return predictions;
    return predictions.filter((item) => item.modelId === selectedModelId);
  }, [predictions, selectedModelId]);

  const evaluation = useMemo(
    () => computeEvaluation(scopedPredictions, threshold),
    [scopedPredictions, threshold],
  );
  const baseline = useMemo(
    () => computeEvaluation(scopedPredictions, MODEL_THRESHOLD),
    [scopedPredictions],
  );

  const activeModel = models.find((item) => item.id === selectedModelId);

  const modelComparison = useMemo(
    () =>
      models
        .map((model) => {
          const scoped = predictions.filter((item) => item.modelId === model.id);
          const evaluationForModel = computeEvaluation(scoped, threshold);
          return {
            model,
            count: scoped.length,
            labelled: evaluationForModel.dataset.labelled,
            metrics: evaluationForModel.metrics,
          };
        })
        .filter((row) => row.count > 0),
    [models, predictions, threshold],
  );

  const bestMetrics = useMemo(() => {
    if (modelComparison.length === 0) {
      return { accuracy: -1, precision: -1, recall: -1, f1: -1, rocAuc: -1 };
    }
    const pickBest = (key: 'accuracy' | 'precision' | 'recall' | 'f1' | 'rocAuc') =>
      Math.max(...modelComparison.map((row) => row.metrics[key]));
    return {
      accuracy: pickBest('accuracy'),
      precision: pickBest('precision'),
      recall: pickBest('recall'),
      f1: pickBest('f1'),
      rocAuc: pickBest('rocAuc'),
    };
  }, [modelComparison]);

  const activeModelPredictions = useMemo(
    () => (activeModel ? predictions.filter((item) => item.modelId === activeModel.id) : []),
    [activeModel, predictions],
  );

  return (
    <section className="expert-area">
      <header className="panel expert-area-head">
        <span className="eyebrow">
          Evaluation · {activeModel ? `${activeModel.name} ${activeModel.version}` : `${session.model.name} & all trained models`}
        </span>
        <h1>Model evaluation & threshold analysis</h1>
        <p className="expert-lede">
          Inspect accuracy, precision, recall, F1, ROC-AUC, and the confusion matrix on labelled
          loan outcomes. Adjust the decision threshold to inspect precision/recall trade-offs.
        </p>
        <dl className="expert-facts">
          <div>
            <dt>Evaluation set</dt>
            <dd>{evaluation.dataset.name}</dd>
          </div>
          <div>
            <dt>Labelled records</dt>
            <dd>{evaluation.dataset.labelled}</dd>
          </div>
          <div>
            <dt>Labelled on</dt>
            <dd>{formatDate(evaluation.dataset.labelledOn)}</dd>
          </div>
          <div>
            <dt>Evaluated on</dt>
            <dd>{formatDate(evaluation.dataset.evaluatedOn)}</dd>
          </div>
        </dl>
      </header>

      <div className="panel toolbar expert-toolbar threshold-bar">
        <label className="sort-select">
          Trained AI Model
          <select
            value={selectedModelId}
            onChange={(event) => setSelectedModelId(event.target.value)}
            aria-label="Filter evaluation by model"
          >
            <option value="all">All trained models ({predictions.length})</option>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name} {model.version} · {model.family}
              </option>
            ))}
          </select>
        </label>

        <div className="threshold-control">
          <div className="threshold-head">
            <label htmlFor="eval-threshold">Decision threshold</label>
            <strong className="mono">{formatPercent(threshold, 0)}</strong>
          </div>
          <input
            id="eval-threshold"
            type="range"
            min={0.3}
            max={0.75}
            step={0.01}
            value={threshold}
            onChange={(event) => setThreshold(Number(event.target.value))}
            className="range-slider"
          />
        </div>

        {threshold !== MODEL_THRESHOLD && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setThreshold(MODEL_THRESHOLD)}
          >
            Reset to {formatPercent(MODEL_THRESHOLD, 0)}
          </button>
        )}
      </div>

      {loading ? (
        <div className="panel loading-panel">
          <span className="spinner" /> Computing evaluation metrics…
        </div>
      ) : loadError ? (
        <div className="panel empty-state">
          <div className="empty-icon">
            <AlertTriangle size={24} />
          </div>
          <h3>Could not load evaluation metrics</h3>
          <p>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="metrics-grid">
            {(() => {
              const accDelta = formatDelta(evaluation.metrics.accuracy, baseline.metrics.accuracy);
              const precDelta = formatDelta(evaluation.metrics.precision, baseline.metrics.precision);
              const recDelta = formatDelta(evaluation.metrics.recall, baseline.metrics.recall);
              const f1Delta = formatDelta(evaluation.metrics.f1, baseline.metrics.f1);
              return (
                <>
                  <MetricCard
                    label="Accuracy"
                    value={formatPercent(evaluation.metrics.accuracy)}
                    hint="Overall correct classifications"
                    delta={threshold !== MODEL_THRESHOLD ? accDelta.text : undefined}
                    tone={accDelta.tone}
                  />
                  <MetricCard
                    label="Precision"
                    value={formatPercent(evaluation.metrics.precision)}
                    hint="Approved predictions that were truly approved"
                    delta={threshold !== MODEL_THRESHOLD ? precDelta.text : undefined}
                    tone={precDelta.tone}
                  />
                  <MetricCard
                    label="Recall"
                    value={formatPercent(evaluation.metrics.recall)}
                    hint="True approvals captured by the model"
                    delta={threshold !== MODEL_THRESHOLD ? recDelta.text : undefined}
                    tone={recDelta.tone}
                  />
                  <MetricCard
                    label="F1 score"
                    value={formatPercent(evaluation.metrics.f1)}
                    hint="Harmonic mean of precision and recall"
                    delta={threshold !== MODEL_THRESHOLD ? f1Delta.text : undefined}
                    tone={f1Delta.tone}
                  />
                  <MetricCard
                    label="ROC-AUC"
                    value={formatPercent(evaluation.metrics.rocAuc)}
                    hint="Threshold-independent ranking quality"
                  />
                </>
              );
            })()}
          </div>

          <ConfusionMatrix evaluation={evaluation} />

          <div className="panel workbench-panel">
            <div className="drawer-section-head">
              <div>
                <span className="eyebrow">Evaluation · Model comparison</span>
                <h2>Compare trained models side by side</h2>
              </div>
              <span className="pill">
                Threshold {formatPercent(threshold, 0)} · {modelComparison.length} models
              </span>
            </div>
            <p className="workbench-desc">
              Every reference model and every candidate run trained in the AI workbench is scored
              on the same deterministic evaluation cohort at the selected threshold. Select a row to
              inspect its confusion matrix and run the integration validation gate.
            </p>
            <div className="table-wrap">
              <table className="apps-table comparison-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Algorithm family</th>
                    <th scope="col">Labelled</th>
                    <th scope="col">Accuracy</th>
                    <th scope="col">Precision</th>
                    <th scope="col">Recall</th>
                    <th scope="col">F1</th>
                    <th scope="col">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody>
                  {modelComparison.map((row) => (
                    <tr
                      key={row.model.id}
                      tabIndex={0}
                      className={selectedModelId === row.model.id ? 'selected-row' : ''}
                      onClick={() => setSelectedModelId(row.model.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedModelId(row.model.id);
                        }
                      }}
                    >
                      <td>
                        <strong>{row.model.name}</strong>{' '}
                        <span className="model-version-tag">{row.model.version}</span>
                        <span className="cell-sub">
                          {row.model.id} · {row.count} predictions
                        </span>
                      </td>
                      <td>{row.model.family}</td>
                      <td className="mono">{row.labelled}</td>
                      <td className={`mono ${row.metrics.accuracy === bestMetrics.accuracy ? 'metric-best' : ''}`}>
                        {formatPercent(row.metrics.accuracy)}
                      </td>
                      <td className={`mono ${row.metrics.precision === bestMetrics.precision ? 'metric-best' : ''}`}>
                        {formatPercent(row.metrics.precision)}
                      </td>
                      <td className={`mono ${row.metrics.recall === bestMetrics.recall ? 'metric-best' : ''}`}>
                        {formatPercent(row.metrics.recall)}
                      </td>
                      <td className={`mono ${row.metrics.f1 === bestMetrics.f1 ? 'metric-best' : ''}`}>
                        {formatPercent(row.metrics.f1)}
                      </td>
                      <td className={`mono ${row.metrics.rocAuc === bestMetrics.rocAuc ? 'metric-best' : ''}`}>
                        {formatPercent(row.metrics.rocAuc)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {activeModel ? (
            <IntegrationValidationPanel
              session={session}
              modelId={activeModel.id}
              model={activeModel}
              predictions={activeModelPredictions}
            />
          ) : (
            <div className="expert-note">
              <ShieldCheck size={15} />
              <span>
                Select a single trained model in the filter or comparison table to open the
                Domain AI Expert integration validation gate.
              </span>
            </div>
          )}

          <div className="expert-note">
            <ShieldCheck size={15} />
            <span>
              Threshold adjustments here are exploratory and help evaluate false-approval vs.
              false-denial trade-offs before promoting a model.
            </span>
          </div>
        </>
      )}
    </section>
  );
}

// <<< TASK 8.2 — MODEL TRAINING WORKBENCH & EVALUATION — END
