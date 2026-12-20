import pytest
from pydantic import ValidationError

from backend.schemas.prediction_schema import PipelineFeatures


@pytest.fixture
def valid_features():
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


def test_valid_features(valid_features):
    result = PipelineFeatures(**valid_features)

    assert result.files_changed == 5
    assert result.previous_runs == 20


def test_missing_feature_rejected(valid_features):
    valid_features.pop("files_changed")

    with pytest.raises(ValidationError):
        PipelineFeatures(**valid_features)


@pytest.mark.parametrize(
    "field,value",
    [
        ("files_changed", -1),
        ("lines_added", -1),
        ("lines_deleted", -1),
        ("previous_failures", -1),
        ("previous_runs", 0),
        ("historical_failure_rate", -0.1),
        ("historical_failure_rate", 1.1),
        ("test_count", -1),
        ("test_failures", -1),
        ("build_duration", -1),
        ("dependency_changes", -1),
        ("commit_frequency", -1),
    ],
)
def test_invalid_feature_values_rejected(
    valid_features, field, value
):
    valid_features[field] = value

    with pytest.raises(ValidationError):
        PipelineFeatures(**valid_features)