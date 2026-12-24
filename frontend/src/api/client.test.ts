import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttpApi } from './client'
import { session } from './session'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const user = { id: '00000000-0000-4000-8000-00000000a001', email: 'demo@example.com', login: 'Demo' }
const tokens = { access_token: 'new-token', token_type: 'bearer', expires_in: 28800 }

beforeEach(() => {
    session.clear()
    vi.unstubAllGlobals()
})

describe('HTTP API session handling', () => {
    it('rejects a response from the previous account after a session switch', async () => {
        let release!: () => void
        const pending = new Promise<void>((resolve) => { release = resolve })
        vi.stubGlobal('fetch', vi.fn(async () => {
            await pending
            return json(user)
        }))
        session.setSession({ access_token: 'account-a', expires_in: 3600 }, true)
        const request = createHttpApi('/api/v1').getCurrentUser()
        session.setSession({ access_token: 'account-b', expires_in: 3600 }, true)
        release()
        await expect(request).rejects.toMatchObject({ status: 401 })
        expect(session.getToken()).toBe('account-b')
    })

    it.each([200, 201])('accepts listening event response %i', async (status) => {
        const event = {
            track_id: '00000000-0000-4000-8000-000000000001',
            event_type: 'listened' as const,
            position_ms: 20000,
            played_ms: 20000,
            listen_ratio: 0.2,
            client_event_id: crypto.randomUUID(),
        }
        const response = { ...event, id: crypto.randomUUID(), occurred_at: '2026-12-15T12:00:00Z' }
        const fetchMock = vi.fn(async () => json(response, status))
        vi.stubGlobal('fetch', fetchMock)
        session.setSession({ access_token: 'test-token', expires_in: 28800 }, true)

        await expect(createHttpApi('/api/v1').recordListeningEvent(event)).resolves.toEqual(response)
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/v1/listening-events',
            expect.objectContaining({ method: 'POST', body: JSON.stringify(event) }),
        )
    })

    it('does not refresh again when a late 401 belongs to an older token', async () => {
        let releaseLate!: () => void
        const late = new Promise<void>((resolve) => { releaseLate = resolve })
        let oldRequests = 0
        let refreshes = 0
        vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
            if (input.endsWith('/auth/refresh')) {
                refreshes++
                return json(tokens)
            }
            if (init.headers && (init.headers as Record<string, string>).Authorization === 'Bearer old-token') {
                if (++oldRequests === 2) await late
                return json({ code: 'unauthorized', message: 'Expired' }, 401)
            }
            return json(user)
        }))
        session.setSession({ access_token: 'old-token', expires_in: 3600 })
        const api = createHttpApi('/api/v1')
        const first = api.getCurrentUser()
        const second = api.getCurrentUser()
        await expect(first).resolves.toEqual(user)
        releaseLate()
        await expect(second).resolves.toEqual(user)
        expect(refreshes).toBe(1)
        expect(oldRequests).toBe(2)
    })

    it.each([
        { reason: 'near expiry', expiresIn: 30, expectedUnauthorized: 0 },
        { reason: 'simultaneous 401s', expiresIn: 3600, expectedUnauthorized: 2 },
    ])('shares one refresh between protected requests on $reason', async ({ expiresIn, expectedUnauthorized }) => {
        const originalToken = crypto.randomUUID()
        session.setSession({ access_token: originalToken, expires_in: expiresIn }, true)
        const generation = session.getGeneration()
        let finishRefresh!: () => void
        const pending = new Promise<void>((resolve) => { finishRefresh = resolve })
        let refreshes = 0
        let unauthorized = 0
        let successful = 0

        vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
            if (url.endsWith('/auth/refresh')) {
                refreshes++
                await pending
                return json(tokens)
            }
            const bearer = new Headers(init.headers).get('Authorization')
            if (bearer === `Bearer ${originalToken}`) {
                unauthorized++
                return json({ code: 'unauthorized' }, 401)
            }
            expect(bearer).toBe(`Bearer ${tokens.access_token}`)
            successful++
            return json(user)
        }))

        const api = createHttpApi('/api/v1')
        const requests = Promise.all([api.getCurrentUser(), api.getCurrentUser()])
        try {
            await vi.waitFor(() => {
                expect(refreshes).toBe(1)
                expect(unauthorized).toBe(expectedUnauthorized)
            })
        } finally {
            finishRefresh()
        }

        await expect(requests).resolves.toEqual([user, user])
        expect(refreshes).toBe(1)
        expect(successful).toBe(2)
        expect(session.getGeneration()).toBe(generation)
    })

    it('retries an unauthorized request only once', async () => {
        let requests = 0
        let refreshes = 0
        vi.stubGlobal('fetch', vi.fn(async (input: string) => {
            if (input.endsWith('/auth/refresh')) {
                refreshes++
                return json(tokens)
            }
            requests++
            return json({ code: 'unauthorized', message: 'Expired' }, 401)
        }))
        session.setSession({ access_token: 'old-token', expires_in: 3600 })
        await expect(createHttpApi('/api/v1').getCurrentUser()).rejects.toMatchObject({ status: 401 })
        expect(requests).toBe(2)
        expect(refreshes).toBe(1)
        expect(session.getToken()).toBeNull()
    })

    it('clears the local session even when logout fails', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
        session.setSession({ access_token: 'old-token', expires_in: 3600 })
        await expect(createHttpApi('/api/v1').logoutUser()).rejects.toMatchObject({ kind: 'network' })
        expect(session.getToken()).toBeNull()
    })
})

 it('does not restore a login completed after logout', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
        if (input.endsWith('/auth/login')) { await pending; return json(tokens) }
        return new Response(null, { status: 204 })
    }))
    const api = createHttpApi('/api/v1')
    const login = api.loginUser({ email: user.email, password: 'password' })
    const logout = api.logoutUser()
    expect(fetch).toHaveBeenCalledTimes(1)
    release()
    await expect(login).rejects.toMatchObject({ kind: 'unauthorized' })
    await logout
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(session.getToken()).toBeNull()
 })

