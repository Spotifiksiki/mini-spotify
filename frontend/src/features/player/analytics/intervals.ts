export interface PlaybackInterval {
    start: number
    end: number
}

export function mergeIntervals(
    intervals: PlaybackInterval[],
): PlaybackInterval[] {
    const sorted = intervals
        .filter(
            ({ start, end }) =>
                Number.isFinite(start) &&
                Number.isFinite(end) &&
                start >= 0 &&
                end > start,
        )
        .map((interval) => ({ ...interval }))
        .sort(
            (first, second) =>
                first.start - second.start,
        )

    const result: PlaybackInterval[] = []

    for (const interval of sorted) {
        const last = result[result.length - 1]

        if (!last || interval.start > last.end) {
            result.push(interval)
            continue
        }

        last.end = Math.max(
            last.end,
            interval.end,
        )
    }

    return result
}

export function getUniquePlayedMs(
    intervals: PlaybackInterval[],
): number {
    return Math.round(
        mergeIntervals(intervals).reduce(
            (total, interval) =>
                total + interval.end - interval.start,
            0,
        ),
    )
}

export function readPlayedIntervals(
    ranges: TimeRanges,
): PlaybackInterval[] {
    const intervals: PlaybackInterval[] = []

    for (
        let index = 0;
        index < ranges.length;
        index += 1
    ) {
        intervals.push({
            start: ranges.start(index) * 1000,
            end: ranges.end(index) * 1000,
        })
    }

    return intervals
}