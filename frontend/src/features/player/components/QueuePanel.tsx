import type { PlaybackQueue } from '../queue'

import { QueueItem } from './QueueItem'

interface QueuePanelProps {
    queue: PlaybackQueue
    onClose: () => void
    onRemove: (entryId: string) => void
    onClear: () => void
    onClearPrevious: () => void
    onClearUpcoming: () => void
}

export function QueuePanel({
    queue,
    onClose,
    onRemove,
    onClear,
    onClearPrevious,
    onClearUpcoming,
}: QueuePanelProps) {
    const previousEntries =
        queue.currentIndex > 0
            ? queue.entries.slice(
                0,
                queue.currentIndex,
            )
            : []

    const currentEntry =
        queue.entries[queue.currentIndex]

    const nextEntries = queue.entries.slice(
        queue.currentIndex + 1,
    )

    return (
        <section
            id="player-queue-panel"
            className="player-queue"
            aria-label="Очередь воспроизведения"
        >
            <div className="player-queue__header">
                <h2>Очередь воспроизведения</h2>

                <div className="player-queue__header-actions">
                    {queue.entries.length > 0 && (
                        <button
                            type="button"
                            className="player-queue__clear-all"
                            aria-label="Очистить очередь"
                            title="Очистить всю очередь"
                            onClick={onClear}
                        >
                            <svg
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <path d="M3 6H21" />
                                <path d="M8 6V3H16V6" />
                                <path d="M5 6L6 21H18L19 6" />
                                <path d="M10 10V17" />
                                <path d="M14 10V17" />
                            </svg>
                        </button>
                    )}

                    <button
                        type="button"
                        className="player-queue__close"
                        aria-label="Закрыть очередь"
                        title="Закрыть очередь"
                        onClick={onClose}
                    >
                        ×
                    </button>
                </div>
            </div>

            {queue.entries.length === 0 ? (
                <p className="player-queue__empty">
                    Очередь пока пуста
                </p>
            ) : (
                <>
                    {previousEntries.length > 0 && (
                        <>
                            <div className="player-queue__section-header">
                                <h3 className="player-queue__heading">
                                    Предыдущие треки
                                </h3>

                                <button
                                    type="button"
                                    className="player-queue__clear-section"
                                    aria-label="Удалить все предыдущие треки"
                                    title="Удалить все предыдущие треки"
                                    onClick={onClearPrevious}
                                >
                                    ×
                                </button>
                            </div>

                            <ul className="player-queue__list">
                                {previousEntries.map((entry) => (
                                    <QueueItem
                                        key={entry.id}
                                        entry={entry}
                                        isCurrent={false}
                                        onRemove={onRemove}
                                    />
                                ))}
                            </ul>
                        </>
                    )}

                    {currentEntry && (
                        <>
                            <div className="player-queue__section-header">
                                <h3 className="player-queue__heading">
                                    Текущий трек
                                </h3>
                            </div>

                            <ul className="player-queue__list">
                                <QueueItem
                                    entry={currentEntry}
                                    isCurrent
                                    onRemove={onRemove}
                                />
                            </ul>
                        </>
                    )}

                    <div className="player-queue__section-header">
                        <h3 className="player-queue__heading">
                            Далее
                        </h3>

                        {nextEntries.length > 0 && (
                            <button
                                type="button"
                                className="player-queue__clear-section"
                                aria-label="Удалить все следующие треки"
                                title="Удалить все следующие треки"
                                onClick={onClearUpcoming}
                            >
                                ×
                            </button>
                        )}
                    </div>

                    {nextEntries.length === 0 ? (
                        <p className="player-queue__empty">
                            Следующих треков нет
                        </p>
                    ) : (
                        <ul className="player-queue__list">
                            {nextEntries.map((entry) => (
                                <QueueItem
                                    key={entry.id}
                                    entry={entry}
                                    isCurrent={false}
                                    onRemove={onRemove}
                                />
                            ))}
                        </ul>
                    )}
                </>
            )}
        </section>
    )
}