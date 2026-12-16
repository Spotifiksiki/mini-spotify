import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, useApiQuery } from '../api'
import type { Playlist } from '../api'
import { useSession } from '../app/useSession'
import { Button } from '../components/ui'
import { CollectionError, PlaylistForm } from '../features/collections/CollectionControls'
import { CollectionTrackList } from '../features/collections/CollectionTrackList'
import { PlaylistTrackPicker } from '../features/collections/PlaylistTrackPicker'
import { useCollectionMutation } from '../features/collections/useCollectionMutation'

const playlistErrors = {
    403: 'Изменять плейлист может только его владелец.',
    404: 'Плейлист не найден или недоступен.',
}

function PlaylistDetails({ initial, isOwner }: { initial: Playlist; isOwner: boolean }) {
    const [playlist, setPlaylist] = useState(initial)
    const [showPicker, setShowPicker] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const mutation = useCollectionMutation()
    const navigate = useNavigate()
    const { id, tracks } = playlist

    function moveTrack(index: number, step: -1 | 1) {
        const order = tracks.map((track) => track.id)
        const [trackId] = order.splice(index, 1)
        order.splice(index + step, 0, trackId)
        void mutation.run(() => api.reorderPlaylistTracks(id, { track_ids: order }), setPlaylist)
    }

    return (
        <>
            <h1>{playlist.name}</h1>
            <p className="muted">
                {playlist.owner.login} · {playlist.visibility === 'public' ? 'Публичный' : 'Приватный'}
                {!isOwner && ' · Только просмотр'}
            </p>
            {mutation.error && <CollectionError error={mutation.error} messages={{
                ...playlistErrors, 404: 'Плейлист или трек недоступен.', 409: 'Этот трек уже есть в плейлисте.',
            }} />}
            {isOwner && (
                <div className="collection-panel">
                    <PlaylistForm initial={playlist} pending={mutation.pending} onSave={(body) => {
                        void mutation.run(() => api.updatePlaylist(id, body), setPlaylist)
                    }}>
                        Сохранить изменения
                    </PlaylistForm>
                    {confirmDelete ? (
                        <div className="collection-actions">
                            <span>Удалить этот плейлист?</span>
                            <Button variant="secondary" disabled={mutation.pending} onClick={() => setConfirmDelete(false)}>
                                Отмена
                            </Button>
                            <Button variant="ghost" disabled={mutation.pending}
                                onClick={() => void mutation.run(() => api.deletePlaylist(id), () => {
                                    void navigate('/playlists', { replace: true })
                                })}>
                                Подтвердить удаление
                            </Button>
                        </div>
                    ) : (
                        <Button variant="ghost" disabled={mutation.pending} onClick={() => setConfirmDelete(true)}>
                            Удалить плейлист
                        </Button>
                    )}
                </div>
            )}
            <div className="collection-actions">
                <h2>Треки</h2>
                {isOwner && (
                    <Button variant="secondary" aria-expanded={showPicker} onClick={() => setShowPicker(!showPicker)}>
                        {showPicker ? 'Скрыть поиск' : 'Добавить треки'}
                    </Button>
                )}
            </div>
            {isOwner && showPicker && (
                <PlaylistTrackPicker tracks={tracks} pending={mutation.pending} onAdd={(trackId) => {
                    void mutation.run(() => api.addPlaylistTrack(id, { track_id: trackId }), setPlaylist)
                }} />
            )}
            {tracks.length === 0 ? <p className="muted" role="status">В плейлисте пока нет треков.</p> : (
                <CollectionTrackList tracks={tracks} actions={(track, index) => isOwner && (
                    <>
                        <Button variant="secondary" aria-label={`Выше: ${track.title}`}
                            disabled={mutation.pending || index === 0} onClick={() => moveTrack(index, -1)}>
                            Выше
                        </Button>
                        <Button variant="secondary" aria-label={`Ниже: ${track.title}`}
                            disabled={mutation.pending || index === tracks.length - 1} onClick={() => moveTrack(index, 1)}>
                            Ниже
                        </Button>
                        <Button variant="ghost" aria-label={`Удалить из плейлиста: ${track.title}`}
                            disabled={mutation.pending} onClick={() => {
                                void mutation.run(() => api.removePlaylistTrack(id, track.id), setPlaylist)
                            }}>
                            Удалить
                        </Button>
                    </>
                )} />
            )}
        </>
    )
}

function Playlist({ id }: { id: string }) {
    const load = useCallback(async () => {
        const [playlist, user] = await Promise.all([api.getPlaylist(id), api.getCurrentUser()])
        return { playlist, isOwner: playlist.owner_id === user.id }
    }, [id])
    const query = useApiQuery(load)

    return (
        <section className="playlist-page" aria-label="Плейлист">
            <Link to="/playlists">К плейлистам</Link>
            {query.status === 'loading' && <p className="muted" role="status">Загружаем плейлист…</p>}
            {query.status === 'error' && <CollectionError error={query.error} messages={playlistErrors}
                retry={query.error.status === 404 ? undefined : query.reload} />}
            {query.status === 'success' && <PlaylistDetails initial={query.data.playlist} isOwner={query.data.isOwner} />}
        </section>
    )
}

export default function PlaylistPage() {
    const { token } = useSession()
    const { playlistId } = useParams()
    return token && playlistId ? <Playlist key={`${token}:${playlistId}`} id={playlistId} /> : null
}
