"""Preprocessing and supervised training for the AI workspace.

Both models of a training request are fitted on the exact same encoded
matrices and the same stratified split, so their metrics are comparable.
"""

import os
import re
import uuid
from importlib.util import find_spec
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from dataset_io import load_frame

DEFAULT_SEED = 42
DEFAULT_TEST_SIZE = 0.2
DEFAULT_MAX_ROWS = 20000
MIN_ROWS = 10

ALGORITHMS = {
    "LOGISTIC_REGRESSION": "Logistic regression",
    "RANDOM_FOREST": "Random forest",
    "CNN_1D": "1D Convolutional Neural Network",
}

# Tokens that identify the approved and rejected side of a binary label.
POSITIVE_TOKENS = {
    "1",
    "1.0",
    "true",
    "yes",
    "y",
    "approved",
    "approve",
    "accepted",
    "accept",
    "good",
    "paid",
    "fully paid",
    "ok",
}
NEGATIVE_TOKENS = {
    "0",
    "0.0",
    "false",
    "no",
    "n",
    "rejected",
    "reject",
    "declined",
    "decline",
    "bad",
    "unpaid",
    "charged off",
    "default",
    "defaulted",
}

# Columns that identify a row (or leak the label) and must never be features.
IDENTIFIER_PATTERN = re.compile(
    r"(^id$|_id$|^id_|uuid|guid|^index$|^unnamed|row_?number|"
    r"applicant_?name|full_?name|email|phone|ssn)",
    re.IGNORECASE,
)


def train_seed() -> int:
    try:
        return int(os.getenv("TRAIN_SEED", DEFAULT_SEED))
    except ValueError:
        return DEFAULT_SEED


def max_train_rows() -> int:
    try:
        return max(MIN_ROWS, int(os.getenv("MAX_TRAIN_ROWS", DEFAULT_MAX_ROWS)))
    except ValueError:
        return DEFAULT_MAX_ROWS


def encode_target(series: pd.Series, target: str) -> pd.Series:
    """Map the label column to 0/1, accepting numeric and textual labels."""
    values = series.dropna()
    unique = list(pd.unique(values))
    if not unique:
        raise ValueError(f"The target column '{target}' has no values.")
    if len(unique) == 1:
        raise ValueError(
            f"The target column '{target}' contains a single class; two are required."
        )
    if len(unique) > 2:
        raise ValueError(
            f"The target column '{target}' has {len(unique)} classes; only binary "
            "targets are supported."
        )

    tokens = [str(value).strip().lower() for value in unique]
    positive = [value for value, token in zip(unique, tokens) if token in POSITIVE_TOKENS]
    if len(positive) == 1:
        mapping = {value: (1 if value == positive[0] else 0) for value in unique}
    else:
        ordered = sorted(unique, key=lambda value: str(value))
        mapping = {value: index for index, value in enumerate(ordered)}
    return series.map(mapping)


def select_features(frame: pd.DataFrame, target: str) -> list[str]:
    """Keep usable predictors, dropping identifiers, constants and the target."""
    features = []
    for column in frame.columns:
        if column == target or IDENTIFIER_PATTERN.search(str(column)):
            continue
        series = frame[column]
        if series.notna().sum() == 0:
            continue
        distinct = series.nunique(dropna=True)
        if distinct <= 1:
            continue
        if not pd.api.types.is_numeric_dtype(series):
            ratio = distinct / max(1, series.notna().sum())
            if ratio > 0.9 and distinct > 20:
                # A near-unique text column is an identifier, not a signal.
                continue
        features.append(str(column))
    if not features:
        raise ValueError(
            "No usable feature columns after removing identifiers and the target."
        )
    return features


