import playIcon from '../assets/play.png'
import pauseIcon from '../assets/pause.png'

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
            <img
                className="player-play__icon player-play__icon--play"
                src={playIcon}
                alt=""
                draggable={false}
            />

            <img
                className="player-play__icon player-play__icon--pause"
                src={pauseIcon}
                alt=""
                draggable={false}
            />
        </button>
    )
}