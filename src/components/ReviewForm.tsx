// ======================================================================
// >>> TASK 7.2 — INTERPRETATION REMARKS & DOMAIN RELEVANCE — START
// ======================================================================

import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  DOMAIN_MEANINGFULNESS_LABEL,
  expertApi,
  REVIEW_STATUS_LABEL,
} from '../api/expertApi';
import type {
  DomainMeaningfulness,
  Prediction,
  ReviewDecision,
  ReviewStatus,
} from '../api/expertApi';
import { formatDateTime } from '../utils/format';
import { Field, SelectInput, Switch, TextArea } from './Fields';
import { AlertTriangle, Check } from './Icons';

interface ReviewFormProps {
  prediction: Prediction;
  reviewer: string;
  onSaved: (prediction: Prediction) => void;
  onCancel: () => void;
}

const STATUS_OPTIONS: ReviewStatus[] = ['pending', 'validated', 'flagged'];
const MEANINGFULNESS_OPTIONS: DomainMeaningfulness[] = [
  'meaningful',
  'needs-context',
  'not-meaningful',
];

const REMARK_TEMPLATES = [
  'Debt-to-income and repayment history align with lending policy.',
  'Borderline probability near threshold — recommend manual underwriting.',
  'Model output conflicts with missed-payment risk policy.',
];

const DECISION_COPY: Record<ReviewDecision, { title: string; body: string }> = {
  agree: {
    title: 'Agree with the prediction',
    body: 'The result matches my reading of the policy and the evidence in the file.',
  },
  disagree: {
    title: 'Disagree with the prediction',
    body: 'The result conflicts with the policy or with what the scored input shows.',
  },
};

