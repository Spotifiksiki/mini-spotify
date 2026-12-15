"""Схемы запросов и ответов для событий прослушивания из docs/openapi.yaml."""
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


EventType = Literal["skipped", "listened", "completed"]


class ListeningEventWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    track_id: UUID
    event_type: EventType
    position_ms: int = Field(ge=0)
    played_ms: int = Field(ge=1)
    listen_ratio: float = Field(ge=0, le=1, allow_inf_nan=False)
    client_event_id: UUID


class ListeningEventResponse(ListeningEventWrite):
    model_config = ConfigDict(extra="forbid", from_attributes=True)

    id: UUID
    occurred_at: datetime


class ListeningEventPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[ListeningEventResponse]
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    total: int = Field(ge=0)
