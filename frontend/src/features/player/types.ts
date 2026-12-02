import type { Track } from '../../api'
import type { AudioSource } from './audioSource'

export type PlayerStatus =
    | 'idle'
    | 'loading'
    | 'playing'
    | 'paused'
    | 'ended'
    | 'error'

export interface PlayerState {
    currentTrack: Track | null
    status: PlayerStatus
    currentTime: number
    duration: number
    volume: number
    error: string | null
}

export interface PlayerControls {
    playTrack: (track: Track) => Promise<void>
    play: () => Promise<void>
    pause: () => void
    seek: (seconds: number) => void
    setVolume: (volume: number) => void
    stop: () => void
}

export interface PlayerContextValue extends PlayerControls {
    state: PlayerState
}

export type AudioSourceResolver = (
    track: Track,
) => Promise<AudioSource>