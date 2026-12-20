import pytest

from ml.predict import FailurePredictor
from ml.explain import FailureExplainer


@pytest.fixture(scope="module")
def sample_features():
    return {
        "files_changed": 5,
        "lines_added": 120,
        "lines_deleted": 30,
        "previous_failures": 2,
        "previous_runs": 20,
        "historical_failure_rate": 0.10,
        "test_count": 50,
        "test_failures": 2,
        "build_duration": 120.5,
        "dependency_changes": 1,
        "commit_frequency": 0.5,
    }


@pytest.fixture(scope="module")
def predictor():
    return FailurePredictor("xgboost")


@pytest.fixture(scope="module")
def explainer():
    return FailureExplainer("xgboost")


def test_model_loads(predictor):
    assert predictor.model is not None
    assert len(predictor.feature_names) == 11


def test_prediction_output(predictor, sample_features):
    result = predictor.predict(sample_features)

    assert result["prediction"] in ["success", "failure"]

    assert 0 <= result["failure_probability"] <= 1

    assert 0 <= result["failure_percentage"] <= 100

    assert result["risk_level"] in [
        "LOW", "MEDIUM", "HIGH", "CRITICAL"
    ]


@pytest.mark.parametrize(
    "probability,expected",
    [
        (0.0, "LOW"),
        (0.30, "LOW"),
        (0.31, "MEDIUM"),
        (0.60, "MEDIUM"),
        (0.61, "HIGH"),
        (0.80, "HIGH"),
        (0.81, "CRITICAL"),
        (1.0, "CRITICAL"),
    ],
)
def test_risk_classification(probability, expected):
    assert FailurePredictor._get_risk_level(
        probability
    ) == expected


def test_missing_model_feature_rejected(
    predictor, sample_features
):
    incomplete_features = sample_features.copy()
    incomplete_features.pop("files_changed")

    with pytest.raises(KeyError):
        predictor.predict(incomplete_features)


def test_shap_explanation(explainer, sample_features):
    explanation = explainer.explain(sample_features)

    assert len(explanation) == 11

    assert all(
        "feature" in item
        and "impact" in item
        and "direction" in item
        for item in explanation
    )

    assert all(
        item["direction"] in [
            "increases_failure_risk",
            "decreases_failure_risk",
        ]
        for item in explanation
    )

    impacts = [
        abs(item["impact"])
        for item in explanation
    ]

    assert impacts == sorted(impacts, reverse=True)