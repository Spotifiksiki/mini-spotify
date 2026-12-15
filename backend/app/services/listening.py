"""Транзакционная запись событий и однозначное определение типа прослушивания."""
import hashlib
import json
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.api.errors import ApiProblem
from app.models.listening_event import ListeningEvent
from app.models.track import Track
from app.schemas.listening import ListeningEventWrite


def classify_event(played_ms: int, duration_ms: int) -> str:
    """Сначала проверяем completed, затем listened, избегая дробных порогов."""
    if duration_ms <= 0 or played_ms <= 0 or played_ms > duration_ms:
        raise ValueError("Invalid unique playback duration")
    if played_ms * 10 >= duration_ms * 7:
        return "completed"
    if played_ms >= 10_000 and played_ms * 10 >= duration_ms:
        return "listened"
    return "skipped"


def _invalid() -> None:
    raise ApiProblem(422, "validation_error", "Invalid request data")


def validate_event(payload: ListeningEventWrite, duration_ms: int) -> None:
    if payload.played_ms > duration_ms or payload.position_ms > duration_ms:
        _invalid()
    if payload.event_type != classify_event(payload.played_ms, duration_ms):
        _invalid()
    expected_ratio = payload.played_ms / duration_ms
    if abs(payload.listen_ratio - expected_ratio) > 1e-6:
        _invalid()


def _event_hash(payload: ListeningEventWrite) -> str:
    """Хеш исходных полей, не зависящий от округления в PostgreSQL."""
    canonical = json.dumps(
        payload.model_dump(mode="json"),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _same_event(event: ListeningEvent, payload: ListeningEventWrite) -> bool:
    return event.request_hash == _event_hash(payload)


def _existing_or_conflict(
    event: ListeningEvent, payload: ListeningEventWrite,
) -> ListeningEvent:
    if not _same_event(event, payload):
        raise ApiProblem(
            409, "conflict", "Event ID is already used for another event",
        )
    return event


def record_event(
    db: Session, user_id: UUID, payload: ListeningEventWrite,
) -> tuple[ListeningEvent, bool]:
    """Создаём итоговое событие либо возвращаем ранее сохранённое при повторе.

    Уникальное ограничение PostgreSQL и ON CONFLICT защищают от дубликатов
    в том числе при одновременных повторных запросах клиента.
    """
    request_hash = _event_hash(payload)
    lookup = (
        select(ListeningEvent)
        .where(
            ListeningEvent.user_id == user_id,
            ListeningEvent.client_event_id == payload.client_event_id,
        )
    )
    existing = db.scalar(lookup)
    if existing is not None:
        return _existing_or_conflict(existing, payload), False

    duration_ms = db.scalar(
        select(Track.duration_ms)
        .where(Track.id == payload.track_id)
        .with_for_update(read=True, key_share=True)
    )
    if duration_ms is None:
        raise ApiProblem(404, "not_found", "Resource not found")
    validate_event(payload, duration_ms)

    event_id = db.scalar(
        insert(ListeningEvent)
        .values(
            user_id=user_id,
            track_id=payload.track_id,
            event_type=payload.event_type,
            position_ms=payload.position_ms,
            played_ms=payload.played_ms,
            # Храним долю с четырьмя десятичными знаками по архитектуре.
            listen_ratio=(
                Decimal(payload.played_ms) / Decimal(duration_ms)
            ).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP),
            request_hash=request_hash,
            client_event_id=payload.client_event_id,
        )
        .on_conflict_do_nothing(
            constraint="uq_listening_events_user_client_event",
        )
        .returning(ListeningEvent.id)
    )
    if event_id is not None:
        event = db.get(ListeningEvent, event_id)
        db.commit()
        return event, True

    # Параллельный запрос уже сохранил событие с теми же user_id и client_event_id.
    event = db.scalar(lookup)
    if event is None:
        raise RuntimeError("Idempotency winner was not visible")
    return _existing_or_conflict(event, payload), False


def list_history(
    db: Session, user_id: UUID, page: int, page_size: int,
) -> tuple[list[ListeningEvent], int]:
    total = db.scalar(
        select(func.count()).select_from(ListeningEvent)
        .where(ListeningEvent.user_id == user_id)
    ) or 0
    # При огромном номере страницы избегаем переполнения BIGINT в OFFSET.
    if (page - 1) * page_size >= total:
        return [], total
    events = list(
        db.scalars(
            select(ListeningEvent)
            .where(ListeningEvent.user_id == user_id)
            .order_by(
                ListeningEvent.occurred_at.desc(),
                ListeningEvent.id.asc(),
            )
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return events, total
