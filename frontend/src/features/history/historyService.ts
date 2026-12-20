import { api, ApiError, session, toApiError } from '../../api'

import type { ListeningEvent, ListeningHistoryQuery, Track } from '../../api'

export interface HistoryEntry {
    event: ListeningEvent
    track: Track | null
}

export interface HistoryPageData {
    items: HistoryEntry[]
    page: number
    page_size: number
    total: number
}

function assertCurrentSession(
    generation: number,
): void {
    if (
        !session.getToken() ||
        session.getGeneration() !== generation
    ) {
        throw new ApiError({
            kind: 'unauthorized',
            status: 401,
            message: 'Сессия пользователя изменилась.',
        })
    }
}

export async function loadListeningHistory(
    query: ListeningHistoryQuery,
    generation = session.getGeneration(),
): Promise<HistoryPageData> {
    assertCurrentSession(generation)

    const history =
        await api.listListeningHistory(query)

    assertCurrentSession(generation)

    const trackIds = [
        ...new Set(
            history.items.map(
                (event) => event.track_id,
            ),
        ),
    ]

    const tracks = await Promise.all(
        trackIds.map(async (id) => {
            assertCurrentSession(generation)

            try {
                const track = await api.getTrack(id)

                assertCurrentSession(generation)

                return [id, track] as const
            } catch (error) {
                assertCurrentSession(generation)

                const apiError = toApiError(error)

                if (apiError.status === 404) {
                    return [id, null] as const
                }

                throw apiError
            }
        }),
    )

    assertCurrentSession(generation)

    const trackMap = new Map(tracks)

    return {
        items: history.items.map((event) => ({
            event,
            track: trackMap.get(event.track_id) ?? null,
        })),
        page: history.page,
        page_size: history.page_size,
        total: history.total,
    }
}