# Task 1.1 — Manager review queue with portfolio stats, search, status filters and sorting

**User story:** View and Review Loan Applications
**Branch:** `Task-1.1-Build-the-manager-review-queue-with-portfolio-stats-search-status-filters-and-sorting`

## Description

Protected manager console that turns stored applications into a review queue: KPI counts, keyword search, status filters, sorting, desktop table and mobile cards.

## Implementation files

- `src/App.tsx`
- `src/auth.ts`
- `src/pages/AdminPage.tsx`
- `src/styles.css`

## Acceptance criteria

- A signed-in manager sees the live queue with correct KPI counts, can combine a status filter with a text search and a sort, and can open any row.

## Code

### `src/App.tsx` — lines 45–62

Manager route gate: console only when a session exists.

```tsx
  return (
    <div className="app">
      <Header
        view={view}
        onNavigate={navigate}
        manager={manager}
        onSignOut={handleSignOut}
      />
      {view === 'landing' && <LandingPage onNavigate={navigate} />}
      {view === 'client' && <ClientPage />}
      {view === 'admin' &&
        (manager ? (
          <AdminPage managerName={manager.name} />
        ) : (
          <ManagerLoginPage onSignIn={handleSignIn} />
        ))}
    </div>
  );
```

### `src/auth.ts` — lines 39–58

Demo sign-in and session persistence.

```ts
export function signInManager(email: string, password: string): ManagerSession {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail !== DEMO_MANAGER.email || password !== DEMO_MANAGER.password) {
    throw new Error('Incorrect email or password.');
  }

  const session: ManagerSession = {
    email: DEMO_MANAGER.email,
    name: DEMO_MANAGER.name,
    signedInAt: new Date().toISOString(),
  };

  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Session storage can be unavailable; the in-memory session still works.
  }

  return session;
}
```

### `src/pages/AdminPage.tsx` — lines 69–103

KPI stats and filtered/sorted queue.

```tsx
  const stats = useMemo(
    () => ({
      pending: applications.filter((application) => application.status === 'pending').length,
      approved: applications.filter((application) => application.status === 'approved').length,
      denied: applications.filter((application) => application.status === 'denied').length,
      volume: applications.reduce((total, application) => total + application.loanAmount, 0),
    }),
    [applications],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();

    const result = applications.filter((application) => {
      if (statusFilter !== 'all' && application.status !== statusFilter) return false;
      if (!needle) return true;

      const haystack = [
        application.applicant.fullName,
        application.applicant.idCardNumber,
        application.applicationId,
        application.loanPurpose,
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(needle);
    });

    return result.sort((a, b) => {
      if (sort === 'amount') return b.loanAmount - a.loanAmount;
      const difference = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sort === 'oldest' ? -difference : difference;
    });
  }, [applications, statusFilter, query, sort]);
```

### `src/pages/AdminPage.tsx` — lines 112–124

Decision handler updating the queue.

```tsx
  async function handleDecision(application: LoanApplication, input: DecisionInput) {
    const updated = await api.decideApplication(application.applicationId, input);
    setApplications((current) =>
      current.map((item) => (item.applicationId === updated.applicationId ? updated : item)),
    );
    show(
      input.status === 'approved'
        ? `${application.applicant.fullName}’s loan was approved.`
        : `${application.applicant.fullName}’s loan was denied.`,
      'success',
    );
    return updated;
  }
```

### `src/pages/AdminPage.tsx` — lines 300–357

Desktop table row and row selection.

```tsx
                <tbody>
                  {filtered.map((application) => {
                    const ratio = assessLoan(application).debtRatio;
                    return (
                      <tr
                        key={application.applicationId}
                        tabIndex={0}
                        onClick={() => setSelectedId(application.applicationId)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(application.applicationId);
                          }
                        }}
                      >
                        <td>
                          <div className="person">
                            <span className={`avatar ${avatarTone(application.applicant.fullName)}`}>
                              {initials(application.applicant.fullName)}
                            </span>
                            <div>
                              <strong>{application.applicant.fullName}</strong>
                              <span className="cell-sub">
                                {formatIdNumber(application.applicant.idCardNumber)}
                                {application.incomeDocument && (
                                  <span className="doc-flag" title="Proof of income attached">
                                    <Paperclip size={10} /> doc
                                  </span>
                                )}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="mono">{application.applicationId}</span>
                        </td>
                        <td>{application.loanPurpose}</td>
                        <td className="num">
                          <strong>{formatCurrency(application.loanAmount)}</strong>
                          <span className="cell-sub">{application.loanDuration} months</span>
                        </td>
                        <td>
                          <RatioPill ratio={ratio} />
                        </td>
                        <td>
                          <span className="cell-sub" title={formatDate(application.createdAt)}>
                            {relativeTime(application.createdAt)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={application.status} />
                        </td>
                        <td>
                          <ChevronRight size={16} className="row-chevron" />
                        </td>
                      </tr>
                    );
                  })}
```

### `src/styles.css` — lines 3474–3488

Mobile card fallback below 900 px.

```css
  .desktop-table {
    display: none;
  }

  .mobile-list {
    display: grid;
    gap: 10px;
  }

  .app-card {
    display: block;
    width: 100%;
    text-align: left;
    padding: 16px;
  }
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