it.each(['login', 'logout'])('rejects a pending refresh after %s changes the account', async (action) => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
        if (input.endsWith('/auth/refresh')) { await pending; return json(tokens) }
        if (input.endsWith('/auth/login')) return json({ ...tokens, access_token: 'account-b' })
        return new Response(null, { status: 204 })
    }))
    session.setSession({ access_token: 'account-a', expires_in: 3600 }, true)
    const api = createHttpApi('/api/v1')
    const refresh = api.refreshAccessToken()
    const mutation = action === 'login' ? api.loginUser({ email: user.email, password: 'password' }) : api.logoutUser()
    expect(fetch).toHaveBeenCalledTimes(1)
    release()
    await expect(refresh).rejects.toMatchObject({ kind: 'unauthorized' })
    await mutation
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(session.getToken()).toBe(action === 'login' ? 'account-b' : null)
})

it('invalidates an earlier login as soon as logout begins, even if logout finishes last', async () => {
    let releaseLogin!: () => void
    let releaseLogout!: () => void
    const loginPending = new Promise<void>((resolve) => { releaseLogin = resolve })
    const logoutPending = new Promise<void>((resolve) => { releaseLogout = resolve })
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
        if (input.endsWith('/auth/login')) { await loginPending; return json(tokens) }
        await logoutPending
        return new Response(null, { status: 204 })
    }))
    const api = createHttpApi('/api/v1')
    const loginResult = api.loginUser({ email: user.email, password: 'password' }).catch((error: unknown) => error)
    const logout = api.logoutUser()
    releaseLogin()
    const result = await loginResult
    const tokenBeforeLogoutResponse = session.getToken()
    releaseLogout()
    await logout
    expect(result).toMatchObject({ kind: 'unauthorized' })
    expect(tokenBeforeLogoutResponse).toBeNull()
    expect(session.getToken()).toBeNull()
})

it('loads configured AI features through the authenticated API', async () => {
    const capabilities = {similarity:true,search:false,for_you:true}
    const fetchMock = vi.fn(async () => json(capabilities))
    vi.stubGlobal('fetch', fetchMock)
    session.setSession({access_token:'capability-test',expires_in:28800},true)
    await expect(createHttpApi('/api/v1').getAiCapabilities()).resolves.toEqual(capabilities)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/ai/capabilities',expect.objectContaining({method:'GET',headers:expect.objectContaining({Authorization:'Bearer capability-test'})}))
})
