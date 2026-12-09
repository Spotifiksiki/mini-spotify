from app.models.playlist_track import PlaylistTrack
from uuid import UUID

from app.models.playlist import Playlist
from sqlalchemy.orm import Session

from sqlalchemy import func, or_, select

def can_view_playlist(
    playlist: Playlist,
    user_id: UUID,
) -> bool:
    # Владелец может просматривать любой свой плейлист.
    if playlist.owner_id == user_id:
        return True

    # Остальные пользователи видят только публичные плейлисты.
    return playlist.visibility == "public"


def can_manage_playlist(
    playlist: Playlist,
    user_id: UUID,
) -> bool:
    # Изменять и удалять плейлист может только его владелец.
    return playlist.owner_id == user_id


def get_visible_playlist(
    db: Session,
    playlist_id: UUID,
    user_id: UUID,
) -> Playlist | None:
    # Ищем плейлист в базе данных по его идентификатору.
    playlist = db.get(Playlist, playlist_id)

    # Если плейлиста не существует, возвращаем None.
    if playlist is None:
        return None

    # Если пользователь не может просматривать плейлист,
    # также возвращаем None, чтобы не раскрывать его существование.
    if not can_view_playlist(playlist, user_id):
        return None

    # Пользователь имеет доступ к плейлисту.
    return playlist


def create_playlist(
    db: Session,
    owner_id: UUID,
    name: str,
    visibility: str,
) -> Playlist:
    # Создаём объект нового плейлиста.
    playlist = Playlist(
        owner_id=owner_id,
        name=name,
        visibility=visibility,
    )

    # Добавляем плейлист в текущую сессию базы данных.
    db.add(playlist)

    # Отправляем изменения в БД в рамках текущей транзакции.
    db.flush()

    # Возвращаем созданный объект.
    return playlist



def update_playlist(
    db: Session,
    playlist: Playlist,
    user_id: UUID,
    *,
    name: str | None = None,
    visibility: str | None = None,
) -> Playlist:
    # Проверяем, принадлежит ли плейлист пользователю.
    if not can_manage_playlist(playlist, user_id):
        raise PermissionError("Нет прав на изменение плейлиста")

    # Запрос должен изменять хотя бы одно поле.
    if name is None and visibility is None:
        raise ValueError("Не указаны поля для изменения")

    # Изменяем название, если оно было передано.
    if name is not None:
        playlist.name = name

    # Изменяем видимость, если она была передана.
    if visibility is not None:
        playlist.visibility = visibility

    # Отправляем изменения в рамках текущей транзакции.
    db.flush()

    return playlist



def delete_playlist(
    db: Session,
    playlist: Playlist,
    user_id: UUID,
) -> None:
    # Проверяем, является ли пользователь владельцем.
    if not can_manage_playlist(playlist, user_id):
        raise PermissionError("Нет прав на удаление плейлиста")

    # Помечаем плейлист для удаления из базы данных.
    db.delete(playlist)

    # Выполняем удаление в рамках текущей транзакции.
    db.flush()


def list_visible_playlists(
    db: Session,
    user_id: UUID,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[Playlist], int]:
    # Проверяем параметры пагинации.
    if page < 1:
        raise ValueError("Номер страницы должен быть не меньше 1")

    if not 1 <= page_size <= 100:
        raise ValueError("Размер страницы должен быть от 1 до 100")

    # Показываем собственные плейлисты и чужие публичные.
    visibility_filter = or_(
        Playlist.owner_id == user_id,
        Playlist.visibility == "public",
    )

    # Считаем общее число доступных плейлистов.
    total_query = (
        select(func.count())
        .select_from(Playlist)
        .where(visibility_filter)
    )

    total = db.scalar(total_query)

    # Вычисляем, сколько записей необходимо пропустить.
    offset = (page - 1) * page_size

    # Avoid sending an unbounded Python integer as a PostgreSQL OFFSET.
    if offset >= (total or 0):
        return [], int(total or 0)

    # Получаем нужную страницу с устойчивым порядком.
    playlists_query = (
        select(Playlist)
        .where(visibility_filter)
        .order_by(
            Playlist.created_at.desc(),
            Playlist.id.desc(),
        )
        .limit(page_size)
        .offset(offset)
    )

    playlists = db.scalars(playlists_query).all()

    return list(playlists), int(total or 0)



class PlaylistTrackAlreadyExistsError(Exception):
    """Трек уже добавлен в этот плейлист."""


