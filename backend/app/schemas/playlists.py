from typing import Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)



class PlaylistWrite(BaseModel):
    # Запрещаем поля, не предусмотренные контрактом.
    model_config = ConfigDict(extra="forbid")

    # Название: от 1 до 100 символов.
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")

    # Видимость плейлиста.
    visibility: Literal["private", "public"]

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        # Название не должно состоять только из пробелов.
        if not value.strip():
            raise ValueError(
                "Название не может состоять только из пробелов"
            )

        return value


class PlaylistPatch(BaseModel):
    # Запрещаем поля, не предусмотренные контрактом OpenAPI.
    model_config = ConfigDict(extra="forbid", json_schema_extra={"minProperties": 1})

    # При редактировании можно передать только название.
    name: str = Field(
        default_factory=lambda: None,
        min_length=1,
        max_length=100,
        pattern=r"\S",
    )

    # Или только видимость плейлиста.
    visibility: Literal["private", "public"] = Field(default_factory=lambda: None)


    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        # Запрещаем названия только из пробельных символов.
        if not value.strip():
            raise ValueError(
                "Название не может состоять только из пробелов"
            )

        return value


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
    track_ids: list[UUID]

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
