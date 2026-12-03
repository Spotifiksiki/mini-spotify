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
        vi.useRealTimers()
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

        Object.defineProperty(audio, 'ended', {
            configurable: true,
            value: true,
        })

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
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })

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
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })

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
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })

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

    it('keeps a paused source request paused when it resolves', async () => {
        let resolveSource!: (source: AudioSource) => void
        const source = new Promise<AudioSource>((resolve) => {
            resolveSource = resolve
        })
        await renderPlayer(() => source)

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            player.pause()
            resolveSource({ url: '/audio/test.wav', expiresAt: null })
            await playback
        })

        expect(player.state.status).toBe('paused')
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    })

    it('ignores a pending play rejection after pause', async () => {
        let rejectPlay!: (reason: Error) => void
        vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
            () => new Promise<void>((_, reject) => {
                rejectPlay = reject
            }),
        )
        await renderPlayer()

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
            await Promise.resolve()
        })
        await act(async () => {
            player.pause()
            rejectPlay(new DOMException('Interrupted', 'AbortError'))
            await playback
        })

        expect(player.state.status).toBe('paused')
        expect(player.state.error).toBeNull()
    })

    it('reports a real source failure after a pause during loading', async () => {
        let rejectSource!: (reason: Error) => void
        await renderPlayer(() => new Promise((_, reject) => {
            rejectSource = reject
        }))

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            player.pause()
            rejectSource(new Error('Source unavailable'))
            await playback
        })

        expect(player.state.status).toBe('error')
        expect(player.state.error).toBe('Source unavailable')
    })

    it('ignores a source request after stop', async () => {
        let resolveSource!: (source: AudioSource) => void
        await renderPlayer(() => new Promise((resolve) => {
            resolveSource = resolve
        }))

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            player.stop()
            resolveSource({ url: '/audio/test.wav', expiresAt: null })
            await playback
        })

        expect(player.state.status).toBe('idle')
        expect(container.querySelector('audio')!.hasAttribute('src')).toBe(false)
    })

    it('ignores an old pending play after switching tracks', async () => {
        let rejectFirst!: (reason: Error) => void
        vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
            () => new Promise<void>((_, reject) => {
                rejectFirst = reject
            }),
        )
        await renderPlayer()

        let firstPlayback!: Promise<void>
        await act(async () => {
            firstPlayback = player.playTrack(track)
            await Promise.resolve()
        })
        await act(async () => {
            await player.playTrack(secondTrack)
            rejectFirst(new DOMException('Interrupted', 'AbortError'))
            await firstPlayback
        })

        expect(player.state.currentTrack).toEqual(secondTrack)
        expect(player.state.status).toBe('playing')
    })

    it('handles a pause initiated by the audio element', async () => {
        await renderPlayer()
        await act(async () => {
            await player.playTrack(track)
        })

        await act(async () => {
            container.querySelector('audio')!.dispatchEvent(new Event('pause'))
        })

        expect(player.state.status).toBe('paused')
    })

    it('ignores stale ended and error events after a track switch', async () => {
        await renderPlayer()
        await act(async () => {
            await player.playTrack(track)
            await player.playTrack(secondTrack)
        })

        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'paused', {
            configurable: true,
            value: false,
        })
        await act(async () => {
            audio.dispatchEvent(new Event('pause'))
            audio.dispatchEvent(new Event('ended'))
            audio.dispatchEvent(new Event('error'))
        })

        expect(player.state.currentTrack).toEqual(secondTrack)
        expect(player.state.status).toBe('playing')
    })

    it('does not let old playing events complete a new pending play', async () => {
        await renderPlayer()
        await act(async () => {
            await player.playTrack(track)
        })

        let resolveSecond!: () => void
        vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(
            () => new Promise<void>((resolve) => {
                resolveSecond = resolve
            }),
        )

        let secondPlayback!: Promise<void>
        await act(async () => {
            secondPlayback = player.playTrack(secondTrack)
            await Promise.resolve()
        })

        const audio = container.querySelector('audio')!
        await act(async () => {
            audio.dispatchEvent(new Event('playing'))
            audio.dispatchEvent(new Event('waiting'))
        })
        expect(player.state.status).toBe('loading')

        await act(async () => {
            resolveSecond()
            await secondPlayback
        })
        expect(player.state.status).toBe('playing')
    })

    it('reports a genuine audio loading error', async () => {
        await renderPlayer()
        await act(async () => {
            await player.playTrack(track)
        })

        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'error', {
            configurable: true,
            value: { code: 4 },
        })
        await act(async () => {
            audio.dispatchEvent(new Event('error'))
        })

        expect(player.state.status).toBe('error')
        expect(player.state.error).toBe('Не удалось загрузить аудиозапись')
    })

    it('does not resume loading after logout', async () => {
        session.setSession({ access_token: 'test-token', expires_in: 28800 })
        let resolveSource!: (source: AudioSource) => void
        await renderPlayer(() => new Promise((resolve) => {
            resolveSource = resolve
        }))

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            session.clear()
            resolveSource({ url: '/audio/test.wav', expiresAt: null })
            await playback
        })

        expect(player.state.status).toBe('idle')
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    })

    it('preserves volume after stop', async () => {
        await renderPlayer()
        await act(async () => {
            player.setVolume(0.35)
            await player.playTrack(track)
            player.stop()
        })

        expect(player.state.volume).toBe(0.35)
        expect(container.querySelector('audio')!.volume).toBe(0.35)
    })

    it('renews an expired source before resuming without losing position or volume', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/new.wav', expiresAt: 500_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track) })
        const audio = container.querySelector('audio')!
        await act(async () => {
            player.setVolume(0.4)
            player.pause()
            audio.currentTime = 12
        })
        vi.setSystemTime(101_000)
        await act(async () => { await player.play() })
        expect(audio.getAttribute('src')).toBe('/new.wav')
        expect(audio.currentTime).toBe(12)
        expect(audio.volume).toBe(0.4)
        expect(player.state.status).toBe('playing')
        expect(resolveSource).toHaveBeenCalledTimes(2)
    })

    it('renews an expired source before seeking', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/new.wav', expiresAt: 500_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'duration', { configurable: true, value: 120 })
        vi.setSystemTime(101_000)
        await act(async () => { player.seek(25); await Promise.resolve() })
        expect(audio.getAttribute('src')).toBe('/new.wav')
        expect(audio.currentTime).toBe(25)
        expect(player.state.status).toBe('paused')
    })

    it('restores position after metadata makes the renewed source seekable', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/new.wav', expiresAt: 500_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        const audio = container.querySelector('audio')!
        let position = 12
        let seekable = false
        Object.defineProperty(audio, 'currentTime', {
            configurable: true,
            get: () => position,
            set: (value: number) => {
                if (!seekable) throw new Error('metadata pending')
                position = value
            },
        })
        vi.setSystemTime(101_000)
        await act(async () => { await player.play() })
        position = 0
        seekable = true
        await act(async () => { audio.dispatchEvent(new Event('loadedmetadata')) })
        expect(audio.currentTime).toBe(12)
    })

    it('does not resume playback after stop during refresh', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        await act(async () => {
            player.stop()
            resolveRefresh({ url: '/new.wav', expiresAt: 500_000 })
            await playback
        })
        expect(player.state.status).toBe('idle')
        expect(container.querySelector('audio')!.hasAttribute('src')).toBe(false)
    })

    it('keeps pause when an in-flight refresh completes', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        const playCount = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length
        await act(async () => {
            player.pause()
            resolveRefresh({ url: '/new.wav', expiresAt: 500_000 })
            await playback
        })
        expect(player.state.status).toBe('paused')
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(playCount)
    })

    it('ignores a refresh completed after logout', async () => {
        session.setSession({ access_token: 'test-token', expires_in: 28800 })
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        await act(async () => {
            session.clear()
            resolveRefresh({ url: '/new.wav', expiresAt: 500_000 })
            await playback
        })
        expect(player.state.currentTrack).toBeNull()
        expect(container.querySelector('audio')!.hasAttribute('src')).toBe(false)
    })

    it('ignores a refresh completed after switching tracks', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
            .mockResolvedValueOnce({ url: '/second.wav', expiresAt: null })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        await act(async () => {
            await player.playTrack(secondTrack)
            resolveRefresh({ url: '/stale.wav', expiresAt: 500_000 })
            await playback
        })
        expect(player.state.currentTrack).toEqual(secondTrack)
        expect(container.querySelector('audio')!.getAttribute('src')).toBe('/second.wav')
    })

    it('does not apply a refresh after unmounting', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        const audio = container.querySelector('audio')!
        await act(async () => {
            root.unmount()
            resolveRefresh({ url: '/stale.wav', expiresAt: 500_000 })
            await playback
        })
        expect(audio.hasAttribute('src')).toBe(false)
    })

    it('limits background refresh retries after network errors', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 221_000 })
            .mockRejectedValue(new Error('offline'))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track) })
        await act(async () => { await vi.runAllTimersAsync() })
        expect(resolveSource).toHaveBeenCalledTimes(5)
        expect(vi.getTimerCount()).toBe(0)
        expect(player.state.status).toBe('playing')
    })

    it('shares an in-flight background refresh with resume', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 221_000 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track) })
        await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
        expect(resolveSource).toHaveBeenCalledTimes(2)
        await act(async () => { player.pause() })
        vi.setSystemTime(222_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        expect(resolveSource).toHaveBeenCalledTimes(2)
        await act(async () => {
            resolveRefresh({ url: '/new.wav', expiresAt: 500_000 })
            await playback
        })
        expect(container.querySelector('audio')!.getAttribute('src')).toBe('/new.wav')
        expect(player.state.status).toBe('playing')
    })

    it('does not loop when refreshed URLs have short lifetimes', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 160_000 })
            .mockResolvedValue({ url: '/new.wav', expiresAt: 160_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track) })
        await act(async () => { await vi.runAllTimersAsync() })
        expect(resolveSource).toHaveBeenCalledTimes(2)
        expect(vi.getTimerCount()).toBe(0)
        expect(container.querySelector('audio')!.getAttribute('src')).toBe('/old.wav')
    })

    it('reports a network error when an expired source cannot be renewed', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockRejectedValueOnce(new Error('offline'))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        await act(async () => { await player.play() })
        expect(player.state.status).toBe('error')
        expect(player.state.error).toBe('offline')
    })

    it('applies only the latest seek while one URL refresh is pending', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let resolveRefresh!: (source: AudioSource) => void
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockImplementationOnce(() => new Promise<AudioSource>((resolve) => { resolveRefresh = resolve }))
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'duration', { configurable: true, value: 120 })
        vi.setSystemTime(101_000)
        const loadCount = vi.mocked(HTMLMediaElement.prototype.load).mock.calls.length
        await act(async () => {
            player.seek(20)
            player.seek(40)
            resolveRefresh({ url: '/new.wav', expiresAt: 500_000 })
            await Promise.resolve()
        })
        expect(audio.getAttribute('src')).toBe('/new.wav')
        expect(audio.currentTime).toBe(40)
        expect(HTMLMediaElement.prototype.load).toHaveBeenCalledTimes(loadCount + 1)
    })

    it('reports a media error from the replacement source', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let finishPlay!: () => void
        vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() => Promise.resolve())
            .mockImplementationOnce(() => new Promise<void>((resolve) => { finishPlay = resolve }))
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/new.wav', expiresAt: 500_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'error', { configurable: true, value: { code: 4 } })
        await act(async () => { audio.dispatchEvent(new Event('error')) })
        expect(player.state.status).toBe('error')
        await act(async () => { finishPlay(); await playback })
        expect(player.state.status).toBe('error')
    })

    it('does not let an old play clear a newer replacement guard', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        let finishOldPlay!: () => void
        let finishNewPlay!: () => void
        vi.mocked(HTMLMediaElement.prototype.play)
            .mockResolvedValueOnce(undefined)
            .mockImplementationOnce(() => new Promise<void>((resolve) => { finishOldPlay = resolve }))
            .mockImplementationOnce(() => new Promise<void>((resolve) => { finishNewPlay = resolve }))
        const resolveSource = vi.fn()
            .mockResolvedValueOnce({ url: '/old.wav', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/first-refresh.wav', expiresAt: 101_500 })
            .mockResolvedValueOnce({ url: '/second-refresh.wav', expiresAt: 500_000 })
        await renderPlayer(resolveSource)
        await act(async () => { await player.playTrack(track); player.pause() })
        const audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'duration', { configurable: true, value: 120 })
        vi.setSystemTime(101_000)
        let playback!: Promise<void>
        await act(async () => { playback = player.play(); await Promise.resolve() })
        await act(async () => { player.seek(25); await Promise.resolve() })
        await act(async () => { finishOldPlay(); await playback })
        Object.defineProperty(audio, 'paused', { configurable: true, value: true })
        await act(async () => { audio.dispatchEvent(new Event('pause')) })
        expect(player.state.status).toBe('loading')
        await act(async () => { finishNewPlay(); await Promise.resolve() })
        expect(player.state.status).toBe('playing')
    })
})
