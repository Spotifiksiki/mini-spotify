from typing import Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema

from app.schemas.track import TrackResponse



class PlaylistWrite(BaseModel):
    # Запрещаем поля, не предусмотренные контрактом.
    model_config = ConfigDict(extra="forbid")

    # Название по действующему OpenAPI: непустая строка.
    name: str = Field(min_length=1)

    # Видимость плейлиста.
    visibility: Literal["private", "public"]

class PlaylistPatch(BaseModel):
    # Запрещаем поля, не предусмотренные контрактом OpenAPI.
    model_config = ConfigDict(extra="forbid", json_schema_extra={"minProperties": 1})

    # При редактировании можно передать только название.
    name: str | SkipJsonSchema[None] = Field(
        default_factory=lambda: None,
        min_length=1,
    )

    # Или только видимость плейлиста.
    visibility: Literal["private", "public"] | SkipJsonSchema[None] = Field(
        default_factory=lambda: None
    )


    @model_validator(mode="before")
    @classmethod
    def validate_changes(cls, data: Any) -> Any:
        # Проверяем переданные данные до создания модели.
        if isinstance(data, dict):
            fields = ("name", "visibility")

            # Запрос должен изменять хотя бы одно поле.
            if not any(field in data for field in fields):
                raise ValueError("Укажите хотя бы одно поле для изменения")

            # В OpenAPI явное значение null не разрешено.
            if any(field in data and data[field] is None for field in fields):
                raise ValueError("Поля не могут содержать null")

        return data


class PlaylistTrackWrite(BaseModel):
    # Запрещаем дополнительные поля.
    model_config = ConfigDict(extra="forbid")

    # Идентификатор добавляемого трека.
    track_id: UUID


class PlaylistOrderWrite(BaseModel):
    # Запрещаем дополнительные поля.
    model_config = ConfigDict(extra="forbid")

    # Новый порядок идентификаторов треков.
    track_ids: list[UUID] = Field(json_schema_extra={"uniqueItems": True})

    @field_validator("track_ids")
    @classmethod
    def validate_unique_tracks(cls, value: list[UUID]) -> list[UUID]:
        # Один и тот же трек не должен повторяться в списке.
        if len(value) != len(set(value)):
            raise ValueError("Список содержит повторяющиеся треки")

        return value


class PlaylistOwner(BaseModel):
    # Запрещаем передачу полей, которых нет в OpenAPI.
    model_config = ConfigDict(extra="forbid")

    # Уникальный идентификатор владельца плейлиста.
    id: UUID

    # Публичное имя пользователя.
    login: str = Field(min_length=1, max_length=50)


class PlaylistResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    owner_id: UUID
    owner: PlaylistOwner
    name: str
    visibility: Literal["private", "public"]
    cover_url: str | None
    tracks: list[TrackResponse]


class PlaylistPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[PlaylistResponse]
    page: int
    page_size: int
    total: int
