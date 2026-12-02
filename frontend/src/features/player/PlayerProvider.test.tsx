// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest'

import { session } from '../../api'
import type { Track } from '../../api'

import { PlayerProvider } from './PlayerProvider'
import { usePlayer } from './usePlayer'
import type { AudioSource } from './audioSource'
import type {
    AudioSourceResolver,
    PlayerContextValue,
} from './types'

const track = {
    id: 'track-1',
    title: 'Test track',
    artist: 'Test artist',
    genre: 'Rock',
    duration_ms: 120000,
} as Track

const secondTrack = {
    ...track,
    id: 'track-2',
    title: 'Second track',
}

const thirdTrack = {
    ...track,
    id: 'track-3',
    title: 'Third track',
}

describe('PlayerProvider', () => {
    let container: HTMLDivElement
    let root: Root
    let player: PlayerContextValue

    function Consumer() {
        player = usePlayer()
        return null
    }

    async function renderPlayer(
        resolveAudioSource: AudioSourceResolver =
            async () => ({
                url: '/audio/test.wav',
                expiresAt: null,
            }),
    ) {
        await act(async () => {
            root.render(
                <PlayerProvider
                    resolveAudioSource={resolveAudioSource}
                >
                    <Consumer />
                </PlayerProvider>,
            )
        })
    }

    beforeEach(() => {
        vi.stubGlobal(
            'IS_REACT_ACT_ENVIRONMENT',
            true,
        )

        vi.spyOn(
            HTMLMediaElement.prototype,
            'play',
        ).mockResolvedValue(undefined)

        vi.spyOn(
            HTMLMediaElement.prototype,
            'pause',
        ).mockImplementation(() => undefined)

        vi.spyOn(
            HTMLMediaElement.prototype,
            'load',
        ).mockImplementation(() => undefined)

        session.clear()

        container = document.createElement('div')
        document.body.appendChild(container)

        root = createRoot(container)
    })

    afterEach(async () => {
        await act(async () => {
            root.unmount()
        })

        container.remove()

        session.clear()
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
    })

    it('creates only one audio element', async () => {
        await renderPlayer()

        expect(
            container.querySelectorAll('audio'),
        ).toHaveLength(1)

        expect(player.state.status).toBe('idle')
    })

    it('loads and plays a selected track', async () => {
        const resolveSource = vi.fn(
            async () => ({
                url: '/audio/test.wav',
                expiresAt: null,
            }),
        )

        await renderPlayer(resolveSource)

        await act(async () => {
            await player.playTrack(track)
        })

        expect(resolveSource).toHaveBeenCalledWith(track)
        expect(player.state.currentTrack).toEqual(track)
        expect(player.state.status).toBe('playing')

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('pauses and resumes playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.pause()
        })

        expect(player.state.status).toBe('paused')

        await act(async () => {
            await player.play()
        })

        expect(player.state.status).toBe('playing')
    })

    it('updates volume', async () => {
        await renderPlayer()

        await act(async () => {
            player.setVolume(0.5)
        })

        const audio = container.querySelector('audio')!

        expect(audio.volume).toBe(0.5)
        expect(player.state.volume).toBe(0.5)
    })

    it('seeks to a new playback position', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        const audio = container.querySelector('audio')!

        Object.defineProperty(audio, 'duration', {
            configurable: true,
            value: 120,
        })

        await act(async () => {
            player.seek(40)
        })

        expect(audio.currentTime).toBe(40)
        expect(player.state.currentTime).toBe(40)
    })

    it('handles playback completion', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        const audio = container.querySelector('audio')!

        await act(async () => {
            audio.dispatchEvent(new Event('ended'))
        })

        expect(player.state.status).toBe('ended')
    })

    it('handles audio source errors', async () => {
        await renderPlayer(async () => {
            throw new Error('Source unavailable')
        })

        await act(async () => {
            await player.playTrack(track)
        })

        expect(player.state.status).toBe('error')
        expect(player.state.error).toBe(
            'Source unavailable',
        )
    })

    it('handles rejected play requests', async () => {
        vi.mocked(
            HTMLMediaElement.prototype.play,
        ).mockRejectedValueOnce(
            new Error('Playback failed'),
        )

        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        expect(player.state.status).toBe('error')
        expect(player.state.error).toBe(
            'Playback failed',
        )
    })

    it('ignores an outdated audio source request', async () => {
        let resolveFirst!: (source: AudioSource) => void

        const firstSource = new Promise<AudioSource>(
            (resolve) => {
                resolveFirst = resolve
            },
        )

        await renderPlayer((selectedTrack) => {
            return selectedTrack.id === track.id
                ? firstSource
                : Promise.resolve({
                    url: '/audio/second.wav',
                    expiresAt: null,
                })
        })

        let firstPlayback!: Promise<void>

        await act(async () => {
            firstPlayback = player.playTrack(track)
        })

        await act(async () => {
            await player.playTrack(secondTrack)
        })

        await act(async () => {
            resolveFirst({
                url: '/audio/first.wav',
                expiresAt: null,
            })
            await firstPlayback
        })

        const audio = container.querySelector('audio')!

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(audio.getAttribute('src')).toBe(
            '/audio/second.wav',
        )
    })

    it('stops playback when the session is cleared', async () => {
        session.setSession({
            access_token: 'test-token',
            expires_in: 28800,
        })

        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        expect(player.state.queue.entries).toHaveLength(2)

        await act(async () => {
            session.clear()
        })

        expect(player.state.currentTrack).toBeNull()
        expect(player.state.status).toBe('idle')
        expect(player.state.queue.entries).toEqual([])

        expect(
            player.state.queue.currentIndex,
        ).toBe(-1)
    })

    it('creates a queue when playing a track', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        expect(player.state.queue.entries).toHaveLength(1)

        expect(
            player.state.queue.entries[0]?.track,
        ).toEqual(track)

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)
    })

    it('adds a track without interrupting playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        expect(player.state.queue.entries).toHaveLength(2)

        expect(
            player.state.queue.entries[1]?.track,
        ).toEqual(secondTrack)

        expect(player.state.currentTrack).toEqual(track)
        expect(player.state.status).toBe('playing')

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('plays the next track in the queue', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
            player.addToQueue(thirdTrack)
        })

        await act(async () => {
            await player.playNext()
        })

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(
            player.state.queue.currentIndex,
        ).toBe(1)

        expect(player.state.queue.entries).toHaveLength(3)
        expect(player.state.status).toBe('playing')
    })

    it('plays the previous track in the queue', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        await act(async () => {
            await player.playNext()
        })

        await act(async () => {
            await player.playPrevious()
        })

        expect(player.state.currentTrack).toEqual(track)

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)

        expect(player.state.queue.entries).toHaveLength(2)
    })

    it('does not move beyond queue boundaries', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            await player.playPrevious()
            await player.playNext()
        })

        expect(player.state.currentTrack).toEqual(track)

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('automatically plays the next track when playback ends', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        const audio = container.querySelector('audio')!

        await act(async () => {
            audio.dispatchEvent(new Event('ended'))
        })

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(
            player.state.queue.currentIndex,
        ).toBe(1)

        expect(player.state.status).toBe('playing')

        expect(
            container.querySelectorAll('audio'),
        ).toHaveLength(1)
    })

    it('does not restart playback after the last queued track ends', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        await act(async () => {
            await player.playNext()
        })

        const audio = container.querySelector('audio')!

        await act(async () => {
            audio.dispatchEvent(new Event('ended'))
        })

        expect(player.state.status).toBe('ended')

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(
            player.state.queue.currentIndex,
        ).toBe(1)

        expect(player.state.queue.entries).toHaveLength(2)

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(2)
    })

    it('removes a queued track without interrupting playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
            player.addToQueue(thirdTrack)
        })

        const entryId =
            player.state.queue.entries[1]!.id

        await act(async () => {
            player.removeFromQueue(entryId)
        })

        expect(
            player.state.queue.entries.map(
                (entry) => entry.track.id,
            ),
        ).toEqual([
            track.id,
            thirdTrack.id,
        ])

        expect(player.state.currentTrack).toEqual(track)
        expect(player.state.status).toBe('playing')

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('plays the next track when the current entry is removed', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        const entryId =
            player.state.queue.entries[0]!.id

        await act(async () => {
            player.removeFromQueue(entryId)
        })

        expect(player.state.currentTrack).toEqual(
            secondTrack,
        )

        expect(player.state.queue.entries).toHaveLength(1)

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)

        expect(player.state.status).toBe('playing')
    })

    it('stops playback when the only queue entry is removed', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        const entryId =
            player.state.queue.entries[0]!.id

        await act(async () => {
            player.removeFromQueue(entryId)
        })

        expect(player.state.currentTrack).toBeNull()
        expect(player.state.status).toBe('idle')
        expect(player.state.queue.entries).toEqual([])

        expect(
            player.state.queue.currentIndex,
        ).toBe(-1)
    })

    it('clears the queue and stops playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        await act(async () => {
            player.clearQueue()
        })

        expect(player.state.queue.entries).toEqual([])

        expect(
            player.state.queue.currentIndex,
        ).toBe(-1)

        expect(player.state.currentTrack).toBeNull()
        expect(player.state.status).toBe('idle')
    })

    it('starts playback from a queue without a current track', async () => {
        await renderPlayer()

        await act(async () => {
            player.addToQueue(track)
        })

        expect(player.state.currentTrack).toBeNull()
        expect(player.state.queue.entries).toHaveLength(1)

        expect(
            player.state.queue.currentIndex,
        ).toBe(-1)

        await act(async () => {
            await player.playNext()
        })

        expect(player.state.currentTrack).toEqual(track)
        expect(player.state.status).toBe('playing')

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)
    })

    it('preserves the queue when retrying playback', async () => {
        vi.mocked(
            HTMLMediaElement.prototype.play,
        ).mockRejectedValueOnce(
            new Error('Playback failed'),
        )

        await renderPlayer()

        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            player.addToQueue(secondTrack)
        })

        expect(player.state.status).toBe('error')

        await act(async () => {
            await player.play()
        })

        expect(player.state.status).toBe('playing')
        expect(player.state.currentTrack).toEqual(track)
        expect(player.state.queue.entries).toHaveLength(2)
    })

    it('starts the selected track from a catalog queue', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                secondTrack,
                [track, secondTrack, thirdTrack],
            )
        })

        expect(
            player.state.queue.entries.map(
                (entry) => entry.track,
            ),
        ).toEqual([
            track,
            secondTrack,
            thirdTrack,
        ])

        expect(
            player.state.queue.currentIndex,
        ).toBe(1)

        expect(
            player.state.currentTrack,
        ).toEqual(secondTrack)
    })

    it('clears previous tracks without interrupting playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                secondTrack,
                [track, secondTrack, thirdTrack],
            )
        })

        const audio = container.querySelector('audio')!

        const source = audio.getAttribute('src')

        Object.defineProperty(audio, 'duration', {
            configurable: true,
            value: 120,
        })

        await act(async () => {
            player.seek(25)
        })

        expect(audio.currentTime).toBe(25)
        expect(player.state.currentTime).toBe(25)

        await act(async () => {
            player.clearPreviousTracks()
        })

        expect(
            player.state.queue.entries.map(
                (entry) => entry.track,
            ),
        ).toEqual([
            secondTrack,
            thirdTrack,
        ])

        expect(
            player.state.queue.currentIndex,
        ).toBe(0)

        expect(
            player.state.currentTrack,
        ).toEqual(secondTrack)

        expect(player.state.status).toBe('playing')

        expect(
            audio.getAttribute('src'),
        ).toBe(source)

        expect(audio.currentTime).toBe(25)

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('clears upcoming tracks without interrupting playback', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                secondTrack,
                [track, secondTrack, thirdTrack],
            )
        })

        await act(async () => {
            player.clearUpcomingTracks()
        })

        expect(
            player.state.queue.entries.map(
                (entry) => entry.track,
            ),
        ).toEqual([
            track,
            secondTrack,
        ])

        expect(
            player.state.queue.currentIndex,
        ).toBe(1)

        expect(
            player.state.currentTrack,
        ).toEqual(secondTrack)

        expect(player.state.status).toBe('playing')

        expect(
            HTMLMediaElement.prototype.play,
        ).toHaveBeenCalledTimes(1)
    })

    it('plays the next catalog track after the current track ends', async () => {
        await renderPlayer()

        await act(async () => {
            await player.playTrack(
                secondTrack,
                [track, secondTrack, thirdTrack],
            )
        })

        const audio = container.querySelector('audio')!

        await act(async () => {
            audio.dispatchEvent(
                new Event('ended'),
            )
        })

        expect(
            player.state.currentTrack,
        ).toEqual(thirdTrack)

        expect(
            player.state.queue.currentIndex,
        ).toBe(2)
    })
})