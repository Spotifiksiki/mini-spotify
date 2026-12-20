import { useCallback, useState } from 'react'
import type { FormEvent } from 'react'
import { api, useApiQuery } from '../../api'
import type { Track } from '../../api'
import { Button, TextField } from '../../components/ui'
import { CollectionError, CollectionPagination, collectionPageSize } from './CollectionControls'

export function PlaylistTrackPicker({ tracks, pending, onAdd }: {
    tracks: Track[]
    pending: boolean
    onAdd: (trackId: string) => void
}) {
    const [draft, setDraft] = useState('')
    const [{ search, page }, setFilters] = useState({ search: '', page: 1 })
    const load = useCallback(
        () => api.listTracks({ q: search || undefined, page, page_size: collectionPageSize }),
        [search, page],
    )
    const query = useApiQuery(load)
    const existing = new Set(tracks.map((track) => track.id))

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setFilters({ search: draft.trim(), page: 1 })
    }

    return (
        <section className="collection-panel" aria-label="Поиск треков для плейлиста">
            <form className="collection-form" role="search" onSubmit={submit}>
                <TextField type="search" label="Поиск в каталоге" value={draft}
                    onChange={(event) => setDraft(event.target.value)} />
                <Button type="submit">Найти</Button>
            </form>
            {query.status === 'loading' && <p className="muted" role="status">Загружаем треки…</p>}
            {query.status === 'error' && <CollectionError error={query.error} retry={query.reload} />}
            {query.status === 'success' && (
                <>
                    {query.data.items.length === 0 && <p className="muted" role="status">Треки не найдены.</p>}
                    <ul className="collection-list">
                        {query.data.items.map((track) => (
                            <li key={track.id} className="collection-picker-track">
                                <span><strong>{track.title}</strong> · {track.artist}</span>
                                <Button variant="secondary" disabled={pending || existing.has(track.id)}
                                    aria-label={existing.has(track.id) ? `${track.title} уже в плейлисте` : `Добавить в плейлист: ${track.title}`}
                                    onClick={() => onAdd(track.id)}>
                                    {existing.has(track.id) ? 'Уже добавлен' : 'Добавить'}
                                </Button>
                            </li>
                        ))}
                    </ul>
                    <CollectionPagination page={page}
                        lastPage={Math.max(1, Math.ceil(query.data.total / query.data.page_size))}
                        onChange={(newPage) => setFilters({ search, page: newPage })} />
                </>
            )}
        </section>
    )
}
