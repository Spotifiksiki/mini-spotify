import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from './client'
import { ApiError } from './errors'
import { session } from './session'

const BASE = 'http://api.test/api/v1'

function jsonResponse(status: number, body?: unknown): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })
}

const tokens = (name: string) => ({ access_token: name, token_type: 'bearer', expires_in: 28800 })
const emptyPage = { items: [], page: 1, page_size: 20, total: 0 }

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

function mockFetch(handler: Handler) {
    const spy = vi.fn<typeof fetch>(async (input, init) => handler(String(input).replace(BASE, ''), init ?? {}))
    vi.stubGlobal('fetch', spy)
    return spy
}

const authHeader = (init?: RequestInit) => (init?.headers as Record<string, string> | undefined)?.Authorization

async function catchError(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise
    } catch (error) {
        expect(error).toBeInstanceOf(ApiError)
        return error as ApiError
    }
    throw new Error('Ожидалась ошибка, но запрос завершился успешно')
}

beforeEach(() => {
    session.clear()
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('createHttpApi: запросы', () => {
    it('собирает query (page, page_size, q) без пустых значений и возвращает тело ответа', async () => {
        const fetchSpy = mockFetch(() => jsonResponse(200, emptyPage))

        const result = await createHttpApi(BASE).listTracks({ page: 2, page_size: 5, q: 'туман', genre: '' })

        expect(result).toEqual(emptyPage)
        expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(`${BASE}/tracks?page=2&page_size=5&q=%D1%82%D1%83%D0%BC%D0%B0%D0%BD`)
    })

    it('Добавляет Bearer-токен и отправляет cookie (credentials: include)', async () => {
        session.setSession(tokens('abc'))
        const fetchSpy = mockFetch(() => jsonResponse(200, { id: '1', email: 'a@b.c', login: 'A' }))

        await createHttpApi(BASE).getCurrentUser()

        const [url, init] = fetchSpy.mock.calls[0]!

        expect(String(url)).toBe(`${BASE}/users/me`)
        expect(authHeader(init)).toBe('Bearer abc')
        expect(init?.credentials).toBe('include')
    })

    it('вход: токен не отправляется, сессия сохраняется внутри клиента', async () => {
        session.setSession(tokens('stale-token'))
        const fetchSpy = mockFetch(() => jsonResponse(200, tokens('fresh-token')))

        await createHttpApi(BASE).loginUser({ email: 'a@b.c', password: 'password123' })

        expect(authHeader(fetchSpy.mock.calls[0]?.[1])).toBeUndefined()
        expect(session.getToken()).toBe('fresh-token')
    })

    it('создаёт временную ссылку на аудио POST-запросом', async () => {
        session.setSession(tokens('abc'))
        const audio = { url: '/api/v1/tracks/1/audio?token=x', expires_at: '2026-11-03T10:00:00Z', expires_in: 900 }
        const fetchSpy = mockFetch(() => jsonResponse(200, audio))

        await expect(createHttpApi(BASE).createTrackAudioUrl('t-1')).resolves.toEqual(audio)

        const [url, init] = fetchSpy.mock.calls[0]!
        expect(String(url)).toBe(`${BASE}/tracks/t-1/audio-url`)
        expect(init?.method).toBe('POST')
    })

    it('выход очищает сессию даже если сервер ответил ошибкой', async () => {
        session.setSession(tokens('abc'))
        mockFetch(() => jsonResponse(401, { code: 'unauthorized', message: 'Invalid refresh session' }))

        await catchError(createHttpApi(BASE).logoutUser())

        expect(session.getToken()).toBeNull()
    })

    it('выход: ответ 204 без тела — успех', async () => {
        session.setSession(tokens('abc'))
        mockFetch(() => new Response(null, { status: 204 }))

        await expect(createHttpApi(BASE).logoutUser()).resolves.toBeUndefined()
        expect(session.getToken()).toBeNull()
    })
})

describe('createHttpApi: обновление токена', () => {
    it('401 с токеном: клиент обновляет токен и один раз повторяет запрос', async () => {
        session.setSession(tokens('old'))
        const fetchSpy = mockFetch((url, init) => {
            if (url === '/auth/refresh') return jsonResponse(200, tokens('new'))
            return authHeader(init) === 'Bearer new' ? jsonResponse(200, emptyPage) : jsonResponse(401, { code: 'unauthorized', message: 'x' })
        })

        const result = await createHttpApi(BASE).listTracks()

        expect(result).toEqual(emptyPage)
        expect(session.getToken()).toBe('new')
        expect(fetchSpy.mock.calls.map(([url]) => String(url).replace(BASE, ''))).toEqual(['/tracks', '/auth/refresh', '/tracks'])
    })

    it('параллельные запросы с просроченным токеном делают ОДИН refresh', async () => {
        session.setSession(tokens('old'))

        let refreshCalls = 0

        const user = {
            id: '00000000-0000-4000-8000-00000000a001',
            email: 'demo@example.com',
            login: 'Demo',
        }

        mockFetch(async (url, init) => {
            if (url === '/auth/refresh') {
            refreshCalls += 1
            await new Promise((resolve) => setTimeout(resolve, 10))
            return jsonResponse(200, tokens('new'))
            }

            if (authHeader(init) !== 'Bearer new') {
                return jsonResponse(401, {
                    code: 'unauthorized',
                    message: 'Expired'
                })
            }

            return jsonResponse(200, url === '/users/me' ? user : emptyPage)
        })

        const api = createHttpApi(BASE)

        const result = await Promise.all([
            api.listTracks(),
            api.listTracks(),
            api.getCurrentUser()
        ])

        expect(result).toEqual([
            emptyPage,
            emptyPage,
            user
        ])
        expect(refreshCalls).toBe(1)
        expect(session.getToken()).toBe('new')
    })

    it('токен продлевается заранее, если до истечения меньше 5 минут', async () => {
        session.setSession({ access_token: 'almost-expired', expires_in: 60 })
        const fetchSpy = mockFetch((url) => (url === '/auth/refresh' ? jsonResponse(200, tokens('new')) : jsonResponse(200, emptyPage)))

        await createHttpApi(BASE).listTracks()

        expect(fetchSpy.mock.calls.map(([url]) => String(url).replace(BASE, ''))).toEqual(['/auth/refresh', '/tracks'])
        expect(authHeader(fetchSpy.mock.calls[1]?.[1])).toBe('Bearer new')
    })

    it('refresh отклонён: сессия сброшена, приложение уведомлено, ошибка unauthorized', async () => {
        session.setSession(tokens('old'))
        const onExpired = vi.fn()
        const unsubscribe = session.onExpired(onExpired)
        mockFetch(() => jsonResponse(401, { code: 'unauthorized', message: 'Invalid refresh session' }))

        const error = await catchError(createHttpApi(BASE).listTracks())

        expect(error.kind).toBe('unauthorized')
        expect(error.message).toBe('Сессия истекла. Войдите снова.')
        expect(session.getToken()).toBeNull()
        expect(onExpired).toHaveBeenCalledOnce()
        unsubscribe()
    })

    it('сетевой сбой при refresh не убивает сессию', async () => {
        session.setSession(tokens('old'))
        mockFetch((url) => {
            if (url === '/auth/refresh') throw new TypeError('Failed to fetch')
            return jsonResponse(401, { code: 'unauthorized', message: 'x' })
        })

        const error = await catchError(createHttpApi(BASE).listTracks())

        expect(error.kind).toBe('network')
        expect(session.getToken()).toBe('old')
    })
})

describe('createHttpApi: ошибки', () => {
    it('неверный пароль при входе — 401 с понятным текстом, сессия не «истекает»', async () => {
        const onExpired = vi.fn()
        const unsubscribe = session.onExpired(onExpired)
        mockFetch(() => jsonResponse(401, { code: 'unauthorized', message: 'Invalid email or password' }))

        const error = await catchError(createHttpApi(BASE).loginUser({ email: 'a@b.c', password: 'x' }))

        expect(error.kind).toBe('unauthorized')
        expect(error.message).toBe('Неверный email или пароль.')
        expect(onExpired).not.toHaveBeenCalled()
        unsubscribe()
    })

    it('4xx: текст берётся по полю code, исходный текст сервера сохраняется', async () => {
        mockFetch(() => jsonResponse(409, { code: 'conflict', message: 'Email is already registered' }))

        const error = await catchError(createHttpApi(BASE).registerUser({ email: 'a@b.c', login: 'A', password: 'password123' }))

        expect(error.kind).toBe('http')
        expect(error.status).toBe(409)
        expect(error.code).toBe('conflict')
        expect(error.message).toBe('Такая запись уже существует.')
        expect(error.serverMessage).toBe('Email is already registered')
    })

    it('422 validation_error', async () => {
        mockFetch(() => jsonResponse(422, { code: 'validation_error', message: 'Invalid request data' }))

        const error = await catchError(createHttpApi(BASE).listTracks({ page: 0 }))

        expect(error.kind).toBe('http')
        expect(error.code).toBe('validation_error')
        expect(error.message).toBe('Проверьте введённые данные.')
    })

    it('5xx превращается в ошибку server и не показывает внутренние детали', async () => {
        mockFetch(() => jsonResponse(503, { code: 'unknown', message: 'internal details' }))

        const error = await catchError(createHttpApi(BASE).listTracks())

        expect(error.kind).toBe('server')
        expect(error.status).toBe(503)
        expect(error.message).not.toContain('internal details')
    })

    it('сетевой сбой превращается в ошибку network', async () => {
        mockFetch(() => {
            throw new TypeError('Failed to fetch')
        })

        const error = await catchError(createHttpApi(BASE).listTracks())

        expect(error.kind).toBe('network')
        expect(error.status).toBeUndefined()
    })

    it('успешный ответ с пустым телом нарушает контракт (parse)', async () => {
        mockFetch(() => new Response(null, { status: 200 }))

        const error = await catchError(createHttpApi(BASE).listTracks())

        expect(error.kind).toBe('parse')
    })
})

describe('createHttpApi: дополнительные сценарии сессии', () => {
    it('не обновляет токен повторно при запоздалом 401', async() => {
        let releaseLate!: () => void

        const late = new Promise<void>((resolve) => {
            releaseLate = resolve
        })

        let oldRequest = 0
        let refreshes = 0

        const user = {
            id: '00000000-0000-4000-8000-00000000a001',
            email: 'demo@example.com',
            login: 'Demo'
        }

        mockFetch(async (url, init) => {
            if (url === '/auth/refresh') {
                refreshes++

                return jsonResponse(200, tokens('new-token'))
            }

            if (authHeader(init) === 'Bearer old-token') {
                if (++oldRequest === 2) {
                    await late
                }

                return jsonResponse(401, {
                    code: 'unauthorized',
                    message: 'Expired'
                })
            }

            return jsonResponse(200, user)
        })

        session.setSession(tokens('old-token'))

        const api = createHttpApi(BASE)

        const first = api.getCurrentUser()
        const second = api.getCurrentUser()

        try {
            await expect(first).resolves.toEqual(user)
        } finally {
            releaseLate()
        }

        await expect(second).resolves.toEqual(user)

        expect(refreshes).toBe(1)
        expect(oldRequest).toBe(2)
        expect(session.getToken()).toBe('new-token')
    })

    it('повторяет неавторизованный запрос только один раз', async () => {
        let requests = 0
        let refreshes = 0

        mockFetch((url) => {
            if (url === '/auth/refresh') {
                refreshes++
                return jsonResponse(200, tokens('new-token'),)
            }

            requests++

            return jsonResponse(401, {
                code: 'unauthorized',
                message: 'Expired',
            })
        })

        session.setSession(tokens('old-token'))

        await expect(
            createHttpApi(BASE).getCurrentUser(),
        ).rejects.toMatchObject({
            kind: 'unauthorized',
            status: 401,
        })

        expect(requests).toBe(2)
        expect(refreshes).toBe(1)
        expect(session.getToken()).toBeNull()
    })

    it('очищает локальную сессию при сетевой ошибке logout', async () => {
        mockFetch(() => {
            throw new Error('offline')
        })

        session.setSession(tokens('old-token'))

        await expect(createHttpApi(BASE).logoutUser()).rejects.toMatchObject({ kind: 'network' })

        expect(session.getToken()).toBeNull()
    })

    it('игнорирует ответ после смены аккаунта', async () => {
        session.setSession(tokens('old'), 'account-1')

        let release!: () => void

        const pending = new Promise<void>((resolve) => {
            release = resolve
        })

        mockFetch(async () => {
            await pending

            return jsonResponse(200, emptyPage)
        })

        const api = createHttpApi(BASE)
        const request = api.listTracks()

        session.setSession(tokens('new'), 'account-2')

        release()

        await expect(request).rejects.toMatchObject({
            kind: 'unauthorized',
        })

        expect(session.getToken()).toBe('new')
    })
})