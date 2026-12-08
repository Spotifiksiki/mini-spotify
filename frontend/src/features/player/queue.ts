import type { Track } from '../../api'

export interface QueueEntry {
    id: string
    track: Track
}

export interface PlaybackQueue {
    entries: QueueEntry[]
    currentIndex: number
}

export function createEmptyQueue(): PlaybackQueue {
    return {
        entries: [],
        currentIndex: -1,
    }
}

export function createQueueEntry(
    track: Track,
): QueueEntry {
    return {
        id: crypto.randomUUID(),
        track,
    }
}

export function createQueue(
    tracks: Track[],
    currentTrackId?: string,
): PlaybackQueue {
    const entries = tracks.map(createQueueEntry)

    const selectedIndex = tracks.findIndex(
        (track) => track.id === currentTrackId,
    )

    return {
        entries,
        currentIndex:
            entries.length === 0
                ? -1
                : Math.max(0, selectedIndex),
    }
}

export function addToQueue(
    queue: PlaybackQueue,
    track: Track,
): PlaybackQueue {
    return {
        ...queue,
        entries: [
            ...queue.entries,
            createQueueEntry(track),
        ],
    }
}

export function getCurrentEntry(
    queue: PlaybackQueue,
): QueueEntry | null {
    return queue.entries[queue.currentIndex] ?? null
}

export function canPlayNext(
    queue: PlaybackQueue,
): boolean {
    return (
        queue.currentIndex + 1 <
        queue.entries.length
    )
}

export function canPlayPrevious(
    queue: PlaybackQueue,
): boolean {
    return queue.currentIndex > 0
}

export function moveNext(
    queue: PlaybackQueue,
): PlaybackQueue {
    if (!canPlayNext(queue)) {
        return queue
    }

    return {
        ...queue,
        currentIndex: queue.currentIndex + 1,
    }
}

export function movePrevious(
    queue: PlaybackQueue,
): PlaybackQueue {
    if (!canPlayPrevious(queue)) {
        return queue
    }

    return {
        ...queue,
        currentIndex: queue.currentIndex - 1,
    }
}

export function removeFromQueue(
    queue: PlaybackQueue,
    entryId: string,
): PlaybackQueue {
    const index = queue.entries.findIndex(
        (entry) => entry.id === entryId,
    )

    if (index === -1) {
        return queue
    }

    const entries = queue.entries.filter(
        (entry) => entry.id !== entryId,
    )

    if (entries.length === 0) {
        return createEmptyQueue()
    }

    let currentIndex = queue.currentIndex

    if (index < currentIndex) {
        currentIndex -= 1
    } else if (index === currentIndex) {
        currentIndex = Math.min(
            currentIndex,
            entries.length - 1,
        )
    }

    return {
        entries,
        currentIndex,
    }
}

export function clearPreviousTracks(
    queue: PlaybackQueue,
): PlaybackQueue {
    if (queue.currentIndex <= 0) {
        return queue
    }

    return {
        entries: queue.entries.slice(
            queue.currentIndex,
        ),
        currentIndex: 0,
    }
}

export function clearUpcomingTracks(
    queue: PlaybackQueue,
): PlaybackQueue {
    if (queue.currentIndex === -1) {
        return createEmptyQueue()
    }

    return {
        entries: queue.entries.slice(
            0,
            queue.currentIndex + 1,
        ),
        currentIndex: queue.currentIndex,
    }
}