import { useEffect, useState } from 'react'
import { usePlayer } from '../usePlayer'
import { canPlayNext, canPlayPrevious } from '../queue'
import { PlayPauseButton } from './PlayPauseButton'
import { ProgressBar } from './ProgressBar'
import { VolumeControl } from './VolumeControl'
import { TrackInfo } from './TrackInfo'
import { SkipButton } from './SkipButton'
import { QueueButton } from './QueueButton'
import { QueuePanel } from './QueuePanel'
import './player.css'

export function PlayerBar() {
    const {
        state,
        play,
        pause,
        seek,
        setVolume,
        playNext,
        playPrevious,
        removeFromQueue,
        clearQueue,
        clearPreviousTracks,
        clearUpcomingTracks,
    } = usePlayer()

    const [isQueueOpen, setIsQueueOpen] =
    useState(false)

    const {
        currentTrack,
        status,
        currentTime,
        duration,
        volume,
        error,
        queue,
    } = state

    const isPlaying = status === 'playing'
    const isLoading = status === 'loading'
    const hasNextTrack = canPlayNext(queue)
    const hasPreviousTrack = canPlayPrevious(queue)

    useEffect(() => {
        if (!isQueueOpen) {
            return
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setIsQueueOpen(false)
            }
        }

        document.addEventListener(
            'keydown',
            handleKeyDown,
        )

        return () => {
            document.removeEventListener(
                'keydown',
                handleKeyDown,
            )
        }
    }, [isQueueOpen])

    function togglePlayback() {
        if (isPlaying || isLoading) {
            pause()
        } else {
            void play()
        }
    }

    return (
        <div className="player-bar">
            {isQueueOpen && (
                <QueuePanel
                    queue={queue}
                    onClose={() => {
                        setIsQueueOpen(false)
                    }}
                    onRemove={removeFromQueue}
                    onClear={clearQueue}
                    onClearPrevious={clearPreviousTracks}
                    onClearUpcoming={clearUpcomingTracks}
                />
            )}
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
                    <SkipButton
                        direction="previous"
                        disabled={!hasPreviousTrack}
                        onClick={() => {
                            void playPrevious()
                        }}
                    />
                    <PlayPauseButton
                        isPlaying={isPlaying || isLoading}
                        disabled={!currentTrack}
                        onClick={togglePlayback}
                    />
                    <SkipButton
                        direction="next"
                        disabled={!hasNextTrack}
                        onClick={() => {
                            void playNext()
                        }}
                    />
                </div>

                <div className="player-bar__actions">
                    <QueueButton
                        isOpen={isQueueOpen}
                        onClick={() => {
                            setIsQueueOpen((previous) => !previous)
                        }}
                    />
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
