"""Проверки утверждённых порогов OpenAPI без подключения к базе данных."""
from uuid import uuid4

import pytest

from app.api.errors import ApiProblem
from app.schemas.listening import ListeningEventWrite
from app.services.listening import classify_event, validate_event


@pytest.mark.parametrize(
    "duration_ms,played_ms,expected",
    [
        (100_000, 1, "skipped"),
        (100_000, 9_999, "skipped"),
        (100_000, 10_000, "listened"),
        (100_000, 69_999, "listened"),
        (100_000, 70_000, "completed"),
        (100_000, 100_000, "completed"),
        (200_000, 10_000, "skipped"),
        (200_000, 19_999, "skipped"),
        (200_000, 20_000, "listened"),
        (200_000, 140_000, "completed"),
        (9_000, 6_299, "skipped"),
        (9_000, 6_300, "completed"),
        (14_000, 9_800, "completed"),
        (1, 1, "completed"),
    ],
)
def test_classification_thresholds(duration_ms, played_ms, expected):
    assert classify_event(played_ms, duration_ms) == expected


@pytest.mark.parametrize("duration_ms,played_ms", [(0, 1), (100, 0), (100, 101)])
def test_classification_rejects_impossible_values(duration_ms, played_ms):
    with pytest.raises(ValueError):
        classify_event(played_ms, duration_ms)


def valid_payload(**changes):
    values = {
        "track_id": uuid4(),
        "event_type": "listened",
        "position_ms": 10_000,
        "played_ms": 10_000,
        "listen_ratio": 0.1,
        "client_event_id": uuid4(),
    }
    values.update(changes)
    return ListeningEventWrite(**values)


def test_validate_accepts_valid_seek_position():
    # Перемотка меняет конечную позицию, но не увеличивает уникальное время прослушивания.
    validate_event(valid_payload(position_ms=70_000), 100_000)


@pytest.mark.parametrize(
    "changes",
    [
        {"played_ms": 100_001},
        {"position_ms": 100_001},
        {"event_type": "completed"},
        {"listen_ratio": 0.11},
    ],
)
def test_validate_rejects_inconsistent_report(changes):
    with pytest.raises(ApiProblem) as exc:
        validate_event(valid_payload(**changes), 100_000)
    assert exc.value.status == 422
    assert exc.value.code == "validation_error"
