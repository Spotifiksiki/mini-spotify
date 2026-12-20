import type { ListeningEventType } from '../../api'

import type { HistoryEntry } from './historyService'

interface HistoryItemProps { entry: HistoryEntry }

const eventLabels: Record<ListeningEventType, string> = {
    skipped: 'Пропущено',
    listened: 'Прослушано',
    completed: 'Завершено',
}

function formatDuration(milliseconds: number): string {
    const seconds = Math.floor(
        milliseconds / 1000,
    )

    const minutes = Math.floor(seconds / 60)

    const remainingSeconds = seconds % 60

    return `${minutes}:${String(
        remainingSeconds,
    ).padStart(2, '0')}`
}

function formatDate(value: string): string {
    const date = new Date(value)

    return date.toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    })
}

export function HistoryItem({
    entry,
}: HistoryItemProps) {
    const { event, track } = entry

    const percentage = Math.min(
        100,
        Math.max(0, event.listen_ratio * 100),
    )

    return (
        <li className="history-item">
            <div className="history-item__header">
                <div className="history-item__cover">
                    {track?.cover_url ? (
                        <img
                            src={track.cover_url}
                            alt=""
                            loading="lazy"
                        />
                    ) : (
                        <span aria-hidden="true">
                            ♪
                        </span>
                    )}
                </div>

                <div className="history-item__info">
                    <h2 className="history-item__title">
                        {track?.title ??
                            'Недоступный трек'}
                    </h2>

                    <span className="muted">
                        {track?.artist ??
                            'Неизвестный исполнитель'}
                    </span>
                </div>

                <div className="history-item__details">
                    <span
                        className={
                            `history-item__status ` +
                            `history-item__status--${event.event_type}`
                        }
                    >
                        {eventLabels[event.event_type]}
                    </span>

                    <time
                        className="muted"
                        dateTime={event.occurred_at}
                    >
                        {formatDate(event.occurred_at)}
                    </time>
                </div>
            </div>

            <div className="history-item__progress">
                <progress
                    max={100}
                    value={percentage}
                    aria-label="Доля прослушанного трека"
                />

                <span>
                    {Math.round(percentage)}%
                </span>
            </div>

            <span className="muted">
                Прослушано:{' '}
                {formatDuration(event.played_ms)}
            </span>
        </li>
    )
}