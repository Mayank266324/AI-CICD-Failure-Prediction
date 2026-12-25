import json

from sqlalchemy.orm import Session

from .models import PipelinePrediction, PipelineExecution, PipelineTrainingExample


def create_prediction(
    db: Session,
    features: dict,
    prediction_result: dict
):

    explanation = prediction_result.get(
        "explanation",
        []
    )

    db_prediction = PipelinePrediction(

        # -------------------------------------------------
        # GitHub / CI metadata
        # -------------------------------------------------

        repository=features.get(
            "repository"
        ),

        branch=features.get(
            "branch"
        ),

        commit_sha=features.get(
            "commit_sha"
        ),

        run_id=features.get(
            "run_id"
        ),

        # -------------------------------------------------
        # Pipeline input features
        # -------------------------------------------------

        files_changed=features["files_changed"],

        lines_added=features["lines_added"],

        lines_deleted=features["lines_deleted"],

        previous_failures=features["previous_failures"],

        previous_runs=features["previous_runs"],

        historical_failure_rate=(
            features["historical_failure_rate"]
        ),

        test_count=features["test_count"],

        test_failures=features["test_failures"],

        build_duration=features["build_duration"],

        dependency_changes=features["dependency_changes"],

        commit_frequency=features["commit_frequency"],

        # -------------------------------------------------
        # ML prediction
        # -------------------------------------------------

        prediction=prediction_result["prediction"],

        failure_probability=(
            prediction_result["failure_probability"]
        ),

        failure_percentage=(
            prediction_result["failure_percentage"]
        ),

        risk_level=prediction_result["risk_level"],

        # -------------------------------------------------
        # SHAP explanation
        # -------------------------------------------------

        explanation=json.dumps(
            explanation
        )
    )

    db.add(db_prediction)

    db.commit()

    db.refresh(db_prediction)

    return db_prediction


def get_predictions(
    db: Session,
    limit: int = 50,
    repository: str = None,
):

    query = db.query(PipelinePrediction)
    if repository:
        query = query.filter(PipelinePrediction.repository == repository)

    return (
        query
        .order_by(
            PipelinePrediction.created_at.desc()
        )
        .limit(limit)
        .all()
    )


def get_prediction(
    db: Session,
    prediction_id: int
):

    return (
        db.query(PipelinePrediction)
        .filter(
            PipelinePrediction.id == prediction_id
        )
        .first()
    )


def get_prediction_by_id(
    db: Session,
    prediction_id: int
):

    return (
        db.query(PipelinePrediction)
        .filter(
            PipelinePrediction.id == prediction_id
        )
        .first()
    )

def create_or_update_execution(
    db: Session,
    execution_data: dict
):
    """
    Create a GitHub pipeline execution or update an existing one.

    Repository + GitHub run ID uniquely identify an execution.
    """

    repository = execution_data["repository"]
    github_run_id = str(execution_data["github_run_id"])
    if not repository or not github_run_id:
        raise ValueError("Repository and GitHub run ID are required.")

    if not execution_data.get("status"):
        raise ValueError("Execution status is required.")

    existing_execution = (
        db.query(PipelineExecution)
        .filter(
            PipelineExecution.repository == repository,
            PipelineExecution.github_run_id == github_run_id
        )
        .first()
    )

    execution_fields = [
        "workflow_id",
        "workflow_name",
        "run_number",
        "run_attempt",
        "branch",
        "commit_sha",
        "event",
        "actor",
        "html_url",
        "status",
        "conclusion",
        "run_created_at",
        "run_started_at",
        "run_updated_at",
        "run_completed_at",
        "duration_seconds"
    ]

    try:
        if existing_execution:

            for field in execution_fields:
                if field in execution_data:
                    setattr(
                        existing_execution,
                        field,
                        execution_data[field]
                    )

            db_execution = existing_execution

        else:
            db_execution = PipelineExecution(
                repository=repository,
                github_run_id=github_run_id,
                **{
                    field: execution_data[field]
                    for field in execution_fields
                    if field in execution_data
                }
            )

            db.add(db_execution)

        db.commit()
        db.refresh(db_execution)

        return db_execution

    except Exception:
        db.rollback()
        raise


def get_executions(
    db: Session,
    repository: str = None,
    limit: int = 50
):
    """
    Retrieve pipeline executions.
    Optionally filter by repository.
    """

    query = db.query(PipelineExecution)

    if repository:
        query = query.filter(
            PipelineExecution.repository == repository
        )

    return (
        query
        .order_by(
            PipelineExecution.run_created_at.desc()
        )
        .limit(limit)
        .all()
    )


def get_execution_by_run_id(
    db: Session,
    repository: str,
    github_run_id: str
):
    """
    Retrieve an execution using its GitHub run ID.
    """

    return (
        db.query(PipelineExecution)
        .filter(
            PipelineExecution.repository == repository,
            PipelineExecution.github_run_id == str(github_run_id)
        )
        .first()
    )


def save_training_examples(db: Session, examples: list[dict]) -> int:
    """Upsert observed workflow examples using repository and run ID."""
    if not examples:
        return 0

    columns = [
        "branch",
        "commit_sha",
        "workflow_name",
        "run_created_at",
        "run_completed_at",
        "conclusion",
        "html_url",
        "files_changed",
        "lines_added",
        "lines_deleted",
        "previous_failures",
        "previous_runs",
        "historical_failure_rate",
        "test_count",
        "test_failures",
        "build_duration",
        "dependency_changes",
        "commit_frequency",
    ]

    try:
        for example in examples:
            repository = example["repository"]
            github_run_id = str(example["github_run_id"])
            record = (
                db.query(PipelineTrainingExample)
                .filter(
                    PipelineTrainingExample.repository == repository,
                    PipelineTrainingExample.github_run_id == github_run_id,
                )
                .first()
            )
            if record is None:
                record = PipelineTrainingExample(
                    repository=repository,
                    github_run_id=github_run_id,
                )
                db.add(record)

            for column in columns:
                setattr(record, column, example[column])

        db.commit()
        return len(examples)
    except Exception:
        db.rollback()
        raise


def get_training_examples(
    db: Session,
    repository: str,
    limit: int = 500,
):
    return (
        db.query(PipelineTrainingExample)
        .filter(PipelineTrainingExample.repository == repository)
        .order_by(PipelineTrainingExample.run_created_at.asc())
        .limit(limit)
        .all()
    )
