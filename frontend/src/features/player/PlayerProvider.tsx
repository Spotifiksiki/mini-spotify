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
import { resolveTrackAudioSource } from './audioSource'
import type { AudioSource } from './audioSource'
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
    const operationRef = useRef(0)
    const playRequestedRef = useRef(false)
    const sourceReadyRef = useRef(false)
    const loadingRef = useRef(false)
    const endedRef = useRef(false)
    const failedRef = useRef(false)
    const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
        clearTimeout(refreshTimerRef.current)
        refreshTimerRef.current = null
    }
}, [])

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
        operationRef.current += 1
        sourceGenerationRef.current += 1
        clearRefreshTimer()
        playRequestedRef.current = false
        sourceReadyRef.current = false
        loadingRef.current = false
        endedRef.current = false
        failedRef.current = false
        trackRef.current = null
        queueRef.current = createEmptyQueue()
        audioSourceRef.current = null
        preparedSourceRef.current = null
        const audio = audioRef.current

        if (audio) {
            audio.pause()
            audio.removeAttribute('src')
            audio.load()
        }

        dispatch({ type: 'RESET' })
    }, [clearRefreshTimer])

    const startTrack = useCallback(
        async (track: Track) => {
            const audio = audioRef.current

            if (!audio) {
                return
            }

            const operation = ++operationRef.current
            sourceGenerationRef.current += 1
            clearRefreshTimer()
            trackRef.current = track
            audioSourceRef.current = null
            preparedSourceRef.current = null
            playRequestedRef.current = true
            sourceReadyRef.current = false
            loadingRef.current = true
            endedRef.current = false
            failedRef.current = false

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
        [resolveAudioSource, clearRefreshTimer],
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

        if (loadingRef.current) {
            dispatch({ type: 'LOADING' })
            return
        }

        if (
            !sourceReadyRef.current ||
            failedRef.current
        ) {
            await startTrack(track)
            return
        }

        const operation = ++operationRef.current

        try {
            if (endedRef.current || audio.ended) {
                audio.currentTime = 0
                endedRef.current = false
            }

            dispatch({ type: 'LOADING' })

            await audio.play()

            if (
                operation !== operationRef.current ||
                !playRequestedRef.current
            ) {
                return
            }

            dispatch({ type: 'PLAYING' })
        } catch (error) {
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
    }, [startTrack])

    const pause = useCallback(() => {
        playRequestedRef.current = false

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

        try {
            audio.currentTime = position

            dispatch({
                type: 'SET_CURRENT_TIME',
                currentTime: position,
            })
        } catch {
            // Источник пока не поддерживает перемотку.
        }
    }, [])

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
                !playRequestedRef.current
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
                playRequestedRef.current
            ) {
                return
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
                playRequestedRef.current
            ) {
                dispatch({ type: 'LOADING' })
            }
        }

        function onEnded() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current ||
                endedRef.current
            ) {
                return
            }

            operationRef.current += 1
            playRequestedRef.current = false
            endedRef.current = true

            dispatch({ type: 'ENDED' })

            if (canPlayNext(queueRef.current)) {
                void playNextRef.current()
            }
        }

        function onError() {
            if (
                !trackRef.current ||
                !sourceReadyRef.current
            ) {
                return
            }

            operationRef.current += 1
            playRequestedRef.current = false
            failedRef.current = true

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
            playRequestedRef.current = false
            sourceReadyRef.current = false
            loadingRef.current = false
            trackRef.current = null

            audio.pause()
            audio.removeAttribute('src')
            audio.load()
        }
    }, [])

    useEffect(() => {
        return session.subscribe(() => {
            if (!session.getToken()) {
                stop()
            }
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