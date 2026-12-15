# Task 9.2 — Loan Eligibility Rules Management Interface

**User Story 9:** As a Domain Expert, the system must allow me to securely access my dedicated workspace using my login credentials so that I can manage loan eligibility rules. The system should verify my identity and prevent unauthorized users from accessing the rules management interface.

**Branch:** `Task-9.2-Loan-eligibility-rules-management-interface`

## What was implemented (Frontend only)

- **Loan Eligibility Rules API (`src/api/rulesApi.ts`):**
  - Added `rulesApi` (`listRules`, `updateRule`, `resetRules`) seeded from `POLICY` in `src/config.ts` and persisted in `localStorage`.
  - Every API method enforces `canManageLoanRules(session)` and throws `403` for unauthorized sessions.
- **Rules Management Interface (`src/components/LoanRulesView.tsx`, `src/pages/ExpertWorkspace.tsx`, `src/styles.css`):**
  - Wired `LoanRulesView` into `/expert/rules` for verified `domain` and `hybrid` sessions.
  - Supports searching, filtering by severity (`Required` / `Advisory`), inline editing of thresholds, severity, active status, and audit notes with validation, plus baseline reset.
