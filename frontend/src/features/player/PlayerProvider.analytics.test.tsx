// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'

import { api, session } from '../../api'
import type { ApiClient, ListeningEvent, Track } from '../../api'

import { PlayerProvider } from './PlayerProvider'
import { usePlayer } from './usePlayer'
import type { PlayerContextValue } from './types'

const track = { id: 'track-a', title: 'A', artist: 'Artist', duration_ms: 120000 } as Track
const second = { ...track, id: 'track-b', title: 'B' }
const third = { ...track, id: 'track-c', title: 'C' }

describe('PlayerProvider listening events', () => {
    let container: HTMLDivElement
    let root: Root
    let player: PlayerContextValue
    let audio: HTMLAudioElement
    let played: [number, number][]
    let record: MockInstance<ApiClient['recordListeningEvent']>

    function Consumer() {
        player = usePlayer()
        return null
    }

    async function renderPlayer(resolveAudioSource = async () => ({ url: '/audio.mp3', expiresAt: null as number | null })) {
        await act(async () => {
            root.render(<PlayerProvider resolveAudioSource={resolveAudioSource}><Consumer /></PlayerProvider>)
        })
        audio = container.querySelector('audio')!
        Object.defineProperty(audio, 'played', {
            configurable: true,
            get: (): TimeRanges => ({
                length: played.length,
                start: (index) => played[index]![0],
                end: (index) => played[index]![1],
            }),
        })
    }

    async function flush() {
        await act(async () => { await Promise.resolve() })
    }

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
        record = vi.spyOn(api, 'recordListeningEvent').mockResolvedValue({} as ListeningEvent)
        session.setSession({ access_token: 'user-a', expires_in: 28800 }, true)
        played = []
        container = document.createElement('div')
        document.body.appendChild(container)
        root = createRoot(container)
    })

    afterEach(async () => {
        await act(async () => { root.unmount() })
        container.remove()
        session.clear()
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it('sends one final event on natural completion with unique played intervals', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 40], [20, 85], [20, 40]]
        audio.currentTime = 120
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })
        await act(async () => { audio.dispatchEvent(new Event('ended')) })
        await flush()

        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0]).toMatchObject({
            track_id: track.id, event_type: 'completed', played_ms: 85000,
            position_ms: 120000, listen_ratio: 85000 / 120000,
        })
        await act(async () => { audio.dispatchEvent(new Event('ended')); player.stop() })
        expect(record).toHaveBeenCalledTimes(1)
    })

    it('finalizes on Next, Previous and Stop with separate playback ids', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track, [track, second, third]) })
        played = [[0, 12]]
        await act(async () => { await player.playNext() })
        played = [[0, 15]]
        await act(async () => { await player.playPrevious() })
        played = [[0, 18]]
        await act(async () => { player.stop() })
        await flush()

        const events = record.mock.calls.map(([event]) => event)
        expect(events.map((event) => event.track_id)).toEqual([track.id, second.id, track.id])
        expect(events.map((event) => event.played_ms)).toEqual([12000, 15000, 18000])
        expect(new Set(events.map((event) => event.client_event_id)).size).toBe(3)
    })

    it('keeps the same playback through pause, seek and source refresh', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const source = vi.fn()
            .mockResolvedValueOnce({ url: '/old.mp3', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/new.mp3', expiresAt: 500_000 })
        await renderPlayer(source)
        await act(async () => { await player.playTrack(track) })
        played = [[0, 10]]
        await act(async () => { player.pause() })
        expect(record).not.toHaveBeenCalled()
        Object.defineProperty(audio, 'duration', { configurable: true, value: 120 })
        vi.setSystemTime(101_000)
        await act(async () => { await player.play() })
        expect(audio.getAttribute('src')).toBe('/new.mp3')
        expect(record).not.toHaveBeenCalled()
        played = [[80, 90]]
        await act(async () => { player.seek(80); player.stop() })
        await flush()
        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0]).toMatchObject({
            played_ms: 20000, event_type: 'listened',
        })
    })

    it('does not send an event without playback', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track); player.stop() })
        await flush()
        expect(record).not.toHaveBeenCalled()
    })

    it('uses a new id for a second playback of the same track', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 20]]
        await act(async () => { await player.playTrack(track) })
        played = [[0, 12]]
        await act(async () => { player.stop() })
        await flush()
        expect(record).toHaveBeenCalledTimes(2)
        expect(record.mock.calls.map(([event]) => event.played_ms)).toEqual([20000, 12000])
        expect(record.mock.calls[0]![0].client_event_id)
            .not.toBe(record.mock.calls[1]![0].client_event_id)
    })

    it('applies skipped, listened and short-track completed thresholds', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 9.999]]
        await act(async () => { await player.playTrack(track) })
        played = [[0, 12]]
        await act(async () => { await player.playTrack({ ...track, id: 'short', duration_ms: 5000 }) })
        played = [[0, 3.5]]
        await act(async () => { player.stop() })
        await flush()
        expect(record.mock.calls.map(([event]) => event.event_type))
            .toEqual(['skipped', 'listened', 'completed'])
        expect(record.mock.calls[0]![0].played_ms).toBe(9999)
        expect(record.mock.calls[2]![0].played_ms).toBe(3500)
    })

    it('accumulates intervals across two audio URL replacements', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(100_000)
        const source = vi.fn()
            .mockResolvedValueOnce({ url: '/one.mp3', expiresAt: 100_500 })
            .mockResolvedValueOnce({ url: '/two.mp3', expiresAt: 101_500 })
            .mockResolvedValueOnce({ url: '/three.mp3', expiresAt: 500_000 })
        await renderPlayer(source)
        await act(async () => { await player.playTrack(track) })
        played = [[0, 5]]
        await act(async () => { player.pause() })
        vi.setSystemTime(101_000)
        await act(async () => { await player.play() })
        played = [[20, 30]]
        await act(async () => { player.pause() })
        vi.setSystemTime(102_000)
        await act(async () => { await player.play() })
        played = [[50, 55]]
        await act(async () => { player.stop() })
        await flush()
        expect(source).toHaveBeenCalledTimes(3)
        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0].played_ms).toBe(20000)
    })

    it('does not send an old account event after logout or account switch', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 20]]
        await act(async () => {
            session.clear()
            session.setSession({ access_token: 'user-b', expires_in: 28800 }, true)
        })
        await flush()
        expect(record).not.toHaveBeenCalled()
        expect(player.state.currentTrack).toBeNull()
    })

    it('retains the playback across access-token refresh', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        const generation = session.getGeneration()
        played = [[0, 20]]
        await act(async () => {
            session.setSession({ access_token: 'refreshed-user-a', expires_in: 28800 })
        })
        expect(session.getGeneration()).toBe(generation)
        expect(player.state.currentTrack).toEqual(track)
        await act(async () => { player.stop() })
        await flush()
        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0]).toMatchObject({ track_id: track.id, played_ms: 20000 })
    })
    it('keeps one playback and its position after a temporary source error', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 10]]
        audio.currentTime = 10
        Object.defineProperty(audio, 'error', { configurable: true, value: { code: 2 } })
        await act(async () => { audio.dispatchEvent(new Event('error')) })
        expect(record).not.toHaveBeenCalled()
        Object.defineProperty(audio, 'error', { configurable: true, value: null })
        await act(async () => { await player.play() })
        expect(audio.currentTime).toBe(10)
        played = [[10, 20]]
        await act(async () => { player.stop() })
        expect(record).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0]![0].played_ms).toBe(20000)
    })

    it('starts a new playback at the chosen position after completion and seeking', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 120]]
        audio.currentTime = 120
        Object.defineProperty(audio, 'duration', { configurable: true, value: 120 })
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })
        await act(async () => { audio.dispatchEvent(new Event('ended')) })
        played = []
        Object.defineProperty(audio, 'ended', { configurable: true, value: false })
        // Loading a new resource resets currentTime in a real browser.
        vi.mocked(audio.load).mockImplementation(() => { audio.currentTime = 0 })
        await act(async () => { player.seek(30); await player.play() })
        expect(audio.currentTime).toBe(30)
        played = [[30, 45]]
        await act(async () => { player.stop() })
        expect(record).toHaveBeenCalledTimes(2)
        expect(record.mock.calls[1]![0].played_ms).toBe(15000)
        expect(record.mock.calls[0]![0].client_event_id).not.toBe(record.mock.calls[1]![0].client_event_id)
    })

    it('discards the tracker on unmount and ignores subsequent stale callbacks', async () => {
        await renderPlayer()
        await act(async () => { await player.playTrack(track) })
        played = [[0, 10]]
        Object.defineProperty(audio, 'error', { configurable: true, value: { code: 2 } })
        await act(async () => { audio.dispatchEvent(new Event('error')) })
        await act(async () => { root.render(null) })
        await act(async () => { player.stop(); audio.dispatchEvent(new Event('ended')) })
        expect(record).not.toHaveBeenCalled()
    })

    it('ignores media events from the previous source while the next source is pending', async () => {
        let resolveNext!: (source: { url: string; expiresAt: null }) => void
        const source = vi.fn()
            .mockResolvedValueOnce({ url: '/first.mp3', expiresAt: null })
            .mockReturnValueOnce(new Promise((resolve) => { resolveNext = resolve }))
        await renderPlayer(source)
        await act(async () => { await player.playTrack(track) })
        played = [[0, 12]]
        let next!: Promise<void>
        await act(async () => { next = player.playTrack(second) })
        played = []
        Object.defineProperty(audio, 'ended', { configurable: true, value: true })
        Object.defineProperty(audio, 'error', { configurable: true, value: { code: 2 } })
        await act(async () => { audio.dispatchEvent(new Event('ended')); audio.dispatchEvent(new Event('error')) })
        Object.defineProperty(audio, 'ended', { configurable: true, value: false })
        Object.defineProperty(audio, 'error', { configurable: true, value: null })
        await act(async () => { resolveNext({ url: '/second.mp3', expiresAt: null }); await next })
        played = [[0, 15]]
        await act(async () => { player.stop() })
        expect(record.mock.calls.map(([event]) => [event.track_id, event.played_ms]))
            .toEqual([[track.id, 12000], [second.id, 15000]])
    })

})
