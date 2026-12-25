from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.crud import create_prediction, save_training_examples
from database.database import get_db

from ..schemas.prediction_schema import (
    PipelineFeatures,
    PredictionResponse,
    RepositoryPredictionRequest,
    RepositoryPredictionResponse,
    RepositorySyncResponse,
)

from ..services.prediction_service import PredictionService
from ..services.model_evaluation_service import evaluate_repository_examples
from ..services.repository_service import (
    collect_repository_features,
    collect_repository_training_examples,
)


router = APIRouter(
    prefix="/api/v1",
    tags=["Prediction"]
)


prediction_service = PredictionService()


@router.post(
    "/predict",
    response_model=PredictionResponse
)
def predict_pipeline(
    features: PipelineFeatures,
    db: Session = Depends(get_db)
):

    feature_data = features.model_dump()

    # Generate prediction + SHAP explanation
    result = prediction_service.predict(feature_data)

    # Save prediction to database
    create_prediction(
        db=db,
        features=feature_data,
        prediction_result=result
    )

    return result


@router.post(
    "/predict/repository",
    response_model=RepositoryPredictionResponse,
)
def predict_repository(
    request: RepositoryPredictionRequest,
    db: Session = Depends(get_db),
):
    features = collect_repository_features(request.repository_url)
    result = prediction_service.predict(features)
    saved = create_prediction(
        db=db,
        features=features,
        prediction_result=result,
    )

    return {
        **result,
        "prediction_id": saved.id,
        "repository": features["repository"],
        "branch": features["branch"],
        "commit_sha": features["commit_sha"],
    }


@router.post(
    "/repositories/sync",
    response_model=RepositorySyncResponse,
)
def sync_repository_history(
    request: RepositoryPredictionRequest,
    db: Session = Depends(get_db),
):
    collected = collect_repository_training_examples(request.repository_url)
    examples_saved = save_training_examples(db, collected["examples"])
    evaluation = evaluate_repository_examples(db, collected["repository"])

    return {
        **{key: value for key, value in collected.items() if key != "examples"},
        "examples_saved": examples_saved,
        **evaluation,
    }
