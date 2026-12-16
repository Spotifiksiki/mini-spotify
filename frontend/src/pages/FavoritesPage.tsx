import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { api, useApiQuery } from '../api'
import { useSession } from '../app/useSession'
import { Button } from '../components/ui'
import { CollectionError, CollectionPagination, collectionPageSize } from '../features/collections/CollectionControls'
import { CollectionTrackList } from '../features/collections/CollectionTrackList'
import { useCollectionMutation } from '../features/collections/useCollectionMutation'

function Favorites() {
    const [page, setPage] = useState(1)
    const load = useCallback(() => api.listFavorites({ page, page_size: collectionPageSize }), [page])
    const query = useApiQuery(load)
    const mutation = useCollectionMutation()

    return (
        <section>
            <h1>Избранное</h1>
            {mutation.error && <CollectionError error={mutation.error} messages={{ 404: 'Трек недоступен.' }} />}
            {query.status === 'loading' && <p className="muted" role="status">Загружаем избранное…</p>}
            {query.status === 'error' && <CollectionError error={query.error} retry={query.reload} />}
            {query.status === 'success' && (
                <>
                    {query.data.items.length === 0 ? (
                        <p className="muted" role="status">
                            {page === 1 ? <>Избранных треков пока нет. Добавьте их из <Link to="/catalog">каталога</Link>.</>
                                : 'На этой странице нет треков.'}
                        </p>
                    ) : (
                        <CollectionTrackList tracks={query.data.items} actions={(track) => (
                            <Button variant="secondary" disabled={mutation.pending}
                                aria-label={`Удалить из избранного: ${track.title}`}
                                onClick={() => void mutation.run(() => api.removeFavorite(track.id), () => {
                                    if (query.data.items.length === 1 && page > 1) setPage(page - 1)
                                    else query.reload()
                                })}>
                                Удалить из избранного
                            </Button>
                        )} />
                    )}
                    <CollectionPagination page={page}
                        lastPage={Math.max(1, Math.ceil(query.data.total / query.data.page_size))}
                        disabled={mutation.pending} onChange={setPage} />
                </>
            )}
        </section>
    )
}

export default function FavoritesPage() {
    const { token } = useSession()
    return token ? <Favorites key={token} /> : null
}
