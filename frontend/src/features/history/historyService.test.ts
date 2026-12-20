import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api, ApiError, session } from '../../api'

import type { ListeningEvent, Track } from '../../api'

import { MOCK_TRACKS } from '../../api/mocks/data'

import { loadListeningHistory } from './historyService'

const track: Track = MOCK_TRACKS[0]!

function createEvent(
    overrides: Partial<ListeningEvent> = {},
): ListeningEvent {
    return {
        id: crypto.randomUUID(),
        client_event_id: crypto.randomUUID(),
        track_id: track.id,
        event_type: 'listened',
        played_ms: 20000,
        position_ms: 20000,
        listen_ratio: 20000 / track.duration_ms,
        occurred_at: '2026-12-14T12:00:00Z',
        ...overrides,
    }
}

function mockHistory(
    items: ListeningEvent[],
    page = 1,
    pageSize = 20,
    total = items.length,
) {
    return vi.spyOn(
        api,
        'listListeningHistory',
    ).mockResolvedValue({
        items,
        page,
        page_size: pageSize,
        total,
    })
}

describe('loadListeningHistory', () => {
    beforeEach(() => {
        session.setSession({
            access_token: 'token-a',
            expires_in: 28800,
        }, true)
    })

    afterEach(() => {
        vi.restoreAllMocks()
        session.clear()
    })

    it('loads listening history with pagination', async () => {
        const request = mockHistory([], 2, 20, 40)

        await loadListeningHistory({
            page: 2,
            page_size: 20,
        })

        expect(request).toHaveBeenCalledExactlyOnceWith({
            page: 2,
            page_size: 20,
        })
    })

    it('loads track metadata', async () => {
        const event = createEvent()

        mockHistory([event])

        const request = vi.spyOn(
            api,
            'getTrack',
        ).mockResolvedValue(track)

        const result = await loadListeningHistory({
            page: 1,
            page_size: 20,
        })

        expect(request).toHaveBeenCalledWith(track.id)

        expect(result.items).toEqual([
            { event, track },
        ])
    })

    it('loads duplicate track metadata only once', async () => {
        const first = createEvent()
        const second = createEvent()

        mockHistory([first, second])

        const request = vi.spyOn(
            api,
            'getTrack',
        ).mockResolvedValue(track)

        const result = await loadListeningHistory({})

        expect(request).toHaveBeenCalledTimes(1)

        expect(result.items).toHaveLength(2)
    })

    it('preserves history order', async () => {
        const first = createEvent({
            occurred_at: '2026-12-14T12:00:00Z',
        })

        const second = createEvent({
            occurred_at: '2026-12-14T11:00:00Z',
        })

        mockHistory([first, second])

        vi.spyOn(
            api,
            'getTrack',
        ).mockResolvedValue(track)

        const result = await loadListeningHistory({})

        expect(
            result.items.map(({ event }) => event.id),
        ).toEqual([
            first.id,
            second.id,
        ])
    })

    it('handles empty history', async () => {
        mockHistory([])

        const request = vi.spyOn(api, 'getTrack')

        const result = await loadListeningHistory({})

        expect(result.items).toEqual([])

        expect(request).not.toHaveBeenCalled()
    })

    it('preserves entries for unavailable tracks', async () => {
        const event = createEvent()

        mockHistory([event])

        vi.spyOn(
            api,
            'getTrack',
        ).mockRejectedValue(
            new ApiError({
                kind: 'http',
                status: 404,
                message: 'Track not found',
            }),
        )

        const result = await loadListeningHistory({})

        expect(result.items).toEqual([
            { event, track: null },
        ])
    })

    it('propagates network errors', async () => {
        mockHistory([createEvent()])

        const error = new ApiError({
            kind: 'network',
            message: 'Network error',
        })

        vi.spyOn(
            api,
            'getTrack',
        ).mockRejectedValue(error)

        await expect(
            loadListeningHistory({}),
        ).rejects.toBe(error)
    })

    it('propagates unauthorized errors', async () => {
        const error = new ApiError({
            kind: 'unauthorized',
            status: 401,
            message: 'Unauthorized',
        })

        vi.spyOn(
            api,
            'listListeningHistory',
        ).mockRejectedValue(error)

        await expect(
            loadListeningHistory({}),
        ).rejects.toBe(error)
    })

    it('preserves pagination metadata', async () => {
        mockHistory([], 3, 20, 60)

        const result = await loadListeningHistory({
            page: 3,
            page_size: 20,
        })

        expect(result).toEqual({
            items: [],
            page: 3,
            page_size: 20,
            total: 60,
        })
    })

    it('rejects history after account change', async () => {
        mockHistory([createEvent()])

        const request = vi.spyOn(api, 'getTrack')

        const result = loadListeningHistory({})

        session.clear()

        session.setSession({
            access_token: 'token-b',
            expires_in: 28800,
        }, true)

        await expect(result).rejects.toMatchObject({
            kind: 'unauthorized',
        })

        expect(request).not.toHaveBeenCalled()
    })

    it('allows token refresh during history loading', async () => {
        mockHistory([])

        const result = loadListeningHistory({})

        session.setSession({
            access_token: 'refreshed-token',
            expires_in: 28800,
        })

        await expect(result).resolves.toMatchObject({
            items: [],
        })
    })

    it('does not load history without authentication', async () => {
        session.clear()

        const request = vi.spyOn(
            api,
            'listListeningHistory',
        )

        await expect(
            loadListeningHistory({}),
        ).rejects.toMatchObject({
            kind: 'unauthorized',
        })

        expect(request).not.toHaveBeenCalled()
    })
})