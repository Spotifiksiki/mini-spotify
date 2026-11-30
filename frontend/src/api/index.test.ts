import { beforeEach, expect, it, vi } from 'vitest'
import { restoreSession, session } from './index'

const tokens = { access_token: 'restored', token_type: 'bearer', expires_in: 28800 }

beforeEach(() => {
    session.clear()
    vi.unstubAllGlobals()
})

it('shares concurrent restore requests and allows a later restore', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(tokens), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    await Promise.all([restoreSession(), restoreSession()])
    expect(fetch).toHaveBeenCalledTimes(1)
    session.clear()
    await restoreSession()
    expect(fetch).toHaveBeenCalledTimes(2)
})

it('allows retry after a network error and handles an invalid refresh session', async () => {
    const fetch = vi.fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'unauthorized', message: 'Expired' }), { status: 401 }))
        .mockResolvedValueOnce(new Response(JSON.stringify(tokens), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    await restoreSession()
    expect(session.getToken()).toBeNull()
    await restoreSession()
    expect(session.getToken()).toBeNull()
    await restoreSession()
    expect(session.getToken()).toBe('restored')
    expect(fetch).toHaveBeenCalledTimes(3)
})
