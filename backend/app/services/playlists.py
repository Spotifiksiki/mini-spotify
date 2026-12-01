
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
