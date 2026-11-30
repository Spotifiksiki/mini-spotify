import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { session } from '../session'
import { createMockApi } from './mockApi'
import { isApiError } from '../errors'
import { MOCK_TRACKS } from './data'

const stored = new Map<string, string>()

beforeEach(() => {
    stored.clear()
    session.clear()
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => { stored.set(key, value) },
        removeItem: (key: string) => { stored.delete(key) },
    })
})

afterEach(() => {
    vi.unstubAllGlobals()
    session.clear()
})

const api = () => createMockApi({ latencyMs: 0 })

const DEMO = {
    email: 'demo@example.com',
    password: 'password123'
}

describe('mock API', () => {
    it('registers a user with a UUID and never stores their password', async () => {
        const client = api()
        const user = await client.registerUser({ email: 'new@example.com', login: 'New', password: 'password123' })
        expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
        expect(user).toEqual({ id: user.id, email: 'new@example.com', login: 'New' })
        await expect(client.loginUser({ email: 'new@example.com', password: 'password123' })).resolves.toMatchObject({ token_type: 'bearer' })
        expect([...stored.values()].join(' ')).not.toContain('password123')
    })

    it('rejects duplicate email regardless of case and duplicate username', async () => {
        const client = api()
        await expect(client.registerUser({ email: 'DEMO@example.com', login: 'Other', password: 'password123' }))
            .rejects.toMatchObject({ status: 409, code: 'conflict' })
        await expect(client.registerUser({ email: 'other@example.com', login: 'Demo', password: 'password123' }))
            .rejects.toMatchObject({ status: 409, code: 'conflict' })
    })

    it.each([
        { email: 'invalid', login: 'New', password: 'password123' },
        { email: 'new@example.com', login: ' ', password: 'password123' },
        { email: 'new@example.com', login: 'x'.repeat(51), password: 'password123' },
        { email: 'new@example.com', login: 'New', password: 'short' },
    ])('rejects invalid registration data: %j', async (body) => {
        await expect(api().registerUser(body)).rejects.toMatchObject({ status: 422, code: 'validation_error' })
    })

    it('logs in, refreshes, and logs out a demo user', async () => {
        const client = api()

        await expect(
            client.loginUser({
                ...DEMO,
                password: 'wrong'
            })).rejects.toMatchObject({
                kind: 'unauthorized',
                status: 401
            })

        expect(session.getToken()).toBeNull()

        const tokens = await client.loginUser({
            ...DEMO,
            email: 'DEMO@example.com'
        })

        expect(tokens).toMatchObject({
            token_type: 'bearer',
            expires_in: 28800
        })

        expect(session.getToken()).toBe(tokens.access_token)

        await expect(
            client.getCurrentUser()
        ).resolves.toEqual({
            id: expect.any(String),
            email: DEMO.email,
            login: 'Demo',
        })

        const refreshed = await client.refreshAccessToken()

        expect(refreshed).toMatchObject({
            token_type: 'bearer',
            expires_in: 28800
        })

        expect(session.getToken()).toBe(refreshed.access_token)

        await client.logoutUser()

        expect(session.getToken()).toBeNull()

        await expect(
            client.refreshAccessToken()
        ).rejects.toMatchObject({
            kind: 'unauthorized',
            status: 401
        })
    })

    it('restores demo after reload and discards a new account session after reload', async () => {
        const client = api()
        await client.loginUser({ email: 'demo@example.com', password: 'password123' })
        session.clear()
        await expect(api().refreshAccessToken()).resolves.toMatchObject({ token_type: 'bearer' })

        const created = await client.registerUser({ email: 'new@example.com', login: 'New', password: 'password123' })
        await client.loginUser({ email: created.email, password: 'password123' })
        session.clear()
        await expect(api().refreshAccessToken()).rejects.toMatchObject({ status: 401 })
        expect(stored.size).toBe(0)
        expect(session.getToken()).toBeNull()
    })

    it('searches and filters tracks with pagination and reports unknown tracks', async () => {
        const client = api()
        await client.loginUser({ email: 'demo@example.com', password: 'password123' })
        const results = await client.listTracks({ q: 'северный', genre: 'ambient', page: 2, page_size: 1 })
        expect(results.total).toBe(3)
        expect(results.items).toHaveLength(1)
        expect(results.page).toBe(2)
        await expect(client.listTracks({ page: 0 })).rejects.toMatchObject({ status: 422 })
        const unknownTrackId = crypto.randomUUID()
        await expect(client.getTrack(unknownTrackId)).rejects.toMatchObject({ status: 404, code: 'not_found' })
        await expect(client.createTrackAudioUrl(unknownTrackId)).rejects.toMatchObject({ status: 404, code: 'not_found' })
    })
})

describe('createMockApi: дополнительные сценарии', () => {
    it('с неверным токеном защищённые методы отвечают 401', async () => {
        const client = api()

        session.setSession({
            access_token: 'mock.bad',
            expires_in: 3600,
        })

        const onExpired = vi.fn()
        const unsubscribe = session.onExpired(onExpired)

        try {
            const error = await client.listTracks()
                .catch((e: unknown) => e)

            expect(
                isApiError(error) && error.kind,
            ).toBe('unauthorized')

            expect(onExpired).toHaveBeenCalledOnce()
            expect(session.getToken()).toBeNull()
        } finally {
            unsubscribe()
        }
    })

    it('пагинация возвращает корректные page, page_size и total', async () => {
        const client = api()

        await client.loginUser(DEMO)

        const first = await client.listTracks({
            page: 1,
            page_size: 5,
        })

        expect(first).toMatchObject({
            page: 1,
            page_size: 5,
            total: MOCK_TRACKS.length,
        })

        expect(first.items).toHaveLength(
            Math.min(5, MOCK_TRACKS.length),
        )

        const lastPage = Math.ceil(MOCK_TRACKS.length / 5)

        const last = await client.listTracks({
            page: lastPage,
            page_size: 5,
        })

        expect(last.items).toHaveLength(
            MOCK_TRACKS.length - (lastPage - 1) * 5,
        )
    })

    it('поиск по исполнителю и фильтрация по жанру', async () => {
        const client = api()

        await client.loginUser(DEMO)

        const byArtist = await client.listTracks({
            q: 'северный',
        })

        expect(byArtist.items.length).toBeGreaterThan(0)

        expect(
            byArtist.items.every((track) =>
                track.artist.toLowerCase().includes('северный'),
            ),
        ).toBe(true)

        const byGenre = await client.listTracks({
            genre: 'lo-fi',
        })

        expect(byGenre.items.length).toBeGreaterThan(0)

        expect(
            byGenre.items.every(
                (track) => track.genre === 'lo-fi',
            ),
        ).toBe(true)
    })

    it('возвращает карточку трека с атрибуцией', async () => {
        const client = api()

        await client.loginUser(DEMO)

        const first = MOCK_TRACKS[0]!

        const found = await client.getTrack(first.id)

        expect(found).toEqual(first)
        expect(found.attribution.license).toBeTruthy()
    })

    it('создаёт временную ссылку на аудио на 15 минут', async () => {
        const client = api()

        await client.loginUser(DEMO)

        const before = Date.now()

        const audio = await client.createTrackAudioUrl(
            MOCK_TRACKS[0]!.id,
        )

        const after = Date.now()
        const expiresAt = new Date(audio.expires_at).getTime()

        expect(audio.expires_in).toBe(900)

        expect(expiresAt).toBeGreaterThanOrEqual(
            before + 900_000,
        )

        expect(expiresAt).toBeLessThanOrEqual(
            after + 900_000,
        )
    })
})