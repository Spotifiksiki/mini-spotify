import type { AiCapabilities, AiSearchResponse, AiSimilarResponse, ForYouResponse } from './types'
import type { CollectionApi } from './collectionApi'
import {
    ApiError,
    CODE_MESSAGES,
    INVALID_CREDENTIALS_MESSAGE,
    KIND_MESSAGES,
    SESSION_EXPIRED_MESSAGE,
    isApiError
} from './errors'
import { session } from './session'
import type {
    ApiErrorCode,
    AudioUrl,
    ListTrackQuery,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    Track,
    TrackPage,
    User,
    ListeningEvent,
    ListeningEventWrite,
    ListeningEventPage,
    ListeningHistoryQuery,
} from './types'

export interface ApiClient extends CollectionApi {
    registerUser(body: RegisterRequest): Promise<User>
    loginUser(body: LoginRequest): Promise<TokenResponse>
    refreshAccessToken(): Promise<TokenResponse>
    logoutUser(): Promise<void>
    getPopular(page?: number): Promise<TrackPage>
    getSimilar(id: string, page?: number): Promise<TrackPage>
    getCurrentUser(): Promise<User>
    listTracks(query?: ListTrackQuery): Promise<TrackPage>
    getTrack(trackId: string): Promise<Track>
    createTrackAudioUrl(trackId: string): Promise<AudioUrl>
    getAiCapabilities(): Promise<AiCapabilities>
    getAiSimilarTracks(trackId: string, limit?: number): Promise<AiSimilarResponse>
    getAiForYou(limit?: number): Promise<ForYouResponse>
    searchAiTracks(query: string, limit?: number): Promise<AiSearchResponse>
    recordListeningEvent(body: ListeningEventWrite): Promise<ListeningEvent>
    listListeningHistory(query?: ListeningHistoryQuery): Promise<ListeningEventPage>
}

const REQUEST_TIMEOUT_MS = 15_000
const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000

type QueryValue = string | number | boolean | undefined | null

interface RequestOptions {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    path: string
    query?: object
    body?: unknown
    auth?: boolean
    unauthorizedMessage?: string
}

function buildUrl(baseUrl: string, path: string, query?: object): string {
    const url = `${baseUrl.replace(/\/+$/, '')}${path}`
    if (!query) return url
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query as Record<string, QueryValue>)) {
        if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
    }
    const qs = params.toString()
    return qs ? `${url}?${qs}` : url
}

function parseErrorBody(payload: unknown): { code?: ApiErrorCode; message?: string } {
    if (typeof payload !== 'object' || payload === null) return {}
    const { code, message } = payload as { code?: unknown; message?: unknown }
    return {
        code: typeof code === 'string' && code in CODE_MESSAGES ? (code as ApiErrorCode) : undefined,
        message: typeof message === 'string' ? message: undefined,
    }
}

async function parseJson(response: Response): Promise<unknown> {
    const text = await response.text()
    if (text === '') return undefined
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

function sessionExpired(): ApiError {
    session.expire()
    return new ApiError({ kind: 'unauthorized', status: 401, message: SESSION_EXPIRED_MESSAGE })
}

function assertCurrentSession(
    generation: number,
): void {
    syncCookieVersion()
    if (session.getGeneration() !== generation) {
        throw new ApiError({
            kind: 'unauthorized',
            status: 401,
            message: SESSION_EXPIRED_MESSAGE,
        })
    }
}

// A response can set an HttpOnly cookie even when its JS result is discarded.
// Hold the origin-wide lock until the response body has been consumed.
const cookieLock = 'mini-spotify-auth'
function readCookieVersion(): string | null | undefined {
    try {
        return typeof window === 'undefined' ? undefined : window.localStorage.getItem(cookieLock)
    } catch {
        return undefined
    }
}

let cookieVersion = readCookieVersion()
function syncCookieVersion(): void {
    const current = readCookieVersion()
    if (current === undefined || current === cookieVersion) return
    cookieVersion = current
    // Also invalidate a restore that has not installed an access token yet.
    if (session.getToken()) session.expire()
    else session.clear()
}

let pendingMutation: Promise<void> | undefined
function mutateCookie<T>(operation: () => Promise<T>): Promise<T> {
    if (globalThis.navigator?.locks) return navigator.locks.request(cookieLock, operation)
    const result = pendingMutation ? pendingMutation.then(operation) : operation()
    const done = result.then(() => undefined, () => undefined)
    pendingMutation = done
    void done.then(() => {
        if (pendingMutation === done) pendingMutation = undefined
    })
    return result
}

function notifyOtherTabs() {
    try {
        if (typeof window !== 'undefined') {
            const version = crypto.randomUUID()
            window.localStorage.setItem(cookieLock, version)
            cookieVersion = version
        }
    } catch {
        // Storage can be disabled or full; the completed cookie mutation still succeeded.
    }
}

if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
        if (event.key === cookieLock || event.key === null) syncCookieVersion()
    })
}

