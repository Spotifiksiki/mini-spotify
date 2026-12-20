"""Deterministic recommendations from PostgreSQL aggregates."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, aliased, selectinload
from sqlalchemy.sql.selectable import FromClause

from app.models.listening_event import ListeningEvent
from app.models.playlist import Playlist
from app.models.playlist_track import PlaylistTrack
from app.models.track import Track
from app.schemas.track import TrackPage, TrackResponse


def popular_ranking_query(events: FromClause, now: datetime) -> Select[tuple[UUID, int]]:
    """Rank distinct completions in the inclusive seven-day window."""
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    now = now.astimezone(UTC)
    return (
        select(
            events.c.track_id.label("track_id"),
            func.count(func.distinct(events.c.id)).label("score"),
        )
        .where(
            events.c.event_type == "completed",
            events.c.occurred_at >= now - timedelta(hours=168),
            events.c.occurred_at <= now,
        )
        .group_by(events.c.track_id)
        .order_by(func.count(func.distinct(events.c.id)).desc(), events.c.track_id.asc())
    )


def popular_tracks(db: Session, page: int, page_size: int) -> TrackPage:
    ranked = popular_ranking_query(ListeningEvent.__table__, datetime.now(UTC)).order_by(None).subquery()
    total = db.scalar(select(func.count()).select_from(ranked)) or 0
    offset = (page - 1) * page_size
    if offset >= total:
        return TrackPage(items=[], page=page, page_size=page_size, total=total)
    tracks = db.scalars(
        select(Track)
        .join(ranked, Track.id == ranked.c.track_id)
        .options(selectinload(Track.attribution))
        .order_by(ranked.c.score.desc(), Track.id.asc())
        .offset(offset)
        .limit(page_size)
    )
    return TrackPage(
        items=[TrackResponse.model_validate(track) for track in tracks],
        page=page, page_size=page_size, total=total,
    )


def similar_tracks(db: Session, source_id: UUID, page: int, page_size: int) -> TrackPage | None:
    if db.get(Track, source_id) is None:
        return None

    source = aliased(PlaylistTrack)
    candidate = aliased(PlaylistTrack)
    ranked = (
        select(
            candidate.track_id.label("track_id"),
            func.count(func.distinct(Playlist.id)).label("score"),
        )
        .select_from(source)
        .join(Playlist, Playlist.id == source.playlist_id)
        .join(candidate, candidate.playlist_id == source.playlist_id)
        .where(
            source.track_id == source_id,
            candidate.track_id != source_id,
            Playlist.visibility == "public",
        )
        .group_by(candidate.track_id)
        .subquery()
    )
    total = db.scalar(select(func.count()).select_from(ranked)) or 0
    offset = (page - 1) * page_size
    if offset >= total:
        return TrackPage(items=[], page=page, page_size=page_size, total=total)
    tracks = db.scalars(
        select(Track)
        .join(ranked, Track.id == ranked.c.track_id)
        .options(selectinload(Track.attribution))
        .order_by(ranked.c.score.desc(), Track.id.asc())
        .offset(offset)
        .limit(page_size)
    ).all()
    return TrackPage(
        items=[TrackResponse.model_validate(track) for track in tracks],
        page=page,
        page_size=page_size,
        total=total,
    )
