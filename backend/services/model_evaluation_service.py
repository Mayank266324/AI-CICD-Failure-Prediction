"""Evaluate the checked-in model and a real-data candidate without deployment."""

from collections import Counter

import joblib
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from xgboost import XGBClassifier

from database.crud import get_training_examples
from ml.predict import MODEL_DIRECTORY


def _classification_metrics(actual, predicted, probabilities):
    return {
        "accuracy": round(float(accuracy_score(actual, predicted)), 4),
        "precision": round(float(precision_score(actual, predicted, zero_division=0)), 4),
        "recall": round(float(recall_score(actual, predicted, zero_division=0)), 4),
        "f1": round(float(f1_score(actual, predicted, zero_division=0)), 4),
        "roc_auc": (
            round(float(roc_auc_score(actual, probabilities)), 4)
            if len(set(actual)) == 2 else None
        ),
    }


def evaluate_repository_examples(db, repository: str) -> dict:
    examples = get_training_examples(db, repository=repository, limit=1000)
    labels = [1 if row.conclusion == "failure" else 0 for row in examples]
    counts = Counter(labels)
    feature_names = joblib.load(MODEL_DIRECTORY / "feature_names.pkl")
    features = pd.DataFrame(
        [{name: getattr(row, name) for name in feature_names} for row in examples],
        columns=feature_names,
    )

    result = {
        "repository": repository,
        "sample_count": len(examples),
        "success_count": counts.get(0, 0),
        "failure_count": counts.get(1, 0),
        "test_features_available": False,
        "current_model_metrics": None,
        "temporal_candidate_metrics": None,
        "candidate_training_count": 0,
        "candidate_test_count": 0,
        "candidate_ready": False,
        "message": "",
    }

    if not examples:
        result["message"] = "Sync completed workflow history to create real evaluation examples."
        return result

    actual = pd.Series(labels, dtype="int64")
    current_model = joblib.load(MODEL_DIRECTORY / "xgboost.pkl")
    current_probabilities = current_model.predict_proba(features)[:, 1]
    current_predictions = current_model.predict(features)
    result["current_model_metrics"] = _classification_metrics(
        actual,
        current_predictions,
        current_probabilities,
    )

    if len(examples) < 30:
        result["message"] = (
            "The current model was scored on these real runs. Collect at least 30 labeled runs "
            "before a time-ordered candidate evaluation is considered."
        )
        return result

    split_index = int(len(examples) * 0.8)
    train_features = features.iloc[:split_index]
    test_features = features.iloc[split_index:]
    train_labels = actual.iloc[:split_index]
    test_labels = actual.iloc[split_index:]
    result["candidate_training_count"] = len(train_features)
    result["candidate_test_count"] = len(test_features)

    if train_labels.nunique() < 2 or test_labels.nunique() < 2:
        result["message"] = (
            "The latest time-ordered holdout needs both successful and failed runs. "
            "Collect more varied workflow outcomes before evaluating a candidate model."
        )
        return result

    candidate = XGBClassifier(
        n_estimators=200,
        max_depth=5,
        learning_rate=0.05,
        random_state=42,
        eval_metric="logloss",
    )
    candidate.fit(train_features, train_labels)
    candidate_probabilities = candidate.predict_proba(test_features)[:, 1]
    candidate_predictions = candidate.predict(test_features)
    result["temporal_candidate_metrics"] = _classification_metrics(
        test_labels,
        candidate_predictions,
        candidate_probabilities,
    )
    result["candidate_ready"] = True
    result["message"] = (
        "The candidate was trained on the earliest 80% of collected runs and evaluated on the latest 20%. "
        "It has not replaced the dashboard model."
    )
    return result
