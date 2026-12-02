interface QueueButtonProps {
    isOpen: boolean
    onClick: () => void
}

export function QueueButton({
    isOpen,
    onClick,
}: QueueButtonProps) {
    return (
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
        </button>
    )
}