def prepare_dataset(
    path,
    delimiter: str,
    encoding: str,
    target: str,
    seed: int | None = None,
    test_size: float = DEFAULT_TEST_SIZE,
    max_rows: int | None = None,
) -> dict:
    """Impute, encode, scale and split once, for every algorithm of a request."""
    seed = train_seed() if seed is None else seed
    max_rows = max_train_rows() if max_rows is None else max_rows

    frame = load_frame(path, delimiter, encoding)
    if target not in frame.columns:
        raise ValueError(f"The target column '{target}' is not in the dataset.")
    frame = frame.loc[frame[target].notna()]
    if frame.empty:
        raise ValueError("The dataset has no rows with a target value.")
    if len(frame) > max_rows:
        frame = frame.sample(n=max_rows, random_state=seed)

    labels = encode_target(frame[target], target)
    keep = labels.notna()
    frame = frame.loc[keep]
    labels = labels.loc[keep].astype(int)
    if len(frame) < MIN_ROWS:
        raise ValueError(f"At least {MIN_ROWS} labelled rows are needed to train a model.")

    counts = labels.value_counts()
    if len(counts) < 2 or counts.min() < 2:
        raise ValueError(
            "Both classes need at least two rows to build a stratified split."
        )

    features = select_features(frame, target)
    predictors = frame[features]
    x_train, x_test, y_train, y_test = train_test_split(
        predictors,
        labels,
        test_size=test_size,
        random_state=seed,
        stratify=labels,
    )

    numeric = list(x_train.select_dtypes(include="number").columns)
    categorical = [column for column in features if column not in numeric]
    transformers = []
    if numeric:
        transformers.append(
            (
                "num",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="median")),
                        ("scaler", StandardScaler()),
                    ]
                ),
                numeric,
            )
        )
    if categorical:
        transformers.append(
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        (
                            "onehot",
                            OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                        ),
                    ]
                ),
                categorical,
            )
        )
    preprocessor = ColumnTransformer(transformers, remainder="drop")
    encoded_train = preprocessor.fit_transform(x_train)
    encoded_test = preprocessor.transform(x_test)

    return {
        "preprocessor": preprocessor,
        "X_train": np.asarray(encoded_train, dtype=np.float32),
        "X_test": np.asarray(encoded_test, dtype=np.float32),
        "y_train": y_train.to_numpy(dtype=np.int64),
        "y_test": y_test.to_numpy(dtype=np.int64),
        "featureNames": [str(name) for name in preprocessor.get_feature_names_out()],
        "features": features,
        "rows": int(len(frame)),
        "trainRows": int(len(y_train)),
        "testRows": int(len(y_test)),
        "classBalance": {"0": int(counts.get(0, 0)), "1": int(counts.get(1, 0))},
        "seed": seed,
        "testSize": test_size,
    }


def compute_metrics(y_true, y_pred, probabilities=None) -> dict:
    precision, recall, f1, support = precision_recall_fscore_support(
        y_true, y_pred, labels=[0, 1], average=None, zero_division=0
    )
    matrix = confusion_matrix(y_true, y_pred, labels=[0, 1])
    metrics = {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precisionWeighted": round(
            float(precision_score(y_true, y_pred, average="weighted", zero_division=0)), 4
        ),
        "recallWeighted": round(
            float(recall_score(y_true, y_pred, average="weighted", zero_division=0)), 4
        ),
        "f1Weighted": round(
            float(f1_score(y_true, y_pred, average="weighted", zero_division=0)), 4
        ),
        "perClass": [
            {
                "label": label,
                "precision": round(float(precision[index]), 4),
                "recall": round(float(recall[index]), 4),
                "f1": round(float(f1[index]), 4),
                "support": int(support[index]),
            }
            for index, label in enumerate((0, 1))
        ],
        "confusionMatrix": {
            "labels": [0, 1],
            "matrix": [[int(value) for value in row] for row in matrix.tolist()],
        },
        "testRows": int(len(y_true)),
        "positiveRate": round(float(np.mean(y_true)), 4),
    }
    if probabilities is not None and len(np.unique(y_true)) == 2:
        metrics["rocAuc"] = round(float(roc_auc_score(y_true, probabilities)), 4)
    return metrics


def explainability(classifier, feature_names: list[str], top: int = 10) -> dict | None:
    """Top factors for the models that expose them (forest / linear)."""
    if hasattr(classifier, "feature_importances_"):
        kind = "feature_importance"
        values = classifier.feature_importances_
    elif hasattr(classifier, "coef_"):
        kind = "coefficient"
        values = classifier.coef_[0]
    else:
        return None

    order = np.argsort(np.abs(values))[::-1][:top]
    return {
        "kind": kind,
        "features": [
            {
                "feature": feature_names[index].split("__", 1)[-1],
                "value": round(float(values[index]), 4),
                "direction": (
                    "increases approval"
                    if kind == "coefficient" and float(values[index]) > 0
                    else "decreases approval"
                    if kind == "coefficient"
                    else None
                ),
            }
            for index in order
        ],
    }


