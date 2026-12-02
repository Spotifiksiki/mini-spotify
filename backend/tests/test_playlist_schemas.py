
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.playlists import (
    PlaylistOrderWrite,
    PlaylistOwner,
    PlaylistPatch,
    PlaylistTrackWrite,
    PlaylistWrite,
)


def test_playlist_write_valid():
    # Корректное создание приватного плейлиста.
    playlist = PlaylistWrite(
        name="Моя музыка",
        visibility="private",
    )

    assert playlist.name == "Моя музыка"
    assert playlist.visibility == "private"


@pytest.mark.parametrize(
    "data",
    [
        {"name": "", "visibility": "private"},
        {"name": "Музыка", "visibility": "hidden"},
        {"name": "Музыка"},
        {"visibility": "public"},
        {"name": "Музыка", "visibility": "public", "unknown": 123},
    ],
)
def test_playlist_write_invalid(data):
    # Некорректные данные должны отклоняться.
    with pytest.raises(ValidationError):
        PlaylistWrite.model_validate(data)


@pytest.mark.parametrize(
    "data",
    [
        {"name": "Новое название"},
        {"visibility": "public"},
        {"name": "Музыка", "visibility": "private"},
    ],
)
def test_playlist_patch_valid(data):
    # Проверяем частичное обновление плейлиста.
    playlist = PlaylistPatch.model_validate(data)

    assert playlist.model_dump(exclude_unset=True) == data


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"name": ""},
        {"name": None},
        {"visibility": None},
        {"visibility": "hidden"},
        {"name": "Музыка", "unknown": 123},
    ],
)
def test_playlist_patch_invalid(data):
    # Запрещаем пустые и некорректные изменения.
    with pytest.raises(ValidationError):
        PlaylistPatch.model_validate(data)


def test_playlist_patch_json_schema_matches_validation():
    schema = PlaylistPatch.model_json_schema()

    assert schema.get("required", []) == []
    assert schema["additionalProperties"] is False
    assert schema["minProperties"] == 1
    assert schema["properties"]["name"]["type"] == "string"
    assert schema["properties"]["visibility"]["type"] == "string"
    assert "default" not in schema["properties"]["name"]
    assert "default" not in schema["properties"]["visibility"]

    assert PlaylistPatch.model_validate({"name": "Новое"}).model_dump(
        exclude_unset=True
    ) == {"name": "Новое"}

    for data in ({"name": None}, {"visibility": None}, {}):
        with pytest.raises(ValidationError):
            PlaylistPatch.model_validate(data)


def test_playlist_track_write_valid():
    # Добавляем трек по корректному UUID.
    track_id = uuid4()

    result = PlaylistTrackWrite(track_id=str(track_id))

    assert result.track_id == track_id


@pytest.mark.parametrize(
    "data",
    [
        {"track_id": "invalid-uuid"},
        {},
        {"track_id": str(uuid4()), "unknown": 123},
    ],
)
def test_playlist_track_write_invalid(data):
    # Проверяем некорректные идентификаторы и лишние поля.
    with pytest.raises(ValidationError):
        PlaylistTrackWrite.model_validate(data)


def test_playlist_order_write_valid():
    # Порядок треков должен сохраняться.
    first_track = uuid4()
    second_track = uuid4()

    result = PlaylistOrderWrite(
        track_ids=[str(second_track), str(first_track)]
    )

    assert result.track_ids == [second_track, first_track]


def test_playlist_order_write_empty():
    # Контракт OpenAPI разрешает пустой список.
    result = PlaylistOrderWrite(track_ids=[])

    assert result.track_ids == []


@pytest.mark.parametrize(
    "data",
    [
        {"track_ids": ["invalid-uuid"]},
        {"track_ids": [str(uuid4())], "unknown": 123},
        {},
    ],
)
def test_playlist_order_write_invalid(data):
    # Проверяем формат UUID и обязательность списка.
    with pytest.raises(ValidationError):
        PlaylistOrderWrite.model_validate(data)


def test_playlist_order_write_duplicates():
    # Один трек не должен повторяться в списке.
    track_id = uuid4()

    with pytest.raises(ValidationError):
        PlaylistOrderWrite(
            track_ids=[str(track_id), str(track_id)]
        )



def test_playlist_owner_valid():
    # Проверяем корректные публичные данные владельца.
    user_id = uuid4()

    owner = PlaylistOwner(
        id=str(user_id),
        login="music_fan",
    )

    assert owner.id == user_id
    assert owner.login == "music_fan"
    assert set(owner.model_dump().keys()) == {"id", "login"}


@pytest.mark.parametrize(
    "data",
    [
        {"login": "music_fan"},
        {"id": str(uuid4())},
        {"id": str(uuid4()), "login": ""},
        {"id": str(uuid4()), "login": "a" * 51},
        {"id": "invalid-uuid", "login": "music_fan"},
        {
            "id": str(uuid4()),
            "login": "music_fan",
            "email": "user@example.com",
        },
    ],
)

def test_playlist_owner_invalid(data):
    # Отклоняем отсутствующие, некорректные и лишние поля.
    with pytest.raises(ValidationError):
        PlaylistOwner.model_validate(data)



@pytest.mark.parametrize(
    "name",
    [
        "   ",       # Название только из пробелов.
        "A" * 101,   # Название длиннее 100 символов.
    ],
)
@pytest.mark.parametrize(
    "schema_class,extra_fields",
    [
        (PlaylistWrite, {"visibility": "private"}),
        (PlaylistPatch, {}),
    ],
)
def test_playlist_name_database_constraints(
    name,
    schema_class,
    extra_fields,
):
    # Проверяем, что Pydantic отклоняет названия,
    # которые нельзя сохранить в PostgreSQL.
    data = {
        "name": name,
        **extra_fields,
    }

    with pytest.raises(ValidationError):
        schema_class.model_validate(data)



@pytest.mark.parametrize(
    "name",
    [
        "A",                  # Минимум: один символ.
        "A" * 100,            # Максимум: ровно 100 символов.
        "  Моя музыка  ",     # Пробелы по краям допустимы.
    ],
)
@pytest.mark.parametrize(
    "schema_class,extra_fields",
    [
        (PlaylistWrite, {"visibility": "private"}),
        (PlaylistPatch, {}),
    ],
)
def test_playlist_name_valid_boundaries(
    name,
    schema_class,
    extra_fields,
):
    # Проверяем допустимые названия.
    data = {
        "name": name,
        **extra_fields,
    }

    playlist = schema_class.model_validate(data)

    # Название должно сохраняться без изменений.
    assert playlist.name == name


@pytest.mark.parametrize(
    "name",
    [
        "\t",       # Только символ табуляции.
        "\n  \t",  # Только пробельные символы.
    ],
)
@pytest.mark.parametrize(
    "schema_class,extra_fields",
    [
        (PlaylistWrite, {"visibility": "private"}),
        (PlaylistPatch, {}),
    ],
)
def test_playlist_name_whitespace_only(
    name,
    schema_class,
    extra_fields,
):
    # Название должно содержать непробельный символ.
    data = {
        "name": name,
        **extra_fields,
    }

    with pytest.raises(ValidationError):
        schema_class.model_validate(data)
