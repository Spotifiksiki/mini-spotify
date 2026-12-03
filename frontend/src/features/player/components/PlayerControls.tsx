import { usePlayer } from '../usePlayer'

export function PlayerControls() {
    const { state, play, pause } = usePlayer()

    const active =
        state.status === 'playing' ||
        state.status === 'loading'

    return (
        <div className="player__controls">
            <button
                type="button"
                className="button"
                disabled={!state.currentTrack}
                onClick={() => {
                    if (active) {
                        pause()
                    } else {
                        void play()
                    }
                }}
            >
                {active ? 'Пауза' : 'Воспроизвести'}
            </button>
        </div>
    )
}