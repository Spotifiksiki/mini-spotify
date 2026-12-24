import { beforeEach, describe, expect, it, vi } from 'vitest'
import { session } from '../session'
import { createMockApi } from './mockApi'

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

const api = () => createMockApi({ latencyMs: 0 })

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
        { email: 'new@example.com', login: 'New', password: '🎵'.repeat(4) },
    ])('rejects invalid registration data: %j', async (body) => {
        await expect(api().registerUser(body)).rejects.toMatchObject({ status: 422, code: 'validation_error' })
    })

    it('accepts a 50-code-point username and an eight-code-point password', async () => {
        const login = '🎵'.repeat(50)
        const password = '🎵'.repeat(8)
        await expect(api().registerUser({ email: 'unicode@example.com', login, password }))
            .resolves.toMatchObject({ login })
    })

    it('logs in, refreshes, and logs out a demo user', async () => {
        const client = api()
        await expect(client.loginUser({ email: 'demo@example.com', password: 'wrong' }))
            .rejects.toMatchObject({ status: 401 })
        await client.loginUser({ email: 'DEMO@example.com', password: 'password123' })
        await expect(client.getCurrentUser()).resolves.toMatchObject({ login: 'Demo' })
        await expect(client.refreshAccessToken()).resolves.toMatchObject({ expires_in: 28800 })
        await client.logoutUser()
        expect(session.getToken()).toBeNull()
        await expect(client.refreshAccessToken()).rejects.toMatchObject({ status: 401 })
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

describe('AI capability discovery', () => {
    it('requires a session and never presents mock results as model inference', async () => {
        const client = api()
        await expect(client.getAiCapabilities()).rejects.toMatchObject({status:401})
        await client.loginUser({email:'demo@example.com',password:'password123'})
        await expect(client.getAiCapabilities()).resolves.toEqual({similarity:false,search:false,for_you:false})
    })
})
