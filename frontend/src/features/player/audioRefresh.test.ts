import { describe, expect, it } from 'vitest'

import { getAudioRefreshDelay, getAudioRefreshRetryDelay } from './audioRefresh'

describe('getAudioRefreshDelay', () => {
    it('does not refresh local audio', () => {
        expect(
            getAudioRefreshDelay({
                url: '/audio/test.wav',
                expiresAt: null,
            }, 0),
        ).toBeNull()
    })

    it('refreshes two minutes before expiration', () => {
        expect(
            getAudioRefreshDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 0),
        ).toBe(780_000)
    })

    it('refreshes immediately near expiration', () => {
        expect(
            getAudioRefreshDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 850_000),
        ).toBe(0)
    })

    it('refreshes an expired source immediately', () => {
        expect(
            getAudioRefreshDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 910_000),
        ).toBe(0)
    })
})

describe('getAudioRefreshRetryDelay', () => {
    it('retries after fifteen seconds', () => {
        expect(
            getAudioRefreshRetryDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 800_000),
        ).toBe(15_000)
    })

    it('limits retry delay to remaining lifetime', () => {
        expect(
            getAudioRefreshRetryDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 895_000),
        ).toBe(5000)
    })

    it('does not retry after expiration', () => {
        expect(
            getAudioRefreshRetryDelay({
                url: '/audio',
                expiresAt: 900_000,
            }, 900_000),
        ).toBeNull()
    })

    it('does not retry local audio', () => {
        expect(
            getAudioRefreshRetryDelay({
                url: '/audio/test.wav',
                expiresAt: null,
            }, 0),
        ).toBeNull()
    })
})