// ======================================================================
// >>> TASK 8.2 — MODEL TRAINING WORKBENCH & EVALUATION — START
// ======================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MODEL_THRESHOLD, TRAINED_MODELS, expertApi } from '../api/expertApi';
import type { Prediction } from '../api/expertApi';
import type { ExpertSession } from '../auth';
import { computeEvaluation } from '../utils/expertMetrics';
import { formatDate, formatPercent } from '../utils/format';
import { ConfusionMatrix } from './ConfusionMatrix';
import { AlertTriangle, ShieldCheck } from './Icons';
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

  const activeModel = TRAINED_MODELS.find((item) => item.id === selectedModelId);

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
            {TRAINED_MODELS.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name} {model.version}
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
