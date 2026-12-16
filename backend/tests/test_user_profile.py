"""Synthetic interaction tests for the pure personalization math."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from app.services.ai_for_you import mmr_rank
from app.services.user_profile import Interaction, build_profile


def test_profile_uses_positive_signals_and_recency():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    first, second = uuid4(), uuid4()
    vectors = {first: [1.0, 0.0], second: [0.0, 1.0]}
    profile = build_profile(vectors, [
        Interaction(first, "favorite"),
        Interaction(second, "completed", now - timedelta(days=30)),
    ], now)
    assert profile.vector is not None
    assert profile.vector[0] > profile.vector[1] > 0
    assert profile.positive_track_ids[0] == second


def test_future_events_and_negative_only_trigger_cold_start():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    first = uuid4()
    profile = build_profile({first: [1.0, 0.0]}, [
        Interaction(first, "skipped", now),
        Interaction(first, "completed", now + timedelta(hours=1)),
    ], now)
    assert profile.vector is None
    assert profile.skip_penalties[first] == 0.5


def test_repeated_events_are_capped_and_skips_cannot_dominate():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    first, second = uuid4(), uuid4()
    vectors = {first: [1.0, 0.0], second: [0.0, 1.0]}
    interactions = [Interaction(first, "favorite")]
    interactions.extend(Interaction(second, "completed", now) for _ in range(100))
    interactions.extend(Interaction(first, "skipped", now) for _ in range(100))
    profile = build_profile(vectors, interactions, now)
    assert profile.vector is not None
    assert profile.vector[0] > 0
    assert profile.skip_penalties[first] == 1


def test_mmr_diversifies_after_first_relevant_track():
    first, similar, different = uuid4(), uuid4(), uuid4()
    vectors = {first: [1.0, 0.0], similar: [0.999, 0.0447], different: [0.0, 1.0]}
    relevance = {first: 0.9, similar: 0.89, different: 0.85}
    assert mmr_rank(list(vectors), relevance, vectors, 2, 0.85) == [first, different]


def test_profile_requires_timezone_aware_now():
    with pytest.raises(ValueError):
        build_profile({}, [], datetime(2026, 12, 16))
