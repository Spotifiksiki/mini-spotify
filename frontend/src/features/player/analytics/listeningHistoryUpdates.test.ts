import { describe, expect, it, vi } from 'vitest'

import { notifyListeningHistoryUpdated, subscribeToListeningHistory } from './listeningHistoryUpdates'

describe('listening history updates', () => {
    it('notifies a subscriber', () => {
        const listener = vi.fn()

        const unsubscribe =
            subscribeToListeningHistory(listener)

        try {
            notifyListeningHistoryUpdated()

            expect(listener).toHaveBeenCalledTimes(1)
        } finally {
            unsubscribe()
        }
    })

    it('notifies multiple subscribers', () => {
        const first = vi.fn()
        const second = vi.fn()

        const unsubscribeFirst =
            subscribeToListeningHistory(first)

        const unsubscribeSecond =
            subscribeToListeningHistory(second)

        try {
            notifyListeningHistoryUpdated()

            expect(first).toHaveBeenCalledTimes(1)
            expect(second).toHaveBeenCalledTimes(1)
        } finally {
            unsubscribeFirst()
            unsubscribeSecond()
        }
    })

    it('does not notify unsubscribed listeners', () => {
        const listener = vi.fn()

        const unsubscribe =
            subscribeToListeningHistory(listener)

        unsubscribe()

        notifyListeningHistoryUpdated()

        expect(listener).not.toHaveBeenCalled()
    })
})