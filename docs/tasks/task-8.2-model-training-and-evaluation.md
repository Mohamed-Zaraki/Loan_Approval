# Task 8.2 — Model Training Workbench & Evaluation View

**User Story 8:** As an AI Expert, the system must allow me to securely access my dedicated workspace using my login credentials so that I can manage datasets and machine learning models. The workspace should provide access to dataset analysis, preprocessing, model training, and evaluation functionalities.

**Branch:** `Task-8.2-Model-training-workbench-and-evaluation-view`

## What was implemented (Frontend only)

- **Model Training Workbench (`src/components/ModelTrainingView.tsx`):**
  - Allows selecting a preprocessed dataset, algorithm family (`XGBoost`, `LightGBM`, `Logistic Regression`), decision threshold, learning rate, and max depth, and launching a training run persisted in `localStorage`.
  - Displays the training runs & model registry table with accuracy, F1, ROC-AUC, and lifecycle status (`production`, `candidate`, `completed`).
- **Evaluation View (`src/components/EvaluationView.tsx`):**
  - Connected to `/expert/evaluation` using `MetricCard`, `ConfusionMatrix`, and `computeEvaluation`.
  - Allows filtering by trained AI model and interactively adjusting the decision threshold slider (`30%`–`75%`) to inspect precision/recall/F1/accuracy trade-offs.
- **Workspace Wiring & Styles (`src/pages/ExpertWorkspace.tsx`, `src/styles.css`):**
  - Wired `ModelTrainingView` and `EvaluationView` into `ExpertWorkspace.tsx` and added styles for metric cards, threshold controls, and the confusion matrix.
