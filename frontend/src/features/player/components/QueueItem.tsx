import type { QueueEntry } from '../queue'

interface QueueItemProps {
    entry: QueueEntry
    isCurrent: boolean
    onRemove: (entryId: string) => void
}

export function QueueItem({
    entry,
    isCurrent,
    onRemove,
}: QueueItemProps) {
    const { track } = entry

    return (
        <li
            className={
                isCurrent
                    ? 'player-queue__item player-queue__item--current'
                    : 'player-queue__item'
            }
            aria-current={
                isCurrent ? 'true' : undefined
            }
        >
            {track.cover_url ? (
                <img
                    className="player-queue__cover"
                    src={track.cover_url}
                    alt=""
                />
            ) : (
                <div
                    className="player-queue__cover player-queue__placeholder"
                    aria-hidden="true"
                >
                    ♪
                </div>
            )}

            <div className="player-queue__info">
                <span className="player-queue__title">
                    {track.title}
                </span>

                <span className="player-queue__artist">
                    {track.artist}
                </span>

                {isCurrent && (
                    <span className="player-queue__current-label">
                        Текущий трек
                    </span>
                )}
            </div>

            <button
                type="button"
                className="player-queue__remove"
                aria-label={`Удалить ${track.title} из очереди`}
                onClick={() => onRemove(entry.id)}
            >
                ×
            </button>
        </li>
    )
}