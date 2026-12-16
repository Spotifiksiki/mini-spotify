"""User-isolated hybrid ranking with exact CLAP vectors and MMR diversity."""

import math
from datetime import UTC, datetime, timedelta
from uuid import UUID

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.favorite import Favorite
from app.models.listening_event import ListeningEvent
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track, TrackLicense
from app.models.track_embedding import EmbeddingRelease, TrackEmbedding
from app.schemas.ai import ForYouResponse
from app.schemas.track import TrackResponse
from app.services.user_profile import Interaction, ProfileWeights, build_profile


def cosine(left: list[float] | tuple[float, ...], right: list[float] | tuple[float, ...]) -> float:
    return math.fsum(a * b for a, b in zip(left, right, strict=True))


def mmr_rank(
    candidates: list[UUID], relevance: dict[UUID, float], vectors: dict[UUID, list[float]],
    limit: int, diversity_lambda: float,
) -> list[UUID]:
    ids = sorted(set(candidates))
    if not ids:
        return []
    matrix = np.asarray([vectors[track_id] for track_id in ids], dtype=np.float32)
    similarities = (matrix @ matrix.T + 1) / 2
    relevance_values = np.asarray([relevance[track_id] for track_id in ids], dtype=np.float64)
    redundancy = np.zeros(len(ids), dtype=np.float64)
    remaining = set(range(len(ids)))
    selected: list[UUID] = []
    while remaining and len(selected) < limit:
        scores = diversity_lambda * relevance_values - (1 - diversity_lambda) * redundancy
        chosen = min(remaining, key=lambda index: (-scores[index], ids[index]))
        selected.append(ids[chosen])
        remaining.remove(chosen)
        redundancy = np.maximum(redundancy, similarities[:, chosen])
    return selected


def for_you(db: Session, user_id: UUID, limit: int, now: datetime | None = None) -> ForYouResponse:
    now = now or datetime.now(UTC)
    if now.tzinfo is None:
        raise ValueError("now must be timezone aware")
    now = now.astimezone(UTC)
    release = db.scalar(select(EmbeddingRelease).where(EmbeddingRelease.active.is_(True)))
    if release is None:
        raise RuntimeError("No active embedding release")

    rows = db.execute(
        select(Track, TrackLicense, TrackEmbedding.embedding)
        .join(TrackEmbedding, TrackEmbedding.track_id == Track.id)
        .join(TrackLicense, TrackLicense.track_id == Track.id)
        .where(TrackEmbedding.embedding_version == release.version)
        .order_by(Track.id)
        .limit(5001)
    ).all()
    if len(rows) > 5000:
        raise RuntimeError("Exact in-memory reranking limit exceeded")
    vectors = {track.id: vector for track, _, vector in rows}
    responses = {track.id: TrackResponse.from_catalog(track, credit) for track, credit, _ in rows}
    if not vectors:
        return ForYouResponse(items=[], limit=limit, model_version=release.version,
                              strategy="cold_start", fallback_reason="no_embeddings")

    favorites = db.scalars(select(Favorite.track_id).where(Favorite.user_id == user_id)).all()
    playlist_tracks = db.scalars(
        select(PlaylistTrack.track_id).join(Playlist, Playlist.id == PlaylistTrack.playlist_id)
        .where(Playlist.owner_id == user_id).distinct()
    ).all()
    events = db.scalars(
        select(ListeningEvent)
        .where(
            ListeningEvent.user_id == user_id,
            ListeningEvent.occurred_at <= now,
            ListeningEvent.occurred_at >= now - timedelta(days=180),
        )
        .order_by(ListeningEvent.occurred_at.desc(), ListeningEvent.id.asc())
        .limit(2000)
    ).all()
    interactions = [Interaction(track_id, "favorite") for track_id in favorites]
    interactions.extend(Interaction(track_id, "playlist") for track_id in playlist_tracks)
    interactions.extend(Interaction(event.track_id, event.event_type, event.occurred_at) for event in events)
    weights = ProfileWeights(
        favorite=settings.ai_favorite_weight, playlist=settings.ai_playlist_weight,
        completed=settings.ai_completed_weight, listened=settings.ai_listened_weight,
        skipped=settings.ai_skipped_weight, half_life_days=settings.ai_half_life_days,
        negative_lambda=settings.ai_negative_lambda,
    )
    profile = build_profile(vectors, interactions, now, weights)

    popular_rows = db.execute(
        select(ListeningEvent.track_id, func.count(ListeningEvent.id))
        .where(
            ListeningEvent.event_type == "completed",
            ListeningEvent.occurred_at >= now - timedelta(days=7),
            ListeningEvent.occurred_at <= now,
        )
        .group_by(ListeningEvent.track_id)
        .order_by(func.count(ListeningEvent.id).desc(), ListeningEvent.track_id.asc())
        .limit(5000)
    ).all()
    popularity = {track_id: int(count) for track_id, count in popular_rows}

    if profile.vector is None:
        ranked = sorted(vectors, key=lambda track_id: (-popularity.get(track_id, 0), track_id))
        return ForYouResponse(
            items=[responses[track_id] for track_id in ranked[:limit]], limit=limit,
            model_version=release.version, strategy="cold_start", fallback_reason="no_positive_signals",
        )

    audio_score = {track_id: cosine(profile.vector, vector) for track_id, vector in vectors.items()}
    audio_top = sorted(vectors, key=lambda track_id: (-audio_score[track_id], track_id))[:160]
    popular_top = [track_id for track_id, _ in popular_rows if track_id in vectors][:40]
    neighbors = []
    for seed_id in profile.positive_track_ids[:3]:
        neighbors.extend(sorted(
            (track_id for track_id in vectors if track_id != seed_id),
            key=lambda track_id: (-cosine(vectors[seed_id], vectors[track_id]), track_id),
        )[:20])
    candidates = list(dict.fromkeys([*audio_top, *popular_top, *neighbors]))[:240]
    maximum_popularity = max(popularity.values(), default=0)
    relevance = {}
    for track_id in candidates:
        audio = (audio_score[track_id] + 1) / 2
        popular = (math.log1p(popularity.get(track_id, 0)) / math.log1p(maximum_popularity)
                   if maximum_popularity else 0)
        if profile.skip_penalties:
            behavior = 1 - profile.skip_penalties.get(track_id, 0)
            relevance[track_id] = 0.75 * audio + 0.15 * behavior + 0.10 * popular
        else:
            relevance[track_id] = 0.85 * audio + 0.15 * popular
    ranked = mmr_rank(candidates, relevance, vectors, limit, settings.ai_mmr_lambda)
    return ForYouResponse(
        items=[responses[track_id] for track_id in ranked], limit=limit,
        model_version=release.version, strategy="hybrid_mmr",
    )
