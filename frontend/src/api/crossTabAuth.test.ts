// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const tokens = { access_token: 'account-a', expires_in: 3600 }
const key = 'mini-spotify-auth'
const json = () => new Response(JSON.stringify(tokens), { status: 200 })

beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
})
afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

it.each(['getItem', 'setItem'] as const)('allows login and logout when localStorage.%s throws', async (method) => {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/logout') ? new Response(null, { status: 204 }) : json()))
    const api = createHttpApi('/api/v1')
    await expect(api.loginUser({ email: 'a@example.com', password: 'password' })).resolves.toEqual(tokens)
    expect(session.getToken()).toBe(tokens.access_token)
    await expect(api.logoutUser()).resolves.toBeUndefined()
    expect(session.getToken()).toBeNull()
})

it('rejects refresh queued behind another tab login before storage event delivery', async () => {
    let acquire!: () => void
    vi.stubGlobal('navigator', { locks: { request: vi.fn((_key, operation) => new Promise(resolve => {
        acquire = () => resolve(operation())
    })) } })
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    session.setSession(tokens, true)
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    const result = createHttpApi('/api/v1').refreshAccessToken()
    localStorage.setItem(key, 'other-account')
    acquire()
    await expect(result).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(fetch).not.toHaveBeenCalled()
    expect(session.getToken()).toBeNull()
})

it('rejects a pending restore without an access token after an account notification', async () => {
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    let finish!: () => void
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { finish = () => resolve(json()) })))
    const result = createHttpApi('/api/v1').refreshAccessToken()
    localStorage.setItem(key, 'other-account')
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'other-account' }))
    finish()
    await expect(result).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(session.getToken()).toBeNull()
})

it('rejects old account reads before a delayed storage event arrives', async () => {
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    session.setSession(tokens, true)
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    localStorage.setItem(key, 'other-account')
    await expect(createHttpApi('/api/v1').getCurrentUser()).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(fetch).not.toHaveBeenCalled()
    expect(session.getToken()).toBeNull()
})

it('ignores a stale storage event after a newer local login', async () => {
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    await createHttpApi('/api/v1').loginUser({ email: 'a@example.com', password: 'password' })
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'older-account' }))
    expect(session.getToken()).toBe(tokens.access_token)
})

it('invalidates the account when another tab clears localStorage', async () => {
    localStorage.setItem(key, 'initial-account')
    const { session } = await import('./session')
    await import('./client')
    session.setSession(tokens, true)
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(session.getToken()).toBeNull()
})

it('requires a new login instead of refreshing an account when storage is denied', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    const { createHttpApi } = await import('./client')
    const { session } = await import('./session')
    session.setSession(tokens, true)
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    await expect(createHttpApi('/api/v1').refreshAccessToken()).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(fetch).not.toHaveBeenCalled()
    expect(session.getToken()).toBeNull()
})

it('does not perform an unlocked cookie mutation when Web Locks rejects', async () => {
    vi.stubGlobal('navigator', { locks: { request: vi.fn(async () => { throw new DOMException('Denied', 'SecurityError') }) } })
    const { createHttpApi } = await import('./client')
    vi.stubGlobal('fetch', vi.fn(async () => json()))
    await expect(createHttpApi('/api/v1').refreshAccessToken()).rejects.toMatchObject({ name: 'SecurityError' })
    expect(fetch).not.toHaveBeenCalled()
})
