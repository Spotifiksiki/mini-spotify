import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const tokens = {
    access_token: 'restored',
    token_type: 'bearer',
    expires_in: 28800
}

beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('VITE_USE_MOCKS', 'false')
    vi.stubEnv('VITE_API_BASE_URL', '/api/v1')
})

afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

it('shares concurrent restore requests and does not restore after session clear', async () => {
    const fetch = vi.fn(async () =>
        new Response(JSON.stringify(tokens), {
            status: 200
        })
    )

    vi.stubGlobal('fetch', fetch)

    const { restoreSession, session } = await import('./index')

    await Promise.all([
        restoreSession(),
        restoreSession()
    ])

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(session.getToken()).toBe('restored')
    session.clear()
    expect(session.getToken()).toBeNull()
    await expect(restoreSession()).resolves.toEqual({ status: 'anonymous' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(session.getToken()).toBeNull()
})

it('allows retry after a network error and handles an invalid refresh session', async () => {
    const fetch = vi.fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(
            new Response(
                JSON.stringify({
                    code: 'unauthorized',
                    message: 'Expired'
                }),
                { status: 401 }
            )
        )
        .mockResolvedValueOnce(
            new Response(JSON.stringify(tokens), {
                status: 200
            })
        )

    vi.stubGlobal('fetch', fetch)

    const { restoreSession, session } = await import('./index')

    await expect(restoreSession()).resolves.toMatchObject({ status: 'error' })
    expect(session.getToken()).toBeNull()
    await expect(restoreSession()).resolves.toEqual({ status: 'anonymous' })
    expect(session.getToken()).toBeNull()
    await expect(restoreSession()).resolves.toEqual({ status: 'anonymous' })
    expect(session.getToken()).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
})
