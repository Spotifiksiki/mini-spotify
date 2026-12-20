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