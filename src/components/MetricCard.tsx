// ======================================================================
// >>> TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — START
// ======================================================================

export type MetricTone = 'good' | 'bad' | 'neutral';

interface MetricCardProps {
  label: string;
  value: string;
  hint: string;
  /** Optional comparison with the default threshold, e.g. "+2.4 pts vs 0.50". */
  delta?: string;
  tone?: MetricTone;
}

export function MetricCard({ label, value, hint, delta, tone = 'neutral' }: MetricCardProps) {
  return (
    <article className="metric-card">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-hint">{hint}</span>
      {delta && <span className={`metric-delta ${tone}`}>{delta}</span>}
    </article>
  );
}

// <<< TASK 5.2 — PREDICTIONS, EVALUATION & VALIDATION — END
