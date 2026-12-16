import { useCallback, useState } from "react"
import type { FormEvent } from "react"
import { api, useApiQuery } from '../api'
import type { Track } from '../api'
import { Button, TextField } from '../components/ui'
import { TrackCard } from '../features/catalog/TrackCard'
import { AddFavoriteButton } from '../features/collections/AddFavoriteButton'
import { usePlayer } from '../features/player'

export default function CatalogPage() {
    const [draft, setDraft] = useState('')
    const [search, setSearch] = useState('')
    const load = useCallback(() => api.listTracks({ q: search || undefined, page: 1, page_size: 20 }), [search])
    const query = useApiQuery(load)
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const playbackActive = state.status === 'playing' || state.status === 'loading'

    function submitSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setSearch(draft.trim())
    }

    function togglePlayback(track: Track, tracks: Track[]) {
        if (state.currentTrack?.id !== track.id) {
            void playTrack(track, tracks)
        } else if (playbackActive) {
            pause()
        } else {
            void play()
        }
    }

    return (
        <section className="page">
            <h1>Каталог</h1>
            <form className="catalog-search" onSubmit={submitSearch} role="search">
                <TextField label="Поиск треков" onChange={(event) => setDraft(event.target.value)} type="search" value={draft} />
                <Button type="submit">Найти</Button>
            </form>

            {query.status === 'loading' && <p className="muted" role="status">Загрузка...</p>}

            {query.status === 'error' && (
                <div className="error" role="alert">
                    <p>{query.error.message}</p>
                    {query.error.kind !== 'unauthorized' && (
                        <Button onClick={query.reload}>Повторить</Button>
                    )}
                </div>
            )}

            {query.status === 'success' && query.data.items.length === 0 && (
                <p className="muted" role="status">{search ? 'Ничего не найдено.' : 'Треков пока нет.'}</p>
            )}

            {query.status === 'success' && query.data.items.length > 0 && (
                <ul className="track-list">
                    {query.data.items.map((track) => (
                        <TrackCard
                            key={track.id}
                            track={track}
                            playbackActive={state.currentTrack?.id === track.id && playbackActive}
                            onTogglePlayback={() => togglePlayback(track, query.data.items)}
                            onAddToQueue={() => addToQueue(track)}
                            actions={<AddFavoriteButton track={track} />}
                        />
                    ))}
                </ul>
            )}
        </section>
    )
}
