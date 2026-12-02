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
            session.clear()
        })

        expect(player.state.currentTrack).toBeNull()
        expect(player.state.status).toBe('idle')
    })

    it('keeps a paused source request paused when it resolves', async () => {
        let resolveSource!: (url: string) => void
        const source = new Promise<string>((resolve) => {
            resolveSource = resolve
        })
        await renderPlayer(() => source)

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            player.pause()
            resolveSource('/audio/test.wav')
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
        let resolveSource!: (url: string) => void
        await renderPlayer(() => new Promise((resolve) => {
            resolveSource = resolve
        }))

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            player.stop()
            resolveSource('/audio/test.wav')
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
        let resolveSource!: (url: string) => void
        await renderPlayer(() => new Promise((resolve) => {
            resolveSource = resolve
        }))

        let playback!: Promise<void>
        await act(async () => {
            playback = player.playTrack(track)
        })
        await act(async () => {
            session.clear()
            resolveSource('/audio/test.wav')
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
})
