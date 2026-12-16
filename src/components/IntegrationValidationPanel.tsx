import { useCallback, useEffect, useMemo, useState } from 'react';
import { expertApi } from '../api/expertApi';
import type {
  IntegrationDecision,
  Prediction,
  TrainedModelInfo,
} from '../api/expertApi';
import { canValidateModelIntegration } from '../auth';
import type { ExpertSession } from '../auth';
import { evaluateLoanApprovalRelevance } from '../utils/loanApprovalRelevance';
import { formatDateTime } from '../utils/format';
import { Field, TextArea } from './Fields';
import { AlertTriangle, Check, Lock, ShieldCheck } from './Icons';

const MIN_VALIDATED_REVIEWS = 3;

interface IntegrationValidationPanelProps {
  session: ExpertSession;
  modelId: string;
  model: TrainedModelInfo;
  predictions: Prediction[];
}

export function IntegrationValidationPanel({
  session,
  modelId,
  model,
  predictions,
}: IntegrationValidationPanelProps) {
  const [decision, setDecision] = useState<IntegrationDecision | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canSignOff = canValidateModelIntegration(session);

  const loadDecision = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await expertApi.getIntegrationDecision(modelId);
      setDecision(loaded);
      setNote(loaded?.note ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the integration decision.');
    } finally {
      setLoading(false);
    }
  }, [modelId]);

  useEffect(() => {
    setDecision(null);
    setNote('');
    setSuccess(null);
    setError(null);
    void loadDecision();
  }, [loadDecision]);

  const summary = useMemo(() => {
    const validated = predictions.filter((item) => item.review?.status === 'validated').length;
    const flagged = predictions.filter((item) => item.review?.status === 'flagged').length;
    const pending = predictions.filter(
      (item) => (item.review?.status ?? 'pending') === 'pending',
    ).length;
    const conflicts = predictions.filter(
      (item) => evaluateLoanApprovalRelevance(item).alignment === 'policy-conflict',
    );
    const unresolvedConflicts = conflicts.filter(
      (item) => !item.review || item.review.status === 'pending',
    ).length;
    return {
      total: predictions.length,
      validated,
      flagged,
      pending,
      conflicts: conflicts.length,
      unresolvedConflicts,
    };
  }, [predictions]);

  const checks = [
    {
      id: 'quorum',
      label: `Validation sample reviewed (${Math.min(summary.validated, MIN_VALIDATED_REVIEWS)}/${MIN_VALIDATED_REVIEWS} validated)`,
      passed: summary.validated >= MIN_VALIDATED_REVIEWS,
      detail: 'At least three predictions must be validated by an expert before integration.',
    },
    {
      id: 'flags',
      label: `No open flagged predictions (${summary.flagged})`,
      passed: summary.flagged === 0,
      detail: 'Resolve flagged predictions by re-reviewing or retraining before sign-off.',
    },
    {
      id: 'conflicts',
      label: `AI-vs-rule conflicts acknowledged (${summary.unresolvedConflicts} unresolved)`,
      passed: summary.unresolvedConflicts === 0,
      detail:
        'Every prediction that conflicts with active eligibility rules must carry a recorded review.',
    },
  ];

  const allPassed = checks.every((check) => check.passed);

  async function submitDecision(status: IntegrationDecision['status']) {
    if (!canSignOff || saving) return;
    const trimmed = note.trim();
    if (status === 'approved' && !allPassed) {
      setError('Resolve every validation check before approving integration.');
      return;
    }
    if (status === 'blocked' && !trimmed) {
      setError('Explain why this model is blocked from integration.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const saved = await expertApi.saveIntegrationDecision(
        modelId,
        { status, note: trimmed },
        session.name,
      );
      setDecision(saved);
      setSuccess(
        status === 'approved'
          ? `${saved.modelName} ${saved.modelVersion} approved for integration.`
          : `${saved.modelName} ${saved.modelVersion} blocked from integration.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the integration decision.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel workbench-panel integration-panel">
      <div className="drawer-section-head">
        <div>
          <span className="eyebrow">Domain AI Expert · Integration gate</span>
          <h2>Validate results before integration</h2>
        </div>
        {decision ? (
          <span
            className={`review-status ${decision.status === 'approved' ? 'validated' : 'flagged'}`}
          >
            {decision.status === 'approved' ? 'Approved for integration' : 'Blocked from integration'}
          </span>
        ) : (
          <span className="pill">Awaiting sign-off</span>
        )}
      </div>

      <p className="workbench-desc">
        Review the evidence for <strong>{model.name} {model.version}</strong> before it is
        integrated. This gate checks review coverage, open flags and policy conflicts; only a
        Domain AI Expert session can record the final decision.
      </p>

      <div className="detail-grid">
        <div>
          <span>Predictions scored</span>
          <strong>{summary.total}</strong>
        </div>
        <div>
          <span>Validated</span>
          <strong>{summary.validated}</strong>
        </div>
        <div>
          <span>Flagged</span>
          <strong>{summary.flagged}</strong>
        </div>
        <div>
          <span>AI vs rule conflicts</span>
          <strong>{summary.conflicts}</strong>
        </div>
      </div>

      <ul className="gate-checklist">
        {checks.map((check) => (
          <li key={check.id} className={check.passed ? 'passed' : 'failed'}>
            <span className="gate-check-icon">
              {check.passed ? <Check size={14} /> : <AlertTriangle size={14} />}
            </span>
            <span>
              <strong>{check.label}</strong>
              <small>{check.detail}</small>
            </span>
          </li>
        ))}
      </ul>

      {decision && (
        <div className="review-history">
          <div className="review-history-head">
            <strong>
              {decision.status === 'approved' ? 'Approved for integration' : 'Blocked from integration'}
            </strong>
            <span>
              {decision.decidedBy} · {formatDateTime(decision.decidedAt)}
            </span>
          </div>
          <p>{decision.note || 'No integration note was recorded.'}</p>
        </div>
      )}

      {loading ? (
        <div className="loading-panel">
          <span className="spinner" /> Loading integration gate…
        </div>
      ) : canSignOff ? (
        <form
          className="review-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submitDecision('approved');
          }}
        >
          <Field
            label="Integration validation note"
            htmlFor="integration-note"
            hint="Required when blocking the model; optional when approving. Explain the evidence you relied on."
          >
            <TextArea
              id="integration-note"
              rows={3}
              value={note}
              placeholder="Summarise the validation evidence and any conditions attached to integration."
              onChange={(event) => {
                setNote(event.target.value);
                setError(null);
                setSuccess(null);
              }}
            />
          </Field>

          {error && (
            <p className="form-error" role="alert">
              <AlertTriangle size={15} />
              {error}
            </p>
          )}

          {success && (
            <p className="form-success" role="status">
              <Check size={15} />
              {success}
            </p>
          )}

          <div className="review-actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => void submitDecision('blocked')}
            >
              <Lock size={14} />
              {saving ? 'Recording…' : 'Block from integration'}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || !allPassed}
              title={
                allPassed
                  ? 'Approve this model for integration'
                  : 'Resolve the validation checklist before approving'
              }
            >
              <ShieldCheck size={15} />
              {saving ? 'Recording…' : 'Approve for integration'}
            </button>
          </div>
        </form>
      ) : (
        <div className="expert-note">
          <Lock size={15} />
          <span>
            Read-only gate: only a Domain AI Expert session can approve or block integration.
          </span>
        </div>
      )}
    </section>
  );
}
