# Task 4.1 — Responsive three-step form layout, stepper and sticky summary panel

**User story:** Display Loan Application Form
**Branch:** `Task-4.1-Build-the-responsive-three-step-form-layout-stepper-and-sticky-summary-panel`

## Description

The form's presentation shell: tabs, three-step stepper, form panel plus summary aside, and the breakpoints that make it usable on smaller screens.

## Implementation files

- `src/pages/ClientPage.tsx`
- `src/styles.css`

## Acceptance criteria

- The form is usable at desktop and mobile widths, the active step is obvious, and the summary stays visible without overlapping the fields.

## Code

### `src/pages/ClientPage.tsx` — lines 278–350

Page shell, tabs, grid and stepper.

```tsx
  return (
    <main className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">Client portal</span>
            <h1>Apply for a loan</h1>
            <p>
              Share your profile, income and requested terms. A bank manager reviews every
              application and records the final decision.
            </p>
          </div>
          <div className="head-actions">
            <span className="secure-note">
              <ShieldCheck size={15} /> Encrypted session
            </span>
          </div>
        </div>

        <div className="client-tabs" role="tablist" aria-label="Client portal sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'apply'}
            className={`tab ${tab === 'apply' ? 'active' : ''}`}
            onClick={() => setTab('apply')}
          >
            New application
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'track'}
            className={`tab ${tab === 'track' ? 'active' : ''}`}
            onClick={() => {
              setTab('track');
              void refreshMine();
            }}
          >
            My requests
            {mine.length > 0 && <span className="tab-count">{mine.length}</span>}
          </button>
        </div>

        {tab === 'track' ? (
          <MyRequests applications={mine} loading={mineLoading} onApply={startNew} />
        ) : submitted ? (
          <SuccessPanel application={submitted} onNew={startNew} onTrack={() => setTab('track')} />
        ) : (
          <div className="client-grid">
            <section className="panel form-panel">
              <div className="stepper" aria-label={`Step ${step} of ${STEPS.length}`}>
                {STEPS.map((label, index) => {
                  const number = index + 1;
                  const state = number < step ? 'done' : number === step ? 'active' : '';
                  return (
                    <div className="stepper-group" key={label}>
                      {index > 0 && (
                        <span
                          className={`step-line ${number <= step ? 'done' : ''}`}
                          aria-hidden="true"
                        />
                      )}
                      <div className={`step ${state}`}>
                        <span className="step-num">{number < step ? <Check size={13} /> : number}</span>
                        <span className="step-label">{label}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSubmit} noValidate>
```

### `src/pages/ClientPage.tsx` — lines 633–666

Actions and summary aside.

```tsx
                <div className="form-actions">
                  {step > 1 ? (
                    <button type="button" className="btn btn-ghost" onClick={goBack}>
                      <ArrowLeft size={16} /> Back
                    </button>
                  ) : (
                    <span />
                  )}

                  {step < STEPS.length ? (
                    <button type="button" className="btn btn-primary" onClick={goNext}>
                      Continue <ArrowRight size={16} />
                    </button>
                  ) : (
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {submitting ? (
                        <>
                          <span className="spinner" /> Submitting…
                        </>
                      ) : (
                        <>
                          Submit application <ArrowRight size={16} />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>
            </section>

            <aside className="summary-wrap">
              <SummaryCard form={form} assessment={assessment} />
            </aside>
          </div>
```

### `src/styles.css` — lines 1477–1532

Grid, panel and stepper styles.

```css
.client-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  gap: 22px;
  align-items: start;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: 0 1px 2px rgba(11, 18, 32, 0.04), 0 12px 32px -28px rgba(11, 18, 32, 0.4);
}

.form-panel {
  padding: 30px;
  position: relative;
  overflow: hidden;
}

.form-panel::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, #4f46e5, #7c3aed 40%, #06b6d4);
  opacity: 0.9;
}

.stepper {
  display: flex;
  align-items: center;
  margin-bottom: 30px;
  padding: 12px 16px;
  border-radius: 14px;
  background: linear-gradient(180deg, #fbfbfe, #f7f8fc);
  border: 1px solid #eceff6;
}

.stepper-group {
  display: flex;
  align-items: center;
  flex: 1;
}

.stepper-group:last-child {
  flex: none;
}

.step {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--muted);
  flex: none;
}
```

### `src/styles.css` — lines 1635–1647

Action bar and sticky summary.

```css
.form-actions {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}

.summary-wrap {
  position: sticky;
  top: 96px;
}
```

### `src/styles.css` — lines 3444–3450

Summary stacks below 1120 px.

```css
  .client-grid {
    grid-template-columns: 1fr;
  }

  .summary-wrap {
    position: static;
  }
```

### `src/styles.css` — lines 3664–3674

Single-column fields below 760 px.

```css
  .field-grid {
    grid-template-columns: 1fr;
  }

  .field-grid .span-2 {
    grid-column: span 1;
  }

  .switch-row {
    grid-template-columns: 1fr;
  }
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
