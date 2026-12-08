import type { Track } from '../../api'
import type { AudioSource } from './audioSource'
import type { PlaybackQueue } from './queue'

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
    queue: PlaybackQueue
}

export interface PlayerControls {
    playTrack: (track: Track, tracks?: Track[]) => Promise<void>
    play: () => Promise<void>
    pause: () => void
    seek: (seconds: number) => void
    setVolume: (volume: number) => void
    stop: () => void
    addToQueue: (track: Track) => void
    removeFromQueue: (entryId: string) => void
    clearQueue: () => void
    clearPreviousTracks: () => void
    clearUpcomingTracks: () => void
    playNext: () => Promise<void>
    playPrevious: () => Promise<void>
}

export interface PlayerContextValue extends PlayerControls {
    state: PlayerState
}

export type AudioSourceResolver = (
    track: Track,
) => Promise<AudioSource>