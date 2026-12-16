import type { ListeningEventWrite, Track } from '../../../api'

import { getUniquePlayedMs, mergeIntervals, readPlayedIntervals } from './intervals'

import type { PlaybackInterval } from './intervals'

import { classifyPlayback } from './playbackEvents'

export class PlaybackTracker {
    private readonly eventId = crypto.randomUUID()

    private readonly track: Track

    private intervals: PlaybackInterval[] = []

    private finalized = false

    constructor(track: Track) {
        this.track = track
    }

    capture(ranges: TimeRanges): void {
        if (this.finalized) {
            return
        }

        const intervals = readPlayedIntervals(ranges)
            .map(({ start, end }) => ({
                start: Math.max(0, start),
                end: Math.min(
                    end,
                    this.track.duration_ms,
                ),
            }))

        this.intervals = mergeIntervals([
            ...this.intervals,
            ...intervals,
        ])
    }

    finish(
        positionSeconds: number,
    ): ListeningEventWrite | null {
        if (this.finalized) {
            return null
        }

        this.finalized = true

        const result = classifyPlayback(
            getUniquePlayedMs(this.intervals),
            this.track.duration_ms,
        )

        if (!result) {
            return null
        }

        const positionMs = Number.isFinite(
            positionSeconds,
        )
            ? Math.round(positionSeconds * 1000)
            : 0

        return {
            track_id: this.track.id,
            client_event_id: this.eventId,
            event_type: result.eventType,
            position_ms: Math.min(
                this.track.duration_ms,
                Math.max(0, positionMs),
            ),
            played_ms: result.playedMs,
            listen_ratio: result.listenRatio,
        }
    }
}