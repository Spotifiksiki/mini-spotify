import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '../../api'
import type { Track } from '../../api'

import { isAudioSourceExpired, resolveTrackAudioSource, shouldRefreshAudioSource } from './audioSource'

const track = {
    id: 'track-1',
    title: 'Test track',
    artist: 'Test artist',
    genre: 'Rock',
    duration_ms: 120000,
} as Track

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
})

describe('resolveTrackAudioSource', () => {
    it('uses local audio in mock mode', async () => {
        vi.stubEnv('VITE_USE_MOCKS', 'true')

        const request = vi.spyOn(
            api,
            'createTrackAudioUrl',
        )

        const source = await resolveTrackAudioSource(track)

        expect(source.url).toContain(
            'audio/test-tone.wav',
        )

        expect(source.expiresAt).toBeNull()
        expect(request).not.toHaveBeenCalled()
    })

    it('requests a temporary streaming URL', async () => {
        vi.stubEnv('VITE_USE_MOCKS', 'false')

        const expiresAt = Date.now() + 900_000

        const request = vi.spyOn(
            api,
            'createTrackAudioUrl',
        ).mockResolvedValue({
            url: '/api/v1/tracks/track-1/audio?token=test',
            expires_at: new Date(expiresAt).toISOString(),
            expires_in: 900,
        })

        const source = await resolveTrackAudioSource(track)

        expect(request).toHaveBeenCalledWith(track.id)

        expect(source).toEqual({
            url: '/api/v1/tracks/track-1/audio?token=test',
            expiresAt,
        })
    })

    it('rejects an expired streaming URL', async () => {
        vi.stubEnv('VITE_USE_MOCKS', 'false')

        vi.spyOn(
            api,
            'createTrackAudioUrl',
        ).mockResolvedValue({
            url: '/audio',
            expires_at: new Date(
                Date.now() - 1000,
            ).toISOString(),
            expires_in: 900,
        })

        await expect(
            resolveTrackAudioSource(track),
        ).rejects.toThrow(
            'Получена недействительная ссылка на аудиозапись',
        )
    })
})

describe('audio source expiration', () => {
    it('does not expire local audio', () => {
        const source = {
            url: '/audio/test-tone.wav',
            expiresAt: null,
        }

        expect(
            isAudioSourceExpired(source),
        ).toBe(false)

        expect(
            shouldRefreshAudioSource(source),
        ).toBe(false)
    })

    it('refreshes two minutes before expiration', () => {
        const source = {
            url: '/audio',
            expiresAt: 900_000,
        }

        expect(
            shouldRefreshAudioSource(source, 779_999),
        ).toBe(false)

        expect(
            shouldRefreshAudioSource(source, 780_000),
        ).toBe(true)
    })

    it('detects an expired source', () => {
        const source = {
            url: '/audio',
            expiresAt: 900_000,
        }

        expect(
            isAudioSourceExpired(source, 899_999),
        ).toBe(false)

        expect(
            isAudioSourceExpired(source, 900_000),
        ).toBe(true)
    })
})