import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.main import app
from backend.api.prediction import prediction_service
from database.database import Base, get_db


# ---------------------------------------------------------
# Test database
# ---------------------------------------------------------

@pytest.fixture
def test_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()

    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


# ---------------------------------------------------------
# Test client
# ---------------------------------------------------------

@pytest.fixture
def client(test_db):
    def override_get_db():
        yield test_db

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


# ---------------------------------------------------------
# Sample input
# ---------------------------------------------------------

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


@pytest.fixture
def mock_prediction(monkeypatch):

    result = {
        "prediction": "failure",
        "failure_probability": 0.75,
        "failure_percentage": 75.0,
        "risk_level": "HIGH",
        "explanation": [
            {
                "feature": "historical_failure_rate",
                "impact": 0.45,
                "direction": "increases_failure_risk",
            },
            {
                "feature": "previous_failures",
                "impact": 0.20,
                "direction": "increases_failure_risk",
            },
        ],
    }

    monkeypatch.setattr(
        prediction_service,
        "predict",
        lambda features: result,
    )

    return result


# ---------------------------------------------------------
# Basic endpoints
# ---------------------------------------------------------

def test_root_endpoint(client):
    response = client.get("/")

    assert response.status_code == 200
    assert "message" in response.json()


def test_health_endpoint(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


# ---------------------------------------------------------
# Prediction endpoint
# ---------------------------------------------------------

def test_create_prediction(
    client,
    valid_features,
    mock_prediction,
):
    response = client.post(
        "/api/v1/predict",
        json=valid_features,
    )

    assert response.status_code == 200

    data = response.json()

    assert data["prediction"] == "failure"
    assert data["failure_probability"] == 0.75
    assert data["failure_percentage"] == 75.0
    assert data["risk_level"] == "HIGH"
    assert len(data["explanation"]) == 2


def test_prediction_is_saved_to_database(
    client,
    valid_features,
    mock_prediction,
):
    response = client.post(
        "/api/v1/predict",
        json=valid_features,
    )

    assert response.status_code == 200

    history = client.get("/api/v1/pipelines")

    assert history.status_code == 200
    assert len(history.json()) == 1

    saved = history.json()[0]

    assert saved["prediction"] == "failure"
    assert saved["files_changed"] == 5


def test_invalid_prediction_request(client):
    response = client.post(
        "/api/v1/predict",
        json={"files_changed": -1},
    )

    assert response.status_code == 422


# ---------------------------------------------------------
# Pipeline history
# ---------------------------------------------------------

def test_list_pipelines_empty(client):
    response = client.get("/api/v1/pipelines")

    assert response.status_code == 200
    assert response.json() == []


def test_get_nonexistent_pipeline(client):
    response = client.get("/api/v1/pipelines/999")

    assert response.status_code == 404


def test_get_existing_pipeline(
    client,
    valid_features,
    mock_prediction,
):
    client.post(
        "/api/v1/predict",
        json=valid_features,
    )

    response = client.get("/api/v1/pipelines/1")

    assert response.status_code == 200

    data = response.json()

    assert data["id"] == 1
    assert data["prediction"] == "failure"
    assert len(data["explanation"]) == 2


# ---------------------------------------------------------
# Analytics
# ---------------------------------------------------------

def test_empty_pipeline_analytics(client):
    response = client.get("/api/v1/analytics")

    assert response.status_code == 200

    data = response.json()

    assert data["total_pipelines"] == 0
    assert data["predicted_failures"] == 0
    assert data["predicted_successes"] == 0
    assert data["failure_rate"] == 0.0


def test_pipeline_analytics(
    client,
    valid_features,
    mock_prediction,
):
    client.post(
        "/api/v1/predict",
        json=valid_features,
    )

    response = client.get("/api/v1/analytics")

    assert response.status_code == 200

    data = response.json()

    assert data["total_pipelines"] == 1
    assert data["predicted_failures"] == 1
    assert data["predicted_successes"] == 0
    assert data["failure_rate"] == 100.0

    assert data["risk_distribution"]["HIGH"] == 1


def test_shap_analytics(
    client,
    valid_features,
    mock_prediction,
):
    client.post(
        "/api/v1/predict",
        json=valid_features,
    )

    response = client.get("/api/v1/analytics/shap")

    assert response.status_code == 200

    data = response.json()

    assert data["total_features"] == 2
    assert len(data["features"]) == 2

    assert data["features"][0]["feature"] == (
        "historical_failure_rate"
    )