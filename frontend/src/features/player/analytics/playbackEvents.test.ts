import { describe, expect, it } from 'vitest'

import { classifyPlayback } from './playbackEvents'

describe('classifyPlayback', () => {
    it('does not create an event without playback', () => {
        expect(
            classifyPlayback(0, 100000),
        ).toBeNull()
    })

    it('rejects invalid duration', () => {
        expect(
            classifyPlayback(10000, 0),
        ).toBeNull()
    })

    it('classifies short playback as skipped', () => {
        expect(
            classifyPlayback(5000, 100000)?.eventType,
        ).toBe('skipped')
    })

    it('requires at least ten seconds for listened', () => {
        expect(
            classifyPlayback(9999, 50000)?.eventType,
        ).toBe('skipped')
    })

    it('requires at least ten percent for listened', () => {
        expect(
            classifyPlayback(19999, 200000)?.eventType,
        ).toBe('skipped')
    })

    it('includes the exact listened threshold', () => {
        expect(
            classifyPlayback(10000, 100000)?.eventType,
        ).toBe('listened')
    })

    it('does not complete below seventy percent', () => {
        expect(
            classifyPlayback(69999, 100000)?.eventType,
        ).toBe('listened')
    })

    it('includes the exact completed threshold', () => {
        expect(
            classifyPlayback(70000, 100000)?.eventType,
        ).toBe('completed')
    })

    it('prioritizes completed for short tracks', () => {
        expect(
            classifyPlayback(3500, 5000)?.eventType,
        ).toBe('completed')
    })

    it('limits playback to the track duration', () => {
        expect(
            classifyPlayback(120000, 100000),
        ).toEqual({
            eventType: 'completed',
            playedMs: 100000,
            listenRatio: 1,
        })
    })
})