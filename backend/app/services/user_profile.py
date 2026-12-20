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
    listen_ratio: float | None = None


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
    persistent_terms: dict[UUID, list[float]] = {}
    positive_terms: dict[UUID, list[float]] = {}
    negative_terms: dict[UUID, list[float]] = {}
    recent_positive: list[tuple[datetime, UUID]] = []
    for signal in interactions:
        if signal.track_id not in vectors:
            continue
        ratio = signal.listen_ratio
        if ratio is not None and (not math.isfinite(ratio) or not 0 <= ratio <= 1):
            raise ValueError("listen_ratio must be between zero and one")
        if signal.kind in {"favorite", "playlist"}:
            amount = weights.favorite if signal.kind == "favorite" else weights.playlist
            persistent_terms.setdefault(signal.track_id, []).append(amount)
            continue
        if signal.occurred_at is None or signal.occurred_at.tzinfo is None:
            continue
        timestamp = signal.occurred_at.astimezone(UTC)
        if timestamp > now:
            continue
        age_days = (now - timestamp).total_seconds() / 86_400
        decay = math.exp(-math.log(2) * age_days / weights.half_life_days)
        if signal.kind in {"completed", "listened"}:
            base = weights.completed if signal.kind == "completed" else weights.listened
            positive_terms.setdefault(signal.track_id, []).append(base * decay * (ratio if ratio is not None else 1))
            recent_positive.append((timestamp, signal.track_id))
        elif signal.kind == "skipped":
            negative_terms.setdefault(signal.track_id, []).append(
                weights.skipped * decay * (1 - ratio if ratio is not None else 1)
            )

    persistent = {key: min(5.0, math.fsum(sorted(terms))) for key, terms in persistent_terms.items()}
    positive_events = {key: min(3.0, math.fsum(sorted(terms))) for key, terms in positive_terms.items()}
    negative_events = {key: min(2.0, math.fsum(sorted(terms))) for key, terms in negative_terms.items()}
    dimension = len(next(iter(vectors.values()))) if vectors else 0
    positive_ids = set(persistent) | set(positive_events)
    sorted_positive_ids = sorted(positive_ids)
    sorted_negative_ids = sorted(negative_events)
    positive_amounts = {key: min(7.0, math.fsum((persistent.get(key, 0), positive_events.get(key, 0))))
                        for key in positive_ids}
    positive = [math.fsum(positive_amounts[key] * vectors[key][index] for key in sorted_positive_ids)
                for index in range(dimension)]
    negative = [math.fsum(negative_events[key] * vectors[key][index] for key in sorted_negative_ids)
                for index in range(dimension)]
    positive_unit = unit(positive)
    if positive_unit is None:
        return UserProfile(None, {key: value / 2 for key, value in negative_events.items()}, ())
    negative_unit = unit(negative)
    positive_norm = math.sqrt(math.fsum(value * value for value in positive))
    negative_norm = math.sqrt(math.fsum(value * value for value in negative))
    relative_negative_strength = min(1.0, negative_norm / positive_norm)
    raw = [
        value - weights.negative_lambda * relative_negative_strength
        * (negative_unit[index] if negative_unit else 0)
        for index, value in enumerate(positive_unit)
    ]
    ranked_recent = [track_id for _, track_id in sorted(recent_positive, key=lambda item: (-item[0].timestamp(), item[1]))]
    unique_recent = list(dict.fromkeys(ranked_recent))
    other_positive = sorted(positive_ids - set(unique_recent))
    return UserProfile(
        unit(raw), {key: value / 2 for key, value in negative_events.items()},
        tuple(unique_recent + other_positive),
    )
