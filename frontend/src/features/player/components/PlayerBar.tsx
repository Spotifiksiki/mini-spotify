import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { VinylRecord } from '../../artwork/VinylRecord'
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

    const [isExpanded, setIsExpanded] = useState(false)
    const expandButtonRef = useRef<HTMLDivElement>(null)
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
        if (!isQueueOpen && !isExpanded) {
            return
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setIsQueueOpen(false)
                setIsExpanded(false)
                if (isExpanded) expandButtonRef.current?.querySelector('button')?.focus()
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
    }, [isQueueOpen, isExpanded])

    function togglePlayback() {
        if (isPlaying || isLoading) {
            pause()
        } else {
            void play()
        }
    }

    return (
        <div className="player-bar" style={{
            '--cover-image': currentTrack?.cover_url ? `url(${JSON.stringify(currentTrack.cover_url)})` : 'none',
        } as CSSProperties}>
            {isExpanded && currentTrack && (
                <section id="vinyl-player" className="vinyl-player" aria-label="Виниловый плеер">
                    <div className="vinyl-player__art"><VinylRecord coverUrl={currentTrack.cover_url} isPlaying={isPlaying} /></div>
                    <div className="vinyl-player__details">
                        <h2>{currentTrack.title}</h2>
                        <p className="vinyl-player__artist">{currentTrack.artist}</p>
                        <p className="muted">{currentTrack.album}</p>
                        <p role="status">{isLoading ? 'Загрузка…' : isPlaying ? 'Сейчас играет' : status === 'error' ? 'Ошибка воспроизведения' : status === 'ended' ? 'Воспроизведение завершено' : 'На паузе'}</p>
                        <button className="button button--ghost" type="button" onClick={() => {
                            setIsExpanded(false)
                            expandButtonRef.current?.querySelector('button')?.focus()
                        }}>Свернуть плеер</button>
                    </div>
                </section>
            )}
            <div className="player-bar__transport">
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
                    <div ref={expandButtonRef} className="player-bar__track-info"><TrackInfo
                        title={currentTrack?.title}
                        artist={currentTrack?.artist}
                        coverUrl={currentTrack?.cover_url}
                        isPlaying={isPlaying}
                        isExpanded={isExpanded && Boolean(currentTrack)}
                        onToggleExpanded={() => setIsExpanded(previous => !previous)}
                    /></div>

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
