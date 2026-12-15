import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError, session } from '../../../api'

import type { ListeningEvent, ListeningEventWrite } from '../../../api'

import { sendListeningEvent } from './listeningEventSender'

import { subscribeToListeningHistory } from './listeningHistoryUpdates'

function createEvent(): ListeningEventWrite {
    return {
        track_id: '11111111-1111-4111-8111-111111111111',
        event_type: 'listened',
        position_ms: 20000,
        played_ms: 20000,
        listen_ratio: 0.2,
        client_event_id: crypto.randomUUID(),
    }
}

function createResponse(
    event: ListeningEventWrite,
): ListeningEvent {
    return {
        ...event,
        id: crypto.randomUUID(),
        occurred_at: '2026-12-14T12:00:00Z',
    }
}

function login(token = 'token-a'): void {
    session.setSession({
        access_token: token,
        expires_in: 28800,
    }, true)
}

describe('sendListeningEvent', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        login()
    })

    afterEach(() => {
        vi.restoreAllMocks()
        vi.useRealTimers()
        session.clear()
    })

    it('sends a listening event', async () => {
        const event = createEvent()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockResolvedValue(createResponse(event))

        await expect(
            sendListeningEvent(event),
        ).resolves.toBe(true)

        expect(request).toHaveBeenCalledExactlyOnceWith(
            event,
        )
    })

    it('notifies history after successful delivery', async () => {
        const event = createEvent()

        vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockResolvedValue(createResponse(event))

        const listener = vi.fn()
        const unsubscribe =
            subscribeToListeningHistory(listener)

        try {
            await sendListeningEvent(event)

            expect(listener).toHaveBeenCalledTimes(1)
        } finally {
            unsubscribe()
        }
    })

    it('does not send without authentication', async () => {
        session.clear()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        )

        await expect(
            sendListeningEvent(createEvent()),
        ).resolves.toBe(false)

        expect(request).not.toHaveBeenCalled()
    })

    it('shares concurrent requests for the same event', async () => {
        const event = createEvent()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockResolvedValue(createResponse(event))

        const first = sendListeningEvent(event)
        const second = sendListeningEvent(event)

        expect(first).toBe(second)

        await Promise.all([first, second])

        expect(request).toHaveBeenCalledTimes(1)
    })

    it('retries network errors with the same event', async () => {
        const event = createEvent()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        )
            .mockRejectedValueOnce(
                new ApiError({
                    kind: 'network',
                    message: 'Network error',
                }),
            )
            .mockResolvedValueOnce(
                createResponse(event),
            )

        const result = sendListeningEvent(event)

        await vi.runAllTimersAsync()

        await expect(result).resolves.toBe(true)

        expect(request).toHaveBeenCalledTimes(2)

        expect(request).toHaveBeenNthCalledWith(1, event)
        expect(request).toHaveBeenNthCalledWith(2, event)
    })

    it('retries server errors', async () => {
        const event = createEvent()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        )
            .mockRejectedValueOnce(
                new ApiError({
                    kind: 'server',
                    status: 503,
                    message: 'Server unavailable',
                }),
            )
            .mockResolvedValueOnce(
                createResponse(event),
            )

        const result = sendListeningEvent(event)

        await vi.runAllTimersAsync()

        await expect(result).resolves.toBe(true)

        expect(request).toHaveBeenCalledTimes(2)
    })

    it('limits the number of attempts', async () => {
        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockRejectedValue(
            new ApiError({
                kind: 'network',
                message: 'Network error',
            }),
        )

        const result = sendListeningEvent(createEvent())

        await vi.runAllTimersAsync()

        await expect(result).resolves.toBe(false)

        expect(request).toHaveBeenCalledTimes(3)
    })

    it('does not notify history after final delivery failure', async () => {
        vi.spyOn(api, 'recordListeningEvent').mockRejectedValue(
            new ApiError({ kind: 'network', message: 'Offline' }),
        )
        const listener = vi.fn()
        const unsubscribe = subscribeToListeningHistory(listener)
        try {
            const result = sendListeningEvent(createEvent())
            await vi.runAllTimersAsync()
            await expect(result).resolves.toBe(false)
            expect(listener).not.toHaveBeenCalled()
        } finally {
            unsubscribe()
        }
    })

    it.each([401, 403, 404, 409, 422])(
        'does not retry HTTP error %i',
        async (status) => {
            const request = vi.spyOn(
                api,
                'recordListeningEvent',
            ).mockRejectedValue(
                new ApiError({
                    kind: status === 401
                        ? 'unauthorized'
                        : 'http',
                    status,
                    message: 'Request failed',
                }),
            )

            const result = sendListeningEvent(
                createEvent(),
            )

            await vi.runAllTimersAsync()

            await expect(result).resolves.toBe(false)

            expect(request).toHaveBeenCalledTimes(1)
        },
    )

    it('continues delivery after token refresh', async () => {
        const event = createEvent()

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        )
            .mockRejectedValueOnce(
                new ApiError({
                    kind: 'network',
                    message: 'Network error',
                }),
            )
            .mockResolvedValueOnce(
                createResponse(event),
            )

        const result = sendListeningEvent(event)

        session.setSession({
            access_token: 'refreshed-token',
            expires_in: 28800,
        })

        await vi.runAllTimersAsync()

        await expect(result).resolves.toBe(true)

        expect(request).toHaveBeenCalledTimes(2)
    })

    it('does not retry after account change', async () => {
        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockRejectedValue(
            new ApiError({
                kind: 'network',
                message: 'Network error',
            }),
        )

        const result = sendListeningEvent(createEvent())

        session.clear()
        login('token-b')

        await vi.runAllTimersAsync()

        await expect(result).resolves.toBe(false)

        expect(request).toHaveBeenCalledTimes(1)
    })

    it('rejects events from a previous session', async () => {
        const generation = session.getGeneration()

        session.clear()
        login('token-b')

        const request = vi.spyOn(
            api,
            'recordListeningEvent',
        )

        await expect(
            sendListeningEvent(
                createEvent(),
                generation,
            ),
        ).resolves.toBe(false)

        expect(request).not.toHaveBeenCalled()
    })

    it('does not notify history after account change', async () => {
        const event = createEvent()

        vi.spyOn(
            api,
            'recordListeningEvent',
        ).mockResolvedValue(createResponse(event))

        const listener = vi.fn()
        const unsubscribe =
            subscribeToListeningHistory(listener)

        try {
            const result = sendListeningEvent(event)

            session.clear()
            login('token-b')

            await expect(result).resolves.toBe(false)

            expect(listener).not.toHaveBeenCalled()
        } finally {
            unsubscribe()
        }
    })
})
