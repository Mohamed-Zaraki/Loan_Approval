# LoanFlow API contract (expert workspace)

This document describes the FastAPI endpoints consumed by the React
`/expert` workspace, their request/response shapes and the frontend mappings.
All JSON endpoints expect and return `application/json` unless noted. Errors use
FastAPI's `{"detail": "..."}` shape; the frontend `apiRequest` helper
(`src/api/client.ts`) surfaces `detail` as `ApiError.message`.

## Authentication and roles

Staff and expert sessions share the HTTP-only `loanflow_manager_session` cookie
(path `/api`, JWT signed with `AUTH_SECRET_KEY`). `require_role` enforces the
account role from the database on every protected endpoint.

| Role | Workspace access |
|---|---|
| `DOMAIN_EXPERT` | Expert door `domain`; rules editor; datasets, training, predictions, reviews |
| `AI_EXPERT` | Expert door `ai`; datasets, training, predictions, reviews (rules denied) |
| `DOMAIN_AI_EXPERT` | Expert door `hybrid`; rules editor; datasets, training, predictions, reviews |
| `ADMIN` | Manager sign-in; full API access; refused on the expert login door |

### `POST /api/expert/auth/login`

Request:

```json
{ "email": "expert@example.com", "password": "secret", "track": "domain" }
```

`track` is `domain | ai | hybrid` and must match the account role:

| Track | Required role |
|---|---|
| `domain` | `DOMAIN_EXPERT` |
| `ai` | `AI_EXPERT` |
| `hybrid` | `DOMAIN_AI_EXPERT` |

Success `200` sets the session cookie and returns an `ExpertSession`:

```json
{
  "email": "expert@example.com",
  "name": "Expert Name",
  "role": "expert",
  "track": "domain",
  "model": {
    "name": "loan-risk",
    "version": "v1.4",
    "environment": "staging"
  }
}
```

`model` is populated from `EXPERT_MODEL_NAME`, `EXPERT_MODEL_VERSION` and
`EXPERT_MODEL_ENVIRONMENT` (defaults `loan-risk`, `v1.4`, `staging`). It is
display metadata only.

Errors:

- `401` — unknown email or wrong password (invalid stored hash also yields 401).
- `403` — deactivated account; `ADMIN` account on the expert door; track does
  not match the account role.

### `GET /api/expert/auth/me`

Returns the same `ExpertSession` for a signed-in expert. `ADMIN` and missing or
expired sessions return `401`/`403`.

### `POST /api/expert/auth/logout`

Clears the session cookie and returns `204` with no body.

The frontend keeps a `sessionStorage` marker (`loanflow.expert.active`) to
distinguish a first visit (restore returns `null`) from an expired session
(marker present, backend 401/403 clears the marker and shows the expiry notice).
The URL `?track=` query is normalized to the session's database role; a signed-in
expert cannot be rebound to another door.

## Eligibility rules

Rules editor roles: `DOMAIN_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`. The database
enums `REQUIRED` / `ADVISORY` and `<=, >=, <, >, =, !=` are kept in the API;
the frontend adapter (`src/api/rulesApi.ts`) maps them to lowercase `required` /
`advisory` and `lte` / `gte` and preserves the extra compatibility fields below.

Each rule in `serialize_rule` contains the stored fields plus compatibility
fields consumed by the workspace:

