// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

import { PREDICTED_CLASS_LABEL } from '../api/expertApi';
import type { ModelEvaluation } from '../utils/expertMetrics';
import { formatPercent } from '../utils/format';

interface CellProps {
  count: number;
  label: string;
  kind: 'correct' | 'error';
}

function MatrixCell({ count, label, kind }: CellProps) {
  return (
    <td className={`matrix-cell ${kind}`}>
      <strong>{count}</strong>
      <span>{label}</span>
    </td>
  );
}

export function ConfusionMatrix({ evaluation }: { evaluation: ModelEvaluation }) {
  const { confusion, perClass, dataset } = evaluation;
  const actualApproved = confusion.tp + confusion.fn;
  const actualDenied = confusion.fp + confusion.tn;
  const predictedApproved = confusion.tp + confusion.fp;
  const predictedDenied = confusion.fn + confusion.tn;

  return (
    <section className="panel matrix-panel">
      <header className="section-head">
        <div>
          <h2>Confusion matrix</h2>
          <p>
            {dataset.labelled} labelled predictions, positive class = {PREDICTED_CLASS_LABEL.approved.toLowerCase()}.
          </p>
        </div>
        <span className="pill">Threshold {formatPercent(evaluation.threshold, 0)}</span>
      </header>

      <div className="matrix-wrap">
        <table className="matrix-table">
          <caption className="sr-only">
            Confusion matrix at a {formatPercent(evaluation.threshold, 0)} decision threshold
          </caption>
          <thead>
            <tr>
              <th scope="col" className="matrix-corner">
                Actual ↓ / Predicted →
              </th>
              <th scope="col">Approved</th>
              <th scope="col">Denied</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Approved</th>
              <MatrixCell count={confusion.tp} label="True positive" kind="correct" />
              <MatrixCell count={confusion.fn} label="False negative" kind="error" />
              <td className="matrix-total">{actualApproved}</td>
            </tr>
            <tr>
              <th scope="row">Denied</th>
              <MatrixCell count={confusion.fp} label="False positive" kind="error" />
              <MatrixCell count={confusion.tn} label="True negative" kind="correct" />
              <td className="matrix-total">{actualDenied}</td>
            </tr>
            <tr className="matrix-total-row">
              <th scope="row">Total</th>
              <td>{predictedApproved}</td>
              <td>{predictedDenied}</td>
              <td>{dataset.labelled}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <table className="breakdown-table">
        <caption className="sr-only">Per-class precision, recall and support</caption>
        <thead>
          <tr>
            <th scope="col">Class</th>
            <th scope="col">Precision</th>
            <th scope="col">Recall</th>
            <th scope="col">Support</th>
            <th scope="col">Predicted</th>
          </tr>
        </thead>
        <tbody>
          {perClass.map((row) => (
            <tr key={row.id}>
              <td>
                <span className={`class-pill ${row.id}`}>{PREDICTED_CLASS_LABEL[row.id]}</span>
              </td>
              <td className="mono">{formatPercent(row.precision)}</td>
              <td className="mono">{formatPercent(row.recall)}</td>
              <td className="mono">{row.support}</td>
              <td className="mono">{row.predicted}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
