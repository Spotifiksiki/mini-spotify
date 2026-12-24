import type { components, paths } from './schema'

export type { components, paths }

export type User = components['schemas']['User']
export type RegisterRequest = components['schemas']['RegisterRequest']
export type LoginRequest = components['schemas']['LoginRequest']
export type TokenResponse = components['schemas']['TokenResponse']
export type Track = components['schemas']['Track']
export type TrackPage = components['schemas']['TrackPage']
export type AudioUrl = components['schemas']['AudioUrl']
export type ApiErrorBody = components['schemas']['ApiError']
export type ApiErrorCode = ApiErrorBody['code']
export type ListTrackQuery = NonNullable<paths['/tracks']['get']['parameters']['query']>
export type ListeningEventWrite = components['schemas']['ListeningEventWrite']
export type ListeningEvent = components['schemas']['ListeningEvent']
export type ListeningEventPage = components['schemas']['ListeningEventPage']
export type ListeningEventType = ListeningEventWrite['event_type']
export type ListeningHistoryQuery = NonNullable<paths['/users/me/listening-history']['get']['parameters']['query']
>
export type AiSimilarItem = { track: Track; score: number }
export type AiSimilarResponse = {
    items: AiSimilarItem[]
    limit: number
    model_version: string
    strategy: 'audio_similarity'
}
export type AiSearchResponse = {
    items: AiSimilarItem[]
    model_version: string
    strategy: 'text_audio_similarity'
}
export type ForYouResponse = {
    items: Track[]
    limit: number
    model_version: string
    strategy: 'hybrid_mmr' | 'cold_start'
    fallback_reason: 'no_positive_signals' | 'no_embeddings' | null
}
export type Playlist = components['schemas']['Playlist']
export type PlaylistPage = components['schemas']['PlaylistPage']
export type PlaylistWrite = components['schemas']['PlaylistWrite']
export type PlaylistPatch = components['schemas']['PlaylistPatch']
export type PlaylistTrackWrite = components['schemas']['PlaylistTrackWrite']
export type PlaylistOrderWrite = components['schemas']['PlaylistOrderWrite']
export type ListPlaylistsQuery = NonNullable<paths['/playlists']['get']['parameters']['query']>
export type ListFavoritesQuery = NonNullable<paths['/users/me/favorites']['get']['parameters']['query']>

export type AiCapabilities = { similarity: boolean; search: boolean; for_you: boolean }
