from datetime import datetime
from typing import List

from pydantic import BaseModel, Field


# =========================================================
# Pipeline Input Features
# =========================================================

class PipelineFeatures(BaseModel):

    files_changed: int = Field(
        ge=0
    )

    lines_added: int = Field(
        ge=0
    )

    lines_deleted: int = Field(
        ge=0
    )

    previous_failures: int = Field(
        ge=0
    )

    previous_runs: int = Field(
        ge=1
    )

    historical_failure_rate: float = Field(
        ge=0,
        le=1
    )

    test_count: int = Field(
        ge=0
    )

    test_failures: int = Field(
        ge=0
    )

    build_duration: float = Field(
        ge=0
    )

    dependency_changes: int = Field(
        ge=0
    )

    commit_frequency: float = Field(
        ge=0
    )


class RepositoryPredictionRequest(BaseModel):

    repository_url: str = Field(
        min_length=1,
        max_length=500,
    )


# =========================================================
# SHAP Explanation
# =========================================================

class FeatureExplanation(BaseModel):

    feature: str

    impact: float

    direction: str


# =========================================================
# Prediction Response
# =========================================================

class PredictionResponse(BaseModel):

    prediction: str

    failure_probability: float

    failure_percentage: float

    risk_level: str

    explanation: List[FeatureExplanation]


class RepositoryPredictionResponse(PredictionResponse):

    prediction_id: int

    repository: str

    branch: str

    commit_sha: str | None = None


class ModelMetrics(BaseModel):

    accuracy: float

    precision: float

    recall: float

    f1: float

    roc_auc: float | None = None


class RepositorySyncResponse(BaseModel):

    repository: str

    branch: str

    runs_returned_by_github: int

    labeled_runs_found: int

    examples_collected: int

    examples_saved: int

    skipped_missing_commit: int

    skipped_commit_detail_limit: int

    sample_count: int

    success_count: int

    failure_count: int

    test_features_available: bool

    current_model_metrics: ModelMetrics | None = None

    temporal_candidate_metrics: ModelMetrics | None = None

    candidate_training_count: int

    candidate_test_count: int

    candidate_ready: bool

    message: str


# =========================================================
# Pipeline History Response
# =========================================================

class PipelineHistoryResponse(BaseModel):

    id: int

    # -----------------------------------------------------
    # GitHub / CI metadata
    # -----------------------------------------------------

    repository: str | None = None

    branch: str | None = None

    commit_sha: str | None = None

    run_id: str | None = None

    # -----------------------------------------------------
    # Pipeline features
    # -----------------------------------------------------

    files_changed: int

    lines_added: int

    lines_deleted: int

    previous_failures: int

    previous_runs: int

    historical_failure_rate: float

    test_count: int

    test_failures: int

    build_duration: float

    dependency_changes: int

    commit_frequency: float

    # -----------------------------------------------------
    # ML prediction
    # -----------------------------------------------------

    prediction: str

    failure_probability: float

    failure_percentage: float

    risk_level: str

    # -----------------------------------------------------
    # SHAP
    # -----------------------------------------------------

    explanation: List[FeatureExplanation]

    # -----------------------------------------------------
    # Timestamp
    # -----------------------------------------------------

    created_at: datetime

    class Config:

        from_attributes = True


# =========================================================
# Risk Distribution
# =========================================================

class RiskDistribution(BaseModel):

    LOW: int

    MEDIUM: int

    HIGH: int

    CRITICAL: int


# =========================================================
# Analytics Response
# =========================================================

class AnalyticsResponse(BaseModel):

    total_pipelines: int

    predicted_failures: int

    predicted_successes: int

    failure_rate: float

    average_failure_probability: float

    risk_distribution: RiskDistribution


# =========================================================
# SHAP Analytics
# =========================================================

class SHAPFeatureAnalytics(BaseModel):

    feature: str

    average_impact: float

    average_absolute_impact: float

    sample_count: int


class SHAPAnalyticsResponse(BaseModel):

    total_features: int

    features: List[SHAPFeatureAnalytics]
