interface SkipButtonProps {
    direction: 'previous' | 'next'
    disabled: boolean
    onClick: () => void
}

export function SkipButton({
    direction,
    disabled,
    onClick,
}: SkipButtonProps) {
    const isPrevious = direction === 'previous'

    return (
        <button
            type="button"
            className="player-skip"
            aria-label={
                isPrevious
                    ? 'Предыдущий трек'
                    : 'Следующий трек'
            }
            disabled={disabled}
            onClick={onClick}
        >
            <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
            >
                {isPrevious ? (
                    <>
                        <rect
                            x="4"
                            y="5"
                            width="3"
                            height="14"
                            rx="1"
                        />
                        <path d="M20 5L8 12L20 19Z" />
                    </>
                ) : (
                    <>
                        <rect
                            x="17"
                            y="5"
                            width="3"
                            height="14"
                            rx="1"
                        />
                        <path d="M4 5L16 12L4 19Z" />
                    </>
                )}
            </svg>
        </button>
    )
}