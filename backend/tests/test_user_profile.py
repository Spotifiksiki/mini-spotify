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


def test_listen_ratio_scales_signals_within_event_type():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    favorite, completed = uuid4(), uuid4()
    vectors = {favorite: [1.0, 0.0], completed: [0.0, 1.0]}
    lower = build_profile(vectors, [Interaction(favorite, "favorite"),
                                    Interaction(completed, "completed", now, 0.7)], now)
    higher = build_profile(vectors, [Interaction(favorite, "favorite"),
                                     Interaction(completed, "completed", now, 1.0)], now)
    assert lower.vector is not None and higher.vector is not None
    assert higher.vector[1] > lower.vector[1]
    with pytest.raises(ValueError, match="listen_ratio"):
        build_profile(vectors, [Interaction(completed, "completed", now, 1.1)], now)


def test_old_skip_is_weaker_than_multiple_recent_skips_after_normalization():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    liked, skipped = uuid4(), uuid4()
    vectors = {liked: [1.0, 0.0], skipped: [0.0, 1.0]}
    positive = [Interaction(liked, "favorite")]
    old = build_profile(vectors, positive + [Interaction(skipped, "skipped", now - timedelta(days=150), 0.05)], now)
    recent = build_profile(vectors, positive + [Interaction(skipped, "skipped", now, 0.05)] * 5, now)
    assert old.vector is not None and recent.vector is not None
    assert 0 > old.vector[1] > recent.vector[1]
    assert old.skip_penalties[skipped] < recent.skip_penalties[skipped]


def test_signal_order_does_not_change_floating_point_profile():
    now = datetime(2026, 12, 16, tzinfo=UTC)
    first, second = uuid4(), uuid4()
    vectors = {first: [0.8, 0.6], second: [0.6, -0.8]}
    interactions = [Interaction(first, "favorite"), Interaction(second, "playlist")]
    interactions += [Interaction(first, "completed", now - timedelta(days=day), 0.7 + day / 1000)
                     for day in (1, 7, 15, 30)]
    interactions += [Interaction(second, "skipped", now - timedelta(days=day), 0.05)
                     for day in (2, 5, 40)]
    assert build_profile(vectors, interactions, now) == build_profile(vectors, list(reversed(interactions)), now)
