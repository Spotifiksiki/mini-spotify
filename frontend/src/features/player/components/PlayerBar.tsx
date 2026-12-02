import { usePlayer } from '../usePlayer'

import { PlayPauseButton } from './PlayPauseButton'
import { ProgressBar } from './ProgressBar'
import { VolumeControl } from './VolumeControl'
import { TrackInfo } from './TrackInfo'

import './player.css'

export function PlayerBar() {
    const {
        state,
        play,
        pause,
        seek,
        setVolume,
    } = usePlayer()

    const {
        currentTrack,
        status,
        currentTime,
        duration,
        volume,
        error,
    } = state

    const isPlaying = status === 'playing'
    const isLoading = status === 'loading'

    function togglePlayback() {
        if (isPlaying || isLoading) {
            pause()
        } else {
            void play()
        }
    }

    return (
        <div className="player-bar">
            <ProgressBar
                currentTime={currentTime}
                duration={duration}
                disabled={!currentTrack}
                onSeek={seek}
            />

            <div className="player-bar__body">
                <TrackInfo
                    title={currentTrack?.title}
                    artist={currentTrack?.artist}
                />

                <div className="player-bar__controls">
                    <PlayPauseButton
                        isPlaying={isPlaying || isLoading}
                        disabled={!currentTrack}
                        onClick={togglePlayback}
                    />
                </div>

                <div className="player-bar__actions">
                    <VolumeControl
                        volume={volume}
                        onChange={setVolume}
                    />
                </div>
            </div>

            {error && (
                <div
                    className="player-bar__error"
                    role="alert"
                >
                    {error}
                </div>
            )}
        </div>
    )
}
