# Task 2.1 — Submit flow: step validation, reference generation and persistence

**User story:** Submit Loan Application
**Branch:** `Task-2.1-Implement-the-submit-flow-step-validation-reference-generation-and-persistence`

## Description

Validates all three steps, builds the API payload, creates the application with a unique reference and stores it for the manager queue.

## Implementation files

- `src/pages/ClientPage.tsx`
- `src/api/demoApi.ts`
- `src/utils/storage.ts`
- `src/api/index.ts`

## Acceptance criteria

- A valid form produces exactly one persisted application with a unique reference, and an invalid form is blocked with field-level messages.

## Code

### `src/pages/ClientPage.tsx` — lines 82–103

Form state to API payload.

```tsx
function formToInput(form: FormState): LoanApplicationInput {
  return {
    applicant: {
      fullName: form.fullName.trim(),
      idCardNumber: form.idCardNumber.trim(),
      age: toNumber(form.age),
      job: form.job.trim(),
      hasCDI: form.hasCDI,
      isMarried: form.isMarried,
      numberOfChildren: toNumber(form.numberOfChildren),
    },
    monthlyIncome: toNumber(form.monthlyIncome),
    totalDebt: toNumber(form.totalDebt),
    savings: toNumber(form.savings),
    incomeVerified: form.incomeDocument !== null,
    incomeDocument: form.incomeDocument,
    loanAmount: toNumber(form.loanAmount),
    loanDuration: toNumber(form.loanDuration),
    loanPurpose: form.loanPurpose,
    missedPayments: toNumber(form.missedPayments),
  };
}
```

### `src/pages/ClientPage.tsx` — lines 105–162

Per-step validation rules.

```tsx
function validateStep(step: number, form: FormState): FormErrors {
  const errors: FormErrors = {};

  if (step === 1) {
    if (form.fullName.trim().length < 3) errors.fullName = 'Enter the applicant’s full name.';

    const idDigits = form.idCardNumber.replace(/\D/g, '');
    if (idDigits.length !== ID_NUMBER_DIGITS) {
      errors.idCardNumber = `Enter the ${ID_NUMBER_DIGITS}-digit number from the biometric ID card (CNIB).`;
    } else if (/^0+$/.test(idDigits)) {
      errors.idCardNumber = 'Enter the number printed on the ID card.';
    }

    const age = toNumber(form.age);
    if (!form.age || age < POLICY.minAge || age > POLICY.maxValidationAge) {
      errors.age = `Age must be between ${POLICY.minAge} and ${POLICY.maxValidationAge}.`;
    }

    if (!form.job.trim()) errors.job = 'Enter the applicant’s occupation.';

    const children = toNumber(form.numberOfChildren);
    if (!Number.isInteger(children) || children < 0 || children > 20) {
      errors.numberOfChildren = 'Enter 0 or more children.';
    }
  }

  if (step === 2) {
    if (toNumber(form.monthlyIncome) <= 0) errors.monthlyIncome = 'Enter a monthly income above zero.';
    if (!form.totalDebt || toNumber(form.totalDebt) < 0) errors.totalDebt = 'Enter existing monthly debt (0 if none).';
    if (!form.savings || toNumber(form.savings) < 0) errors.savings = 'Enter savings (0 if none).';
    if (!form.incomeDocument) {
      errors.incomeDocument = 'Upload a proof of income document.';
    }
  }

  if (step === 3) {
    const amount = toNumber(form.loanAmount);
    if (amount < POLICY.minLoanAmount) {
      errors.loanAmount = `Minimum request is ${formatCurrency(POLICY.minLoanAmount)}.`;
    } else if (amount > POLICY.maxLoanAmount) {
      errors.loanAmount = `Maximum request is ${formatCurrency(POLICY.maxLoanAmount)}.`;
    }

    const duration = toNumber(form.loanDuration);
    if (duration < POLICY.minDuration || duration > POLICY.maxDuration) {
      errors.loanDuration = 'Choose a valid loan term.';
    }

    if (!form.loanPurpose) errors.loanPurpose = 'Choose a loan purpose.';

    const missed = toNumber(form.missedPayments);
    if (!Number.isInteger(missed) || missed < 0 || missed > 50) {
      errors.missedPayments = 'Enter a number between 0 and 50.';
    }
  }

  return errors;
}
```

### `src/pages/ClientPage.tsx` — lines 233–267

Submit handler and duplicate guard.

```tsx
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const stepOneErrors = validateStep(1, form);
    const stepTwoErrors = validateStep(2, form);
    const stepThreeErrors = validateStep(3, form);

    if (
      Object.keys(stepOneErrors).length > 0 ||
      Object.keys(stepTwoErrors).length > 0 ||
      Object.keys(stepThreeErrors).length > 0
    ) {
      setErrors({ ...stepOneErrors, ...stepTwoErrors, ...stepThreeErrors });
      setStep(
        Object.keys(stepOneErrors).length > 0 ? 1 : Object.keys(stepTwoErrors).length > 0 ? 2 : 3,
      );
      show('Some details are missing or invalid.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createApplication(formToInput(form));
      rememberApplication(created.applicationId);
      setSubmitted(created);
      setMine((current) => [created, ...current]);
      show('Application submitted successfully.', 'success');
      scrollToTop();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not submit the application.', 'error');
    } finally {
      setSubmitting(false);
    }
  }
```

### `src/api/demoApi.ts` — lines 385–394

Reference generation.

```ts
function nextReference(applications: LoanApplication[]): string {
  const year = new Date().getFullYear();
  const prefix = `LA-${year}-`;
  const highest = applications.reduce((max, application) => {
    if (!application.applicationId.startsWith(prefix)) return max;
    const value = Number(application.applicationId.slice(prefix.length));
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}
```

### `src/api/demoApi.ts` — lines 409–422

Application creation and persistence.

```ts
  async createApplication(input: LoanApplicationInput): Promise<LoanApplication> {
    await simulateLatency();
    const applications = readStore();
    const application: LoanApplication = {
      ...input,
      applicant: { ...input.applicant, applicantId: uid('APL') },
      applicationId: nextReference(applications),
      status: 'pending',
      createdAt: new Date().toISOString(),
      decision: null,
    };
    writeStore([application, ...applications]);
    return application;
  },
```

### `src/utils/storage.ts` — lines 15–23

Client tracking reference.

```ts
export function rememberApplication(applicationId: string): void {
  try {
    const ids = getRememberedApplicationIds().filter((id) => id !== applicationId);
    ids.unshift(applicationId);
    window.localStorage.setItem(MY_APPLICATIONS_KEY, JSON.stringify(ids.slice(0, 25)));
  } catch {
    // Storage can be unavailable in private mode; tracking is non-critical.
  }
}
```

### `src/api/index.ts` — lines 17–19

Demo or HTTP API selection.

```ts
export const isDemo = !import.meta.env.VITE_API_URL;

export const api: LoanApi = isDemo ? demoApi : httpApi;
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