```json
{
  "ruleId": 1,
  "code": "MIN_AGE",
  "name": "Minimum applicant age",
  "description": "Applicants younger than 18 are not eligible.",
  "field": "age",
  "fieldLabel": "Applicant age",
  "operator": ">=",
  "value": 18.0,
  "unit": "years",
  "severity": "REQUIRED",
  "isActive": true,
  "isSystem": true,
  "createdAt": "2026-01-01T00:00:00",
  "updatedAt": "2026-01-01T00:00:00",
  "updatedBy": "Domain Policy Baseline",
  "auditNote": "Statutory minimum age requirement.",
  "id": "rule-1",
  "category": "applicant-profile",
  "metricLabel": "Min age",
  "active": true,
  "defaultValue": 18.0,
  "minValue": 18.0,
  "maxValue": 100.0,
  "step": 1
}
```

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/rules` | `{"items": Rule[], "activeCount": n, "total": n}`, system rules first |
| `GET` | `/api/rules/fields` | Accepted rule field metadata (label, kind, unit, bounds, operators) |
| `GET` | `/api/rules/{rule_id}` | `{"rule": Rule}`; `404` if missing |
| `POST` | `/api/rules` | Creates an inactive custom rule (`201`, `{"rule": Rule}`), audits `CREATE` |
| `PUT` | `/api/rules/{rule_id}` | Partial update of `name`, `description`, `field`, `operator`, `value`, `unit`, `severity`, `auditNote`; optional `expectedUpdatedAt` optimistic check (`409` on mismatch); audits one `UPDATE` row per changed attribute |
| `PATCH` | `/api/rules/{rule_id}/status` | `{"isActive": bool, "note"?: string}`; audits `STATUS`; returns `{"rule", "changed"}` |
| `GET` | `/api/rules/{rule_id}/history?limit=20` | `{"items": AuditEntry[]}` newest first |
| `POST` | `/api/rules/reset` | Restores the eight migration-002 baseline rules (values, severity, active, system flag, audit notes), deactivates custom rules, audits the changes, returns `{"items", "activeCount", "total", "reset": true}` |

`PUT` notes:

- Read-only / protected attributes (`ruleId`, `code`, `isSystem`, timestamps,
  `updatedBy`, etc.) return `400`.
- A no-op update (submitted values match stored values) returns `400`; the
  frontend adapter reads the current rule first and only sends changed fields.
- `auditNote` is stored in `eligibility_rules.audit_note` (`""` stored as
  `NULL`). The serialized `updatedBy` is the manager name, or
  `Domain Policy Baseline` for system rows, `System` for custom rows.

## Datasets

Roles: `DOMAIN_EXPERT`, `AI_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/datasets` | `{"items": Dataset[]}` newest first |
| `POST` | `/api/datasets` | Multipart upload: `file` (`.csv`, required) and optional `name`; returns `201 {"dataset": Dataset}` |
| `DELETE` | `/api/datasets/{dataset_id}` | Deletes the row and stored file; `204` |
| `GET` | `/api/datasets/{dataset_id}` | `{"dataset": Inspection}` — shape, columns, preview rows, missing counts, duplicates, numeric summary (cached after first parse) |
| `GET` | `/api/datasets/{dataset_id}/eda` | `{"dataset": Eda}` — numeric summary, categorical value counts, correlation matrix, target distribution |

`Dataset` fields: `datasetId`, `name`, `originalFilename`, `sizeBytes`,
`rowCount`, `columnCount`, `delimiter`, `encoding`, `targetColumn`, `status`,
`errorMessage`, `uploadedBy`, `createdAt`, `updatedAt`.

Upload validation: `.csv` extension, accepted CSV MIME types, `DATASET_MAX_BYTES`
limit (`413`), non-empty, decodable text, parseable rows and a recognised target
column. Stored files are UUID-named under `DATASET_UPLOAD_DIR` (gitignored) and
never served directly.

Frontend mapping (`src/api/aiWorkbenchApi.ts`): dataset IDs are
`dataset-{datasetId}`; after upload, inspect and EDA are fetched together to
build the workspace `DatasetInfo`. Preprocessing runs are validated against
`/datasets/{id}/eda` and the pipeline choices are kept in browser memory for
the session (no server-side preprocessing job exists).

## Models and training

Roles: `DOMAIN_EXPERT`, `AI_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/models` | `{"items": Model[]}`; query filters `algorithm`, `status`, `datasetId`, `limit` (1–200, default 50) |
| `GET` | `/api/models/{model_id}` | `{"model": Model}` |
| `GET` | `/api/models/algorithms` | Supported algorithms with labels and availability (`CNN_1D` needs optional PyTorch) |
| `POST` | `/api/models/train` | `201 {"models": Model[]}` — trains one or more algorithms on a dataset |

Training request body:

```json
{
  "datasetId": 1,
  "algorithms": ["RANDOM_FOREST"],
  "name": "Optional model name",
  "target": "approved",
  "testSize": 0.2,
  "seed": 42
}
```

Algorithm enum: `LOGISTIC_REGRESSION`, `RANDOM_FOREST`, `CNN_1D`. Each requested
algorithm gets its own `models` row with status `TRAINING`, then `TRAINED` (or
`FAILED` with `errorMessage` and `config.errorMessage`); the response includes a
row per algorithm.

Model fields: `modelId`, `name`, `algorithm`, `algorithmLabel`, `datasetId`,
`datasetName`, `targetColumn`, `status`, `metrics`, `config`, `explainability`,
`epochHistory`, `artifact`, `errorMessage`, `trainedAt`, `createdBy`,
`createdAt`, `updatedAt`.

Frontend mapping:

- Registry model IDs are `model-{modelId}`; training run IDs are `RUN-{modelId:04d}`.
- Training algorithms map `XGBoost` / `LightGBM` → `RANDOM_FOREST`, and
  `Logistic Regression` → `LOGISTIC_REGRESSION`.
- Model statuses map `APPROVED` → `production`, `TRAINED` → `candidate`, other
  statuses → `completed`.
- `GET /api/models` filters to statuses `TRAINED` and `APPROVED` for the
  `TRAINED_MODELS` display registry.

## Predictions and expert reviews

### `POST /api/predictions`

Roles: `DOMAIN_EXPERT`, `AI_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`.

Request: `{"applicationId": 1, "modelId": 1}`.

The endpoint loads a `TRAINED`/`APPROVED` `LOGISTIC_REGRESSION` or
`RANDOM_FOREST` model artifact and scores the application using the feature list
recorded in `models.config.features`. Input features are derived from the
application, applicant and rules-engine context (`age`, income, debt ratio,
loan terms, `loan_to_income`, `savings_ratio`, `monthly_payment`,
`employment_type`, `job`, `loan_purpose`, `application_ref`, etc.).

Success `201`:

```json
{
  "prediction": {
    "id": "PRED-000001",
    "applicationRef": "LA-2026-0001",
    "scoredAt": "2026-01-01T12:00:00",
    "modelId": "model-1",
    "modelName": "Dataset - Random forest (2026-01-01 12:00)",
    "modelVersion": "v1",
    "modelFamily": "Random forest",
    "predictedClass": "approved",
    "scores": { "approved": 0.8123, "denied": 0.1877 },
    "confidence": 0.8123,
    "confidenceBand": "high",
    "threshold": 0.5,
    "groundTruth": "approved",
    "input": {
      "applicantName": "Ada Lovelace",
      "age": 34,
      "job": "Engineer",
      "employment": "Permanent contract",
      "monthlyIncome": 3200.0,
      "existingMonthlyDebt": 450.0,
      "loanAmount": 12000.0,
      "durationMonths": 36,
      "estimatedMonthlyPayment": 367.45,
      "debtRatio": 0.2555,
      "missedPayments": 0,
      "purpose": "Home improvement"
    },
    "review": null
  }
}
```

The result is inserted into `predictions` as evidence only; `loan_decisions` is
never modified. `groundTruth` comes from the application's existing
`loan_decisions.status` (`APPROVED` → `approved`, `REJECTED` → `denied`,
otherwise `null`).

Errors:

- `404` — model or application not found.
- `409` — model is not in a trainable/scorable status (`TRAINED`/`APPROVED`).
- `400` — `CNN_1D` (preprocessing pipeline is not persisted), missing/unsupported
  algorithm, missing feature list, feature not derivable from the application,
  or scikit-learn scoring error.
- `410` — model artifact file is missing.

### `GET /api/expert/models/{model_ref}/predictions`

Roles: `DOMAIN_EXPERT`, `AI_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`.

`model_ref` is `all`, `model-{id}`, or `{id}`. Returns
`{"items": Prediction[]}` ordered newest first (empty list when there are no
predictions). Unknown or malformed model references return `404`.

### `PUT /api/expert/predictions/{prediction_id}/review`

Roles: `DOMAIN_EXPERT`, `AI_EXPERT`, `DOMAIN_AI_EXPERT`, `ADMIN`.

`prediction_id` is `PRED-000001` or the numeric id. Request:

```json
{
  "decision": "agree",
  "domainMeaningfulness": "meaningful",
  "status": "validated",
  "note": "Inputs look consistent with policy."
}
```

- `decision`: `agree | disagree`
- `domainMeaningfulness`: `meaningful | needs-context | not-meaningful` (optional/nullable)
- `status`: `pending | validated | flagged`
- `note`: string, trimmed; required (`422` with
  `"Add an interpretation note when you disagree or flag a prediction for retraining."`)
  when `decision == "disagree"` or `status == "flagged"`.

Success returns `{"prediction": Prediction}` where `review` is populated:

```json
{
  "decision": "agree",
  "domainMeaningfulness": "meaningful",
  "note": "Inputs look consistent with policy.",
  "status": "validated",
  "reviewedBy": "Expert Name",
  "reviewedAt": "2026-01-01T12:05:00",
  "previousStatus": "pending"
}
```

`previousStatus` preserves the status before this review was saved. The review
is stored on the prediction row; `loan_decisions` is untouched. The frontend
`simulateFailure` toggle throws the offline error locally before any request.

## Not mounted yet

`remarks`, `comparison`, `comparison_table` and `configuration` routers exist
in the repository but are not mounted in `backend/main.py`; the frontend does
not call them.
