import { describe, expect, it } from 'vitest'
import type { Track } from '../../api'
import { createQueue } from './queue'

import {
    initialPlayerState,
    playerReducer,
} from './playerReducer'

const track = {
    id: 'track-1',
    title: 'Test track',
    artist: 'Test artist',
    genre: 'Rock',
    duration_ms: 120000,
} as Track

describe('playerReducer', () => {
    it('loads a track and resets playback position', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                currentTime: 20,
                volume: 0.5,
            },
            {
                type: 'LOAD_TRACK',
                track,
            },
        )

        expect(state.currentTrack).toEqual(track)
        expect(state.status).toBe('loading')
        expect(state.currentTime).toBe(0)
        expect(state.duration).toBe(120)
        expect(state.volume).toBe(0.5)
        expect(state.error).toBeNull()
    })

    it('changes playback status', () => {
        const playing = playerReducer(
            initialPlayerState,
            { type: 'PLAYING' },
        )

        expect(playing.status).toBe('playing')

        const paused = playerReducer(
            playing,
            { type: 'PAUSED' },
        )

        expect(paused.status).toBe('paused')
    })

    it('updates current playback position', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                duration: 120,
            },
            {
                type: 'SET_CURRENT_TIME',
                currentTime: 30,
            },
        )

        expect(state.currentTime).toBe(30)
    })

    it('limits playback position to track duration', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                duration: 120,
            },
            {
                type: 'SET_CURRENT_TIME',
                currentTime: 150,
            },
        )

        expect(state.currentTime).toBe(120)
    })

    it('updates track duration', () => {
        const state = playerReducer(
            initialPlayerState,
            {
                type: 'SET_DURATION',
                duration: 90,
            },
        )

        expect(state.duration).toBe(90)
    })

    it('limits volume to the valid range', () => {
        const maximum = playerReducer(
            initialPlayerState,
            {
                type: 'SET_VOLUME',
                volume: 2,
            },
        )

        const minimum = playerReducer(
            initialPlayerState,
            {
                type: 'SET_VOLUME',
                volume: -1,
            },
        )

        expect(maximum.volume).toBe(1)
        expect(minimum.volume).toBe(0)
    })

    it('marks playback as ended', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                currentTrack: track,
                duration: 120,
                status: 'playing',
            },
            { type: 'ENDED' },
        )

        expect(state.status).toBe('ended')
        expect(state.currentTime).toBe(120)
    })

    it('stores playback errors', () => {
        const state = playerReducer(
            initialPlayerState,
            {
                type: 'ERROR',
                error: 'Audio error',
            },
        )

        expect(state.status).toBe('error')
        expect(state.error).toBe('Audio error')
    })

    it('resets playback and preserves volume', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                currentTrack: track,
                currentTime: 50,
                duration: 120,
                status: 'playing',
                volume: 0.4,
            },
            { type: 'RESET' },
        )

        expect(state).toEqual({
            ...initialPlayerState,
            volume: 0.4,
        })
    })

    it('ignores invalid numeric values', () => {
        const state = playerReducer(
            initialPlayerState,
            {
                type: 'SET_DURATION',
                duration: Infinity,
            },
        )

        expect(state).toBe(initialPlayerState)
    })

    it('updates the playback queue', () => {
        const queue = createQueue([track])

        const state = playerReducer(
            initialPlayerState,
            {
                type: 'SET_QUEUE',
                queue,
            },
        )

        expect(state.queue).toEqual(queue)
    })

    it('preserves the queue when loading a track', () => {
        const queue = createQueue([track])

        const state = playerReducer(
            {
                ...initialPlayerState,
                queue,
            },
            {
                type: 'LOAD_TRACK',
                track,
            },
        )

        expect(state.queue).toEqual(queue)
        expect(state.currentTrack).toEqual(track)
    })

    it('preserves playback state when updating the queue', () => {
        const queue = createQueue([track])

        const state = playerReducer(
            {
                ...initialPlayerState,
                currentTrack: track,
                status: 'playing',
                currentTime: 40,
                duration: 120,
                volume: 0.5,
            },
            {
                type: 'SET_QUEUE',
                queue,
            },
        )

        expect(state.queue).toEqual(queue)
        expect(state.currentTrack).toEqual(track)
        expect(state.status).toBe('playing')
        expect(state.currentTime).toBe(40)
        expect(state.volume).toBe(0.5)
    })

    it('clears the queue when resetting playback', () => {
        const state = playerReducer(
            {
                ...initialPlayerState,
                queue: createQueue([track]),
                currentTrack: track,
                status: 'playing',
                volume: 0.4,
            },
            {
                type: 'RESET',
            },
        )

        expect(state.queue.entries).toEqual([])
        expect(state.queue.currentIndex).toBe(-1)
        expect(state.currentTrack).toBeNull()
        expect(state.status).toBe('idle')
        expect(state.volume).toBe(0.4)
    })
})