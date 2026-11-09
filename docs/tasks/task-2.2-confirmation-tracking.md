# Task 2.2 — Confirmation screen and client tracking timeline

**User story:** Submit Loan Application
**Branch:** `Task-2.2-Build-the-confirmation-screen-and-the-client-tracking-timeline`

## Description

Confirms receipt with the reference and estimated payment, then lets the client follow each request through status, timeline and decision.

## Implementation files

- `src/pages/ClientPage.tsx`

## Acceptance criteria

- After submitting, the client sees a confirmation with the reference, and the same request appears in "My requests" with the correct live status and decision details.

## Code

### `src/pages/ClientPage.tsx` — lines 178–195

Remembered references resolved to live applications.

```tsx
  const refreshMine = useCallback(async () => {
    const ids = getRememberedApplicationIds();
    if (ids.length === 0) {
      setMine([]);
      return;
    }

    setMineLoading(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => api.getApplication(id)));
      const found = results
        .filter((result): result is PromiseFulfilledResult<LoanApplication> => result.status === 'fulfilled')
        .map((result) => result.value);
      setMine(found);
    } finally {
      setMineLoading(false);
    }
  }, []);
```

### `src/pages/ClientPage.tsx` — lines 781–830

Confirmation panel.

```tsx
function SuccessPanel({
  application,
  onNew,
  onTrack,
}: {
  application: LoanApplication;
  onNew: () => void;
  onTrack: () => void;
}) {
  const assessment = assessLoan(application);
  return (
    <section className="panel success-panel">
      <div className="success-icon">
        <Check size={30} />
      </div>
      <h2>Application received</h2>
      <p>
        Your request has been added to the manager’s review queue. You can follow its progress
        from the “My requests” tab at any time.
      </p>
      <span className="success-ref">{application.applicationId}</span>

      <div className="success-grid">
        <div className="success-stat">
          <span>Requested amount</span>
          <strong>{formatCurrency(application.loanAmount)}</strong>
        </div>
        <div className="success-stat">
          <span>Est. monthly payment</span>
          <strong>{formatCurrency(assessment.monthlyPayment)}</strong>
        </div>
        <div className="success-stat">
          <span>Current status</span>
          <strong className="status-inline">
            <Clock size={14} /> Pending review
          </strong>
        </div>
      </div>

      <div className="success-actions">
        <button type="button" className="btn btn-primary" onClick={onTrack}>
          Track this request <ArrowRight size={16} />
        </button>
        <button type="button" className="btn btn-ghost" onClick={onNew}>
          Start another application
        </button>
      </div>
    </section>
  );
}
```

### `src/pages/ClientPage.tsx` — lines 864–906

Request cards with status and decision.

```tsx
  return (
    <div className="track-list">
      {applications.map((application) => (
        <article className="panel track-card" key={application.applicationId}>
          <div className="track-top">
            <div>
              <span className="track-ref">{application.applicationId}</span>
              <h3>
                {formatCurrency(application.loanAmount)} · {application.loanDuration} months
              </h3>
              <p className="track-meta">
                {application.loanPurpose} · submitted {formatDate(application.createdAt)}
              </p>
            </div>
            <StatusBadge status={application.status} />
          </div>

          <RequestTimeline application={application} />

          {application.decision ? (
            <div className={`decision-note ${application.status}`}>
              <span className="decision-note-icon">
                {application.status === 'approved' ? <Check size={16} /> : <Close size={16} />}
              </span>
              <div>
                <strong>
                  {application.status === 'approved' ? 'Loan approved' : 'Loan denied'}
                </strong>
                <p>{application.decision.reason}</p>
                <span className="decision-meta">
                  {application.decision.managerName} · {formatDate(application.decision.decisionDate)}
                </span>
              </div>
            </div>
          ) : (
            <p className="track-hint">
              <Clock size={14} /> A bank manager is reviewing your file. No action is needed.
            </p>
          )}
        </article>
      ))}
    </div>
  );
```

### `src/pages/ClientPage.tsx` — lines 909–939

Three-stage timeline.

```tsx
function RequestTimeline({ application }: { application: LoanApplication }) {
  const decided = application.status !== 'pending';
  return (
    <div className="track-timeline">
      <div className="tl-step done">
        <span className="tl-dot">
          <Check size={12} />
        </span>
        Submitted
      </div>
      <span className={`tl-line ${decided ? 'done' : ''}`} />
      <div className={`tl-step ${decided ? 'done' : ''}`}>
        <span className="tl-dot">{decided ? <Check size={12} /> : <Clock size={12} />}</span>
        Under review
      </div>
      <span className={`tl-line ${decided ? 'done' : ''}`} />
      <div className={`tl-step ${decided ? 'done' : ''}`}>
        <span className="tl-dot">
          {application.status === 'approved' ? (
            <Check size={12} />
          ) : application.status === 'denied' ? (
            <Close size={12} />
          ) : (
            <Clock size={12} />
          )}
        </span>
        {decided ? 'Decision issued' : 'Awaiting decision'}
      </div>
    </div>
  );
}
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