export function createHttpApi(baseUrl: string): ApiClient {
    async function send<T>(options: RequestOptions, token: string | null): Promise<T> {
        const headers: Record<string, string> = { Accept: 'application/json' }
        if (options.body !== undefined) headers['Content-Type'] = 'application/json'
        if (token) headers.Authorization = `Bearer ${token}`

        let response : Response
        try {
            response = await fetch(buildUrl(baseUrl, options.path, options.query), {
                method: options.method,
                headers,
                body: options.body === undefined ? undefined : JSON.stringify(options.body),
                credentials: 'include',
                signal: AbortSignal.timeout(options.path === '/ai/search' ? 45_000 : REQUEST_TIMEOUT_MS),
            })
        } catch (cause) {
            throw new ApiError({ kind: 'network', message: KIND_MESSAGES.network, cause })
        }

        const payload = await parseJson(response)

        if (response.ok) {
            if (response.status !== 204 && payload === undefined) {
                throw new ApiError({ kind: 'parse', message: KIND_MESSAGES.parse, status: response.status })
            }
            return payload as T
        }

        const { code, message: serverMessage } = parseErrorBody(payload)

        if (response.status === 401) {
            throw new ApiError({ kind: 'unauthorized', status: 401, code, serverMessage, message: options.unauthorizedMessage ?? CODE_MESSAGES.unauthorized,})
        }

        if (response.status >= 500) {
            throw new ApiError({ kind: 'server', status: response.status, code, serverMessage, message: KIND_MESSAGES.server })
        }

        throw new ApiError({ kind: 'http', status: response.status, code, serverMessage, message: code ? CODE_MESSAGES[code] : (serverMessage ?? KIND_MESSAGES.http) })
    }

    async function refreshAccessToken(generation: number): Promise<TokenResponse> {
        assertCurrentSession(generation)
        // Without an origin stamp, an existing account cannot safely adopt a shared cookie.
        if (typeof window !== 'undefined' && readCookieVersion() === undefined && session.getToken()) {
            throw sessionExpired()
        }
        const tokens = await send<TokenResponse>(
            { method: 'POST', path: '/auth/refresh', auth: false, unauthorizedMessage: SESSION_EXPIRED_MESSAGE },
            null,
        )
        assertCurrentSession(generation)
        session.setSession(tokens)
        return tokens
    }

    let refreshing: { generation: number, promise: Promise<TokenResponse> } | undefined
    function refreshOnce(): Promise<TokenResponse>{
        const generation = session.getGeneration()
        if (refreshing?.generation === generation) return refreshing.promise
        const promise = mutateCookie(() => refreshAccessToken(generation)).finally(() => {
            if (refreshing?.promise === promise) refreshing = undefined
        })
        refreshing = { generation, promise }
        return promise
    }

    async function request<T>(options: RequestOptions, retried = false, generation = session.getGeneration()): Promise<T> {
        const useAuth = options.auth !== false

        if (useAuth) {
            assertCurrentSession(generation)
        }

        if (
            useAuth &&
            session.getToken() &&
            session.msUntilExpiry() < REFRESH_BEFORE_EXPIRY_MS
        ) {
            await refreshOnce().catch(() => undefined)

            assertCurrentSession(generation)
        }

        const token = useAuth
            ? session.getToken()
            : null

        try {
            const result = await send<T>(options, token)

            if (useAuth) {
                assertCurrentSession(generation)
            }

            return result
        } catch (error) {
            if (useAuth) {
                assertCurrentSession(generation)
            }

            if (
                !(
                    isApiError(error) &&
                    error.kind === 'unauthorized' &&
                    token
                )
            ) {
                throw error
            }

            if (retried) {
                throw sessionExpired()
            }

            if (session.getToken() !== token) {
                if (session.getToken()) {
                    return request<T>(
                        options,
                        true,
                        generation,
                    )
                }

                throw sessionExpired()
            }

            try {
                await refreshOnce()
            } catch (refreshError) {
                assertCurrentSession(generation)

                if (
                    isApiError(refreshError) &&
                    refreshError.kind === 'unauthorized'
                ) {
                    throw sessionExpired()
                }

                throw refreshError
            }

            assertCurrentSession(generation)

            return request<T>(
                options,
                true,
                generation,
            )
        }
    }

    async function collectionMutation<T>(options: RequestOptions): Promise<T> {
        const generation = session.getGeneration()
        const result = await request<T>(options)
        assertCurrentSession(generation)
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('mini-spotify-preferences-updated'))
        }
        return result
    }

    return {
        registerUser: (body) => request<User>({ method: 'POST', path: '/auth/register' , body, auth: false }),
        async loginUser(body) {
            syncCookieVersion()
            session.clear()
            const generation = session.getGeneration()
            return mutateCookie(async () => {
                assertCurrentSession(generation)
                const tokens = await request<TokenResponse>({ method: 'POST', path: '/auth/login', body, auth: false, unauthorizedMessage: INVALID_CREDENTIALS_MESSAGE})
                notifyOtherTabs()
                assertCurrentSession(generation)
                session.setSession(tokens, true)
                return tokens
            })
        },
        refreshAccessToken: refreshOnce,
        async logoutUser() {
            // Invalidate pending account requests before waiting for the server.
            session.clear()
            await mutateCookie(async () => {
                await request<void>({ method: 'POST', path: '/auth/logout', auth: false })
                notifyOtherTabs()
            })
        },
        listPlaylists: (query) => request({ method: 'GET', path: '/playlists', query }),
        createPlaylist: (body) => collectionMutation({ method: 'POST', path: '/playlists', body }),
        getPlaylist: (id) => request({ method: 'GET', path: playlistPath(id) }),
        updatePlaylist: (id, body) => collectionMutation({ method: 'PATCH', path: playlistPath(id), body }),
        deletePlaylist: (id) => collectionMutation({ method: 'DELETE', path: playlistPath(id) }),
        addPlaylistTrack: (id, body) => collectionMutation({ method: 'POST', path: `${playlistPath(id)}/tracks`, body }),
        reorderPlaylistTracks: (id, body) => collectionMutation({ method: 'PUT', path: `${playlistPath(id)}/tracks`, body }),
        removePlaylistTrack: (id, trackId) => collectionMutation({
            method: 'DELETE', path: `${playlistPath(id)}/tracks/${encodeURIComponent(trackId)}`,
        }),
        listFavorites: (query) => request({ method: 'GET', path: '/users/me/favorites', query }),
        addFavorite: (trackId) => collectionMutation({ method: 'PUT', path: favoritePath(trackId) }),
        removeFavorite: (trackId) => collectionMutation({ method: 'DELETE', path: favoritePath(trackId) }),
        getPopular: (page = 1) => request<TrackPage>({ method: 'GET', path: '/recommendations/popular', query: { page, page_size: 20 } }),
        getSimilar: (id, page = 1) => request<TrackPage>({ method: 'GET', path: `/tracks/${encodeURIComponent(id)}/similar`, query: { page, page_size: 20 } }),
        getCurrentUser: () => request<User>({ method: 'GET', path: '/users/me' }),
        listTracks: (query) => request<TrackPage>({ method: 'GET', path: '/tracks', query }),
        getTrack: (trackId) => request<Track>({ method: 'GET', path: `/tracks/${encodeURIComponent(trackId)}` }),
        createTrackAudioUrl: (trackId) => request<AudioUrl>({ method: 'POST', path: `/tracks/${encodeURIComponent(trackId)}/audio-url` }),
        getAiCapabilities: () => request<AiCapabilities>({ method: 'GET', path: '/ai/capabilities' }),
        getAiSimilarTracks: (trackId, limit = 20) => request<AiSimilarResponse>({
            method: 'GET', path: `/ai/tracks/${encodeURIComponent(trackId)}/similar`, query: { limit },
        }),
        getAiForYou: (limit = 20) => request<ForYouResponse>({
            method: 'GET', path: '/ai/recommendations/for-you', query: { limit },
        }),
        searchAiTracks: (query, limit = 20) => request<AiSearchResponse>({
            method: 'POST', path: '/ai/search', body: { query, limit },
        }),
        recordListeningEvent: (body) => request<ListeningEvent>({ method: 'POST', path: '/listening-events', body }),
        listListeningHistory: (query) => request<ListeningEventPage>({ method: 'GET', path: '/users/me/listening-history', query }),
    }
}

const playlistPath = (id: string) => `/playlists/${encodeURIComponent(id)}`
const favoritePath = (id: string) => `/users/me/favorites/${encodeURIComponent(id)}`
