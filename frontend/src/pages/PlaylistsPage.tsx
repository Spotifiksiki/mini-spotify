import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, useApiQuery } from '../api'
import { useSession } from '../app/useSession'
import { CollectionError, CollectionPagination, PlaylistForm, collectionPageSize } from '../features/collections/CollectionControls'
import { useCollectionMutation } from '../features/collections/useCollectionMutation'

function Playlists() {
    const [page, setPage] = useState(1)
    const navigate = useNavigate()
    const load = useCallback(() => api.listPlaylists({ page, page_size: collectionPageSize }), [page])
    const query = useApiQuery(load)
    const mutation = useCollectionMutation()

    return (
        <section>
            <h1>Плейлисты</h1>
            <section className="collection-panel" aria-label="Новый плейлист">
                <h2>Новый плейлист</h2>
                <PlaylistForm pending={mutation.pending} onSave={(body) => {
                    void mutation.run(() => api.createPlaylist(body), (playlist) => {
                        void navigate(`/playlists/${encodeURIComponent(playlist.id)}`)
                    })
                }}>
                    {mutation.pending ? 'Создаём…' : 'Создать плейлист'}
                </PlaylistForm>
                {mutation.error && <CollectionError error={mutation.error} />}
            </section>

            {query.status === 'loading' && <p className="muted" role="status">Загружаем плейлисты…</p>}
            {query.status === 'error' && <CollectionError error={query.error} retry={query.reload} />}
            {query.status === 'success' && (
                <>
                    {query.data.items.length === 0 ? (
                        <p className="muted" role="status">
                            {page === 1 ? 'Плейлистов пока нет.' : 'На этой странице нет плейлистов.'}
                        </p>
                    ) : (
                        <ul className="collection-list">
                            {query.data.items.map((playlist) => (
                                <li key={playlist.id} className="collection-panel">
                                    <Link to={`/playlists/${encodeURIComponent(playlist.id)}`}>{playlist.name}</Link>
                                    <p className="muted">
                                        {playlist.owner.login} · {playlist.visibility === 'public' ? 'Публичный' : 'Приватный'}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                    <CollectionPagination page={page}
                        lastPage={Math.max(1, Math.ceil(query.data.total / query.data.page_size))} onChange={setPage} />
                </>
            )}
        </section>
    )
}

export default function PlaylistsPage() {
    const { token } = useSession()
    return token ? <Playlists key={token} /> : null
}