def torch_available() -> bool:
    """PyTorch is optional: only the CNN_1D algorithm needs it."""
    return find_spec("torch") is not None


def torch_module():
    """Import PyTorch lazily so LR/RF keep working where it is not installed."""
    try:
        import torch
        import torch.nn as nn
    except ImportError as exc:
        raise ValueError(
            "CNN_1D requires PyTorch. Install the CPU build with "
            "pip install torch --index-url https://download.pytorch.org/whl/cpu "
            "or train Logistic regression / Random forest instead."
        ) from exc
    return torch, nn


def build_classifier(algorithm: str, seed: int):
    if algorithm == "LOGISTIC_REGRESSION":
        return LogisticRegression(max_iter=2000, random_state=seed)
    if algorithm == "RANDOM_FOREST":
        return RandomForestClassifier(n_estimators=300, random_state=seed, n_jobs=-1)
    if algorithm == "CNN_1D":
        if not torch_available():
            raise ValueError(
                "CNN_1D requires PyTorch. Install the CPU build with "
                "pip install torch --index-url https://download.pytorch.org/whl/cpu "
                "or train Logistic regression / Random forest instead."
            )
        return CNN_1DClassifier(seed=seed)
    raise ValueError(f"Unsupported algorithm '{algorithm}'.")


class CNN_1DClassifier:
    """1D-CNN for tabular data: the encoded features form one 1D signal.

    Architecture: Conv1d(1 -> 16) -> ReLU -> global max pool -> dropout ->
    dense head (32) -> dropout -> one logit. Global pooling keeps the dense
    head independent of the number of features, so any dataset width works.
    The output is a logit; ``BCEWithLogitsLoss`` trains it and ``sigmoid``
    turns it into a probability.
    """

    def __init__(self, seed: int = 42):
        self.seed = seed
        self.model = None
        self.epoch_history = []

    def _build_model(self, nn):
        return nn.Sequential(
            nn.Conv1d(in_channels=1, out_channels=16, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.AdaptiveMaxPool1d(1),
            nn.Dropout(0.3),
            nn.Flatten(),
            nn.Linear(16, 32),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(32, 1),
        )

    @staticmethod
    def _signal(x: np.ndarray, torch):
        """(N, F) feature matrix -> (N, 1, F) tensor accepted by Conv1d."""
        return torch.from_numpy(np.asarray(x, dtype=np.float32)).unsqueeze(1)

    def fit(
        self,
        X_train: np.ndarray,
        y_train: np.ndarray,
        X_test: np.ndarray,
        y_test: np.ndarray,
        epochs: int = 5,
        batch_size: int = 16,
        learning_rate: float = 0.001,
    ) -> dict:
        torch, nn = torch_module()
        torch.manual_seed(self.seed)
        self.model = self._build_model(nn)

        train_data = torch.utils.data.TensorDataset(
            self._signal(X_train, torch),
            torch.from_numpy(np.asarray(y_train, dtype=np.float32)),
        )
        loader = torch.utils.data.DataLoader(
            dataset=train_data,
            batch_size=batch_size,
            shuffle=True,
            # A seeded generator makes the shuffles reproducible too.
            generator=torch.Generator().manual_seed(self.seed),
        )

        x_test = self._signal(X_test, torch)
        y_test_float = torch.from_numpy(np.asarray(y_test, dtype=np.float32))
        y_test_int = np.asarray(y_test, dtype=int)

        optimizer = torch.optim.Adam(self.model.parameters(), lr=learning_rate)
        criterion = nn.BCEWithLogitsLoss()

        self.epoch_history = []
        final_metrics = {}
        for epoch in range(1, epochs + 1):
            self.model.train()
            train_loss = 0.0
            for batch_x, batch_y in loader:
                optimizer.zero_grad()
                logits = self.model(batch_x).squeeze(1)
                loss = criterion(logits, batch_y)
                loss.backward()
                optimizer.step()
                train_loss += float(loss.item())

            self.model.eval()
            with torch.no_grad():
                test_logits = self.model(x_test).squeeze(1)
                val_loss = float(criterion(test_logits, y_test_float).item())
                probabilities = torch.sigmoid(test_logits).numpy()
            predictions = (probabilities > 0.5).astype(int)
            final_metrics = compute_metrics(y_test_int, predictions, probabilities)
            self.epoch_history.append(
                {
                    "epoch": epoch,
                    "train_loss": round(train_loss / max(1, len(loader)), 4),
                    "val_loss": round(val_loss, 4),
                    "accuracy": final_metrics["accuracy"],
                    "precision": final_metrics["perClass"][1]["precision"],
                    "recall": final_metrics["perClass"][1]["recall"],
                    "f1": final_metrics["perClass"][1]["f1"],
                }
            )

        return {"epochs_trained": epochs, "metrics": final_metrics}

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Probability of the positive class for each row of X."""
        torch, _ = torch_module()
        if self.model is None:
            raise ValueError("This CNN has not been trained or loaded yet.")
        self.model.eval()
        with torch.no_grad():
            logits = self.model(self._signal(X, torch)).squeeze(1)
            return torch.sigmoid(logits).numpy()

    def save_artifact(self, path: str) -> str:
        """Save the state dict (torch.load with weights_only=True)."""
        torch, _ = torch_module()
        if self.model is None:
            raise ValueError("This CNN has not been trained yet.")
        torch.save(self.model.state_dict(), path)
        return path

    def load_artifact(self, path: str) -> None:
        torch, nn = torch_module()
        self.model = self._build_model(nn)
        self.model.load_state_dict(torch.load(path, weights_only=True))
        self.model.eval()

    def explainability(self, feature_names: list[str], top: int = 10) -> dict | None:
        """A CNN is treated as a black box; no factor ranking is produced."""
        return None


def train_supervised(
    prepared: dict,
    algorithm: str,
    seed: int | None = None,
    artifact_dir=None,
) -> dict:
    """Fit one algorithm on the encoded matrices and the shared split."""
    seed = prepared.get("seed", train_seed()) if seed is None else seed
    if algorithm == "CNN_1D":
        cnn = CNN_1DClassifier(seed=seed)
        result = cnn.fit(
            prepared["X_train"],
            prepared["y_train"],
            prepared["X_test"],
            prepared["y_test"],
            epochs=5,
            batch_size=16,
            learning_rate=0.001,
        )
        directory = Path(artifact_dir) if artifact_dir is not None else Path(
            os.getenv("MODEL_STORE_DIR", "models_store")
        )
        if not directory.is_absolute():
            directory = Path(__file__).resolve().parent.parent / directory
        directory.mkdir(parents=True, exist_ok=True)
        target_path = directory / f"{uuid.uuid4().hex}_cnn1d.pt"
        cnn.save_artifact(str(target_path))
        return {
            "pipeline": None,
            # Unlike the scikit-learn pipelines, the CNN saves itself.
            "artifact_path": target_path,
            "metrics": result["metrics"],
            "explainability": cnn.explainability(prepared["featureNames"]),
            "epoch_history": cnn.epoch_history,
            "hyperparameters": {"epochs": 5, "batchSize": 16, "learningRate": 0.001},
        }
    classifier = build_classifier(algorithm, seed)
    classifier.fit(prepared["X_train"], prepared["y_train"])

    predictions = classifier.predict(prepared["X_test"])
    probabilities = None
    if hasattr(classifier, "predict_proba"):
        probabilities = classifier.predict_proba(prepared["X_test"])[:, 1]

    pipeline = Pipeline(
        [("preprocessor", prepared["preprocessor"]), ("classifier", classifier)]
    )
    return {
        "pipeline": pipeline,
        "artifact_path": None,
        "metrics": compute_metrics(prepared["y_test"], predictions, probabilities),
        "explainability": explainability(classifier, prepared["featureNames"]),
        "epoch_history": None,
        "hyperparameters": {
            "seed": seed,
            "algorithm": algorithm,
        },
    }