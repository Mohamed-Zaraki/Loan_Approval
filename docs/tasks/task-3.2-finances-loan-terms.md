# Task 3.2 — Finances and loan-term steps with live payment and debt-ratio assessment

**User story:** Enter Applicant and Loan Information
**Branch:** `Task-3.2-Implement-the-finances-and-loan-term-steps-with-live-payment-and-debt-ratio-assessment`

## Description

Captures income, debt, savings, missed payments and loan terms, then computes the installment, debt ratio, residual income and eligibility checks live.

## Implementation files

- `src/config.ts`
- `src/utils/loan.ts`
- `src/pages/ClientPage.tsx`

## Acceptance criteria

- Changing amount, duration, income or debt immediately updates the estimate, and the assessment reflects the documented rules (age, verified income, DTI <= 40%, missed payments <= 2, plus advisory checks).

## Code

### `src/config.ts` — lines 26–51

Policy, purposes and durations.

```ts
export const POLICY = {
  minAge: 18,
  maxAge: 70,
  maxValidationAge: 75,
  maxDebtRatio: 0.4,
  maxMissedPayments: 2,
  maxLoanToIncome: 36,
  minLoanAmount: 500,
  maxLoanAmount: 1_000_000,
  minDuration: 6,
  maxDuration: 360,
} as const;

export const LOAN_PURPOSES = [
  'Home purchase',
  'Home renovation',
  'Vehicle',
  'Education',
  'Business',
  'Debt consolidation',
  'Medical expenses',
  'Personal expenses',
  'Other',
] as const;

export const LOAN_DURATIONS = [12, 24, 36, 48, 60, 84, 120, 180, 240] as const;
```

### `src/utils/loan.ts` — lines 10–19

Annuity installment formula.

```ts
export function calculateMonthlyPayment(
  principal: number,
  annualRate: number,
  months: number,
): number {
  if (!Number.isFinite(principal) || principal <= 0 || months <= 0) return 0;
  const monthlyRate = annualRate / 12;
  if (monthlyRate === 0) return principal / months;
  return (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}
```

### `src/utils/loan.ts` — lines 33–38

Derived financial indicators.

```ts
  const monthlyPayment = calculateMonthlyPayment(loanAmount, ANNUAL_INTEREST_RATE, loanDuration);
  const totalRepayment = monthlyPayment * Math.max(loanDuration, 0);
  const totalInterest = Math.max(totalRepayment - loanAmount, 0);
  const debtRatio = monthlyIncome > 0 ? (totalDebt + monthlyPayment) / monthlyIncome : 1;
  const residualIncome = monthlyIncome - totalDebt - monthlyPayment;
  const loanToIncome = monthlyIncome > 0 ? loanAmount / monthlyIncome : Infinity;
```

### `src/utils/loan.ts` — lines 40–112

Checks, score and recommendation.

```ts
  const checks: EligibilityCheck[] = [
    {
      id: 'age',
      label: 'Age within policy range',
      detail: `${applicant.age} years old · allowed range ${POLICY.minAge}–${POLICY.maxAge}`,
      passed: applicant.age >= POLICY.minAge && applicant.age <= POLICY.maxAge,
      severity: 'required',
    },
    {
      id: 'income',
      label: 'Income verified',
      detail: incomeVerified
        ? 'Supporting income document attached'
        : 'No proof of income provided',
      passed: incomeVerified,
      severity: 'required',
    },
    {
      id: 'ratio',
      label: 'Debt-to-income within limit',
      detail: `${formatPercent(debtRatio)} of monthly income · limit ${POLICY.maxDebtRatio * 100}%`,
      passed: monthlyIncome > 0 && debtRatio <= POLICY.maxDebtRatio,
      severity: 'required',
    },
    {
      id: 'missed',
      label: 'Repayment history',
      detail: `${missedPayments} missed payment${missedPayments === 1 ? '' : 's'} · limit ${POLICY.maxMissedPayments}`,
      passed: missedPayments <= POLICY.maxMissedPayments,
      severity: 'required',
    },
    {
      id: 'cdi',
      label: 'Stable employment',
      detail: applicant.hasCDI ? 'Permanent contract (CDI)' : 'No permanent contract',
      passed: applicant.hasCDI,
      severity: 'advisory',
    },
    {
      id: 'savings',
      label: 'Savings buffer',
      detail: `${formatCurrency(savings)} saved · one installment is ${formatCurrency(monthlyPayment)}`,
      passed: monthlyPayment > 0 && savings >= monthlyPayment,
      severity: 'advisory',
    },
    {
      id: 'lti',
      label: 'Loan-to-income ratio',
      detail: `${
        Number.isFinite(loanToIncome) ? `${loanToIncome.toFixed(1)}×` : '—'
      } monthly income · guide ≤ ${POLICY.maxLoanToIncome}×`,
      passed: loanToIncome <= POLICY.maxLoanToIncome,
      severity: 'advisory',
    },
  ];

  const requiredFailures = checks.filter((check) => check.severity === 'required' && !check.passed).length;
  const advisoryFailures = checks.filter((check) => check.severity === 'advisory' && !check.passed).length;

  const score = Math.max(0, Math.round(100 - requiredFailures * 28 - advisoryFailures * 7));
  const recommendation: Recommendation =
    requiredFailures > 0 ? 'high-risk' : advisoryFailures > 0 ? 'review' : 'strong';

  return {
    monthlyPayment,
    totalRepayment,
    totalInterest,
    debtRatio,
    residualIncome,
    checks,
    score,
    recommendation,
  };
```

