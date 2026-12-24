import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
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

const VINYL_MAX = 640
const VINYL_STEP = 20
const VINYL_DEFAULT = 340

function getVinylBounds(width: number, height: number, ambient: boolean) {
    const mobile = width <= 600
    const twoColumns = mobile && ambient && width >= 420 && height <= 740
    const min = mobile && !twoColumns ? 100 : 120
    const verticalReserve = mobile ? (ambient ? (twoColumns ? 340 : 500) : 420) : (ambient ? 320 : 310)
    const widthCap = mobile ? (twoColumns ? (width - 44) * .44 : Math.min(340, width * .6)) : width * .55
    const max = Math.max(min, Math.floor(Math.min(VINYL_MAX, height - verticalReserve, widthCap) / VINYL_STEP) * VINYL_STEP)
    return { min, max }
}

function clampVinylSize(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, Math.round(value / VINYL_STEP) * VINYL_STEP))
}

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
    const [vinylSize, setVinylSize] = useState(VINYL_DEFAULT)
    const vinylDrag = useRef<{ pointerId: number; startY: number; startSize: number } | null>(null)
    const [isAmbient, setIsAmbient] = useState(false)
    const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
    const { min: vinylMin, max: vinylMax } = getVinylBounds(viewport.width, viewport.height, isAmbient)
    const effectiveSize = clampVinylSize(vinylSize, vinylMin, vinylMax)
    const defaultSize = clampVinylSize(VINYL_DEFAULT, vinylMin, vinylMax)
    function updateVinylSize(value: number) {
        setVinylSize(clampVinylSize(value, vinylMin, vinylMax))
    }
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
        const updateViewport = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
        window.addEventListener('resize', updateViewport)
        return () => window.removeEventListener('resize', updateViewport)
    }, [])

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

    function beginVinylResize(event: PointerEvent<HTMLDivElement>) {
        if (event.button !== 0 || !event.isPrimary) return
        event.preventDefault()
        event.currentTarget.focus()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        vinylDrag.current = { pointerId: event.pointerId, startY: event.clientY, startSize: effectiveSize }
    }

    function moveVinylResize(event: PointerEvent<HTMLDivElement>) {
        const drag = vinylDrag.current
        if (!drag || drag.pointerId !== event.pointerId) return
        updateVinylSize(drag.startSize + drag.startY - event.clientY)
    }

    function endVinylResize(event: PointerEvent<HTMLDivElement>) {
        if (vinylDrag.current?.pointerId === event.pointerId) vinylDrag.current = null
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
            '--vinyl-requested-size': `${effectiveSize}px`,
            '--cover-image': currentTrack?.cover_url ? `url(${JSON.stringify(currentTrack.cover_url)})` : 'none',
        } as CSSProperties}>
            {isExpanded && currentTrack && !isAmbient && (
                <div className="vinyl-resize-grip" role="slider" tabIndex={0} aria-orientation="vertical"
                    aria-label="Изменить размер винила перетаскиванием" aria-valuemin={vinylMin} aria-valuemax={vinylMax}
                    aria-valuenow={effectiveSize} aria-valuetext={`${effectiveSize} px`}
                    title="Потяните вверх или вниз, чтобы изменить размер. Двойной клик сбрасывает размер."
                    onPointerDown={beginVinylResize} onPointerMove={moveVinylResize}
                    onPointerUp={endVinylResize} onPointerCancel={endVinylResize} onLostPointerCapture={endVinylResize}
                    onDoubleClick={() => setVinylSize(defaultSize)}
                    onKeyDown={event => {
                        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                            event.preventDefault()
                            updateVinylSize(effectiveSize + (event.key === 'ArrowUp' ? VINYL_STEP : -VINYL_STEP))
                        } else if (event.key === 'Home' || event.key === 'End') {
                            event.preventDefault()
                            updateVinylSize(event.key === 'Home' ? vinylMin : vinylMax)
                        }
                    }}><span aria-hidden="true" /></div>
            )}
            {isExpanded && currentTrack && (
                <section id="vinyl-player" className="vinyl-player" aria-label="Виниловый плеер">
                    <div className="vinyl-player__art"><VinylRecord coverUrl={currentTrack.cover_url} isPlaying={isPlaying} /></div>
                    <div className="vinyl-player__details">
                        <h2>{currentTrack.title}</h2>
                        <p className="vinyl-player__artist">{currentTrack.artist}</p>
                        <p className="muted">{currentTrack.album}</p>
                        <p role="status">{isLoading ? 'Загрузка…' : isPlaying ? 'Сейчас играет' : status === 'error' ? 'Ошибка воспроизведения' : status === 'ended' ? 'Воспроизведение завершено' : 'На паузе'}</p>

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
                    {isExpanded && currentTrack && (
                        <div className="vinyl-player__size-control">
                            <label htmlFor="vinyl-size">Размер винила</label>
                            <button type="button" className="vinyl-size-step" aria-label="Уменьшить винил" title="Уменьшить винил"
                                disabled={effectiveSize <= vinylMin} onClick={() => updateVinylSize(effectiveSize - VINYL_STEP)}>−</button>
                            <input id="vinyl-size" type="range" min={vinylMin} max={vinylMax} step={VINYL_STEP} value={effectiveSize}
                                onChange={event => updateVinylSize(Number(event.currentTarget.value))} />
                            <button type="button" className="vinyl-size-step" aria-label="Увеличить винил" title="Увеличить винил"
                                disabled={effectiveSize >= vinylMax} onClick={() => updateVinylSize(effectiveSize + VINYL_STEP)}>+</button>
                            <output htmlFor="vinyl-size">{effectiveSize} px</output>
                            <button type="button" className="vinyl-size-step vinyl-size-reset" aria-label="Стандартный размер винила" title="Сбросить размер"
                                disabled={effectiveSize === defaultSize} onClick={() => setVinylSize(defaultSize)}>↺</button>
                        </div>
                    )}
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
