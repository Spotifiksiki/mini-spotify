import { usePlayer } from '../player'
import { Button, TrackActionIcon, TrackCoverButton } from '../../components/ui'
import { AddFavoriteButton } from '../collections/AddFavoriteButton'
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
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const active = state.currentTrack?.id === track?.id && (state.status === 'playing' || state.status === 'loading')

    const playbackLabel = active ? 'Пауза' : 'Воспроизвести'
    function togglePlayback() {
        if (!track) return
        if (state.currentTrack?.id !== track.id) void playTrack(track)
        else if (active) pause()
        else void play()
    }

    const percentage = Math.min(
        100,
        Math.max(0, event.listen_ratio * 100),
    )

    return (
        <li className="history-item">
            <div className="history-item__header">
                <div className="history-item__cover track-cover">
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
                    {track && <TrackCoverButton title={track.title} active={active} onToggle={togglePlayback} />}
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
            {track && <div className="history-item__actions">
                <Button className="track-action" aria-label={`${playbackLabel}: ${track.title}`} title={playbackLabel} onClick={togglePlayback}>
                    <TrackActionIcon name={active ? 'pause' : 'play'} />
                </Button>
                <Button className="track-action" aria-label={`Добавить ${track.title} в очередь`} title="В очередь" variant="secondary" onClick={() => addToQueue(track)}>
                    <TrackActionIcon name="queue" />
                </Button>
                <AddFavoriteButton track={track} />
            </div>}
        </li>
    )
}