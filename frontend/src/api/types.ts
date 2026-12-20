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
export type Playlist = components['schemas']['Playlist']
export type PlaylistPage = components['schemas']['PlaylistPage']
export type PlaylistWrite = components['schemas']['PlaylistWrite']
export type PlaylistPatch = components['schemas']['PlaylistPatch']
export type PlaylistTrackWrite = components['schemas']['PlaylistTrackWrite']
export type PlaylistOrderWrite = components['schemas']['PlaylistOrderWrite']
export type ListPlaylistsQuery = NonNullable<paths['/playlists']['get']['parameters']['query']>
export type ListFavoritesQuery = NonNullable<paths['/users/me/favorites']['get']['parameters']['query']>
