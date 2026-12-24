import { createMockCollections } from './mockCollections'
import type { ApiClient } from "../client";
import { ApiError, CODE_MESSAGES, INVALID_CREDENTIALS_MESSAGE, SESSION_EXPIRED_MESSAGE } from "../errors";
import { session } from "../session";
import type { ListTrackQuery, TokenResponse, User, ListeningEvent } from "../types";
import { MOCK_TRACKS, MOCK_USERS, type MockUser } from "./data";

const TOKEN_PREFIX = 'mock.'
const COOKIE_KEY = 'mini_spotify.mock-refresh-cookie'
const DEFAULT_PAGE_SIZE = 20
const ACCESS_TOKEN_TTL_SECONDS = 28800
const AUDIO_URL_TTL_SECONDS = 900
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface MockApiOptions {
    latencyMs?: number
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const toPublicUser = ({ id, email, login }: MockUser): User => ({ id, email, login})

export function createMockApi({ latencyMs = 300 }: MockApiOptions = {}): ApiClient {
    const users: MockUser[] = MOCK_USERS.map((user) => ({ ...user }))
    const listeningEvents = new Map<string, ListeningEvent[]>()

    let memoryCookie: string | null = null
    const refreshCookie = {
        get(): string | null {
            try {
                return localStorage.getItem(COOKIE_KEY) ?? memoryCookie
            } catch {
                return memoryCookie
            }
        },
        set(userId: string | null): void {
            memoryCookie = userId
            try {
                if (userId === null) localStorage.removeItem(COOKIE_KEY)
                else localStorage.setItem(COOKIE_KEY, userId)
            } catch {
                /* хранилище недоступно — остаётся только память */
            }
        },
    }

    function issueTokens(user: MockUser, newSession = false): TokenResponse {
        const tokens: TokenResponse = {
            access_token: `${TOKEN_PREFIX}${user.id}`,
            token_type: 'bearer',
            expires_in: ACCESS_TOKEN_TTL_SECONDS,
        }
        session.setSession(tokens, newSession)
        return tokens
    }

    function requireUser(): MockUser {
        const token = session.getToken()
        const user = token?.startsWith(TOKEN_PREFIX)
            ? users.find((candidate) => candidate.id === token.slice(TOKEN_PREFIX.length))
            : undefined
        if (!user) {
            refreshCookie.set(null)
            session.expire()
            throw new ApiError({ kind: 'unauthorized', status: 401, code: 'unauthorized', message: SESSION_EXPIRED_MESSAGE })
        }
        return user
    }

    function assertCurrentSession(generation: number): void {
        if (session.getGeneration() !== generation) {
            throw new ApiError({
                kind: 'unauthorized',
                status: 401,
                message: SESSION_EXPIRED_MESSAGE,
            })
        }
    }

    return {
        ...createMockCollections(async () => {
            const generation = session.getGeneration()
            const user = requireUser()
            await sleep(latencyMs)
            if (session.getGeneration() !== generation) {
                throw new ApiError({ kind: 'unauthorized', status: 401, message: SESSION_EXPIRED_MESSAGE })
            }
            return user
        }),
        async registerUser(body){
            await sleep(latencyMs)
            if (!EMAIL_PATTERN.test(body.email) || !body.login.trim() || [...body.login].length > 50 || [...body.password].length < 8) {
                throw new ApiError({ kind: 'http', status: 422, code: 'validation_error', message: CODE_MESSAGES.validation_error })
            }
            if (users.some((user) => user.email.toLowerCase() === body.email.toLowerCase() || user.login === body.login)){
                throw new ApiError({ kind: 'http', status: 409, code: 'conflict', serverMessage: 'Email or username is already registered', message: CODE_MESSAGES.conflict })
            }
            const created: MockUser = {
                id: crypto.randomUUID(),
                email: body.email,
                password: body.password,
                login: body.login,
            }
            users.push(created)
            return toPublicUser(created)
        },

        async loginUser(body) {
            await sleep(latencyMs)
            if (!EMAIL_PATTERN.test(body.email) || !body.password) {
                throw new ApiError({ kind: 'http', status: 422, code: 'validation_error', message: CODE_MESSAGES.validation_error })
            }
            const user = users.find((candidate) => candidate.email.toLowerCase() === body.email.toLowerCase() && candidate.password === body.password,)
            if (!user) {
                throw new ApiError({ kind: 'unauthorized', status: 401, code: 'unauthorized', message: INVALID_CREDENTIALS_MESSAGE })
            }
            refreshCookie.set(user.id)
            return issueTokens(user, true)
        },

        async refreshAccessToken() {
            const generation = session.getGeneration()
            await sleep(latencyMs)
            assertCurrentSession(generation)
            const user = users.find((candidate) => candidate.id === refreshCookie.get())
            if (!user) {
                refreshCookie.set(null)
                session.expire()
                throw new ApiError({ kind: 'unauthorized', status: 401, code: 'unauthorized', message: SESSION_EXPIRED_MESSAGE })
            }
            return issueTokens(user)
        },

        async logoutUser() {
            const generation = session.getGeneration()
            await sleep(latencyMs)
            if (session.getGeneration() !== generation) {
                return
            }
            refreshCookie.set(null)
            session.clear()
        },

        async getPopular(page = 1) { return { items: [], total: 0, page, page_size: 20 } },
        async getSimilar(_id, page = 1) { return { items: [], total: 0, page, page_size: 20 } },
        async getCurrentUser() {
            await sleep(latencyMs)
            return toPublicUser(requireUser())
        },

        async listTracks(query: ListTrackQuery = {}) {
            await sleep(latencyMs)
            requireUser()
            const needle = query.q?. trim().toLowerCase()
            const filtered = MOCK_TRACKS.filter(
                (track) =>
                (!query.genre || track.genre === query.genre) &&
                (!needle || track.title.toLowerCase().includes(needle) || track.artist.toLowerCase().includes(needle)),
            )
            const page = query.page ?? 1
            const pageSize = query.page_size ?? DEFAULT_PAGE_SIZE
            if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
                throw new ApiError({ kind: 'http', status: 422, code: 'validation_error', message: CODE_MESSAGES.validation_error })
            }
            const start = (page - 1) * pageSize
            return { items: filtered.slice(start, start + pageSize), page, page_size: pageSize, total: filtered.length }
        },

        async getTrack(trackId) {
            await sleep(latencyMs)
            requireUser()
            const track = MOCK_TRACKS.find((candidate) => candidate.id === trackId)
            if (!track) {
                throw new ApiError({ kind: 'http', status: 404, code: 'not_found', message: CODE_MESSAGES.not_found })
            }
            return track
        },

        async createTrackAudioUrl(trackId) {
            await sleep(latencyMs)
            requireUser()
            if (!MOCK_TRACKS.some((candidate) => candidate.id === trackId)) {
                throw new ApiError({ kind: 'http', status: 404, code: 'not_found', message: CODE_MESSAGES.not_found})
            }
            return {
                url: `/api/v1/tracks/${trackId}/audio?token=mock`,
                expires_at: new Date(Date.now() + AUDIO_URL_TTL_SECONDS * 1000).toISOString(),
                expires_in: AUDIO_URL_TTL_SECONDS,
            }
        },
        async recordListeningEvent(body) {
            const generation = session.getGeneration()
            const user = requireUser()
            await sleep(latencyMs)

            assertCurrentSession(generation)

            if (requireUser().id !== user.id) {
                throw new ApiError({
                    kind: 'unauthorized',
                    status: 401,
                    code: 'unauthorized',
                    message: SESSION_EXPIRED_MESSAGE,
                })
            }

            const track = MOCK_TRACKS.find((item) => item.id === body.track_id)

            if (!track) {
                throw new ApiError({
                    kind: 'http',
                    status: 404,
                    code: 'not_found',
                    message: CODE_MESSAGES.not_found,
                })
            }

            const events = listeningEvents.get(user.id) ?? []
            const existing = events.find((event) => event.client_event_id === body.client_event_id)

            if (existing) {
                const identical =
                    existing.track_id === body.track_id &&
                    existing.event_type === body.event_type &&
                    existing.position_ms === body.position_ms &&
                    existing.played_ms === body.played_ms &&
                    existing.listen_ratio === body.listen_ratio

                if (identical) {
                    return existing
                }

                throw new ApiError({
                    kind: 'http',
                    status: 409,
                    code: 'conflict',
                    message: CODE_MESSAGES.conflict,
                })
            }

            const ratio =
                body.played_ms / track.duration_ms

            const expectedType =
                ratio >= 0.7
                    ? 'completed'
                    : ratio >= 0.1 &&
                    body.played_ms >= 10_000
                        ? 'listened'
                        : 'skipped'

            if (
                !Number.isInteger(body.played_ms) ||
                body.played_ms <= 0 ||
                body.played_ms > track.duration_ms ||
                !Number.isInteger(body.position_ms) ||
                body.position_ms < 0 ||
                body.position_ms > track.duration_ms ||
                !Number.isFinite(body.listen_ratio) ||
                Math.abs(body.listen_ratio - ratio) > 0.000001 ||
                body.event_type !== expectedType
            ) {
                throw new ApiError({
                    kind: 'http',
                    status: 422,
                    code: 'validation_error',
                    message: CODE_MESSAGES.validation_error,
                })
            }

            const event: ListeningEvent = {
                ...body,
                id: crypto.randomUUID(),
                occurred_at: new Date().toISOString(),
            }

            listeningEvents.set(
                user.id,
                [...events, event],
            )

            return event
        },

        async listListeningHistory(query = {}) {
            const generation = session.getGeneration()
            const user = requireUser()

            await sleep(latencyMs)

            assertCurrentSession(generation)

            if (requireUser().id !== user.id) {
                throw new ApiError({
                    kind: 'unauthorized',
                    status: 401,
                    code: 'unauthorized',
                    message: SESSION_EXPIRED_MESSAGE,
                })
            }

            const page = query.page ?? 1

            const pageSize =
                query.page_size ?? DEFAULT_PAGE_SIZE

            if (
                !Number.isInteger(page) ||
                page < 1 ||
                !Number.isInteger(pageSize) ||
                pageSize < 1 ||
                pageSize > 100
            ) {
                throw new ApiError({
                    kind: 'http',
                    status: 422,
                    code: 'validation_error',
                    message: CODE_MESSAGES.validation_error,
                })
            }

            const events = [
                ...(listeningEvents.get(user.id) ?? []),
            ].sort(
                (first, second) =>
                    second.occurred_at.localeCompare(
                        first.occurred_at,
                    ) ||
                    first.id.localeCompare(second.id),
            )

            const start = (page - 1) * pageSize

            return {
                items: events.slice(
                    start,
                    start + pageSize,
                ),
                page,
                page_size: pageSize,
                total: events.length,
            }
        },
        async getAiCapabilities() {
            requireUser()
            return { similarity: false, search: false, for_you: false }
        },
        async getAiSimilarTracks() {
            requireUser()
            throw new ApiError({ kind: 'server', status: 503, message: 'Нейросетевые функции недоступны в mock-режиме.' })
        },
        async getAiForYou() {
            requireUser()
            throw new ApiError({ kind: 'server', status: 503, message: 'Нейросетевые функции недоступны в mock-режиме.' })
        },
        async searchAiTracks() {
            requireUser()
            throw new ApiError({ kind: 'server', status: 503, message: 'Нейросетевые функции недоступны в mock-режиме.' })
        },
    }
}
