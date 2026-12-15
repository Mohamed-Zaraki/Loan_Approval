# Domain AI Expert — user stories and implementation tasks

Feature: **Domain AI Expert Workspace**

A protected area inside the LoanFlow frontend, served at `/expert`, where a domain expert
signs in and validates the model that scores loan applications. It shares the existing React
19 + TypeScript + Vite stack and the current design system.

> **Status:** specification only. No `/expert` code exists in the repository yet; the file paths
> below are the planned structure for this module. Backend and model-serving endpoints are
> consumed through the existing typed API boundary (`src/api`).

| # | User story | Tasks |
| --- | --- | --- |
| 5 | Secure access to the dedicated workspace | 5.1 Sign-in & protected access · 5.2 Predictions, evaluation & validation |

---

## User story 5 — Secure access to the dedicated workspace

> As a Domain AI Expert, I want to securely access my dedicated workspace using my login
> credentials, so that I can review, interpret and validate AI model results.

The workspace must give the expert access to **model predictions** and **evaluation
information**, and nothing else: no client data entry, no manager decision rights.

### Acceptance criteria

**Access**

1. **AC1 — No anonymous access.** Opening `/expert` without a valid session shows the sign-in
   page. Workspace content is never rendered or fetched before the session is confirmed.
2. **AC2 — Credentials are validated.** A correct email and password open the workspace. A wrong
   email or password keeps the expert on the sign-in page with one clear error and no hint about
   which field was wrong.
3. **AC3 — Session survives a refresh.** Reloading the page keeps the expert signed in. Signing
   out clears the session and returns to the sign-in page.
4. **AC4 — The workspace is identified.** The header shows the expert's name, the model under
   review, its version and the environment (for example `loan-risk · v1.4 · staging`).
5. **AC5 — Expired sessions are handled.** When a request returns `401`, the session is cleared
   and the expert is sent back to sign-in with a short "session expired" message.
6. **AC6 — Only the expert role passes.** A signed-in client or manager account that reaches
   `/expert` is refused and redirected, not shown the workspace.
7. **AC7 — Both evidence areas are reachable.** The expert can open the **Predictions** area and
   the **Evaluation** area from the workspace navigation, at desktop and mobile widths.

**Evidence and validation**

8. **AC8 — Predictions are reviewable.** The prediction list can be searched, filtered and
   sorted, and any row opens a detail panel with the scored input, the prediction, the per-class
   scores and the decision threshold.
9. **AC9 — Evaluation information is shown.** The evaluation area states the metrics, the
   confusion matrix, the dataset context and the evaluation date for the selected model version.
10. **AC10 — The review is recorded.** For a prediction, the expert can record agree/disagree,
    an interpretation note and a validation status; the list reflects the new status without a
    reload, and a failed save keeps the entered values.

### Story-level definition of done

A domain expert can sign in, see which model version they are reviewing, open both the
predictions and the evaluation views, record a validation decision on a prediction, and sign out
— with every protected route refusing access when no valid expert session exists.

---

## Task 5.1 — Build the expert sign-in and the protected workspace access

**Branch:** `Task-5.1-Expert-sign-in-and-protected-workspace-access`

**Description:** Deliver everything that makes the workspace dedicated and reachable: the
dedicated sign-in screen, the session that survives a refresh, the route guard that refuses
anonymous or non-expert visitors, and the shell that identifies the expert and the model under
review and links the two evidence areas.

**What it does**

- Route `/expert/login` renders `ExpertLoginPage.tsx` with an email field, a password field and a
  show/hide password toggle, built from the existing `Fields.tsx` primitives.
- `validateExpertLogin()` blocks an empty or malformed email and an empty password, with inline
  messages and focus on the first invalid field.
- The submit button is disabled and shows a busy state while the request is in flight, so a double
  click cannot send two sign-in attempts.
- A rejected sign-in renders one banner: "Incorrect email or password." It never says which field
  was wrong.
- `ExpertRoute` renders a loading state while the session is checked, the workspace when the
  session is valid, and a redirect to `/expert/login` otherwise, keeping the attempted path as
  `returnTo`.
- The session is restored from the stored token on reload; sign-out clears it and returns to
  sign-in; a `401` from any workspace request clears it and redirects with a "session expired"
  message.
- The role claim is checked: a valid session without the `expert` role is refused.
- `ExpertWorkspace.tsx` renders `ExpertHeader.tsx` (expert name, model name, version, environment
  badge, sign-out) and `WorkspaceNav.tsx` with **Overview**, **Predictions** and **Evaluation**,
  the active area reflected in the URL.
