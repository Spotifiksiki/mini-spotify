"""Response schema for the optional AI discovery extension."""

from pydantic import BaseModel, ConfigDict

from app.schemas.track import TrackResponse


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
