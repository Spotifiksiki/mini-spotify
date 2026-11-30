// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import LoginPage from './LoginPage'

afterEach(() => vi.unstubAllEnvs())

async function renderLogin() {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<MemoryRouter><LoginPage /></MemoryRouter>))
    const text = container.textContent
    await act(async () => root.unmount())
    return text
}

it('hides demo login in real API mode', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'false')
    expect(await renderLogin()).not.toContain('Войти как demo')
})

it('shows demo login in mock mode', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'true')
    expect(await renderLogin()).toContain('Войти как demo')
})
