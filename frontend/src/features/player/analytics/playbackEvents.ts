import type { ListeningEventType } from '../../../api'

export interface PlaybackResult {
    eventType: ListeningEventType
    playedMs: number
    listenRatio: number
}

export function classifyPlayback(
    playedMs: number,
    durationMs: number,
): PlaybackResult | null {
    if (
        !Number.isFinite(playedMs) ||
        !Number.isFinite(durationMs) ||
        playedMs <= 0 ||
        durationMs <= 0
    ) {
        return null
    }

    const played = Math.min(
        Math.round(playedMs),
        durationMs,
    )

    if (played <= 0) {
        return null
    }

    const listenRatio = played / durationMs

    let eventType: ListeningEventType

    if (listenRatio >= 0.7) {
        eventType = 'completed'
    } else if (
        listenRatio >= 0.1 &&
        played >= 10000
    ) {
        eventType = 'listened'
    } else {
        eventType = 'skipped'
    }

    return {
        eventType,
        playedMs: played,
        listenRatio,
    }
}