### `src/pages/ClientPage.tsx` — lines 451–548

Finances step and mandatory upload.

```tsx
                {step === 2 && (
                  <div className="step-body">
                    <h2>Financial position</h2>
                    <p className="step-sub">
                      Monthly figures, before the new loan installment is added.
                    </p>

                    <div className="field-grid">
                      <Field
                        label="Monthly net income"
                        htmlFor="monthlyIncome"
                        error={errors.monthlyIncome}
                      >
                        <MoneyInput
                          id="monthlyIncome"
                          placeholder="0"
                          min={0}
                          step={50}
                          value={form.monthlyIncome}
                          invalid={Boolean(errors.monthlyIncome)}
                          onChange={(event) => update('monthlyIncome', event.target.value)}
                        />
                      </Field>

                      <Field
                        label="Existing monthly debt"
                        htmlFor="totalDebt"
                        error={errors.totalDebt}
                        hint="Loans, credit cards, rent commitments."
                      >
                        <MoneyInput
                          id="totalDebt"
                          placeholder="0"
                          min={0}
                          step={10}
                          value={form.totalDebt}
                          invalid={Boolean(errors.totalDebt)}
                          onChange={(event) => update('totalDebt', event.target.value)}
                        />
                      </Field>

                      <Field label="Savings" htmlFor="savings" error={errors.savings}>
                        <MoneyInput
                          id="savings"
                          placeholder="0"
                          min={0}
                          step={100}
                          value={form.savings}
                          invalid={Boolean(errors.savings)}
                          onChange={(event) => update('savings', event.target.value)}
                        />
                      </Field>

                      <Field
                        label="Missed payments"
                        htmlFor="missedPayments"
                        error={errors.missedPayments}
                        hint="In the last 12 months."
                      >
                        <TextInput
                          id="missedPayments"
                          type="number"
                          min={0}
                          step={1}
                          value={form.missedPayments}
                          invalid={Boolean(errors.missedPayments)}
                          onChange={(event) => update('missedPayments', event.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="upload-section">
                      <div className="upload-head">
                        <div>
                          <h3>Proof of income</h3>
                          <p>Attach one document that confirms your declared monthly income.</p>
                        </div>
                        <span className="required-pill">Required</span>
                      </div>

                      <DocumentUpload
                        id="incomeDocument"
                        value={form.incomeDocument}
                        onChange={(document) => update('incomeDocument', document)}
                        invalid={Boolean(errors.incomeDocument)}
                        hasCDI={form.hasCDI}
                      />
                    </div>

                    <div className="inline-note">
                      <Info size={16} />
                      <span>
                        Your debt-to-income ratio is calculated with the estimated installment of
                        this new loan. A ratio under {POLICY.maxDebtRatio * 100}% is required by policy.
                      </span>
                    </div>
                  </div>
                )}
```

### `src/pages/ClientPage.tsx` — lines 550–631

Loan request step and review box.

