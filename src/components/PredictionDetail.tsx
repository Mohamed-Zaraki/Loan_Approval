// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

import { useEffect, useRef } from 'react';
import {
  PREDICTED_CLASS_LABEL,
  REVIEW_STATUS_LABEL,
} from '../api/expertApi';
import type { Prediction } from '../api/expertApi';
import {
  avatarTone,
  formatCurrency,
  formatDateTime,
  formatPercent,
  initials,
} from '../utils/format';
import { Close, TrendUp } from './Icons';
import { ReviewForm } from './ReviewForm';

interface PredictionDetailProps {
  prediction: Prediction;
  reviewer: string;
  onClose: () => void;
  onSaved: (prediction: Prediction) => void;
}

export function PredictionDetail({
  prediction,
  reviewer,
  onClose,
  onSaved,
}: PredictionDetailProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { input } = prediction;
  const reviewStatus = prediction.review?.status ?? 'pending';

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="drawer-overlay" onMouseDown={onClose}>
      <aside
        className="drawer prediction-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prediction-detail-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="drawer-head">
          <div className="drawer-title-row">
            <div className="person">
              <span className={`avatar avatar-lg ${avatarTone(input.applicantName)}`}>
                {initials(input.applicantName)}
              </span>
              <div>
                <h2 id="prediction-detail-title">{input.applicantName}</h2>
                <p>
                  <span className="mono">{prediction.id}</span> · scored{' '}
                  {formatDateTime(prediction.scoredAt)}
                </p>
              </div>
            </div>
            <button
              type="button"
              ref={closeButtonRef}
              className="icon-btn"
              onClick={onClose}
              aria-label="Close prediction detail"
            >
              <Close size={17} />
            </button>
          </div>
          <div className="drawer-badges">
            <span className={`prediction-pill ${prediction.predictedClass}`}>
              <TrendUp size={12} />
              {PREDICTED_CLASS_LABEL[prediction.predictedClass]}
            </span>
            <span className="pill">{formatPercent(prediction.confidence)} confidence</span>
            <span className="pill">Threshold {formatPercent(prediction.threshold, 0)}</span>
            <span className="pill">
              {prediction.groundTruth
                ? `Ground truth: ${PREDICTED_CLASS_LABEL[prediction.groundTruth]}`
                : 'Ground truth: not labelled'}
            </span>
            <span className={`review-status ${reviewStatus}`}>
              {REVIEW_STATUS_LABEL[reviewStatus]}
            </span>
          </div>
        </header>

        <div className="drawer-body">
          <section className="drawer-section">
            <h3>Model output</h3>
            <div className="score-list">
              {(['approved', 'denied'] as const).map((predictedClass) => {
                const score = prediction.scores[predictedClass];
                const selected = prediction.predictedClass === predictedClass;
                return (
                  <div key={predictedClass} className={`score-row ${selected ? 'selected' : ''}`}>
                    <div className="score-meta">
                      <span>
                        {PREDICTED_CLASS_LABEL[predictedClass]}
                        {selected && <span className="score-selected">Selected class</span>}
                      </span>
                      <strong className="mono">{formatPercent(score)}</strong>
                    </div>
                    <div className="score-track">
                      <span
                        className={`score-fill ${predictedClass}`}
                        style={{ width: `${Math.round(score * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="score-note">
              The model approves an application when the approved score reaches the{' '}
              {formatPercent(prediction.threshold, 0)} decision threshold. Confidence is the
              score of the selected class.
            </p>
          </section>

          <section className="drawer-section">
            <h3>Scored input</h3>
            <div className="detail-grid">
              <div>
                <span>Age</span>
                <strong>{input.age} years</strong>
              </div>
              <div>
                <span>Occupation</span>
                <strong>{input.job}</strong>
              </div>
              <div>
                <span>Employment</span>
                <strong>{input.employment}</strong>
              </div>
              <div>
                <span>Monthly income</span>
                <strong>{formatCurrency(input.monthlyIncome)}</strong>
              </div>
              <div>
                <span>Existing monthly debt</span>
                <strong>{formatCurrency(input.existingMonthlyDebt)}</strong>
              </div>
              <div>
                <span>Missed payments</span>
                <strong>{input.missedPayments}</strong>
              </div>
              <div>
                <span>Debt-to-income</span>
                <strong>{formatPercent(input.debtRatio)}</strong>
              </div>
              <div>
                <span>Estimated monthly payment</span>
                <strong>{formatCurrency(input.estimatedMonthlyPayment)}</strong>
              </div>
            </div>
          </section>

          <section className="drawer-section">
            <h3>Application context</h3>
            <div className="tile-grid">
              <div className="tile">
                <span>Requested amount</span>
                <strong>{formatCurrency(input.loanAmount)}</strong>
              </div>
              <div className="tile">
                <span>Term</span>
                <strong>{input.durationMonths} months</strong>
              </div>
              <div className="tile">
                <span>Purpose</span>
                <strong>{input.purpose}</strong>
              </div>
              <div className="tile">
                <span>Application reference</span>
                <strong className="mono">{prediction.applicationRef}</strong>
              </div>
            </div>
          </section>

          <ReviewForm
            key={prediction.id}
            prediction={prediction}
            reviewer={reviewer}
            onSaved={onSaved}
            onCancel={onClose}
          />
        </div>
      </aside>
    </div>
  );
}

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