- The layout is a single column on small screens and a header-plus-content grid on desktop, with
  loading, empty and error states for the content area.

**Files:** `src/pages/ExpertLoginPage.tsx`, `src/components/ExpertRoute.tsx`,
`src/pages/ExpertWorkspace.tsx`, `src/components/ExpertHeader.tsx`,
`src/components/WorkspaceNav.tsx`, `src/auth.ts`, `src/App.tsx` (route wiring),
`src/styles.css`.

**Done when:** an empty form is blocked inline, wrong credentials show the single error and keep
the expert on the page, correct credentials navigate to `/expert`, a refresh keeps the expert
signed in, opening `/expert` without a session never renders workspace content, a client or
manager session is refused, and the header names the expert and the model version.

---

## Task 5.2 — Build the predictions, evaluation and validation views

**Branch:** `Task-5.2-Predictions-evaluation-and-validation`

**Description:** Deliver the evidence the expert actually works on: the searchable list of model
predictions with a row-level detail panel, the model-level evaluation information, and the form
that records the expert's interpretation and validation decision.

**What it does**

- `PredictionsView.tsx` loads the predictions for the selected model version and renders a table:
  record reference, prediction, confidence, ground truth (when labelled), review status.
- The expert can filter by predicted class, by confidence band and by review status, search by
  record reference, and sort by confidence or date; pagination or incremental loading keeps large
  evaluation sets usable.
- Selecting a row opens `PredictionDetail.tsx`: the input fields that were scored, the predicted
  class, the per-class scores and the decision threshold in force.
- `EvaluationView.tsx` shows metric cards (accuracy, precision, recall, F1, ROC-AUC) for the
  selected model version, a confusion matrix with a per-class breakdown, and the dataset context
  (evaluation set name, size, labelling date, model version, evaluation date).
- A threshold control re-renders the metrics for the chosen decision threshold, so the
  precision/recall trade-off is visible.
- The prediction detail panel gains `ReviewForm.tsx`: **Agree / Disagree**, an interpretation
  note, and a validation status of *pending*, *validated* or *flagged for retraining*.
- The note is required when the expert disagrees or flags a prediction, with an inline message
  explaining why; saving records the expert, the timestamp and the previous status, and the list
  row updates without a reload.
- The queue can be filtered to *pending*; a save failure keeps the form values and shows an
  explicit error, so no interpretation is lost.
- Empty, loading and error states are explicit in both areas, and tables become cards below the
  breakpoint.

**Files:** `src/components/PredictionsView.tsx`, `src/components/PredictionDetail.tsx`,
`src/components/EvaluationView.tsx`, `src/components/ConfusionMatrix.tsx`,
`src/components/MetricCard.tsx`, `src/components/ReviewForm.tsx`, `src/api/index.ts`,
`src/pages/ExpertWorkspace.tsx` (area wiring), `src/styles.css`.

**Done when:** the expert can locate a specific prediction, filter the set by class and
confidence, open a row to see how the model reached its result, read the metrics and confusion
matrix for the model version, change the threshold and see the metrics update, and record a
decision with its interpretation that persists and is reflected in the list.

---

## Traceability summary

| Story | Task | Primary code (planned) |
| --- | --- | --- |
| Secure access | 5.1 | `ExpertLoginPage.tsx`, `ExpertRoute.tsx`, `ExpertWorkspace.tsx`, `ExpertHeader.tsx`, `WorkspaceNav.tsx`, `auth.ts`, `App.tsx` |
| Secure access | 5.2 | `PredictionsView.tsx`, `PredictionDetail.tsx`, `EvaluationView.tsx`, `ConfusionMatrix.tsx`, `MetricCard.tsx`, `ReviewForm.tsx`, `api/index.ts` |

## Out of scope for this story

- Training, retraining or deploying a model.
- Building or curating the evaluation dataset.
- Client-facing or manager-facing behaviour: the expert workspace never edits an application.
- Backend authorisation rules beyond consuming the session and role the API returns.

## Open questions

1. **Authentication shape.** Reuse the existing manager session endpoint with an `expert` role, or
   add a dedicated `/api/expert/login`? This decides whether `auth.ts` is extended or forked.
2. **Model selection.** Is there always exactly one model under review, or does the expert choose
   between versions from a list?
3. **Ground truth visibility.** Should the expert always see the true label, or only after they
   record their own judgement (to avoid bias)?
4. **Threshold control.** Is the decision threshold read-only evidence, or may the expert change
   it for the model?
