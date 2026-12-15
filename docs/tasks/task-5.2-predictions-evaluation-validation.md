# Task 5.2 — Predictions, evaluation and validation

**User story:** Secure access to the dedicated workspace
**Branch:** `Task-5.2-Predictions-evaluation-and-validation`

## Description

The evidence the domain expert actually works on: the searchable list of model predictions with a
row-level detail panel, the model-level evaluation information, and the form that records the
expert's interpretation and validation decision.

## Implementation files

- `src/components/PredictionsView.tsx` — prediction table, filters, search, sort, pagination.
- `src/components/PredictionDetail.tsx` — scored input, predicted class, per-class scores, threshold.
- `src/components/EvaluationView.tsx` — metric cards, dataset context, threshold control.
- `src/components/ConfusionMatrix.tsx` — matrix and per-class breakdown.
- `src/components/MetricCard.tsx` — reusable metric tile.
- `src/components/ReviewForm.tsx` — agree/disagree, interpretation note, validation status.
- `src/api/index.ts` — typed calls for predictions, evaluation and review persistence.
- `src/pages/ExpertWorkspace.tsx` — Predictions and Evaluation area wiring.
- `src/styles.css` — table/card layouts, matrix and review form styles.

## What it does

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

## Acceptance criteria

- **AC8** — The prediction list can be searched, filtered and sorted, and any row opens a detail
  panel with the scored input, the prediction, the per-class scores and the decision threshold.
- **AC9** — The evaluation area states the metrics, the confusion matrix, the dataset context and
  the evaluation date for the selected model version.
- **AC10** — For a prediction, the expert can record agree/disagree, an interpretation note and a
  validation status; the list reflects the new status without a reload, and a failed save keeps
  the entered values.
- Empty, loading and error states are explicit in both areas, and both remain usable at phone
  width.

## Definition of done

The expert can locate a specific prediction, filter the set by class and confidence, open a row to
see how the model reached its result, read the metrics and confusion matrix for the model version,
change the threshold and see the metrics update, and record a decision with its interpretation
that persists and is reflected in the list.

## Notes

- Depends on the route guard and workspace shell delivered by
  [Task 5.1](task-5.1-expert-sign-in-and-workspace-access.md).
- Ground-truth visibility and whether the threshold is editable are still open (see
  [EXPERT_USER_STORIES_TASKS.md](../EXPERT_USER_STORIES_TASKS.md)).
