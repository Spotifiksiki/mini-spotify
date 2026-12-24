import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { VinylRecord } from '../../artwork/VinylRecord'
import { usePlayer } from '../usePlayer'
import { formatTime } from '../formatTime'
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
        stop,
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
    const [vinylSize, setVinylSize] = useState(340)
    const [isAmbient, setIsAmbient] = useState(false)
    const playerBarRef = useRef<HTMLDivElement>(null)
    const ambientTriggerRef = useRef<HTMLButtonElement>(null)
    const expandButtonRef = useRef<HTMLDivElement>(null)
    const expandTriggerRef = useRef<HTMLButtonElement | null>(null)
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
        if (!isQueueOpen && !isExpanded && !isAmbient) {
            return
        }

        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setIsQueueOpen(false)
                if (isAmbient) {
                    setIsAmbient(false)
                    if (document.fullscreenElement === playerBarRef.current) void document.exitFullscreen?.().catch(() => undefined)
                    ambientTriggerRef.current?.focus()
                    return
                }
                setIsExpanded(false)
                if (isExpanded) (expandTriggerRef.current ?? expandButtonRef.current?.querySelector('button'))?.focus()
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
    }, [isQueueOpen, isExpanded, isAmbient])

    useEffect(() => {
        function handleFullscreenChange() {
            if (document.fullscreenElement !== playerBarRef.current) setIsAmbient(false)
        }
        document.addEventListener('fullscreenchange', handleFullscreenChange)
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }, [])

    function closeAmbient() {
        setIsAmbient(false)
        if (document.fullscreenElement === playerBarRef.current) void document.exitFullscreen?.().catch(() => undefined)
    }

    function toggleAmbient() {
        if (isAmbient) {
            closeAmbient()
            return
        }
        setIsQueueOpen(false)
        setIsAmbient(true)
        // If native fullscreen is unavailable, the in-page ambient mode still works.
        void playerBarRef.current?.requestFullscreen?.().catch(() => undefined)
    }

    function toggleExpanded() {
        if (isExpanded) closeAmbient()
        setIsExpanded(value => !value)
    }

    function togglePlayback() {
        if (!currentTrack && hasNextTrack) {
            void playNext()
        } else if (isPlaying || isLoading) {
            pause()
        } else {
            void play()
        }
    }

    return (
        <div ref={playerBarRef} className={`player-bar${isExpanded && currentTrack ? ' player-bar--expanded' : ''}${isAmbient && isExpanded && currentTrack ? ' player-bar--ambient' : ''}`} style={{
            '--vinyl-requested-size': `${vinylSize}px`,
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
                        <div className="vinyl-player__size-control">
                            <label htmlFor="vinyl-size">Размер винила <output htmlFor="vinyl-size">{vinylSize} px</output></label>
                            <input id="vinyl-size" type="range" min={200} max={640} step={20} value={vinylSize}
                                onChange={event => setVinylSize(Number(event.currentTarget.value))} />
                        </div>
                        <div className="vinyl-player__view-actions">
                            <button ref={ambientTriggerRef} className="button button--ghost" type="button"
                                aria-pressed={isAmbient} onClick={toggleAmbient}>
                                {isAmbient ? 'Выйти из фонового режима' : 'Фоновый режим'}
                            </button>
                            <button className="button button--ghost" type="button" onClick={() => {
                                closeAmbient()
                                setIsExpanded(false)
                                const trigger = expandTriggerRef.current ?? expandButtonRef.current?.querySelector('button')
                                trigger?.focus()
                            }}>Свернуть плеер</button>
                        </div>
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
                        onToggleExpanded={() => { expandTriggerRef.current = expandButtonRef.current?.querySelector('button') ?? null; toggleExpanded() }}
                    /></div>

                    <div className="player-bar__controls">
                        <SkipButton
                            direction="previous"
                            disabled={!hasPreviousTrack}
                            onClick={() => {
                                void playPrevious()
                            }}
                        />
                        <button type="button" className="player-stop" disabled={!currentTrack && queue.entries.length === 0}
                            aria-label="Стоп: остановить и очистить очередь" title="Остановить и очистить очередь"
                            onClick={() => { stop(); closeAmbient(); setIsExpanded(false); setIsQueueOpen(false) }}>
                            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" /></svg>
                            <span>Стоп</span>
                        </button>
                        <PlayPauseButton
                            isPlaying={isPlaying || isLoading}
                            disabled={!currentTrack && !hasNextTrack}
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
                            count={queue.entries.length}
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
                    <div className="player-bar__meta">
                        <span role="status">{isLoading ? 'Загрузка…' : isPlaying ? 'Сейчас играет' : status === 'error' ? 'Ошибка воспроизведения' : status === 'ended' ? 'Завершено' : currentTrack ? 'На паузе' : hasNextTrack ? 'Очередь готова' : 'Выберите трек'}</span>
                        <span role="timer" aria-label="Время воспроизведения">{formatTime(currentTime)} / {formatTime(duration)}</span>
                        <button type="button" className="player-vinyl-toggle" disabled={!currentTrack}
                            aria-expanded={isExpanded && Boolean(currentTrack)}
                            onClick={event => { expandTriggerRef.current = event.currentTarget; toggleExpanded() }}>{isExpanded ? 'Скрыть винил' : 'Показать винил'}</button>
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
