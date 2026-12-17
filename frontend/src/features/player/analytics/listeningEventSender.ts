import { api, session, toApiError } from '../../../api'

import type { ListeningEventWrite } from '../../../api'

import { notifyListeningHistoryUpdated } from './listeningHistoryUpdates'

const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

const pendingEvents = new Map<string, Promise<boolean>>()

function delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, milliseconds)
    })
}

function isCurrentSession(generation: number): boolean {
    return (
        session.getToken() !== null &&
        session.getGeneration() === generation
    )
}

async function sendWithRetry(
    event: ListeningEventWrite,
    generation: number,
): Promise<boolean> {
    for (
        let attempt = 1;
        attempt <= MAX_ATTEMPTS;
        attempt += 1
    ) {
        if (!isCurrentSession(generation)) {
            return false
        }

        try {
            await api.recordListeningEvent(event)
        } catch (error) {
            const apiError = toApiError(error)

            const canRetry =
                apiError.kind === 'network' ||
                apiError.kind === 'server'

            if (
                !canRetry ||
                attempt === MAX_ATTEMPTS ||
                !isCurrentSession(generation)
            ) {
                return false
            }

            await delay(RETRY_DELAY_MS * attempt)

            continue
        }

        if (!isCurrentSession(generation)) {
            return false
        }

        notifyListeningHistoryUpdated()

        return true
    }

    return false
}

export function sendListeningEvent(
    event: ListeningEventWrite,
    generation = session.getGeneration(),
): Promise<boolean> {
    if (!isCurrentSession(generation)) {
        return Promise.resolve(false)
    }

    const key = `${generation}:${event.client_event_id}`

    const existing = pendingEvents.get(key)

    if (existing) {
        return existing
    }

    const payload = { ...event }

    const request = sendWithRetry(
        payload,
        generation,
    ).finally(() => {
        pendingEvents.delete(key)
    })

    pendingEvents.set(key, request)

    return request
}