import { describe, expect, it } from 'vitest'

import type { Track } from '../../../api'

import { PlaybackTracker } from './playbackTracker'

const track = {
    id: 'track-1',
    title: 'Test track',
    artist: 'Test artist',
    genre: 'rock',
    duration_ms: 100000,
} as Track

function ranges(
    intervals: [number, number][],
): TimeRanges {
    return {
        length: intervals.length,
        start: (index) => intervals[index]![0],
        end: (index) => intervals[index]![1],
    }
}

describe('PlaybackTracker', () => {
    it('does not finalize without actual playback', () => {
        const tracker = new PlaybackTracker(track)

        expect(tracker.finish(50)).toBeNull()
    })

    it('creates a listening event', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(ranges([[0, 20]]))

        expect(tracker.finish(20)).toMatchObject({
            track_id: track.id,
            event_type: 'listened',
            position_ms: 20000,
            played_ms: 20000,
            listen_ratio: 0.2,
        })
    })

    it('does not count repeated ranges twice', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(ranges([[0, 20]]))
        tracker.capture(ranges([[0, 20]]))

        expect(
            tracker.finish(20)?.played_ms,
        ).toBe(20000)
    })

    it('preserves intervals after source replacement', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(ranges([[0, 40]]))
        tracker.capture(ranges([[20, 60]]))

        expect(
            tracker.finish(60)?.played_ms,
        ).toBe(60000)
    })

    it('does not count skipped positions', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(
            ranges([
                [0, 10],
                [80, 90],
            ]),
        )

        expect(tracker.finish(90)).toMatchObject({
            played_ms: 20000,
            position_ms: 90000,
            event_type: 'listened',
        })
    })

    it('finalizes playback only once', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(ranges([[0, 80]]))

        expect(tracker.finish(80)).not.toBeNull()
        expect(tracker.finish(80)).toBeNull()
    })

    it('uses different ids for separate playbacks', () => {
        const first = new PlaybackTracker(track)
        const second = new PlaybackTracker(track)

        first.capture(ranges([[0, 20]]))
        second.capture(ranges([[0, 20]]))

        expect(
            first.finish(20)?.client_event_id,
        ).not.toBe(
            second.finish(20)?.client_event_id,
        )
    })

    it('limits playback to the track duration', () => {
        const tracker = new PlaybackTracker(track)

        tracker.capture(ranges([[0, 120]]))

        expect(tracker.finish(120)).toMatchObject({
            position_ms: 100000,
            played_ms: 100000,
            listen_ratio: 1,
            event_type: 'completed',
        })
    })
})