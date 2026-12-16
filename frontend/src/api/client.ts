import {
    ApiError,
    CODE_MESSAGES,
    INVALID_CREDENTIALS_MESSAGE,
    KIND_MESSAGES,
    SESSION_EXPIRED_MESSAGE,
    isApiError
} from './errors'
import { session } from './session'
import type { CollectionApi } from './collectionApi'
import type {
    ApiErrorCode,
    AudioUrl,
    ListTrackQuery,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    Track,
    TrackPage,
    User
} from './types'

export interface ApiClient extends CollectionApi {
    registerUser(body: RegisterRequest): Promise<User>
    loginUser(body: LoginRequest): Promise<TokenResponse>
    refreshAccessToken(): Promise<TokenResponse>
    logoutUser(): Promise<void>
    getCurrentUser(): Promise<User>
    listTracks(query?: ListTrackQuery): Promise<TrackPage>
    getTrack(trackId: string): Promise<Track>
    createTrackAudioUrl(trackId: string): Promise<AudioUrl>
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
    accountBound?: boolean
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
    return sessionChanged()
}

function sessionChanged(): ApiError {
    return new ApiError({ kind: 'unauthorized', status: 401, message: SESSION_EXPIRED_MESSAGE })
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
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

    async function refreshAccessToken(): Promise<TokenResponse> {
        const previousToken = session.getToken()
        const tokens = await send<TokenResponse>(
            { method: 'POST', path: '/auth/refresh', auth: false, unauthorizedMessage: SESSION_EXPIRED_MESSAGE },
            null,
        )
        if (session.getToken() !== previousToken) throw sessionChanged()
        session.setSession(tokens)
        return tokens
    }

    let refreshing: { token: string | null; promise: Promise<TokenResponse> } | null = null
    function refreshOnce(): Promise<TokenResponse> {
        const token = session.getToken()
        if (refreshing?.token === token) return refreshing.promise
        const promise = refreshAccessToken().finally(() => {
            if (refreshing?.promise === promise) refreshing = null
        })
        refreshing = { token, promise }
        return promise
    }

    async function request<T>(options: RequestOptions, retried = false): Promise<T> {
        const useAuth = options.auth !== false
        const startingToken = session.getToken()
        if (useAuth && startingToken && session.msUntilExpiry() < REFRESH_BEFORE_EXPIRY_MS) {
            const refreshed = await refreshOnce().catch(() => undefined)
            if (options.accountBound && session.getToken() !== (refreshed?.access_token ?? startingToken)) {
                throw sessionChanged()
            }
        }

        const token = useAuth ? session.getToken(): null
        try {
            return await send<T>(options, token)
        } catch (error) {
            if(!(isApiError(error) && error.kind == 'unauthorized' && token)) throw error
            if (options.accountBound && session.getToken() !== token) throw sessionChanged()
            if (retried) throw sessionExpired()
            if (session.getToken() !== token) {
                if (session.getToken()) return request<T>(options, true)
                throw sessionExpired()
            }
            let refreshed: TokenResponse
            try{
                refreshed = await refreshOnce()
            } catch (refreshError) {
                if (options.accountBound && session.getToken() !== token) throw sessionChanged()
                if (isApiError(refreshError) && refreshError.kind === 'unauthorized') throw sessionExpired()
                throw refreshError
            }
            if (options.accountBound && session.getToken() !== refreshed.access_token) throw sessionChanged()
            return request<T>(options, true)
        }
    }

    function collectionMutation<T>(options: RequestOptions): Promise<T> {
        return request({ ...options, accountBound: true })
    }

    return {
        registerUser: (body) => request<User>({ method: 'POST', path: '/auth/register' , body, auth: false }),
        async loginUser(body) {
            const tokens = await request<TokenResponse>({ method: 'POST', path: '/auth/login', body, auth: false, unauthorizedMessage: INVALID_CREDENTIALS_MESSAGE})
            session.setSession(tokens)
            return tokens
        },
        refreshAccessToken: refreshOnce,
        async logoutUser() {
            try {
                await request<void>({ method: 'POST', path: '/auth/logout', auth: false })
            } finally {
                session.clear()
            }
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
        getCurrentUser: () => request<User>({ method: 'GET', path: '/users/me' }),
        listTracks: (query) => request<TrackPage>({ method: 'GET', path: '/tracks', query }),
        getTrack: (trackId) => request<Track>({ method: 'GET', path: `/tracks/${encodeURIComponent(trackId)}` }),
        createTrackAudioUrl: (trackId) => request<AudioUrl>({ method: 'POST', path: `/tracks/${encodeURIComponent(trackId)}/audio-url` }),
    }
}

const playlistPath = (id: string) => `/playlists/${encodeURIComponent(id)}`
const favoritePath = (id: string) => `/users/me/favorites/${encodeURIComponent(id)}`
