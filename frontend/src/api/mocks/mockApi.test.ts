import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isApiError } from '../errors'
import { session } from '../session'
import { MOCK_TRACKS } from './data'
import { createMockApi } from './mockApi'

const DEMO = { email: 'demo@example.com', password: 'password123' }

let api = createMockApi({ latencyMs: 0 })

beforeEach(() => {
    session.clear()
    api = createMockApi({ latencyMs: 0 })
})

describe('createMockApi: авторизация', () => {
    it('вход возвращает токен по контракту и сохраняет сессию', async () => {
        const tokens = await api.loginUser(DEMO)

        expect(tokens).toMatchObject({ token_type: 'bearer', expires_in: 28800 })
        expect(session.getToken()).toBe(tokens.access_token)
    })

    it('неверный пароль — 401', async () => {
        await expect(api.loginUser({ ...DEMO, password: 'wrong-password' })).rejects.toMatchObject({
            kind: 'unauthorized',
            status: 401,
        })
        expect(session.getToken()).toBeNull()
    })

    it('регистрация: дубликат email — 409, короткий пароль — 422', async () => {
        await expect(api.registerUser({ email: DEMO.email, login: 'X', password: 'password123' })).rejects.toMatchObject({
            kind: 'http',
            status: 409,
            code: 'conflict',
        })
        await expect(api.registerUser({ email: 'new@example.com', login: 'X', password: '123' })).rejects.toMatchObject({
            kind: 'http',
            status: 422,
            code: 'validation_error',
        })

        const created = await api.registerUser({ email: 'new@example.com', login: 'Новый', password: 'password123' })
        expect(created).toMatchObject({ email: 'new@example.com', login: 'Новый' })
        expect(created).not.toHaveProperty('password')
    })

    it('refresh работает после входа и не работает после выхода', async () => {
        await api.loginUser(DEMO)
        session.clear() // как будто страницу перезагрузили: токен в памяти потерян, cookie осталась

        const restored = await api.refreshAccessToken()
        expect(session.getToken()).toBe(restored.access_token)

        await api.logoutUser()
        expect(session.getToken()).toBeNull()
        await expect(api.refreshAccessToken()).rejects.toMatchObject({ kind: 'unauthorized' })
    })

    it('getCurrentUser возвращает профиль без пароля', async () => {
        await api.loginUser(DEMO)

        await expect(api.getCurrentUser()).resolves.toEqual({
            id: expect.any(String),
            email: DEMO.email,
            login: 'Demo',
        })
    })

    it('с неверным токеном защищённые методы отвечают 401 и сообщают об истёкшей сессии', async () => {
        session.setSession({ access_token: 'mock.bad', expires_in: 3600 })
        const onExpired = vi.fn()
        const unsubscribe = session.onExpired(onExpired)

        const error = await api.listTracks().catch((e: unknown) => e)

        expect(isApiError(error) && error.kind).toBe('unauthorized')
        expect(onExpired).toHaveBeenCalledOnce()
        expect(session.getToken()).toBeNull()
        unsubscribe()
    })
})

describe('createMockApi: каталог и аудио', () => {
    beforeEach(async () => {
        await api.loginUser(DEMO)
    })

    it('пагинация: page, page_size, total', async () => {
        const first = await api.listTracks({ page: 1, page_size: 5 })
        expect(first).toMatchObject({ page: 1, page_size: 5, total: MOCK_TRACKS.length })
        expect(first.items).toHaveLength(5)

        const last = await api.listTracks({ page: 3, page_size: 5 })
        expect(last.items).toHaveLength(MOCK_TRACKS.length - 10)
    })

    it('поиск по названию и исполнителю, фильтр по жанру', async () => {
        const byArtist = await api.listTracks({ q: 'северный' })
        expect(byArtist.items.length).toBeGreaterThan(0)
        expect(byArtist.items.every((track) => track.artist.toLowerCase().includes('северный'))).toBe(true)

        const byGenre = await api.listTracks({ genre: 'lo-fi' })
        expect(byGenre.items.every((track) => track.genre === 'lo-fi')).toBe(true)
    })

    it('карточка трека: найден — данные с атрибуцией, не найден — 404', async () => {
        const first = MOCK_TRACKS[0]!
        const found = await api.getTrack(first.id)
        expect(found).toEqual(first)
        expect(found.attribution.license).toBeTruthy()

        await expect(api.getTrack('00000000-0000-4000-8000-ffffffffffff')).rejects.toMatchObject({
            kind: 'http',
            status: 404,
            code: 'not_found',
        })
    })

    it('временная ссылка на аудио: 15 минут', async () => {
        const audio = await api.createTrackAudioUrl(MOCK_TRACKS[0]!.id)
        expect(audio.expires_in).toBe(900)
        expect(new Date(audio.expires_at).getTime()).toBeGreaterThan(Date.now())
        await expect(api.createTrackAudioUrl('00000000-0000-4000-8000-ffffffffffff')).rejects.toMatchObject({ status: 404 })
    })
})