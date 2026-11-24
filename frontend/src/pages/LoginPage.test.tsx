// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    loginUser: vi.fn(),
}))

vi.mock('../api', () => ({
    api: { loginUser: mocks.loginUser },
}))

import LoginPage from './LoginPage'

afterEach(() => vi.clearAllMocks())

function setInputValue(input: HTMLInputElement, value: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
}

it('sends credentials to the API and opens the catalog after login', async () => {
    mocks.loginUser.mockResolvedValue({})
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const container = document.createElement('div')
    const root = createRoot(container)
    const router = createMemoryRouter([
        { path: '/login', element: <LoginPage /> },
        { path: '/catalog', element: <p>Каталог открыт</p> },
    ], { initialEntries: ['/login'] })

    await act(async () => root.render(<RouterProvider router={router} />))
    const [email, password] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    const form = container.querySelector('form')

    await act(async () => {
        setInputValue(email, 'listener@example.com')
        setInputValue(password, 'secure-pass')
    })
    await act(async () => {
        form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(mocks.loginUser).toHaveBeenCalledWith({
        email: 'listener@example.com',
        password: 'secure-pass',
    })
    expect(router.state.location.pathname).toBe('/catalog')

    await act(async () => root.unmount())
    router.dispose()
})
