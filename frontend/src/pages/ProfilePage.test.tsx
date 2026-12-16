// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError, session } from '../api'
import type { TokenResponse, User } from '../api'
import { routes } from '../app/routes'

const user: User = { id: '00000000-0000-4000-8000-00000000a001', login: 'Listener', email: 'listener@example.com' }
const initialToken: TokenResponse = { access_token: 'first-session', token_type: 'bearer', expires_in: 28800 }
const unauthorized = new ApiError({ kind: 'unauthorized', status: 401, message: 'Сессия истекла.' })

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let router: ReturnType<typeof createMemoryRouter> | undefined

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    session.clear()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vi.spyOn(api, 'refreshAccessToken').mockRejectedValue(unauthorized)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined)
})

afterEach(async () => {
    await act(async () => root.unmount())
    router?.dispose()
    router = undefined
    container.remove()
    session.clear()
    vi.restoreAllMocks()
})

async function openProfile() {
    const profileRouter = createMemoryRouter(routes, { initialEntries: ['/profile'] })
    router = profileRouter
    await act(async () => root.render(<RouterProvider router={profileRouter} />))
    return profileRouter
}

it('redirects a guest to login without fetching private profile data', async () => {
    const getProfile = vi.spyOn(api, 'getCurrentUser')
    const profileRouter = await openProfile()

    expect(profileRouter.state.location.pathname).toBe('/login')
    expect(container.querySelector('h1')?.textContent).toBe('Вход')
    expect(container.querySelector('a[href="/profile"]')).toBeNull()
    expect(getProfile).not.toHaveBeenCalled()
})

it('restores a saved session before displaying the account on direct entry', async () => {
    vi.mocked(api.refreshAccessToken).mockImplementation(async () => {
        session.setSession(initialToken)
        return initialToken
    })
    const response = { ...user, password: 'ignored-password', password_hash: 'ignored-hash' }
    const getProfile = vi.spyOn(api, 'getCurrentUser').mockResolvedValue(response)
    const profileRouter = await openProfile()

    expect(profileRouter.state.location.pathname).toBe('/profile')
    expect(api.refreshAccessToken).toHaveBeenCalledTimes(1)
    expect(getProfile).toHaveBeenCalledTimes(1)
    expect(container.querySelector('a[href="/profile"]')?.getAttribute('aria-current')).toBe('page')
    expect(container.querySelector('dl')?.textContent).toContain(user.login)
    expect(container.querySelector('dl')?.textContent).toContain(user.email)
    expect(container.textContent).not.toContain('ignored-password')
    expect(container.textContent).not.toContain('ignored-hash')
})

it('shows loading and a retryable error before fetching fresh data', async () => {
    session.setSession(initialToken)
    let rejectProfile!: (error: unknown) => void
    const getProfile = vi.spyOn(api, 'getCurrentUser')
        .mockReturnValueOnce(new Promise((_, reject) => { rejectProfile = reject }))
        .mockResolvedValueOnce(user)
    await openProfile()

    expect(container.querySelector('main [role="status"]')?.textContent).toBe('Загружаем профиль…')
    expect(container.querySelector('dl')).toBeNull()
    await act(async () => rejectProfile(new ApiError({ kind: 'network', message: 'Нет связи с сервером.' })))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Нет связи с сервером.')
    expect(container.querySelector('dl')).toBeNull()

    const retry = container.querySelector<HTMLButtonElement>('[role="alert"] button')!
    await act(async () => retry.click())
    expect(getProfile).toHaveBeenCalledTimes(2)
    expect(container.querySelector('dl')?.textContent).toContain(user.email)
})

it('clears the previous account and ignores a late response from an earlier session', async () => {
    session.setSession(initialToken)
    let resolveOld!: (profile: User) => void
    const latestUser = { ...user, login: 'Latest', email: 'latest@example.com' }
    vi.spyOn(api, 'getCurrentUser')
        .mockResolvedValueOnce(user)
        .mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
        .mockResolvedValueOnce(latestUser)
    await openProfile()
    expect(container.querySelector('dl')?.textContent).toContain(user.email)

    await act(async () => session.setSession({ ...initialToken, access_token: 'second-session' }, true))
    expect(container.querySelector('dl')).toBeNull()
    expect(container.textContent).not.toContain(user.email)
    await act(async () => session.setSession({ ...initialToken, access_token: 'third-session' }, true))
    expect(container.querySelector('dl')?.textContent).toContain(latestUser.email)
    await act(async () => resolveOld({ ...user, email: 'late@example.com' }))
    expect(container.querySelector('dl')?.textContent).toContain(latestUser.email)
    expect(container.textContent).not.toContain('late@example.com')
})

it('returns to login with the expiration notice and discards a pending profile', async () => {
    session.setSession(initialToken)
    let resolveProfile!: (profile: User) => void
    vi.spyOn(api, 'getCurrentUser').mockReturnValueOnce(new Promise((resolve) => { resolveProfile = resolve }))
    const profileRouter = await openProfile()

    await act(async () => session.expire())
    expect(profileRouter.state.location.pathname).toBe('/login')
    expect(container.textContent).toContain('Сессия истекла. Войдите снова.')
    await act(async () => resolveProfile(user))
    expect(container.textContent).not.toContain(user.email)
})

it('preserves profile DOM and a pending request through a JWT refresh', async () => {
    session.setSession(initialToken, true)
    let resolveProfile!: (profile: User) => void
    const getProfile = vi.spyOn(api, 'getCurrentUser')
        .mockReturnValueOnce(new Promise((resolve) => { resolveProfile = resolve }))
    await openProfile()
    await act(async () => session.setSession({ ...initialToken, access_token: 'refreshed-session' }))
    expect(getProfile).toHaveBeenCalledTimes(1)
    await act(async () => resolveProfile(user))
    const details = container.querySelector('dl')
    expect(details?.textContent).toContain(user.email)
    await act(async () => session.setSession({ ...initialToken, access_token: 'refreshed-again' }))
    expect(getProfile).toHaveBeenCalledTimes(1)
    expect(container.querySelector('dl')).toBe(details)
})
