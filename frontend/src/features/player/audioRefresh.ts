import { AUDIO_URL_REFRESH_BEFORE_MS } from './audioSource'

import type { AudioSource } from './audioSource'

export const AUDIO_REFRESH_RETRY_MS = 15_000

export function getAudioRefreshDelay(
    source: AudioSource,
    now = Date.now(),
): number | null {
    if (source.expiresAt === null) {
        return null
    }

    return Math.max(
        0,
        source.expiresAt -
            now -
            AUDIO_URL_REFRESH_BEFORE_MS,
    )
}

export function getAudioRefreshRetryDelay(
    source: AudioSource,
    now = Date.now(),
): number | null {
    if (source.expiresAt === null) {
        return null
    }

    const remaining = source.expiresAt - now

    if (remaining <= 0) {
        return null
    }

    return Math.min(
        AUDIO_REFRESH_RETRY_MS,
        remaining,
    )
}