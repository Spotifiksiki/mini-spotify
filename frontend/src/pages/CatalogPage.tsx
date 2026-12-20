import { useCallback, useState } from "react"
import type { FormEvent } from "react"
import { api, useApiQuery } from '../api'
import type { Track } from '../api'
import { Button, TextField } from '../components/ui'
import { TrackCard } from '../features/catalog/TrackCard'
import { AddFavoriteButton } from '../features/collections/AddFavoriteButton'
import { usePlayer } from '../features/player'

const pageSize = 20

export default function CatalogPage() {
    const [{ search, genre, page }, setFilters] = useState({ search: '', genre: '', page: 1 })
    const load = useCallback(() => api.listTracks({
        q: search || undefined,
        genre: genre || undefined,
        page,
        page_size: pageSize,
    }), [search, genre, page])
    const query = useApiQuery(load)
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const playbackActive = state.status === 'playing' || state.status === 'loading'
    const lastPage = query.status === 'success'
        ? Math.max(1, Math.ceil(query.data.total / query.data.page_size))
        : null
    const pageOutOfRange = lastPage !== null && page > lastPage
    const canGoBack = page > 1
    const canGoForward = lastPage !== null && page < lastPage

    function submitSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        setFilters({
            search: String(fields.get('search') ?? '').trim(),
            genre: String(fields.get('genre') ?? '').trim(),
            page: 1,
        })
    }

    function goToPage(nextPage: number) {
        setFilters((filters) => ({ ...filters, page: nextPage }))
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
                <TextField label="Поиск треков" name="search" type="search" />
                <TextField label="Жанр" name="genre" placeholder="Например, rock" type="search" />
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
                <p className="muted" role="status">
                    {pageOutOfRange ? 'На этой странице больше нет треков.'
                        : search || genre ? 'Ничего не найдено.' : 'Треков пока нет.'}
                </p>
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

            <nav className="catalog-pagination" aria-label="Страницы каталога">
                <Button
                    variant="secondary"
                    aria-disabled={!canGoBack}
                    onClick={() => {
                        if (canGoBack) goToPage(Math.min(page - 1, lastPage ?? page))
                    }}
                >
                    Предыдущая
                </Button>
                <p className="muted" aria-live="polite">
                    {lastPage !== null && !pageOutOfRange ? `Страница ${page} из ${lastPage}` : `Страница ${page}`}
                </p>
                <Button
                    variant="secondary"
                    aria-disabled={!canGoForward}
                    onClick={() => {
                        if (canGoForward) goToPage(page + 1)
                    }}
                >
                    Следующая
                </Button>
            </nav>
        </section>
    )
}
