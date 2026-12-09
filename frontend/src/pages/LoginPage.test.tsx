// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'

const mocks = vi.hoisted(() => ({
    loginUser: vi.fn(),
    demoCredentials: undefined as { email: string; password: string } | undefined,
}))

vi.mock('../api', () => ({
    api: { loginUser: mocks.loginUser },
    get demoLoginCredentials() { return mocks.demoCredentials },
}))

import LoginPage from './LoginPage'

afterEach(() => {
    mocks.demoCredentials = undefined
    vi.clearAllMocks()
})

function setInputValue(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function renderLogin(state?: unknown) {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const container = document.createElement('div')
    const root = createRoot(container)
    const router = createMemoryRouter([
        { path: '/login', element: <LoginPage /> },
        { path: '/catalog', element: <p>Каталог открыт</p> },
    ], { initialEntries: [{ pathname: '/login', state }] })

    await act(async () => root.render(<RouterProvider router={router} />))
    return { container, root, router }
}

async function submitLogin(container: HTMLElement, password = 'secure-pass') {
    const [emailInput, passwordInput] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
        setInputValue(emailInput, 'listener@example.com')
        setInputValue(passwordInput, password)
    })
    await act(async () => {
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
}

async function cleanup(root: ReturnType<typeof createRoot>, router: ReturnType<typeof createMemoryRouter>) {
    await act(async () => root.unmount())
    router.dispose()
}

it('sends credentials to the API and opens the catalog after login', async () => {
    mocks.loginUser.mockResolvedValue({})
    const { container, root, router } = await renderLogin()
    await submitLogin(container)

    expect(mocks.loginUser).toHaveBeenCalledWith({
        email: 'listener@example.com',
        password: 'secure-pass',
    })
    expect(router.state.location.pathname).toBe('/catalog')

    await cleanup(root, router)
})

it('offers demo sign-in only when mock credentials are available', async () => {
    const real = await renderLogin()
    expect(real.container.textContent).not.toContain('Войти как demo')
    await cleanup(real.root, real.router)

    mocks.demoCredentials = { email: 'demo@example.com', password: 'password123' }
    let resolveLogin!: () => void
    mocks.loginUser.mockReturnValueOnce(new Promise<void>((resolve) => { resolveLogin = resolve }))
    const mock = await renderLogin()
    const demoButton = Array.from(mock.container.querySelectorAll('button'))
        .find((button) => button.textContent === 'Войти как demo')!
    await act(async () => demoButton.click())
    expect(demoButton.disabled).toBe(true)
    expect(mocks.loginUser).toHaveBeenCalledExactlyOnceWith(mocks.demoCredentials)
    await act(async () => resolveLogin())
    expect(mock.router.state.location.pathname).toBe('/catalog')
    await cleanup(mock.root, mock.router)
})

it('shows a failed logout message only once', async () => {
    const { container, root, router } = await renderLogin({ reason: 'logout_failed', message: 'Ошибка выхода' })
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(container.textContent?.split('Ошибка выхода')).toHaveLength(2)
    await cleanup(root, router)
})

it('shows an invalid password response without navigating', async () => {
    mocks.loginUser.mockRejectedValueOnce(new ApiError({
        kind: 'unauthorized', status: 401, code: 'unauthorized', message: 'Неверный email или пароль.',
    }))
    const { container, root, router } = await renderLogin()
    await submitLogin(container, 'wrong-password')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Неверный email или пароль.')
    expect(router.state.location.pathname).toBe('/login')
    await cleanup(root, router)
})

it('shows a network error and prevents duplicate submissions', async () => {
    let rejectRequest!: (error: unknown) => void
    mocks.loginUser.mockReturnValueOnce(new Promise((_, reject) => { rejectRequest = reject }))
    const { container, root, router } = await renderLogin()
    const [email, password] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
        setInputValue(email, 'listener@example.com')
        setInputValue(password, 'secure-pass')
    })
    const form = container.querySelector('form')!
    await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(mocks.loginUser).toHaveBeenCalledTimes(1)
    await act(async () => rejectRequest(new ApiError({ kind: 'network', message: 'Нет связи с сервером.' })))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Нет связи с сервером.')
    await cleanup(root, router)
})
