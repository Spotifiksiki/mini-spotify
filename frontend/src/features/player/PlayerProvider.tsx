import {
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useRef,
} from 'react'
import type { ReactNode } from 'react'

import { session } from '../../api'
import type { Track } from '../../api'

import { PlayerContext } from './PlayerContext'
import {
    initialPlayerState,
    playerReducer,
} from './playerReducer'
import { isAudioSourceExpired, resolveTrackAudioSource, shouldRefreshAudioSource } from './audioSource'
import type { AudioSource } from './audioSource'
import { getAudioRefreshDelay, getAudioRefreshRetryDelay } from './audioRefresh'
import { sendListeningEvent } from './analytics/listeningEventSender'
import { PlaybackTracker } from './analytics/playbackTracker'
import type { AudioSourceResolver } from './types'
import { addToQueue as appendQueueTrack, canPlayNext, canPlayPrevious, createEmptyQueue, createQueue, getCurrentEntry, moveNext, movePrevious, removeFromQueue as removeQueueEntry, clearPreviousTracks as removePreviousEntries, clearUpcomingTracks as removeUpcomingEntries } from './queue'

import type { PlaybackQueue } from './queue'

interface PlayerProviderProps {
    children: ReactNode
    resolveAudioSource?: AudioSourceResolver
}

function getErrorMessage(error: unknown): string {
    return error instanceof Error
        ? error.message
        : 'Не удалось воспроизвести трек'
}