def add_playlist_track(
    db: Session,
    playlist: Playlist,
    user_id: UUID,
    track_id: UUID,
) -> PlaylistTrack:
    # Изменять состав плейлиста может только владелец.
    if not can_manage_playlist(playlist, user_id):
        raise PermissionError("Нет прав на изменение плейлиста")

    # Блокируем строку плейлиста до конца транзакции,
    # чтобы параллельные добавления не заняли одну позицию.
    db.execute(
        select(Playlist.id)
        .where(Playlist.id == playlist.id)
        .with_for_update()
    )

    # Проверяем, есть ли такой трек в плейлисте.
    existing_track = db.scalar(
        select(PlaylistTrack.id).where(
            PlaylistTrack.playlist_id == playlist.id,
            PlaylistTrack.track_id == track_id,
        )
    )

    if existing_track is not None:
        raise PlaylistTrackAlreadyExistsError(
            "Трек уже находится в плейлисте"
        )

    # Находим последнюю занятую позицию.
    max_position = db.scalar(
        select(func.max(PlaylistTrack.position)).where(
            PlaylistTrack.playlist_id == playlist.id
        )
    )

    # Пустой плейлист начинаем с позиции 0.
    next_position = (
        0 if max_position is None else max_position + 1
    )

    # Создаём связь плейлиста и трека.
    playlist_track = PlaylistTrack(
        playlist_id=playlist.id,
        track_id=track_id,
        position=next_position,
    )

    db.add(playlist_track)
    db.flush()

    return playlist_track


class PlaylistTrackNotFoundError(Exception):
    """Трек не найден в указанном плейлисте."""


def remove_playlist_track(
    db: Session,
    playlist: Playlist,
    user_id: UUID,
    track_id: UUID,
) -> None:
    # Изменять состав плейлиста может только владелец.
    if not can_manage_playlist(playlist, user_id):
        raise PermissionError("Нет прав на изменение плейлиста")

    # Блокируем плейлист на время изменения состава.
    db.execute(
        select(Playlist.id)
        .where(Playlist.id == playlist.id)
        .with_for_update()
    )

    # Ищем связь конкретного трека с плейлистом.
    playlist_track = db.scalar(
        select(PlaylistTrack).where(
            PlaylistTrack.playlist_id == playlist.id,
            PlaylistTrack.track_id == track_id,
        )
    )

    # Если трека нет в плейлисте, удалять нечего.
    if playlist_track is None:
        raise PlaylistTrackNotFoundError(
            "Трек не найден в плейлисте"
        )

    # Удаляем только связь плейлиста и трека.
    db.delete(playlist_track)

    # Выполняем запрос внутри текущей транзакции.
    db.flush()

    # Keep positions contiguous. The playlist row remains locked until commit.
    following_tracks = db.scalars(
        select(PlaylistTrack)
        .where(
            PlaylistTrack.playlist_id == playlist.id,
            PlaylistTrack.position > playlist_track.position,
        )
        .order_by(PlaylistTrack.position)
    ).all()
    for item in following_tracks:
        item.position -= 1
        db.flush()



class PlaylistTrackOrderError(ValueError):
    """Некорректный список треков для перестановки."""


def reorder_playlist_tracks(
    db: Session,
    playlist: Playlist,
    user_id: UUID,
    track_ids: list[UUID],
) -> None:
    # Изменять порядок может только владелец.
    if not can_manage_playlist(playlist, user_id):
        raise PermissionError("Нет прав на изменение плейлиста")

    # Один трек не должен повторяться в запросе.
    if len(track_ids) != len(set(track_ids)):
        raise PlaylistTrackOrderError(
            "Список содержит повторяющиеся треки"
        )

    # Блокируем плейлист на время изменения порядка.
    db.execute(
        select(Playlist.id)
        .where(Playlist.id == playlist.id)
        .with_for_update()
    )

    # Загружаем существующие связи треков с плейлистом.
    playlist_tracks = db.scalars(
        select(PlaylistTrack)
        .where(PlaylistTrack.playlist_id == playlist.id)
        .order_by(PlaylistTrack.position)
    ).all()

    existing_ids = {
        item.track_id for item in playlist_tracks
    }

    # Новый порядок должен содержать ровно те же треки.
    if (
        len(track_ids) != len(playlist_tracks)
        or set(track_ids) != existing_ids
    ):
        raise PlaylistTrackOrderError(
            "Новый порядок должен содержать все треки плейлиста"
        )

    # Проверяем, требуется ли изменение.
    already_ordered = all(
        item.track_id == track_ids[index]
        and item.position == index
        for index, item in enumerate(playlist_tracks)
    )

    if already_ordered:
        return

    # Пустому плейлисту перестановка не требуется.
    if not playlist_tracks:
        return

    # Первый этап: временно переносим позиции
    # за пределы существующего диапазона.
    max_position = max(
        item.position for item in playlist_tracks
    )

    offset = max_position + 1

    for item in playlist_tracks:
        item.position += offset

    db.flush()

    # Второй этап: назначаем окончательные позиции.
    tracks_by_id = {
        item.track_id: item for item in playlist_tracks
    }

    for position, track_id in enumerate(track_ids):
        tracks_by_id[track_id].position = position

    db.flush()
