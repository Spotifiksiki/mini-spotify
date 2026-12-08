import { api } from '../../api'
import type { Track } from '../../api'

export const AUDIO_URL_REFRESH_BEFORE_MS = 120_000

export interface AudioSource {
    url: string
    expiresAt: number | null
}

export async function resolveTrackAudioSource(
    track: Track,
): Promise<AudioSource> {
    if (import.meta.env.VITE_USE_MOCKS === 'true') {
        return {
            url: `${import.meta.env.BASE_URL}audio/test-tone.wav`,
            expiresAt: null,
        }
    }

    const response = await api.createTrackAudioUrl(track.id)

    const expiresAt = Date.parse(response.expires_at)

    if (
        !response.url.trim() ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= Date.now()
    ) {
        throw new Error(
            'Получена недействительная ссылка на аудиозапись',
        )
    }

    return {
        url: response.url,
        expiresAt,
    }
}

export function isAudioSourceExpired(
    source: AudioSource,
    now = Date.now(),
): boolean {
    return (
        source.expiresAt !== null &&
        source.expiresAt <= now
    )
}

export function shouldRefreshAudioSource(
    source: AudioSource,
    now = Date.now(),
): boolean {
    return (
        source.expiresAt !== null &&
        source.expiresAt - now <= AUDIO_URL_REFRESH_BEFORE_MS
    )
}