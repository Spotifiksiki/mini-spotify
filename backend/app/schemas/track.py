"""Public catalog schemas shared with the import compatibility layer."""
from uuid import UUID

from pydantic import BaseModel, ConfigDict, PositiveInt

from app.models.track import Track, TrackLicense


class TrackAttribution(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    creator: str
    source_url: str
    license: str
    license_url: str | None = None


class TrackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: UUID
    title: str
    artist: str
    album: str
    genre: str
    duration_ms: PositiveInt
    cover_url: str | None
    attribution: TrackAttribution

    @classmethod
    def from_catalog(cls, track: Track, credit: TrackLicense) -> "TrackResponse":
        if track.id != credit.track_id:
            raise ValueError("Attribution belongs to a different track")
        return cls(
            id=track.id,
            title=track.title,
            artist=track.artist,
            album=track.album,
            genre=track.genre,
            duration_ms=track.duration_ms,
            cover_url=track.cover_url,
            attribution=TrackAttribution.model_validate(credit),
        )


class TrackPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[TrackResponse]
    page: int
    page_size: int
    total: int