export function ReviewForm({ prediction, reviewer, onSaved, onCancel }: ReviewFormProps) {
  const existing = prediction.review;
  const [decision, setDecision] = useState<ReviewDecision>(existing?.decision ?? 'agree');
  const [domainMeaningfulness, setDomainMeaningfulness] = useState<DomainMeaningfulness>(
    existing?.domainMeaningfulness ?? (existing?.decision === 'disagree' ? 'not-meaningful' : 'meaningful'),
  );
  const [status, setStatus] = useState<ReviewStatus>(existing?.status ?? 'validated');
  const [note, setNote] = useState(existing?.note ?? '');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);

  function chooseDecision(next: ReviewDecision) {
    setDecision(next);
    setStatus(next === 'agree' ? 'validated' : 'flagged');
    setDomainMeaningfulness(next === 'agree' ? 'meaningful' : 'not-meaningful');
    setNoteError(null);
    setSavedMessage(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = note.trim();

    if ((decision === 'disagree' || status === 'flagged') && !trimmed) {
      setNoteError(
        'Explain why you disagree or flag this prediction. The note is what the retraining team will read.',
      );
      return;
    }

    setNoteError(null);
    setSaveError(null);
    setSavedMessage(null);
    setSaving(true);

    try {
      const updated = await expertApi.savePredictionReview(
        prediction.id,
        { decision, domainMeaningfulness, status, note: trimmed },
        reviewer,
        { simulateFailure },
      );
      setNote(trimmed);
      setSavedMessage(`Saved as ${REVIEW_STATUS_LABEL[updated.review?.status ?? status].toLowerCase()}.`);
      onSaved(updated);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'The review could not be saved. Your note is still here — try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="drawer-section review-section">
      <div className="drawer-section-head">
        <h3>Expert validation</h3>
        {existing && (
          <span className={`review-status ${existing.status}`}>
            {REVIEW_STATUS_LABEL[existing.status]}
          </span>
        )}
      </div>

      {existing && (
        <div className="review-history">
          <div className="review-history-head">
            <strong>{existing.decision === 'agree' ? 'Agreed' : 'Disagreed'}</strong>
            {existing.domainMeaningfulness && (
              <span className={`meaningfulness-badge ${existing.domainMeaningfulness}`}>
                {DOMAIN_MEANINGFULNESS_LABEL[existing.domainMeaningfulness]}
              </span>
            )}
            <span>
              {existing.reviewedBy} · {formatDateTime(existing.reviewedAt)}
            </span>
          </div>
          <p>{existing.note || 'No interpretation remark was recorded.'}</p>
          <span className="review-history-prev">
            Previous status: {REVIEW_STATUS_LABEL[existing.previousStatus]}
          </span>
        </div>
      )}

      <form className="review-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <fieldset className="review-fieldset">
          <legend className="field-label">Your interpretation</legend>
          <div className="decision-options">
            {(['agree', 'disagree'] as const).map((option) => {
              const copy = DECISION_COPY[option];
              return (
                <label
                  key={option}
                  className={`decision-option ${decision === option ? 'selected' : ''} ${option}`}
                >
                  <input
                    type="radio"
                    name="review-decision"
                    value={option}
                    checked={decision === option}
                    onChange={() => chooseDecision(option)}
                  />
                  <span className="decision-icon">
                    {option === 'agree' ? <Check size={15} /> : <AlertTriangle size={15} />}
                  </span>
                  <span className="decision-copy">
                    <strong>{copy.title}</strong>
                    <span>{copy.body}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field
          label="Domain meaningfulness"
          htmlFor="domain-meaningfulness"
          hint="Assess whether the model's output is meaningful and relevant in the loan approval domain."
        >
          <SelectInput
            id="domain-meaningfulness"
            value={domainMeaningfulness}
            onChange={(event) => {
              setDomainMeaningfulness(event.target.value as DomainMeaningfulness);
              setSavedMessage(null);
            }}
          >
            {MEANINGFULNESS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {DOMAIN_MEANINGFULNESS_LABEL[option]}
              </option>
            ))}
          </SelectInput>
        </Field>

        <Field
          label="Validation status"
          htmlFor="review-status"
          hint="Pending keeps the prediction in the review queue. Flagging asks for a retraining check."
        >
          <SelectInput
            id="review-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ReviewStatus);
              setSavedMessage(null);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {REVIEW_STATUS_LABEL[option]}
              </option>
            ))}
          </SelectInput>
        </Field>

        <Field
          label="Interpretation remarks"
          htmlFor="review-note"
          hint={
            decision === 'disagree' || status === 'flagged'
              ? 'Required when you disagree or flag the prediction.'
              : 'Record business-domain remarks for the next expert who opens this record.'
          }
          error={noteError ?? undefined}
        >
          <div className="remark-templates" role="group" aria-label="Quick remark templates">
            {REMARK_TEMPLATES.map((template) => (
              <button
                key={template}
                type="button"
                className="remark-chip"
                onClick={() => {
                  setNote((current) => (current.trim() ? `${current.trim()} ${template}` : template));
                  if (noteError) setNoteError(null);
                  setSavedMessage(null);
                }}
              >
                + {template}
              </button>
            ))}
          </div>
          <TextArea
            id="review-note"
            value={note}
            invalid={Boolean(noteError)}
            placeholder="Explain what the model got right or wrong, and which policy or data point supports your reading."
            onChange={(event) => {
              setNote(event.target.value);
              if (noteError) setNoteError(null);
              setSavedMessage(null);
            }}
            rows={4}
          />
        </Field>

        {saveError && (
          <p className="form-error" role="alert">
            <AlertTriangle size={15} />
            {saveError}
          </p>
        )}

        {savedMessage && (
          <p className="form-success" role="status">
            <Check size={15} />
            {savedMessage}
          </p>
        )}

        <Switch
          id="simulate-save-failure"
          checked={simulateFailure}
          onChange={setSimulateFailure}
          label="Simulate a save failure"
          description="Demo only: checks that your interpretation survives when the API is unavailable."
        />

        <div className="review-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner" /> : <Check size={15} />}
            {saving ? 'Saving review…' : 'Save review'}
          </button>
        </div>
      </form>
    </section>
  );
}

// <<< TASK 7.2 — INTERPRETATION REMARKS & DOMAIN RELEVANCE — END
