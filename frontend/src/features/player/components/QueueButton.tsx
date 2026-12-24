import { useId } from 'react'

interface QueueButtonProps {
    count?: number
    isOpen: boolean
    onClick: () => void
}

export function QueueButton({
    count = 0,
    isOpen,
    onClick,
}: QueueButtonProps) {
    const countId = useId()
    return (
        <div className="player-queue-control">
        <button
            type="button"
            className={
                isOpen
                    ? 'player-queue-button player-queue-button--active'
                    : 'player-queue-button'
            }
            aria-label={
                isOpen
                    ? 'Скрыть очередь'
                    : 'Открыть очередь'
            }
            aria-describedby={countId}
            aria-expanded={isOpen}
            aria-controls={
                isOpen
                    ? 'player-queue-panel'
                    : undefined
            }
            onClick={onClick}
        >
            <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                <path d="M3 5H21" />
                <path d="M3 10H21" />
                <path d="M3 15H13" />
                <path d="M17 14V22L23 18Z" />
            </svg>
            <span>Очередь</span>
        </button>
        <span id={countId} role="status"><span className="player-queue-button__count">{count}</span><span className="player-sr-only"> треков в очереди</span></span>
        </div>
    )
}