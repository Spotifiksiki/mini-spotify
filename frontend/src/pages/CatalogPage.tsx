import { useCallback, useState } from "react"
import type { FormEvent } from "react"
import { api, useApiQuery } from '../api'
import { usePlayer } from '../features/player'

function formatDuration(ms: number): string {
    const totalSeconds = Math.round(ms / 1000)
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

export default function CatalogPage() {
    const [draft, setDraft] = useState('')
    const [search, setSearch] = useState('')
    const load = useCallback(() => api.listTracks({ q: search || undefined, page: 1, page_size: 20 }), [search])
    const query = useApiQuery(load)
    const { state, playTrack, play, pause, addToQueue } = usePlayer()

    function submitSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setSearch(draft.trim())
    }

    return (
        <section className="page">
            <h1>Каталог</h1>
            <form onSubmit={submitSearch} role="search">
                <input aria-label="Поиск треков" onChange={(event) => setDraft(event.target.value)} type="search" value={draft} />
                <button className="button" type="submit">Найти</button>
            </form>

            {query.status === 'loading' && <p className="muted">Загрузка...</p>}

            {query.status === 'error' && (
                <div className="error" role="alert">
                    <p>{query.error.message}</p>
                    {query.error.kind !== 'unauthorized' && (
                        <button type="button" className="button" onClick={query.reload}>
                            Повторить
                        </button>
                    )}
                </div>
            )}

            {query.status === 'success' && query.data.items.length === 0 && <p className="muted">Треков пока нет.</p>}

            {query.status === 'success' && query.data.items.length > 0 && (
                <ul className="track-list">
                    {query.data.items.map((track) => (
                        <li key={track.id} className="track">
                            <div>
                                <strong>{track.title}</strong>
                                <div className="muted">{track.artist}</div>
                            </div>
                            <span className="muted">
                                {track.genre} - {formatDuration(track.duration_ms)}
                            </span>
                            <div className="track__actions">
                                <button
                                    type="button"
                                    className="button"
                                    aria-label={`${state.currentTrack?.id === track.id && (state.status === 'playing' || state.status === 'loading') ? 'Пауза' : 'Воспроизвести'}: ${track.title}`}
                                    onClick={() => {
                                        if (state.currentTrack?.id !== track.id) {
                                            void playTrack(
                                                track,
                                                query.data.items,
                                            )
                                            return
                                        }
                                        if (
                                            state.status === 'playing' ||
                                            state.status === 'loading'
                                        ) {
                                            pause()
                                        } else {
                                            void play()
                                        }
                                    }}
                                >
                                    {state.currentTrack?.id === track.id &&
                                    (
                                        state.status === 'playing' ||
                                        state.status === 'loading'
                                    )
                                        ? 'Пауза'
                                        : 'Воспроизвести'
                                    }
                                </button>

                                <button
                                    type="button"
                                    className="button"
                                    aria-label={`Добавить ${track.title} в очередь`}
                                    onClick={() => {
                                        addToQueue(track)
                                    }}
                                >
                                    В очередь
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
