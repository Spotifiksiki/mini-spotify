"""Pure, deterministic CLAP user profile computation from real interactions."""

import math
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID


@dataclass(frozen=True)
class ProfileWeights:
    favorite: float = 3.0
    playlist: float = 2.0
    completed: float = 1.5
    listened: float = 0.5
    skipped: float = 1.0
    half_life_days: float = 30.0
    negative_lambda: float = 0.25


@dataclass(frozen=True)
class Interaction:
    track_id: UUID
    kind: str
    occurred_at: datetime | None = None


@dataclass(frozen=True)
class UserProfile:
    vector: tuple[float, ...] | None
    skip_penalties: dict[UUID, float]
    positive_track_ids: tuple[UUID, ...]


def unit(vector: list[float] | tuple[float, ...]) -> tuple[float, ...] | None:
    norm = math.sqrt(math.fsum(value * value for value in vector))
    if not math.isfinite(norm) or norm < 1e-10:
        return None
    return tuple(value / norm for value in vector)


def build_profile(
    vectors: dict[UUID, list[float]], interactions: list[Interaction], now: datetime,
    weights: ProfileWeights = ProfileWeights(),
) -> UserProfile:
    if now.tzinfo is None:
        raise ValueError("now must be timezone aware")
    now = now.astimezone(UTC)
    persistent: dict[UUID, float] = {}
    positive_events: dict[UUID, float] = {}
    negative_events: dict[UUID, float] = {}
    recent_positive: list[tuple[datetime, UUID]] = []
    for signal in interactions:
        if signal.track_id not in vectors:
            continue
        if signal.kind in {"favorite", "playlist"}:
            amount = weights.favorite if signal.kind == "favorite" else weights.playlist
            persistent[signal.track_id] = min(5.0, persistent.get(signal.track_id, 0) + amount)
            continue
        if signal.occurred_at is None or signal.occurred_at.tzinfo is None:
            continue
        timestamp = signal.occurred_at.astimezone(UTC)
        if timestamp > now:
            continue
        age_days = (now - timestamp).total_seconds() / 86_400
        decay = math.exp(-math.log(2) * age_days / weights.half_life_days)
        if signal.kind in {"completed", "listened"}:
            amount = weights.completed if signal.kind == "completed" else weights.listened
            positive_events[signal.track_id] = min(
                3.0, positive_events.get(signal.track_id, 0) + amount * decay
            )
            recent_positive.append((timestamp, signal.track_id))
        elif signal.kind == "skipped":
            negative_events[signal.track_id] = min(
                2.0, negative_events.get(signal.track_id, 0) + weights.skipped * decay
            )

    dimension = len(next(iter(vectors.values()))) if vectors else 0
    positive = [0.0] * dimension
    negative = [0.0] * dimension
    positive_ids = set(persistent) | set(positive_events)
    for track_id in positive_ids:
        amount = min(7.0, persistent.get(track_id, 0) + positive_events.get(track_id, 0))
        for index, value in enumerate(vectors[track_id]):
            positive[index] += amount * value
    for track_id, amount in negative_events.items():
        for index, value in enumerate(vectors[track_id]):
            negative[index] += amount * value
    positive_unit = unit(positive)
    if positive_unit is None:
        return UserProfile(None, {key: value / 2 for key, value in negative_events.items()}, ())
    negative_unit = unit(negative)
    raw = [
        value - weights.negative_lambda * (negative_unit[index] if negative_unit else 0)
        for index, value in enumerate(positive_unit)
    ]
    ranked_recent = [track_id for _, track_id in sorted(recent_positive, key=lambda item: (-item[0].timestamp(), item[1]))]
    unique_recent = list(dict.fromkeys(ranked_recent))
    other_positive = sorted(positive_ids - set(unique_recent))
    return UserProfile(
        unit(raw), {key: value / 2 for key, value in negative_events.items()},
        tuple(unique_recent + other_positive),
    )
