interface PlayPauseButtonProps {
    isPlaying: boolean
    disabled?: boolean
    onClick: () => void
}

export function PlayPauseButton({
    isPlaying,
    disabled = false,
    onClick,
}: PlayPauseButtonProps) {
    return (
        <button
            type="button"
            className={`player-play ${
                isPlaying ? 'player-play--playing' : ''
            }`}
            aria-label={
                isPlaying ? 'Пауза' : 'Воспроизвести'
            }
            disabled={disabled}
            onClick={onClick}
        >
            <svg
                className="player-play__icon player-play__icon--play"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
            ><path d="M6 3.5v17l14-8.5z" /></svg>

            <svg
                className="player-play__icon player-play__icon--pause"
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="currentColor"
            ><path d="M5 4h5v16H5zm9 0h5v16h-5z" /></svg>
        </button>
    )
}
