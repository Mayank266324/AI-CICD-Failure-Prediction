import pytest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database.database import Base
from database.crud import (
    create_or_update_execution,
    get_executions,
    get_execution_by_run_id,
)


@pytest.fixture
def db():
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

    session = TestingSessionLocal()

    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture
def execution_data():
    return {
        "repository": "Mayank266324/AI-CICD-Failure-Prediction",
        "github_run_id": "123456789",
        "workflow_id": 98765,
        "workflow_name": "Application CI",
        "run_number": 15,
        "run_attempt": 1,
        "branch": "main",
        "commit_sha": "abc123",
        "event": "push",
        "actor": "Mayank266324",
        "html_url": "https://github.com/example/actions/runs/123456789",
        "status": "completed",
        "conclusion": "success",
        "duration_seconds": 45.5,
    }


def test_create_execution(db, execution_data):
    execution = create_or_update_execution(
        db,
        execution_data,
    )

    assert execution.id is not None
    assert execution.repository == execution_data["repository"]
    assert execution.github_run_id == "123456789"
    assert execution.status == "completed"
    assert execution.conclusion == "success"


def test_update_existing_execution(db, execution_data):
    create_or_update_execution(db, execution_data)

    updated_data = execution_data.copy()
    updated_data["status"] = "completed"
    updated_data["conclusion"] = "failure"
    updated_data["duration_seconds"] = 60.0

    updated = create_or_update_execution(
        db,
        updated_data,
    )

    assert updated.status == "completed"
    assert updated.conclusion == "failure"
    assert updated.duration_seconds == 60.0

    assert db.query(
        type(updated)
    ).count() == 1


def test_get_execution_by_run_id(db, execution_data):
    create_or_update_execution(db, execution_data)

    execution = get_execution_by_run_id(
        db,
        execution_data["repository"],
        execution_data["github_run_id"],
    )

    assert execution is not None
    assert execution.github_run_id == "123456789"


def test_get_nonexistent_execution(db):
    execution = get_execution_by_run_id(
        db,
        "unknown/repository",
        "999999",
    )

    assert execution is None


def test_get_executions(db, execution_data):
    create_or_update_execution(db, execution_data)

    executions = get_executions(db)

    assert len(executions) == 1
    assert executions[0].workflow_name == "Application CI"


def test_filter_executions_by_repository(db, execution_data):
    create_or_update_execution(db, execution_data)

    other_repository = execution_data.copy()
    other_repository["repository"] = "another/repository"
    other_repository["github_run_id"] = "987654321"

    create_or_update_execution(db, other_repository)

    executions = get_executions(
        db,
        repository=execution_data["repository"],
    )

    assert len(executions) == 1
    assert executions[0].repository == execution_data["repository"]


def test_execution_requires_status(db, execution_data):
    execution_data.pop("status")

    with pytest.raises(ValueError):
        create_or_update_execution(db, execution_data)


def test_execution_rejects_empty_repository(db, execution_data):
    execution_data["repository"] = ""

    with pytest.raises(ValueError):
        create_or_update_execution(db, execution_data)