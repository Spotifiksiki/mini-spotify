// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    registerUser: vi.fn(),
}))

vi.mock('../api', () => ({
    api: { registerUser: mocks.registerUser },
}))

import LoginPage from './LoginPage'
import RegisterPage from './RegisterPage'

afterEach(() => vi.clearAllMocks())

function setInputValue(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
}

it('registers a user and sends them to login with a success message', async () => {
    mocks.registerUser.mockResolvedValue({})
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const container = document.createElement('div')
    const root = createRoot(container)
    const router = createMemoryRouter([
        { path: '/register', element: <RegisterPage /> },
        { path: '/login', element: <LoginPage /> },
    ], { initialEntries: ['/register'] })

    await act(async () => root.render(<RouterProvider router={router} />))
    const [email, login, password] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    const form = container.querySelector('form')

    await act(async () => {
        setInputValue(email, 'listener@example.com')
        setInputValue(login, 'listener')
        setInputValue(password, 'secure-pass')
    })
    await act(async () => {
        form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mocks.registerUser).toHaveBeenCalledWith({
        email: 'listener@example.com',
        login: 'listener',
        password: 'secure-pass',
    })
    expect(router.state.location.pathname).toBe('/login')
    expect(container.textContent).toContain('Аккаунт создан. Теперь войдите с email и паролем.')

    await act(async () => root.unmount())
    router.dispose()
})
