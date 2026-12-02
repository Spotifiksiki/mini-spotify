import { describe, expect, it } from 'vitest'

import type { Track } from '../../api'

import { addToQueue, canPlayNext, canPlayPrevious, createEmptyQueue, createQueue, getCurrentEntry, moveNext, movePrevious, removeFromQueue, clearPreviousTracks, clearUpcomingTracks } from './queue'

function createTrack(id: string): Track {
    return {
        id,
        title: `Track ${id}`,
        artist: 'Test artist',
        album: 'Test album',
        genre: 'Rock',
        duration_ms: 120_000,
        cover_url: null,
        attribution: {
            creator: 'Test artist',
            source_url: 'https://example.com',
            license: 'CC0',
        },
    }
}

const firstTrack = createTrack('first')
const secondTrack = createTrack('second')
const thirdTrack = createTrack('third')

describe('playback queue', () => {
    it('creates an empty queue', () => {
        const queue = createEmptyQueue()

        expect(queue.entries).toEqual([])
        expect(queue.currentIndex).toBe(-1)
        expect(getCurrentEntry(queue)).toBeNull()
    })

    it('creates a queue from tracks', () => {
        const queue = createQueue([
            firstTrack,
            secondTrack,
        ])

        expect(queue.entries).toHaveLength(2)
        expect(queue.currentIndex).toBe(0)

        expect(
            getCurrentEntry(queue)?.track,
        ).toEqual(firstTrack)
    })

    it('adds a track to the end', () => {
        const queue = addToQueue(
            createQueue([firstTrack]),
            secondTrack,
        )

        expect(queue.entries).toHaveLength(2)

        expect(queue.entries[1]?.track).toEqual(
            secondTrack,
        )
    })

    it('supports duplicate tracks', () => {
        const queue = createQueue([
            firstTrack,
            firstTrack,
        ])

        expect(queue.entries).toHaveLength(2)

        expect(queue.entries[0]?.id).not.toBe(
            queue.entries[1]?.id,
        )
    })

    it('moves to the next track', () => {
        const queue = moveNext(
            createQueue([
                firstTrack,
                secondTrack,
            ]),
        )

        expect(queue.currentIndex).toBe(1)

        expect(
            getCurrentEntry(queue)?.track,
        ).toEqual(secondTrack)
    })

    it('moves to the previous track', () => {
        const queue = movePrevious(
            moveNext(
                createQueue([
                    firstTrack,
                    secondTrack,
                ]),
            ),
        )

        expect(queue.currentIndex).toBe(0)
    })

    it('does not move beyond the last track', () => {
        const queue = createQueue([firstTrack])

        expect(canPlayNext(queue)).toBe(false)
        expect(moveNext(queue)).toBe(queue)
    })

    it('does not move before the first track', () => {
        const queue = createQueue([firstTrack])

        expect(canPlayPrevious(queue)).toBe(false)
        expect(movePrevious(queue)).toBe(queue)
    })

    it('removes a queued track', () => {
        const queue = createQueue([
            firstTrack,
            secondTrack,
        ])

        const result = removeFromQueue(
            queue,
            queue.entries[1]!.id,
        )

        expect(result.entries).toHaveLength(1)

        expect(
            getCurrentEntry(result)?.track,
        ).toEqual(firstTrack)
    })

    it('preserves the current track when removing an earlier entry', () => {
        const queue = moveNext(
            createQueue([
                firstTrack,
                secondTrack,
                thirdTrack,
            ]),
        )

        const result = removeFromQueue(
            queue,
            queue.entries[0]!.id,
        )

        expect(result.currentIndex).toBe(0)

        expect(
            getCurrentEntry(result)?.track,
        ).toEqual(secondTrack)
    })

    it('selects the next entry when removing the current track', () => {
        const queue = createQueue([
            firstTrack,
            secondTrack,
        ])

        const result = removeFromQueue(
            queue,
            queue.entries[0]!.id,
        )

        expect(
            getCurrentEntry(result)?.track,
        ).toEqual(secondTrack)
    })

    it('clears the queue after removing its last entry', () => {
        const queue = createQueue([firstTrack])

        const result = removeFromQueue(
            queue,
            queue.entries[0]!.id,
        )

        expect(result).toEqual(
            createEmptyQueue(),
        )
    })

    it('ignores unknown queue entries', () => {
        const queue = createQueue([firstTrack])

        expect(
            removeFromQueue(queue, 'unknown'),
        ).toBe(queue)
    })

    it('creates a queue with the selected track', () => {
        const queue = createQueue(
            [firstTrack, secondTrack, thirdTrack],
            secondTrack.id,
        )

        expect(queue.currentIndex).toBe(1)

        expect(
            getCurrentEntry(queue)?.track,
        ).toEqual(secondTrack)

        expect(queue.entries).toHaveLength(3)
    })

    it('selects the first track for an unknown id', () => {
        const queue = createQueue(
            [firstTrack, secondTrack],
            'unknown-track',
        )

        expect(queue.currentIndex).toBe(0)
    })

    it('clears previous tracks and keeps the current track', () => {
        const queue = createQueue(
            [firstTrack, secondTrack, thirdTrack],
            secondTrack.id,
        )

        const result = clearPreviousTracks(queue)

        expect(result.entries).toEqual(
            queue.entries.slice(1),
        )

        expect(result.currentIndex).toBe(0)

        expect(
            getCurrentEntry(result)?.track,
        ).toEqual(secondTrack)
    })

    it('keeps the queue unchanged without previous tracks', () => {
        const queue = createQueue([
            firstTrack,
            secondTrack,
        ])

        expect(
            clearPreviousTracks(queue),
        ).toBe(queue)
    })

    it('clears upcoming tracks and keeps the current track', () => {
        const queue = createQueue(
            [firstTrack, secondTrack, thirdTrack],
            secondTrack.id,
        )

        const result = clearUpcomingTracks(queue)

        expect(result.entries).toEqual(
            queue.entries.slice(0, 2),
        )

        expect(result.currentIndex).toBe(1)

        expect(
            getCurrentEntry(result)?.track,
        ).toEqual(secondTrack)
    })

    it('clears upcoming tracks without an active track', () => {
        const queue = addToQueue(
            createEmptyQueue(),
            firstTrack,
        )

        expect(
            clearUpcomingTracks(queue),
        ).toEqual(createEmptyQueue())
    })

    it('handles clearing an empty queue', () => {
        const queue = createEmptyQueue()

        expect(
            clearPreviousTracks(queue),
        ).toEqual(queue)

        expect(
            clearUpcomingTracks(queue),
        ).toEqual(queue)
    })
})