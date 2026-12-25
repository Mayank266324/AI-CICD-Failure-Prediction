from datetime import datetime

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    Integer,
    String,
    Text,
    BigInteger,
    UniqueConstraint
)

from .database import Base


class PipelinePrediction(Base):

    __tablename__ = "pipeline_predictions"

    id = Column(
        Integer,
        primary_key=True,
        index=True
    )

    # GitHub / CI metadata
    repository = Column(String(255), nullable=True)
    branch = Column(String(255), nullable=True)
    commit_sha = Column(String(255), nullable=True)
    run_id = Column(String(255), nullable=True)

    # Pipeline input features
    files_changed = Column(Integer, nullable=False)
    lines_added = Column(Integer, nullable=False)
    lines_deleted = Column(Integer, nullable=False)
    previous_failures = Column(Integer, nullable=False)
    previous_runs = Column(Integer, nullable=False)
    historical_failure_rate = Column(Float, nullable=False)
    test_count = Column(Integer, nullable=False)
    test_failures = Column(Integer, nullable=False)
    build_duration = Column(Float, nullable=False)
    dependency_changes = Column(Integer, nullable=False)
    commit_frequency = Column(Float, nullable=False)

    # ML prediction
    prediction = Column(String(20), nullable=False)
    failure_probability = Column(Float, nullable=False)
    failure_percentage = Column(Float, nullable=False)
    risk_level = Column(String(20), nullable=False)

    # SHAP explanation
    explanation = Column(Text, nullable=True)

    # Timestamp
    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )


class PipelineExecution(Base):

    __tablename__ = "pipeline_executions"

    __table_args__ = (
        UniqueConstraint(
            "repository",
            "github_run_id",
            name="uq_repository_github_run"
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    # GitHub identification
    repository = Column(String(255), nullable=False)
    github_run_id = Column(String(255), nullable=False)
    workflow_id = Column(BigInteger, nullable=True)
    workflow_name = Column(String(255), nullable=True)
    run_number = Column(Integer, nullable=True)
    run_attempt = Column(Integer, nullable=True)

    # Execution metadata
    branch = Column(String(255), nullable=True)
    commit_sha = Column(String(255), nullable=True)
    event = Column(String(100), nullable=True)
    actor = Column(String(255), nullable=True)
    html_url = Column(Text, nullable=True)

    # Execution results
    status = Column(String(50), nullable=False)
    conclusion = Column(String(50), nullable=True)

    # Execution timestamps
    run_created_at = Column(DateTime, nullable=True)
    run_started_at = Column(DateTime, nullable=True)
    run_updated_at = Column(DateTime, nullable=True)
    run_completed_at = Column(DateTime, nullable=True)

    duration_seconds = Column(Float, nullable=True)

    collected_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )


class PipelineTrainingExample(Base):
    """Observed GitHub Actions runs with point-in-time input features."""

    __tablename__ = "pipeline_training_examples"

    __table_args__ = (
        UniqueConstraint(
            "repository",
            "github_run_id",
            name="uq_training_example_repository_run",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    repository = Column(String(255), nullable=False, index=True)
    github_run_id = Column(String(255), nullable=False)
    branch = Column(String(255), nullable=True)
    commit_sha = Column(String(255), nullable=True)
    workflow_name = Column(String(255), nullable=True)
    run_created_at = Column(DateTime, nullable=False, index=True)
    run_completed_at = Column(DateTime, nullable=True)
    conclusion = Column(String(50), nullable=False)
    html_url = Column(Text, nullable=True)

    files_changed = Column(Integer, nullable=False)
    lines_added = Column(Integer, nullable=False)
    lines_deleted = Column(Integer, nullable=False)
    previous_failures = Column(Integer, nullable=False)
    previous_runs = Column(Integer, nullable=False)
    historical_failure_rate = Column(Float, nullable=False)
    test_count = Column(Integer, nullable=False)
    test_failures = Column(Integer, nullable=False)
    build_duration = Column(Float, nullable=False)
    dependency_changes = Column(Integer, nullable=False)
    commit_frequency = Column(Float, nullable=False)

    collected_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )
