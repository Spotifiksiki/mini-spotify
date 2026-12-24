"""Response schema for the optional AI discovery extension."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.track import TrackResponse


class AiCapabilities(BaseModel):
    """Configured features; inference requests still report runtime outages."""

    model_config = ConfigDict(extra="forbid")

    similarity: bool
    search: bool
    for_you: bool


class AiUnavailableError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Literal["ai_unavailable"]
    message: str = Field(min_length=1)


class AiSimilarItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    track: TrackResponse
    score: float


class AiSimilarResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AiSimilarItem]
    limit: int
    model_version: str
    strategy: str = "audio_similarity"


class ForYouResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[TrackResponse]
    limit: int
    model_version: str
    strategy: str
    fallback_reason: str | None = None


class AiSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=500)
    limit: int = Field(default=20, ge=1, le=100)

    @field_validator("query", mode="before")
    @classmethod
    def strip_query(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class AiSearchResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AiSimilarItem]
    model_version: str
    strategy: str = "text_audio_similarity"
