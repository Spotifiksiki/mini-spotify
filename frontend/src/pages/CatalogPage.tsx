import { useCallback } from "react"
import { api, useApiQuery } from '../api'

function formatDuration(ms: number): string {
    const totalSeconds = Math.round(ms / 1000)
    return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`
}

export default function CatalogPage() {
    const load = useCallback(() => api.listTracks({ page: 1, page_size: 20 }), [])
    const query = useApiQuery(load)

    return (
        <section className="page">
            <h1>Каталог</h1>
            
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
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}