export function PlayerProvider({
    children,
    resolveAudioSource = resolveTrackAudioSource,
}: PlayerProviderProps) {
    const [state, dispatch] = useReducer(
        playerReducer,
        initialPlayerState,
    )

    const audioRef = useRef<HTMLAudioElement>(null)
    const trackRef = useRef<Track | null>(null)
    const queueRef = useRef<PlaybackQueue>(initialPlayerState.queue)
    const audioSourceRef = useRef<AudioSource | null>(null)
    const preparedSourceRef = useRef<AudioSource | null>(null)
    const sourceGenerationRef = useRef(0)
    const refreshTimerRef = useRef<
        ReturnType<typeof setTimeout> | null
    >(null)
    const refreshPromiseRef = useRef<Promise<AudioSource> | null>(null)
    const pendingPositionRef = useRef<number | null>(null)
    const replacingSourceRef = useRef(false)
    const replacementVersionRef = useRef(0)
    const seekRequestRef = useRef(0)
    const operationRef = useRef(0)
    const playRequestedRef = useRef(false)
    const playStartedRef = useRef(false)
    const sourceReadyRef = useRef(false)
    const loadingRef = useRef(false)
    const endedRef = useRef(false)
    const failedRef = useRef(false)
    const playbackRef = useRef<{ tracker: PlaybackTracker; generation: number } | null>(null)
    const capturePlayback = useCallback(() => {
        const audio = audioRef.current
        if (audio && playbackRef.current) playbackRef.current.tracker.capture(audio.played)
    }, [])
    const finishPlayback = useCallback(() => {
        const playback = playbackRef.current
        if (!playback) return
        capturePlayback()
        playbackRef.current = null
        const event = playback.tracker.finish(audioRef.current?.currentTime ?? 0)
        if (event) void sendListeningEvent(event, playback.generation).catch(() => undefined)
    }, [capturePlayback])
    const clearRefreshTimer = useCallback(() => {
        if (refreshTimerRef.current !== null) {
            clearTimeout(refreshTimerRef.current)
            refreshTimerRef.current = null
        }
    }, [])

    const requestFreshSource = useCallback((track: Track, generation: number) => {
        if (refreshPromiseRef.current) return refreshPromiseRef.current
        const request = resolveAudioSource(track).then((source) => {
            if (generation === sourceGenerationRef.current) {
                preparedSourceRef.current = source
            }
            return source
        })
        refreshPromiseRef.current = request
        void request.finally(() => {
            if (refreshPromiseRef.current === request) refreshPromiseRef.current = null
        }).catch(() => undefined)
        return request
    }, [resolveAudioSource])

    const scheduleRefresh = useCallback(function scheduleRefresh(source: AudioSource, generation: number, retries = 0, allowImmediate = true) {
        clearRefreshTimer()
        const delay = retries === 0
            ? getAudioRefreshDelay(source)
            : getAudioRefreshRetryDelay(source)
        if (delay === null || (retries === 0 && delay === 0 && !allowImmediate)) return
        refreshTimerRef.current = setTimeout(async () => {
            refreshTimerRef.current = null
            const track = trackRef.current
            if (!track || generation !== sourceGenerationRef.current) return
            try {
                const fresh = await requestFreshSource(track, generation)
                if (generation === sourceGenerationRef.current) scheduleRefresh(fresh, generation, 0, false)
            } catch {
                if (generation === sourceGenerationRef.current && retries < 3) {
                    scheduleRefresh(source, generation, retries + 1)
                }
            }
        }, delay)
    }, [clearRefreshTimer, requestFreshSource])

    const replaceSource = useCallback((source: AudioSource, position: number) => {
        const audio = audioRef.current
        if (!audio) return
        capturePlayback()
        replacementVersionRef.current += 1
        replacingSourceRef.current = true
        pendingPositionRef.current = position
        audio.src = source.url
        audio.load()
        try { audio.currentTime = position } catch { /* Wait for metadata. */ }
        audioSourceRef.current = source
        preparedSourceRef.current = null
        sourceReadyRef.current = true
        failedRef.current = false
    }, [capturePlayback])

    const ensureFreshSource = useCallback(async (track: Track, generation: number, force = false, isCurrent: () => boolean = () => true) => {
        const active = audioSourceRef.current
        if (!active || (!force && !shouldRefreshAudioSource(active))) return true
        let fresh = preparedSourceRef.current
        if (!fresh || isAudioSourceExpired(fresh)) {
            fresh = await requestFreshSource(track, generation)
        }
        if (generation !== sourceGenerationRef.current || trackRef.current?.id !== track.id || !isCurrent()) return false
        if (audioSourceRef.current !== fresh) {
            replaceSource(fresh, audioRef.current?.currentTime ?? 0)
            scheduleRefresh(fresh, generation)
        }
        return true
    }, [replaceSource, requestFreshSource, scheduleRefresh])

    const updateQueue = useCallback(
        (queue: PlaybackQueue) => {
            queueRef.current = queue

            dispatch({
                type: 'SET_QUEUE',
                queue,
            })
        },
        [],
    )

    const stop = useCallback(() => {
        finishPlayback()
        operationRef.current += 1
        seekRequestRef.current += 1
        sourceGenerationRef.current += 1
        clearRefreshTimer()
        playRequestedRef.current = false
        playStartedRef.current = false
        sourceReadyRef.current = false
        loadingRef.current = false
        endedRef.current = false
        failedRef.current = false
        trackRef.current = null
        queueRef.current = createEmptyQueue()
        audioSourceRef.current = null
        preparedSourceRef.current = null
        refreshPromiseRef.current = null
        pendingPositionRef.current = null
        replacingSourceRef.current = false
        const audio = audioRef.current

        if (audio) {
            audio.pause()
            audio.removeAttribute('src')
            audio.load()
        }

        dispatch({ type: 'RESET' })
    }, [clearRefreshTimer, finishPlayback])

    const startTrack = useCallback(
        async (track: Track, resume = false) => {
            const audio = audioRef.current

            if (!audio) {
                return
            }

            const position = resume ? audio.currentTime : 0
            if (resume) capturePlayback()
            else finishPlayback()
            const operation = ++operationRef.current
            seekRequestRef.current += 1
            sourceGenerationRef.current += 1
            const generation = sourceGenerationRef.current
            clearRefreshTimer()
            trackRef.current = track
            audioSourceRef.current = null
            preparedSourceRef.current = null
            refreshPromiseRef.current = null
            pendingPositionRef.current = null
            playRequestedRef.current = true
            playStartedRef.current = false
            sourceReadyRef.current = false
            loadingRef.current = true
            endedRef.current = false
            failedRef.current = false
            if (!resume || !playbackRef.current) {
                playbackRef.current = session.getToken()
                    ? { tracker: new PlaybackTracker(track), generation: session.getGeneration() }
                    : null
            }

            audio.pause()
            audio.removeAttribute('src')
            audio.load()

            dispatch({
                type: 'LOAD_TRACK',
                track,
            })

            try {
                const source = await resolveAudioSource(track)

                if (operation !== operationRef.current) {
                    return
                }

                audioSourceRef.current = source
                audio.src = source.url
                sourceReadyRef.current = true
                loadingRef.current = false

                audio.load()
                if (position > 0) {
                    pendingPositionRef.current = position
                    try { audio.currentTime = position } catch { /* Wait for metadata. */ }
                }
                scheduleRefresh(source, generation)

                if (!playRequestedRef.current) {
                    dispatch({ type: 'PAUSED' })
                    return
                }

                await audio.play()

                if (
                    operation !== operationRef.current ||
                    !playRequestedRef.current
                ) {
                    return
                }

                playStartedRef.current = true
                dispatch({ type: 'PLAYING' })
            } catch (error) {
                if (operation !== operationRef.current) {
                    return
                }

                loadingRef.current = false
                playRequestedRef.current = false
                failedRef.current = true

                dispatch({
                    type: 'ERROR',
                    error: getErrorMessage(error),
                })
            }
        },
        [resolveAudioSource, clearRefreshTimer, scheduleRefresh, finishPlayback, capturePlayback],
    )

    const playTrack = useCallback(
        async (
            track: Track,
            tracks: Track[] = [track],
        ) => {
            const containsTrack = tracks.some(
                (item) => item.id === track.id,
            )

            const queueTracks = containsTrack
                ? tracks
                : [track]

            updateQueue(
                createQueue(
                    queueTracks,
                    track.id,
                ),
            )

            await startTrack(track)
        },
        [startTrack, updateQueue],
    )

    const addToQueue = useCallback(
        (track: Track) => {
            const queue = appendQueueTrack(
                queueRef.current,
                track,
            )

            updateQueue(queue)
        },
        [updateQueue],
    )

    const playNext = useCallback(async () => {
        const currentQueue = queueRef.current

        if (!canPlayNext(currentQueue)) {
            return
        }

        const nextQueue = moveNext(currentQueue)
        const nextEntry = getCurrentEntry(nextQueue)

        if (!nextEntry) {
            return
        }

        updateQueue(nextQueue)

        await startTrack(nextEntry.track)
    }, [startTrack, updateQueue])

    const playPrevious = useCallback(async () => {
        const currentQueue = queueRef.current

        if (!canPlayPrevious(currentQueue)) {
            return
        }

        const previousQueue = movePrevious(
            currentQueue,
        )

        const previousEntry = getCurrentEntry(
            previousQueue,
        )

        if (!previousEntry) {
            return
        }

        updateQueue(previousQueue)

        await startTrack(previousEntry.track)
    }, [startTrack, updateQueue])

    const removeFromQueue = useCallback(
        (entryId: string) => {
            const currentQueue = queueRef.current

            const currentEntry = getCurrentEntry(
                currentQueue,
            )

            const removedIndex =
                currentQueue.entries.findIndex(
                    (entry) => entry.id === entryId,
                )

            if (removedIndex === -1) {
                return
            }

            const nextQueue = removeQueueEntry(
                currentQueue,
                entryId,
            )

            const isCurrentRemoved =
                currentEntry?.id === entryId

            if (!isCurrentRemoved) {
                updateQueue(nextQueue)
                return
            }

            const nextEntry =
                nextQueue.entries[removedIndex]

            if (!nextEntry) {
                stop()
                return
            }

            updateQueue({
                ...nextQueue,
                currentIndex: removedIndex,
            })

            void startTrack(nextEntry.track)
        },
        [startTrack, stop, updateQueue],
    )

    const clearQueue = useCallback(() => {
        stop()
    }, [stop])

    const clearPreviousTracks = useCallback(() => {
        const queue = removePreviousEntries(
            queueRef.current,
        )

        updateQueue(queue)
    }, [updateQueue])

    const clearUpcomingTracks = useCallback(() => {
        const queue = removeUpcomingEntries(
            queueRef.current,
        )

        updateQueue(queue)
    }, [updateQueue])

    const playNextRef = useRef(playNext)

    useEffect(() => {
        playNextRef.current = playNext
    }, [playNext])

    const play = useCallback(async () => {
        const audio = audioRef.current
        const track = trackRef.current

        if (!audio || !track) {
            return
        }

        playRequestedRef.current = true
        playStartedRef.current = false

        if (loadingRef.current) {
            dispatch({ type: 'LOADING' })
            return
        }

        if (
            !sourceReadyRef.current ||
            failedRef.current
        ) {
            await startTrack(track, failedRef.current && sourceReadyRef.current)
            return
        }

        if (endedRef.current || audio.ended) {
            await startTrack(track, !audio.ended)
            return
        }

        const operation = ++operationRef.current
        const generation = sourceGenerationRef.current

        try {
            if (!await ensureFreshSource(
                track,
                generation,
                isAudioSourceExpired(audioSourceRef.current!),
                () => operation === operationRef.current && playRequestedRef.current,
            )) return
            const replacementVersion = replacementVersionRef.current
            if (operation !== operationRef.current || !playRequestedRef.current) {
                if (generation === sourceGenerationRef.current && replacementVersion === replacementVersionRef.current) {
                    replacingSourceRef.current = false
                }
                return
            }
            dispatch({ type: 'LOADING' })

            await audio.play()
            if (generation === sourceGenerationRef.current && replacementVersion === replacementVersionRef.current && operation === operationRef.current) {
                replacingSourceRef.current = false
            }

            if (
                operation !== operationRef.current ||
                !playRequestedRef.current
            ) {
                return
            }

            playStartedRef.current = true
            dispatch({ type: 'PLAYING' })
        } catch (error) {
            if (generation === sourceGenerationRef.current && operation === operationRef.current) replacingSourceRef.current = false
            if (
                operation !== operationRef.current ||
                !playRequestedRef.current
            ) {
                return
            }

            playRequestedRef.current = false
            failedRef.current = true

            dispatch({
                type: 'ERROR',
                error: getErrorMessage(error),
            })
        }
    }, [startTrack, ensureFreshSource])

    const pause = useCallback(() => {
        playRequestedRef.current = false
        playStartedRef.current = false
        replacingSourceRef.current = false

        const audio = audioRef.current

        if (!audio || !trackRef.current) {
            return
        }

        if (!loadingRef.current) {
            operationRef.current += 1
        }

        audio.pause()

        dispatch({ type: 'PAUSED' })
    }, [])

    const seek = useCallback((seconds: number) => {
        const audio = audioRef.current
        const track = trackRef.current

        if (
            !audio ||
            !sourceReadyRef.current ||
            !Number.isFinite(seconds) ||
            !Number.isFinite(audio.duration) ||
            audio.duration <= 0
        ) {
            return
        }

        const position = Math.min(
            audio.duration,
            Math.max(0, seconds),
        )
        const request = ++seekRequestRef.current

        if (track && audioSourceRef.current && shouldRefreshAudioSource(audioSourceRef.current)) {
            const generation = sourceGenerationRef.current
            const wasPlaying = playRequestedRef.current
            const operation = ++operationRef.current
            void ensureFreshSource(track, generation, false, () => request === seekRequestRef.current && operation === operationRef.current).then(async (current) => {
                if (!current || request !== seekRequestRef.current || operation !== operationRef.current) return
                const currentAudio = audioRef.current
                if (!currentAudio) return
                const replacementVersion = replacementVersionRef.current
                try { currentAudio.currentTime = position } catch { pendingPositionRef.current = position }
                dispatch({ type: 'SET_CURRENT_TIME', currentTime: position })
                if (wasPlaying && playRequestedRef.current) {
                    dispatch({ type: 'LOADING' })
                    await currentAudio.play()
                    if (generation === sourceGenerationRef.current && request === seekRequestRef.current && operation === operationRef.current && playRequestedRef.current) {
                        playStartedRef.current = true
                        dispatch({ type: 'PLAYING' })
                    }
                }
                if (generation === sourceGenerationRef.current && request === seekRequestRef.current && operation === operationRef.current && replacementVersion === replacementVersionRef.current) {
                    replacingSourceRef.current = false
                }
            }).catch((error: unknown) => {
                if (generation === sourceGenerationRef.current && request === seekRequestRef.current && operation === operationRef.current) {
                    replacingSourceRef.current = false
                    dispatch({ type: 'ERROR', error: getErrorMessage(error) })
                }
            })
            return
        }

        try {
            audio.currentTime = position

            dispatch({
                type: 'SET_CURRENT_TIME',
                currentTime: position,
            })
        } catch {
            // Источник пока не поддерживает перемотку.
        }
    }, [ensureFreshSource])

    const setVolume = useCallback((volume: number) => {
        if (!Number.isFinite(volume)) {
            return
        }

        const value = Math.min(
            1,
            Math.max(0, volume),
        )

        const audio = audioRef.current

        if (audio) {
            audio.volume = value
        }

        dispatch({
            type: 'SET_VOLUME',
            volume: value,
        })
    }, [])

    useEffect(() => {
        const audio = audioRef.current

        if (!audio) {
            return
        }

        function onPlaying() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current ||
                !playRequestedRef.current ||
                !playStartedRef.current
            ) {
                return
            }

            dispatch({ type: 'PLAYING' })
        }

        function onPause() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current ||
                endedRef.current ||
                failedRef.current ||
                replacingSourceRef.current ||
                !audio!.paused
            ) {
                return
            }

            if (playRequestedRef.current) {
                operationRef.current += 1
                playRequestedRef.current = false
                playStartedRef.current = false
            }

            dispatch({ type: 'PAUSED' })
        }

        function onTimeUpdate() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current
            ) {
                return
            }

            dispatch({
                type: 'SET_CURRENT_TIME',
                currentTime: audio!.currentTime,
            })
        }

        function onDurationChange() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current
            ) {
                return
            }

            if (pendingPositionRef.current !== null) {
                try {
                    audio!.currentTime = pendingPositionRef.current
                    pendingPositionRef.current = null
                } catch { /* Wait for metadata. */ }
            }

            dispatch({
                type: 'SET_DURATION',
                duration: audio!.duration,
            })
        }

        function onVolumeChange() {
            dispatch({
                type: 'SET_VOLUME',
                volume: audio!.volume,
            })
        }

        function onWaiting() {
            if (
                trackRef.current &&
                sourceReadyRef.current &&
                playRequestedRef.current &&
                playStartedRef.current
            ) {
                dispatch({ type: 'LOADING' })
            }
        }

        function onEnded() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current ||
                endedRef.current ||
                !audio!.ended
            ) {
                return
            }

            operationRef.current += 1
            playRequestedRef.current = false
            playStartedRef.current = false
            endedRef.current = true
            finishPlayback()

            dispatch({ type: 'ENDED' })

            if (canPlayNext(queueRef.current)) {
                void playNextRef.current()
            }
        }

        function onError() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current ||
                !audio!.error
            ) {
                return
            }

            operationRef.current += 1
            seekRequestRef.current += 1
            playRequestedRef.current = false
            playStartedRef.current = false
            failedRef.current = true
            capturePlayback()
            replacingSourceRef.current = false
            pendingPositionRef.current = null

            dispatch({
                type: 'ERROR',
                error: 'Не удалось загрузить аудиозапись',
            })
        }

        audio.addEventListener('playing', onPlaying)
        audio.addEventListener('pause', onPause)
        audio.addEventListener('timeupdate', onTimeUpdate)
        audio.addEventListener(
            'loadedmetadata',
            onDurationChange,
        )
        audio.addEventListener(
            'durationchange',
            onDurationChange,
        )
        audio.addEventListener(
            'volumechange',
            onVolumeChange,
        )
        audio.addEventListener('waiting', onWaiting)
        audio.addEventListener('ended', onEnded)
        audio.addEventListener('error', onError)

        return () => {
            audio.removeEventListener(
                'playing',
                onPlaying,
            )
            audio.removeEventListener('pause', onPause)
            audio.removeEventListener(
                'timeupdate',
                onTimeUpdate,
            )
            audio.removeEventListener(
                'loadedmetadata',
                onDurationChange,
            )
            audio.removeEventListener(
                'durationchange',
                onDurationChange,
            )
            audio.removeEventListener(
                'volumechange',
                onVolumeChange,
            )
            audio.removeEventListener(
                'waiting',
                onWaiting,
            )
            audio.removeEventListener('ended', onEnded)
            audio.removeEventListener('error', onError)

            operationRef.current += 1
            seekRequestRef.current += 1
            sourceGenerationRef.current += 1
            clearRefreshTimer()
            refreshPromiseRef.current = null
            preparedSourceRef.current = null
            audioSourceRef.current = null
            pendingPositionRef.current = null
            playRequestedRef.current = false
            playStartedRef.current = false
            sourceReadyRef.current = false
            loadingRef.current = false
            trackRef.current = null
            playbackRef.current = null

            audio.pause()
            audio.removeAttribute('src')
            audio.load()
        }
    }, [clearRefreshTimer, finishPlayback, capturePlayback])

    useEffect(() => {
        let generation = session.getGeneration()
        return session.subscribe(() => {
            if (!session.getToken() || session.getGeneration() !== generation) {
                stop()
            }
            generation = session.getGeneration()
        })
    }, [stop])

    const value = useMemo(
        () => ({
            state,
            playTrack,
            play,
            pause,
            seek,
            setVolume,
            stop,
            addToQueue,
            removeFromQueue,
            clearQueue,
            clearPreviousTracks,
            clearUpcomingTracks,
            playNext,
            playPrevious,
        }),
        [
            state,
            playTrack,
            play,
            pause,
            seek,
            setVolume,
            stop,
            addToQueue,
            removeFromQueue,
            clearQueue,
            clearPreviousTracks,
            clearUpcomingTracks,
            playNext,
            playPrevious,
        ],
    )

    return (
        <PlayerContext.Provider value={value}>
            <audio
                ref={audioRef}
                preload="metadata"
                aria-hidden="true"
            />

            {children}
        </PlayerContext.Provider>
    )
}
