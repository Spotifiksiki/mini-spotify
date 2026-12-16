"""Exact cosine search over the active CLAP embedding release."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.track import Track, TrackLicense
from app.models.track_embedding import EmbeddingRelease, TrackEmbedding
from app.schemas.ai import AiSimilarItem, AiSimilarResponse
from app.schemas.track import TrackResponse


def ai_similar_tracks(db: Session, track_id: UUID, limit: int) -> AiSimilarResponse | None:
    if db.get(Track, track_id) is None:
        return None

    release = db.scalar(select(EmbeddingRelease).where(EmbeddingRelease.active.is_(True)))
    if release is None:
        raise RuntimeError("No active embedding release")

    source = db.get(TrackEmbedding, (track_id, release.version))
    if source is None:
        return AiSimilarResponse(items=[], limit=limit, model_version=release.version)

    distance = TrackEmbedding.embedding.cosine_distance(source.embedding)
    rows = db.execute(
        select(Track, TrackLicense, distance.label("distance"))
        .join(TrackEmbedding, TrackEmbedding.track_id == Track.id)
        .join(TrackLicense, TrackLicense.track_id == Track.id)
        .where(
            TrackEmbedding.embedding_version == release.version,
            Track.id != track_id,
        )
        .order_by(distance.asc(), Track.id.asc())
        .limit(limit)
    ).all()
    return AiSimilarResponse(
        items=[
            AiSimilarItem(track=TrackResponse.from_catalog(track, credit), score=1 - float(value))
            for track, credit, value in rows
        ],
        limit=limit,
        model_version=release.version,
    )
