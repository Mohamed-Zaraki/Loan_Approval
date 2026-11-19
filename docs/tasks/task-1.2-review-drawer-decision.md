# Task 1.2 — Review drawer with eligibility scoring, proof-of-income preview and approve/deny decision

**User story:** View and Review Loan Applications
**Branch:** `Task-1.2-Implement-the-review-drawer-with-eligibility-scoring-proof-of-income-preview-and-the-approve-deny-decision`

## Description

Full file review in a side drawer: applicant profile, financials, eligibility assessment, in-app document preview, and an auditable decision form.

## Implementation files

- `src/components/ApplicationDrawer.tsx`
- `src/api/demoApi.ts`
- `src/components/DocumentViewer.tsx`

## Acceptance criteria

- The manager can read the full file, open the uploaded document, record a decision, and see the updated status and audit fields immediately.

## Code

### `src/components/ApplicationDrawer.tsx` — lines 41–44

Assessment and recommendation.

```tsx
  const assessment = useMemo(() => assessLoan(application), [application]);
  const copy = recommendationCopy(assessment.recommendation);
  const pending = application.status === 'pending';
  const incomeDocument = application.incomeDocument;
```

### `src/components/ApplicationDrawer.tsx` — lines 59–80

Decision validation and submission.

```tsx
  async function decide(status: 'approved' | 'denied') {
    if (submitting) return;

    if (status === 'denied' && reason.trim().length < 8) {
      setError('Add a short reason (at least 8 characters) so the applicant understands the decision.');
      return;
    }

    setError(null);
    setSubmitting(status);
    try {
      await onDecide(application, {
        status,
        reason: reason.trim() || 'The application meets the bank’s eligibility criteria.',
        managerName: manager.trim() || 'Bank manager',
      });
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : 'Could not save the decision.');
    } finally {
      setSubmitting(null);
    }
  }
```

### `src/components/ApplicationDrawer.tsx` — lines 202–272

Proof-of-income section and preview action.

```tsx
          <section className="drawer-section">
            <div className="drawer-section-head">
              <h3>Proof of income</h3>
              {incomeDocument?.dataUrl && (
                <span className="doc-ready">
                  <Check size={11} /> Attached
                </span>
              )}
            </div>
            {incomeDocument ? (
              <div className="doc-card review">
                {isImageDocument(incomeDocument) ? (
                  <button
                    type="button"
                    className="doc-thumb-button"
                    onClick={() => setViewingDocument(true)}
                    aria-label={`Preview ${incomeDocument.name}`}
                  >
                    <img src={incomeDocument.dataUrl} alt="" className="doc-thumb" />
                    <span className="doc-thumb-overlay">
                      <Eye size={14} />
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="doc-icon doc-icon-button"
                    onClick={() => incomeDocument.dataUrl && setViewingDocument(true)}
                    aria-label={`Preview ${incomeDocument.name}`}
                  >
                    <FileText size={20} />
                  </button>
                )}

                <div className="doc-info">
                  <strong className="doc-name" title={incomeDocument.name}>
                    {incomeDocument.name}
                  </strong>
                  <span className="doc-meta">
                    {formatFileSize(incomeDocument.size)} · uploaded{' '}
                    {formatDateTime(incomeDocument.uploadedAt)}
                  </span>
                  <span className={`doc-state ${incomeDocument.dataUrl ? '' : 'muted'}`}>
                    {incomeDocument.dataUrl ? (
                      <>
                        <Check size={12} /> Available for review
                      </>
                    ) : (
                      'Stored on the server — open to review'
                    )}
                  </span>
                </div>

                {incomeDocument.dataUrl ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setViewingDocument(true)}
                  >
                    <Eye size={14} /> View document
                  </button>
                ) : (
                  <span className="doc-meta doc-unavailable">Preview unavailable</span>
                )}
              </div>
            ) : (
              <p className="track-hint">
                <FileText size={14} /> No proof of income was uploaded with this application.
              </p>
            )}
          </section>
```

### `src/components/ApplicationDrawer.tsx` — lines 326–385

Decision form and approve/deny buttons.

```tsx
          <section className="drawer-section">
            <h3>Decision</h3>

            {pending ? (
              <div className="decision-form">
                <Field label="Manager" htmlFor="managerName">
                  <TextInput
                    id="managerName"
                    value={manager}
                    onChange={(event) => setManager(event.target.value)}
                    placeholder="Your name"
                  />
                </Field>

                <Field
                  label="Decision reason"
                  htmlFor="decisionReason"
                  hint="Required when denying. Shared with the applicant on their decision record."
                >
                  <TextArea
                    id="decisionReason"
                    rows={3}
                    value={reason}
                    invalid={Boolean(error)}
                    onChange={(event) => {
                      setReason(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Explain the basis for the decision…"
                  />
                </Field>

                {error && (
                  <div className="error-box" role="alert">
                    <AlertTriangle size={15} />
                    <span>{error}</span>
                  </div>
                )}

                <div className="decision-actions">
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => void decide('approved')}
                    disabled={submitting !== null}
                  >
                    {submitting === 'approved' ? <span className="spinner" /> : <Check size={16} />}
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void decide('denied')}
                    disabled={submitting !== null}
                  >
                    {submitting === 'denied' ? <span className="spinner" /> : <Close size={16} />}
                    Deny
                  </button>
                </div>
              </div>
```

### `src/components/ApplicationDrawer.tsx` — lines 412–417

Document viewer mount.

```tsx
      {viewingDocument && incomeDocument && (
        <DocumentViewer
          document={incomeDocument}
          onClose={() => setViewingDocument(false)}
        />
      )}
```

### `src/api/demoApi.ts` — lines 424–451

Decision persisted with audit fields.

```ts
  async decideApplication(
    applicationId: string,
    input: DecisionInput,
  ): Promise<LoanApplication> {
    await simulateLatency();
    const applications = readStore();
    const index = applications.findIndex((item) => item.applicationId === applicationId);
    if (index === -1) throw new Error('Application not found.');

    const current = applications[index];
    if (current.status !== 'pending') throw new Error('This application has already been decided.');

    const updated: LoanApplication = {
      ...current,
      status: input.status,
      decision: {
        decisionId: uid('DEC'),
        status: input.status,
        reason: input.reason,
        decisionDate: new Date().toISOString(),
        managerName: input.managerName,
      },
    };

    applications[index] = updated;
    writeStore(applications);
    return updated;
  },
```

### `src/components/DocumentViewer.tsx` — lines 25–31

Blob URL creation for preview.

```tsx
  useEffect(() => {
    if (!incomeDocument.dataUrl) return;

    const url = URL.createObjectURL(dataUrlToBlob(incomeDocument.dataUrl));
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [incomeDocument]);
```

### `src/components/DocumentViewer.tsx` — lines 66–79

Image inline / PDF iframe.

```tsx
        <div className={`viewer-body ${isImage ? 'image' : 'pdf'}`}>
          {objectUrl ? (
            isImage ? (
              <img
                src={objectUrl}
                alt={`Uploaded document: ${incomeDocument.name}`}
              />
            ) : (
              <iframe src={objectUrl} title={`Uploaded document: ${incomeDocument.name}`} />
            )
          ) : (
            <p className="viewer-empty">This demo record has no stored file to preview.</p>
          )}
        </div>
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
