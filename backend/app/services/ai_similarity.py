"""Exact cosine search over the active CLAP embedding release."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.track import Track, TrackLicense
from app.models.track_embedding import EmbeddingRelease, TrackEmbedding
from app.schemas.ai import AiSimilarItem, AiSimilarResponse
from app.schemas.track import TrackResponse


def search_by_vector(
    db: Session, release_version: str, vector: list[float], limit: int,
    *, exclude_track_id: UUID | None = None,
) -> list[AiSimilarItem]:
    """Use one exact SQL query and a UUID tie-break for both AI endpoints."""
    distance = TrackEmbedding.embedding.cosine_distance(vector)
    statement = (
        select(Track, TrackLicense, distance.label("distance"))
        .join(TrackEmbedding, TrackEmbedding.track_id == Track.id)
        .join(TrackLicense, TrackLicense.track_id == Track.id)
        .where(TrackEmbedding.embedding_version == release_version)
    )
    if exclude_track_id is not None:
        statement = statement.where(Track.id != exclude_track_id)
    rows = db.execute(
        statement.order_by(distance.asc(), Track.id.asc()).limit(limit)
    ).all()
    return [
        AiSimilarItem(track=TrackResponse.from_catalog(track, credit), score=1 - float(value))
        for track, credit, value in rows
    ]


def ai_similar_tracks(db: Session, track_id: UUID, limit: int) -> AiSimilarResponse | None:
    if db.get(Track, track_id) is None:
        return None
    release = db.scalar(select(EmbeddingRelease).where(EmbeddingRelease.active.is_(True)))
    if release is None:
        raise RuntimeError("No active embedding release")
    source = db.get(TrackEmbedding, (track_id, release.version))
    items = (
        search_by_vector(db, release.version, source.embedding, limit, exclude_track_id=track_id)
        if source else []
    )
    return AiSimilarResponse(items=items, limit=limit, model_version=release.version)