```tsx
                {step === 3 && (
                  <div className="step-body">
                    <h2>Loan request</h2>
                    <p className="step-sub">Set the amount, term and purpose of the financing.</p>

                    <div className="field-grid">
                      <Field label="Requested amount" htmlFor="loanAmount" error={errors.loanAmount}>
                        <MoneyInput
                          id="loanAmount"
                          placeholder="0"
                          min={POLICY.minLoanAmount}
                          max={POLICY.maxLoanAmount}
                          step={500}
                          value={form.loanAmount}
                          invalid={Boolean(errors.loanAmount)}
                          onChange={(event) => update('loanAmount', event.target.value)}
                        />
                      </Field>

                      <Field label="Term" htmlFor="loanDuration" error={errors.loanDuration}>
                        <SelectInput
                          id="loanDuration"
                          value={form.loanDuration}
                          invalid={Boolean(errors.loanDuration)}
                          onChange={(event) => update('loanDuration', event.target.value)}
                        >
                          {LOAN_DURATIONS.map((months) => (
                            <option key={months} value={months}>
                              {months} months
                            </option>
                          ))}
                        </SelectInput>
                      </Field>

                      <Field label="Purpose" htmlFor="loanPurpose" error={errors.loanPurpose} className="span-2">
                        <SelectInput
                          id="loanPurpose"
                          value={form.loanPurpose}
                          invalid={Boolean(errors.loanPurpose)}
                          onChange={(event) => update('loanPurpose', event.target.value)}
                        >
                          <option value="">Select a purpose</option>
                          {LOAN_PURPOSES.map((purpose) => (
                            <option key={purpose} value={purpose}>
                              {purpose}
                            </option>
                          ))}
                        </SelectInput>
                      </Field>
                    </div>

                    <div className="review-box">
                      <h3>Review before submitting</h3>
                      <dl>
                        <div>
                          <dt>Applicant</dt>
                          <dd>{form.fullName || '—'}</dd>
                        </div>
                        <div>
                          <dt>Monthly income</dt>
                          <dd>{form.monthlyIncome ? formatCurrency(toNumber(form.monthlyIncome)) : '—'}</dd>
                        </div>
                        <div>
                          <dt>Amount</dt>
                          <dd>{form.loanAmount ? formatCurrency(toNumber(form.loanAmount)) : '—'}</dd>
                        </div>
                        <div>
                          <dt>Term</dt>
                          <dd>{form.loanDuration} months</dd>
                        </div>
                        <div>
                          <dt>Purpose</dt>
                          <dd>{form.loanPurpose || '—'}</dd>
                        </div>
                        <div>
                          <dt>Income proof</dt>
                          <dd>{form.incomeDocument ? form.incomeDocument.name : 'Not uploaded'}</dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                )}
```

### `src/pages/ClientPage.tsx` — lines 675–743

Live summary and eligibility signals.

```tsx
function SummaryCard({ form, assessment }: { form: FormState; assessment: Assessment }) {
  const amount = toNumber(form.loanAmount);
  const income = toNumber(form.monthlyIncome);
  const ready = amount > 0 && income > 0;
  const tone = ratioTone(assessment.debtRatio);

  return (
    <div className="panel summary">
      <div className="summary-head">
        <span className="summary-eyebrow">Estimated offer</span>
        <h3>Application summary</h3>

        <div className="summary-payment">
          {ready ? (
            <>
              <span>{formatCurrency(assessment.monthlyPayment)}</span>
              <small>/ month</small>
            </>
          ) : (
            <span className="summary-payment-empty">No estimate yet</span>
          )}
        </div>
        <p className="summary-sub">
          {ready
            ? `${formatCurrency(amount)} over ${form.loanDuration} months at ${(ANNUAL_INTEREST_RATE * 100).toFixed(1)}% p.a.`
            : 'Enter an amount and income to see an estimate.'}
        </p>
      </div>

      <div className="summary-body">
        <div className="summary-rows">
          <div>
            <span>Requested</span>
            <strong>{amount > 0 ? formatCurrency(amount) : '—'}</strong>
          </div>
          <div>
            <span>Total interest</span>
            <strong>{ready ? formatCurrency(assessment.totalInterest) : '—'}</strong>
          </div>
          <div>
            <span>Debt ratio</span>
            <strong className={`ratio-text ${tone}`}>
              {ready ? formatPercent(assessment.debtRatio) : '—'}
            </strong>
          </div>
          <div>
            <span>Residual income</span>
            <strong>{ready ? formatCurrency(assessment.residualIncome) : '—'}</strong>
          </div>
        </div>

        <div className="ratio">
          <div className="ratio-head">
            <span>Debt-to-income</span>
            <span>{ready ? formatPercent(assessment.debtRatio) : '—'}</span>
          </div>
          <div className="ratio-track">
            <span
              className={`ratio-fill ${ready ? tone : 'empty'}`}
              style={{ width: `${ready ? Math.min(Math.max(assessment.debtRatio, 0) * 100, 100) : 0}%` }}
            />
            <i className="ratio-limit" style={{ left: `${POLICY.maxDebtRatio * 100}%` }} />
          </div>
          <div className="ratio-legend">
            <span>0%</span>
            <span>Policy limit {POLICY.maxDebtRatio * 100}%</span>
            <span>100%</span>
          </div>
        </div>
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
