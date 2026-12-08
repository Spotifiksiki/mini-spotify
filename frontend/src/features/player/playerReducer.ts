import type { Track } from '../../api'
import type { PlayerState } from './types'
import { createEmptyQueue } from './queue'
import type { PlaybackQueue } from './queue'

export type PlayerAction =
    | { type: 'LOAD_TRACK'; track: Track }
    | { type: 'LOADING' }
    | { type: 'PLAYING' }
    | { type: 'PAUSED' }
    | { type: 'SET_CURRENT_TIME'; currentTime: number }
    | { type: 'SET_DURATION'; duration: number }
    | { type: 'SET_VOLUME'; volume: number }
    | { type: 'ENDED' }
    | { type: 'ERROR'; error: string }
    | { type: 'SET_QUEUE'; queue: PlaybackQueue }
    | { type: 'RESET' }

export const initialPlayerState: PlayerState = {
    currentTrack: null,
    status: 'idle',
    currentTime: 0,
    duration: 0,
    volume: 1,
    error: null,
    queue: createEmptyQueue(),
}

export function playerReducer(
    state: PlayerState,
    action: PlayerAction,
): PlayerState {
    switch (action.type) {
        case 'LOAD_TRACK':
            return {
                ...state,
                currentTrack: action.track,
                status: 'loading',
                currentTime: 0,
                duration: action.track.duration_ms / 1000,
                error: null,
            }

        case 'LOADING':
            return {
                ...state,
                status: 'loading',
                error: null,
            }

        case 'PLAYING':
            return {
                ...state,
                status: 'playing',
                error: null,
            }

        case 'PAUSED':
            return {
                ...state,
                status: 'paused',
            }

        case 'SET_CURRENT_TIME': {
            if (!Number.isFinite(action.currentTime)) {
                return state
            }

            const currentTime = Math.max(
                0,
                action.currentTime,
            )

            return {
                ...state,
                currentTime:
                    state.duration > 0
                        ? Math.min(currentTime, state.duration)
                        : currentTime,
            }
        }

        case 'SET_DURATION': {
            if (
                !Number.isFinite(action.duration) ||
                action.duration < 0
            ) {
                return state
            }

            return {
                ...state,
                duration: action.duration,
                currentTime: Math.min(
                    state.currentTime,
                    action.duration,
                ),
            }
        }

        case 'SET_VOLUME':
            if (!Number.isFinite(action.volume)) {
                return state
            }

            return {
                ...state,
                volume: Math.min(
                    1,
                    Math.max(0, action.volume),
                ),
            }

        case 'ENDED':
            return {
                ...state,
                status: 'ended',
                currentTime: state.duration,
            }

        case 'ERROR':
            return {
                ...state,
                status: 'error',
                error: action.error,
            }

        case 'SET_QUEUE':
            return {
                ...state,
                queue: action.queue,
            }

        case 'RESET':
            return {
                ...initialPlayerState,
                volume: state.volume,
            }

        default:
            return state
    }
}