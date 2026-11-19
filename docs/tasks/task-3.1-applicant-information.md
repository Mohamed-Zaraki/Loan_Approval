# Task 3.1 — Applicant step with CNIB, age, occupation, family and employment inputs

**User story:** Enter Applicant and Loan Information
**Branch:** `Task-3.1-Implement-the-applicant-step-with-CNIB-age-occupation-family-and-employment-inputs`

## Description

Identity step of the form with the 18-digit CNIB, age bounds, occupation, children, marital status and CDI switch.

## Implementation files

- `src/pages/ClientPage.tsx`
- `src/components/Fields.tsx`
- `src/config.ts`

## Acceptance criteria

- The applicant cannot leave step 1 with a missing name/occupation, an invalid CNIB or an out-of-range age, and valid values are carried into the submission payload.

## Code

### `src/pages/ClientPage.tsx` — lines 108–129

Step 1 validation.

```tsx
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
```

### `src/pages/ClientPage.tsx` — lines 351–448

Applicant step markup and switches.

```tsx
                {step === 1 && (
                  <div className="step-body">
                    <h2>Applicant details</h2>
                    <p className="step-sub">Tell us who is applying for this loan.</p>

                    <div className="field-grid">
                      <Field
                        label="Full name"
                        htmlFor="fullName"
                        error={errors.fullName}
                        className="span-2"
                      >
                        <TextInput
                          id="fullName"
                          autoComplete="name"
                          placeholder="e.g. Sarah Mitchell"
                          value={form.fullName}
                          invalid={Boolean(errors.fullName)}
                          onChange={(event) => update('fullName', event.target.value)}
                        />
                      </Field>

                      <Field
                        label="National ID number (CNIB)"
                        htmlFor="idCardNumber"
                        error={errors.idCardNumber}
                        hint={`${ID_NUMBER_DIGITS} digits, as printed on the biometric ID card.`}
                      >
                        <TextInput
                          id="idCardNumber"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="e.g. 109 876 543 210 987 654"
                          maxLength={ID_NUMBER_DIGITS + 5}
                          value={formatIdNumber(form.idCardNumber)}
                          invalid={Boolean(errors.idCardNumber)}
                          onChange={(event) =>
                            update(
                              'idCardNumber',
                              event.target.value.replace(/\D/g, '').slice(0, ID_NUMBER_DIGITS),
                            )
                          }
                        />
                      </Field>

                      <Field label="Age" htmlFor="age" error={errors.age}>
                        <TextInput
                          id="age"
                          type="number"
                          min={POLICY.minAge}
                          max={POLICY.maxValidationAge}
                          placeholder="e.g. 34"
                          value={form.age}
                          invalid={Boolean(errors.age)}
                          onChange={(event) => update('age', event.target.value)}
                        />
                      </Field>

                      <Field label="Occupation" htmlFor="job" error={errors.job}>
                        <TextInput
                          id="job"
                          placeholder="e.g. Product designer"
                          value={form.job}
                          invalid={Boolean(errors.job)}
                          onChange={(event) => update('job', event.target.value)}
                        />
                      </Field>

                      <Field label="Children" htmlFor="numberOfChildren" error={errors.numberOfChildren}>
                        <TextInput
                          id="numberOfChildren"
                          type="number"
                          min={0}
                          step={1}
                          value={form.numberOfChildren}
                          invalid={Boolean(errors.numberOfChildren)}
                          onChange={(event) => update('numberOfChildren', event.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="switch-row">
                      <Switch
                        id="hasCDI"
                        checked={form.hasCDI}
                        onChange={(checked) => update('hasCDI', checked)}
                        label="Permanent contract (CDI)"
                        description="The applicant holds an open-ended employment contract."
                      />
                      <Switch
                        id="isMarried"
                        checked={form.isMarried}
                        onChange={(checked) => update('isMarried', checked)}
                        label="Married"
                        description="Household status may affect affordability."
                      />
                    </div>
                  </div>
```

### `src/components/Fields.tsx` — lines 15–32

Field wrapper with label/hint/error.

```tsx
export function Field({ label, htmlFor, hint, error, className = '', children }: FieldProps) {
  return (
    <div className={`field ${className}`}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="field-error" id={`${htmlFor}-error`}>
          <AlertTriangle size={13} />
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint">{hint}</span>
      ) : null}
    </div>
  );
}
```

### `src/components/Fields.tsx` — lines 38–46

Text input with invalid state.

```tsx
export function TextInput({ invalid = false, className = '', ...props }: TextInputProps) {
  return (
    <input
      {...props}
      className={`input ${invalid ? 'invalid' : ''} ${className}`}
      aria-invalid={invalid || undefined}
    />
  );
}
```

### `src/components/Fields.tsx` — lines 99–119

Accessible switch control.

```tsx
export function Switch({ id, checked, onChange, label, description }: SwitchProps) {
  return (
    <div className="switch-card">
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        className="switch"
        onClick={() => onChange(!checked)}
      >
        <span className="sr-only">{label}</span>
      </button>
      <div className="switch-text">
        <strong id={`${id}-label`}>{label}</strong>
        <span>{description}</span>
      </div>
    </div>
  );
}
```

### `src/config.ts` — lines 10–14

CNIB length constant.

```ts
/**
 * Algeria's biometric national identity card (CNIB) carries an 18-digit
 * number. Spaces are stripped before validation.
 */
export const ID_NUMBER_DIGITS = 18;
```

### `src/config.ts` — lines 26–37

Age limits.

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
```

---

Full cross-task code reference: `docs/FRONTEND_USER_STORIES_CODE.md`. Task board: `docs/FRONTEND_USER_STORIES_TASKS.md`.
