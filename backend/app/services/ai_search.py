"""Text-to-audio retrieval via a private version-checked CLAP service."""

import math

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.errors import ApiProblem
from app.models.track_embedding import EmbeddingRelease
from app.schemas.ai import AiSearchResponse
from app.services.ai_similarity import search_by_vector


def ai_search(db: Session, query: str, limit: int, inference_url: str) -> AiSearchResponse:
    release = db.scalar(select(EmbeddingRelease).where(EmbeddingRelease.active.is_(True)))
    if release is None:
        raise RuntimeError("No active embedding release")
    model_id = release.model_id
    model_revision = release.model_revision
    embedding_dimension = release.embedding_dimension
    release_version = release.version
    # The remote inference can take tens of seconds; do not pin a PG connection.
    db.rollback()
    try:
        with httpx.Client(timeout=35) as client:
            response = client.post(
                f"{inference_url.rstrip('/')}/internal/v1/embed/text", json={"query": query}
            )
    except httpx.RequestError as error:
        raise RuntimeError("Text inference service unavailable") from error
    if response.status_code == 422:
        raise ApiProblem(422, "validation_error", "Invalid request data")
    if response.status_code != 200:
        raise RuntimeError("Text inference service unavailable")
    try:
        payload = response.json()
        vector = payload["embedding"]
        if payload["model_id"] != model_id or payload["model_revision"] != model_revision:
            raise ValueError("Text and audio model revisions differ")
        if (not isinstance(vector, list) or len(vector) != embedding_dimension
                or not all(isinstance(value, (int, float)) and math.isfinite(value) for value in vector)):
            raise ValueError("Invalid text vector")
        norm = math.sqrt(math.fsum(value * value for value in vector))
        if abs(norm - 1) > 1e-4:
            raise ValueError("Text vector is not normalized")
    except (ValueError, KeyError, TypeError) as error:
        raise RuntimeError("Invalid response from text inference service") from error
    return AiSearchResponse(
        items=search_by_vector(db, release_version, vector, limit),
        model_version=release_version,
    )
