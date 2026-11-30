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
    User
} from './types'
import {
    publishAuthEvent,
    withAuthLock,
} from './authSync'

export interface ApiClient {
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
    const generation = session.getGeneration()

    session.expire()

    publishAuthEvent({
        type: 'SESSION_EXPIRED',
        generation
    })

    return new ApiError({
        kind: 'unauthorized',
        status: 401,
        message: SESSION_EXPIRED_MESSAGE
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
        const previous = session.getSnapshot()

        return withAuthLock(async () => {
            const current = session.getSnapshot()

            if (previous.generation !== current.generation) {
                throw new ApiError({
                    kind: 'unauthorized',
                    status: 401,
                    message: SESSION_EXPIRED_MESSAGE
                })
            }

            if (current.accessToken && current.accessToken !== previous.accessToken && session.msUntilExpiry() >= REFRESH_BEFORE_EXPIRY_MS) {
                return {
                    access_token: current.accessToken,
                    token_type: 'bearer',
                    expires_in: 28800
                }
            }

            let tokens: TokenResponse

            try {
                tokens = await send<TokenResponse>(
                    {
                        method: 'POST',
                        path: '/auth/refresh',
                        auth: false,
                        unauthorizedMessage: SESSION_EXPIRED_MESSAGE
                    },
                    null
                )
            } catch (error) {
                if (isApiError(error) && error.kind === 'unauthorized' && session.getGeneration() === current.generation){
                    throw sessionExpired()
                }

                throw error
            }

            if (session.getGeneration() !== current.generation) {
                throw new ApiError({
                    kind: 'unauthorized',
                    status: 401,
                    message: SESSION_EXPIRED_MESSAGE
                })
            }

            session.setSession(tokens)

            publishAuthEvent({
                type: current.generation === null
                    ? 'LOGIN'
                    : 'TOKEN_UPDATED',
                session: session.getSnapshot()
            })

            return tokens
        })
    }

    let refreshing: Promise<TokenResponse> | null = null
    function refreshOnce(): Promise<TokenResponse>{
        refreshing ??= refreshAccessToken()
            .finally (() => {
                refreshing = null
            })
        return refreshing
    }

    async function request<T>(options: RequestOptions, retried = false): Promise<T> {
        const useAuth = options.auth !== false
        const generation = session.getGeneration()
        function ensureCurrentSession(): void {
            if (useAuth && generation !== session.getGeneration()) {
                throw new ApiError({
                    kind: 'unauthorized',
                    status: 401,
                    message: SESSION_EXPIRED_MESSAGE,
                })
            }
        }

        if (useAuth && !retried && session.getToken() && session.msUntilExpiry() < REFRESH_BEFORE_EXPIRY_MS) {
            await refreshOnce()
            ensureCurrentSession()
        }

        const token = useAuth ? session.getToken() : null

        try {
            const result = await send<T>(options, token)

            ensureCurrentSession()

            return result
        } catch (error) {
            ensureCurrentSession()

            if (!isApiError(error) || error.kind !== 'unauthorized' || !token) {
                throw error
            }

            if (retried) {
                if (session.getToken() === token) {
                    throw sessionExpired()
                }

                throw error
            }

            if (session.getToken() !== token) {
                if (session.getToken()) {
                    return request<T>(options, true)
                }

                throw error
            }

            await refreshOnce()

            ensureCurrentSession()

            return request<T>(options, true)
        }
    }

    return {
        registerUser: (body) => request<User>({ method: 'POST', path: '/auth/register' , body, auth: false }),
        async loginUser(body) {
            return withAuthLock(async () => {
                const tokens = await request<TokenResponse>({
                    method: 'POST',
                    path: '/auth/login',
                    body,
                    auth: false,
                    unauthorizedMessage: INVALID_CREDENTIALS_MESSAGE,
                })

                session.setSession(tokens, crypto.randomUUID())

                publishAuthEvent({
                    type: 'LOGIN',
                    session: session.getSnapshot(),
                })

                return tokens
            })
        },
        refreshAccessToken: refreshOnce,
        async logoutUser() {
            return withAuthLock(async () => {
                const generation = session.getGeneration()

                try {
                    await request<void>({
                        method: 'POST',
                        path: '/auth/logout',
                        auth: false,
                    })
                } finally {
                    if (session.getGeneration() === generation) {
                        session.clear()
                    }

                    publishAuthEvent({
                        type: 'LOGOUT',
                        generation,
                    })
                }
            })
        },
        getCurrentUser: () => request<User>({ method: 'GET', path: '/users/me' }),
        listTracks: (query) => request<TrackPage>({ method: 'GET', path: '/tracks', query }),
        getTrack: (trackId) => request<Track>({ method: 'GET', path: `/tracks/${encodeURIComponent(trackId)}` }),
        createTrackAudioUrl: (trackId) => request<AudioUrl>({ method: 'POST', path: `/tracks/${encodeURIComponent(trackId)}/audio-url` }),
    }
}
