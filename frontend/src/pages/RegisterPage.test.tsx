// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'

const mocks = vi.hoisted(() => ({
    registerUser: vi.fn(),
}))

vi.mock('../api', () => ({
    api: { registerUser: mocks.registerUser },
    demoLoginCredentials: undefined,
}))

import LoginPage from './LoginPage'
import RegisterPage from './RegisterPage'

afterEach(() => vi.clearAllMocks())

function setInputValue(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function renderRegister() {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const container = document.createElement('div')
    const root = createRoot(container)
    const router = createMemoryRouter([
        { path: '/register', element: <RegisterPage /> },
        { path: '/login', element: <LoginPage /> },
    ], { initialEntries: ['/register'] })

    await act(async () => root.render(<RouterProvider router={router} />))
    return { container, root, router }
}

async function submitRegister(container: HTMLElement) {
    const [email, login, password] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
        setInputValue(email, 'listener@example.com')
        setInputValue(login, '  listener  ')
        setInputValue(password, '  secure-pass  ')
    })
    await act(async () => {
        container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
}

async function cleanup(root: ReturnType<typeof createRoot>, router: ReturnType<typeof createMemoryRouter>) {
    await act(async () => root.unmount())
    router.dispose()
}

it('normalizes username, preserves password, and opens login after registration', async () => {
    mocks.registerUser.mockResolvedValue({})
    const { container, root, router } = await renderRegister()
    await submitRegister(container)

    expect(mocks.registerUser).toHaveBeenCalledWith({
        email: 'listener@example.com',
        login: 'listener',
        password: '  secure-pass  ',
    })
    expect(router.state.location.pathname).toBe('/login')
    expect(container.textContent).toContain('Аккаунт создан. Теперь войдите с email и паролем.')

    await cleanup(root, router)
})

it.each([
    ['conflict', new ApiError({ kind: 'http', status: 409, code: 'conflict', message: 'Такая запись уже существует.' }), 'Этот email или имя пользователя уже зарегистрированы.'],
    ['validation error', new ApiError({ kind: 'http', status: 422, code: 'validation_error', message: 'Проверьте введённые данные.' }), 'Проверьте введённые данные.'],
    ['network error', new ApiError({ kind: 'network', message: 'Нет связи с сервером.' }), 'Нет связи с сервером.'],
])('shows a %s response without navigating', async (_name, error, message) => {
    mocks.registerUser.mockRejectedValueOnce(error)
    const { container, root, router } = await renderRegister()
    await submitRegister(container)
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(message)
    expect(router.state.location.pathname).toBe('/register')
    await cleanup(root, router)
})

it('prevents duplicate registration while the first request is pending', async () => {
    let resolveRequest!: () => void
    mocks.registerUser.mockReturnValueOnce(new Promise<void>((resolve) => { resolveRequest = resolve }))
    const { container, root, router } = await renderRegister()
    const [email, login, password] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
        setInputValue(email, 'listener@example.com')
        setInputValue(login, 'listener')
        setInputValue(password, 'secure-pass')
    })
    const form = container.querySelector('form')!
    await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(mocks.registerUser).toHaveBeenCalledTimes(1)
    await act(async () => resolveRequest())
    expect(router.state.location.pathname).toBe('/login')
    await cleanup(root, router)
})
